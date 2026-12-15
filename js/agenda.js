/*
 * agenda.js
 * Regras da Agenda: eventos do dia a dia (como numa agenda de papel), separados das
 * movimentações. Um evento tem só o dia, sem horário: se precisar de hora, ela vai
 * na descrição ("às 14h").
 *
 * Igual ao regras.js: só funções puras (nada de tela nem de localStorage), testadas
 * em tests/agenda.test.js. As datas são textos "AAAA-MM-DD", calculadas em UTC para
 * não sofrer com fuso horário nem horário de verão.
 *
 * Modelo de dados de um evento:
 *   { id, data ("AAAA-MM-DD"), titulo, descricao, prioridade, concluido, dataModificacao?, serie? }
 *   prioridade: "comum" | "importante" | "urgente"
 *   serie: { grupo, numero, total, frequencia }, só nos eventos que se repetem: cada data é um
 *          evento próprio, e o grupo junta todos (numero 3 de total 12)
 *   concluido: true quando o evento já foi feito (fica verde e riscado, como uma conta paga)
 */

/* exported Agenda */
const Agenda = (function () {
    "use strict";

    // ---------- Constantes ----------

    const PRIORIDADE = Object.freeze({
        COMUM: "comum",
        IMPORTANTE: "importante",
        URGENTE: "urgente"
    });

    const NOME_PRIORIDADE = Object.freeze({
        [PRIORIDADE.COMUM]: "Comum",
        [PRIORIDADE.IMPORTANTE]: "Importante",
        [PRIORIDADE.URGENTE]: "Urgente"
    });

    // No mesmo dia, os pendentes vêm antes dos concluídos; entre eles,
    // os urgentes aparecem primeiro, depois os importantes e os comuns
    const PESO_PRIORIDADE = Object.freeze({
        [PRIORIDADE.URGENTE]: 0,
        [PRIORIDADE.IMPORTANTE]: 1,
        [PRIORIDADE.COMUM]: 2
    });

    const LIMITES = Object.freeze({
        TITULO_MAX: 40,
        DESCRICAO_MAX: 300,
        REPETICOES_MIN: 2,
        REPETICOES_MAX: 120
    });

    // De quanto em quanto tempo um evento se repete
    const FREQUENCIA = Object.freeze({ SEMANA: "semana", MES: "mes", ANO: "ano" });

    // Como a agenda é vista: um mês, uma semana (domingo a sábado) ou um dia
    const VISAO = Object.freeze({
        MES: "mes",
        SEMANA: "semana",
        DIA: "dia"
    });

    const NOMES_MESES = [
        "janeiro", "fevereiro", "março", "abril", "maio", "junho",
        "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"
    ];

    // Domingo primeiro, como nas agendas e calendários brasileiros
    const NOMES_DIAS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
    const NOMES_DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

    // ---------- Datas ----------

    function textoLimpo(valor) {
        return typeof valor === "string" ? valor.trim() : "";
    }

    function paraUTC(data) {
        const [ano, mes, dia] = data.split("-").map(Number);
        return new Date(Date.UTC(ano, mes - 1, dia));
    }

    function paraTexto(utc) {
        const mes = String(utc.getUTCMonth() + 1).padStart(2, "0");
        const dia = String(utc.getUTCDate()).padStart(2, "0");
        return `${utc.getUTCFullYear()}-${mes}-${dia}`;
    }

    // "AAAA-MM-DD" que existe no calendário
    function dataValida(data) {
        if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return false;
        return paraTexto(paraUTC(data)) === data;
    }

    // ("2026-12-30", 3) -> "2027-01-02"; negativo anda para trás
    function somarDias(data, dias) {
        const utc = paraUTC(data);
        utc.setUTCDate(utc.getUTCDate() + dias);
        return paraTexto(utc);
    }

    // 0 = domingo ... 6 = sábado
    function diaDaSemana(data) {
        return paraUTC(data).getUTCDay();
    }

    // Domingo da semana dessa data
    function inicioDaSemana(data) {
        return somarDias(data, -diaDaSemana(data));
    }

    // As 7 datas da semana (domingo a sábado) que contém essa data
    function diasDaSemana(data) {
        const domingo = inicioDaSemana(data);
        return Array.from({ length: 7 }, (_, indice) => somarDias(domingo, indice));
    }

    // "2026-12" -> "2026-12-31"
    function ultimoDiaDoMes(anoMes) {
        const [ano, mes] = anoMes.split("-").map(Number);
        return paraTexto(new Date(Date.UTC(ano, mes, 0)));
    }

    // Semanas que aparecem no quadro do mês: de domingo a sábado, do domingo antes do dia 1
    // ao sábado depois do último dia (4 a 6 semanas). [["2026-11-29", ..., "2026-12-05"], ...]
    function gradeDoMes(anoMes) {
        const inicio = inicioDaSemana(`${anoMes}-01`);
        const fim = somarDias(inicioDaSemana(ultimoDiaDoMes(anoMes)), 6);
        const semanas = [];
        for (let domingo = inicio; domingo <= fim; domingo = somarDias(domingo, 7)) {
            semanas.push(Array.from({ length: 7 }, (_, indice) => somarDias(domingo, indice)));
        }
        return semanas;
    }

    // Anda um mês para frente ou para trás, mantendo o dia quando ele existe
    // ("2026-01-31", 1) -> "2026-02-28"
    function somarMeses(data, meses) {
        const [ano, mes, dia] = data.split("-").map(Number);
        const total = ano * 12 + (mes - 1) + meses;
        const anoMes = `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
        const ultimo = Number(ultimoDiaDoMes(anoMes).slice(8));
        return `${anoMes}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
    }

    // Botões ‹ e ›: um mês, uma semana ou um dia (passo = -1 ou 1)
    function navegar(data, visao, passo) {
        if (visao === VISAO.MES) return somarMeses(data, passo);
        if (visao === VISAO.SEMANA) return somarDias(data, 7 * passo);
        return somarDias(data, passo);
    }

    // Primeiro e último dia que a visão mostra: { inicio, fim }
    function intervaloDaVisao(data, visao) {
        if (visao === VISAO.MES) {
            const semanas = gradeDoMes(data.slice(0, 7));
            return { inicio: semanas[0][0], fim: semanas[semanas.length - 1][6] };
        }
        if (visao === VISAO.SEMANA) {
            const dias = diasDaSemana(data);
            return { inicio: dias[0], fim: dias[6] };
        }
        return { inicio: data, fim: data };
    }

    // "9 de dezembro"
    function diaEMes(data) {
        return `${Number(data.slice(8))} de ${NOMES_MESES[Number(data.slice(5, 7)) - 1]}`;
    }

    // Título da visão: "Dezembro de 2026" | "6 a 12 de dezembro de 2026"
    // | "27 de dezembro de 2026 a 2 de janeiro de 2027" | "Quarta-feira, 9 de dezembro de 2026"
    function descreverVisao(data, visao) {
        const ano = data.slice(0, 4);
        if (visao === VISAO.MES) {
            const nome = NOMES_MESES[Number(data.slice(5, 7)) - 1];
            return `${nome[0].toUpperCase()}${nome.slice(1)} de ${ano}`;
        }
        if (visao === VISAO.SEMANA) {
            const [inicio, , , , , , fim] = diasDaSemana(data);
            if (inicio.slice(0, 4) !== fim.slice(0, 4)) {
                return `${diaEMes(inicio)} de ${inicio.slice(0, 4)} a ${diaEMes(fim)} de ${fim.slice(0, 4)}`;
            }
            if (inicio.slice(5, 7) !== fim.slice(5, 7)) return `${diaEMes(inicio)} a ${diaEMes(fim)} de ${fim.slice(0, 4)}`;
            return `${Number(inicio.slice(8))} a ${diaEMes(fim)} de ${fim.slice(0, 4)}`;
        }
        return `${NOMES_DIAS[diaDaSemana(data)]}, ${diaEMes(data)} de ${ano}`;
    }

    // ---------- Eventos ----------

    function prioridadeValida(prioridade) {
        return Object.values(PRIORIDADE).includes(prioridade);
    }

    // Mensagem de erro, ou null se estiver tudo certo
    function validarEvento({ titulo, data, prioridade, descricao = "" }) {
        const nome = textoLimpo(titulo);
        if (!nome) return "Informe o título do evento.";
        if (nome.length > LIMITES.TITULO_MAX) return `O título pode ter no máximo ${LIMITES.TITULO_MAX} caracteres.`;
        if (!dataValida(data)) return "Informe uma data válida.";
        if (!prioridadeValida(prioridade)) return "Escolha a classificação: comum, importante ou urgente.";
        if (textoLimpo(descricao).length > LIMITES.DESCRICAO_MAX) {
            return `A descrição pode ter no máximo ${LIMITES.DESCRICAO_MAX} caracteres.`;
        }
        return null;
    }

    // ---------- Eventos que se repetem ----------

    // A data "passos" repetições depois (ou antes). Dia 31 nos meses mais curtos: o último dia.
    function avancar(data, frequencia, passos) {
        if (frequencia === FREQUENCIA.SEMANA) return somarDias(data, 7 * passos);
        return somarMeses(data, frequencia === FREQUENCIA.ANO ? 12 * passos : passos);
    }

    function frequenciaValida(frequencia) {
        return Object.values(FREQUENCIA).includes(frequencia);
    }

    function validarRepeticao(frequencia, vezes) {
        if (!frequenciaValida(frequencia)) return "Escolha de quanto em quanto tempo o evento se repete.";
        if (!Number.isInteger(vezes) || vezes < LIMITES.REPETICOES_MIN || vezes > LIMITES.REPETICOES_MAX) {
            return `Informe quantas vezes o evento se repete: de ${LIMITES.REPETICOES_MIN} a ${LIMITES.REPETICOES_MAX}.`;
        }
        return null;
    }

    // "toda terça-feira" | "todo sábado" | "todo dia 15" | "todo 15 de dezembro"
    function descreverRepeticao(data, frequencia) {
        if (frequencia === FREQUENCIA.SEMANA) {
            const dia = NOMES_DIAS[diaDaSemana(data)].toLowerCase();
            return `${dia.endsWith("feira") ? "toda" : "todo"} ${dia}`;
        }
        if (frequencia === FREQUENCIA.ANO) return `todo ${diaEMes(data)}`;
        return `todo dia ${Number(data.slice(8))}`;
    }

    // Cria um evento para cada data. Os ids vão de "id" em diante.
    function adicionarSerie(lista, dados, id, frequencia, vezes) {
        const campos = normalizarCampos(dados);
        return [...lista, ...Array.from({ length: vezes }, (_, indice) => ({
            id: id + indice,
            ...campos,
            data: avancar(campos.data, frequencia, indice),
            concluido: false,
            serie: { grupo: id, numero: indice + 1, total: vezes, frequencia }
        }))];
    }

    // Os eventos seguintes da mesma série que ainda não foram concluídos
    function proximosDaSerie(lista, id) {
        const base = lista.find((evento) => evento.id === id);
        if (!base?.serie) return [];
        return lista.filter((evento) => evento.serie?.grupo === base.serie.grupo
            && evento.serie.numero > base.serie.numero && !evento.concluido);
    }

    // Edita o evento e os próximos. "Concluído" vale só para ele. As datas dos próximos só
    // mudam se a dele mudou: passam a seguir a data nova.
    function editarSerie(lista, id, dados, dataModificacao) {
        const base = lista.find((evento) => evento.id === id);
        if (!base) return lista;
        const proximos = new Set(proximosDaSerie(lista, id).map((evento) => evento.id));
        const campos = normalizarCampos(dados);
        return editarEvento(lista, id, dados, dataModificacao).map((evento) => {
            if (!proximos.has(evento.id)) return evento;
            const data = campos.data === base.data
                ? evento.data
                : avancar(campos.data, base.serie.frequencia, evento.serie.numero - base.serie.numero);
            return { ...evento, ...campos, data, dataModificacao };
        });
    }

    function excluirSerie(lista, id) {
        const sair = new Set([id, ...proximosDaSerie(lista, id).map((evento) => evento.id)]);
        return lista.filter((evento) => !sair.has(evento.id));
    }

    // Confere o que veio salvo ou importado; inválido vira null (o evento fica, sem a série)
    function lerSerie(serie) {
        const grupo = Number(serie?.grupo);
        const numero = Number(serie?.numero);
        const total = Number(serie?.total);
        if (!Number.isFinite(grupo) || !Number.isInteger(numero) || !Number.isInteger(total)
            || numero < 1 || total < numero || !frequenciaValida(serie?.frequencia)) return null;
        return { grupo, numero, total, frequencia: serie.frequencia };
    }

    // Só os campos guardados, já limpos
    function normalizarCampos({ titulo, data, prioridade, descricao }) {
        return {
            data,
            titulo: textoLimpo(titulo),
            descricao: textoLimpo(descricao),
            prioridade
        };
    }

    // Confere o que veio do armazenamento: eventos inválidos ou com id repetido ficam de fora
    function lerEventos(dados) {
        if (!Array.isArray(dados)) return [];
        const ids = new Set();
        const eventos = [];
        dados.forEach((item) => {
            const id = Number(item?.id);
            const campos = {
                titulo: item?.titulo,
                data: item?.data,
                prioridade: prioridadeValida(item?.prioridade) ? item.prioridade : PRIORIDADE.COMUM,
                descricao: typeof item?.descricao === "string" ? item.descricao : ""
            };
            if (!Number.isFinite(id) || ids.has(id) || validarEvento(campos)) return;
            ids.add(id);
            const evento = { id, ...normalizarCampos(campos), concluido: item.concluido === true };
            if (typeof item.dataModificacao === "string") evento.dataModificacao = item.dataModificacao;
            const serie = lerSerie(item.serie);
            if (serie) evento.serie = serie;
            eventos.push(evento);
        });
        return eventos;
    }

    // Todas devolvem uma NOVA lista
    function adicionarEvento(lista, dados, id) {
        return [...lista, { id, ...normalizarCampos(dados), concluido: dados.concluido === true }];
    }

    // dados.concluido (opcional) marca ou desmarca o evento como feito; sem ele, continua como estava
    function editarEvento(lista, id, dados, dataModificacao) {
        return lista.map((evento) => {
            if (evento.id !== id) return evento;
            const editado = { ...evento, ...normalizarCampos(dados), dataModificacao };
            if (typeof dados.concluido === "boolean") editado.concluido = dados.concluido;
            return editado;
        });
    }

    // Botão redondo do evento: conclui se está pendente, volta para pendente se já foi feito
    function alternarConclusao(lista, id) {
        return lista.map((evento) => (evento.id === id ? { ...evento, concluido: !evento.concluido } : evento));
    }

    function excluirEvento(lista, id) {
        return lista.filter((evento) => evento.id !== id);
    }

    // ids: Set com os eventos que saem
    function excluirEventos(lista, ids) {
        return lista.filter((evento) => !ids.has(evento.id));
    }

    // Eventos de um dia, da semana (domingo a sábado) ou do mês dessa data, ou todos ("tudo").
    // O mês aqui é só o mês: os dias vizinhos que completam o quadro não entram.
    const ESCOPO_TUDO = "tudo";

    function eventosDoEscopo(lista, data, escopo) {
        if (escopo === ESCOPO_TUDO) return lista;
        if (!dataValida(data)) return [];
        if (escopo === VISAO.MES) return lista.filter((evento) => evento.data.slice(0, 7) === data.slice(0, 7));
        const { inicio, fim } = intervaloDaVisao(data, escopo);
        return lista.filter((evento) => evento.data >= inicio && evento.data <= fim);
    }

    // Urgentes primeiro, depois importantes e comuns; no empate, a ordem em que foram criados
    // Pendentes antes dos concluídos (o que já foi feito vai para o fim do dia)
    function ordenarDoDia(eventos) {
        return [...eventos].sort((a, b) => (Number(Boolean(a.concluido)) - Number(Boolean(b.concluido)))
            || (PESO_PRIORIDADE[a.prioridade] - PESO_PRIORIDADE[b.prioridade])
            || (a.id - b.id));
    }

    function eventosDoDia(lista, data) {
        return ordenarDoDia(lista.filter((evento) => evento.data === data));
    }

    // Agrupa qualquer lista com "data" (eventos ou movimentações) por dia, dentro do intervalo:
    // Map { "2026-12-09" => [...] }. Os eventos de cada dia já vêm em ordem.
    function agruparPorDia(lista, { inicio, fim }) {
        const dias = new Map();
        lista.forEach((item) => {
            if (item.data < inicio || item.data > fim) return;
            if (!dias.has(item.data)) dias.set(item.data, []);
            dias.get(item.data).push(item);
        });
        dias.forEach((itens, data) => {
            if (itens.every((item) => "prioridade" in item)) dias.set(data, ordenarDoDia(itens));
        });
        return dias;
    }

    // ---------- Exportar e importar (cópia de segurança junto com as movimentações) ----------

    // Mesmos valores de Regras.MODO_IMPORTACAO
    const MODO_IMPORTACAO = Object.freeze({
        INCORPORAR: "incorporar",
        SUBSTITUIR_PERIODO: "periodo",
        SUBSTITUIR_TUDO: "tudo"
    });

    // Campos que decidem se dois eventos são "o mesmo"
    const CAMPOS_CONTEUDO = Object.freeze(["data", "titulo", "descricao", "prioridade", "concluido"]);

    // Eventos dos meses do período { inicio, fim } ("AAAA-MM", os dois incluídos)
    function filtrarPorPeriodo(lista, { inicio, fim }) {
        return lista.filter((evento) => {
            const mes = evento.data.slice(0, 7);
            return mes >= inicio && mes <= fim;
        });
    }

    // Eventos do arquivo exportado: { eventos, ignorados }. Arquivo sem agenda: lista vazia.
    function lerEventosDoArquivo(conteudo) {
        const itens = Array.isArray(conteudo?.eventos) ? conteudo.eventos : [];
        const eventos = lerEventos(itens);
        return { eventos, ignorados: itens.length - eventos.length };
    }

    function chaveConteudo(evento) {
        return JSON.stringify(CAMPOS_CONTEUDO.map((campo) => evento[campo]));
    }

    // Campos diferentes entre o evento atual e o do arquivo: [{ campo, atual, arquivo }]
    function diferencasDeConteudo(atual, arquivo) {
        return CAMPOS_CONTEUDO
            .filter((campo) => atual[campo] !== arquivo[campo])
            .map((campo) => ({ campo, atual: atual[campo], arquivo: arquivo[campo] }));
    }

    // Separa os eventos do arquivo em novos, iguais (já estão na agenda) e conflitos
    // (mesmo id de um evento atual, com algum campo diferente)
    function compararImportacao(atuais, importados) {
        const porId = new Map(atuais.map((evento) => [evento.id, evento]));
        const conteudos = new Set(atuais.map(chaveConteudo));
        const novos = [];
        const iguais = [];
        const conflitos = [];
        importados.forEach((importado) => {
            const atual = porId.get(importado.id);
            if (atual) {
                if (chaveConteudo(atual) === chaveConteudo(importado)) iguais.push(importado);
                else conflitos.push({ atual, importado });
            } else if (conteudos.has(chaveConteudo(importado))) {
                iguais.push(importado);
            } else {
                novos.push(importado);
            }
        });
        return { novos, iguais, conflitos };
    }

    // Monta a agenda depois da importação, nos mesmos modos das movimentações.
    //   opcoes: { modo, periodo, usarArquivoNosConflitos, gerarId }
    // Devolve { lista, adicionados, substituidos, removidos }.
    function aplicarImportacao(atuais, importados, { modo, periodo, usarArquivoNosConflitos = false, gerarId }) {
        if (modo === MODO_IMPORTACAO.SUBSTITUIR_TUDO) {
            return { lista: importados, adicionados: importados.length, substituidos: 0, removidos: atuais.length };
        }
        if (modo === MODO_IMPORTACAO.SUBSTITUIR_PERIODO) {
            const doPeriodo = new Set(filtrarPorPeriodo(atuais, periodo).map((evento) => evento.id));
            const restantes = atuais.filter((evento) => !doPeriodo.has(evento.id));
            // Um id que ainda existe fora do período ganha um id novo, para não repetir
            const idsRestantes = new Set(restantes.map((evento) => evento.id));
            const trazidos = importados.map((evento, indice) => (
                idsRestantes.has(evento.id) ? { ...evento, id: gerarId(indice) } : evento
            ));
            return { lista: [...restantes, ...trazidos], adicionados: trazidos.length, substituidos: 0, removidos: doPeriodo.size };
        }
        const { novos, conflitos } = compararImportacao(atuais, importados);
        const trocas = new Map(usarArquivoNosConflitos ? conflitos.map(({ importado }) => [importado.id, importado]) : []);
        return {
            lista: [...atuais.map((evento) => trocas.get(evento.id) || evento), ...novos],
            adicionados: novos.length,
            substituidos: trocas.size,
            removidos: 0
        };
    }

    // Quantos de cada classificação: { comum, importante, urgente }
    function contarPorPrioridade(eventos) {
        const contagem = { [PRIORIDADE.COMUM]: 0, [PRIORIDADE.IMPORTANTE]: 0, [PRIORIDADE.URGENTE]: 0 };
        eventos.forEach((evento) => {
            contagem[evento.prioridade] += 1;
        });
        return contagem;
    }

    return Object.freeze({
        PRIORIDADE,
        NOME_PRIORIDADE,
        FREQUENCIA,
        LIMITES,
        VISAO,
        NOMES_DIAS,
        NOMES_DIAS_CURTOS,
        dataValida,
        somarDias,
        diaDaSemana,
        inicioDaSemana,
        diasDaSemana,
        gradeDoMes,
        somarMeses,
        navegar,
        intervaloDaVisao,
        diaEMes,
        descreverVisao,
        validarEvento,
        lerEventos,
        adicionarEvento,
        editarEvento,
        excluirEvento,
        excluirEventos,
        ESCOPO_TUDO,
        eventosDoEscopo,
        alternarConclusao,
        avancar,
        validarRepeticao,
        descreverRepeticao,
        adicionarSerie,
        proximosDaSerie,
        editarSerie,
        excluirSerie,
        MODO_IMPORTACAO,
        ordenarDoDia,
        filtrarPorPeriodo,
        lerEventosDoArquivo,
        diferencasDeConteudo,
        compararImportacao,
        aplicarImportacao,
        eventosDoDia,
        agruparPorDia,
        contarPorPrioridade
    });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = Agenda;
}
