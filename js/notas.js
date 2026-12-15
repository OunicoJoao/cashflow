/*
 * notas.js
 * Regras das Notas: páginas em branco feitas de blocos (texto, títulos, listas, checklist...).
 *
 * Igual ao regras.js: só funções puras (nada de tela nem de localStorage), testadas em
 * tests/notas.test.js. O editor (editor-notas.js) chama estas funções e desenha o resultado.
 *
 * Modelo de dados de uma nota:
 *   { id, titulo, descricao, blocos, criadaEm, atualizadaEm, ordem? }   (datas em ISO 8601)
 *   ordem: posição na "Minha ordem" (0 é a primeira); só existe depois que a pessoa ordena.
 *   titulo e descricao são opcionais ("" quando não informados).
 *   blocos: [{ tipo, texto, marcado? }], de cima para baixo; "marcado" só existe nas tarefas.
 *   O texto é sempre texto puro (nunca HTML).
 *
 * As funções que mudam os blocos devolvem { blocos, foco }: a lista NOVA e onde o cursor
 * deve ficar ({ indice, posicao }).
 */

/* exported Notas */
const Notas = (function () {
    "use strict";

    // ---------- Constantes ----------

    const TIPO = Object.freeze({
        TEXTO: "texto",
        TITULO_1: "titulo1",
        TITULO_2: "titulo2",
        TITULO_3: "titulo3",
        LISTA: "lista",
        NUMERADA: "numerada",
        TAREFA: "tarefa",
        CITACAO: "citacao",
        DIVISOR: "divisor"
    });

    // O que o menu "/" oferece, na ordem. "termos": outras palavras que também encontram o elemento.
    const ELEMENTOS = Object.freeze([
        { tipo: TIPO.TEXTO, simbolo: "T", nome: "Texto", detalhe: "Parágrafo normal", termos: "paragrafo normal" },
        { tipo: TIPO.TITULO_1, simbolo: "H1", nome: "Título 1", detalhe: "Título grande", termos: "h1 grande" },
        { tipo: TIPO.TITULO_2, simbolo: "H2", nome: "Título 2", detalhe: "Título médio", termos: "h2 medio subtitulo" },
        { tipo: TIPO.TITULO_3, simbolo: "H3", nome: "Título 3", detalhe: "Título pequeno", termos: "h3 pequeno subtitulo" },
        { tipo: TIPO.LISTA, simbolo: "•", nome: "Lista", detalhe: "Itens com marcador", termos: "bullet points marcadores topicos" },
        { tipo: TIPO.NUMERADA, simbolo: "1.", nome: "Lista numerada", detalhe: "Itens 1, 2, 3...", termos: "numeros ordenada" },
        { tipo: TIPO.TAREFA, simbolo: "☑", nome: "Checklist", detalhe: "Tarefas para marcar", termos: "check list tarefas todo afazeres" },
        { tipo: TIPO.CITACAO, simbolo: "❝", nome: "Citação", detalhe: "Texto em destaque", termos: "quote destaque" },
        { tipo: TIPO.DIVISOR, simbolo: "—", nome: "Divisor", detalhe: "Linha que separa", termos: "linha separador hr" }
    ].map(Object.freeze));

    // Digitar isto e um espaço no começo de um texto normal já troca o tipo do bloco
    const ATALHOS = Object.freeze({
        "#": TIPO.TITULO_1,
        "##": TIPO.TITULO_2,
        "###": TIPO.TITULO_3,
        "-": TIPO.LISTA,
        "*": TIPO.LISTA,
        "1.": TIPO.NUMERADA,
        "[]": TIPO.TAREFA,
        ">": TIPO.CITACAO
    });

    // O Enter continua estes tipos no bloco seguinte; nos outros, o próximo é texto normal
    const TIPOS_DE_LISTA = Object.freeze([TIPO.LISTA, TIPO.NUMERADA, TIPO.TAREFA]);

    const LIMITES = Object.freeze({
        TITULO_MAX: 100,
        DESCRICAO_MAX: 200,
        RESUMO_MAX: 160
    });

    const SEM_TITULO = "Sem título";

    // ---------- Ajudantes ----------

    function texto(valor) {
        return typeof valor === "string" ? valor : "";
    }

    // "Título" e "titulo" são iguais na busca do menu
    function semAcento(valor) {
        return valor.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    }

    function criarBloco(tipo = TIPO.TEXTO, conteudo = "", marcado = false) {
        const bloco = { tipo, texto: tipo === TIPO.DIVISOR ? "" : conteudo };
        if (tipo === TIPO.TAREFA) bloco.marcado = marcado;
        return bloco;
    }

    function trocarTipo(bloco, tipo) {
        return criarBloco(tipo, bloco.texto, bloco.marcado === true);
    }

    // Troca "quantos" blocos a partir do índice pelos novos, sem alterar a lista original
    function substituir(blocos, indice, quantos, ...novos) {
        return [...blocos.slice(0, indice), ...novos, ...blocos.slice(indice + quantos)];
    }

    // ---------- Ler o que foi salvo ----------

    // Uma página sempre tem pelo menos um bloco. Tipo desconhecido vira texto (nada se perde).
    function lerBlocos(dados) {
        const blocos = (Array.isArray(dados) ? dados : [])
            .filter((item) => item && typeof item === "object")
            .map((item) => criarBloco(
                Object.values(TIPO).includes(item.tipo) ? item.tipo : TIPO.TEXTO,
                texto(item.texto),
                item.marcado === true
            ));
        return blocos.length ? blocos : [criarBloco()];
    }

    function dataValida(valor) {
        return typeof valor === "string" && !Number.isNaN(Date.parse(valor));
    }

    // Confere o que veio do armazenamento ou de um arquivo: sem id válido ou repetido fica de fora
    function lerNotas(dados) {
        if (!Array.isArray(dados)) return [];
        const ids = new Set();
        const notas = [];
        dados.forEach((item) => {
            const id = Number(item?.id);
            if (!item || !Number.isFinite(id) || id <= 0 || ids.has(id)) return;
            ids.add(id);
            const criadaEm = dataValida(item.criadaEm) ? item.criadaEm : new Date(0).toISOString();
            const ordem = Number.isInteger(item.ordem) && item.ordem >= 0 ? { ordem: item.ordem } : {};
            notas.push({
                id,
                titulo: texto(item.titulo).slice(0, LIMITES.TITULO_MAX),
                descricao: texto(item.descricao).slice(0, LIMITES.DESCRICAO_MAX),
                blocos: lerBlocos(item.blocos),
                criadaEm,
                atualizadaEm: dataValida(item.atualizadaEm) ? item.atualizadaEm : criadaEm,
                ...ordem
            });
        });
        return notas;
    }

    // ---------- Lista de notas ----------

    function criarNota(id, agora) {
        return { id, titulo: "", descricao: "", blocos: [criarBloco()], criadaEm: agora, atualizadaEm: agora };
    }

    // Um id que ainda não existe
    function novoId(lista, agora) {
        return lista.reduce((maior, nota) => Math.max(maior, nota.id + 1), agora);
    }

    // Nada escrito (um divisor conta como conteúdo)
    function estaVazia(nota) {
        return !nota.titulo.trim() && !nota.descricao.trim()
            && nota.blocos.every((bloco) => bloco.tipo !== TIPO.DIVISOR && !bloco.texto.trim());
    }

    // Troca a nota com esse id ou, se ela ainda não existe, acrescenta
    function guardarNota(lista, nota) {
        return lista.some((item) => item.id === nota.id)
            ? lista.map((item) => (item.id === nota.id ? nota : item))
            : [...lista, nota];
    }

    function excluirNota(lista, id) {
        return lista.filter((nota) => nota.id !== id);
    }

    // A última editada primeiro
    function ordenarNotas(lista) {
        return [...lista].sort((a, b) => Date.parse(b.atualizadaEm) - Date.parse(a.atualizadaEm) || b.id - a.id);
    }

    function temOrdemPropria(lista) {
        return lista.some((nota) => Number.isInteger(nota.ordem));
    }

    // "Minha ordem": como a pessoa arrumou. As que ainda não têm lugar (novas) vêm primeiro,
    // da mais nova para a mais antiga. Editar uma nota não muda o lugar dela.
    function ordenarPorMinhaOrdem(lista) {
        const lugar = (nota) => nota.ordem ?? -1;
        return [...lista].sort((a, b) => lugar(a) - lugar(b) || b.id - a.id);
    }

    // ids: todas as notas, na ordem escolhida. Devolve uma nova lista.
    function definirOrdem(lista, ids) {
        return lista.map((nota) => ({ ...nota, ordem: ids.indexOf(nota.id) }));
    }

    function tituloDaNota(nota) {
        return nota.titulo.trim() || SEM_TITULO;
    }

    // Texto do card: a descrição ou, sem ela, o começo do conteúdo
    function resumoDaNota(nota) {
        const descricao = nota.descricao.trim();
        if (descricao) return descricao;
        const conteudo = nota.blocos.map((bloco) => bloco.texto.trim()).filter(Boolean).join(" · ").replace(/\s+/g, " ");
        return conteudo.length > LIMITES.RESUMO_MAX ? `${conteudo.slice(0, LIMITES.RESUMO_MAX).trimEnd()}…` : conteudo;
    }

    // Checklists da nota: { total, feitas } (itens sem texto não contam)
    function contarTarefas(nota) {
        const tarefas = nota.blocos.filter((bloco) => bloco.tipo === TIPO.TAREFA && bloco.texto.trim());
        return { total: tarefas.length, feitas: tarefas.filter((bloco) => bloco.marcado).length };
    }

    // ---------- Menu "/" ----------

    // O comando que está sendo digitado antes do cursor: { inicio, fim, termo }, ou null.
    // A "/" precisa estar no começo ou depois de um espaço: "10/12" e "e/ou" não abrem o menu.
    function procurarComando(conteudo, cursor) {
        const achado = /(?:^|\s)\/([^\s/]*)$/.exec(conteudo.slice(0, cursor));
        if (!achado) return null;
        return { inicio: cursor - achado[1].length - 1, fim: cursor, termo: achado[1] };
    }

    function filtrarElementos(termo) {
        const busca = semAcento(termo);
        // "titulo1" também encontra "Título 1"
        return ELEMENTOS.filter((item) => {
            const nome = semAcento(item.nome);
            return `${nome} ${nome.replace(/\s/g, "")} ${item.termos} ${item.termos.replace(/\s/g, "")}`.includes(busca);
        });
    }

    // Escolheu um elemento no menu. O "/termo" sai do texto e:
    // - comando no começo do bloco: o próprio bloco muda de tipo;
    // - comando depois de um texto: o elemento entra num bloco novo, logo abaixo.
    function inserirElemento(blocos, indice, { inicio, fim }, tipo) {
        const bloco = blocos[indice];
        const antes = bloco.texto.slice(0, inicio);
        const depois = bloco.texto.slice(fim);

        if (antes.trim()) {
            const limpo = { ...bloco, texto: (antes.trimEnd() + depois).trimEnd() };
            const novos = tipo === TIPO.DIVISOR ? [criarBloco(tipo), criarBloco()] : [criarBloco(tipo)];
            return {
                blocos: substituir(blocos, indice, 1, limpo, ...novos),
                foco: { indice: indice + novos.length, posicao: 0 }
            };
        }
        if (tipo === TIPO.DIVISOR) {
            return {
                blocos: substituir(blocos, indice, 1, criarBloco(tipo), criarBloco(TIPO.TEXTO, depois)),
                foco: { indice: indice + 1, posicao: 0 }
            };
        }
        return {
            blocos: substituir(blocos, indice, 1, trocarTipo({ ...bloco, texto: depois }, tipo)),
            foco: { indice, posicao: 0 }
        };
    }

    // "# ", "- ", "[] "... no começo de um texto normal. null se não for um atalho.
    function aplicarAtalho(blocos, indice, cursor) {
        const bloco = blocos[indice];
        const digitado = bloco.texto.slice(0, cursor);
        if (bloco.tipo !== TIPO.TEXTO || !digitado.endsWith(" ")) return null;
        const inicio = digitado.slice(0, -1);
        if (!Object.hasOwn(ATALHOS, inicio)) return null;
        return {
            blocos: substituir(blocos, indice, 1, criarBloco(ATALHOS[inicio], bloco.texto.slice(cursor))),
            foco: { indice, posicao: 0 }
        };
    }

    // ---------- Teclas ----------

    // Enter: divide o bloco no cursor (o texto selecionado sai). Num item de lista vazio, sai da lista.
    function dividirBloco(blocos, indice, inicio, fim = inicio) {
        const bloco = blocos[indice];
        const ehLista = TIPOS_DE_LISTA.includes(bloco.tipo);
        if (ehLista && !bloco.texto) {
            return { blocos: substituir(blocos, indice, 1, criarBloco()), foco: { indice, posicao: 0 } };
        }
        // Enter antes do texto só empurra o bloco para baixo: ele continua com o tipo (e a marcação)
        if (inicio === 0 && fim === 0 && bloco.texto) {
            return {
                blocos: substituir(blocos, indice, 0, criarBloco(ehLista ? bloco.tipo : TIPO.TEXTO)),
                foco: { indice: indice + 1, posicao: 0 }
            };
        }
        return {
            blocos: substituir(blocos, indice, 1,
                { ...bloco, texto: bloco.texto.slice(0, inicio) },
                criarBloco(ehLista ? bloco.tipo : TIPO.TEXTO, bloco.texto.slice(fim))),
            foco: { indice: indice + 1, posicao: 0 }
        };
    }

    // Backspace no começo do bloco: volta a ser texto normal; se já é, junta com o de cima
    // (ou apaga o divisor de cima). null se não há o que fazer.
    function apagarParaTras(blocos, indice) {
        const bloco = blocos[indice];
        if (bloco.tipo !== TIPO.TEXTO) {
            return { blocos: substituir(blocos, indice, 1, trocarTipo(bloco, TIPO.TEXTO)), foco: { indice, posicao: 0 } };
        }
        return indice === 0 ? null : juntarComAnterior(blocos, indice);
    }

    // Delete no fim do bloco: traz o de baixo (ou apaga o divisor de baixo)
    function apagarParaFrente(blocos, indice) {
        if (indice >= blocos.length - 1) return null;
        if (blocos[indice + 1].tipo === TIPO.DIVISOR) {
            return {
                blocos: substituir(blocos, indice + 1, 1),
                foco: { indice, posicao: blocos[indice].texto.length }
            };
        }
        return juntarComAnterior(blocos, indice + 1);
    }

    function juntarComAnterior(blocos, indice) {
        const anterior = blocos[indice - 1];
        if (anterior.tipo === TIPO.DIVISOR) {
            return { blocos: substituir(blocos, indice - 1, 1), foco: { indice: indice - 1, posicao: 0 } };
        }
        return {
            blocos: substituir(blocos, indice - 1, 2, { ...anterior, texto: anterior.texto + blocos[indice].texto }),
            foco: { indice: indice - 1, posicao: anterior.texto.length }
        };
    }

    function alternarTarefa(blocos, indice) {
        return blocos.map((bloco, i) => (i === indice ? { ...bloco, marcado: !bloco.marcado } : bloco));
    }

    // Número do item numa lista numerada: conta os numerados seguidos, até ele
    function numeroDoItem(blocos, indice) {
        let numero = 1;
        for (let i = indice - 1; i >= 0 && blocos[i].tipo === TIPO.NUMERADA; i--) numero++;
        return numero;
    }

    // ---------- Colar ----------

    // Uma linha colada: "- item", "1. item", "[x] feito", "# Título"... já vira o elemento certo
    function blocoDaLinha(linha) {
        const limpa = linha.trim();
        if (/^(-{3,}|\*{3,}|_{3,})$/.test(limpa)) return criarBloco(TIPO.DIVISOR);
        const tarefa = /^(?:[-*]\s+)?\[([ xX]?)\]\s+(.*)$/.exec(limpa);
        if (tarefa) return criarBloco(TIPO.TAREFA, tarefa[2], tarefa[1].toLowerCase() === "x");
        const titulo = /^(#{1,3})\s+(.*)$/.exec(limpa);
        if (titulo) return criarBloco(ATALHOS[titulo[1]], titulo[2]);
        const item = /^[-*•]\s+(.*)$/.exec(limpa);
        if (item) return criarBloco(TIPO.LISTA, item[1]);
        const numerado = /^\d+[.)]\s+(.*)$/.exec(limpa);
        if (numerado) return criarBloco(TIPO.NUMERADA, numerado[1]);
        const citacao = /^>\s+(.*)$/.exec(limpa);
        if (citacao) return criarBloco(TIPO.CITACAO, citacao[1]);
        return criarBloco(TIPO.TEXTO, limpa);
    }

    // Colar várias linhas: cada uma vira um bloco (linhas em branco saem).
    // null quando é uma linha só: aí o próprio campo cola normalmente.
    function colarLinhas(blocos, indice, inicio, fim, colado) {
        const linhas = colado.split(/\r\n|\r|\n/).filter((linha) => linha.trim());
        if (linhas.length < 2) return null;

        const bloco = blocos[indice];
        const antes = bloco.texto.slice(0, inicio);
        const depois = bloco.texto.slice(fim);
        const novos = linhas.map(blocoDaLinha);

        // Com texto antes do cursor (ou num item de lista), a primeira linha continua o bloco
        if (antes || bloco.tipo !== TIPO.TEXTO) novos[0] = { ...bloco, texto: antes + novos[0].texto };
        if (novos[novos.length - 1].tipo === TIPO.DIVISOR) novos.push(criarBloco());
        const ultimo = novos[novos.length - 1];
        const posicao = ultimo.texto.length;
        novos[novos.length - 1] = { ...ultimo, texto: ultimo.texto + depois };

        return {
            blocos: substituir(blocos, indice, 1, ...novos),
            foco: { indice: indice + novos.length - 1, posicao }
        };
    }

    // ---------- Exportar e importar ----------

    // Notas do arquivo exportado: { notas, ignoradas }. Arquivo sem notas: lista vazia.
    function lerNotasDoArquivo(conteudo) {
        const itens = Array.isArray(conteudo?.notas) ? conteudo.notas : [];
        const notas = lerNotas(itens);
        return { notas, ignoradas: itens.length - notas.length };
    }

    function chaveConteudo(nota) {
        return JSON.stringify([nota.titulo, nota.descricao, nota.blocos]);
    }

    // Separa as notas do arquivo em:
    // - iguais: uma nota com o mesmo conteúdo já existe
    // - novas: o id ainda não existe
    // - diferentes: o id existe, mas o conteúdo mudou (a do arquivo entra como cópia)
    function compararImportacao(atuais, importadas) {
        const ids = new Set(atuais.map((nota) => nota.id));
        const conteudos = new Set(atuais.map(chaveConteudo));
        const resultado = { novas: [], iguais: [], diferentes: [] };
        importadas.forEach((nota) => {
            if (conteudos.has(chaveConteudo(nota))) resultado.iguais.push(nota);
            else if (ids.has(nota.id)) resultado.diferentes.push(nota);
            else resultado.novas.push(nota);
        });
        return resultado;
    }

    // Junta as notas do arquivo com as atuais. Nenhuma nota atual é alterada: se a do arquivo
    // tem o mesmo id e outro conteúdo, as duas ficam. substituirTudo: fica só com as do arquivo.
    // Devolve { lista, adicionadas, copias, iguais, removidas }.
    function aplicarImportacao(atuais, importadas, { substituirTudo = false, agora }) {
        if (substituirTudo) {
            return { lista: importadas, adicionadas: importadas.length, copias: 0, iguais: 0, removidas: atuais.length };
        }
        const { novas, iguais, diferentes } = compararImportacao(atuais, importadas);
        // Juntando com as atuais, o lugar que a nota tinha no arquivo não vale aqui: entra como nova
        const semLugar = (nota) => {
            const copia = { ...nota };
            if (atuais.length > 0) delete copia.ordem;
            return copia;
        };
        let lista = [...atuais, ...novas.map(semLugar)];
        diferentes.forEach((nota) => {
            lista = [...lista, { ...semLugar(nota), id: novoId(lista, agora) }];
        });
        return { lista, adicionadas: novas.length, copias: diferentes.length, iguais: iguais.length, removidas: 0 };
    }

    return Object.freeze({
        TIPO,
        ELEMENTOS,
        LIMITES,
        SEM_TITULO,
        criarBloco,
        lerBlocos,
        lerNotas,
        criarNota,
        novoId,
        estaVazia,
        guardarNota,
        excluirNota,
        ordenarNotas,
        temOrdemPropria,
        ordenarPorMinhaOrdem,
        definirOrdem,
        tituloDaNota,
        resumoDaNota,
        contarTarefas,
        procurarComando,
        filtrarElementos,
        inserirElemento,
        aplicarAtalho,
        dividirBloco,
        apagarParaTras,
        apagarParaFrente,
        alternarTarefa,
        numeroDoItem,
        colarLinhas,
        lerNotasDoArquivo,
        compararImportacao,
        aplicarImportacao
    });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = Notas;
}
