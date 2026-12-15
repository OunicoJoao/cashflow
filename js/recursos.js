/*
 * recursos.js
 * O que aparece no CashFlow: cada recurso pode ser ligado ou desligado nas Configurações,
 * um por um ou por uma predefinição (Essencial, Finanças, Dia a dia ou Completo).
 *
 * Desligar só esconde: nenhum dado é apagado, e os cálculos não mudam.
 *
 * Só funções puras (nada de tela nem de localStorage), testadas em tests/recursos.test.js.
 * Na página, o que tem data-recurso="agenda" some quando o <html> tem a classe "sem-agenda".
 *
 * Configurações guardadas:
 *   { desligados: ["agenda", ...], abaInicial: "geral", ocultarAoAbrir: false, ordemNotas: "" }
 *   ordemNotas: "recentes", "minha" ou "" (ainda não escolheu)
 *   Guardar os desligados (e não os ligados) faz um recurso novo já aparecer para todos.
 */

/* exported Recursos */
const Recursos = (function () {
    "use strict";

    // precisaDe: só funciona com o outro ligado
    const LISTA = Object.freeze([
        { id: "categorias", nome: "Categorias", descricao: "Separar entradas e saídas por categoria e subcategoria" },
        { id: "limites", nome: "Limites por categoria", descricao: "Quanto gastar por mês em cada categoria, na aba Mensal", precisaDe: "categorias" },
        { id: "repetir", nome: "Repetir e parcelar", descricao: "Criar contas fixas e compras parceladas de uma vez" },
        { id: "relatorios", nome: "Relatórios", descricao: "Gráficos e números por mês, ano ou período" },
        { id: "extrato", nome: "Importar extrato do banco", descricao: "Trazer o arquivo OFX ou CSV do banco" },
        { id: "calculadora", nome: "Calculadora", descricao: "Ao lado das abas" },
        { id: "agenda", nome: "Agenda", descricao: "Eventos por mês, semana e dia" },
        { id: "notas", nome: "Notas", descricao: "Páginas livres, com listas e tarefas" }
    ].map(Object.freeze));

    const IDS = LISTA.map((recurso) => recurso.id);

    const PREDEFINICOES = Object.freeze([
        { id: "essencial", nome: "Essencial", descricao: "Só o saldo, as entradas e as contas a pagar", ligados: [] },
        {
            id: "financas", nome: "Finanças", descricao: "Tudo para cuidar do dinheiro, com limites e relatórios",
            ligados: ["categorias", "limites", "repetir", "relatorios", "extrato"]
        },
        {
            id: "dia", nome: "Dia a dia", descricao: "O dinheiro de forma simples, com agenda e notas",
            ligados: ["categorias", "repetir", "calculadora", "agenda", "notas"]
        },
        { id: "completo", nome: "Completo", descricao: "Todos os recursos", ligados: IDS }
    ].map(Object.freeze));

    // Abas em que o app pode abrir; a do recurso só vale com ele ligado
    const ABAS = Object.freeze([
        { id: "geral", nome: "Geral" },
        { id: "mensal", nome: "Mensal" },
        { id: "agenda", nome: "Agenda", recurso: "agenda" },
        { id: "notas", nome: "Notas", recurso: "notas" },
        { id: "relatorios", nome: "Relatórios", recurso: "relatorios" }
    ].map(Object.freeze));

    // Na ordem da lista, sem repetir, e quem precisa de um desligado também fica desligado
    function arrumar(desligados) {
        const fora = new Set(desligados);
        LISTA.forEach(({ id, precisaDe }) => {
            if (precisaDe && fora.has(precisaDe)) fora.add(id);
        });
        return IDS.filter((id) => fora.has(id));
    }

    // Confere o que veio salvo. Nada salvo (ou inválido): tudo ligado.
    function ler(dados) {
        return {
            desligados: arrumar(Array.isArray(dados?.desligados) ? dados.desligados : []),
            abaInicial: ABAS.some((aba) => aba.id === dados?.abaInicial) ? dados.abaInicial : "geral",
            ocultarAoAbrir: dados?.ocultarAoAbrir === true,
            ordemNotas: ["recentes", "minha"].includes(dados?.ordemNotas) ? dados.ordemNotas : ""
        };
    }

    function ligado(configuracoes, id) {
        return !configuracoes.desligados.includes(id);
    }

    // Liga ou desliga um recurso. Ligar traz junto o que ele precisa; desligar leva quem precisa dele.
    function mudar(configuracoes, id, ligar) {
        const { precisaDe } = LISTA.find((recurso) => recurso.id === id) || {};
        const desligados = ligar
            ? configuracoes.desligados.filter((outro) => outro !== id && outro !== precisaDe)
            : [...configuracoes.desligados, id];
        return { ...configuracoes, desligados: arrumar(desligados) };
    }

    function usarPredefinicao(configuracoes, id) {
        const escolhida = PREDEFINICOES.find((predefinicao) => predefinicao.id === id);
        if (!escolhida) return configuracoes;
        return { ...configuracoes, desligados: IDS.filter((recurso) => !escolhida.ligados.includes(recurso)) };
    }

    // A predefinição que tem exatamente esses recursos, ou null (Personalizado)
    function predefinicaoAtual({ desligados }) {
        return PREDEFINICOES.find(({ ligados }) => (
            IDS.every((id) => ligados.includes(id) !== desligados.includes(id))
        )) || null;
    }

    function abasDisponiveis(configuracoes) {
        return ABAS.filter(({ recurso }) => !recurso || ligado(configuracoes, recurso));
    }

    // Se a aba escolhida foi desligada, o app abre na Geral (e volta a ela ao religar)
    function abaAoAbrir(configuracoes) {
        const { abaInicial } = configuracoes;
        return abasDisponiveis(configuracoes).some((aba) => aba.id === abaInicial) ? abaInicial : "geral";
    }

    return Object.freeze({
        LISTA,
        PREDEFINICOES,
        ler,
        ligado,
        mudar,
        usarPredefinicao,
        predefinicaoAtual,
        abasDisponiveis,
        abaAoAbrir
    });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = Recursos;
}
