/*
 * regras.js
 * Regras de negócio do CashFlow: validação, cálculos, categorias, filtros, ordenação,
 * importação/exportação e formatação.
 *
 * Tudo aqui é função pura: recebe dados e devolve um resultado, sem mexer
 * na tela (DOM) nem no localStorage. Por isso essas regras podem ser testadas
 * automaticamente com o Node, sem navegador (veja tests/regras.test.js).
 *
 * Padrão de projeto: Module. Tudo fica dentro do objeto "Regras", em vez de
 * espalhar dezenas de funções soltas no escopo global do navegador.
 *
 * Movimentações futuras: uma movimentação com data depois de hoje é "futura".
 * Ela não entra no saldo atual (o dinheiro ainda não entrou/saiu), mas entra no
 * saldo previsto. No dia da data, passa a contar no saldo atual sozinha.
 * As funções que dependem do dia recebem "hoje" como parâmetro ("AAAA-MM-DD"),
 * para continuarem puras e testáveis.
 *
 * Períodos de meses: relatórios, exportação e importação trabalham com um intervalo
 * de meses { inicio, fim } ("AAAA-MM", os dois incluídos): um mês, vários meses ou um ano.
 *
 * Modelo de dados de uma movimentação:
 *   { id, tipo ("entrada" | "saida"), valor, data ("AAAA-MM-DD"), descricao,
 *     categoria, subcategoria, dataModificacao?, ajuste?, recorrencia?, idBanco? }
 *   categoria e subcategoria são texto livre e opcionais ("" quando não informadas).
 *   Só existe subcategoria se houver categoria.
 *   ajuste = { inicio, fim, quantidade }: só existe na movimentação "Ajuste de saldo",
 *   criada quando um período é exportado e removido (guarda o resultado daquele período
 *   para o saldo não mudar).
 *   recorrencia = { grupo, parcela, total, parcelada? }: só existe nas movimentações criadas com
 *   "Repetir todo mês" (grupo = id da primeira; parcela 1, 2, 3...; total da série).
 *
 *   idBanco: identificador do lançamento no extrato do banco (só nas importadas do extrato);
 *   evita importar o mesmo lançamento duas vezes.
 *
 * Contas a pagar (pagamento e vencimento): toda SAÍDA tem também
 *   pago (true | false) e dataPagamento ("AAAA-MM-DD" quando paga; "" em aberto).
 *   Na saída, "data" é o vencimento. Uma saída só sai do saldo atual quando é paga;
 *   em aberto, ela entra só no saldo previsto (e aparece como a vencer, vence hoje
 *   ou atrasada). Entradas não têm esses campos: continuam contando pela data.
 *
 * Categorias cadastradas (gerenciador de categorias), guardadas à parte:
 *   [{ id, nome, limite?, subcategorias: [{ id, nome }] }]
 *   limite = quanto a pessoa quer gastar por mês na categoria (só existe se foi definido)
 *   As movimentações continuam guardando o NOME da categoria e da subcategoria.
 */

/* exported Regras */
const Regras = (function () {
    "use strict";

    // ---------- Constantes ----------

    // "Enum" de tipos: use sempre estas constantes em vez de digitar o texto
    const TIPO = Object.freeze({
        ENTRADA: "entrada",
        SAIDA: "saida"
    });

    const LIMITES = Object.freeze({
        DESCRICAO_MAX: 30,
        CATEGORIA_MAX: 20,
        VALOR_MIN: 0.01,
        VALOR_MAX: 999999.99,
        REPETICOES_MIN: 2,   // "Repetir todo mês": quantas vezes, contando a primeira
        REPETICOES_MAX: 120,
        DIAS_PRIMEIRO_BACKUP: 7, // lembrete de backup: depois de uma semana de uso...
        DIAS_ENTRE_BACKUPS: 30,  // ...e a cada 30 dias sem exportar
        DIAS_ADIAR_BACKUP: 7     // "Lembrar depois"
    });

    // Valores "sem filtro" dos selects do histórico.
    // Categoria e subcategoria usam um texto que ninguém digitaria,
    // para não confundir com uma categoria real chamada "todas".
    const FILTRO_TODOS = Object.freeze({
        TIPO: "todas",
        MES: "todos",
        CATEGORIA: "__todas__",
        SUBCATEGORIA: "__todas__",
        QUANDO: "todas",
        SITUACAO: "todas"
    });

    // Situação de uma saída (conta a pagar) em relação a hoje
    const STATUS = Object.freeze({
        PAGA: "paga",
        ATRASADA: "atrasada",   // em aberto e o vencimento já passou
        HOJE: "hoje",           // em aberto e vence hoje
        A_VENCER: "a-vencer"    // em aberto e vence depois de hoje
    });

    // Filtro "Situação" do histórico (só saídas)
    const FILTRO_SITUACAO = Object.freeze({
        EM_ABERTO: "aberto",    // a vencer, vence hoje ou atrasada
        ATRASADAS: "atrasada",
        PAGAS: "paga"
    });

    // Filtro "Quando" do histórico (visão geral): só as futuras ou só as que já aconteceram
    const QUANDO = Object.freeze({
        FUTURAS: "futuras",
        REALIZADAS: "realizadas"
    });

    // Valor do filtro para "Sem categoria" / "Sem subcategoria"
    const FILTRO_SEM = "__sem__";

    // Situação de um mês em relação a hoje (usado na visão mensal)
    const SITUACAO_MES = Object.freeze({
        PASSADO: "passado",
        ATUAL: "atual",
        FUTURO: "futuro"
    });

    // Versão do formato do arquivo exportado.
    // v1: sem categoria | v2: com categoria e subcategoria
    // v3: com o período exportado, um resumo e o campo "ajuste"
    // v4: saídas com "pago" e "dataPagamento"
    // v5: pode levar também os eventos da Agenda ("eventos")
    // v6: pode levar também as notas ("notas") (arquivos v1 a v5 continuam aceitos)
    // v7: leva também os limites de gastos por categoria ("limites")
    const VERSAO_EXPORTACAO = 7;

    // Como escolher o período (relatórios, exportar e importar)
    const TIPO_PERIODO = Object.freeze({
        MES: "mes",
        MESES: "meses",
        ANO: "ano",
        TUDO: "tudo",
        ULTIMOS_12: "ultimos12",  // só nos relatórios
        PROXIMOS_12: "proximos12" // só nos relatórios
    });

    // Como juntar os dados de um arquivo importado com os dados atuais
    const MODO_IMPORTACAO = Object.freeze({
        INCORPORAR: "incorporar",          // junta: adiciona o que é novo, não apaga nada
        SUBSTITUIR_PERIODO: "periodo",     // troca só as movimentações do período escolhido
        SUBSTITUIR_TUDO: "tudo"            // apaga tudo e fica só com o arquivo
    });

    // Categoria da movimentação criada ao exportar e remover um período
    const CATEGORIA_AJUSTE = "Ajuste de saldo";

    // Campos que decidem se duas movimentações são "a mesma" na importação
    const CAMPOS_CONTEUDO = Object.freeze(["tipo", "valor", "data", "descricao", "categoria", "subcategoria", "pago"]);

    const NOMES_MESES = [
        "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
        "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
    ];

    // ---------- Valores, textos e datas ----------

    // Arredonda para 2 casas decimais (centavos)
    function arredondarCentavos(valor) {
        return Math.round(valor * 100) / 100;
    }

    // Texto sem espaços nas pontas; qualquer coisa que não seja texto vira ""
    function textoLimpo(valor) {
        return typeof valor === "string" ? valor.trim() : "";
    }

    // Confere o formato "AAAA-MM-DD" e se a data existe no calendário
    // (o regex sozinho aceitava datas como "2026-13-45" ou "2026-02-31")
    function dataValida(data) {
        if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
            return false;
        }
        const [ano, mes, dia] = data.split("-").map(Number);
        const teste = new Date(Date.UTC(ano, mes - 1, dia));
        return teste.getUTCFullYear() === ano
            && teste.getUTCMonth() === mes - 1
            && teste.getUTCDate() === dia;
    }

    // ---------- Validação ----------

    // Retorna uma mensagem de erro, ou null se os dados estiverem válidos.
    // Usada pelo formulário (registrar e editar) e pela importação.
    function validarMovimentacao({ tipo, valor, data, descricao, categoria = "", subcategoria = "" }) {
        if (tipo !== TIPO.ENTRADA && tipo !== TIPO.SAIDA) {
            return "Escolha se é uma entrada ou uma saída.";
        }
        if (!Number.isFinite(valor) || valor < LIMITES.VALOR_MIN) {
            return "Informe um valor maior que zero.";
        }
        if (valor > LIMITES.VALOR_MAX) {
            return `O valor máximo é ${formatarMoeda(LIMITES.VALOR_MAX)}.`;
        }
        if (!dataValida(data)) {
            return "Informe uma data válida.";
        }
        if (textoLimpo(descricao).length === 0) {
            return "Informe uma descrição.";
        }
        if (textoLimpo(descricao).length > LIMITES.DESCRICAO_MAX) {
            return `A descrição pode ter no máximo ${LIMITES.DESCRICAO_MAX} caracteres.`;
        }
        const cat = textoLimpo(categoria);
        const sub = textoLimpo(subcategoria);
        if (cat.length > LIMITES.CATEGORIA_MAX || sub.length > LIMITES.CATEGORIA_MAX) {
            return `Categoria e subcategoria podem ter no máximo ${LIMITES.CATEGORIA_MAX} caracteres.`;
        }
        if (sub && !cat) {
            return "Informe a categoria antes da subcategoria.";
        }
        return null;
    }

    // Quantas vezes a movimentação se repete (contando a primeira). Erro ou null.
    function validarRepeticoes(quantidade) {
        if (!Number.isInteger(quantidade)
            || quantidade < LIMITES.REPETICOES_MIN
            || quantidade > LIMITES.REPETICOES_MAX) {
            return `Informe quantas vezes a movimentação se repete: de ${LIMITES.REPETICOES_MIN} a ${LIMITES.REPETICOES_MAX}.`;
        }
        return null;
    }

    // "Parcelar": a quantidade de vezes e se dá pelo menos um centavo para cada parcela. Erro ou null.
    function validarParcelamento(total, vezes) {
        if (!Number.isInteger(vezes) || vezes < LIMITES.REPETICOES_MIN || vezes > LIMITES.REPETICOES_MAX) {
            return `Informe em quantas vezes: de ${LIMITES.REPETICOES_MIN} a ${LIMITES.REPETICOES_MAX}.`;
        }
        if (Math.round(total * 100) < vezes) return `O valor total é pequeno demais para ${vezes} parcelas.`;
        return null;
    }

    // Divide o total em parcelas iguais. Os centavos que sobram vão na primeira, para a soma
    // bater exata: 100 em 3 vezes = [33.34, 33.33, 33.33]
    function dividirEmParcelas(total, vezes) {
        const centavos = Math.round(total * 100);
        const parcela = Math.floor(centavos / vezes);
        return Array.from({ length: vezes }, (_, indice) => (
            (indice === 0 ? centavos - parcela * (vezes - 1) : parcela) / 100
        ));
    }

    // Monta só os campos que são guardados, já limpos
    function normalizarCampos({ tipo, valor, data, descricao, categoria, subcategoria }) {
        const cat = textoLimpo(categoria);
        return {
            tipo,
            valor: arredondarCentavos(valor),
            data,
            descricao: textoLimpo(descricao),
            categoria: cat,
            subcategoria: cat ? textoLimpo(subcategoria) : ""
        };
    }

    // Garante que toda movimentação salva tenha categoria e subcategoria (texto, "" se vazio)
    // e que toda saída tenha a situação do pagamento.
    // Movimentações registradas antes das categorias existirem não têm esses campos.
    // hoje ("AAAA-MM-DD"): usado só para saídas antigas, de antes do pagamento existir.
    function normalizarMovimentacao(mov, hoje = "") {
        const categoria = textoLimpo(mov.categoria);
        const subcategoria = categoria ? textoLimpo(mov.subcategoria) : "";
        const normalizada = normalizarPagamento({ ...mov, categoria, subcategoria }, hoje);
        // Recorrência inválida (ex.: dado corrompido) é descartada; a movimentação fica
        if ("recorrencia" in mov && !lerRecorrencia(mov.recorrencia)) delete normalizada.recorrencia;
        return normalizada;
    }

    // Saída: garante "pago" e "dataPagamento". Uma saída de antes do pagamento existir
    // (sem o campo "pago") é considerada paga se a data já chegou, e em aberto se é futura,
    // que era como ela contava no saldo. Entrada: tira esses campos (não existem nela).
    function normalizarPagamento(mov, hoje = "") {
        const normalizada = { ...mov };
        if (mov.tipo !== TIPO.SAIDA) {
            delete normalizada.pago;
            delete normalizada.dataPagamento;
            return normalizada;
        }
        const pago = typeof mov.pago === "boolean" ? mov.pago : (!hoje || mov.data <= hoje);
        normalizada.pago = pago;
        if (!pago) {
            normalizada.dataPagamento = "";
        } else if (!dataValida(mov.dataPagamento)) {
            normalizada.dataPagamento = hoje && mov.data > hoje ? hoje : mov.data;
        }
        return normalizada;
    }

    // ---------- Contas a pagar: situação de uma saída ----------

    // Paga, atrasada, vence hoje ou a vencer. null para entradas.
    function statusSaida(mov, hoje) {
        if (mov.tipo !== TIPO.SAIDA) return null;
        if (mov.pago) return STATUS.PAGA;
        if (mov.data < hoje) return STATUS.ATRASADA;
        if (mov.data === hoje) return STATUS.HOJE;
        return STATUS.A_VENCER;
    }

    function estaAtrasada(mov, hoje) {
        return statusSaida(mov, hoje) === STATUS.ATRASADA;
    }

    function emAberto(mov) {
        return mov.tipo === TIPO.SAIDA && mov.pago === false;
    }

    // Já mexeu no saldo atual? Entrada: a data já chegou. Saída: foi paga.
    // (Saída sem o campo "pago" conta pela data, como antes do pagamento existir.)
    function ehRealizada(mov, hoje) {
        if (mov.tipo === TIPO.SAIDA && typeof mov.pago === "boolean") return mov.pago;
        return mov.data <= hoje;
    }

    // Dias de uma data até outra ("2026-11-10" -> "2026-11-15" = 5; negativo se "fim" vem antes)
    function diasEntre(inicio, fim) {
        const emDias = (data) => Date.UTC(Number(data.slice(0, 4)), Number(data.slice(5, 7)) - 1, Number(data.slice(8))) / 86400000;
        return Math.round(emDias(fim) - emDias(inicio));
    }

    // Nome da situação para mostrar ao usuário (planilha e impressão)
    function nomeStatus(status) {
        return {
            [STATUS.PAGA]: "Paga",
            [STATUS.ATRASADA]: "Atrasada",
            [STATUS.HOJE]: "Vence hoje",
            [STATUS.A_VENCER]: "A vencer"
        }[status] || "";
    }

    // { grupo, parcela, total } válido, ou null
    function lerRecorrencia(recorrencia) {
        const grupo = Number(recorrencia?.grupo);
        const parcela = Number(recorrencia?.parcela);
        const total = Number(recorrencia?.total);
        if (!Number.isFinite(grupo) || !Number.isInteger(parcela) || !Number.isInteger(total)
            || parcela < 1 || total < parcela) {
            return null;
        }
        // parcelada: veio de "Parcelar" (um total dividido), e não de "Repetir todo mês"
        return { grupo, parcela, total, ...(recorrencia.parcelada === true ? { parcelada: true } : {}) };
    }

    // ---------- Categorias e subcategorias ----------

    function ordenarSemRepetir(textos) {
        return [...new Set(textos)].sort((a, b) => a.localeCompare(b, "pt-BR"));
    }

    // Categorias já usadas, sem repetir, em ordem alfabética
    function listarCategorias(lista) {
        return ordenarSemRepetir(lista.map((mov) => mov.categoria).filter(Boolean));
    }

    // Subcategorias já usadas dentro de uma categoria
    function listarSubcategorias(lista, categoria) {
        if (!categoria) return [];
        return ordenarSemRepetir(
            lista
                .filter((mov) => mov.categoria === categoria)
                .map((mov) => mov.subcategoria)
                .filter(Boolean)
        );
    }

    function existeSemCategoria(lista) {
        return lista.some((mov) => !mov.categoria);
    }

    function existeSemSubcategoria(lista, categoria) {
        return lista.some((mov) => mov.categoria === categoria && !mov.subcategoria);
    }

    // Se o texto já existe com outra combinação de maiúsculas/minúsculas, usa a versão existente
    function usarGrafiaExistente(texto, existentes) {
        if (!texto) return "";
        const igual = existentes.find(
            (item) => item.toLocaleLowerCase("pt-BR") === texto.toLocaleLowerCase("pt-BR")
        );
        return igual || texto;
    }

    // Se já existe "Alimentação" e a pessoa digitou "alimentação", usa a grafia que já existe
    // (vale também para a subcategoria, dentro da mesma categoria)
    function aplicarGrafiaExistente(lista, dados) {
        const categoria = usarGrafiaExistente(textoLimpo(dados.categoria), listarCategorias(lista));
        const subcategoria = usarGrafiaExistente(
            textoLimpo(dados.subcategoria),
            listarSubcategorias(lista, categoria)
        );
        return { ...dados, categoria, subcategoria };
    }

    // Texto da etiqueta no histórico: "Alimentação › Mercado", "Alimentação" ou ""
    function rotuloCategoria(mov) {
        if (!mov.categoria) return "";
        return mov.subcategoria ? `${mov.categoria} › ${mov.subcategoria}` : mov.categoria;
    }

    // ---------- Gerenciador de categorias ----------
    // Categorias cadastradas: [{ id, nome, subcategorias: [{ id, nome }] }], em ordem
    // alfabética. Os ids são únicos nos dois níveis. As funções devolvem listas NOVAS.

    function compararNomes(a, b) {
        return a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" });
    }

    // "Alimentação" e "alimentação " são o mesmo nome
    function mesmoNome(a, b) {
        return textoLimpo(a).toLocaleLowerCase("pt-BR") === textoLimpo(b).toLocaleLowerCase("pt-BR");
    }

    function ordenarCategorias(categorias) {
        return categorias
            .map((categoria) => ({ ...categoria, subcategorias: [...categoria.subcategorias].sort(compararNomes) }))
            .sort(compararNomes);
    }

    // Confere o que veio do armazenamento: nomes válidos, sem repetir, ids numéricos únicos
    function lerCategorias(dados) {
        if (!Array.isArray(dados)) return [];
        const ids = new Set();
        const idValido = (id) => Number.isFinite(id) && !ids.has(id);
        const nomeValido = (nome) => typeof nome === "string" && textoLimpo(nome)
            && textoLimpo(nome).length <= LIMITES.CATEGORIA_MAX;

        const categorias = [];
        dados.forEach((item) => {
            const id = Number(item?.id);
            if (!idValido(id) || !nomeValido(item.nome)
                || categorias.some((cat) => mesmoNome(cat.nome, item.nome))) return;
            ids.add(id);
            const subcategorias = [];
            (Array.isArray(item.subcategorias) ? item.subcategorias : []).forEach((sub) => {
                const idSub = Number(sub?.id);
                if (!idValido(idSub) || !nomeValido(sub.nome)
                    || subcategorias.some((atual) => mesmoNome(atual.nome, sub.nome))) return;
                ids.add(idSub);
                subcategorias.push({ id: idSub, nome: textoLimpo(sub.nome) });
            });
            const limite = limiteValido(item.limite) ? { limite: arredondarCentavos(item.limite) } : {};
            categorias.push({ id, nome: textoLimpo(item.nome), ...limite, subcategorias });
        });
        return ordenarCategorias(categorias);
    }

    // ---------- Limite de gastos por categoria (por mês) ----------

    // A partir de quanto do limite o app avisa que está perto
    const LIMITE_PERTO = 80; // %

    const SITUACAO_LIMITE = Object.freeze({ DENTRO: "dentro", PERTO: "perto", PASSOU: "passou" });

    function limiteValido(valor) {
        return Number.isFinite(valor) && Math.round(valor * 100) > 0 && valor <= LIMITES.VALOR_MAX;
    }

    function comLimite(categoria, valor) {
        if (limiteValido(valor)) return { ...categoria, limite: arredondarCentavos(valor) };
        const semLimite = { ...categoria };
        delete semLimite.limite;
        return semLimite;
    }

    // valores: Map de id da categoria -> limite (0 = sem limite). Quem não está no Map não muda.
    function definirLimites(categorias, valores) {
        return categorias.map((categoria) => (
            valores.has(categoria.id) ? comLimite(categoria, valores.get(categoria.id)) : categoria
        ));
    }

    // Saídas da categoria no mês, pagas e em aberto (o ajuste de saldo não é um gasto)
    function gastosDaCategoria(lista, nome, anoMes) {
        const saidas = lista.filter((mov) => mov.tipo === TIPO.SAIDA && !mov.ajuste
            && mov.data.slice(0, 7) === anoMes && mesmoNome(mov.categoria, nome));
        return { gasto: calcularResumo(saidas).saidas, aberto: calcularResumo(saidas.filter(emAberto)).saidas };
    }

    // Como está cada categoria com limite no mês, da mais perto de estourar para a mais folgada:
    // [{ id, nome, limite, gasto, aberto, diferenca, percentual, situacao }]
    function usoDosLimites(categorias, lista, anoMes) {
        return categorias
            .filter((categoria) => categoria.limite)
            .map(({ id, nome, limite }) => {
                const { gasto, aberto } = gastosDaCategoria(lista, nome, anoMes);
                // Conta em centavos: 230 de 100 dá 230%, e não 229,99%
                const centavosGastos = Math.round(gasto * 100);
                const centavosLimite = Math.round(limite * 100);
                const percentual = Math.floor(centavosGastos * 100 / centavosLimite);
                let situacao = SITUACAO_LIMITE.DENTRO;
                if (gasto > limite) situacao = SITUACAO_LIMITE.PASSOU;
                else if (percentual >= LIMITE_PERTO) situacao = SITUACAO_LIMITE.PERTO;
                return {
                    id, nome, limite, gasto, aberto, situacao,
                    diferenca: Math.abs(centavosLimite - centavosGastos) / 100,
                    // Para baixo: 99,9% não aparece como 100%. Passou por centavos: pelo menos 101%
                    percentual: gasto > limite ? Math.max(101, percentual) : percentual
                };
            })
            .sort((a, b) => b.gasto / b.limite - a.gasto / a.limite || compararNomes(a, b));
    }

    // Para o arquivo exportado: [{ categoria, valor }]
    function listarLimites(categorias) {
        return categorias.filter((item) => item.limite).map((item) => ({ categoria: item.nome, valor: item.limite }));
    }

    // Limites válidos do arquivo, sem repetir a categoria. Arquivo sem limites: lista vazia.
    function lerLimitesDoArquivo(conteudo) {
        const limites = [];
        (Array.isArray(conteudo?.limites) ? conteudo.limites : []).forEach((item) => {
            const categoria = typeof item?.categoria === "string" ? textoLimpo(item.categoria) : "";
            if (!categoria || categoria.length > LIMITES.CATEGORIA_MAX || !limiteValido(item.valor)
                || limites.some((atual) => mesmoNome(atual.categoria, categoria))) return;
            limites.push({ categoria, valor: arredondarCentavos(item.valor) });
        });
        return limites;
    }

    // Traz os limites do arquivo, criando a categoria que faltar. Os que a pessoa já definiu
    // ficam como estão, a não ser com substituirTudo (ficam só os do arquivo).
    // Devolve { categorias, novos, mantidos, mudou }.
    function importarLimites(categorias, limites, substituirTudo = false) {
        let resultado = substituirTudo ? categorias.map((item) => comLimite(item, 0)) : categorias;
        let novos = 0;
        let mantidos = 0;
        limites.forEach(({ categoria, valor }) => {
            let atual = resultado.find((item) => mesmoNome(item.nome, categoria));
            if (atual?.limite) {
                if (atual.limite !== valor) mantidos++;
                return;
            }
            if (!atual) {
                atual = { id: proximoIdCategoria(resultado), nome: categoria, subcategorias: [] };
                resultado = [...resultado, atual];
            }
            resultado = resultado.map((item) => (item.id === atual.id ? comLimite(item, valor) : item));
            novos++;
        });
        const mudou = JSON.stringify(listarLimites(ordenarCategorias(resultado))) !== JSON.stringify(listarLimites(categorias));
        return { categorias: mudou ? ordenarCategorias(resultado) : categorias, novos, mantidos, mudou };
    }

    // Próximo id livre (maior id dos dois níveis + 1)
    function proximoIdCategoria(categorias) {
        return categorias.reduce((maior, categoria) => Math.max(
            maior, categoria.id, ...categoria.subcategorias.map((sub) => sub.id)
        ), 0) + 1;
    }

    // Garante que toda categoria e subcategoria usada nas movimentações esteja cadastrada
    // (dados antigos, importação). Devolve { categorias, mudou }.
    function sincronizarCategorias(categorias, lista) {
        let proximo = proximoIdCategoria(categorias);
        let mudou = false;
        const resultado = categorias.map((categoria) => ({ ...categoria, subcategorias: [...categoria.subcategorias] }));

        lista.forEach((mov) => {
            if (!mov.categoria) return;
            let categoria = resultado.find((item) => mesmoNome(item.nome, mov.categoria));
            if (!categoria) {
                categoria = { id: proximo++, nome: mov.categoria, subcategorias: [] };
                resultado.push(categoria);
                mudou = true;
            }
            if (mov.subcategoria && !categoria.subcategorias.some((sub) => mesmoNome(sub.nome, mov.subcategoria))) {
                categoria.subcategorias.push({ id: proximo++, nome: mov.subcategoria });
                mudou = true;
            }
        });
        return { categorias: mudou ? ordenarCategorias(resultado) : categorias, mudou };
    }

    // Nome novo (ou renomeado) de categoria ou subcategoria. Erro ou null.
    // existentes: os outros nomes do mesmo nível (sem o atual de quem está sendo renomeado)
    function validarNomeCategoria(nome, existentes = []) {
        const limpo = textoLimpo(nome);
        if (!limpo) return "Informe o nome.";
        if (limpo.length > LIMITES.CATEGORIA_MAX) {
            return `O nome pode ter no máximo ${LIMITES.CATEGORIA_MAX} caracteres.`;
        }
        const igual = existentes.find((existente) => mesmoNome(existente, limpo));
        if (igual !== undefined) return `Já existe "${igual}".`;
        return null;
    }

    // Quantas movimentações usam a categoria (ou a subcategoria dentro dela)
    function contarUsoCategoria(lista, categoria, subcategoria = null) {
        return lista.filter((mov) => mesmoNome(mov.categoria, categoria)
            && (subcategoria === null || mesmoNome(mov.subcategoria, subcategoria))).length;
    }

    // Acha um id nos dois níveis: { categoria, subcategoria } (subcategoria null se o id é de categoria)
    function encontrarCategoria(categorias, id) {
        for (const categoria of categorias) {
            if (categoria.id === id) return { categoria, subcategoria: null };
            const subcategoria = categoria.subcategorias.find((sub) => sub.id === id);
            if (subcategoria) return { categoria, subcategoria };
        }
        return null;
    }

    // Cria uma categoria (idCategoria null) ou uma subcategoria dentro da categoria idCategoria.
    // Devolve { categorias, criada } ou { erro }.
    function criarCategoria(categorias, nome, idCategoria = null) {
        const limpo = textoLimpo(nome);
        const pai = idCategoria === null ? null : categorias.find((item) => item.id === idCategoria);
        if (idCategoria !== null && !pai) return { erro: "Categoria não encontrada." };

        const irmas = pai ? pai.subcategorias : categorias;
        const erro = validarNomeCategoria(limpo, irmas.map((item) => item.nome));
        if (erro) return { erro };

        const criada = { id: proximoIdCategoria(categorias), nome: limpo };
        const novas = pai
            ? categorias.map((item) => (item.id === pai.id
                ? { ...item, subcategorias: [...item.subcategorias, criada] }
                : item))
            : [...categorias, { ...criada, subcategorias: [] }];
        return { categorias: ordenarCategorias(novas), criada };
    }

    // Troca o nome no cadastro e em todas as movimentações que usavam o nome antigo.
    // Devolve { categorias, lista, alteradas, nome } ou { erro }.
    function renomearCategoria(categorias, lista, id, nome) {
        const achado = encontrarCategoria(categorias, id);
        if (!achado) return { erro: "Categoria não encontrada." };
        const { categoria, subcategoria } = achado;
        const atual = subcategoria || categoria;
        const limpo = textoLimpo(nome);

        const irmas = subcategoria ? categoria.subcategorias : categorias;
        const erro = validarNomeCategoria(limpo, irmas.filter((item) => item.id !== id).map((item) => item.nome));
        if (erro) return { erro };

        const novas = categorias.map((item) => {
            if (!subcategoria) return item.id === id ? { ...item, nome: limpo } : item;
            if (item.id !== categoria.id) return item;
            return { ...item, subcategorias: item.subcategorias.map((sub) => (sub.id === id ? { ...sub, nome: limpo } : sub)) };
        });

        let alteradas = 0;
        const novaLista = lista.map((mov) => {
            if (!mesmoNome(mov.categoria, categoria.nome)) return mov;
            if (!subcategoria) {
                alteradas++;
                return { ...mov, categoria: limpo };
            }
            if (!mesmoNome(mov.subcategoria, atual.nome)) return mov;
            alteradas++;
            return { ...mov, subcategoria: limpo };
        });

        return { categorias: ordenarCategorias(novas), lista: novaLista, alteradas, nome: limpo };
    }

    // Exclui do cadastro. As movimentações não são apagadas: ficam sem categoria
    // (excluir categoria, junto com as subcategorias dela) ou sem subcategoria.
    // Devolve { categorias, lista, alteradas } ou { erro }.
    function excluirCategoria(categorias, lista, id) {
        const achado = encontrarCategoria(categorias, id);
        if (!achado) return { erro: "Categoria não encontrada." };
        const { categoria, subcategoria } = achado;

        const novas = subcategoria
            ? categorias.map((item) => (item.id === categoria.id
                ? { ...item, subcategorias: item.subcategorias.filter((sub) => sub.id !== id) }
                : item))
            : categorias.filter((item) => item.id !== id);

        let alteradas = 0;
        const novaLista = lista.map((mov) => {
            if (!mesmoNome(mov.categoria, categoria.nome)) return mov;
            if (!subcategoria) {
                alteradas++;
                return { ...mov, categoria: "", subcategoria: "" };
            }
            if (!mesmoNome(mov.subcategoria, subcategoria.nome)) return mov;
            alteradas++;
            return { ...mov, subcategoria: "" };
        });

        return { categorias: novas, lista: novaLista, alteradas };
    }

    // "3/12" para a terceira de doze parcelas; "" se não for recorrente
    function rotuloParcela(mov) {
        return mov.recorrencia ? `${mov.recorrencia.parcela}/${mov.recorrencia.total}` : "";
    }

    // ---------- Criar, editar e excluir ----------
    // Todas devolvem uma NOVA lista, sem alterar a original

    function adicionarMovimentacao(lista, dados, id) {
        return [...lista, { id, ...normalizarCampos(dados) }];
    }

    // Novo estado do pagamento de uma saída: só muda se "pago" foi informado (true/false).
    // Marcar como paga grava a data de hoje; desmarcar apaga a data.
    function aplicarPagamento(mov, pago, hoje) {
        if (mov.tipo !== TIPO.SAIDA || typeof pago !== "boolean" || pago === mov.pago) return mov;
        return { ...mov, pago, dataPagamento: pago ? hoje : "" };
    }

    // Troca os campos da movimentação com esse id e registra quando foi alterada.
    // dados.pago (opcional, só saídas) marca ou desmarca o pagamento; hoje = data do pagamento.
    // Uma entrada que vira saída fica em aberto (a não ser que dados.pago diga outra coisa).
    function editarMovimentacao(lista, id, dados, dataModificacao, hoje = "") {
        return lista.map((mov) => {
            if (mov.id !== id) return mov;
            const editada = { ...mov, ...normalizarCampos(dados), dataModificacao };
            if (editada.tipo === TIPO.SAIDA && typeof editada.pago !== "boolean") {
                editada.pago = false;
                editada.dataPagamento = "";
            }
            return aplicarPagamento(normalizarPagamento(editada, hoje), dados.pago, hoje);
        });
    }

    // Marca as saídas como pagas hoje (as que já estavam pagas continuam com a data delas;
    // entradas não mudam)
    function marcarComoPagas(lista, ids, hoje) {
        const marcar = new Set(ids);
        return lista.map((mov) => (marcar.has(mov.id) ? aplicarPagamento(mov, true, hoje) : mov));
    }

    // Volta as saídas para "em aberto"
    function desmarcarPagamento(lista, ids) {
        const desmarcar = new Set(ids);
        return lista.map((mov) => (desmarcar.has(mov.id) ? aplicarPagamento(mov, false, "") : mov));
    }

    // O botão redondo do histórico: paga se está em aberto, volta para em aberto se está paga
    function alternarPagamento(lista, id, hoje) {
        const mov = lista.find((item) => item.id === id);
        if (!mov || mov.tipo !== TIPO.SAIDA) return lista;
        return mov.pago ? desmarcarPagamento(lista, [id]) : marcarComoPagas(lista, [id], hoje);
    }

    function excluirMovimentacao(lista, id) {
        return lista.filter((mov) => mov.id !== id);
    }

    // Exclui várias de uma vez (seleção múltipla no histórico)
    function excluirMovimentacoes(lista, ids) {
        const excluir = new Set(ids);
        return lista.filter((mov) => !excluir.has(mov.id));
    }

    // ---------- Recorrência ("Repetir todo mês") ----------

    // "2026-02" + dia 31 -> "2026-02-28" (o mês não tem dia 31: usa o último dia)
    function diaNoMes(anoMes, dia) {
        const ultimo = Number(ultimoDiaDoMes(anoMes).slice(8));
        return `${anoMes}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
    }

    // Mesmo dia, "meses" para frente. "dia" mantém o dia original de uma série do dia 31.
    function somarMeses(data, meses, dia = Number(data.slice(8))) {
        return diaNoMes(deslocarMes(data.slice(0, 7), meses), dia);
    }

    // O que "Repetir todo mês" vai criar, para mostrar no formulário antes de salvar
    function resumirRecorrencia(data, valor, repeticoes) {
        const dia = Number(data.slice(8));
        return {
            dia,
            primeira: data,
            ultima: somarMeses(data, repeticoes - 1),
            total: Math.round(arredondarCentavos(valor) * 100) * repeticoes / 100,
            ajustaFimDoMes: dia > 28
        };
    }

    // Cria a movimentação (repeticoes = 1) ou a série, uma por mês, no mesmo dia.
    // Na série, os ids são id, id + 1, id + 2... e o grupo é o id da primeira.
    // Saídas: opcoes = { paga, hoje }. "Já está paga" vale só para a primeira; a data do
    // pagamento é o vencimento, ou hoje se o vencimento ainda não chegou (paga adiantada).
    // As outras parcelas ficam em aberto.
    // opcoes.parcelar: dados.valor é o total da compra, dividido entre as parcelas.
    function criarMovimentacoes(dados, id, repeticoes = 1, { paga = false, hoje = "", parcelar = false } = {}) {
        const campos = normalizarCampos(dados);
        const valores = parcelar ? dividirEmParcelas(campos.valor, repeticoes) : null;
        const pagamento = (indice) => {
            if (campos.tipo !== TIPO.SAIDA) return {};
            return paga && indice === 0
                ? { pago: true, dataPagamento: !hoje || campos.data <= hoje ? campos.data : hoje }
                : { pago: false, dataPagamento: "" };
        };
        if (repeticoes <= 1) return [{ id, ...campos, ...pagamento(0) }];
        return Array.from({ length: repeticoes }, (_, indice) => ({
            id: id + indice,
            ...campos,
            valor: valores ? valores[indice] : campos.valor,
            data: somarMeses(campos.data, indice),
            ...pagamento(indice),
            recorrencia: { grupo: id, parcela: indice + 1, total: repeticoes, ...(parcelar ? { parcelada: true } : {}) }
        }));
    }

    function adicionarMovimentacoes(lista, novas) {
        return [...lista, ...novas];
    }

    // Parcelas seguintes da mesma série (parcela maior que a desta).
    // Saídas já pagas ficam de fora: editar ou excluir "as próximas" não mexe no que já foi pago.
    function proximasDaSerie(lista, id) {
        const base = lista.find((mov) => mov.id === id);
        if (!base?.recorrencia) return [];
        return lista.filter((mov) => mov.id !== id
            && mov.recorrencia?.grupo === base.recorrencia.grupo
            && mov.recorrencia.parcela > base.recorrencia.parcela
            && !(mov.tipo === TIPO.SAIDA && mov.pago === true));
    }

    // Edita esta parcela e as próximas da série (as pagas não mudam): tipo, valor, descrição
    // e categoria passam para todas; se o dia mudou, as próximas passam para esse dia (cada uma
    // no seu mês). O pagamento (dados.pago) só vale para esta parcela.
    function editarSerie(lista, id, dados, dataModificacao, hoje = "") {
        const base = lista.find((mov) => mov.id === id);
        if (!base) return lista;

        const proximas = new Set(proximasDaSerie(lista, id).map((mov) => mov.id));
        const campos = normalizarCampos(dados);
        const novoDia = Number(campos.data.slice(8));
        const mudouDia = novoDia !== Number(base.data.slice(8));
        // Só passa adiante se mudou: as parcelas podem ter valores diferentes (centavos da primeira)
        const mudouValor = campos.valor !== base.valor;

        return editarMovimentacao(lista, id, dados, dataModificacao, hoje).map((mov) => {
            if (!proximas.has(mov.id)) return mov;
            const editada = {
                ...mov,
                tipo: campos.tipo,
                valor: mudouValor ? campos.valor : mov.valor,
                descricao: campos.descricao,
                categoria: campos.categoria,
                subcategoria: campos.subcategoria,
                data: mudouDia ? diaNoMes(mov.data.slice(0, 7), novoDia) : mov.data,
                dataModificacao
            };
            // Uma entrada que vira saída fica em aberto
            if (editada.tipo === TIPO.SAIDA && typeof editada.pago !== "boolean") editada.pago = false;
            return normalizarPagamento(editada, hoje);
        });
    }

    // Exclui esta parcela e as próximas da série (as anteriores ficam)
    function excluirSerie(lista, id) {
        return excluirMovimentacoes(lista, [id, ...proximasDaSerie(lista, id).map((mov) => mov.id)]);
    }

    // ---------- #18 Saldo ----------

    // Soma em centavos (números inteiros) para evitar erros de ponto flutuante:
    // em JavaScript 0.1 + 0.2 = 0.30000000000000004, o que fazia um saldo zerado
    // aparecer como "-R$ 0,00" em vermelho
    function calcularResumo(lista) {
        let entradasCentavos = 0;
        let saidasCentavos = 0;

        lista.forEach((mov) => {
            const centavos = Math.round(mov.valor * 100);
            if (mov.tipo === TIPO.ENTRADA) {
                entradasCentavos += centavos;
            } else if (mov.tipo === TIPO.SAIDA) {
                saidasCentavos += centavos;
            }
        });

        return {
            entradas: entradasCentavos / 100,
            saidas: saidasCentavos / 100,
            saldo: (entradasCentavos - saidasCentavos) / 100
        };
    }

    // ---------- Movimentações futuras e saldo previsto ----------

    // Futura = data depois de hoje. Comparar texto funciona porque o formato é AAAA-MM-DD.
    function ehFutura(mov, hoje) {
        return mov.data > hoje;
    }

    // Contas a pagar (só saídas): pagas, a pagar (em aberto) e, dentro do a pagar, as atrasadas.
    // Somas em centavos, como em calcularResumo.
    function calcularContas(lista, hoje) {
        const centavos = { pagas: 0, aPagar: 0, atrasadas: 0 };
        const quantidade = { pagas: 0, aPagar: 0, atrasadas: 0 };

        lista.forEach((mov) => {
            if (mov.tipo !== TIPO.SAIDA) return;
            const valor = Math.round(mov.valor * 100);
            if (ehRealizada(mov, hoje)) {
                centavos.pagas += valor;
                quantidade.pagas += 1;
                return;
            }
            centavos.aPagar += valor;
            quantidade.aPagar += 1;
            if (mov.data < hoje) {
                centavos.atrasadas += valor;
                quantidade.atrasadas += 1;
            }
        });

        return {
            pagas: centavos.pagas / 100,
            aPagar: centavos.aPagar / 100,
            atrasadas: centavos.atrasadas / 100,
            quantidadePagas: quantidade.pagas,
            quantidadeAPagar: quantidade.aPagar,
            quantidadeAtrasadas: quantidade.atrasadas
        };
    }

    // Próxima saída em aberto a vencer (hoje ou depois), ou null
    function proximoVencimento(lista, hoje) {
        return lista
            .filter((mov) => emAberto(mov) && mov.data >= hoje)
            .reduce((proxima, mov) => {
                if (!proxima) return mov;
                if (mov.data !== proxima.data) return mov.data < proxima.data ? mov : proxima;
                return mov.id < proxima.id ? mov : proxima;
            }, null);
    }

    // Visão geral:
    // - entradas, saídas e saldo: só o que já aconteceu (entradas com data até hoje e
    //   saídas pagas)
    // - saldoPrevisto: inclui também as entradas futuras e as saídas em aberto
    // - contas: pagas, a pagar e atrasadas; proximo: o próximo vencimento em aberto
    function calcularResumoGeral(lista, hoje) {
        const realizadas = lista.filter((mov) => ehRealizada(mov, hoje));
        return {
            ...calcularResumo(realizadas),
            saldoPrevisto: calcularResumo(lista).saldo,
            quantidadeFuturas: lista.filter((mov) => mov.tipo !== TIPO.SAIDA && !ehRealizada(mov, hoje)).length,
            contas: calcularContas(lista, hoje),
            proximo: proximoVencimento(lista, hoje)
        };
    }

    // ---------- Visão mensal ----------

    // "2026-02" -> "2026-02-28" (considera ano bissexto)
    function ultimoDiaDoMes(anoMes) {
        const [ano, mes] = anoMes.split("-").map(Number);
        // Dia 0 do mês seguinte = último dia deste mês
        const dia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
        return `${anoMes}-${String(dia).padStart(2, "0")}`;
    }

    // Anda meses para frente (positivo) ou para trás (negativo): ("2026-12", 1) -> "2027-01"
    function deslocarMes(anoMes, quantidade) {
        const [ano, mes] = anoMes.split("-").map(Number);
        const total = ano * 12 + (mes - 1) + quantidade;
        const novoAno = Math.floor(total / 12);
        const novoMes = (total % 12) + 1;
        return `${novoAno}-${String(novoMes).padStart(2, "0")}`;
    }

    // O mês já terminou, é o mês de hoje ou ainda vai chegar?
    function situacaoDoMes(anoMes, hoje) {
        const mesDeHoje = hoje.slice(0, 7);
        if (anoMes < mesDeHoje) return SITUACAO_MES.PASSADO;
        if (anoMes > mesDeHoje) return SITUACAO_MES.FUTURO;
        return SITUACAO_MES.ATUAL;
    }

    // Período escolhido na visão mensal: as duas datas precisam existir e o fim não pode
    // vir antes do início. Retorna uma mensagem de erro, ou null se estiver tudo certo.
    function validarPeriodo(inicio, fim) {
        if (!dataValida(inicio) || !dataValida(fim)) {
            return "Informe a data inicial e a final.";
        }
        if (fim < inicio) {
            return "A data final não pode ser antes da inicial.";
        }
        return null;
    }

    // Resumo de um período (datas "AAAA-MM-DD", incluindo o primeiro e o último dia):
    // - entradas, saídas e resultado: só as movimentações do período (inclusive as futuras)
    // - saldoInicial: saldo acumulado antes do primeiro dia
    // - saldoFinal: saldo acumulado até o último dia (previsto, se o período não acabou)
    // - situacao: o período já terminou, está acontecendo ou ainda vai começar
    function calcularResumoPeriodo(lista, inicio, fim, hoje) {
        const doPeriodo = lista.filter((mov) => mov.data >= inicio && mov.data <= fim);
        const { entradas, saidas, saldo } = calcularResumo(doPeriodo);

        let situacao = SITUACAO_MES.ATUAL;
        if (fim < hoje) situacao = SITUACAO_MES.PASSADO;
        else if (inicio > hoje) situacao = SITUACAO_MES.FUTURO;

        return {
            entradas,
            saidas,
            resultado: saldo,
            saldoInicial: calcularResumo(lista.filter((mov) => mov.data < inicio)).saldo,
            saldoFinal: calcularResumo(lista.filter((mov) => mov.data <= fim)).saldo,
            quantidade: doPeriodo.length,
            quantidadeFuturas: doPeriodo.filter((mov) => ehFutura(mov, hoje)).length,
            contas: calcularContas(doPeriodo, hoje),
            situacao
        };
    }

    // Resumo de um mês ("AAAA-MM"): é o resumo do período do dia 1 ao último dia
    function calcularResumoMensal(lista, anoMes, hoje) {
        return {
            ...calcularResumoPeriodo(lista, `${anoMes}-01`, ultimoDiaDoMes(anoMes), hoje),
            situacao: situacaoDoMes(anoMes, hoje)
        };
    }

    // ---------- #19 Histórico: filtros e ordenação ----------

    // Filtro que não foi informado vale como "todos".
    // dataInicio e dataFim ("AAAA-MM-DD") limitam o período; "" = sem limite.
    function completarFiltros(filtros = {}) {
        return {
            tipo: filtros.tipo ?? FILTRO_TODOS.TIPO,
            mes: filtros.mes ?? FILTRO_TODOS.MES,
            categoria: filtros.categoria ?? FILTRO_TODOS.CATEGORIA,
            subcategoria: filtros.subcategoria ?? FILTRO_TODOS.SUBCATEGORIA,
            dataInicio: filtros.dataInicio ?? "",
            dataFim: filtros.dataFim ?? "",
            quando: filtros.quando ?? FILTRO_TODOS.QUANDO,
            situacao: filtros.situacao ?? FILTRO_TODOS.SITUACAO,
            texto: textoLimpo(filtros.texto),
            soDescricao: filtros.soDescricao === true // busca sem olhar as categorias
        };
    }

    // "Açaí" -> "acai": a busca não diferencia acentos nem maiúsculas
    function paraBusca(texto) {
        return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    }

    // Todas as palavras precisam aparecer na descrição, na categoria ou na subcategoria, em qualquer ordem
    function passaNaBusca(mov, palavras, soDescricao) {
        const conteudo = paraBusca((soDescricao ? [mov.descricao] : [mov.descricao, mov.categoria, mov.subcategoria]).filter(Boolean).join(" "));
        return palavras.every((palavra) => conteudo.includes(palavra));
    }

    // Filtro "Situação": qualquer valor diferente de "todas" mostra só saídas
    function passaNaSituacao(mov, situacao, hoje) {
        switch (situacao) {
        case FILTRO_SITUACAO.EM_ABERTO: return mov.tipo === TIPO.SAIDA && !ehRealizada(mov, hoje);
        case FILTRO_SITUACAO.ATRASADAS: return mov.tipo === TIPO.SAIDA && !ehRealizada(mov, hoje) && mov.data < hoje;
        case FILTRO_SITUACAO.PAGAS: return mov.tipo === TIPO.SAIDA && ehRealizada(mov, hoje);
        default: return true;
        }
    }

    // A subcategoria só vale quando uma categoria específica foi escolhida
    function categoriaEspecifica(categoria) {
        return categoria !== FILTRO_TODOS.CATEGORIA && categoria !== FILTRO_SEM;
    }

    function passaNosFiltros(mov, { tipo, mes, categoria, subcategoria, dataInicio, dataFim, quando, situacao }, hoje) {
        if (tipo !== FILTRO_TODOS.TIPO && mov.tipo !== tipo) return false;
        if (!passaNaSituacao(mov, situacao, hoje)) return false;
        if (quando === QUANDO.FUTURAS && !ehFutura(mov, hoje)) return false;
        if (quando === QUANDO.REALIZADAS && ehFutura(mov, hoje)) return false;
        if (mes !== FILTRO_TODOS.MES && !mov.data.startsWith(mes)) return false;
        if (dataInicio && mov.data < dataInicio) return false;
        if (dataFim && mov.data > dataFim) return false;

        if (categoria === FILTRO_SEM) {
            return !mov.categoria;
        }
        if (!categoriaEspecifica(categoria)) {
            return true;
        }
        if (mov.categoria !== categoria) return false;

        if (subcategoria === FILTRO_SEM) return !mov.subcategoria;
        if (subcategoria !== FILTRO_TODOS.SUBCATEGORIA) return mov.subcategoria === subcategoria;
        return true;
    }

    // hoje ("AAAA-MM-DD") só é usado pelos filtros "Quando" (futuras / já aconteceram)
    // e "Situação" (em aberto / atrasadas / pagas)
    function filtrarMovimentacoes(lista, filtros, hoje = "") {
        const completos = completarFiltros(filtros);
        const palavras = paraBusca(completos.texto).split(/\s+/).filter(Boolean);
        return lista.filter((mov) => passaNosFiltros(mov, completos, hoje) && passaNaBusca(mov, palavras, completos.soDescricao));
    }

    function filtroAtivo(filtros) {
        const { tipo, mes, categoria, subcategoria, dataInicio, dataFim, quando, situacao, texto } = completarFiltros(filtros);
        return Boolean(texto)
            || tipo !== FILTRO_TODOS.TIPO
            || quando !== FILTRO_TODOS.QUANDO
            || situacao !== FILTRO_TODOS.SITUACAO
            || mes !== FILTRO_TODOS.MES
            || Boolean(dataInicio)
            || Boolean(dataFim)
            || categoria !== FILTRO_TODOS.CATEGORIA
            || (categoriaEspecifica(categoria) && subcategoria !== FILTRO_TODOS.SUBCATEGORIA);
    }

    // Mais recente primeiro: ordena pela data e, no mesmo dia, pela ordem de registro (id).
    // crescente = true: a mais próxima primeiro (usado ao ver só as futuras)
    function ordenarHistorico(lista, crescente = false) {
        const sentido = crescente ? -1 : 1;
        return [...lista].sort((a, b) => {
            if (a.data !== b.data) return (a.data < b.data ? 1 : -1) * sentido;
            return (b.id - a.id) * sentido;
        });
    }

    // Ordem cronológica (exportar e imprimir o filtro): a data mais antiga primeiro
    function ordenarPorData(lista) {
        return [...lista].sort((a, b) => (a.data === b.data ? a.id - b.id : (a.data < b.data ? -1 : 1)));
    }

    // Meses ("AAAA-MM") que têm movimentação, do mais recente para o mais antigo
    function listarMeses(lista) {
        return [...new Set(lista.map((mov) => mov.data.slice(0, 7)))].sort().reverse();
    }

    // ---------- Períodos de meses (relatórios, exportar e importar) ----------

    // "2026-11" é um mês válido; "2026-13" e "2026-1" não
    function anoMesValido(anoMes) {
        return typeof anoMes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(anoMes);
    }

    // Primeiro e último mês com movimentação: { inicio, fim }, ou null se a lista estiver vazia
    function limitesDosMeses(lista) {
        if (lista.length === 0) return null;
        const meses = lista.map((mov) => mov.data.slice(0, 7)).sort();
        return { inicio: meses[0], fim: meses[meses.length - 1] };
    }

    // Anos que têm movimentação, do mais recente para o mais antigo
    function listarAnos(lista) {
        return [...new Set(lista.map((mov) => mov.data.slice(0, 4)))].sort().reverse();
    }

    // Todos os meses do intervalo, em ordem: ("2026-11", "2027-01") -> ["2026-11", "2026-12", "2027-01"]
    function listarMesesEntre(inicio, fim) {
        const meses = [];
        for (let mes = inicio; mes <= fim; mes = deslocarMes(mes, 1)) {
            meses.push(mes);
        }
        return meses;
    }

    // Transforma a escolha da tela em um intervalo { inicio, fim } ("AAAA-MM"), ou { erro }.
    //   { tipo: "mes", mes }               um mês
    //   { tipo: "meses", inicio, fim }     vários meses seguidos
    //   { tipo: "ano", ano }               janeiro a dezembro do ano
    //   { tipo: "tudo" }                   do primeiro ao último mês da lista
    //   { tipo: "ultimos12" }              os 12 meses que terminam no mês de hoje
    function resolverPeriodo(escolha, lista, hoje) {
        switch (escolha?.tipo) {
        case TIPO_PERIODO.MES:
            if (!anoMesValido(escolha.mes)) return { erro: "Escolha o mês." };
            return { inicio: escolha.mes, fim: escolha.mes };
        case TIPO_PERIODO.MESES:
            if (!anoMesValido(escolha.inicio) || !anoMesValido(escolha.fim)) {
                return { erro: "Escolha o mês inicial e o final." };
            }
            if (escolha.fim < escolha.inicio) {
                return { erro: "O mês final não pode ser antes do inicial." };
            }
            return { inicio: escolha.inicio, fim: escolha.fim };
        case TIPO_PERIODO.ANO:
            if (!/^\d{4}$/.test(String(escolha.ano))) return { erro: "Escolha o ano." };
            return { inicio: `${escolha.ano}-01`, fim: `${escolha.ano}-12` };
        case TIPO_PERIODO.TUDO:
            return limitesDosMeses(lista) || { erro: "Não há movimentações." };
        case TIPO_PERIODO.ULTIMOS_12: {
            const mesDeHoje = hoje.slice(0, 7);
            return { inicio: deslocarMes(mesDeHoje, -11), fim: mesDeHoje };
        }
        case TIPO_PERIODO.PROXIMOS_12: {
            const mesDeHoje = hoje.slice(0, 7);
            return { inicio: mesDeHoje, fim: deslocarMes(mesDeHoje, 11) };
        }
        default:
            return { erro: "Escolha um período." };
        }
    }

    function estaNoPeriodo(mov, { inicio, fim }) {
        const mes = mov.data.slice(0, 7);
        return mes >= inicio && mes <= fim;
    }

    function filtrarPorPeriodo(lista, periodo) {
        return lista.filter((mov) => estaNoPeriodo(mov, periodo));
    }

    function ehAnoInteiro({ inicio, fim }) {
        return inicio.slice(0, 4) === fim.slice(0, 4) && inicio.endsWith("-01") && fim.endsWith("-12");
    }

    // "Novembro de 2026" | "Ano de 2026" | "Janeiro a Março de 2026" | "Novembro de 2025 a Março de 2026"
    function descreverPeriodo(periodo) {
        const { inicio, fim } = periodo;
        if (inicio === fim) return formatarMes(inicio);
        if (ehAnoInteiro(periodo)) return `Ano de ${inicio.slice(0, 4)}`;
        if (inicio.slice(0, 4) === fim.slice(0, 4)) {
            return `${formatarMes(inicio).split(" ")[0]} a ${formatarMes(fim)}`;
        }
        return `${formatarMes(inicio)} a ${formatarMes(fim)}`;
    }

    // Versão curta, que cabe na descrição do ajuste: "11/2026" | "2026" | "01/2026 a 03/2026"
    function descreverPeriodoCurto(periodo) {
        const curto = (anoMes) => `${anoMes.slice(5)}/${anoMes.slice(0, 4)}`;
        if (periodo.inicio === periodo.fim) return curto(periodo.inicio);
        if (ehAnoInteiro(periodo)) return periodo.inicio.slice(0, 4);
        return `${curto(periodo.inicio)} a ${curto(periodo.fim)}`;
    }

    // Parte do nome do arquivo: "2026-11" | "2026" | "2026-01_a_2026-03"
    function nomeArquivoPeriodo(periodo) {
        if (periodo.inicio === periodo.fim) return periodo.inicio;
        if (ehAnoInteiro(periodo)) return periodo.inicio.slice(0, 4);
        return `${periodo.inicio}_a_${periodo.fim}`;
    }

    // Rótulo do mês no eixo dos gráficos: "Mar" ou, com o ano, "Mar/26"
    function rotuloCurtoMes(anoMes, comAno = false) {
        const nome = NOMES_MESES[Number(anoMes.slice(5)) - 1].slice(0, 3);
        return comAno ? `${nome}/${anoMes.slice(2, 4)}` : nome;
    }

    // ---------- Exportar e remover um período ----------

    // Só dá para remover meses que já terminaram: o mês atual e os seguintes ainda mudam
    // (e o ajuste, que fica no último dia do período, precisa ser uma data que já passou)
    function validarRemocaoDoPeriodo(periodo, hoje) {
        if (periodo.fim >= hoje.slice(0, 7)) {
            return "Só dá para remover meses que já terminaram. Escolha um período antes do mês atual.";
        }
        return null;
    }

    // Separa as movimentações do período (que vão para o arquivo e saem do CashFlow) das que ficam
    function removerPeriodo(lista, periodo) {
        return {
            restantes: lista.filter((mov) => !estaNoPeriodo(mov, periodo)),
            removidas: filtrarPorPeriodo(lista, periodo)
        };
    }

    // Movimentação "Ajuste de saldo": guarda o resultado do período removido, no último dia
    // dele, para o saldo de hoje e dos meses seguintes continuar igual.
    // Devolve { movimentacao } (null se o resultado for zero) ou { erro }.
    function criarAjusteDeSaldo(removidas, periodo, id) {
        const { saldo } = calcularResumo(removidas);
        if (saldo === 0) return { movimentacao: null };

        const valor = Math.abs(saldo);
        if (valor > LIMITES.VALOR_MAX) {
            return { erro: `O resultado do período passa de ${formatarMoeda(LIMITES.VALOR_MAX)}. Escolha um período menor.` };
        }

        return {
            movimentacao: {
                id,
                tipo: saldo > 0 ? TIPO.ENTRADA : TIPO.SAIDA,
                valor,
                data: ultimoDiaDoMes(periodo.fim),
                descricao: `Saldo de ${descreverPeriodoCurto(periodo)}`,
                categoria: CATEGORIA_AJUSTE,
                subcategoria: "",
                // Um ajuste de saída já conta no saldo: fica como paga no último dia do período
                ...(saldo < 0 ? { pago: true, dataPagamento: ultimoDiaDoMes(periodo.fim) } : {}),
                ajuste: { inicio: periodo.inicio, fim: periodo.fim, quantidade: removidas.length }
            }
        };
    }

    function ehAjuste(mov) {
        return Boolean(mov.ajuste);
    }

    // ---------- Exportar e importar ----------

    // periodo: { inicio, fim } exportado (null = todos os dados)
    // eventos: eventos da Agenda que vão junto (null = o arquivo não leva a agenda)
    // notas: notas que vão junto (null = o arquivo não leva as notas)
    // limites: limites por categoria, de listarLimites (só entram se houver algum)
    function montarExportacao(lista, exportadoEm, periodo = null, eventos = null, notas = null, limites = []) {
        const { entradas, saidas, saldo } = calcularResumo(lista);
        return {
            app: "cashflow",
            versao: VERSAO_EXPORTACAO,
            exportadoEm,
            periodo: periodo ? { inicio: periodo.inicio, fim: periodo.fim } : null,
            resumo: {
                quantidade: lista.length,
                entradas,
                saidas,
                resultado: saldo,
                // Saídas em aberto (a data não importa aqui: só se foi paga ou não)
                aPagar: calcularResumo(lista.filter(emAberto)).saidas,
                ...(eventos ? { eventos: eventos.length } : {}),
                ...(notas ? { notas: notas.length } : {})
            },
            movimentacoes: lista,
            ...(eventos ? { eventos } : {}),
            ...(notas ? { notas } : {}),
            ...(limites.length ? { limites } : {})
        };
    }

    // { inicio, fim } válido, ou null
    function lerPeriodo(periodo) {
        if (!anoMesValido(periodo?.inicio) || !anoMesValido(periodo?.fim) || periodo.fim < periodo.inicio) {
            return null;
        }
        return { inicio: periodo.inicio, fim: periodo.fim };
    }

    // Confere o conteúdo do arquivo e devolve { lista, ignoradas, periodo, origem } ou { erro }.
    // Aceita o formato exportado pelo CashFlow e pela Coinn ({ movimentacoes: [...] }), só a lista, ou um
    // arquivo da Agenda de Pagamentos ({ despesas: [...] }: cada despesa vira uma saída).
    // Arquivos antigos (v1) não têm categoria: as movimentações ficam sem categoria.
    // Saídas sem "pago" (arquivos v1 a v3) ficam pagas se a data já chegou (hoje).
    // periodo: o período informado no arquivo (v3), ou null.
    function lerMovimentacoesImportadas(conteudo, gerarId, hoje = "") {
        const daAgenda = !Array.isArray(conteudo) && Array.isArray(conteudo?.despesas)
            && !Array.isArray(conteudo?.movimentacoes);
        const itens = Array.isArray(conteudo) ? conteudo : (daAgenda ? conteudo.despesas : conteudo?.movimentacoes);
        if (!Array.isArray(itens)) {
            return { erro: "Arquivo não reconhecido. Use um arquivo exportado pelo CashFlow (ou pela Coinn) ou pela Agenda de Pagamentos." };
        }

        const lista = [];
        const idsUsados = new Set();
        let ignoradas = 0;

        itens.forEach((item, indice) => {
            const categoria = textoLimpo(item?.categoria);
            const dados = {
                tipo: daAgenda ? TIPO.SAIDA : item?.tipo,
                valor: Number(item?.valor),
                data: item?.data,
                descricao: textoLimpo(item?.descricao),
                categoria,
                // Subcategoria sem categoria não faz sentido: descarta só a subcategoria
                subcategoria: categoria ? textoLimpo(item?.subcategoria) : ""
            };

            // Reaproveita a mesma validação do formulário
            if (validarMovimentacao(dados) !== null) {
                ignoradas++;
                return;
            }

            // Mantém o id original; cria outro se faltar ou se estiver repetido
            let id = Number(item.id);
            if (!Number.isFinite(id) || idsUsados.has(id)) {
                id = gerarId(indice);
            }
            idsUsados.add(id);

            const pagamento = typeof item.pago === "boolean"
                ? { pago: item.pago, dataPagamento: item.dataPagamento }
                : {};
            const movimentacao = normalizarPagamento({ id, ...normalizarCampos(dados), ...pagamento }, hoje);
            if (typeof item.dataModificacao === "string") {
                movimentacao.dataModificacao = item.dataModificacao;
            }
            const ajuste = lerPeriodo(item.ajuste);
            if (ajuste) {
                movimentacao.ajuste = { ...ajuste, quantidade: Number(item.ajuste.quantidade) || 0 };
            }
            const recorrencia = lerRecorrencia(item.recorrencia);
            if (recorrencia) movimentacao.recorrencia = recorrencia;
            if (typeof item.idBanco === "string" && item.idBanco) movimentacao.idBanco = item.idBanco.slice(0, 100);
            lista.push(movimentacao);
        });

        // Um arquivo só com eventos da Agenda ou só com notas (sem movimentações) também vale
        const temOutrosDados = [conteudo?.eventos, conteudo?.notas].some((itens) => Array.isArray(itens) && itens.length > 0);
        if (lista.length === 0 && !temOutrosDados) {
            return { erro: "Nenhuma movimentação válida encontrada no arquivo." };
        }
        return {
            lista,
            ignoradas,
            periodo: Array.isArray(conteudo) ? null : lerPeriodo(conteudo.periodo),
            origem: daAgenda ? "agenda" : "cashflow"
        };
    }

    // ---------- Juntar a importação com os dados atuais ----------

    function chaveConteudo(mov) {
        return JSON.stringify(CAMPOS_CONTEUDO.map((campo) => mov[campo]));
    }

    function mesmoConteudo(a, b) {
        return chaveConteudo(a) === chaveConteudo(b);
    }

    // Campos diferentes entre a movimentação atual e a do arquivo: [{ campo, atual, arquivo }]
    function diferencasDeConteudo(atual, arquivo) {
        return CAMPOS_CONTEUDO
            .filter((campo) => atual[campo] !== arquivo[campo])
            .map((campo) => ({ campo, atual: atual[campo], arquivo: arquivo[campo] }));
    }

    // Separa as movimentações do arquivo em:
    // - iguais: já existem no CashFlow (mesmo id e mesmo conteúdo, ou outro id com o mesmo conteúdo)
    // - conflitos: mesmo id de uma movimentação atual, mas com algum campo diferente
    // - novas: o resto, que pode ser adicionado sem problema
    // O mesmo conteúdo com outro id só conta como "igual" uma vez para cada movimentação atual
    // (duas compras iguais no mesmo dia no arquivo, e só uma no CashFlow = uma igual e uma nova).
    function compararImportacao(atuais, importadas) {
        const porId = new Map(atuais.map((mov) => [mov.id, mov]));
        const disponiveis = new Map();
        atuais.forEach((mov) => {
            const chave = chaveConteudo(mov);
            disponiveis.set(chave, (disponiveis.get(chave) || 0) + 1);
        });
        const usar = (mov) => {
            const chave = chaveConteudo(mov);
            disponiveis.set(chave, disponiveis.get(chave) - 1);
        };

        const novas = [];
        const iguais = [];
        const conflitos = [];
        const semId = [];

        // Primeiro as que têm o mesmo id de uma movimentação atual
        importadas.forEach((importada) => {
            const atual = porId.get(importada.id);
            if (!atual) {
                semId.push(importada);
            } else if (mesmoConteudo(atual, importada)) {
                iguais.push(importada);
                usar(atual);
            } else {
                conflitos.push({ atual, importada });
                usar(atual);
            }
        });

        // Depois as outras: se o mesmo conteúdo ainda está "sobrando" no CashFlow, é repetida
        semId.forEach((importada) => {
            if ((disponiveis.get(chaveConteudo(importada)) || 0) > 0) {
                iguais.push(importada);
                usar(importada);
            } else {
                novas.push(importada);
            }
        });

        return { novas, iguais, conflitos };
    }

    // Ajustes de saldo que deixam de fazer sentido porque as movimentações originais voltam:
    // o arquivo é a exportação daquele período e a importação traz o período inteiro.
    function ajustesDesfeitos(atuais, periodoDoArquivo, periodoEscolhido) {
        if (!periodoDoArquivo) return [];
        return atuais.filter((mov) => ehAjuste(mov)
            && mov.ajuste.inicio === periodoDoArquivo.inicio
            && mov.ajuste.fim === periodoDoArquivo.fim
            && periodoEscolhido.inicio <= mov.ajuste.inicio
            && periodoEscolhido.fim >= mov.ajuste.fim);
    }

    // Ajustes de saldo que encostam no período importado e continuam: os valores daquele
    // período podem contar em dobro (no ajuste e nas movimentações importadas)
    function ajustesSobrepostos(atuais, periodoEscolhido, desfeitos = []) {
        const ids = new Set(desfeitos.map((mov) => mov.id));
        return atuais.filter((mov) => ehAjuste(mov)
            && !ids.has(mov.id)
            && mov.ajuste.inicio <= periodoEscolhido.fim
            && mov.ajuste.fim >= periodoEscolhido.inicio);
    }

    // Monta a lista final da importação.
    //   atuais: dados de hoje | importadas: movimentações do arquivo já filtradas pelo período
    //   opcoes: { modo, periodo, periodoDoArquivo, usarArquivoNosConflitos, gerarId }
    // Devolve { lista, adicionadas, substituidas, removidas, ajustesRemovidos }.
    function aplicarImportacao(atuais, importadas, opcoes) {
        const { modo, periodo, periodoDoArquivo, usarArquivoNosConflitos = false, gerarId } = opcoes;

        if (modo === MODO_IMPORTACAO.SUBSTITUIR_TUDO) {
            return {
                lista: importadas,
                adicionadas: importadas.length,
                substituidas: 0,
                removidas: atuais.length,
                ajustesRemovidos: 0
            };
        }

        if (modo === MODO_IMPORTACAO.SUBSTITUIR_PERIODO) {
            const { restantes, removidas } = removerPeriodo(atuais, periodo);
            // Um id que ainda existe fora do período ganha um id novo, para não repetir
            const idsRestantes = new Set(restantes.map((mov) => mov.id));
            const trazidas = importadas.map((mov, indice) => (
                idsRestantes.has(mov.id) ? { ...mov, id: gerarId(indice) } : mov
            ));
            return {
                lista: [...restantes, ...trazidas],
                adicionadas: trazidas.length,
                substituidas: 0,
                removidas: removidas.length,
                ajustesRemovidos: 0
            };
        }

        // Incorporar
        const { novas, conflitos } = compararImportacao(atuais, importadas);
        const desfeitos = new Set(ajustesDesfeitos(atuais, periodoDoArquivo, periodo).map((mov) => mov.id));
        const trocas = new Map(
            usarArquivoNosConflitos ? conflitos.map(({ importada }) => [importada.id, importada]) : []
        );

        const lista = [
            ...atuais
                .filter((mov) => !desfeitos.has(mov.id))
                .map((mov) => trocas.get(mov.id) || mov),
            ...novas
        ];
        return {
            lista,
            adicionadas: novas.length,
            substituidas: trocas.size,
            removidas: 0,
            ajustesRemovidos: desfeitos.size
        };
    }

    // ---------- Lembrete de backup ----------
    // Os dados ficam só no navegador: de tempos em tempos o app lembra de exportar uma cópia.
    // Registro: { desde, ultimo, adiadoAte } ("AAAA-MM-DD"; ultimo e adiadoAte podem ser "")
    //   desde: primeiro dia em que havia dados | ultimo: última exportação completa

    function lerRegistroDeBackup(dados, hoje) {
        const data = (valor) => (dataValida(valor) ? valor : "");
        return { desde: data(dados?.desde) || hoje, ultimo: data(dados?.ultimo), adiadoAte: data(dados?.adiadoAte) };
    }

    // Hora de lembrar? { dias } desde o último backup (null se nunca houve um), ou null se não é hora
    function lembreteDeBackup({ desde, ultimo, adiadoAte }, hoje) {
        if (adiadoAte && hoje < adiadoAte) return null;
        if (!ultimo) return diasEntre(desde, hoje) >= LIMITES.DIAS_PRIMEIRO_BACKUP ? { dias: null } : null;
        const dias = diasEntre(ultimo, hoje);
        return dias >= LIMITES.DIAS_ENTRE_BACKUPS ? { dias } : null;
    }

    // ---------- Formatação ----------

    const formatadorMoeda = new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: "BRL"
    });

    function formatarMoeda(numero) {
        return formatadorMoeda.format(numero);
    }

    // ---------- Campo de valor (como numa maquininha de cartão) ----------
    // Os dígitos entram pelos centavos: digitar 1, 0 e 0 mostra 0,01 -> 0,10 -> 1,00.

    const formatadorValor = new Intl.NumberFormat("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

    // Quantos dígitos cabem no campo: 999.999,99 tem 8
    const DIGITOS_VALOR_MAX = String(Math.round(LIMITES.VALOR_MAX * 100)).length;

    // 1234.5 -> "1.234,50"
    function valorParaCampo(valor) {
        return formatadorValor.format(valor);
    }

    // Texto do campo depois de uma tecla -> texto formatado ("" quando não sobra nenhum dígito).
    // Zeros à esquerda saem, e dígitos além do máximo são ignorados.
    function formatarValorDigitado(texto) {
        const todos = String(texto ?? "").replace(/\D/g, "");
        if (todos === "") return "";
        const digitos = todos.replace(/^0+/, "").slice(0, DIGITOS_VALOR_MAX);
        return valorParaCampo(Number(digitos || "0") / 100);
    }

    // "1.234,56" -> 1234.56 ("" -> 0)
    function lerValorDigitado(texto) {
        const digitos = String(texto ?? "").replace(/\D/g, "").replace(/^0+/, "").slice(0, DIGITOS_VALOR_MAX);
        return Number(digitos || "0") / 100;
    }

    // Valor colado de outro lugar, escrito por inteiro: "10,5", "R$ 1.234,56", "10.50" ou "10".
    // Devolve o número ou null quando não há número.
    function lerValorColado(texto) {
        const limpo = String(texto ?? "").replace(/[^\d.,]/g, "");
        if (!/\d/.test(limpo)) return null;
        let normalizado;
        if (limpo.includes(",")) {
            // vírgula é o decimal; pontos são milhar
            const ultima = limpo.lastIndexOf(",");
            normalizado = `${limpo.slice(0, ultima).replace(/[.,]/g, "")}.${limpo.slice(ultima + 1).replace(/\./g, "")}`;
        } else if (/^\d*\.\d{1,2}$/.test(limpo)) {
            // um ponto com 1 ou 2 casas no fim: "10.50"
            normalizado = limpo;
        } else {
            normalizado = limpo.replace(/\./g, "");
        }
        const numero = Number(normalizado);
        return Number.isFinite(numero) ? arredondarCentavos(numero) : null;
    }

    // "2026-10-14" -> "14/10/2026"
    // (não usa new Date() porque ele interpreta a data em UTC e pode mostrar o dia anterior)
    function formatarData(dataISO) {
        const [ano, mes, dia] = dataISO.split("-");
        return `${dia}/${mes}/${ano}`;
    }

    // "2026-10" -> "Outubro de 2026"
    function formatarMes(anoMes) {
        const [ano, mes] = anoMes.split("-");
        return `${NOMES_MESES[Number(mes) - 1]} de ${ano}`;
    }

    // Data no fuso do usuário, no formato "AAAA-MM-DD"
    function dataISO(data) {
        const mes = String(data.getMonth() + 1).padStart(2, "0");
        const dia = String(data.getDate()).padStart(2, "0");
        return `${data.getFullYear()}-${mes}-${dia}`;
    }

    // ---------- O que fica disponível para o resto do código ----------

    return Object.freeze({
        TIPO,
        LIMITES,
        FILTRO_TODOS,
        FILTRO_SEM,
        QUANDO,
        STATUS,
        FILTRO_SITUACAO,
        SITUACAO_MES,
        TIPO_PERIODO,
        MODO_IMPORTACAO,
        CATEGORIA_AJUSTE,
        arredondarCentavos,
        valorParaCampo,
        formatarValorDigitado,
        lerValorDigitado,
        lerValorColado,
        dataValida,
        validarMovimentacao,
        validarRepeticoes,
        validarParcelamento,
        dividirEmParcelas,
        normalizarMovimentacao,
        normalizarPagamento,
        statusSaida,
        estaAtrasada,
        emAberto,
        ehRealizada,
        diasEntre,
        nomeStatus,
        lerRecorrencia,
        listarCategorias,
        listarSubcategorias,
        existeSemCategoria,
        existeSemSubcategoria,
        usarGrafiaExistente,
        aplicarGrafiaExistente,
        rotuloCategoria,
        rotuloParcela,
        mesmoNome,
        lerCategorias,
        SITUACAO_LIMITE,
        definirLimites,
        gastosDaCategoria,
        usoDosLimites,
        listarLimites,
        lerLimitesDoArquivo,
        importarLimites,
        sincronizarCategorias,
        validarNomeCategoria,
        contarUsoCategoria,
        encontrarCategoria,
        criarCategoria,
        renomearCategoria,
        excluirCategoria,
        adicionarMovimentacao,
        editarMovimentacao,
        excluirMovimentacao,
        excluirMovimentacoes,
        aplicarPagamento,
        marcarComoPagas,
        desmarcarPagamento,
        alternarPagamento,
        diaNoMes,
        somarMeses,
        resumirRecorrencia,
        criarMovimentacoes,
        adicionarMovimentacoes,
        proximasDaSerie,
        editarSerie,
        excluirSerie,
        calcularResumo,
        ehFutura,
        calcularContas,
        proximoVencimento,
        calcularResumoGeral,
        ultimoDiaDoMes,
        deslocarMes,
        situacaoDoMes,
        validarPeriodo,
        calcularResumoPeriodo,
        calcularResumoMensal,
        categoriaEspecifica,
        filtrarMovimentacoes,
        filtroAtivo,
        ordenarHistorico,
        ordenarPorData,
        listarMeses,
        anoMesValido,
        limitesDosMeses,
        listarAnos,
        listarMesesEntre,
        resolverPeriodo,
        estaNoPeriodo,
        filtrarPorPeriodo,
        descreverPeriodo,
        descreverPeriodoCurto,
        nomeArquivoPeriodo,
        rotuloCurtoMes,
        validarRemocaoDoPeriodo,
        removerPeriodo,
        criarAjusteDeSaldo,
        ehAjuste,
        montarExportacao,
        lerMovimentacoesImportadas,
        mesmoConteudo,
        diferencasDeConteudo,
        compararImportacao,
        ajustesDesfeitos,
        ajustesSobrepostos,
        aplicarImportacao,
        lerRegistroDeBackup,
        lembreteDeBackup,
        formatarMoeda,
        formatarData,
        formatarMes,
        dataISO
    });
})();

// No navegador, "Regras" vira uma variável global usada pelo app.js.
// No Node (testes), o arquivo é carregado com require().
if (typeof module !== "undefined" && module.exports) {
    module.exports = Regras;
}
