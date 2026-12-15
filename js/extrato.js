/*
 * extrato.js
 * Leitura do extrato do banco: transforma um arquivo OFX ou CSV em uma lista de
 * movimentações para a pessoa conferir antes de importar.
 *
 * Só funções puras (nada de tela nem de localStorage), testadas em tests/extrato.test.js.
 * O arquivo é lido no próprio aparelho: nada é enviado para lugar nenhum.
 *
 * Item lido do extrato:
 *   { data ("AAAA-MM-DD"), tipo ("entrada" | "saida"), valor, descricao, original, idBanco }
 *   descricao: curta, do jeito do CashFlow ("Padaria do Zé")
 *   original: como veio do banco ("Compra no débito - PADARIA DO ZÉ")
 *   idBanco: o identificador do banco ("" se o arquivo não tiver). Fica guardado na
 *   movimentação importada, para o mesmo lançamento não entrar duas vezes.
 */

/* exported Extrato */
const Extrato = (function () {
    "use strict";

    const TIPO = Object.freeze({ ENTRADA: "entrada", SAIDA: "saida" });
    const DESCRICAO_MAX = 30;
    const ID_BANCO_MAX = 100;

    // Como cada item do extrato está em relação ao que já existe no CashFlow
    const SITUACAO = Object.freeze({
        NOVA: "nova",
        IMPORTADA: "importada", // mesmo identificador do banco: já veio de outro extrato
        PARECIDA: "parecida",   // mesmo valor e data de uma movimentação registrada à mão
        INTERNA: "interna"      // dinheiro que só mudou de lugar (ex.: aplicação e resgate)
    });

    // Uma conta em aberto com o mesmo valor, vencendo até esta distância, deve ser a mesma
    const DIAS_CONTA_PARECIDA = 10;

    // Nomes das colunas, sem acento e em minúsculas, em ordem de preferência
    const COLUNAS = Object.freeze({
        data: ["data", "date", "data lancamento", "data do lancamento", "data movimento", "data mov."],
        valor: ["valor", "amount", "valor (r$)", "valor r$", "quantia"],
        credito: ["credito", "credito (r$)", "entrada", "entradas", "entradas (r$)"],
        debito: ["debito", "debito (r$)", "saida", "saidas", "saidas (r$)"],
        descricao: ["descricao", "title", "titulo", "historico", "lancamento", "description", "memo", "estabelecimento", "detalhes"],
        id: ["identificador", "id", "fitid"]
    });

    // ---------- Textos ----------

    function semAcento(texto) {
        return String(texto ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
    }

    // Os bancos usam UTF-8 ou o padrão antigo do Windows
    function decodificar(bytes) {
        try {
            return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        } catch {
            return new TextDecoder("windows-1252").decode(bytes);
        }
    }

    // "PADARIA DO ZE LTDA" -> "Padaria do Ze Ltda". Só mexe se estiver tudo em maiúsculas.
    function suavizarMaiusculas(texto) {
        if (texto !== texto.toUpperCase()) return texto;
        return texto.toLowerCase().split(" ").map((palavra, indice) => (
            indice > 0 && ["da", "de", "do", "das", "dos", "e"].includes(palavra)
                ? palavra
                : palavra.charAt(0).toUpperCase() + palavra.slice(1)
        )).join(" ");
    }

    // Até 30 caracteres, sem cortar uma palavra no meio quando dá
    function encurtar(texto) {
        if (texto.length <= DESCRICAO_MAX) return texto;
        const corte = texto.slice(0, DESCRICAO_MAX + 1).lastIndexOf(" ");
        return texto.slice(0, corte >= DESCRICAO_MAX / 2 ? corte : DESCRICAO_MAX).trim();
    }

    // Deixa a descrição do banco curta. "Transferência enviada pelo Pix - ANA SILVA - •••.123.456-••
    // - BANCO X Agência: 1 Conta: 2" vira "Ana Silva" (o CPF e a conta não vão para o app).
    function limparDescricao(original) {
        const partes = String(original ?? "").replace(/\s+/g, " ").trim().split(/ [-–] /).map((parte) => parte.trim()).filter(Boolean);
        if (partes.length === 0) return "";
        if (partes.length > 1 && semAcento(partes[0]) === "estorno") {
            return encurtar(`Estorno ${limparDescricao(partes.slice(1).join(" - "))}`);
        }
        if (partes.length > 1 && /^(compra|transferencia|pix|pagamento de boleto|debito automatico|reembolso)\b/.test(semAcento(partes[0]))) {
            return encurtar(suavizarMaiusculas(partes[1]));
        }
        const uteis = partes.filter((parte) => !/[•*]{2,}|agencia:|conta:/.test(semAcento(parte)));
        return encurtar(suavizarMaiusculas((uteis.length ? uteis : partes).join(" - ")));
    }

    // ---------- Datas e valores ----------

    function dataValida(ano, mes, dia) {
        const utc = new Date(Date.UTC(ano, mes - 1, dia));
        return ano >= 1900 && utc.getUTCMonth() === mes - 1 && utc.getUTCDate() === dia;
    }

    function montarData(ano, mes, dia) {
        if (!dataValida(ano, mes, dia)) return "";
        return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
    }

    // "15/12/2026", "15-12-26", "2026-12-15" ou "20261215120000[-3:BRT]" -> "2026-12-15"; "" se não for data
    function lerData(texto) {
        const limpo = String(texto ?? "").trim();
        let partes = limpo.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/) || limpo.match(/^(\d{4})(\d{2})(\d{2})/);
        if (partes) return montarData(Number(partes[1]), Number(partes[2]), Number(partes[3]));
        partes = limpo.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/);
        if (!partes) return "";
        const ano = Number(partes[3]);
        return montarData(ano < 100 ? 2000 + ano : ano, Number(partes[2]), Number(partes[1]));
    }

    // "-45.90", "R$ 1.234,56", "1,234.56", "(45,00)" ou "45,90-" -> número com sinal; null se não for valor
    function lerValor(texto) {
        let limpo = String(texto ?? "").replace(/[−–]/g, "-").replace(/R\$|\s/gi, "");
        const negativo = /^\(.*\)$/.test(limpo) || limpo.startsWith("-") || limpo.endsWith("-");
        limpo = limpo.replace(/[()+-]/g, "");
        if (!/^\d[\d.,]*$/.test(limpo)) return null;
        // O último ponto ou vírgula só separa os centavos se tiver 1 ou 2 dígitos depois
        const decimal = limpo.match(/[.,](\d{1,2})$/);
        const inteiro = (decimal ? limpo.slice(0, decimal.index) : limpo).replace(/[.,]/g, "");
        const numero = Number(`${inteiro}.${decimal ? decimal[1] : "0"}`);
        return negativo ? -numero : numero;
    }

    // ---------- CSV ----------

    // Linhas e campos, respeitando aspas ("Loja, filial" é um campo só)
    function separarCSV(texto, separador) {
        const linhas = [];
        let linha = [];
        let campo = "";
        let entreAspas = false;
        for (let i = 0; i < texto.length; i++) {
            const letra = texto[i];
            if (entreAspas) {
                if (letra !== "\"") campo += letra;
                else if (texto[i + 1] === "\"") {
                    campo += "\"";
                    i++;
                } else entreAspas = false;
            } else if (letra === "\"" && campo.trim() === "") {
                campo = "";
                entreAspas = true;
            } else if (letra === separador) {
                linha.push(campo);
                campo = "";
            } else if (letra === "\n") {
                linhas.push([...linha, campo]);
                linha = [];
                campo = "";
            } else if (letra !== "\r") campo += letra;
        }
        if (campo || linha.length) linhas.push([...linha, campo]);
        return linhas;
    }

    // Onde está cada coluna nessa linha de títulos; null se não for a linha de títulos
    function acharColunas(linha) {
        const titulos = linha.map(semAcento);
        const colunas = {};
        Object.entries(COLUNAS).forEach(([nome, opcoes]) => {
            const achada = opcoes.map((opcao) => titulos.indexOf(opcao)).find((indice) => indice >= 0);
            colunas[nome] = achada ?? -1;
        });
        const temValor = colunas.valor >= 0 || colunas.credito >= 0 || colunas.debito >= 0;
        if (colunas.data < 0 || colunas.descricao < 0 || !temValor) return null;
        // Fatura do cartão Nubank (date, title, amount): a compra vem com valor positivo
        colunas.fatura = ["date", "title", "amount"].every((titulo) => titulos.includes(titulo));
        return colunas;
    }

    function valorDaLinha(campos, colunas) {
        if (colunas.valor >= 0) {
            const valor = lerValor(campos[colunas.valor]);
            return colunas.fatura && valor !== null ? -valor : valor;
        }
        const credito = lerValor(campos[colunas.credito]);
        const debito = lerValor(campos[colunas.debito]);
        if (credito === null && debito === null) return null;
        return Math.abs(credito || 0) - Math.abs(debito || 0);
    }

    function lerCSV(texto) {
        for (const separador of [",", ";", "\t"]) {
            const linhas = separarCSV(texto, separador);
            // Alguns bancos põem nome e conta antes da linha de títulos
            for (let inicio = 0; inicio < Math.min(linhas.length, 30); inicio++) {
                const colunas = acharColunas(linhas[inicio]);
                if (!colunas) continue;
                return {
                    fatura: colunas.fatura,
                    linhas: linhas.slice(inicio + 1).filter((campos) => campos.some((campo) => campo.trim())).map((campos) => ({
                        data: lerData(campos[colunas.data]),
                        valor: valorDaLinha(campos, colunas),
                        original: String(campos[colunas.descricao] ?? "").trim(),
                        idBanco: colunas.id >= 0 ? String(campos[colunas.id] ?? "").trim() : ""
                    }))
                };
            }
        }
        return null;
    }

    // ---------- OFX ----------

    function lerOFX(texto) {
        // Nas versões antigas os campos não são fechados (<MEMO>texto, sem </MEMO>)
        const blocos = texto.match(/<STMTTRN>[\s\S]*?(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|$)/gi) || [];
        return {
            fatura: /<CREDITCARDMSGSRSV1>/i.test(texto),
            linhas: blocos.map((bloco) => {
                const campo = (nome) => (bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, "i"))?.[1] || "")
                    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&amp;/gi, "&").trim();
                return {
                    data: lerData(campo("DTPOSTED")),
                    valor: lerValor(campo("TRNAMT")),
                    original: campo("MEMO") || campo("NAME"),
                    idBanco: campo("FITID")
                };
            })
        };
    }

    // ---------- Extrato ----------

    // Texto do arquivo -> { itens, ignoradas, fatura } ou { erro }
    function lerExtrato(texto) {
        const conteudo = String(texto ?? "").replace(/^\uFEFF/, "");
        const lido = /<OFX>|<STMTTRN>/i.test(conteudo) ? lerOFX(conteudo) : lerCSV(conteudo);
        if (!lido) {
            return { erro: "Não reconheci esse arquivo. Use o extrato em OFX, ou em CSV com as colunas de data, valor e descrição." };
        }

        const itens = [];
        let ignoradas = 0;
        lido.linhas.forEach(({ data, valor, original, idBanco }) => {
            // Linhas de saldo não são movimentações
            if (/^saldo( |$)/.test(semAcento(original)) || valor === 0) return;
            const descricao = limparDescricao(original);
            if (!data || valor === null || !descricao) {
                ignoradas++;
                return;
            }
            itens.push({
                data,
                tipo: valor > 0 ? TIPO.ENTRADA : TIPO.SAIDA,
                valor: Math.abs(Math.round(valor * 100)) / 100,
                descricao,
                original,
                idBanco: idBanco.slice(0, ID_BANCO_MAX)
            });
        });
        if (itens.length === 0) return { erro: "Nenhuma movimentação encontrada nesse extrato." };
        return { itens, ignoradas, fatura: lido.fatura };
    }

    // ---------- Comparar com o que já existe ----------

    function diasEntre(a, b) {
        return Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
    }

    function ehInterna(original, fatura) {
        const texto = semAcento(original);
        return /^(aplicacao|resgate)\b/.test(texto) || /^dinheiro (guardado|resgatado|retirado)/.test(texto)
            || (fatura && /^pagamento (recebido|de fatura|da fatura)/.test(texto));
    }

    // Diz a situação de cada item: [{ ...item, situacao, parecida }] (parecida = a movimentação
    // do app). Cada movimentação do app só "gasta" um item: duas compras iguais no mesmo dia
    // não viram uma só.
    function compararComApp(itens, movimentacoes, fatura = false) {
        const usadas = new Set();
        const resultado = itens.map((item) => ({ ...item, situacao: null, parecida: null }));
        const procurar = (situacao, serve) => {
            resultado.forEach((item) => {
                if (item.situacao) return;
                const achada = movimentacoes.find((mov) => !usadas.has(mov.id) && mov.tipo === item.tipo && serve(mov, item));
                if (!achada) return;
                usadas.add(achada.id);
                item.situacao = situacao;
                item.parecida = achada;
            });
        };
        // Com identificador nos dois lados, só ele decide
        const semIdNosDois = (mov, item) => !(mov.idBanco && item.idBanco);
        const mesmoValor = (mov, item) => Math.round(mov.valor * 100) === Math.round(item.valor * 100);

        procurar(SITUACAO.IMPORTADA, (mov, item) => item.idBanco !== "" && mov.idBanco === item.idBanco);
        procurar(SITUACAO.PARECIDA, (mov, item) => semIdNosDois(mov, item) && mesmoValor(mov, item)
            && (mov.data === item.data || (mov.pago === true && mov.dataPagamento === item.data)));
        procurar(SITUACAO.PARECIDA, (mov, item) => semIdNosDois(mov, item) && mesmoValor(mov, item)
            && mov.pago === false && diasEntre(mov.data, item.data) <= DIAS_CONTA_PARECIDA);

        resultado.forEach((item) => {
            if (!item.situacao) item.situacao = ehInterna(item.original, fatura) ? SITUACAO.INTERNA : SITUACAO.NOVA;
        });
        return resultado;
    }

    // Categoria da movimentação mais recente com a mesma descrição: { categoria, subcategoria }
    function sugerirCategoria(item, movimentacoes) {
        const nome = semAcento(item.descricao);
        const ultima = movimentacoes.reduce((melhor, mov) => (
            mov.tipo === item.tipo && mov.categoria && semAcento(mov.descricao) === nome && (!melhor || mov.data > melhor.data)
                ? mov
                : melhor
        ), null);
        return { categoria: ultima?.categoria || "", subcategoria: ultima?.subcategoria || "" };
    }

    return Object.freeze({
        SITUACAO,
        decodificar,
        limparDescricao,
        lerData,
        lerValor,
        lerExtrato,
        compararComApp,
        sugerirCategoria
    });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = Extrato;
}
