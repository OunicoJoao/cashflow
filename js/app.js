/*
 * app.js
 * Lógica da interface: registrar movimentação (#17), consultar saldo (#18),
 * ver histórico (#19), editar e excluir (#20), categorias e subcategorias, filtros e limpar tudo,
 * movimentações futuras (saldo atual x previsto), visão Geral / Mensal (com filtro De/Até
 * no histórico) e seleção de várias movimentações para excluir de uma vez.
 * Gerenciador de categorias (botões "Selecionar": escolher, criar, renomear e excluir),
 * "Repetir todo mês" (movimentações recorrentes), filtro "Quando" (só futuras) na visão geral
 * e histórico de 30 em 30 ("Carregar mais").
 * Contas a pagar: toda saída tem vencimento e pode ser paga (botão redondo no histórico,
 * "Já está paga" no formulário, "Pagar selecionadas"), com a situação colorida (paga, vence
 * hoje, atrasada, a vencer), o total "A pagar" no resumo, o filtro "Situação" e, na visão
 * mensal, a planilha e a impressão do que está filtrado.
 * Aba Agenda: eventos do dia a dia (comum, importante, urgente), separados das movimentações,
 * em visão de mês, semana ou dia; o atalho "Movimentações" de um dia abre o Mensal com aquele dia.
 * Aba Notas: cards das notas e a página de cada uma, que salva sozinha (o editor fica em editor-notas.js).
 * Aba Relatórios: números do período, gráficos de entradas, saídas e saldo por mês,
 * categorias, destaques, tabela mês a mês, planilha CSV e impressão.
 * Configurações: ligar e desligar recursos (só esconde; as regras ficam em recursos.js).
 * Importar extrato do banco: conferir e escolher o que entra (a leitura do arquivo fica em extrato.js).
 * Calculadora: painel ao lado das abas (as contas ficam em calculadora.js).
 * Aplicativo instalável (pwa.js): botão "Instalar", aviso de versão nova e lembrete de backup.
 * Na barra do topo: mostrar/ocultar valores, modo claro/noturno e exportar/importar os dados (#21):
 * exportar um mês, vários meses, um ano ou tudo (e, se quiser, remover esse período do CashFlow);
 * importar incorporando aos dados atuais (com tratamento de conflitos) ou substituindo.
 *
 * Este arquivo só cuida da tela (ler o formulário, desenhar a lista, reagir a cliques).
 * - As regras de negócio (validar, calcular, filtrar, ordenar) ficam em regras.js.
 * - Os cálculos dos relatórios ficam em relatorios.js; os gráficos, em graficos.js.
 * - O acesso aos dados fica em storage.js.
 */

/* global Regras, Relatorios, Graficos, Agenda, Notas, EditorNotas, Calculadora, Extrato, Recursos, Arrastar, Pwa, Armazenamento */

// ---------- Constantes ----------

const {
    TIPO, LIMITES, FILTRO_TODOS, FILTRO_SEM, QUANDO, STATUS, FILTRO_SITUACAO, SITUACAO_MES, TIPO_PERIODO, MODO_IMPORTACAO
} = Regras;

// Contas a vencer nos próximos dias mostram "vence amanhã" / "em N dias"
const DIAS_AVISO_VENCIMENTO = 7;

// O histórico mostra 30 movimentações por vez; "Carregar mais" traz as próximas 30
const TAMANHO_PAGINA = 30;

// Ícones pequenos (traços de um SVG 24x24)
const ICONE = Object.freeze({
    check: ["M5 12l5 5 9-10"],
    repetir: ["M17 2l4 4-4 4", "M3 11V9a3 3 0 0 1 3-3h15", "M7 22l-4-4 4-4", "M21 13v2a3 3 0 0 1-3 3H3"],
    seta: ["M12 5v14", "M6 13l6 6 6-6"],
    // Diálogo de confirmação
    lixeira: ["M3 6h18", "M8 6V4h8v2", "M19 6l-1 14H6L5 6", "M10 11v6", "M14 11v6"],
    alerta: ["M12 3l10 18H2z", "M12 10v4", "M12 17.5v.5"],
    info: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 11v6", "M12 7.5v.5"]
});

// Tipo do diálogo de confirmação: muda o ícone e a cor do botão principal
const TIPO_CONFIRMACAO = Object.freeze({
    EXCLUIR: "excluir",   // lixeira; botão vermelho
    PERIGO: "perigo",     // alerta; botão vermelho (substituir, remover)
    AVISO: "aviso"        // informação; botão normal
});

// Quantos itens a lista do diálogo de confirmação mostra antes de "e mais N"
const MAX_ITENS_CONFIRMACAO = 5;

// Visões do topo da página
const VISAO = Object.freeze({
    GERAL: "geral",   // todas as movimentações; saldo atual + previsto
    MENSAL: "mensal", // um mês por vez, escolhido no navegador de meses
    AGENDA: "agenda", // eventos do dia a dia (mês, semana ou dia), separados das movimentações
    NOTAS: "notas",   // páginas livres, feitas de blocos
    RELATORIOS: "relatorios" // gráficos e números de um período
});

// Nomes das opções de período (relatórios, exportar e importar)
const NOME_PERIODO = Object.freeze({
    [TIPO_PERIODO.MES]: "Mês",
    [TIPO_PERIODO.MESES]: "Vários meses",
    [TIPO_PERIODO.ANO]: "Ano",
    [TIPO_PERIODO.ULTIMOS_12]: "Últimos 12 meses",
    [TIPO_PERIODO.PROXIMOS_12]: "Próximos 12 meses",
    [TIPO_PERIODO.TUDO]: "Tudo"
});

// Quantas movimentações em conflito aparecem na lista do diálogo de importação
const MAX_CONFLITOS_MOSTRADOS = 5;

// Texto mostrado no lugar dos valores quando o "olho" está fechado
const VALOR_OCULTO = "R$ •••••";

// Cor da barra do navegador no celular, em cada tema (igual à barra do topo)
const COR_BARRA_NAVEGADOR = Object.freeze({
    claro: "#FFFFFF",
    escuro: "#0F1217"
});

// Tempo que o aviso rápido fica na tela
const DURACAO_AVISO_MS = 3500;

// Com o botão "Desfazer", o aviso fica mais tempo
const DURACAO_DESFAZER_MS = 10000;

// Nas confirmações de exclusão
const ALERTA_EXCLUSAO = "Dá para desfazer só enquanto o aviso com o botão \"Desfazer\" estiver na tela (10 segundos).";

// Formatos dos relatórios: valores curtos nos gráficos ("R$ 15 mil") e porcentagens ("42%")
const formatoCompacto = new Intl.NumberFormat("pt-BR", {
    style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1
});
const formatoSemCentavos = new Intl.NumberFormat("pt-BR", {
    style: "currency", currency: "BRL", maximumFractionDigits: 0
});
const formatoPorcentagem = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

// ---------- Elementos da página ----------

const abasVisaoEl = document.querySelector(".visao-abas");
const navegadorMesEl = document.getElementById("navegador-mes");
const mesVisaoEl = document.getElementById("mes-visao");
const btnMesAnteriorEl = document.getElementById("btn-mes-anterior");
const btnMesProximoEl = document.getElementById("btn-mes-proximo");
const btnMesAtualEl = document.getElementById("btn-mes-atual");
const tituloSaldoEl = document.getElementById("titulo-saldo");
const saldoDetalheEl = document.getElementById("saldo-detalhe");
const tituloEntradasEl = document.getElementById("titulo-entradas");
const tituloSaidasEl = document.getElementById("titulo-saidas");
const filtroMesGrupoEl = document.getElementById("filtro-mes-grupo");
const avisoDataFuturaEl = document.getElementById("aviso-data-futura");
const filtroInicioGrupoEl = document.getElementById("filtro-inicio-grupo");
const filtroFimGrupoEl = document.getElementById("filtro-fim-grupo");
const periodoInicioEl = document.getElementById("filtro-data-inicio");
const periodoFimEl = document.getElementById("filtro-data-fim");
const periodoErroEl = document.getElementById("filtro-periodo-erro");
const barraSelecaoEl = document.getElementById("barra-selecao");
const selecaoResumoEl = document.getElementById("selecao-resumo");
const btnSelecionarTodasEl = document.getElementById("btn-selecionar-todas");
const btnCancelarSelecaoEl = document.getElementById("btn-cancelar-selecao");
const btnExcluirSelecionadasEl = document.getElementById("btn-excluir-selecionadas");
const btnPagarSelecionadasEl = document.getElementById("btn-pagar-selecionadas");

// Visão mensal: exportar e imprimir o que está no filtro
const acoesFiltroEl = document.getElementById("acoes-filtro");
const acoesFiltroTextoEl = document.getElementById("acoes-filtro-texto");
const btnFiltroCsvEl = document.getElementById("btn-filtro-csv");
const btnFiltroImprimirEl = document.getElementById("btn-filtro-imprimir");
const impressaoHistoricoEl = document.getElementById("impressao-historico");
const saldoEl = document.getElementById("saldo");
const totalEntradasEl = document.getElementById("total-entradas");
const totalSaidasEl = document.getElementById("total-saidas");
const detalheSaidasEl = document.getElementById("detalhe-saidas");
const tituloAPagarEl = document.getElementById("titulo-apagar");
const totalAPagarEl = document.getElementById("total-apagar");
const detalheAPagarEl = document.getElementById("detalhe-apagar");
const listaEl = document.getElementById("lista-movimentacoes");
const historicoVazioEl = document.getElementById("historico-vazio");
const totalFiltradoEl = document.getElementById("total-filtrado");
const btnLimparTudoEl = document.getElementById("btn-limpar-tudo");
const filtrosEl = document.getElementById("filtros");
const buscaGrupoEl = document.getElementById("busca-grupo");
const buscaEl = document.getElementById("busca");
const btnLimparBuscaEl = document.getElementById("btn-limpar-busca");
const filtroTipoEl = document.getElementById("filtro-tipo");
const filtroQuandoEl = document.getElementById("filtro-quando");
const filtroSituacaoEl = document.getElementById("filtro-situacao");
const filtroQuandoGrupoEl = document.getElementById("filtro-quando-grupo");
const filtroMesEl = document.getElementById("filtro-mes");
const filtroCategoriaEl = document.getElementById("filtro-categoria");
const filtroSubcategoriaEl = document.getElementById("filtro-subcategoria");
const btnLimparFiltrosEl = document.getElementById("btn-limpar-filtros");
const formContainerEl = document.getElementById("form-container");
const tituloFormEl = document.getElementById("titulo-form");
const formEl = document.getElementById("form-movimentacao");
const descricaoEl = document.getElementById("descricao");
const contadorEl = document.getElementById("contador-descricao");
const valorEl = document.getElementById("valor");
const dataEl = document.getElementById("data");
const rotuloDataEl = document.getElementById("rotulo-data");

// Pagamento ("Já está paga" / "Paga"): só nas saídas
const opcaoPagaGrupoEl = document.getElementById("opcao-paga-grupo");
const pagaEl = document.getElementById("paga");
const textoPagaEl = document.getElementById("texto-paga");
const detalhePagaEl = document.getElementById("detalhe-paga");
const categoriaEl = document.getElementById("categoria");
const subcategoriaEl = document.getElementById("subcategoria");

// Gerenciador de categorias (botões "Selecionar" do formulário)
const btnCategoriaEl = document.getElementById("btn-categoria");
const btnSubcategoriaEl = document.getElementById("btn-subcategoria");
const textoCategoriaEl = document.getElementById("texto-categoria");
const textoSubcategoriaEl = document.getElementById("texto-subcategoria");
const gerenciadorEl = document.getElementById("gerenciador-categorias");
const gerenciadorTituloEl = document.getElementById("gerenciador-titulo");
const gerenciadorSubtituloEl = document.getElementById("gerenciador-subtitulo");
const btnFecharGerenciadorEl = document.getElementById("btn-fechar-gerenciador");
const novaCategoriaEl = document.getElementById("nova-categoria");
const btnCriarCategoriaEl = document.getElementById("btn-criar-categoria");
const gerenciadorErroEl = document.getElementById("gerenciador-erro");
const gerenciadorListaEl = document.getElementById("gerenciador-lista");
const gerenciadorVazioEl = document.getElementById("gerenciador-vazio");

// Recorrência ("Repetir todo mês")
const infoSerieEl = document.getElementById("info-serie");
const opcaoRepetirGrupoEl = document.getElementById("opcao-repetir-grupo");
const repetirEl = document.getElementById("repetir");
const parcelarEl = document.getElementById("parcelar");
const rotuloValorEl = document.getElementById("rotulo-valor");
const rotuloRepeticoesEl = document.getElementById("rotulo-repeticoes");
const recorrenciaOpcoesEl = document.getElementById("recorrencia-opcoes");
const repeticoesEl = document.getElementById("repeticoes");
const previaRecorrenciaEl = document.getElementById("previa-recorrencia");
const dialogoSerieEl = document.getElementById("dialogo-serie");
const formSerieEl = document.getElementById("form-serie");
const tituloSerieEl = document.getElementById("titulo-serie");
const serieTextoEl = document.getElementById("serie-texto");
const serieUmaRotuloEl = document.getElementById("serie-uma-rotulo");
const serieTodasRotuloEl = document.getElementById("serie-todas-rotulo");
const serieUmaTextoEl = document.getElementById("serie-uma-texto");
const serieTodasTextoEl = document.getElementById("serie-todas-texto");
const btnConfirmarSerieEl = document.getElementById("btn-confirmar-serie");

// Diálogo de confirmação do CashFlow (no lugar do confirm() do navegador)
const dialogoConfirmarEl = document.getElementById("dialogo-confirmar");
const formConfirmarEl = document.getElementById("form-confirmar");
const confirmarIconeEl = document.getElementById("confirmar-icone");
const confirmarTituloEl = document.getElementById("confirmar-titulo");
const confirmarTextoEl = document.getElementById("confirmar-texto");
const confirmarResumoEl = document.getElementById("confirmar-resumo");
const confirmarListaEl = document.getElementById("confirmar-lista");
const confirmarAlertaEl = document.getElementById("confirmar-alerta");
const confirmarDicaEl = document.getElementById("confirmar-dica");
const btnConfirmarOkEl = document.getElementById("btn-confirmar-ok");
const btnConfirmarCancelarEl = document.getElementById("btn-confirmar-cancelar");
const btnConfirmarAlternativaEl = document.getElementById("btn-confirmar-alternativa");
const erroEl = document.getElementById("mensagem-erro");
const btnRegistrarEl = document.getElementById("btn-registrar");
const btnCancelarEdicaoEl = document.getElementById("btn-cancelar-edicao");
const btnVisibilidadeEl = document.getElementById("btn-visibilidade");
const btnTemaEl = document.getElementById("btn-tema");
const metaCorNavegadorEl = document.querySelector('meta[name="theme-color"]');
const btnDadosEl = document.getElementById("btn-dados");
const menuDadosEl = document.getElementById("menu-dados");
const btnExportarEl = document.getElementById("btn-exportar");
const btnImportarEl = document.getElementById("btn-importar");
const arquivoImportarEl = document.getElementById("arquivo-importar");
const dialogoBoasVindasEl = document.getElementById("dialogo-boas-vindas");
const formBoasVindasEl = document.getElementById("form-boas-vindas");
const boasVindasOpcoesEl = document.getElementById("boas-vindas-opcoes");
const boasVindasIncluiEl = document.getElementById("boas-vindas-inclui");
const btnComecarEl = document.getElementById("btn-comecar");
const btnConfiguracoesEl = document.getElementById("btn-configuracoes");
const dialogoConfiguracoesEl = document.getElementById("dialogo-configuracoes");
const configAtualEl = document.getElementById("config-atual");
const configPredefinicoesEl = document.getElementById("config-predefinicoes");
const configRecursosEl = document.getElementById("config-recursos");
const configTemaEl = document.getElementById("config-tema");
const configAbaEl = document.getElementById("config-aba");
const configOcultarEl = document.getElementById("config-ocultar");
const btnImportarExtratoEl = document.getElementById("btn-importar-extrato");
const arquivoExtratoEl = document.getElementById("arquivo-extrato");
const dialogoExtratoEl = document.getElementById("dialogo-extrato");
const formExtratoEl = document.getElementById("form-extrato");
const extratoResumoEl = document.getElementById("extrato-resumo");
const extratoTodasGrupoEl = document.getElementById("extrato-todas-grupo");
const extratoTodasEl = document.getElementById("extrato-todas");
const extratoContagemEl = document.getElementById("extrato-contagem");
const extratoListaEl = document.getElementById("extrato-lista");
const extratoErroEl = document.getElementById("extrato-erro");
const btnConfirmarExtratoEl = document.getElementById("btn-confirmar-extrato");
const avisoEl = document.getElementById("aviso");
const avisoTextoEl = document.getElementById("aviso-texto");
const btnDesfazerEl = document.getElementById("btn-desfazer");
const painelSaldoEl = document.getElementById("painel-saldo");
const painelPrincipalEl = document.getElementById("painel-principal");

// Calculadora
// Limites de gastos por categoria (visão mensal)
const limitesEl = document.getElementById("limites");
const limitesVazioEl = document.getElementById("limites-vazio");
const limitesListaEl = document.getElementById("limites-lista");
const btnDefinirLimitesEl = document.getElementById("btn-definir-limites");
const dialogoLimitesEl = document.getElementById("dialogo-limites");
const formLimitesEl = document.getElementById("form-limites");
const limitesCamposEl = document.getElementById("limites-campos");
const limitesCamposVazioEl = document.getElementById("limites-campos-vazio");
const btnAdicionarLimiteEl = document.getElementById("btn-adicionar-limite");
const limitesOpcoesEl = document.getElementById("limites-opcoes");
const limitesErroEl = document.getElementById("limites-erro");

const btnCalculadoraEl = document.getElementById("btn-calculadora");
const calculadoraPainelEl = document.getElementById("calculadora-painel");
const calculadoraVisorEl = document.getElementById("calculadora-visor");
const calculadoraContaEl = document.getElementById("calculadora-conta");
const calculadoraValorEl = document.getElementById("calculadora-valor");

// Aplicativo: instalar, versão nova e lembrete de backup
const btnInstalarEl = document.getElementById("btn-instalar");
const faixaVersaoEl = document.getElementById("faixa-versao");
const btnAtualizarVersaoEl = document.getElementById("btn-atualizar-versao");
const faixaBackupEl = document.getElementById("faixa-backup");
const faixaBackupTextoEl = document.getElementById("faixa-backup-texto");
const btnBackupAgoraEl = document.getElementById("btn-backup-agora");
const btnBackupDepoisEl = document.getElementById("btn-backup-depois");

// Notas
const notasEl = document.getElementById("notas");
const notasListaPainelEl = document.getElementById("notas-lista-painel");
const notasListaEl = document.getElementById("notas-lista");
const ordemNotasGrupoEl = document.getElementById("ordem-notas-grupo");
const ordemNotasEl = document.getElementById("ordem-notas");
const notasVazioEl = document.getElementById("notas-vazio");
const btnNovaNotaEl = document.getElementById("btn-nova-nota");
const notaPaginaEl = document.getElementById("nota-pagina");
const btnVoltarNotasEl = document.getElementById("btn-voltar-notas");
const btnExcluirNotaAbertaEl = document.getElementById("btn-excluir-nota-aberta");
const notaSituacaoEl = document.getElementById("nota-situacao");
const notaTituloEl = document.getElementById("nota-titulo");
const notaDescricaoEl = document.getElementById("nota-descricao");
const notaBlocosEl = document.getElementById("nota-blocos");

// Agenda
const agendaEl = document.getElementById("agenda");
const agendaTituloEl = document.getElementById("agenda-titulo");
const agendaConteudoEl = document.getElementById("agenda-conteudo");
const agendaFerramentasEl = document.getElementById("agenda-ferramentas");
const btnSelecionarEventosEl = document.getElementById("btn-selecionar-eventos");
const btnLimparAgendaEl = document.getElementById("btn-limpar-agenda");
const agendaSelecaoEl = document.getElementById("agenda-selecao");
const agendaSelecaoResumoEl = document.getElementById("agenda-selecao-resumo");
const btnSelecionarTelaEl = document.getElementById("btn-selecionar-tela");
const btnCancelarEventosEl = document.getElementById("btn-cancelar-eventos");
const btnExcluirEventosEl = document.getElementById("btn-excluir-eventos");
const dialogoLimparAgendaEl = document.getElementById("dialogo-limpar-agenda");
const formLimparAgendaEl = document.getElementById("form-limpar-agenda");
const limparAgendaDataEl = document.getElementById("limpar-agenda-data");
const limparAgendaAlertaEl = document.getElementById("limpar-agenda-alerta");
const limparAgendaErroEl = document.getElementById("limpar-agenda-erro");
const btnConfirmarLimparAgendaEl = document.getElementById("btn-confirmar-limpar-agenda");
const agendaVisoesEl = document.querySelector(".agenda-visoes");
const btnAgendaAnteriorEl = document.getElementById("btn-agenda-anterior");
const btnAgendaProximoEl = document.getElementById("btn-agenda-proximo");
const btnAgendaHojeEl = document.getElementById("btn-agenda-hoje");
const btnNovoEventoEl = document.getElementById("btn-novo-evento");
const dialogoEventoEl = document.getElementById("dialogo-evento");
const formEventoEl = document.getElementById("form-evento");
const tituloEventoEl = document.getElementById("titulo-evento");
const eventoTituloEl = document.getElementById("evento-titulo");
const eventoDataEl = document.getElementById("evento-data");
const eventoRepetirGrupoEl = document.getElementById("evento-repetir-grupo");
const eventoRepetirEl = document.getElementById("evento-repetir");
const eventoVezesGrupoEl = document.getElementById("evento-vezes-grupo");
const eventoVezesEl = document.getElementById("evento-vezes");
const eventoRepetirPreviaEl = document.getElementById("evento-repetir-previa");
const eventoSerieEl = document.getElementById("evento-serie");
const eventoDescricaoEl = document.getElementById("evento-descricao");
const eventoContadorTituloEl = document.getElementById("evento-contador-titulo");
const eventoContadorDescricaoEl = document.getElementById("evento-contador-descricao");
const eventoErroEl = document.getElementById("evento-erro");
const btnExcluirEventoEl = document.getElementById("btn-excluir-evento");
const eventoConcluidoGrupoEl = document.getElementById("evento-concluido-grupo");
const eventoConcluidoEl = document.getElementById("evento-concluido");

// Relatórios
const relatorioEl = document.getElementById("relatorio");
const relatorioSubtituloEl = document.getElementById("relatorio-subtitulo");
const relatorioPeriodoEl = document.getElementById("relatorio-periodo");
const relatorioVazioEl = document.getElementById("relatorio-vazio");
const relatorioConteudoEl = document.getElementById("relatorio-conteudo");
const relatorioCartoesEl = document.getElementById("relatorio-cartoes");
const graficoEntradasEl = document.getElementById("grafico-entradas");
const graficoSaidasEl = document.getElementById("grafico-saidas");
const graficoSaldoEl = document.getElementById("grafico-saldo");
const relatorioInformacoesEl = document.getElementById("relatorio-informacoes");
const relatorioDestaquesEl = document.getElementById("relatorio-destaques");
const categoriasSaidasEl = document.getElementById("relatorio-categorias-saidas");
const categoriasSaidasVazioEl = document.getElementById("relatorio-categorias-saidas-vazio");
const categoriasEntradasEl = document.getElementById("relatorio-categorias-entradas");
const categoriasEntradasVazioEl = document.getElementById("relatorio-categorias-entradas-vazio");
const relatorioMaioresEl = document.getElementById("relatorio-maiores");
const relatorioMaioresVazioEl = document.getElementById("relatorio-maiores-vazio");
const relatorioAtrasadasEl = document.getElementById("relatorio-atrasadas");
const relatorioAtrasadasVazioEl = document.getElementById("relatorio-atrasadas-vazio");
const tabelaCorpoEl = document.getElementById("relatorio-tabela-corpo");
const tabelaRodapeEl = document.getElementById("relatorio-tabela-rodape");
const btnRelatorioCsvEl = document.getElementById("btn-relatorio-csv");
const btnRelatorioImprimirEl = document.getElementById("btn-relatorio-imprimir");

// Diálogo de exportar
const dialogoExportarEl = document.getElementById("dialogo-exportar");
const formExportarEl = document.getElementById("form-exportar");
const exportarPeriodoEl = document.getElementById("exportar-periodo");
const exportarPreviaEl = document.getElementById("exportar-previa");
const exportarRemoverEl = document.getElementById("exportar-remover");
const exportarEspacoEl = document.getElementById("exportar-espaco");
const exportarRemoverOpcoesEl = document.getElementById("exportar-remover-opcoes");
const exportarAjusteEl = document.getElementById("exportar-ajuste");
const exportarAjusteTextoEl = document.getElementById("exportar-ajuste-texto");
const exportarAlertaEl = document.getElementById("exportar-alerta");
const exportarErroEl = document.getElementById("exportar-erro");
const btnConfirmarExportarEl = document.getElementById("btn-confirmar-exportar");
const exportarAgendaGrupoEl = document.getElementById("exportar-agenda-grupo");
const exportarAgendaEl = document.getElementById("exportar-agenda");
const exportarAgendaTextoEl = document.getElementById("exportar-agenda-texto");
const exportarNotasGrupoEl = document.getElementById("exportar-notas-grupo");
const exportarNotasEl = document.getElementById("exportar-notas");
const exportarNotasTextoEl = document.getElementById("exportar-notas-texto");

// Diálogo de importar
const dialogoImportarEl = document.getElementById("dialogo-importar");
const formImportarEl = document.getElementById("form-importar");
const importarArquivoEl = document.getElementById("importar-arquivo");
const importarPeriodoEl = document.getElementById("importar-periodo");
const importarModoPeriodoTextoEl = document.getElementById("importar-modo-periodo-texto");
const importarModoTudoTextoEl = document.getElementById("importar-modo-tudo-texto");
const importarPreviaEl = document.getElementById("importar-previa");
const importarConflitosEl = document.getElementById("importar-conflitos");
const importarConflitosTextoEl = document.getElementById("importar-conflitos-texto");
const importarConflitosListaEl = document.getElementById("importar-conflitos-lista");
const importarAlertaEl = document.getElementById("importar-alerta");
const importarErroEl = document.getElementById("importar-erro");
const btnConfirmarImportarEl = document.getElementById("btn-confirmar-importar");
const importarAgendaGrupoEl = document.getElementById("importar-agenda-grupo");
const importarAgendaEl = document.getElementById("importar-agenda");
const importarAgendaTextoEl = document.getElementById("importar-agenda-texto");
const importarNotasGrupoEl = document.getElementById("importar-notas-grupo");
const importarNotasEl = document.getElementById("importar-notas");
const importarNotasTextoEl = document.getElementById("importar-notas-texto");

// ---------- Estado ----------

// normalizarMovimentacao garante os campos de categoria e de pagamento em dados salvos antes
// deles existirem. Saídas antigas ganham a situação uma vez só (paga se a data já chegou,
// em aberto se é futura) e isso é gravado, para não mudar sozinho quando a data chegar.
const salvas = Armazenamento.carregarMovimentacoes();
let movimentacoes = salvas.map((mov) => Regras.normalizarMovimentacao(mov, hoje()));
if (salvas.some((mov) => mov.tipo === TIPO.SAIDA && typeof mov.pago !== "boolean")) {
    Armazenamento.salvarMovimentacoes(movimentacoes);
}

// Categorias cadastradas no gerenciador: [{ id, nome, subcategorias: [{ id, nome }] }].
// Quem já tinha movimentações com categoria ganha o cadastro delas na primeira vez.
let categorias = Regras.lerCategorias(Armazenamento.carregarCategorias());
sincronizarCategorias();

// Gerenciador de categorias aberto: "categoria", "subcategoria" ou null (fechado),
// e o id do item que está sendo renomeado (ou null)
let modoGerenciador = null;
let idRenomeando = null;

// id da movimentação sendo editada; null quando o formulário está criando uma nova
let idEmEdicao = null;

// "Já está paga" acompanha o vencimento (marcada se já chegou) até a pessoa mexer nela
let pagaTocada = false;

// Dia mostrado na tela: quando o dia muda com a página aberta, a tela se atualiza
let diaDaTela = hoje();

// Recursos desligados e como o app abre (o index.html já escondeu o que está desligado)
let configuracoes = Recursos.ler(Armazenamento.carregarConfiguracoes());

// Visão escolhida nas abas e o mês mostrado na visão mensal ("AAAA-MM")
let visao = Recursos.abaAoAbrir(configuracoes);
let mesVisao = mesDeHoje();

// Filtro De/Até do histórico na visão mensal: { inicio, fim } ("AAAA-MM-DD") ou null.
// Muda só a lista e o resumo do histórico; o card de saldo continua mostrando o mês.
let periodo = null;

// ids das movimentações marcadas no histórico, e ids das que estão aparecendo na lista
const selecionadas = new Set();
let idsVisiveis = [];

// Histórico de 30 em 30: quantas aparecem agora e todas as que passam nos filtros
let limiteLista = TAMANHO_PAGINA;
let movimentacoesFiltradas = [];

// true = valores aparecem; false = aparecem como "R$ •••••"
let valoresVisiveis = !configuracoes.ocultarAoAbrir && Armazenamento.carregarValoresVisiveis();

// "claro" ou "escuro" (o index.html já aplicou o tema salvo antes de a página aparecer)
let temaAtual = Armazenamento.carregarTema();

// Guarda o timer do aviso para poder reiniciá-lo
let timerAviso = null;

// Extrato do banco que está sendo conferido: itens que podem entrar e as opções de categoria
let itensDoExtrato = [];
let categoriasDoExtrato = [];

// O que o botão "Desfazer" do aviso volta: { antes, depois } (ver fotografarDados) ou null
let desfazivel = null;

// Último relatório desenhado (usado para baixar o CSV)
let relatorioAtual = null;

// Arquivo aberto no diálogo de importar: { nome, lista, ignoradas, periodoDoArquivo }
let importacao = null;

// Agenda: eventos salvos, como a agenda é vista (mês, semana, dia), o dia de referência
// e o id do evento aberto no card (null = novo evento)
let eventos = Agenda.lerEventos(Armazenamento.carregarEventos());
let visaoAgenda = Agenda.VISAO.MES;

// Cards das notas na ordem mostrada enquanto um deles é arrastado, ou null
let cardsEmOrdem = null;

// Ids dos eventos marcados para excluir, ou null fora do modo de seleção.
// A seleção continua ao trocar de mês, semana ou dia.
let eventosSelecionados = null;
let dataAgenda = hoje();
let idEventoEmEdicao = null;

// Conta da calculadora: continua ali ao fechar e abrir o painel
let calculo = Calculadora.INICIAL;

// Notas salvas e a que está aberta (null = mostrando os cards). A nota nova só é gravada
// quando ganha algum conteúdo. notaMudou: há algo digitado que ainda não foi gravado.
let notas = Notas.lerNotas(Armazenamento.carregarNotas());
let notaAberta = null;
let notaEhNova = false;
let notaMudou = false;
let timerNota = null;

// A nota é gravada quando a pessoa para de digitar por este tempo
const ESPERA_SALVAR_NOTA_MS = 500;

// No quadro do mês, cada dia mostra até 3 itens; o resto vira "+N mais"
const MAX_ITENS_DIA_MES = 3;

// Celular: no quadro do mês os eventos viram bolinhas, e tocar no dia abre a visão do dia
const telaEstreita = window.matchMedia("(max-width: 600px)");

// ---------- Inicialização ----------

descricaoEl.maxLength = LIMITES.DESCRICAO_MAX;
novaCategoriaEl.maxLength = LIMITES.CATEGORIA_MAX;
repeticoesEl.min = LIMITES.REPETICOES_MIN;
repeticoesEl.max = LIMITES.REPETICOES_MAX;
dataEl.value = hoje();

formEl.addEventListener("submit", registrarMovimentacao);
descricaoEl.addEventListener("input", atualizarContador);
dataEl.addEventListener("input", () => {
    atualizarOpcaoPaga();
    atualizarPreviaRecorrencia();
});
formEl.querySelectorAll('input[name="tipo"]').forEach((radio) => {
    radio.addEventListener("change", atualizarOpcaoPaga);
});
pagaEl.addEventListener("change", () => {
    pagaTocada = true;
    atualizarOpcaoPaga();
});
// O valor é formatado antes de a prévia da recorrência ler o campo
valorEl.addEventListener("input", formatarCampoValor);
valorEl.addEventListener("paste", colarValor);
valorEl.addEventListener("input", atualizarPreviaRecorrencia);
// "Repetir todo mês" e "Parcelar": só uma de cada vez
[[repetirEl, parcelarEl], [parcelarEl, repetirEl]].forEach(([marcada, outra]) => {
    marcada.addEventListener("change", () => {
        if (marcada.checked) outra.checked = false;
        atualizarOpcoesRecorrencia();
        atualizarOpcaoPaga();
    });
});
repeticoesEl.addEventListener("input", atualizarPreviaRecorrencia);
btnCancelarEdicaoEl.addEventListener("click", cancelarEdicao);
btnLimparTudoEl.addEventListener("click", limparTudo);

// Filtros: trocar qualquer um volta a lista para as primeiras 30
buscaEl.addEventListener("input", () => {
    atualizarHistoricoDoInicio();
    // A lista muda a cada letra: sem a animação de entrada, que ficaria piscando
    listaEl.querySelectorAll(".movimentacao").forEach((li) => li.classList.add("sem-animacao"));
});
btnLimparBuscaEl.addEventListener("click", () => {
    buscaEl.value = "";
    atualizarHistoricoDoInicio();
    buscaEl.focus();
});
filtroTipoEl.addEventListener("change", atualizarHistoricoDoInicio);
filtroQuandoEl.addEventListener("change", atualizarHistoricoDoInicio);
filtroSituacaoEl.addEventListener("change", atualizarHistoricoDoInicio);
filtroMesEl.addEventListener("change", atualizarHistoricoDoInicio);
filtroCategoriaEl.addEventListener("change", () => {
    atualizarOpcoesSubcategoria(); // a lista de subcategorias depende da categoria
    atualizarHistoricoDoInicio();
});
filtroSubcategoriaEl.addEventListener("change", atualizarHistoricoDoInicio);
btnLimparFiltrosEl.addEventListener("click", limparFiltros);

// Gerenciador de categorias
btnCategoriaEl.addEventListener("click", () => alternarGerenciador("categoria"));
btnSubcategoriaEl.addEventListener("click", () => alternarGerenciador("subcategoria"));
btnFecharGerenciadorEl.addEventListener("click", () => fecharGerenciador(true));
btnCriarCategoriaEl.addEventListener("click", criarCategoria);
novaCategoriaEl.addEventListener("keydown", (evento) => {
    if (evento.key === "Enter") {
        evento.preventDefault(); // não registra a movimentação
        criarCategoria();
    }
});
novaCategoriaEl.addEventListener("input", () => mostrarErroGerenciador(""));
gerenciadorListaEl.addEventListener("click", tratarCliqueNoGerenciador);
gerenciadorListaEl.addEventListener("keydown", tratarTeclaNoGerenciador);
document.addEventListener("click", fecharGerenciadorAoClicarFora);
document.addEventListener("keydown", fecharGerenciadorComEsc);

// Visão Geral / Mensal e navegação entre meses
abasVisaoEl.addEventListener("click", trocarVisao);
btnMesAnteriorEl.addEventListener("click", () => irParaMes(Regras.deslocarMes(mesVisao, -1)));
btnMesProximoEl.addEventListener("click", () => irParaMes(Regras.deslocarMes(mesVisao, 1)));
btnMesAtualEl.addEventListener("click", () => irParaMes(mesDeHoje()));

// Filtro De/Até: preencher uma data só já mostra aquele dia; depois dá para ajustar a outra
periodoInicioEl.addEventListener("change", () => {
    if (!periodoFimEl.value) periodoFimEl.value = periodoInicioEl.value;
    aplicarPeriodo();
});
periodoFimEl.addEventListener("change", () => {
    if (!periodoInicioEl.value) periodoInicioEl.value = periodoFimEl.value;
    aplicarPeriodo();
});

// Seleção de várias movimentações
listaEl.addEventListener("change", tratarSelecaoNaLista);
btnSelecionarTodasEl.addEventListener("click", selecionarTodas);
btnCancelarSelecaoEl.addEventListener("click", cancelarSelecao);
btnExcluirSelecionadasEl.addEventListener("click", excluirSelecionadas);
btnPagarSelecionadasEl.addEventListener("click", pagarSelecionadas);

// Visão mensal: planilha e impressão do que está filtrado
btnFiltroCsvEl.addEventListener("click", exportarFiltroCSV);
btnFiltroImprimirEl.addEventListener("click", imprimirFiltro);
window.addEventListener("afterprint", () => document.body.classList.remove("imprimindo-historico"));

// Um único listener na lista cuida dos botões de todos os itens (delegação de eventos),
// assim não é preciso usar onclick no HTML gerado
listaEl.addEventListener("click", tratarCliqueNaLista);

// Barra do topo
btnVisibilidadeEl.addEventListener("click", alternarVisibilidade);
btnTemaEl.addEventListener("click", alternarTema);
btnDadosEl.addEventListener("click", alternarMenuDados);
btnExportarEl.addEventListener("click", abrirExportar);
btnImportarEl.addEventListener("click", () => arquivoImportarEl.click());
arquivoImportarEl.addEventListener("change", abrirImportar);
boasVindasOpcoesEl.addEventListener("click", (evento) => {
    const cartao = evento.target.closest("[data-predefinicao]");
    if (cartao) marcarBoasVindas(cartao.dataset.predefinicao);
});
formBoasVindasEl.addEventListener("submit", (evento) => {
    evento.preventDefault();
    dialogoBoasVindasEl.close();
});
// Vale também para quem fecha com Esc: fica a versão que estava marcada
dialogoBoasVindasEl.addEventListener("close", () => {
    const { predefinicao } = boasVindasOpcoesEl.querySelector('[aria-pressed="true"]').dataset;
    mudarConfiguracoes(Recursos.usarPredefinicao(configuracoes, predefinicao));
});
btnConfiguracoesEl.addEventListener("click", abrirConfiguracoes);
configPredefinicoesEl.addEventListener("click", (evento) => {
    const cartao = evento.target.closest("[data-predefinicao]");
    if (cartao) mudarConfiguracoes(Recursos.usarPredefinicao(configuracoes, cartao.dataset.predefinicao));
});
configRecursosEl.addEventListener("change", (evento) => {
    mudarConfiguracoes(Recursos.mudar(configuracoes, evento.target.dataset.id, evento.target.checked));
});
configTemaEl.addEventListener("change", () => {
    if (configTemaEl.value !== temaAtual) alternarTema();
});
configAbaEl.addEventListener("change", () => mudarConfiguracoes({ ...configuracoes, abaInicial: configAbaEl.value }));
configOcultarEl.addEventListener("change", () => mudarConfiguracoes({ ...configuracoes, ocultarAoAbrir: configOcultarEl.checked }));
btnImportarExtratoEl.addEventListener("click", () => arquivoExtratoEl.click());
arquivoExtratoEl.addEventListener("change", abrirExtrato);
formExtratoEl.addEventListener("submit", confirmarExtrato);
extratoListaEl.addEventListener("change", tratarMudancaNoExtrato);
extratoTodasEl.addEventListener("change", () => {
    extratoListaEl.querySelectorAll(".extrato-marcar").forEach((caixa) => {
        caixa.checked = extratoTodasEl.checked;
    });
    atualizarContagemDoExtrato();
});
document.addEventListener("click", fecharMenuAoClicarFora);
document.addEventListener("keydown", fecharMenuComEsc);
document.addEventListener("keydown", cancelarSelecaoComEsc);

// Seletores de período: relatórios, exportar e importar
const seletorRelatorio = criarSeletorPeriodo(relatorioPeriodoEl, "relatorio",
    [TIPO_PERIODO.MES, TIPO_PERIODO.MESES, TIPO_PERIODO.ANO, TIPO_PERIODO.ULTIMOS_12, TIPO_PERIODO.PROXIMOS_12, TIPO_PERIODO.TUDO],
    atualizarRelatorio);
const seletorExportar = criarSeletorPeriodo(exportarPeriodoEl, "exportar",
    [TIPO_PERIODO.TUDO, TIPO_PERIODO.MES, TIPO_PERIODO.MESES, TIPO_PERIODO.ANO],
    atualizarPreviaExportar);
const seletorImportar = criarSeletorPeriodo(importarPeriodoEl, "importar",
    [TIPO_PERIODO.TUDO, TIPO_PERIODO.MES, TIPO_PERIODO.MESES, TIPO_PERIODO.ANO],
    atualizarPreviaImportar);
seletorRelatorio.definirEscolha({ tipo: TIPO_PERIODO.ANO, ano: hoje().slice(0, 4) });

// Relatórios
btnRelatorioCsvEl.addEventListener("click", baixarRelatorioCSV);
btnRelatorioImprimirEl.addEventListener("click", () => window.print());

// Diálogos de exportar e importar
exportarRemoverEl.addEventListener("change", atualizarPreviaExportar);
exportarAjusteEl.addEventListener("change", atualizarPreviaExportar);
exportarAgendaEl.addEventListener("change", atualizarPreviaExportar);
exportarNotasEl.addEventListener("change", atualizarPreviaExportar);
formExportarEl.addEventListener("submit", confirmarExportar);
formImportarEl.addEventListener("change", (evento) => {
    // Os seletores de período já avisam sozinhos; aqui só os rádios de modo e de conflito
    if (evento.target.name === "modo-importar" || evento.target.name === "conflito-importar"
        || evento.target === importarAgendaEl || evento.target === importarNotasEl) {
        atualizarPreviaImportar();
    }
});
formImportarEl.addEventListener("submit", confirmarImportar);
dialogoImportarEl.addEventListener("close", () => {
    importacao = null;
});
// Agenda
btnAgendaAnteriorEl.addEventListener("click", () => irParaDataAgenda(Agenda.navegar(dataAgenda, visaoAgenda, -1)));
btnAgendaProximoEl.addEventListener("click", () => irParaDataAgenda(Agenda.navegar(dataAgenda, visaoAgenda, 1)));
btnAgendaHojeEl.addEventListener("click", () => irParaDataAgenda(hoje()));
agendaVisoesEl.addEventListener("click", (evento) => {
    const botao = evento.target.closest("[data-agenda-visao]");
    if (botao) trocarVisaoAgenda(botao.dataset.agendaVisao);
});
btnNovoEventoEl.addEventListener("click", () => abrirEvento({ data: dataAgenda }));
agendaConteudoEl.addEventListener("click", tratarCliqueNaAgenda);
// Arrastar um evento para outro dia, no mês ou na semana
Arrastar.iniciar(agendaConteudoEl, {
    item: '.agenda-chip[data-acao="editar-evento"]',
    alvo: ".agenda-celula, .agenda-coluna",
    pode: podeArrastarEventos,
    aoSoltar: (chip, dia) => mudarDiaDoEvento(Number(chip.dataset.id), dia.dataset.data)
});
btnSelecionarEventosEl.addEventListener("click", () => mudarSelecaoDeEventos(new Set()));
btnCancelarEventosEl.addEventListener("click", () => mudarSelecaoDeEventos(null));
btnSelecionarTelaEl.addEventListener("click", selecionarEventosDaTela);
btnExcluirEventosEl.addEventListener("click", excluirEventosSelecionados);
document.addEventListener("keydown", (evento) => {
    if (evento.key === "Escape" && eventosSelecionados && menuDadosEl.hidden && !algumDialogoAberto()) mudarSelecaoDeEventos(null);
});
btnLimparAgendaEl.addEventListener("click", abrirLimparAgenda);
formLimparAgendaEl.addEventListener("input", atualizarLimparAgenda);
formLimparAgendaEl.addEventListener("submit", confirmarLimparAgenda);
formEventoEl.addEventListener("submit", salvarEvento);
btnExcluirEventoEl.addEventListener("click", excluirEventoAberto);
eventoTituloEl.addEventListener("input", atualizarContadoresEvento);
eventoRepetirEl.addEventListener("change", () => {
    // Sugestão para cada frequência: 3 meses, 1 ano ou 5 anos
    eventoVezesEl.value = { semana: 12, mes: 12, ano: 5 }[eventoRepetirEl.value] || "";
    atualizarRepeticaoDoEvento();
});
eventoVezesEl.addEventListener("input", atualizarRepeticaoDoEvento);
eventoDataEl.addEventListener("input", atualizarRepeticaoDoEvento);
eventoDescricaoEl.addEventListener("input", atualizarContadoresEvento);
telaEstreita.addEventListener("change", () => {
    if (visao === VISAO.AGENDA) atualizarAgenda();
});

// Notas
const editorNotas = EditorNotas.criar(notaBlocosEl, {
    aoMudar: (blocos) => mudarNotaAberta({ blocos }),
    aoSairPorCima: () => focarFimDoCampo(notaDescricaoEl)
});
btnNovaNotaEl.addEventListener("click", iniciarNota);
btnVoltarNotasEl.addEventListener("click", () => {
    if (fecharNota()) btnNovaNotaEl.focus({ preventScroll: true });
});
btnExcluirNotaAbertaEl.addEventListener("click", () => excluirNota(notaAberta.id));
notasListaEl.addEventListener("click", tratarCliqueNasNotas);
ordemNotasEl.addEventListener("change", () => escolherOrdemDasNotas(ordemNotasEl.value));
// Arrastar um card para outro lugar
Arrastar.iniciar(notasListaEl, {
    item: ".nota-card",
    alvo: ".nota-card",
    pode: (card, clicado) => notas.length > 1 && !clicado.closest(".btn-excluir"),
    aoPassar: abrirEspacoParaNota,
    aoSoltar: soltarNota,
    aoCancelar: atualizarNotas
});
prepararCampoDaNota(notaTituloEl, "titulo", Notas.LIMITES.TITULO_MAX, null, () => focarFimDoCampo(notaDescricaoEl));
prepararCampoDaNota(notaDescricaoEl, "descricao", Notas.LIMITES.DESCRICAO_MAX,
    () => focarFimDoCampo(notaTituloEl), () => editorNotas.focarInicio());
// Fechar ou esconder a página não pode perder o que acabou de ser digitado
window.addEventListener("pagehide", salvarNotaAberta);
document.addEventListener("visibilitychange", () => {
    if (document.hidden) salvarNotaAberta();
});

document.querySelectorAll("dialog [data-fechar]").forEach((botao) => {
    botao.addEventListener("click", () => botao.closest("dialog").close());
});

// Limites de gastos por categoria
btnDefinirLimitesEl.addEventListener("click", abrirLimites);
formLimitesEl.addEventListener("submit", salvarLimites);
btnAdicionarLimiteEl.addEventListener("click", () => mostrarOpcoesDeLimite(limitesOpcoesEl.hidden));
limitesOpcoesEl.addEventListener("click", adicionarLimite);
limitesCamposEl.addEventListener("click", tirarLimite);
// Esc com a lista de categorias aberta fecha só a lista
dialogoLimitesEl.addEventListener("cancel", (evento) => {
    if (limitesOpcoesEl.hidden) return;
    evento.preventDefault();
    mostrarOpcoesDeLimite(false);
    btnAdicionarLimiteEl.focus();
});

// O tempo do aviso não para com o mouse em cima: ele pode aparecer bem debaixo do mouse
// parado (onde estava o botão de confirmar) e nunca mais sumir
btnDesfazerEl.addEventListener("click", desfazer);

// Calculadora
btnCalculadoraEl.addEventListener("click", () => alternarCalculadora(calculadoraPainelEl.hidden));
document.getElementById("btn-fechar-calculadora").addEventListener("click", () => alternarCalculadora(false));
calculadoraPainelEl.addEventListener("click", tratarCliqueNaCalculadora);
calculadoraPainelEl.addEventListener("keydown", tratarTeclaNaCalculadora);

// Aplicativo
btnInstalarEl.addEventListener("click", instalarAplicativo);
btnAtualizarVersaoEl.addEventListener("click", atualizarVersaoDoApp);
btnBackupAgoraEl.addEventListener("click", abrirExportar);
btnBackupDepoisEl.addEventListener("click", () => {
    mudarRegistroDeBackup({ adiadoAte: Agenda.somarDias(hoje(), LIMITES.DIAS_ADIAR_BACKUP) });
});
Pwa.iniciar({
    aoMudarInstalacao: () => {
        btnInstalarEl.hidden = Pwa.modoDeInstalar() === null;
    },
    aoHaverVersaoNova: () => {
        faixaVersaoEl.hidden = false;
    }
});

aplicarVisibilidade();
aplicarTema();
aplicarRecursos();
atualizarContador();
atualizarSeletoresCategoria();
atualizarOpcoesRecorrencia();
atualizarOpcaoPaga();
atualizarTela();
if (Armazenamento.primeiraVez()) abrirBoasVindas();

// A situação das contas depende do dia (vence hoje, atrasada): se o dia mudar com a
// página aberta, a tela se atualiza sozinha
setInterval(() => {
    if (hoje() === diaDaTela) return;
    diaDaTela = hoje();
    atualizarOpcaoPaga();
    atualizarTela();
}, 60 * 1000);

// ---------- #17 Registrar movimentação (e salvar edição) ----------

async function registrarMovimentacao(evento) {
    evento.preventDefault(); // evita recarregar a página

    const parcelar = idEmEdicao === null && parcelarEl.checked;
    const criandoSerie = parcelar || (idEmEdicao === null && repetirEl.checked);
    const repeticoes = criandoSerie ? Number(repeticoesEl.value) : 1;
    const formulario = lerFormulario();
    let erro = Regras.validarMovimentacao(formulario);
    if (!erro && parcelar) erro = Regras.validarParcelamento(formulario.valor, repeticoes);
    else if (!erro && criandoSerie) erro = Regras.validarRepeticoes(repeticoes);
    if (erro) {
        mostrarErro(erro);
        return;
    }

    // Se já existe "Alimentação" e a categoria veio como "alimentação", usa a grafia que já existe
    const dados = Regras.aplicarGrafiaExistente(movimentacoes, formulario);

    if (idEmEdicao !== null) {
        await salvarEdicao(dados);
        return;
    }

    const saida = dados.tipo === TIPO.SAIDA;
    const paga = saida && pagaEl.checked;
    const novas = Regras.criarMovimentacoes(dados, novoId(), repeticoes, { paga, hoje: hoje(), parcelar });
    if (!salvar(Regras.adicionarMovimentacoes(movimentacoes, novas))) {
        mostrarErro("Não foi possível salvar. Verifique se o navegador permite armazenamento local.");
        return;
    }

    sairModoEdicao();
    atualizarTela();
    const sobreLimite = avisoDoLimite(novas[0]);
    if (parcelar) {
        mostrarAviso(`"${novas[0].descricao}": ${exibirValor(dados.valor)} em ${repeticoes} parcelas, `
            + `até ${Regras.formatarData(novas[novas.length - 1].data)}${paga ? " (a primeira já paga)" : ""}.${sobreLimite}`);
    } else if (repeticoes > 1) {
        const ultima = Regras.formatarData(novas[novas.length - 1].data);
        mostrarAviso(saida
            ? `${repeticoes} saídas registradas, uma por mês, até ${ultima}${paga ? " (a primeira já paga)" : ""}.${sobreLimite}`
            : `${repeticoes} movimentações registradas, uma por mês, até ${ultima}.`);
    } else if (saida && !paga) {
        mostrarAviso(`"${novas[0].descricao}" ficou em "A pagar", com vencimento em ${Regras.formatarData(novas[0].data)}.${sobreLimite}`);
    } else if (sobreLimite) {
        mostrarAviso(`"${novas[0].descricao}" registrada.${sobreLimite}`);
    }
}

// Salva a edição. Numa movimentação recorrente com parcelas seguintes, pergunta se a
// mudança vale só para esta parcela ou para esta e as próximas.
async function salvarEdicao(dados) {
    const id = idEmEdicao;
    const atual = movimentacoes.find((mov) => mov.id === id);
    if (!atual) {
        sairModoEdicao();
        return;
    }

    let escopo = "uma";
    const proximas = Regras.proximasDaSerie(movimentacoes, id);
    if (proximas.length > 0) {
        escopo = await perguntarEscopoDaSerie("editar", atual, proximas);
        if (!escopo) return;
    }

    const antes = fotografarDados();
    const quando = new Date().toISOString();
    // O pagamento ("Paga") vale só para esta parcela
    const comPagamento = dados.tipo === TIPO.SAIDA ? { ...dados, pago: pagaEl.checked } : dados;
    const novaLista = escopo === "serie"
        ? Regras.editarSerie(movimentacoes, id, comPagamento, quando, hoje())
        : Regras.editarMovimentacao(movimentacoes, id, comPagamento, quando, hoje());
    if (!salvar(novaLista)) {
        mostrarErro("Não foi possível salvar. Verifique se o navegador permite armazenamento local.");
        return;
    }

    sairModoEdicao();
    atualizarTela();
    mostrarAvisoComDesfazer(escopo === "serie"
        ? `Alterações salvas nesta e em mais ${proximas.length} ${proximas.length === 1 ? "parcela" : "parcelas"}.`
        : "Alterações salvas.", antes);
}

// Um id que ainda não existe; numa série, os ids seguintes também ficam livres
function novoId() {
    const maior = movimentacoes.reduce((maximo, mov) => Math.max(maximo, mov.id), 0);
    return Math.max(Date.now(), maior + 1);
}

// ---------- Campo de valor ----------

// Formata enquanto a pessoa digita, como numa maquininha: os dígitos entram pelos centavos
// (1 -> 0,01; 10 -> 0,10; 100 -> 1,00). Apagar tira o último dígito.
function formatarCampoValor({ currentTarget: campo }) {
    campo.value = Regras.formatarValorDigitado(campo.value);
    const fim = campo.value.length;
    campo.setSelectionRange(fim, fim);
}

// Colar "10,50" ou "R$ 1.234,56" traz o valor inteiro, e não dígito por dígito
function colarValor(evento) {
    evento.preventDefault();
    const valor = Regras.lerValorColado(evento.clipboardData ? evento.clipboardData.getData("text") : "");
    if (valor === null || valor > LIMITES.VALOR_MAX) return;
    const campo = evento.currentTarget;
    campo.value = Regras.valorParaCampo(valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
}

function lerFormulario() {
    const tipoMarcado = formEl.querySelector('input[name="tipo"]:checked');
    return {
        tipo: tipoMarcado ? tipoMarcado.value : "",
        valor: Regras.lerValorDigitado(valorEl.value),
        data: dataEl.value,
        descricao: descricaoEl.value.trim(),
        categoria: categoriaEl.value.trim(),
        subcategoria: subcategoriaEl.value.trim()
    };
}

function limparFormulario() {
    formEl.reset();
    // Campos escondidos não voltam com o reset(): limpa a categoria escolhida à mão
    categoriaEl.value = "";
    subcategoriaEl.value = "";
    dataEl.value = hoje();
    repeticoesEl.value = "12";
    pagaTocada = false;
    esconderErro();
    atualizarContador();
    atualizarSeletoresCategoria();
    atualizarOpcoesRecorrencia();
    atualizarOpcaoPaga();
    descricaoEl.focus();
}

// ---------- Recorrência ("Repetir todo mês") ----------

// A opção só aparece ao registrar uma movimentação nova
function atualizarOpcoesRecorrencia() {
    const editando = idEmEdicao !== null;
    opcaoRepetirGrupoEl.hidden = editando;
    const parcelar = !editando && parcelarEl.checked;
    recorrenciaOpcoesEl.hidden = editando || !(repetirEl.checked || parcelar);
    rotuloValorEl.textContent = parcelar ? "Valor total (R$)" : "Valor (R$)";
    rotuloRepeticoesEl.textContent = parcelar ? "Em quantas vezes" : "Quantas vezes (contando esta)";
    atualizarPreviaRecorrencia();
}

// "10x de R$ 120,00" ou, quando sobram centavos, "1ª de R$ 33,34 + 2x de R$ 33,33"
function textoDasParcelas(valores) {
    const [primeira, ...outras] = valores;
    return primeira === outras[0]
        ? `${valores.length}x de ${exibirValor(primeira)}`
        : `1ª de ${exibirValor(primeira)} + ${outras.length}x de ${exibirValor(outras[0])}`;
}

// "12 movimentações de R$ 100,00, todo dia 10" / "De 10/11/2026 a 10/10/2027 · Total: R$ 1.200,00"
function atualizarPreviaRecorrencia() {
    if (recorrenciaOpcoesEl.hidden) return;

    const repeticoes = Number(repeticoesEl.value);
    const valor = Regras.lerValorDigitado(valorEl.value);
    if (!Regras.dataValida(dataEl.value) || Regras.validarRepeticoes(repeticoes)) {
        previaRecorrenciaEl.replaceChildren(criarLinhaDeTexto([
            `De ${LIMITES.REPETICOES_MIN} a ${LIMITES.REPETICOES_MAX} vezes, contando a primeira.`
        ]));
        return;
    }

    const parcelar = parcelarEl.checked;
    const erroDasParcelas = parcelar && valor > 0 ? Regras.validarParcelamento(valor, repeticoes) : null;
    if (erroDasParcelas) {
        previaRecorrenciaEl.replaceChildren(criarLinhaDeTexto([erroDasParcelas]));
        return;
    }

    const resumo = Regras.resumirRecorrencia(dataEl.value, valor > 0 ? valor : 0, repeticoes);
    let oQue = `${repeticoes} ${parcelar ? "parcelas" : "movimentações"}`;
    if (valor > 0) {
        oQue = parcelar
            ? textoDasParcelas(Regras.dividirEmParcelas(valor, repeticoes))
            : `${oQue} de ${exibirValor(Regras.arredondarCentavos(valor))}`;
    }
    const linhas = [
        criarLinhaDeTexto([oQue, `todo dia ${resumo.dia}`]),
        criarLinhaDeTexto([
            `De ${Regras.formatarData(resumo.primeira)} a ${Regras.formatarData(resumo.ultima)}`,
            ...(valor > 0 ? [`Total: ${exibirValor(parcelar ? valor : resumo.total)}`] : [])
        ])
    ];
    if (resumo.ajustaFimDoMes) {
        linhas.push(criarLinhaDeTexto([`Nos meses sem dia ${resumo.dia}, fica no último dia do mês.`]));
    }
    previaRecorrenciaEl.replaceChildren(...linhas);
}

// Perguntas abertas: diálogo -> função que encerra a pergunta
const perguntasAbertas = new WeakMap();

// Abre o diálogo e espera a resposta: o que "lerResposta" devolver ao confirmar,
// ou null se a pessoa cancelar (botão Cancelar, Esc)
function esperarResposta(dialogo, form, lerResposta) {
    // Reaberto antes de a pergunta anterior terminar: ela termina agora, sem resposta
    perguntasAbertas.get(dialogo)?.();
    return new Promise((resolver) => {
        let resposta = null;
        const encerrar = () => {
            form.removeEventListener("submit", aoConfirmar);
            dialogo.removeEventListener("close", aoFechar);
            perguntasAbertas.delete(dialogo);
            resolver(resposta);
        };
        const aoConfirmar = (evento) => {
            evento.preventDefault();
            resposta = lerResposta();
            dialogo.close();
            encerrar();
        };
        // O aviso de "fechou" chega atrasado: com o diálogo aberto, é de uma pergunta anterior
        const aoFechar = () => {
            if (!dialogo.open) encerrar();
        };
        form.addEventListener("submit", aoConfirmar);
        dialogo.addEventListener("close", aoFechar);
        perguntasAbertas.set(dialogo, encerrar);
        if (!dialogo.open) dialogo.showModal();
    });
}

// ---------- Diálogo de confirmação (no lugar do confirm() do navegador) ----------

// Mostra o card de confirmação e espera a resposta. Devolve:
//   true  - confirmou (botão principal)
//   "alternativa" - escolheu o botão do meio (ex.: "Exportar antes"), quando existe
//   false - cancelou (botão Cancelar, Esc ou fora do card)
// opcoes:
//   tipo:        TIPO_CONFIRMACAO (ícone e cor do botão principal)
//   titulo:      a pergunta, curta ("Excluir movimentação?")
//   texto:       o que vai acontecer, em uma ou duas frases
//   resumo:      linhas do quadro de destaque; cada linha é uma lista de partes ["Mercado", "10/12/2026"]
//   lista:       nomes do que será afetado (mostra até MAX_ITENS_CONFIRMACAO e "e mais N")
//   alerta:      aviso em vermelho ("O saldo de hoje vai mudar.")
//   dica:        observação pequena no fim
//   botao:       texto do botão principal; cancelar: texto do botão de cancelar
//   alternativa: texto de um terceiro botão (opcional)
function confirmar({
    tipo = TIPO_CONFIRMACAO.AVISO, titulo, texto = "", resumo = [], lista = [], alerta = "", dica = "",
    botao = "Confirmar", cancelar = "Cancelar", alternativa = ""
}) {
    const perigo = tipo !== TIPO_CONFIRMACAO.AVISO;
    const icone = { [TIPO_CONFIRMACAO.EXCLUIR]: ICONE.lixeira, [TIPO_CONFIRMACAO.PERIGO]: ICONE.alerta }[tipo] || ICONE.info;

    dialogoConfirmarEl.dataset.tipo = tipo;
    confirmarIconeEl.replaceChildren(criarIcone(icone));
    confirmarTituloEl.textContent = titulo;
    confirmarTextoEl.textContent = texto;
    confirmarTextoEl.hidden = !texto;
    confirmarResumoEl.replaceChildren(...resumo.map((partes) => criarLinhaDeTexto(partes)));

    const itens = lista.slice(0, MAX_ITENS_CONFIRMACAO).map((nome) => {
        const li = document.createElement("li");
        li.textContent = nome;
        return li;
    });
    if (lista.length > MAX_ITENS_CONFIRMACAO) {
        const resto = document.createElement("li");
        resto.className = "confirmar-lista-resto";
        resto.textContent = `e mais ${lista.length - MAX_ITENS_CONFIRMACAO}`;
        itens.push(resto);
    }
    confirmarListaEl.replaceChildren(...itens);
    confirmarListaEl.hidden = itens.length === 0;

    confirmarAlertaEl.textContent = alerta;
    confirmarAlertaEl.hidden = !alerta;
    confirmarDicaEl.textContent = dica;
    confirmarDicaEl.hidden = !dica;

    btnConfirmarOkEl.textContent = botao;
    btnConfirmarOkEl.classList.toggle("perigo", perigo);
    btnConfirmarCancelarEl.textContent = cancelar;
    btnConfirmarCancelarEl.hidden = !cancelar; // só informação: basta um botão
    btnConfirmarAlternativaEl.textContent = alternativa;
    btnConfirmarAlternativaEl.hidden = !alternativa;

    let alternativaEscolhida = false;
    const aoCancelar = () => dialogoConfirmarEl.close();
    const aoEscolherAlternativa = () => {
        alternativaEscolhida = true;
        dialogoConfirmarEl.close();
    };
    // Clicar no fundo escuro, fora do card, também cancela
    const aoClicarFora = (evento) => {
        if (evento.target === dialogoConfirmarEl) dialogoConfirmarEl.close();
    };
    btnConfirmarCancelarEl.addEventListener("click", aoCancelar);
    btnConfirmarAlternativaEl.addEventListener("click", aoEscolherAlternativa);
    dialogoConfirmarEl.addEventListener("click", aoClicarFora);

    const resposta = esperarResposta(dialogoConfirmarEl, formConfirmarEl, () => true);
    // Em ações perigosas o foco começa no Cancelar: um Enter sem querer não apaga nada
    (perigo ? btnConfirmarCancelarEl : btnConfirmarOkEl).focus();

    return resposta.then((confirmou) => {
        btnConfirmarCancelarEl.removeEventListener("click", aoCancelar);
        btnConfirmarAlternativaEl.removeEventListener("click", aoEscolherAlternativa);
        dialogoConfirmarEl.removeEventListener("click", aoClicarFora);
        if (confirmou) return true;
        return alternativaEscolhida ? "alternativa" : false;
    });
}

// "+ R$ 100,00" (entrada) ou "- R$ 50,00" (saída)
function valorComSinal(mov) {
    return `${mov.tipo === TIPO.ENTRADA ? "+" : "-"} ${exibirValor(mov.valor)}`;
}

// "Saída · paga em 03/12/2026", "Saída · atrasada", "Entrada"
function situacaoCurta(mov) {
    if (mov.tipo === TIPO.ENTRADA) return Regras.ehFutura(mov, hoje()) ? "Entrada futura" : "Entrada";
    const status = Regras.statusSaida(mov, hoje());
    if (status === STATUS.PAGA) return mov.dataPagamento ? `Saída paga em ${Regras.formatarData(mov.dataPagamento)}` : "Saída paga";
    return `Saída ${Regras.nomeStatus(status).toLowerCase()}`;
}

// acao: "editar" ou "excluir". Devolve "uma", "serie" ou null (cancelou).
function perguntarEscopoDaSerie(acao, mov, proximas) {
    const { parcela, total, parcelada } = mov.recorrencia;
    const oQue = parcelada ? "compra parcelada" : "movimentação recorrente";
    const ultima = proximas.reduce((maior, item) => (item.data > maior.data ? item : maior), proximas[0]);
    const verbo = acao === "excluir" ? "Exclui" : "Muda";

    return abrirEscopoDaSerie(acao, {
        oQue,
        texto: `"${mov.descricao}" é a parcela ${parcela} de ${total}.`,
        rotuloUma: "Só esta parcela",
        uma: `${verbo} só a de ${Regras.formatarData(mov.data)}.`,
        rotuloTodas: "Esta e as próximas",
        todas: `${verbo} esta e mais ${proximas.length} ${proximas.length === 1 ? "parcela" : "parcelas"}, `
            + `até ${Regras.formatarData(ultima.data)}. `
            + (mov.tipo === TIPO.SAIDA ? "As anteriores e as já pagas não mudam." : "As anteriores não mudam.")
    });
}

// O mesmo, para os eventos da agenda que se repetem
function perguntarEscopoDoEvento(acao, evento, proximos) {
    const ultima = proximos.reduce((maior, item) => (item.data > maior ? item.data : maior), proximos[0].data);
    const verbo = { excluir: "Exclui", mover: "Move" }[acao] || "Muda";
    return abrirEscopoDaSerie(acao, {
        oQue: "evento que se repete",
        texto: `"${evento.titulo}" é o evento ${evento.serie.numero} de ${evento.serie.total}.`,
        rotuloUma: "Só este evento",
        uma: `${verbo} só o de ${Regras.formatarData(evento.data)}.`,
        rotuloTodas: "Este e os próximos",
        todas: `${verbo} este e mais ${textoQuantidade(proximos.length, "evento", "eventos")}, até ${Regras.formatarData(ultima)}. `
            + "Os anteriores e os já concluídos não mudam."
    });
}

// Devolve "uma", "serie" ou null (cancelou)
function abrirEscopoDaSerie(acao, { oQue, texto, rotuloUma, uma, rotuloTodas, todas }) {
    const [botao, pergunta] = {
        excluir: ["Excluir", "O que excluir?"],
        mover: ["Mover", "O que mover?"]
    }[acao] || ["Salvar", "Onde aplicar as alterações?"];
    tituloSerieEl.textContent = `${botao} ${oQue}`;
    serieTextoEl.textContent = `${texto} ${pergunta}`;
    serieUmaRotuloEl.textContent = rotuloUma;
    serieUmaTextoEl.textContent = uma;
    serieTodasRotuloEl.textContent = rotuloTodas;
    serieTodasTextoEl.textContent = todas;
    btnConfirmarSerieEl.textContent = botao;
    btnConfirmarSerieEl.classList.toggle("perigo", acao === "excluir");
    formSerieEl.querySelector('input[name="escopo-serie"][value="uma"]').checked = true;

    return esperarResposta(dialogoSerieEl, formSerieEl,
        () => formSerieEl.querySelector('input[name="escopo-serie"]:checked').value);
}

function tipoDoFormulario() {
    return formEl.querySelector('input[name="tipo"]:checked')?.value || "";
}

// Saída: a data vira "Vencimento" e aparece a opção de pagamento. Ao registrar, "Já está
// paga" vem marcada se o vencimento já chegou (até a pessoa mexer nela). Embaixo do campo
// de data, um aviso explica como a movimentação vai contar no saldo.
function atualizarOpcaoPaga() {
    const saida = tipoDoFormulario() === TIPO.SAIDA;
    const editando = idEmEdicao !== null;
    const dataOk = Regras.dataValida(dataEl.value);

    const parcelar = !editando && parcelarEl.checked;
    const emSerie = parcelar || (!editando && repetirEl.checked);

    rotuloDataEl.textContent = (saida ? "Vencimento" : "Data") + (parcelar ? " da 1ª parcela" : "");
    opcaoPagaGrupoEl.hidden = !saida;
    if (saida && !editando && !pagaTocada && dataOk) pagaEl.checked = dataEl.value <= hoje();

    if (!editando) {
        textoPagaEl.textContent = emSerie ? "A primeira já está paga" : "Já está paga";
        detalhePagaEl.textContent = pagaEl.checked
            ? (dataOk && dataEl.value > hoje()
                ? "Paga adiantada: sai do saldo hoje."
                : "Sai do saldo na data do vencimento.")
            : "Fica em \"A pagar\" e só sai do saldo quando você marcar como paga.";
    }

    let aviso = "";
    if (dataOk && !saida && dataEl.value > hoje()) {
        aviso = "Data futura: entra no saldo previsto e só passa a contar no saldo atual nesse dia.";
    } else if (dataOk && saida && !pagaEl.checked) {
        if (dataEl.value < hoje()) aviso = "O vencimento já passou: fica como atrasada até você marcar como paga.";
        else if (dataEl.value === hoje()) aviso = "Vence hoje.";
        else aviso = "Vencimento futuro: entra no saldo previsto e em \"A pagar\".";
    }
    avisoDataFuturaEl.textContent = aviso;
    avisoDataFuturaEl.hidden = !aviso;
}

// ---------- #20 Editar movimentação ----------

// Preenche o formulário com os dados da movimentação e troca para o modo de edição
function iniciarEdicao(id) {
    const mov = movimentacoes.find((m) => m.id === id);
    if (!mov) return;

    idEmEdicao = id;

    const radioTipo = formEl.querySelector(`input[name="tipo"][value="${mov.tipo}"]`);
    if (radioTipo) radioTipo.checked = true;
    valorEl.value = Regras.valorParaCampo(mov.valor);
    dataEl.value = mov.data;
    descricaoEl.value = mov.descricao;
    categoriaEl.value = mov.categoria;
    subcategoriaEl.value = mov.subcategoria;
    repetirEl.checked = false;
    parcelarEl.checked = false;

    // Pagamento: na edição a caixa mostra a situação atual e não muda sozinha
    pagaEl.checked = mov.tipo === TIPO.SAIDA && mov.pago === true;
    pagaTocada = true;
    textoPagaEl.textContent = "Paga";
    detalhePagaEl.textContent = pagaEl.checked && mov.dataPagamento
        ? `Paga em ${Regras.formatarData(mov.dataPagamento)}. Desmarque para voltar a ficar em aberto.`
        : "Marque quando pagar: a data do pagamento será hoje.";

    if (mov.recorrencia) {
        infoSerieEl.replaceChildren(
            criarIcone(ICONE.repetir),
            `Parcela ${mov.recorrencia.parcela} de ${mov.recorrencia.total} de uma ${mov.recorrencia.parcelada ? "compra parcelada" : "movimentação recorrente"}`
        );
    }
    infoSerieEl.hidden = !mov.recorrencia;

    tituloFormEl.textContent = "Editar movimentação";
    btnRegistrarEl.textContent = "Salvar alterações";
    btnCancelarEdicaoEl.hidden = false;
    formContainerEl.classList.add("editando");

    esconderErro();
    atualizarContador();
    fecharGerenciador();
    atualizarSeletoresCategoria();
    atualizarOpcoesRecorrencia();
    atualizarOpcaoPaga();
    destacarItemEmEdicao();

    // No celular o formulário pode estar fora da tela
    formContainerEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
    valorEl.focus({ preventScroll: true });
}

function cancelarEdicao() {
    sairModoEdicao();
}

// Volta o formulário para o modo "Nova movimentação"
function sairModoEdicao() {
    idEmEdicao = null;
    tituloFormEl.textContent = "Nova movimentação";
    btnRegistrarEl.textContent = "Registrar";
    btnCancelarEdicaoEl.hidden = true;
    infoSerieEl.hidden = true;
    formContainerEl.classList.remove("editando");
    destacarItemEmEdicao();
    limparFormulario();
}

// Marca na lista o item aberto no formulário, sem redesenhar a lista
// (redesenhar faria a animação de entrada de todos os itens rodar de novo)
function destacarItemEmEdicao() {
    listaEl.querySelectorAll(".movimentacao").forEach((li) => {
        li.classList.toggle("editando", Number(li.dataset.id) === idEmEdicao);
    });
}

// ---------- #20 Excluir movimentação ----------

async function excluirMovimentacao(id) {
    const mov = movimentacoes.find((m) => m.id === id);
    if (!mov) return;

    // Recorrente com parcelas seguintes: só esta ou esta e as próximas?
    const proximas = Regras.proximasDaSerie(movimentacoes, id);
    let escopo = "uma";
    if (proximas.length > 0) {
        escopo = await perguntarEscopoDaSerie("excluir", mov, proximas);
        if (!escopo) return;
    } else {
        const confirmou = await confirmar({
            tipo: TIPO_CONFIRMACAO.EXCLUIR,
            titulo: mov.tipo === TIPO.SAIDA ? "Excluir esta saída?" : "Excluir esta entrada?",
            texto: "Ela sai do histórico e deixa de contar no saldo e nos relatórios.",
            resumo: [
                [mov.descricao, Regras.formatarData(mov.data), valorComSinal(mov)],
                [situacaoCurta(mov), ...(rotuloDaCategoria(mov) ? [rotuloDaCategoria(mov)] : [])]
            ],
            alerta: ALERTA_EXCLUSAO,
            botao: "Excluir"
        });
        if (!confirmou) return;
    }

    const antes = fotografarDados();
    const removidas = new Set(escopo === "serie" ? [id, ...proximas.map((item) => item.id)] : [id]);
    const novaLista = escopo === "serie"
        ? Regras.excluirSerie(movimentacoes, id)
        : Regras.excluirMovimentacao(movimentacoes, id);

    if (!salvar(novaLista)) {
        mostrarErro("Não foi possível excluir. Verifique se o navegador permite armazenamento local.");
        return;
    }

    // Se a movimentação excluída estava aberta no formulário, sai da edição
    if (idEmEdicao !== null && removidas.has(idEmEdicao)) {
        sairModoEdicao();
    }
    removidas.forEach((removida) => selecionadas.delete(removida));

    atualizarTela();
    mostrarAvisoComDesfazer(removidas.size > 1 ? `${removidas.size} parcelas excluídas.` : `"${mov.descricao}" excluída.`, antes);
}

// ---------- Gerenciador de categorias ----------

// Cadastra as categorias usadas nas movimentações que ainda não estão no gerenciador
// (dados de antes do gerenciador, importação). Grava só se algo mudou.
function sincronizarCategorias() {
    const resultado = Regras.sincronizarCategorias(categorias, movimentacoes);
    if (!resultado.mudou) return;
    categorias = resultado.categorias;
    Armazenamento.salvarCategorias(categorias);
}

// Botões "Selecionar" do formulário: mostram o que está escolhido
function atualizarSeletoresCategoria() {
    const categoria = categoriaEl.value;
    const subcategoria = subcategoriaEl.value;

    textoCategoriaEl.textContent = categoria || "Selecionar";
    btnCategoriaEl.classList.toggle("vazio", !categoria);
    textoSubcategoriaEl.textContent = subcategoria || "Selecionar";
    btnSubcategoriaEl.classList.toggle("vazio", !subcategoria);

    // Sem categoria não há subcategoria
    btnSubcategoriaEl.disabled = !categoria;
    btnSubcategoriaEl.title = categoria ? "" : "Escolha a categoria primeiro";
    if (!categoria && modoGerenciador === "subcategoria") fecharGerenciador();

    if (modoGerenciador) desenharGerenciador();
}

// A categoria escolhida no formulário, no cadastro (ou undefined)
function categoriaDoFormulario() {
    return categorias.find((item) => Regras.mesmoNome(item.nome, categoriaEl.value));
}

function alternarGerenciador(modo) {
    if (modoGerenciador === modo) {
        fecharGerenciador(true);
        return;
    }
    abrirGerenciador(modo);
}

function abrirGerenciador(modo) {
    fecharMenuDados();
    modoGerenciador = modo;
    idRenomeando = null;
    novaCategoriaEl.value = "";
    mostrarErroGerenciador("");

    const subcategoria = modo === "subcategoria";
    gerenciadorEl.classList.toggle("a-direita", subcategoria);
    btnCategoriaEl.setAttribute("aria-expanded", String(!subcategoria));
    btnSubcategoriaEl.setAttribute("aria-expanded", String(subcategoria));
    gerenciadorEl.hidden = false;
    desenharGerenciador();
    novaCategoriaEl.focus();
}

// devolverFoco: volta o foco para o botão que abriu o painel (fechar pelo × ou pelo Esc)
function fecharGerenciador(devolverFoco = false) {
    if (!modoGerenciador) return;
    const botao = modoGerenciador === "subcategoria" ? btnSubcategoriaEl : btnCategoriaEl;
    modoGerenciador = null;
    idRenomeando = null;
    gerenciadorEl.hidden = true;
    btnCategoriaEl.setAttribute("aria-expanded", "false");
    btnSubcategoriaEl.setAttribute("aria-expanded", "false");
    if (devolverFoco) botao.focus();
}

function fecharGerenciadorAoClicarFora(evento) {
    if (!modoGerenciador) return;
    // Cliques no próprio painel ou nos botões que o abrem não fecham
    if (evento.target.closest("#gerenciador-categorias, #btn-categoria, #btn-subcategoria, dialog")) return;
    // Um item que acabou de ser redesenhado não está mais na página: também não fecha
    if (!evento.target.isConnected) return;
    fecharGerenciador();
}

function fecharGerenciadorComEsc(evento) {
    if (evento.key !== "Escape" || !modoGerenciador || algumDialogoAberto()) return;
    if (idRenomeando !== null) return; // o Esc do campo de renomear só cancela o renomear
    fecharGerenciador(true);
}

function mostrarErroGerenciador(mensagem) {
    gerenciadorErroEl.textContent = mensagem || "";
    gerenciadorErroEl.hidden = !mensagem;
}

// Itens do nível aberto: as categorias, ou as subcategorias da categoria escolhida
function itensDoGerenciador() {
    if (modoGerenciador === "categoria") return categorias;
    return categoriaDoFormulario()?.subcategorias || [];
}

function desenharGerenciador() {
    const subcategoria = modoGerenciador === "subcategoria";
    const categoria = categoriaDoFormulario();
    const itens = itensDoGerenciador();
    const escolhido = subcategoria ? subcategoriaEl.value : categoriaEl.value;

    gerenciadorTituloEl.textContent = subcategoria ? "Subcategorias" : "Categorias";
    gerenciadorSubtituloEl.textContent = subcategoria
        ? `de ${categoriaEl.value}`
        : "Escolha, crie, renomeie (✎) ou exclua (×)";
    novaCategoriaEl.placeholder = subcategoria ? "Nova subcategoria" : "Nova categoria";
    novaCategoriaEl.setAttribute("aria-label", subcategoria ? "Nome da nova subcategoria" : "Nome da nova categoria");

    const linhas = [criarItemNenhuma(subcategoria, !escolhido)];
    itens.forEach((item) => {
        linhas.push(item.id === idRenomeando
            ? criarItemRenomeando(item)
            : criarItemGerenciador(item, subcategoria ? categoria.nome : null, Regras.mesmoNome(item.nome, escolhido)));
    });
    gerenciadorListaEl.replaceChildren(...linhas);

    gerenciadorVazioEl.hidden = itens.length > 0;
    gerenciadorVazioEl.textContent = subcategoria
        ? "Nenhuma subcategoria nesta categoria. Crie a primeira acima."
        : "Nenhuma categoria ainda. Crie a primeira acima.";
}

// Primeira linha: "Sem categoria" / "Sem subcategoria"
function criarItemNenhuma(subcategoria, escolhido) {
    const li = document.createElement("li");
    li.classList.add("gerenciador-item", "nenhuma");
    li.classList.toggle("escolhido", escolhido);
    const botao = criarBotaoEscolher(subcategoria ? "Sem subcategoria" : "Sem categoria", "");
    botao.dataset.id = "";
    li.append(botao);
    return li;
}

function criarBotaoEscolher(nome, uso) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.classList.add("gerenciador-escolher");
    botao.dataset.acao = "escolher";
    const texto = document.createElement("span");
    texto.classList.add("gerenciador-nome");
    texto.textContent = nome;
    botao.append(criarIcone(ICONE.check), texto);
    if (uso) {
        const contagem = document.createElement("small");
        contagem.classList.add("gerenciador-uso");
        contagem.textContent = uso;
        botao.append(contagem);
    }
    return botao;
}

// Linha de uma categoria: escolher (o nome), renomear (✎) e excluir (×)
function criarItemGerenciador(item, nomeCategoria, escolhido) {
    const usos = nomeCategoria === null
        ? Regras.contarUsoCategoria(movimentacoes, item.nome)
        : Regras.contarUsoCategoria(movimentacoes, nomeCategoria, item.nome);

    const li = document.createElement("li");
    li.classList.add("gerenciador-item");
    li.classList.toggle("escolhido", escolhido);

    const escolher = criarBotaoEscolher(item.nome, usos ? textoQuantidade(usos) : "");
    escolher.dataset.id = item.id;
    escolher.setAttribute("aria-pressed", String(escolhido));
    li.append(
        escolher,
        criarBotaoAcao("renomear", "✎", `Renomear ${item.nome}`, item.id),
        criarBotaoAcao("excluir", "×", `Excluir ${item.nome}`, item.id)
    );
    li.querySelector('[data-acao="renomear"]').classList.add("btn-editar");
    return li;
}

// Linha em modo de renomear: campo com o nome, salvar (✓) e cancelar (↺)
function criarItemRenomeando(item) {
    const li = document.createElement("li");
    li.classList.add("gerenciador-item", "renomeando");

    const campo = document.createElement("input");
    campo.type = "text";
    campo.value = item.nome;
    campo.maxLength = LIMITES.CATEGORIA_MAX;
    campo.autocomplete = "off";
    campo.classList.add("gerenciador-renomear");
    campo.dataset.id = item.id;
    campo.setAttribute("aria-label", `Novo nome para ${item.nome}`);

    const salvarNome = criarBotaoAcao("salvar-nome", "✓", "Salvar o nome", item.id);
    salvarNome.classList.add("btn-salvar-nome");
    const cancelar = criarBotaoAcao("cancelar-nome", "↺", "Cancelar", item.id);
    cancelar.classList.add("btn-cancelar-nome");

    li.append(campo, salvarNome, cancelar);
    return li;
}

function tratarCliqueNoGerenciador(evento) {
    const botao = evento.target.closest("button[data-acao]");
    if (!botao) return;

    const id = botao.dataset.id === "" ? null : Number(botao.dataset.id);
    switch (botao.dataset.acao) {
    case "escolher":
        escolherCategoria(id);
        break;
    case "renomear":
        idRenomeando = id;
        mostrarErroGerenciador("");
        desenharGerenciador();
        gerenciadorListaEl.querySelector(".gerenciador-renomear")?.select();
        break;
    case "salvar-nome":
        salvarNovoNome(id);
        break;
    case "cancelar-nome":
        cancelarRenomear();
        break;
    case "excluir":
        excluirCategoria(id);
        break;
    }
}

// No campo de renomear: Enter salva o novo nome; Esc cancela
function tratarTeclaNoGerenciador(evento) {
    const campo = evento.target.closest(".gerenciador-renomear");
    if (!campo) return;
    if (evento.key === "Enter") {
        evento.preventDefault(); // não registra a movimentação
        salvarNovoNome(Number(campo.dataset.id));
    } else if (evento.key === "Escape") {
        evento.preventDefault();
        cancelarRenomear();
    }
}

function cancelarRenomear() {
    const id = idRenomeando;
    idRenomeando = null;
    mostrarErroGerenciador("");
    desenharGerenciador();
    gerenciadorListaEl.querySelector(`.gerenciador-escolher[data-id="${id}"]`)?.focus();
}

// Escolhe a categoria (ou "Sem categoria", id null) e fecha o painel
function escolherCategoria(id) {
    const item = id === null ? null : itensDoGerenciador().find((atual) => atual.id === id);
    if (modoGerenciador === "categoria") {
        const anterior = categoriaEl.value;
        categoriaEl.value = item ? item.nome : "";
        // Trocou a categoria: a subcategoria escolhida era da outra
        if (!Regras.mesmoNome(categoriaEl.value, anterior)) subcategoriaEl.value = "";
    } else {
        subcategoriaEl.value = item ? item.nome : "";
    }
    fecharGerenciador(true);
    atualizarSeletoresCategoria();
}

// Grava o resultado de criar, renomear ou excluir (categorias e, se mudaram, as movimentações)
function salvarGerenciador(novasCategorias, novaLista = null) {
    if (novaLista && novaLista !== movimentacoes && !salvar(novaLista)) return false;
    if (!Armazenamento.salvarCategorias(novasCategorias)) return false;
    categorias = novasCategorias;
    return true;
}

function criarCategoria() {
    const subcategoria = modoGerenciador === "subcategoria";
    const categoria = categoriaDoFormulario();
    if (subcategoria && !categoria) return;

    const resultado = Regras.criarCategoria(categorias, novaCategoriaEl.value, subcategoria ? categoria.id : null);
    if (resultado.erro) {
        mostrarErroGerenciador(resultado.erro);
        novaCategoriaEl.focus();
        return;
    }
    if (!salvarGerenciador(resultado.categorias)) {
        mostrarErroGerenciador("Não foi possível salvar. Verifique se o navegador permite armazenamento local.");
        return;
    }

    // A categoria criada já fica escolhida no formulário
    if (subcategoria) {
        subcategoriaEl.value = resultado.criada.nome;
    } else {
        categoriaEl.value = resultado.criada.nome;
        subcategoriaEl.value = "";
    }
    fecharGerenciador(true);
    atualizarTela();
    mostrarAviso(`${subcategoria ? "Subcategoria" : "Categoria"} "${resultado.criada.nome}" criada.`);
}

function salvarNovoNome(id) {
    const subcategoria = modoGerenciador === "subcategoria";
    const item = itensDoGerenciador().find((atual) => atual.id === id);
    const campo = gerenciadorListaEl.querySelector(".gerenciador-renomear");
    if (!item || !campo) return;

    if (campo.value.trim() === item.nome) {
        cancelarRenomear();
        return;
    }
    const antes = fotografarDados();
    const resultado = Regras.renomearCategoria(categorias, movimentacoes, id, campo.value);
    if (resultado.erro) {
        mostrarErroGerenciador(resultado.erro);
        campo.focus();
        return;
    }
    if (!salvarGerenciador(resultado.categorias, resultado.lista)) {
        mostrarErroGerenciador("Não foi possível salvar. Verifique se o navegador permite armazenamento local.");
        return;
    }

    // Se estava escolhida no formulário, o formulário acompanha o nome novo
    const campoDoFormulario = subcategoria ? subcategoriaEl : categoriaEl;
    if (Regras.mesmoNome(campoDoFormulario.value, item.nome)) campoDoFormulario.value = resultado.nome;

    idRenomeando = null;
    mostrarErroGerenciador("");
    atualizarTela();
    gerenciadorListaEl.querySelector(`.gerenciador-escolher[data-id="${id}"]`)?.focus();
    mostrarAvisoComDesfazer(resultado.alteradas
        ? `"${item.nome}" agora é "${resultado.nome}" (${textoQuantidade(resultado.alteradas)} ${resultado.alteradas === 1 ? "atualizada" : "atualizadas"}).`
        : `"${item.nome}" agora é "${resultado.nome}".`, antes);
}

async function excluirCategoria(id) {
    const subcategoria = modoGerenciador === "subcategoria";
    const categoria = categoriaDoFormulario();
    const item = itensDoGerenciador().find((atual) => atual.id === id);
    if (!item) return;

    const usos = subcategoria
        ? Regras.contarUsoCategoria(movimentacoes, categoria.nome, item.nome)
        : Regras.contarUsoCategoria(movimentacoes, item.nome);
    const nivel = subcategoria ? "subcategoria" : "categoria";
    const nome = subcategoria ? `${categoria.nome} › ${item.nome}` : item.nome;
    const subcategoriasJunto = !subcategoria ? item.subcategorias.map((sub) => sub.nome) : [];
    const confirmou = await confirmar({
        tipo: TIPO_CONFIRMACAO.EXCLUIR,
        titulo: `Excluir a ${nivel} "${item.nome}"?`,
        texto: usos
            ? `${usos === 1 ? "A movimentação que usa" : `As ${usos} movimentações que usam`} essa ${nivel} `
                + `${usos === 1 ? "não é apagada: fica" : "não são apagadas: ficam"} sem ${nivel}.`
            : `Nenhuma movimentação usa essa ${nivel}.`,
        resumo: [[nome, usos ? textoQuantidade(usos) : "sem uso"]],
        lista: subcategoriasJunto,
        dica: subcategoriasJunto.length
            ? `${subcategoriasJunto.length === 1 ? "A subcategoria acima também é excluída" : "As subcategorias acima também são excluídas"}.`
            : "",
        botao: `Excluir ${nivel}`
    });
    if (!confirmou) return;

    const antes = fotografarDados();
    const resultado = Regras.excluirCategoria(categorias, movimentacoes, id);
    if (resultado.erro || !salvarGerenciador(resultado.categorias, resultado.lista)) {
        mostrarErroGerenciador(resultado.erro || "Não foi possível salvar. Verifique se o navegador permite armazenamento local.");
        return;
    }

    // Se estava escolhida no formulário, sai do formulário também
    if (subcategoria) {
        if (Regras.mesmoNome(subcategoriaEl.value, item.nome)) subcategoriaEl.value = "";
    } else if (Regras.mesmoNome(categoriaEl.value, item.nome)) {
        categoriaEl.value = "";
        subcategoriaEl.value = "";
    }

    idRenomeando = null;
    atualizarTela();
    novaCategoriaEl.focus();
    mostrarAvisoComDesfazer(`${subcategoria ? "Subcategoria" : "Categoria"} "${item.nome}" excluída.`, antes);
}

// ---------- Limpar tudo ----------

async function limparTudo() {
    const quantidade = movimentacoes.length;
    if (quantidade === 0 && categorias.length === 0) return;

    const { entradas, saidas } = Regras.calcularResumo(movimentacoes);
    const textoCategorias = textoQuantidade(categorias.length, "categoria", "categorias");
    const comLimites = Regras.listarLimites(categorias).length > 0;
    const resposta = await confirmar({
        tipo: TIPO_CONFIRMACAO.PERIGO,
        titulo: quantidade > 0 ? "Apagar todas as movimentações e categorias?" : "Apagar todas as categorias?",
        texto: `${quantidade > 0 ? "O histórico fica vazio e o saldo volta a zero. " : ""}`
            + `${comLimites ? "Os limites de gastos também saem. " : ""}A agenda, as notas e as preferências continuam.`,
        resumo: [
            [...(quantidade > 0 ? [textoQuantidade(quantidade)] : []), ...(categorias.length > 0 ? [textoCategorias] : [])],
            ...(quantidade > 0 ? [[`Entradas: ${exibirValor(entradas)}`, `Saídas: ${exibirValor(saidas)}`]] : [])
        ],
        alerta: ALERTA_EXCLUSAO,
        // Sem movimentações não há o que exportar
        dica: quantidade > 0 ? "Quer guardar uma cópia antes? Use \"Exportar antes\" para baixar um arquivo .json com tudo." : "",
        botao: "Apagar tudo",
        alternativa: quantidade > 0 ? "Exportar antes" : ""
    });
    if (resposta === "alternativa") {
        abrirExportar();
        return;
    }
    if (!resposta) return;

    const antes = fotografarDados();
    if (!Armazenamento.salvarCategorias([]) || !Armazenamento.removerTodasMovimentacoes()) {
        Armazenamento.salvarCategorias(categorias);
        mostrarErro("Não foi possível apagar. Verifique se o navegador permite armazenamento local.");
        return;
    }

    movimentacoes = [];
    categorias = [];
    if (idEmEdicao !== null) {
        sairModoEdicao();
    }
    // A categoria escolhida no formulário não existe mais
    categoriaEl.value = "";
    subcategoriaEl.value = "";
    selecionadas.clear();
    resetarFiltros();
    atualizarTela();
    mostrarAvisoComDesfazer(quantidade > 0 ? "Movimentações e categorias apagadas." : "Categorias apagadas.", antes);
}

// ---------- #18 Consultar saldo ----------

function atualizarResumo() {
    if (visao === VISAO.MENSAL) {
        atualizarResumoMensal();
    } else {
        atualizarResumoGeral();
    }
}

// Geral: saldo atual (entradas que já chegaram e saídas pagas), o saldo previsto (com as
// entradas futuras e as contas em aberto), o total a pagar e o próximo vencimento
function atualizarResumoGeral() {
    const resumo = Regras.calcularResumoGeral(movimentacoes, hoje());

    tituloSaldoEl.textContent = "Seu saldo";
    tituloEntradasEl.textContent = "Entradas";
    tituloSaidasEl.textContent = "Saídas pagas";
    tituloAPagarEl.textContent = "A pagar";
    mostrarSaldo(resumo.saldo, resumo.entradas, resumo.saidas);
    mostrarContas(resumo.contas);

    const partes = [];
    if (resumo.quantidadeFuturas > 0 || resumo.contas.quantidadeAPagar > 0) {
        partes.push(`Previsto: ${exibirValor(resumo.saldoPrevisto)}`);
    }
    if (resumo.proximo) {
        partes.push(`Próximo vencimento: ${resumo.proximo.descricao}, ${textoQuandoVence(resumo.proximo.data)}`);
    }
    mostrarDetalheSaldo(partes);
}

// "vence hoje", "vence amanhã", "vence em 3 dias", "vence em 20/12/2026"
function textoQuandoVence(data) {
    const dias = Regras.diasEntre(hoje(), data);
    if (dias === 0) return "vence hoje";
    if (dias === 1) return "vence amanhã";
    if (dias > 1 && dias <= DIAS_AVISO_VENCIMENTO) return `vence em ${dias} dias`;
    return `vence em ${Regras.formatarData(data)}`;
}

// Cartão "A pagar": total em aberto e, embaixo, o que está atrasado
function mostrarContas(contas) {
    totalAPagarEl.textContent = exibirValor(contas.aPagar);
    detalheSaidasEl.textContent = contas.quantidadePagas
        ? textoQuantidade(contas.quantidadePagas, "saída paga", "saídas pagas")
        : "Nenhuma paga";

    const atrasadas = contas.quantidadeAtrasadas > 0;
    detalheAPagarEl.classList.toggle("alerta", atrasadas);
    if (atrasadas) {
        detalheAPagarEl.textContent = `${exibirValor(contas.atrasadas)} em atraso `
            + `(${textoQuantidade(contas.quantidadeAtrasadas, "conta", "contas")})`;
    } else {
        detalheAPagarEl.textContent = contas.quantidadeAPagar
            ? `${textoQuantidade(contas.quantidadeAPagar, "conta", "contas")} em aberto, nada atrasado`
            : "Nada em aberto";
    }
}

// Mensal: entradas e saídas do mês, saldo no fim do mês (previsto se o mês não acabou)
function atualizarResumoMensal() {
    const resumo = Regras.calcularResumoMensal(movimentacoes, mesVisao, hoje());
    const nomeMes = Regras.formatarMes(mesVisao).split(" ")[0].toLowerCase();

    tituloSaldoEl.textContent = resumo.situacao === SITUACAO_MES.PASSADO
        ? `Saldo no fim de ${nomeMes}`
        : `Previsto para o fim de ${nomeMes}`;
    tituloEntradasEl.textContent = "Entradas do mês";
    tituloSaidasEl.textContent = "Pagas no mês";
    tituloAPagarEl.textContent = "A pagar no mês";
    mostrarSaldo(resumo.saldoFinal, resumo.entradas, resumo.contas.pagas);
    mostrarContas(resumo.contas);

    const sinal = resumo.resultado > 0 ? "+" : "";
    mostrarDetalheSaldo([
        `Início do mês: ${exibirValor(resumo.saldoInicial)}`,
        `Resultado do mês: ${valoresVisiveis ? sinal : ""}${exibirValor(resumo.resultado)}`
    ]);
}

function mostrarSaldo(saldo, entradas, saidas) {
    saldoEl.textContent = exibirValor(saldo);
    saldoEl.classList.toggle("negativo", saldo < 0 && valoresVisiveis);
    totalEntradasEl.textContent = exibirValor(entradas);
    totalSaidasEl.textContent = exibirValor(saidas);
}

function mostrarDetalheSaldo(partes) {
    saldoDetalheEl.replaceChildren(...(partes.length ? [criarLinhaDeTexto(partes)] : []));
    saldoDetalheEl.hidden = partes.length === 0;
}

// Uma linha de texto: cada parte é um <span> que não quebra no meio, separadas por " · "
function criarLinhaDeTexto(partes) {
    const linha = document.createElement("span");
    linha.classList.add("linha-texto");
    partes.forEach((texto, indice) => {
        if (indice > 0) linha.append(" · ");
        const parte = document.createElement("span");
        parte.classList.add("texto-parte");
        parte.textContent = texto;
        linha.append(parte);
    });
    return linha;
}

// ---------- Visão Geral / Mensal ----------

// ---------- Limites de gastos por categoria ----------

// Categorias que podem ter limite (a do ajuste de saldo não é um gasto)
function categoriasDeGasto() {
    return categorias.filter((item) => !Regras.mesmoNome(item.nome, Regras.CATEGORIA_AJUSTE));
}

function desenharLimites() {
    limitesEl.hidden = visao !== VISAO.MENSAL || categoriasDeGasto().length === 0;
    if (limitesEl.hidden) return;

    const usos = Regras.usoDosLimites(categorias, movimentacoes, mesVisao);
    limitesVazioEl.hidden = usos.length > 0;
    limitesListaEl.hidden = usos.length === 0;
    btnDefinirLimitesEl.textContent = usos.length ? "Editar limites" : "Definir limites";
    limitesListaEl.replaceChildren(...usos.map(criarLinhaDoLimite));
}

function criarLinhaDoLimite(uso) {
    const li = document.createElement("li");
    li.className = `limite ${uso.situacao}`;

    const topo = document.createElement("div");
    topo.className = "limite-topo";
    const nome = document.createElement("strong");
    nome.textContent = uso.nome;
    const valores = document.createElement("span");
    valores.textContent = `${exibirValor(uso.gasto)} de ${exibirValor(uso.limite)}`;
    topo.append(nome, valores);

    // Barra: o que já foi pago e, mais claro, o que ainda está em aberto
    const barra = document.createElement("div");
    barra.className = "limite-barra";
    barra.setAttribute("aria-hidden", "true");
    const total = Math.max(uso.gasto, uso.limite);
    [["pago", uso.gasto - uso.aberto], ["aberto", uso.aberto]].forEach(([classe, valor]) => {
        const parte = document.createElement("span");
        parte.className = classe;
        parte.style.width = `${(valor / total) * 100}%`;
        barra.append(parte);
    });

    const detalhe = criarLinhaDeTexto([
        `${uso.percentual}%`,
        textoDoLimite(uso),
        ...(uso.aberto ? [`${exibirValor(uso.aberto)} ainda a pagar`] : [])
    ]);
    detalhe.classList.add("limite-detalhe");
    li.append(topo, barra, detalhe);
    return li;
}

function textoDoLimite({ situacao, diferenca }) {
    if (situacao === Regras.SITUACAO_LIMITE.PASSOU) return `passou ${exibirValor(diferenca)}`;
    if (diferenca === 0) return "chegou ao limite";
    return `${mesVisao < mesDeHoje() ? "sobraram" : "restam"} ${exibirValor(diferenca)}`;
}

// Para o fim do aviso de registro: " Alimentação passou R$ 50,00 do limite de dezembro." ou ""
function avisoDoLimite(mov) {
    if (!ligado("limites") || mov.tipo !== TIPO.SAIDA || !mov.categoria) return "";
    const anoMes = mov.data.slice(0, 7);
    const uso = Regras.usoDosLimites(categorias, movimentacoes, anoMes).find((item) => Regras.mesmoNome(item.nome, mov.categoria));
    if (!uso || uso.situacao === Regras.SITUACAO_LIMITE.DENTRO) return "";
    const mes = Regras.formatarMes(anoMes).split(" ")[0].toLowerCase();
    return uso.situacao === Regras.SITUACAO_LIMITE.PASSOU
        ? ` ${uso.nome} passou ${exibirValor(uso.diferenca)} do limite de ${mes}.`
        : ` ${uso.nome} já usou ${uso.percentual}% do limite de ${mes}.`;
}

function abrirLimites() {
    limitesErroEl.hidden = true;
    limitesCamposEl.replaceChildren(...categoriasDeGasto().filter((item) => item.limite).map(criarCampoDoLimite));
    mostrarOpcoesDeLimite(false);
    atualizarCamposDoLimite();
    dialogoLimitesEl.showModal();
}

// Categorias que ainda não estão na lista de limites do diálogo
function categoriasSemLimite() {
    return categoriasDeGasto().filter((item) => !limitesCamposEl.querySelector(`input[data-id="${item.id}"]`));
}

function gastoNoMesDaVisao(categoria) {
    return `${exibirValor(Regras.gastosDaCategoria(movimentacoes, categoria.nome, mesVisao).gasto)} em `
        + Regras.formatarMes(mesVisao).split(" ")[0].toLowerCase();
}

function atualizarCamposDoLimite() {
    limitesCamposVazioEl.hidden = limitesCamposEl.children.length > 0;
    limitesCamposEl.hidden = !limitesCamposVazioEl.hidden;
    btnAdicionarLimiteEl.disabled = categoriasSemLimite().length === 0;
    btnAdicionarLimiteEl.title = btnAdicionarLimiteEl.disabled ? "Todas as categorias já têm limite" : "";
}

function mostrarOpcoesDeLimite(mostrar) {
    limitesOpcoesEl.hidden = !mostrar;
    btnAdicionarLimiteEl.setAttribute("aria-expanded", String(mostrar));
    if (!mostrar) return;
    limitesOpcoesEl.replaceChildren(...categoriasSemLimite().map((categoria) => {
        const li = document.createElement("li");
        li.className = "gerenciador-item";
        const escolher = criarBotaoEscolher(categoria.nome, gastoNoMesDaVisao(categoria));
        escolher.dataset.id = categoria.id;
        li.append(escolher);
        return li;
    }));
    limitesOpcoesEl.scrollTop = 0;
}

// A categoria escolhida entra no topo da lista, pronta para digitar o valor
function adicionarLimite(evento) {
    const id = Number(evento.target.closest("[data-id]")?.dataset.id);
    const categoria = categoriasSemLimite().find((item) => item.id === id);
    if (!categoria) return;
    const li = criarCampoDoLimite(categoria);
    limitesCamposEl.prepend(li);
    mostrarOpcoesDeLimite(false);
    atualizarCamposDoLimite();
    limitesCamposEl.scrollTop = 0;
    li.querySelector("input").focus();
}

// Tira da lista; só vale de verdade ao salvar
function tirarLimite(evento) {
    const botao = evento.target.closest('[data-acao="excluir"]');
    if (!botao) return;
    botao.closest("li").remove();
    limitesErroEl.hidden = true;
    mostrarOpcoesDeLimite(false);
    atualizarCamposDoLimite();
    btnAdicionarLimiteEl.focus();
}

function criarCampoDoLimite(categoria) {
    const li = document.createElement("li");
    const rotulo = document.createElement("label");
    rotulo.htmlFor = `limite-${categoria.id}`;
    rotulo.textContent = categoria.nome;
    const gasto = document.createElement("small");
    gasto.textContent = gastoNoMesDaVisao(categoria);
    rotulo.append(gasto);

    const campo = document.createElement("input");
    campo.type = "text";
    campo.id = rotulo.htmlFor;
    campo.dataset.id = categoria.id;
    campo.inputMode = "numeric";
    campo.autocomplete = "off";
    campo.placeholder = "0,00";
    campo.value = categoria.limite ? Regras.valorParaCampo(categoria.limite) : "";
    campo.addEventListener("input", formatarCampoValor);
    campo.addEventListener("paste", colarValor);
    li.append(rotulo, campo, criarBotaoAcao("excluir", "×", `Excluir o limite de ${categoria.nome}`, categoria.id));
    return li;
}

function mostrarErroDosLimites(mensagem, campo = null) {
    limitesErroEl.textContent = mensagem;
    limitesErroEl.hidden = false;
    campo?.focus();
}

function salvarLimites(evento) {
    evento.preventDefault();
    // Quem não está na lista fica sem limite
    const valores = new Map(categoriasDeGasto().map((item) => [item.id, 0]));
    for (const campo of limitesCamposEl.querySelectorAll("input")) {
        const valor = Regras.lerValorDigitado(campo.value);
        const nome = categorias.find((item) => item.id === Number(campo.dataset.id)).nome;
        if (valor === 0) {
            mostrarErroDosLimites(`Digite o limite de "${nome}" ou exclua no ×.`, campo);
            return;
        }
        if (valor > LIMITES.VALOR_MAX) {
            mostrarErroDosLimites(`O limite máximo é ${Regras.formatarMoeda(LIMITES.VALOR_MAX)}.`, campo);
            return;
        }
        valores.set(Number(campo.dataset.id), valor);
    }

    const novas = Regras.definirLimites(categorias, valores);
    if (JSON.stringify(Regras.listarLimites(novas)) === JSON.stringify(Regras.listarLimites(categorias))) {
        dialogoLimitesEl.close();
        return;
    }
    const antes = fotografarDados();
    if (!Armazenamento.salvarCategorias(novas)) {
        mostrarErroDosLimites("Não foi possível salvar. Verifique se o navegador permite armazenamento local.");
        return;
    }
    categorias = novas;
    dialogoLimitesEl.close();
    atualizarTela();
    mostrarAvisoComDesfazer("Limites salvos.", antes);
}

function trocarVisao(evento) {
    const aba = evento.target.closest("[data-visao]");
    if (!aba) return;

    // Sair da aba Notas (ou clicar nela de novo) grava e fecha a nota aberta. Se não der para
    // gravar, ela continua aberta e aparece ao voltar para a aba.
    if (visao === VISAO.NOTAS) fecharNota();
    if (aba.dataset.visao === visao) return;

    visao = aba.dataset.visao;
    if (visao === VISAO.MENSAL) {
        mesVisao = mesDeHoje(); // ao entrar na visão mensal, começa no mês de hoje
        limparPeriodo();
    }
    eventosSelecionados = null;
    if (visao === VISAO.AGENDA) dataAgenda = hoje(); // a agenda também abre em hoje
    Graficos.esconderDica();
    reiniciarPaginacao();
    atualizarTela();
}

// ---------- Filtro De/Até do histórico (visão mensal) ----------

// Só o histórico muda: o card de saldo e o mês lá de cima continuam iguais
function aplicarPeriodo() {
    const inicio = periodoInicioEl.value;
    const fim = periodoFimEl.value;

    // Os dois campos vazios: o histórico volta a mostrar o mês
    if (!inicio && !fim) {
        limparPeriodo();
        atualizarHistoricoDoInicio();
        return;
    }

    const erro = Regras.validarPeriodo(inicio, fim);
    periodoErroEl.textContent = erro || "";
    periodoErroEl.hidden = !erro;
    if (erro) return; // mantém a lista como estava até o período ficar válido

    periodo = { inicio, fim };
    atualizarHistoricoDoInicio();
}

function limparPeriodo() {
    periodo = null;
    periodoInicioEl.value = "";
    periodoFimEl.value = "";
    periodoErroEl.hidden = true;
}

// "05/11/2026 a 10/12/2026", ou só "05/11/2026" se for um dia
function textoPeriodo({ inicio, fim }) {
    const de = Regras.formatarData(inicio);
    return inicio === fim ? de : `${de} a ${Regras.formatarData(fim)}`;
}

function irParaMes(anoMes) {
    mesVisao = anoMes;
    reiniciarPaginacao();
    atualizarTela();
}

// Abas, navegador de meses e filtro de mês de acordo com a visão escolhida
function atualizarVisao() {
    const mensal = visao === VISAO.MENSAL;
    const relatorios = visao === VISAO.RELATORIOS;
    const agenda = visao === VISAO.AGENDA;
    const naAbaNotas = visao === VISAO.NOTAS;
    const telaInteira = relatorios || agenda || naAbaNotas;

    abasVisaoEl.querySelectorAll("[data-visao]").forEach((aba) => {
        aba.setAttribute("aria-pressed", String(aba.dataset.visao === visao));
    });
    navegadorMesEl.hidden = !mensal;

    // Relatórios, Agenda e Notas ocupam o lugar do saldo, do histórico e do formulário
    relatorioEl.hidden = !relatorios;
    agendaEl.hidden = !agenda;
    notasEl.hidden = !naAbaNotas;
    painelSaldoEl.hidden = telaInteira;
    painelPrincipalEl.hidden = telaInteira;
    mesVisaoEl.textContent = Regras.formatarMes(mesVisao);
    btnMesAtualEl.hidden = mesVisao === mesDeHoje();

    // O filtro De/Até do histórico só existe na visão mensal
    filtroInicioGrupoEl.hidden = !mensal;
    filtroFimGrupoEl.hidden = !mensal;
    if (!mensal) periodoErroEl.hidden = true;

    // Na visão mensal, o mês já é o do navegador: o filtro de mês do histórico some.
    // O filtro "Quando" (só futuras) é da visão geral.
    filtroMesGrupoEl.hidden = mensal;
    filtroQuandoGrupoEl.hidden = mensal;
}

// Contas em aberto e atrasadas aparecem do vencimento mais antigo para o mais novo
function listaEmOrdemDeVencimento(filtros) {
    return filtros.quando === QUANDO.FUTURAS
        || filtros.situacao === FILTRO_SITUACAO.EM_ABERTO
        || filtros.situacao === FILTRO_SITUACAO.ATRASADAS;
}

// ---------- #19 Ver histórico (com filtros) ----------

function atualizarHistorico() {
    listaEl.replaceChildren(); // limpa a lista

    const temMovimentacoes = movimentacoes.length > 0;
    filtrosEl.hidden = !temMovimentacoes;
    buscaGrupoEl.hidden = !temMovimentacoes;
    btnLimparBuscaEl.hidden = !buscaEl.value;
    btnLimparTudoEl.hidden = !temMovimentacoes && (categorias.length === 0 || !ligado("categorias"));

    const filtros = lerFiltros();
    // Só as futuras ou só as contas em aberto: a mais próxima (ou mais atrasada) primeiro.
    // Nos outros casos, a mais recente primeiro.
    const visiveis = Regras.ordenarHistorico(
        Regras.filtrarMovimentacoes(movimentacoes, filtros, hoje()),
        listaEmOrdemDeVencimento(filtros)
    );
    movimentacoesFiltradas = visiveis;

    // Só as primeiras "limiteLista" aparecem; o resto vem com "Carregar mais"
    const exibidas = visiveis.slice(0, limiteLista);

    // Só pode continuar selecionado o que está aparecendo na lista
    // (assim nunca se exclui algo escondido por um filtro ou que ainda não foi carregado)
    idsVisiveis = exibidas.map((mov) => mov.id);
    const aparecendo = new Set(idsVisiveis);
    [...selecionadas].forEach((id) => {
        if (!aparecendo.has(id)) selecionadas.delete(id);
    });

    exibidas.forEach((mov) => listaEl.appendChild(criarItemHistorico(mov)));
    mostrarBotaoCarregarMais();
    atualizarBarraSelecao();

    historicoVazioEl.hidden = visiveis.length > 0;
    historicoVazioEl.textContent = mensagemHistoricoVazio(temMovimentacoes, filtros);

    atualizarTotalFiltrado(filtros, visiveis);
    atualizarAcoesFiltro();
}

// Filtro, visão ou mês mudou: a lista volta para as primeiras 30, rolada até o topo
function atualizarHistoricoDoInicio() {
    reiniciarPaginacao();
    atualizarHistorico();
}

function reiniciarPaginacao() {
    limiteLista = TAMANHO_PAGINA;
    listaEl.scrollTop = 0;
}

// Último item da lista: "Carregar mais 30" e "Mostrando 30 de 85"
function mostrarBotaoCarregarMais() {
    listaEl.querySelector(".carregar-mais")?.remove();
    const restantes = movimentacoesFiltradas.length - idsVisiveis.length;
    if (restantes <= 0) return;

    const li = document.createElement("li");
    li.classList.add("carregar-mais");
    const botao = document.createElement("button");
    botao.type = "button";
    botao.classList.add("btn-carregar-mais");
    botao.dataset.acao = "carregar-mais";
    botao.append(criarIcone(ICONE.seta), `Carregar mais ${Math.min(TAMANHO_PAGINA, restantes)}`);
    const contagem = document.createElement("small");
    contagem.textContent = `Mostrando ${idsVisiveis.length} de ${movimentacoesFiltradas.length}`;
    li.append(botao, contagem);
    listaEl.append(li);
}

// Acrescenta as próximas no fim da lista, sem redesenhar as que já estão lá
// (redesenhar repetiria a animação de entrada e mexeria na rolagem)
function carregarMais() {
    const inicio = idsVisiveis.length;
    limiteLista = inicio + TAMANHO_PAGINA;
    const novas = movimentacoesFiltradas.slice(inicio, limiteLista);
    listaEl.querySelector(".carregar-mais")?.remove();
    novas.forEach((mov) => listaEl.append(criarItemHistorico(mov)));
    idsVisiveis = [...idsVisiveis, ...novas.map((mov) => mov.id)];
    mostrarBotaoCarregarMais();
    atualizarBarraSelecao();

    // Para quem usa o teclado: o foco vai para a primeira movimentação nova
    listaEl.querySelector(`.movimentacao[data-id="${novas[0]?.id}"] .btn-editar`)?.focus({ preventScroll: true });
}

// ---------- Exportar / imprimir o filtro (visão mensal) ----------

// Os botões aparecem na visão mensal quando há movimentações na lista (todas as do filtro,
// inclusive as que ainda não foram carregadas pelo "Carregar mais")
function atualizarAcoesFiltro() {
    const mostrar = visao === VISAO.MENSAL && movimentacoesFiltradas.length > 0;
    acoesFiltroEl.hidden = !mostrar;
    if (!mostrar) return;
    acoesFiltroTextoEl.textContent = `Exportar ou imprimir ${movimentacoesFiltradas.length === 1
        ? "a movimentação da lista"
        : `as ${movimentacoesFiltradas.length} movimentações da lista`}`;
}

// O que está filtrado, em partes: ["Novembro de 2026", "Situação: Atrasadas", "Categoria: Casa › Luz"]
function descreverFiltroAtual() {
    const partes = [periodo ? textoPeriodo(periodo) : Regras.formatarMes(mesVisao)];
    if (buscaEl.value.trim()) partes.push(`Busca: "${buscaEl.value.trim()}"`);
    if (filtroTipoEl.value !== FILTRO_TODOS.TIPO) partes.push(`Tipo: ${filtroTipoEl.selectedOptions[0].textContent}`);
    if (filtroSituacaoEl.value !== FILTRO_TODOS.SITUACAO) {
        partes.push(`Situação: ${filtroSituacaoEl.selectedOptions[0].textContent}`);
    }
    if (filtroCategoriaEl.value !== FILTRO_TODOS.CATEGORIA) {
        let categoria = filtroCategoriaEl.selectedOptions[0].textContent;
        if (!filtroSubcategoriaEl.disabled && filtroSubcategoriaEl.value !== FILTRO_TODOS.SUBCATEGORIA) {
            categoria += ` › ${filtroSubcategoriaEl.selectedOptions[0].textContent}`;
        }
        partes.push(`Categoria: ${categoria}`);
    }
    return partes;
}

// Nome do arquivo: "cashflow-2026-11.csv", "cashflow-2026-11-01_a_2026-11-15-filtrada.csv"
function nomeArquivoFiltro() {
    let base = periodo ? (periodo.inicio === periodo.fim ? periodo.inicio : `${periodo.inicio}_a_${periodo.fim}`) : mesVisao;
    if (Regras.filtroAtivo(filtrosSemPeriodo(lerFiltros()))) base += "-filtrada";
    return `cashflow-${base}.csv`;
}

// Planilha com todas as movimentações do filtro, em ordem de data, e os totais no fim
function exportarFiltroCSV() {
    if (movimentacoesFiltradas.length === 0) return;
    const lista = Regras.ordenarPorData(movimentacoesFiltradas);
    baixarArquivo(`\uFEFF${Relatorios.montarCSVMovimentacoes(lista, hoje())}`, nomeArquivoFiltro(), "text/csv;charset=utf-8");
    mostrarAviso(`Planilha baixada com ${textoQuantidade(lista.length)}.`);
}

// Monta a folha de impressão (título, filtro, totais e a tabela) e abre a janela de
// impressão; para PDF, escolha "Salvar como PDF" como impressora
function imprimirFiltro() {
    if (movimentacoesFiltradas.length === 0) return;
    montarImpressaoHistorico(Regras.ordenarPorData(movimentacoesFiltradas));
    document.body.classList.add("imprimindo-historico");
    window.print();
}

function montarImpressaoHistorico(lista) {
    const resumo = Regras.calcularResumo(lista);
    const contas = Regras.calcularContas(lista, hoje());

    const cabecalho = document.createElement("header");
    cabecalho.className = "impressao-cabecalho";
    const titulo = document.createElement("h2");
    titulo.textContent = "CashFlow · Movimentações";
    const filtro = document.createElement("p");
    filtro.textContent = descreverFiltroAtual().join(" · ");
    const gerado = document.createElement("p");
    gerado.textContent = `${textoQuantidade(lista.length)} · gerado em ${Regras.formatarData(hoje())}`;
    cabecalho.append(titulo, filtro, gerado);

    const caixas = document.createElement("div");
    caixas.className = "impressao-totais";
    [
        ["entrada", "Entradas", resumo.entradas],
        ["paga", "Saídas pagas", contas.pagas],
        ["aberta", "A pagar", contas.aPagar],
        ["atrasada", "Em atraso", contas.atrasadas]
    ].forEach(([classe, rotulo, valor]) => {
        const caixa = document.createElement("div");
        caixa.className = classe;
        const nome = document.createElement("span");
        nome.textContent = rotulo;
        const numero = document.createElement("strong");
        numero.textContent = exibirValor(valor);
        caixa.append(nome, numero);
        caixas.append(caixa);
    });

    const tabela = document.createElement("table");
    tabela.className = "relatorio-tabela tabela-impressao";
    const cabecalhoTabela = document.createElement("thead");
    const linhaTitulos = document.createElement("tr");
    ["Data / vencimento", "Descrição", "Categoria", "Situação", "Valor"].forEach((texto, indice) => {
        const th = document.createElement("th");
        th.scope = "col";
        th.textContent = texto;
        if (indice === 2) th.dataset.recurso = "categorias";
        if (indice === 4) th.className = "coluna-valor";
        linhaTitulos.append(th);
    });
    cabecalhoTabela.append(linhaTitulos);

    const corpo = document.createElement("tbody");
    lista.forEach((mov) => {
        const status = Regras.statusSaida(mov, hoje());
        const tr = document.createElement("tr");
        tr.className = status || "entrada";

        const descricao = celula(mov.descricao);
        const parcela = Regras.rotuloParcela(mov);
        if (parcela) {
            const detalhe = document.createElement("small");
            detalhe.textContent = ` (parcela ${parcela})`;
            descricao.append(detalhe);
        }
        let situacao = Regras.ehFutura(mov, hoje()) ? "Entrada futura" : "Entrada";
        if (status === STATUS.PAGA && mov.dataPagamento) situacao = `Paga em ${Regras.formatarData(mov.dataPagamento)}`;
        else if (status) situacao = Regras.nomeStatus(status);

        const celulaDaCategoria = celula(rotuloDaCategoria(mov) || "—");
        celulaDaCategoria.dataset.recurso = "categorias";
        tr.append(
            celula(Regras.formatarData(mov.data)),
            descricao,
            celulaDaCategoria,
            celula(situacao),
            celula(`${mov.tipo === TIPO.ENTRADA ? "+" : "-"} ${exibirValor(mov.valor)}`, "coluna-valor")
        );
        corpo.append(tr);
    });

    const rodape = document.createElement("tfoot");
    const linhaTotal = document.createElement("tr");
    const rotuloTotal = celula("Resultado (entradas - saídas)");
    rotuloTotal.colSpan = ligado("categorias") ? 4 : 3;
    linhaTotal.append(rotuloTotal, celula(exibirValor(resumo.saldo), "coluna-valor"));
    rodape.append(linhaTotal);

    tabela.append(cabecalhoTabela, corpo, rodape);
    impressaoHistoricoEl.replaceChildren(cabecalho, caixas, tabela);
}

function mensagemHistoricoVazio(temMovimentacoes, filtros) {
    if (!temMovimentacoes) return "Nenhuma movimentação registrada ainda.";
    if (visao === VISAO.MENSAL && !Regras.filtroAtivo(filtrosSemPeriodo(filtros))) {
        if (periodo) {
            return periodo.inicio === periodo.fim
                ? `Nenhuma movimentação em ${textoPeriodo(periodo)}.`
                : `Nenhuma movimentação de ${textoPeriodo(periodo)}.`;
        }
        return `Nenhuma movimentação em ${Regras.formatarMes(mesVisao)}.`;
    }
    if (filtros.quando === QUANDO.FUTURAS && !Regras.filtroAtivo({ ...filtros, quando: FILTRO_TODOS.QUANDO })) {
        return "Nenhuma movimentação futura.";
    }
    const soSituacao = !Regras.filtroAtivo({ ...filtrosSemPeriodo(filtros), situacao: FILTRO_TODOS.SITUACAO });
    if (soSituacao && filtros.situacao === FILTRO_SITUACAO.ATRASADAS) return "Nenhuma conta atrasada. Tudo em dia!";
    if (soSituacao && filtros.situacao === FILTRO_SITUACAO.EM_ABERTO) return "Nenhuma conta a pagar.";
    const busca = buscaEl.value.trim();
    if (busca) {
        const onde = visao !== VISAO.MENSAL ? "" : ` em ${periodo ? textoPeriodo(periodo) : Regras.formatarMes(mesVisao)}`;
        const outrosFiltros = Regras.filtroAtivo({ ...filtrosSemPeriodo(filtros), texto: "" });
        return `Nada encontrado para "${busca}"${onde}${outrosFiltros ? " com esses filtros" : ""}.`;
    }
    return "Nenhuma movimentação encontrada com esses filtros.";
}

function lerFiltros() {
    const filtros = {
        texto: buscaEl.value,
        soDescricao: !ligado("categorias"),
        tipo: filtroTipoEl.value,
        situacao: filtroSituacaoEl.value,
        // "Quando" só existe na visão geral
        quando: visao === VISAO.GERAL ? filtroQuandoEl.value : FILTRO_TODOS.QUANDO,
        mes: filtroMesEl.value,
        categoria: filtroCategoriaEl.value,
        subcategoria: filtroSubcategoriaEl.value
    };

    // Na visão mensal a lista mostra o mês do navegador, ou o período De/Até, se preenchido
    if (visao === VISAO.MENSAL) {
        if (periodo) {
            return { ...filtros, mes: FILTRO_TODOS.MES, dataInicio: periodo.inicio, dataFim: periodo.fim };
        }
        return { ...filtros, mes: mesVisao };
    }
    return filtros;
}

// Os mesmos filtros, sem o mês (na visão mensal o mês do navegador não conta como "filtro ativo")
function filtrosSemMes(filtros) {
    return { ...filtros, mes: FILTRO_TODOS.MES };
}

// Sem o mês e sem o De/Até: sobra só tipo, categoria e subcategoria
function filtrosSemPeriodo(filtros) {
    return { ...filtrosSemMes(filtros), dataInicio: "", dataFim: "" };
}

// Com algum filtro ativo, mostra o total só das movimentações que aparecem na lista.
// O saldo do topo não muda com os filtros.
function atualizarTotalFiltrado(filtros, visiveis) {
    const ativo = Regras.filtroAtivo(visao === VISAO.MENSAL ? filtrosSemMes(filtros) : filtros);
    btnLimparFiltrosEl.hidden = !ativo;

    // Com De/Até, o resumo do histórico mostra o período em detalhe (mesmo sem movimentações)
    if (visao === VISAO.MENSAL && periodo) {
        mostrarResumoDoPeriodo(visiveis);
        return;
    }

    if (!ativo || visiveis.length === 0) {
        totalFiltradoEl.hidden = true;
        return;
    }

    const { saldo } = Regras.calcularResumo(visiveis);
    const contas = Regras.calcularContas(visiveis, hoje());
    const partes = [`Total no filtro: ${exibirValor(saldo)} (${textoQuantidade(visiveis.length)})`];
    if (contas.quantidadeAPagar > 0) partes.push(`A pagar: ${exibirValor(contas.aPagar)}`);
    if (contas.quantidadeAtrasadas > 0) partes.push(`Em atraso: ${exibirValor(contas.atrasadas)}`);
    totalFiltradoEl.classList.remove("resumo-periodo");
    totalFiltradoEl.replaceChildren(criarLinhaDeTexto(partes));
    totalFiltradoEl.hidden = false;
}

// Resumo do histórico com De/Até:
//   05/11/2026 a 12/12/2026 · 2 movimentações
//   Entradas: R$ 0,00 · Saídas: R$ 1.600,00 · Resultado: -R$ 1.600,00
//   Saldo previsto em 12/12/2026: R$ 2.149,50
// Entradas, saídas e resultado são das movimentações da lista (respeitam tipo e categoria).
// O saldo na data final é o saldo de tudo até aquele dia, como no card do topo.
function mostrarResumoDoPeriodo(visiveis) {
    const { entradas, saidas, saldo } = Regras.calcularResumo(visiveis);
    const contas = Regras.calcularContas(visiveis, hoje());
    const periodoTodo = Regras.calcularResumoPeriodo(movimentacoes, periodo.inicio, periodo.fim, hoje());
    const sinal = saldo > 0 && valoresVisiveis ? "+" : "";
    const rotuloSaldo = periodoTodo.situacao === SITUACAO_MES.PASSADO ? "Saldo em" : "Saldo previsto em";

    totalFiltradoEl.replaceChildren(
        criarLinhaDeTexto([textoPeriodo(periodo), textoQuantidade(visiveis.length)]),
        criarLinhaDeTexto([
            `Entradas: ${exibirValor(entradas)}`,
            `Saídas: ${exibirValor(saidas)}`,
            `Resultado: ${sinal}${exibirValor(saldo)}`
        ]),
        ...(contas.quantidadeAPagar > 0
            ? [criarLinhaDeTexto([
                `A pagar: ${exibirValor(contas.aPagar)}`,
                ...(contas.quantidadeAtrasadas > 0 ? [`em atraso: ${exibirValor(contas.atrasadas)}`] : [])
            ])]
            : []),
        criarLinhaDeTexto([`${rotuloSaldo} ${Regras.formatarData(periodo.fim)}: ${exibirValor(periodoTodo.saldoFinal)}`])
    );
    totalFiltradoEl.classList.add("resumo-periodo");
    totalFiltradoEl.hidden = false;
}

function textoQuantidade(quantidade, um = "movimentação", varios = "movimentações") {
    return `${quantidade} ${quantidade === 1 ? um : varios}`;
}

// Recria as opções do filtro de mês com os meses que têm movimentação
function atualizarOpcoesMes() {
    const selecionado = filtroMesEl.value;
    const meses = Regras.listarMeses(movimentacoes);
    filtroMesEl.replaceChildren(
        new Option("Todos os meses", FILTRO_TODOS.MES),
        ...meses.map((anoMes) => new Option(Regras.formatarMes(anoMes), anoMes))
    );
    // Mantém o mês escolhido, se ele ainda existir
    filtroMesEl.value = meses.includes(selecionado) ? selecionado : FILTRO_TODOS.MES;
}

// Recria as opções do filtro de categoria com as categorias usadas
function atualizarOpcoesCategoria() {
    const selecionada = filtroCategoriaEl.value;

    const opcoes = [
        new Option("Todas", FILTRO_TODOS.CATEGORIA),
        ...Regras.listarCategorias(movimentacoes).map((cat) => new Option(cat, cat))
    ];
    if (Regras.existeSemCategoria(movimentacoes)) {
        opcoes.push(new Option("Sem categoria", FILTRO_SEM));
    }
    filtroCategoriaEl.replaceChildren(...opcoes);
    manterSelecao(filtroCategoriaEl, opcoes, selecionada, FILTRO_TODOS.CATEGORIA);

    atualizarOpcoesSubcategoria();
}

// Subcategorias da categoria escolhida no filtro (desativado se nenhuma categoria específica)
function atualizarOpcoesSubcategoria() {
    const selecionada = filtroSubcategoriaEl.value;
    const categoria = filtroCategoriaEl.value;
    const especifica = Regras.categoriaEspecifica(categoria);

    const opcoes = [new Option("Todas", FILTRO_TODOS.SUBCATEGORIA)];
    if (especifica) {
        Regras.listarSubcategorias(movimentacoes, categoria)
            .forEach((sub) => opcoes.push(new Option(sub, sub)));
        if (Regras.existeSemSubcategoria(movimentacoes, categoria)) {
            opcoes.push(new Option("Sem subcategoria", FILTRO_SEM));
        }
    }
    filtroSubcategoriaEl.replaceChildren(...opcoes);
    filtroSubcategoriaEl.disabled = !especifica;
    manterSelecao(filtroSubcategoriaEl, opcoes, selecionada, FILTRO_TODOS.SUBCATEGORIA);
}

// Mantém a opção que estava escolhida, se ela ainda existir; senão volta para "Todas"
function manterSelecao(select, opcoes, selecionada, padrao) {
    const valores = opcoes.map((opcao) => opcao.value);
    select.value = valores.includes(selecionada) ? selecionada : padrao;
}

function limparFiltros() {
    resetarFiltros();
    atualizarHistoricoDoInicio();
}

function resetarFiltros() {
    buscaEl.value = "";
    filtroTipoEl.value = FILTRO_TODOS.TIPO;
    filtroSituacaoEl.value = FILTRO_TODOS.SITUACAO;
    filtroQuandoEl.value = FILTRO_TODOS.QUANDO;
    filtroMesEl.value = FILTRO_TODOS.MES;
    filtroCategoriaEl.value = FILTRO_TODOS.CATEGORIA;
    limparPeriodo();
    atualizarOpcoesSubcategoria();
}

// Monta o item com textContent (nunca innerHTML) para o texto digitado
// pelo usuário não ser interpretado como HTML
function criarItemHistorico(mov) {
    const ehEntrada = mov.tipo === TIPO.ENTRADA;
    // Saídas: paga, atrasada, vence hoje ou a vencer. Entradas: futura ou não.
    const status = Regras.statusSaida(mov, hoje());

    const li = document.createElement("li");
    li.classList.add("movimentacao", ehEntrada ? "entrada" : "saida");
    if (status) li.classList.add(status);
    li.dataset.id = mov.id;
    if (mov.id === idEmEdicao) li.classList.add("editando");

    const futura = ehEntrada && Regras.ehFutura(mov, hoje());
    if (futura) li.classList.add("futura");
    if (selecionadas.has(mov.id)) li.classList.add("selecionada");

    const info = document.createElement("div");
    info.classList.add("movimentacao-info");

    const titulo = document.createElement("div");
    titulo.classList.add("movimentacao-titulo");

    const descricao = document.createElement("span");
    descricao.classList.add("movimentacao-descricao");
    descricao.textContent = mov.descricao;
    titulo.append(descricao);

    // Etiqueta ao lado do nome: "Alimentação › Mercado"
    const rotulo = rotuloDaCategoria(mov);
    if (rotulo) {
        const etiqueta = document.createElement("span");
        etiqueta.classList.add("movimentacao-categoria");
        etiqueta.textContent = rotulo;
        etiqueta.title = rotulo; // mostra o texto inteiro se for cortado
        titulo.append(etiqueta);
    }

    const detalhe = ehEntrada ? document.createElement("span") : criarDetalheVencimento(mov, status);
    if (ehEntrada) {
        detalhe.classList.add("movimentacao-data");
        detalhe.textContent = `${Regras.formatarData(mov.data)} · Entrada`;
    }

    // Selo "3/12": parcela de uma movimentação recorrente
    if (mov.recorrencia) {
        const selo = document.createElement("span");
        selo.classList.add("selo-parcela");
        selo.title = `Parcela ${mov.recorrencia.parcela} de ${mov.recorrencia.total} (${mov.recorrencia.parcelada ? "compra parcelada" : "repete todo mês"})`;
        selo.append(criarIcone(ICONE.repetir), Regras.rotuloParcela(mov));
        detalhe.append(" · ", selo);
    }

    // Selo "Futura": ainda não conta no saldo atual
    if (futura) {
        const selo = document.createElement("span");
        selo.classList.add("selo-futura");
        selo.textContent = "Futura";
        selo.title = "Ainda não conta no saldo atual; entra no saldo previsto";
        detalhe.append(" · ", selo);
    }

    info.append(titulo, detalhe);

    // Lado esquerdo: o botão redondo de pagar (só nas saídas) e as informações
    const principal = document.createElement("div");
    principal.classList.add("movimentacao-principal");
    if (!ehEntrada) principal.append(criarBotaoPagar(mov));
    principal.append(info);

    const lado = document.createElement("div");
    lado.classList.add("movimentacao-lado");

    const valor = document.createElement("span");
    valor.classList.add("movimentacao-valor");
    valor.textContent = (ehEntrada ? "+ " : "- ") + exibirValor(mov.valor);

    const acoes = document.createElement("div");
    acoes.classList.add("movimentacao-acoes");
    acoes.append(
        criarBotaoAcao("editar", "✎", `Editar ${mov.descricao}`, mov.id),
        criarBotaoAcao("excluir", "×", `Excluir ${mov.descricao}`, mov.id),
        criarCaixaSelecao(mov)
    );

    lado.append(valor, acoes);
    li.append(principal, lado);
    return li;
}

// Botão redondo de pagar: vazio = em aberto; cheio e verde = paga. Clicar alterna.
function criarBotaoPagar(mov) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.classList.add("btn-pagar");
    botao.dataset.acao = "pagar";
    botao.dataset.id = mov.id;
    botao.title = mov.pago ? "Paga. Clique para voltar a ficar em aberto" : "Marcar como paga";
    botao.setAttribute("aria-label", mov.pago ? `Desfazer pagamento de ${mov.descricao}` : `Marcar ${mov.descricao} como paga`);
    botao.setAttribute("aria-pressed", String(Boolean(mov.pago)));
    botao.append(criarIcone(ICONE.check));
    return botao;
}

// Linha de baixo de uma saída: "Vence 10/12/2026 · em 3 dias", "Venceu 01/12/2026 · Atrasada há 2 dias",
// "Vencimento 05/12/2026 · Paga em 04/12/2026"
function criarDetalheVencimento(mov, status) {
    const detalhe = document.createElement("span");
    detalhe.classList.add("movimentacao-data");
    const data = Regras.formatarData(mov.data);
    const dias = Regras.diasEntre(hoje(), mov.data);

    const selo = (classe, texto) => {
        const elemento = document.createElement("span");
        elemento.classList.add("selo-status", classe);
        elemento.textContent = texto;
        return elemento;
    };

    switch (status) {
    case STATUS.PAGA:
        detalhe.append(`Saída · ${data} · `,
            selo("paga", mov.dataPagamento ? `Paga em ${Regras.formatarData(mov.dataPagamento)}` : "Paga"));
        break;
    case STATUS.ATRASADA:
        detalhe.append(`Venceu ${data} · `,
            selo("atrasada", -dias === 1 ? "Atrasada há 1 dia" : `Atrasada há ${-dias} dias`));
        break;
    case STATUS.HOJE:
        detalhe.append(`Vence ${data} · `, selo("hoje", "Vence hoje"));
        break;
    default:
        detalhe.append(`Vence ${data} · `, selo("a-vencer", dias <= DIAS_AVISO_VENCIMENTO
            ? (dias === 1 ? "A pagar · amanhã" : `A pagar · em ${dias} dias`)
            : "A pagar"));
    }
    return detalhe;
}

function criarBotaoAcao(acao, simbolo, rotulo, id) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.classList.add("btn-acao", `btn-${acao}`);
    botao.textContent = simbolo;
    botao.title = rotulo;
    botao.setAttribute("aria-label", rotulo);
    botao.dataset.acao = acao;
    botao.dataset.id = id;
    return botao;
}

// Caixinha ao lado do ×, para marcar várias movimentações e excluir de uma vez
function criarCaixaSelecao(mov) {
    const caixa = document.createElement("input");
    caixa.type = "checkbox";
    caixa.classList.add("caixa-selecao");
    caixa.checked = selecionadas.has(mov.id);
    caixa.dataset.id = mov.id;
    caixa.title = "Selecionar";
    caixa.setAttribute("aria-label", `Selecionar ${mov.descricao}`);
    return caixa;
}

// Descobre qual botão foi clicado dentro da lista e chama a função certa
function tratarCliqueNaLista(evento) {
    const botao = evento.target.closest("button[data-acao]");
    if (!botao) return;

    if (botao.dataset.acao === "carregar-mais") {
        carregarMais();
        return;
    }

    const id = Number(botao.dataset.id);
    if (botao.dataset.acao === "editar") {
        iniciarEdicao(id);
    } else if (botao.dataset.acao === "excluir") {
        excluirMovimentacao(id);
    } else if (botao.dataset.acao === "pagar") {
        alternarPagamento(id);
    }
}

// ---------- Pagar (contas a pagar) ----------

// Botão redondo: paga se está em aberto (data do pagamento = hoje), volta para em aberto se está paga
function alternarPagamento(id) {
    const mov = movimentacoes.find((item) => item.id === id);
    if (!mov || mov.tipo !== TIPO.SAIDA) return;

    const antes = fotografarDados();
    if (!salvar(Regras.alternarPagamento(movimentacoes, id, hoje()))) {
        mostrarAviso("Não foi possível salvar. Verifique se o navegador permite armazenamento local.", "erro");
        return;
    }
    if (idEmEdicao === id) acompanharPagamentoNoFormulario();
    atualizarTela();
    listaEl.querySelector(`.movimentacao[data-id="${id}"] .btn-pagar`)?.focus({ preventScroll: true });
    mostrarAvisoComDesfazer(mov.pago ? `"${mov.descricao}" voltou para "A pagar".` : `"${mov.descricao}" paga.`, antes);
}

// A movimentação aberta no formulário foi paga (ou voltou a ficar em aberto) pelo histórico:
// só a caixa "Paga" acompanha, sem desfazer o que já foi digitado nos outros campos
function acompanharPagamentoNoFormulario() {
    const mov = movimentacoes.find((item) => item.id === idEmEdicao);
    if (!mov || mov.tipo !== TIPO.SAIDA) return;
    pagaEl.checked = mov.pago;
    detalhePagaEl.textContent = mov.pago && mov.dataPagamento
        ? `Paga em ${Regras.formatarData(mov.dataPagamento)}. Desmarque para voltar a ficar em aberto.`
        : "Marque quando pagar: a data do pagamento será hoje.";
    atualizarOpcaoPaga();
}

// Saídas em aberto entre as selecionadas
function selecionadasEmAberto() {
    return movimentacoes.filter((mov) => selecionadas.has(mov.id) && Regras.emAberto(mov));
}

function pagarSelecionadas() {
    const pagar = selecionadasEmAberto();
    if (pagar.length === 0) return;

    const antes = fotografarDados();
    if (!salvar(Regras.marcarComoPagas(movimentacoes, pagar.map((mov) => mov.id), hoje()))) {
        mostrarAviso("Não foi possível salvar. Verifique se o navegador permite armazenamento local.", "erro");
        return;
    }
    if (idEmEdicao !== null && pagar.some((mov) => mov.id === idEmEdicao)) acompanharPagamentoNoFormulario();
    selecionadas.clear();
    atualizarTela();
    mostrarAvisoComDesfazer(pagar.length === 1
        ? `1 conta paga (${exibirValor(pagar[0].valor)}).`
        : `${pagar.length} contas pagas (${exibirValor(Regras.calcularResumo(pagar).saidas)}).`, antes);
}

// ---------- Seleção de várias movimentações ----------

function tratarSelecaoNaLista(evento) {
    const caixa = evento.target.closest(".caixa-selecao");
    if (!caixa) return;

    const id = Number(caixa.dataset.id);
    if (caixa.checked) {
        selecionadas.add(id);
    } else {
        selecionadas.delete(id);
    }
    sincronizarSelecaoNaLista();
}

function selecionarTodas() {
    idsVisiveis.forEach((id) => selecionadas.add(id));
    sincronizarSelecaoNaLista();
}

function cancelarSelecao() {
    selecionadas.clear();
    sincronizarSelecaoNaLista();
}

function cancelarSelecaoComEsc(evento) {
    // Se o menu de dados ou um diálogo estiver aberto, o Esc fecha só ele
    if (evento.key === "Escape" && menuDadosEl.hidden && !modoGerenciador && !algumDialogoAberto()
        && selecionadas.size > 0) {
        cancelarSelecao();
    }
}

// Marca/desmarca caixinhas e destaques sem redesenhar a lista (sem repetir a animação)
function sincronizarSelecaoNaLista() {
    listaEl.querySelectorAll(".movimentacao").forEach((li) => {
        const marcada = selecionadas.has(Number(li.dataset.id));
        li.classList.toggle("selecionada", marcada);
        const caixa = li.querySelector(".caixa-selecao");
        if (caixa) caixa.checked = marcada;
    });
    atualizarBarraSelecao();
}

// Barra "2 selecionadas · -R$ 450,50 | Selecionar todas | Cancelar | Excluir selecionadas"
function atualizarBarraSelecao() {
    const quantidade = selecionadas.size;
    barraSelecaoEl.hidden = quantidade === 0;
    listaEl.classList.toggle("modo-selecao", quantidade > 0);
    if (quantidade === 0) return;

    const escolhidas = movimentacoes.filter((mov) => selecionadas.has(mov.id));
    const { saldo } = Regras.calcularResumo(escolhidas);
    const texto = quantidade === 1 ? "1 selecionada" : `${quantidade} selecionadas`;
    selecaoResumoEl.textContent = `${texto} · ${exibirValor(saldo)}`;

    btnSelecionarTodasEl.hidden = idsVisiveis.every((id) => selecionadas.has(id));
    btnExcluirSelecionadasEl.textContent = quantidade === 1 ? "Excluir selecionada" : `Excluir ${quantidade}`;

    const emAberto = selecionadasEmAberto().length;
    btnPagarSelecionadasEl.hidden = emAberto === 0;
    btnPagarSelecionadasEl.textContent = emAberto === 1 ? "Pagar 1 conta" : `Pagar ${emAberto} contas`;
}

async function excluirSelecionadas() {
    const quantidade = selecionadas.size;
    if (quantidade === 0) return;

    const escolhidas = Regras.ordenarPorData(movimentacoes.filter((mov) => selecionadas.has(mov.id)));
    const { entradas, saidas } = Regras.calcularResumo(escolhidas);
    const confirmou = await confirmar({
        tipo: TIPO_CONFIRMACAO.EXCLUIR,
        titulo: quantidade === 1 ? "Excluir a movimentação selecionada?" : `Excluir as ${quantidade} movimentações selecionadas?`,
        texto: "Elas saem do histórico e deixam de contar no saldo e nos relatórios.",
        resumo: [[
            textoQuantidade(quantidade),
            ...(entradas ? [`Entradas: ${exibirValor(entradas)}`] : []),
            ...(saidas ? [`Saídas: ${exibirValor(saidas)}`] : [])
        ]],
        lista: escolhidas.map((mov) => `${mov.descricao} · ${Regras.formatarData(mov.data)} · ${valorComSinal(mov)}`),
        alerta: ALERTA_EXCLUSAO,
        botao: quantidade === 1 ? "Excluir" : `Excluir ${quantidade}`
    });
    if (!confirmou) return;

    const antes = fotografarDados();
    const novaLista = Regras.excluirMovimentacoes(movimentacoes, selecionadas);
    if (!Armazenamento.salvarMovimentacoes(novaLista)) {
        mostrarAviso("Não foi possível excluir. Verifique se o navegador permite armazenamento local.", "erro");
        return;
    }

    movimentacoes = novaLista;

    // Se a movimentação aberta no formulário foi excluída, sai da edição
    if (idEmEdicao !== null && selecionadas.has(idEmEdicao)) {
        sairModoEdicao();
    }

    selecionadas.clear();
    atualizarTela();
    mostrarAvisoComDesfazer(quantidade === 1 ? "1 movimentação excluída." : `${quantidade} movimentações excluídas.`, antes);
}

// ---------- Mostrar / ocultar valores (botão "olho") ----------

function alternarVisibilidade() {
    valoresVisiveis = !valoresVisiveis;
    Armazenamento.salvarValoresVisiveis(valoresVisiveis);
    aplicarVisibilidade();
    atualizarResumo();
    atualizarHistorico();
    if (visao === VISAO.RELATORIOS) atualizarRelatorio();
}

// Atualiza o botão (ícone, texto para leitor de tela) de acordo com o estado
function aplicarVisibilidade() {
    const rotulo = valoresVisiveis ? "Ocultar valores" : "Mostrar valores";
    btnVisibilidadeEl.setAttribute("aria-pressed", String(!valoresVisiveis));
    btnVisibilidadeEl.setAttribute("aria-label", rotulo);
    btnVisibilidadeEl.title = rotulo;
    document.body.classList.toggle("valores-ocultos", !valoresVisiveis);
}

// Valor formatado, ou "R$ •••••" se o olho estiver fechado
function exibirValor(numero) {
    return valoresVisiveis ? Regras.formatarMoeda(numero) : VALOR_OCULTO;
}

// ---------- Modo claro / noturno ----------

function alternarTema() {
    temaAtual = temaAtual === Armazenamento.TEMA.ESCURO ? Armazenamento.TEMA.CLARO : Armazenamento.TEMA.ESCURO;
    Armazenamento.salvarTema(temaAtual);
    aplicarTema();
}

// As cores de cada tema ficam no CSS; aqui só marca qual tema está ativo e atualiza o botão
function aplicarTema() {
    const noturno = temaAtual === Armazenamento.TEMA.ESCURO;
    const rotulo = noturno ? "Ativar modo claro" : "Ativar modo noturno";

    document.documentElement.dataset.tema = temaAtual;
    btnTemaEl.setAttribute("aria-pressed", String(noturno));
    btnTemaEl.setAttribute("aria-label", rotulo);
    btnTemaEl.title = rotulo;
    metaCorNavegadorEl.setAttribute("content", COR_BARRA_NAVEGADOR[temaAtual]);
}

// ---------- Menu de exportar / importar ----------

function alternarMenuDados() {
    if (menuDadosEl.hidden) {
        abrirMenuDados();
    } else {
        fecharMenuDados();
    }
}

function abrirMenuDados() {
    menuDadosEl.hidden = false;
    btnDadosEl.setAttribute("aria-expanded", "true");
    btnExportarEl.focus();
}

function fecharMenuDados() {
    menuDadosEl.hidden = true;
    btnDadosEl.setAttribute("aria-expanded", "false");
}

function fecharMenuAoClicarFora(evento) {
    if (menuDadosEl.hidden) return;
    if (!evento.target.closest(".menu-dados")) fecharMenuDados();
}

function fecharMenuComEsc(evento) {
    if (evento.key === "Escape" && !menuDadosEl.hidden) {
        fecharMenuDados();
        btnDadosEl.focus();
    }
}

// ---------- Seletor de período (relatórios, exportar e importar) ----------

// Monta, dentro do container, a escolha do período: botões com os tipos (Mês, Vários meses,
// Ano...) e os campos de cada tipo. "aoMudar" é chamada sempre que a escolha muda.
// Devolve { definirOpcoes, definirEscolha, lerEscolha, mostrarErro }.
function criarSeletorPeriodo(container, prefixo, tipos, aoMudar) {
    const raiz = document.createElement("div");
    raiz.className = "seletor-periodo";

    const grupoTipos = document.createElement("div");
    grupoTipos.className = "periodo-tipos";
    grupoTipos.setAttribute("role", "radiogroup");
    grupoTipos.setAttribute("aria-label", "Período");

    const radios = tipos.map((tipo) => {
        const rotulo = document.createElement("label");
        rotulo.className = "periodo-tipo";
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = `${prefixo}-tipo`;
        radio.value = tipo;
        const texto = document.createElement("span");
        texto.textContent = NOME_PERIODO[tipo];
        rotulo.append(radio, texto);
        grupoTipos.append(rotulo);
        return radio;
    });

    // Um campo com rótulo e select; "tipos" diz em quais tipos de período ele aparece
    function criarCampo(texto, sufixo, tiposDoCampo) {
        const grupo = document.createElement("div");
        grupo.className = "filtro periodo-campo";
        grupo.dataset.tipos = tiposDoCampo.join(" ");
        const rotulo = document.createElement("label");
        rotulo.htmlFor = `${prefixo}-${sufixo}`;
        rotulo.textContent = texto;
        const select = document.createElement("select");
        select.id = `${prefixo}-${sufixo}`;
        grupo.append(rotulo, select);
        return { grupo, select };
    }

    const campoMes = criarCampo("Mês", "mes", [TIPO_PERIODO.MES]);
    const campoDe = criarCampo("De", "de", [TIPO_PERIODO.MESES]);
    const campoAte = criarCampo("Até", "ate", [TIPO_PERIODO.MESES]);
    const campoAno = criarCampo("Ano", "ano", [TIPO_PERIODO.ANO]);
    const campos = [campoMes, campoDe, campoAte, campoAno];

    const linhaCampos = document.createElement("div");
    linhaCampos.className = "periodo-campos";
    linhaCampos.append(...campos.map((campo) => campo.grupo));

    const erro = document.createElement("p");
    erro.className = "filtro-periodo-erro";
    erro.setAttribute("role", "alert");
    erro.hidden = true;

    raiz.append(grupoTipos, linhaCampos, erro);
    container.replaceChildren(raiz);

    function tipoEscolhido() {
        const marcado = radios.find((radio) => radio.checked);
        return marcado ? marcado.value : tipos[0];
    }

    function mostrarCamposDoTipo() {
        const tipo = tipoEscolhido();
        campos.forEach(({ grupo }) => {
            grupo.hidden = !grupo.dataset.tipos.split(" ").includes(tipo);
        });
        linhaCampos.hidden = campos.every(({ grupo }) => grupo.hidden);
    }

    grupoTipos.addEventListener("change", () => {
        mostrarCamposDoTipo();
        aoMudar();
    });
    campos.forEach(({ select }) => select.addEventListener("change", aoMudar));

    // Mantém o valor escolhido se ele ainda existir; senão usa o padrão
    function preencher(select, opcoes, padrao) {
        const atual = select.value;
        select.replaceChildren(...opcoes.map(([valor, texto]) => new Option(texto, valor)));
        const valores = opcoes.map(([valor]) => valor);
        select.value = valores.includes(atual) ? atual : padrao;
    }

    // meses: ["AAAA-MM", ...] em ordem crescente | anos: ["AAAA", ...]
    // mesPadrao: mês sugerido para "Mês" e "Até" (o mais recente, se não for informado)
    function definirOpcoes({ meses, anos, mesPadrao }) {
        const recentes = [...meses].reverse(); // mais recente primeiro, como no filtro do histórico
        const opcoesMes = recentes.map((mes) => [mes, Regras.formatarMes(mes)]);
        const ultimo = meses.includes(mesPadrao) ? mesPadrao : meses[meses.length - 1];
        const indiceUltimo = meses.indexOf(ultimo);
        const primeiroSugerido = meses[Math.max(0, indiceUltimo - 5)];

        preencher(campoMes.select, opcoesMes, ultimo);
        preencher(campoDe.select, opcoesMes, primeiroSugerido);
        preencher(campoAte.select, opcoesMes, ultimo);
        preencher(campoAno.select, anos.map((ano) => [ano, ano]), anos[0]);
        mostrarCamposDoTipo();
    }

    function definirEscolha(escolha) {
        radios.forEach((radio) => {
            radio.checked = radio.value === escolha.tipo;
        });
        if (escolha.mes) campoMes.select.value = escolha.mes;
        if (escolha.inicio) campoDe.select.value = escolha.inicio;
        if (escolha.fim) campoAte.select.value = escolha.fim;
        if (escolha.ano) {
            // O ano pode ainda não estar nas opções (lista vazia): cria a opção
            if (![...campoAno.select.options].some((opcao) => opcao.value === escolha.ano)) {
                campoAno.select.append(new Option(escolha.ano, escolha.ano));
            }
            campoAno.select.value = escolha.ano;
        }
        mostrarCamposDoTipo();
    }

    function lerEscolha() {
        return {
            tipo: tipoEscolhido(),
            mes: campoMes.select.value,
            inicio: campoDe.select.value,
            fim: campoAte.select.value,
            ano: campoAno.select.value
        };
    }

    function mostrarErro(mensagem) {
        erro.textContent = mensagem || "";
        erro.hidden = !mensagem;
    }

    return Object.freeze({ definirOpcoes, definirEscolha, lerEscolha, mostrarErro });
}

// ---------- Relatórios ----------

// Valor curto para os eixos e rótulos dos gráficos: "R$ 800", "R$ 2.500", "R$ 15 mil".
// Com o "olho" fechado, devolve null (o gráfico não mostra números).
function valorCurto(numero) {
    if (!valoresVisiveis) return null;
    return Math.abs(numero) >= 10000 ? formatoCompacto.format(numero) : formatoSemCentavos.format(numero);
}

// "42%"; um valor pequeno, mas que existe, aparece como "<1%" (e não "0%")
function porcentagem(numero) {
    if (numero > 0 && numero < 0.005) return "<1%";
    return formatoPorcentagem.format(numero);
}

// Meses que o seletor do relatório oferece: dos dados e, pelo menos, os últimos 12 meses
function mesesDoRelatorio() {
    const mesAtual = mesDeHoje();
    const limites = Regras.limitesDosMeses(movimentacoes);
    const inicio = [Regras.deslocarMes(mesAtual, -11), limites?.inicio].filter(Boolean).sort()[0];
    const fim = [mesAtual, limites?.fim].filter(Boolean).sort().reverse()[0];
    return Regras.listarMesesEntre(inicio, fim);
}

function anosDoRelatorio() {
    const anos = new Set([hoje().slice(0, 4), ...Regras.listarAnos(movimentacoes)]);
    return [...anos].sort().reverse();
}

function atualizarRelatorio() {
    Graficos.esconderDica();
    seletorRelatorio.definirOpcoes({
        meses: mesesDoRelatorio(),
        anos: anosDoRelatorio(),
        mesPadrao: mesDeHoje()
    });

    const semDados = movimentacoes.length === 0;
    btnRelatorioCsvEl.hidden = semDados;
    btnRelatorioImprimirEl.hidden = semDados;
    if (semDados) {
        relatorioAtual = null;
        relatorioSubtituloEl.textContent = "";
        seletorRelatorio.mostrarErro("");
        mostrarRelatorioVazio("Registre movimentações para ver os relatórios.");
        return;
    }

    const periodo = Regras.resolverPeriodo(seletorRelatorio.lerEscolha(), movimentacoes, hoje());
    seletorRelatorio.mostrarErro(periodo.erro);
    if (periodo.erro) return; // mantém o relatório anterior até a escolha ficar válida

    const relatorio = Relatorios.gerarRelatorio(movimentacoes, periodo, hoje());
    relatorioAtual = relatorio;

    const partes = [relatorio.descricao, textoQuantidade(relatorio.contagem.movimentacoes)];
    if (relatorio.situacao !== SITUACAO_MES.PASSADO) partes.push("inclui valores previstos");
    if (relatorio.contagem.ajustes > 0) partes.push("inclui ajuste de saldo de um período exportado");
    relatorioSubtituloEl.replaceChildren(criarLinhaDeTexto(partes));

    if (relatorio.vazio) {
        btnRelatorioCsvEl.hidden = true;
        btnRelatorioImprimirEl.hidden = true;
        mostrarRelatorioVazio(`Nenhuma movimentação em ${relatorio.descricao}. Escolha outro período.`);
        return;
    }

    relatorioVazioEl.hidden = true;
    relatorioConteudoEl.hidden = false;

    desenharCartoes(relatorio);
    desenharGraficosMensais(relatorio);
    desenharInformacoes(relatorio);
    desenharDestaques(relatorio);
    desenharCategorias(relatorio.categoriasSaidas, categoriasSaidasEl, categoriasSaidasVazioEl, "saida");
    desenharCategorias(relatorio.categoriasEntradas, categoriasEntradasEl, categoriasEntradasVazioEl, "entrada");
    desenharMaioresSaidas(relatorio);
    desenharContasAtrasadas(relatorio);
    desenharTabela(relatorio);
}

function mostrarRelatorioVazio(mensagem) {
    relatorioVazioEl.textContent = mensagem;
    relatorioVazioEl.hidden = false;
    relatorioConteudoEl.hidden = true;
}

// Cartões do topo: entradas, saídas, resultado e saldo no fim do período
function desenharCartoes(relatorio) {
    const { totais, anterior, situacao } = relatorio;
    const terminou = situacao === SITUACAO_MES.PASSADO;
    const sinal = totais.resultado > 0 && valoresVisiveis ? "+" : "";

    let detalheResultado = "";
    if (relatorio.taxaEconomia !== null) {
        detalheResultado = relatorio.taxaEconomia >= 0
            ? `Guardou ${porcentagem(relatorio.taxaEconomia)} das entradas`
            : `Gastou ${porcentagem(-relatorio.taxaEconomia)} a mais do que recebeu`;
    } else if (totais.saidas > 0) {
        detalheResultado = "Sem entradas no período";
    }

    relatorioCartoesEl.replaceChildren(
        criarCartao("entrada", "Entradas", exibirValor(totais.entradas),
            textoVariacao(anterior?.variacaoEntradas, anterior, true)),
        criarCartao("saida", "Saídas", exibirValor(totais.saidas),
            textoVariacao(anterior?.variacaoSaidas, anterior, false)),
        criarCartao(totais.saidasAtrasadas > 0 ? "atrasada" : "aberta", "A pagar", exibirValor(totais.saidasAPagar), {
            texto: totais.saidasAtrasadas > 0
                ? `${exibirValor(totais.saidasAtrasadas)} em atraso`
                : `Pago: ${exibirValor(totais.saidasPagas)}`,
            classe: totais.saidasAtrasadas > 0 ? "ruim" : ""
        }),
        criarCartao(totais.resultado < 0 ? "negativo" : "resultado", "Resultado",
            `${sinal}${exibirValor(totais.resultado)}`, { texto: detalheResultado }),
        criarCartao("saldo-final", terminou ? "Saldo no fim do período" : "Saldo previsto no fim",
            exibirValor(totais.saldoFinal), { texto: `Começou com ${exibirValor(totais.saldoInicial)}` })
    );
}

// "↑ 12% vs. Julho a Dezembro de 2025"; a cor diz se é bom (mais entradas, menos saídas) ou ruim
function textoVariacao(variacao, anterior, subirEhBom) {
    if (!anterior) return { texto: "Sem dados do período anterior para comparar" };
    if (variacao === null || variacao === undefined) return { texto: `Nada no período anterior (${anterior.descricao})` };
    if (Math.abs(variacao) < 0.005) return { texto: `Igual a ${anterior.descricao}` };
    const subiu = variacao > 0;
    return {
        texto: `${subiu ? "↑" : "↓"} ${porcentagem(Math.abs(variacao))} vs. ${anterior.descricao}`,
        classe: subiu === subirEhBom ? "bom" : "ruim"
    };
}

function criarCartao(classe, rotulo, valor, detalhe) {
    const cartao = document.createElement("div");
    cartao.className = `relatorio-cartao ${classe}`;

    const titulo = document.createElement("span");
    titulo.className = "relatorio-cartao-rotulo";
    titulo.textContent = rotulo;

    const numero = document.createElement("strong");
    numero.className = "relatorio-cartao-valor";
    numero.textContent = valor;

    cartao.append(titulo, numero);
    if (detalhe?.texto) {
        const texto = document.createElement("span");
        texto.className = `relatorio-cartao-detalhe ${detalhe.classe || ""}`.trim();
        texto.textContent = detalhe.texto;
        cartao.append(texto);
    }
    return cartao;
}

// Gráficos de entradas por mês, saídas por mês e saldo no fim de cada mês
function desenharGraficosMensais(relatorio) {
    const { periodo } = relatorio;
    const variosAnos = periodo.inicio.slice(0, 4) !== periodo.fim.slice(0, 4);

    const base = relatorio.meses.map((mes) => {
        const previsto = mes.situacao !== SITUACAO_MES.PASSADO;
        return {
            mes,
            previsto,
            rotulo: Regras.rotuloCurtoMes(mes.mes, variosAnos),
            titulo: `${Regras.formatarMes(mes.mes)}${previsto ? " (previsto)" : ""}`
        };
    });

    const desenharBarras = (container, campo, classe, nome) => {
        const total = relatorio.totais[campo];
        if (total === 0) {
            container.replaceChildren(criarNota(`Nenhuma ${nome.toLowerCase().slice(0, -1)} no período.`));
            return;
        }
        Graficos.barras(container, base.map((item) => ({
            rotulo: item.rotulo,
            valor: item.mes[campo],
            previsto: item.previsto,
            titulo: item.titulo,
            descricaoAcessivel: `${item.titulo}: ${nome} ${exibirValor(item.mes[campo])}`,
            linhasDica: [
                { rotulo: nome, valor: exibirValor(item.mes[campo]), classe },
                { rotulo: item.mes.quantidade === 1 ? "movimentação no mês" : "movimentações no mês", valor: String(item.mes.quantidade) }
            ]
        })), {
            classe,
            descricao: `${nome} por mês, ${relatorio.descricao}`,
            formatarEixo: valorCurto,
            rotuloMaior: valorCurto
        });
    };

    desenharBarras(graficoEntradasEl, "entradas", "entrada", "Entradas");
    desenharSaidasPorSituacao(relatorio, base);

    Graficos.linha(graficoSaldoEl, base.map((item) => {
        const sinal = item.mes.resultado > 0 && valoresVisiveis ? "+" : "";
        const linhasDica = [
            { rotulo: item.previsto ? "saldo previsto no fim do mês" : "saldo no fim do mês", valor: exibirValor(item.mes.saldoFinal), classe: "evolucao" },
            { rotulo: "resultado do mês", valor: `${sinal}${exibirValor(item.mes.resultado)}` }
        ];
        if (item.mes.ajustes !== 0) {
            linhasDica.push({ rotulo: "ajuste de saldo", valor: exibirValor(item.mes.ajustes) });
        }
        return {
            rotulo: item.rotulo,
            valor: item.mes.saldoFinal,
            previsto: item.previsto,
            titulo: item.titulo,
            descricaoAcessivel: `${item.titulo}: saldo no fim do mês ${exibirValor(item.mes.saldoFinal)}`,
            linhasDica
        };
    }), {
        classe: "evolucao",
        descricao: `Saldo no fim de cada mês, ${relatorio.descricao}`,
        formatarEixo: valorCurto,
        rotuloMaior: valorCurto
    });
}

// Saídas por mês, empilhadas: pagas (embaixo), a pagar e em atraso (em cima)
function desenharSaidasPorSituacao(relatorio, base) {
    if (relatorio.totais.saidas === 0) {
        graficoSaidasEl.replaceChildren(criarNota("Nenhuma saída no período."));
        return;
    }
    Graficos.barras(graficoSaidasEl, base.map((item) => {
        const { mes } = item;
        const emDia = Regras.arredondarCentavos(mes.saidasAPagar - mes.saidasAtrasadas);
        const linhasDica = [
            { rotulo: "pagas", valor: exibirValor(mes.saidasPagas), classe: "paga" },
            { rotulo: "a pagar", valor: exibirValor(emDia), classe: "aberta" }
        ];
        if (mes.saidasAtrasadas > 0) {
            linhasDica.push({ rotulo: "em atraso", valor: exibirValor(mes.saidasAtrasadas), classe: "atrasada" });
        }
        linhasDica.push({ rotulo: "total de saídas", valor: exibirValor(mes.saidas) });
        return {
            rotulo: item.rotulo,
            valor: mes.saidas,
            previsto: item.previsto,
            titulo: item.titulo,
            descricaoAcessivel: `${item.titulo}: saídas ${exibirValor(mes.saidas)}, pagas ${exibirValor(mes.saidasPagas)}, `
                + `a pagar ${exibirValor(mes.saidasAPagar)}`,
            linhasDica,
            partes: [
                { valor: mes.saidasPagas, classe: "paga" },
                { valor: emDia, classe: "aberta" },
                { valor: mes.saidasAtrasadas, classe: "atrasada" }
            ]
        };
    }), {
        classe: "saida",
        descricao: `Saídas por mês (pagas, a pagar e em atraso), ${relatorio.descricao}`,
        formatarEixo: valorCurto,
        rotuloMaior: valorCurto
    });
}

function criarNota(texto) {
    const nota = document.createElement("p");
    nota.className = "relatorio-nota grafico-vazio";
    nota.textContent = texto;
    return nota;
}

// Lista de "rótulo: valor" (<dt>/<dd>); linhas com valor vazio não aparecem
function preencherLista(elemento, linhas) {
    elemento.replaceChildren(...linhas
        .filter(([, valor]) => valor)
        .flatMap(([rotulo, valor]) => {
            const dt = document.createElement("dt");
            dt.textContent = rotulo;
            const dd = document.createElement("dd");
            dd.textContent = valor;
            return [dt, dd];
        }));
}

function desenharInformacoes(relatorio) {
    const { contagem, medias, totais, taxaEconomia } = relatorio;
    const quantidadeMeses = contagem.meses === 1 ? "1 mês" : `${contagem.meses} meses`;

    let economia = "";
    if (taxaEconomia !== null) {
        economia = taxaEconomia >= 0
            ? `${porcentagem(taxaEconomia)} das entradas`
            : `Negativa: gastou ${porcentagem(-taxaEconomia)} a mais do que recebeu`;
    }

    preencherLista(relatorioInformacoesEl, [
        ["Período", `${relatorio.descricao} (${quantidadeMeses})`],
        ["Movimentações", `${contagem.movimentacoes} (${contagem.entradas} ${contagem.entradas === 1 ? "entrada" : "entradas"} e ${contagem.saidas} ${contagem.saidas === 1 ? "saída" : "saídas"})`],
        ["Saldo no início do período", exibirValor(totais.saldoInicial)],
        ["Média de entradas por mês", exibirValor(medias.entradasPorMes)],
        ["Média de saídas por mês", exibirValor(medias.saidasPorMes)],
        ["Valor médio de cada saída", medias.valorPorSaida === null ? "" : exibirValor(medias.valorPorSaida)],
        ["Saídas pagas", contagem.saidas ? exibirValor(totais.saidasPagas) : ""],
        ["Saídas a pagar", contagem.saidasAPagar ? `${exibirValor(totais.saidasAPagar)} (${textoQuantidade(contagem.saidasAPagar, "conta", "contas")})` : ""],
        ["Em atraso", contagem.saidasAtrasadas ? `${exibirValor(totais.saidasAtrasadas)} (${textoQuantidade(contagem.saidasAtrasadas, "conta", "contas")})` : ""],
        ["Taxa de economia", economia],
        ...(ligado("categorias") ? [["Categorias usadas", contagem.categorias ? String(contagem.categorias) : "Nenhuma"]] : []),
        ["Movimentações futuras (previstas)", contagem.futuras ? String(contagem.futuras) : ""],
        ["Ajustes de saldo (períodos exportados)", contagem.ajustes ? exibirValor(totais.ajustes) : ""]
    ]);
}

// "Salário · 05/10/2026 · R$ 5.000,00"
function textoMovimentacao(mov) {
    return mov ? `${mov.descricao} · ${Regras.formatarData(mov.data)} · ${exibirValor(mov.valor)}` : "";
}

// "Março de 2026 · R$ 3.200,00"
function textoMes(mes, campo, comSinal = false) {
    if (!mes) return "";
    const sinal = comSinal && mes[campo] > 0 && valoresVisiveis ? "+" : "";
    return `${Regras.formatarMes(mes.mes)} · ${sinal}${exibirValor(mes[campo])}`;
}

function desenharDestaques(relatorio) {
    const { destaques } = relatorio;
    const mesesComMovimentacao = relatorio.meses.filter((mes) => mes.quantidade > 0).length;
    const comparaMeses = mesesComMovimentacao >= 2;

    preencherLista(relatorioDestaquesEl, [
        ["Maior entrada", textoMovimentacao(destaques.maiorEntrada)],
        ["Maior saída", textoMovimentacao(destaques.maiorSaida)],
        ["Mês com mais entradas", comparaMeses ? textoMes(destaques.mesMaisEntradas, "entradas") : ""],
        ["Mês com mais saídas", comparaMeses ? textoMes(destaques.mesMaisSaidas, "saidas") : ""],
        ["Melhor mês (resultado)", comparaMeses ? textoMes(destaques.melhorMes, "resultado", true) : ""],
        ["Pior mês (resultado)", comparaMeses ? textoMes(destaques.piorMes, "resultado", true) : ""]
    ]);
}

function desenharCategorias(categorias, lista, vazio, classe) {
    vazio.hidden = categorias.length > 0;
    lista.hidden = categorias.length === 0;
    Graficos.categorias(lista, categorias.map((item) => {
        // Subcategorias mais usadas: "Mercado R$ 900,00 · Restaurante R$ 300,00"
        const subcategorias = item.subcategorias
            .filter((sub) => sub.nome)
            .slice(0, 3)
            .map((sub) => `${sub.nome} ${exibirValor(sub.total)}`)
            .join(" · ");
        let destaque = "";
        if (item.semCategoria) destaque = "sem-categoria";
        else if (item.outras) destaque = "outras";
        return {
            nome: item.semCategoria ? "Sem categoria" : item.categoria,
            destaque,
            total: item.total,
            valorTexto: exibirValor(item.total),
            percentualTexto: item.percentual === null ? "" : porcentagem(item.percentual),
            detalhe: subcategorias
        };
    }), { classe });
}

function desenharMaioresSaidas(relatorio) {
    const itens = relatorio.maioresSaidas.map((mov) => {
        const li = document.createElement("li");
        li.className = "relatorio-maior";

        const info = document.createElement("span");
        info.className = "relatorio-maior-info";
        const nome = document.createElement("span");
        nome.className = "relatorio-maior-nome";
        nome.textContent = mov.descricao;
        const detalhe = document.createElement("small");
        const rotulo = rotuloDaCategoria(mov);
        detalhe.textContent = rotulo ? `${Regras.formatarData(mov.data)} · ${rotulo}` : Regras.formatarData(mov.data);
        info.append(nome, detalhe);

        const valor = document.createElement("span");
        valor.className = "relatorio-maior-valor";
        valor.textContent = `- ${exibirValor(mov.valor)}`;

        li.append(info, valor);
        return li;
    });
    relatorioMaioresEl.replaceChildren(...itens);
    relatorioMaioresEl.hidden = itens.length === 0;
    relatorioMaioresVazioEl.hidden = itens.length > 0;
}

// "Contas em atraso": vencidas e ainda não pagas, a mais antiga primeiro
function desenharContasAtrasadas(relatorio) {
    const itens = relatorio.contasAtrasadas.map((mov) => {
        const li = document.createElement("li");
        li.className = "relatorio-maior atrasada";

        const info = document.createElement("span");
        info.className = "relatorio-maior-info";
        const nome = document.createElement("span");
        nome.className = "relatorio-maior-nome";
        nome.textContent = mov.descricao;
        const detalhe = document.createElement("small");
        const dias = -Regras.diasEntre(hoje(), mov.data);
        const rotulo = rotuloDaCategoria(mov);
        detalhe.textContent = [`Venceu ${Regras.formatarData(mov.data)}`, dias === 1 ? "há 1 dia" : `há ${dias} dias`, rotulo]
            .filter(Boolean).join(" · ");
        info.append(nome, detalhe);

        const valor = document.createElement("span");
        valor.className = "relatorio-maior-valor";
        valor.textContent = exibirValor(mov.valor);

        li.append(info, valor);
        return li;
    });
    relatorioAtrasadasEl.replaceChildren(...itens);
    relatorioAtrasadasEl.hidden = itens.length === 0;
    relatorioAtrasadasVazioEl.hidden = itens.length > 0;
}

function celula(texto, classe) {
    const td = document.createElement("td");
    td.textContent = texto;
    if (classe) td.className = classe;
    return td;
}

// Tabela "Mês a mês": os mesmos números dos gráficos
function desenharTabela(relatorio) {
    const comSinal = (numero) => `${numero > 0 && valoresVisiveis ? "+" : ""}${exibirValor(numero)}`;

    tabelaCorpoEl.replaceChildren(...relatorio.meses.map((mes) => {
        const tr = document.createElement("tr");
        if (mes.situacao !== SITUACAO_MES.PASSADO) tr.classList.add("previsto");

        const th = document.createElement("th");
        th.scope = "row";
        th.textContent = Regras.formatarMes(mes.mes);
        if (mes.situacao !== SITUACAO_MES.PASSADO) {
            const selo = document.createElement("span");
            selo.className = "selo-futura";
            selo.textContent = mes.situacao === SITUACAO_MES.ATUAL ? "Atual" : "Previsto";
            th.append(" ", selo);
        }

        tr.append(
            th,
            celula(exibirValor(mes.entradas), "valor-entrada"),
            celula(exibirValor(mes.saidas), "valor-saida"),
            celula(exibirValor(mes.saidasAPagar), mes.saidasAtrasadas > 0 ? "valor-atrasada" : ""),
            celula(comSinal(mes.resultado), mes.resultado < 0 ? "valor-negativo" : ""),
            celula(exibirValor(mes.saldoFinal), mes.saldoFinal < 0 ? "valor-negativo" : ""),
            celula(String(mes.quantidade))
        );
        return tr;
    }));

    const { totais, contagem } = relatorio;
    const total = document.createElement("tr");
    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = "Total";
    total.append(
        th,
        celula(exibirValor(totais.entradas), "valor-entrada"),
        celula(exibirValor(totais.saidas), "valor-saida"),
        celula(exibirValor(totais.saidasAPagar), totais.saidasAtrasadas > 0 ? "valor-atrasada" : ""),
        celula(comSinal(totais.resultado), totais.resultado < 0 ? "valor-negativo" : ""),
        celula(exibirValor(totais.saldoFinal), totais.saldoFinal < 0 ? "valor-negativo" : ""),
        celula(String(contagem.movimentacoes))
    );
    tabelaRodapeEl.replaceChildren(total);
}

// Planilha com a tabela "Mês a mês" (o caractere invisível BOM, "\uFEFF", faz o Excel reconhecer os acentos)
function baixarRelatorioCSV() {
    if (!relatorioAtual || relatorioAtual.vazio) return;
    baixarArquivo(
        `\uFEFF${Relatorios.montarCSV(relatorioAtual)}`,
        `cashflow-relatorio-${Regras.nomeArquivoPeriodo(relatorioAtual.periodo)}.csv`,
        "text/csv;charset=utf-8"
    );
    mostrarAviso("Planilha do relatório baixada.");
}

// ---------- #21 Exportar dados (por período, com opção de remover) ----------

function abrirExportar() {
    fecharMenuDados();

    salvarNotaAberta();
    if (movimentacoes.length === 0 && eventos.length === 0 && notas.length === 0) {
        mostrarAviso("Não há movimentações, eventos da agenda nem notas para exportar.", "erro");
        return;
    }

    // Os meses e anos oferecidos vêm das movimentações e dos eventos
    const tudo = [...movimentacoes, ...eventos];
    seletorExportar.definirOpcoes({
        meses: Regras.listarMeses(tudo).reverse(),
        anos: Regras.listarAnos(tudo)
    });
    seletorExportar.definirEscolha({ tipo: TIPO_PERIODO.TUDO });
    exportarRemoverEl.checked = false;
    exportarAjusteEl.checked = true;
    exportarAgendaEl.checked = true;
    exportarNotasEl.checked = true;
    atualizarPreviaExportar();
    dialogoExportarEl.showModal();
}

// O período escolhido, para movimentações e eventos juntos. Sem nenhum dos dois (só notas,
// que não têm data), "Tudo" vira o mês de hoje, em vez de um erro.
function resolverPeriodoDosDados(escolha, comData) {
    if (escolha.tipo === TIPO_PERIODO.TUDO && comData.length === 0) return { inicio: mesDeHoje(), fim: mesDeHoje() };
    return Regras.resolverPeriodo(escolha, comData, hoje());
}

// O que vai ser exportado com a escolha atual: { periodo, lista, eventos, comAgenda, comNotas, erro? }
function lerExportacao() {
    const escolha = seletorExportar.lerEscolha();
    const periodo = resolverPeriodoDosDados(escolha, [...movimentacoes, ...eventos]);
    if (periodo.erro) return { erro: periodo.erro };
    const eventosDoPeriodo = Agenda.filtrarPorPeriodo(eventos, periodo);
    return {
        escolha,
        periodo,
        lista: Regras.filtrarPorPeriodo(movimentacoes, periodo),
        eventos: eventosDoPeriodo,
        comAgenda: exportarAgendaEl.checked && eventosDoPeriodo.length > 0,
        comNotas: exportarNotasEl.checked && notas.length > 0,
        tudo: escolha.tipo === TIPO_PERIODO.TUDO
    };
}

function textoEventos(quantidade) {
    return textoQuantidade(quantidade, "evento da agenda", "eventos da agenda");
}

function textoNotas(quantidade) {
    return textoQuantidade(quantidade, "nota", "notas");
}

function textoLimites(quantidade) {
    return textoQuantidade(quantidade, "limite por categoria", "limites por categoria");
}

function atualizarPreviaExportar() {
    const exportacao = lerExportacao();
    seletorExportar.mostrarErro(exportacao.erro);
    exportarErroEl.hidden = true;
    if (exportacao.erro) {
        exportarPreviaEl.textContent = "";
        btnConfirmarExportarEl.disabled = true;
        return;
    }

    const { periodo, lista, eventos: eventosDoPeriodo, comAgenda, comNotas, tudo } = exportacao;
    const descricao = tudo ? "Todos os dados" : Regras.descreverPeriodo(periodo);

    // Agenda: a opção só aparece se há eventos no período
    exportarAgendaGrupoEl.hidden = eventosDoPeriodo.length === 0;
    exportarAgendaTextoEl.textContent = `${textoEventos(eventosDoPeriodo.length)} nesse período, no mesmo arquivo. `
        + "Os eventos não são removidos da agenda.";
    exportarNotasGrupoEl.hidden = notas.length === 0;
    exportarNotasTextoEl.textContent = `${textoNotas(notas.length)}, no mesmo arquivo. `
        + "Notas não têm data: vão todas, em qualquer período.";

    if (lista.length === 0 && !comAgenda && !comNotas) {
        exportarPreviaEl.textContent = eventosDoPeriodo.length || notas.length
            ? "Nenhuma movimentação para exportar. Marque a agenda ou as notas para exportar só elas."
            : `Nada para exportar em ${descricao}.`;
        btnConfirmarExportarEl.disabled = true;
        exportarRemoverEl.disabled = true;
        exportarRemoverEl.checked = false;
        exportarRemoverOpcoesEl.hidden = true;
        btnConfirmarExportarEl.textContent = "Exportar";
        return;
    }

    const { entradas, saidas, saldo } = Regras.calcularResumo(lista);
    const limites = Regras.listarLimites(categorias);
    const linhas = [criarLinhaDeTexto([
        descricao,
        textoQuantidade(lista.length),
        ...(comAgenda ? [textoEventos(eventosDoPeriodo.length)] : []),
        ...(comNotas ? [textoNotas(notas.length)] : []),
        ...(limites.length ? [textoLimites(limites.length)] : [])
    ])];
    if (lista.length > 0) {
        linhas.push(criarLinhaDeTexto([
            `Entradas: ${exibirValor(entradas)}`,
            `Saídas: ${exibirValor(saidas)}`,
            `Resultado: ${saldo > 0 && valoresVisiveis ? "+" : ""}${exibirValor(saldo)}`
        ]));
    }
    exportarPreviaEl.replaceChildren(...linhas);
    btnConfirmarExportarEl.disabled = false;

    // Remover: só movimentações, e só de períodos que já terminaram
    const erroRemocao = lista.length === 0
        ? "Não há movimentações nesse período para remover."
        : Regras.validarRemocaoDoPeriodo(periodo, hoje());
    exportarRemoverEl.disabled = Boolean(erroRemocao);
    if (erroRemocao) exportarRemoverEl.checked = false;
    const usado = Armazenamento.tamanhoDasMovimentacoes();
    exportarEspacoEl.textContent = erroRemocao
        || `Libera cerca de ${textoTamanho(JSON.stringify(lista).length)} dos ${textoTamanho(usado)} que o CashFlow usa no navegador `
        + `(o limite é de uns ${textoTamanho(Armazenamento.LIMITE_APROXIMADO)}). Para trazer de volta, importe o arquivo.`;

    const remover = exportarRemoverEl.checked;
    exportarRemoverOpcoesEl.hidden = !remover;
    btnConfirmarExportarEl.textContent = remover ? "Exportar e remover" : "Exportar";
    if (!remover) return;

    // Ajuste de saldo: guarda o resultado do período para o saldo não mudar
    const ajuste = Regras.criarAjusteDeSaldo(lista, periodo, 0);
    exportarAjusteEl.disabled = !ajuste.movimentacao;
    exportarAlertaEl.hidden = true;

    if (ajuste.erro) {
        exportarAjusteTextoEl.textContent = ajuste.erro;
        exportarAjusteEl.checked = false;
    } else if (!ajuste.movimentacao) {
        exportarAjusteTextoEl.textContent = "O resultado do período é zero: o saldo não muda, não precisa de ajuste.";
    } else {
        const mov = ajuste.movimentacao;
        const sinal = mov.tipo === TIPO.ENTRADA ? "+" : "-";
        exportarAjusteTextoEl.textContent = `Cria "${mov.descricao}" (categoria "${Regras.CATEGORIA_AJUSTE}") `
            + `com ${valoresVisiveis ? sinal : ""}${exibirValor(mov.valor)} em ${Regras.formatarData(mov.data)}, `
            + `no lugar das ${textoQuantidade(lista.length)}.`;
    }

    if (ajuste.movimentacao && !exportarAjusteEl.checked) {
        exportarAlertaEl.textContent = `Sem o ajuste, o saldo de hoje muda em ${saldo > 0 && valoresVisiveis ? "-" : ""}`
            + `${exibirValor(Math.abs(saldo))}, porque essas movimentações saem da conta. `
            + "Os relatórios também deixam de mostrar esse período.";
        exportarAlertaEl.hidden = false;
    }
}

async function confirmarExportar(evento) {
    evento.preventDefault();
    const exportacao = lerExportacao();
    if (exportacao.erro || (exportacao.lista.length === 0 && !exportacao.comAgenda && !exportacao.comNotas)) return;

    const { periodo, lista, eventos: eventosDoPeriodo, comAgenda, comNotas, tudo } = exportacao;
    const remover = exportarRemoverEl.checked && !exportarRemoverEl.disabled;
    const comAjuste = remover && exportarAjusteEl.checked && !exportarAjusteEl.disabled;
    const descricao = tudo ? "todos os dados" : Regras.descreverPeriodo(periodo);

    // Confere o ajuste antes de baixar, para não gerar o arquivo e depois falhar
    const agora = Date.now();
    const ajuste = comAjuste ? Regras.criarAjusteDeSaldo(lista, periodo, agora) : { movimentacao: null };
    if (ajuste.erro) {
        exportarErroEl.textContent = ajuste.erro;
        exportarErroEl.hidden = false;
        return;
    }

    const nome = tudo
        ? `cashflow-dados-${hoje()}.json`
        : `cashflow-dados-${Regras.nomeArquivoPeriodo(periodo)}.json`;
    const conteudo = Regras.montarExportacao(lista, new Date(agora).toISOString(), periodo,
        comAgenda ? eventosDoPeriodo : null, comNotas ? notas : null, Regras.listarLimites(categorias));
    baixarArquivo(JSON.stringify(conteudo, null, 2), nome, "application/json");

    // Só conta como backup a exportação completa: todo o período, com a agenda e as notas
    if (tudo && (comAgenda || eventos.length === 0) && (comNotas || notas.length === 0)) {
        mudarRegistroDeBackup({ ultimo: hoje(), adiadoAte: "" });
    }

    const exportado = [
        ...(lista.length ? [textoQuantidade(lista.length)] : []),
        ...(comAgenda ? [textoEventos(eventosDoPeriodo.length)] : []),
        ...(comNotas ? [textoNotas(notas.length)] : [])
    ].join(", ");

    if (!remover) {
        dialogoExportarEl.close();
        mostrarAviso(`Exportado: ${exportado} (${descricao}).`);
        return;
    }

    const confirmou = await confirmar({
        tipo: TIPO_CONFIRMACAO.PERIGO,
        titulo: "Remover as movimentações exportadas?",
        texto: `O arquivo "${nome}" foi gerado. Confira se ele está na sua pasta de downloads antes de remover.`,
        resumo: [
            [descricao, textoQuantidade(lista.length)],
            [ajuste.movimentacao
                ? `O saldo continua igual: entra o ajuste "${ajuste.movimentacao.descricao}"`
                : "Sem ajuste de saldo"],
            ...(comAgenda ? [["Os eventos da agenda continuam na agenda"]] : [])
        ],
        alerta: ajuste.movimentacao
            ? ""
            : "O saldo de hoje vai mudar, porque essas movimentações saem da conta.",
        dica: "Para trazer de volta depois, use \"Importar dados\" com esse arquivo.",
        botao: "Remover do CashFlow",
        cancelar: "Manter tudo"
    });
    if (!confirmou) {
        dialogoExportarEl.close();
        mostrarAviso("Arquivo exportado. Nada foi removido.");
        return;
    }

    const antes = fotografarDados();
    const { restantes } = Regras.removerPeriodo(movimentacoes, periodo);
    const novaLista = ajuste.movimentacao ? [...restantes, ajuste.movimentacao] : restantes;
    if (!Armazenamento.salvarMovimentacoes(novaLista)) {
        exportarErroEl.textContent = "Não foi possível salvar. As movimentações continuam no CashFlow.";
        exportarErroEl.hidden = false;
        return;
    }

    const removidos = new Set(lista.map((mov) => mov.id));
    movimentacoes = novaLista;
    if (idEmEdicao !== null && removidos.has(idEmEdicao)) sairModoEdicao();
    selecionadas.clear();
    dialogoExportarEl.close();
    atualizarTela();
    mostrarAvisoComDesfazer(`${textoQuantidade(lista.length)} ${lista.length === 1 ? "exportada e removida" : "exportadas e removidas"}.`, antes);
}

// ---------- #21 Importar dados (por período, incorporando ou substituindo) ----------

async function abrirImportar() {
    fecharMenuDados();

    const arquivo = arquivoImportarEl.files[0];
    arquivoImportarEl.value = ""; // permite escolher o mesmo arquivo de novo depois
    if (!arquivo) return;

    let conteudo;
    try {
        conteudo = JSON.parse(await arquivo.text());
    } catch {
        mostrarAviso("Esse arquivo não é um JSON válido.", "erro");
        return;
    }

    const agora = Date.now();
    const resultado = Regras.lerMovimentacoesImportadas(conteudo, (indice) => agora + indice, hoje());
    if (resultado.erro) {
        mostrarAviso(resultado.erro, "erro");
        return;
    }
    const agendaDoArquivo = Agenda.lerEventosDoArquivo(conteudo);
    const notasDoArquivo = Notas.lerNotasDoArquivo(conteudo);
    if (resultado.lista.length === 0 && agendaDoArquivo.eventos.length === 0 && notasDoArquivo.notas.length === 0) {
        mostrarAviso("Nenhuma movimentação, evento ou nota válida encontrada no arquivo.", "erro");
        return;
    }

    importacao = {
        nome: arquivo.name,
        lista: resultado.lista,
        ignoradas: resultado.ignoradas,
        periodoDoArquivo: resultado.periodo,
        eventos: agendaDoArquivo.eventos,
        eventosIgnorados: agendaDoArquivo.ignorados,
        notas: notasDoArquivo.notas,
        notasIgnoradas: notasDoArquivo.ignoradas,
        limites: Regras.lerLimitesDoArquivo(conteudo)
    };

    const tudo = [...importacao.lista, ...importacao.eventos];
    const partes = [arquivo.name, textoQuantidade(importacao.lista.length)];
    if (importacao.eventos.length) partes.push(textoEventos(importacao.eventos.length));
    if (importacao.notas.length) partes.push(textoNotas(importacao.notas.length));
    if (importacao.limites.length) partes.push(textoLimites(importacao.limites.length));
    if (tudo.length) partes.push(Regras.descreverPeriodo(Regras.limitesDosMeses(tudo)));
    if (resultado.origem === "agenda") partes.push("da Agenda de Pagamentos: as despesas entram como saídas");
    const invalidos = importacao.ignoradas + importacao.eventosIgnorados + importacao.notasIgnoradas;
    if (invalidos > 0) partes.push(`${invalidos} ${invalidos === 1 ? "item inválido ignorado" : "itens inválidos ignorados"}`);
    importarArquivoEl.replaceChildren(criarLinhaDeTexto(partes));

    seletorImportar.definirOpcoes({
        meses: Regras.listarMeses(tudo).reverse(),
        anos: Regras.listarAnos(tudo)
    });
    seletorImportar.definirEscolha({ tipo: TIPO_PERIODO.TUDO });
    formImportarEl.querySelector('input[name="modo-importar"][value="incorporar"]').checked = true;
    formImportarEl.querySelectorAll('input[name="conflito-importar"]').forEach((radio) => {
        radio.checked = false;
    });
    importarAgendaEl.checked = true;
    importarNotasEl.checked = true;
    importarErroEl.hidden = true;

    atualizarPreviaImportar();
    dialogoImportarEl.showModal();
}

// O que vai ser importado com as escolhas atuais do diálogo
function lerImportacao() {
    const periodo = resolverPeriodoDosDados(seletorImportar.lerEscolha(), [...importacao.lista, ...importacao.eventos]);
    if (periodo.erro) return { erro: periodo.erro };

    const modo = formImportarEl.querySelector('input[name="modo-importar"]:checked').value;
    const conflitoMarcado = formImportarEl.querySelector('input[name="conflito-importar"]:checked');
    const eventosDoPeriodo = Agenda.filtrarPorPeriodo(importacao.eventos, periodo);
    return {
        periodo,
        modo,
        escolhidas: Regras.filtrarPorPeriodo(importacao.lista, periodo),
        eventosDoPeriodo,
        // Os eventos entram se a opção "Importar os eventos da agenda" estiver marcada
        eventosEscolhidos: importarAgendaEl.checked ? eventosDoPeriodo : [],
        // Notas não têm data: entram todas, se a opção estiver marcada
        notasEscolhidas: importarNotasEl.checked ? importacao.notas : [],
        conflito: conflitoMarcado ? conflitoMarcado.value : null
    };
}

// O que acontece com a agenda: linhas da prévia, se algo muda e os conflitos
function previaDaAgenda({ periodo, modo, eventosEscolhidos }) {
    if (eventosEscolhidos.length === 0) return { linhas: [], muda: false, conflitos: [] };
    const descricao = Regras.descreverPeriodo(periodo);

    if (modo === MODO_IMPORTACAO.SUBSTITUIR_PERIODO) {
        const meus = Agenda.filtrarPorPeriodo(eventos, periodo).length;
        return {
            linhas: [criarLinhaDeTexto([`Agenda: entram ${textoQuantidade(eventosEscolhidos.length, "evento", "eventos")} do arquivo`,
                `saem os seus ${meus} desse período`])],
            muda: true,
            conflitos: []
        };
    }
    if (modo === MODO_IMPORTACAO.SUBSTITUIR_TUDO) {
        return {
            linhas: [criarLinhaDeTexto([`Agenda: fica só com os ${textoQuantidade(eventosEscolhidos.length, "evento", "eventos")} do arquivo (${descricao})`,
                `saem os ${eventos.length} atuais`])],
            muda: true,
            conflitos: []
        };
    }
    const { novos, iguais, conflitos } = Agenda.compararImportacao(eventos, eventosEscolhidos);
    return {
        linhas: [criarLinhaDeTexto([
            `Agenda: ${novos.length} ${novos.length === 1 ? "evento novo" : "eventos novos"}`,
            `${iguais.length} já ${iguais.length === 1 ? "está" : "estão"} na agenda`,
            `${conflitos.length} em conflito`
        ])],
        muda: novos.length > 0 || conflitos.length > 0,
        conflitos
    };
}

// O que acontece com as notas. Só "Substituir todos os meus dados" apaga as atuais; nos outros
// modos elas não mudam (uma nota diferente com o mesmo código entra como cópia).
function previaDasNotas({ modo, notasEscolhidas }) {
    if (notasEscolhidas.length === 0) return { linhas: [], muda: false };
    if (modo === MODO_IMPORTACAO.SUBSTITUIR_TUDO) {
        return {
            linhas: [criarLinhaDeTexto([`Notas: fica só com ${textoNotas(notasEscolhidas.length)} do arquivo`,
                `${notas.length === 1 ? "sai a" : "saem as"} ${textoQuantidade(notas.length, "atual", "atuais")}`])],
            muda: true
        };
    }
    const { novas, iguais, diferentes } = Notas.compararImportacao(notas, notasEscolhidas);
    return {
        linhas: [criarLinhaDeTexto([
            `Notas: ${novas.length} ${novas.length === 1 ? "nova" : "novas"}`,
            `${iguais.length} já ${iguais.length === 1 ? "existe" : "existem"}`,
            ...(diferentes.length ? [`${diferentes.length} com outro conteúdo (${diferentes.length === 1 ? "entra" : "entram"} como cópia)`] : [])
        ])],
        muda: novas.length > 0 || diferentes.length > 0
    };
}

// Limites por categoria: acompanham o arquivo em qualquer período
function importarLimitesDoArquivo(modo) {
    return Regras.importarLimites(categorias, importacao.limites,
        modo === MODO_IMPORTACAO.SUBSTITUIR_TUDO && importacao.limites.length > 0);
}

function previaDosLimites({ modo }) {
    const { novos, mantidos, mudou } = importarLimitesDoArquivo(modo);
    if (!mudou && !mantidos) return { linhas: [], muda: false };
    return {
        linhas: [criarLinhaDeTexto(modo === MODO_IMPORTACAO.SUBSTITUIR_TUDO
            ? [`Limites: ${novos === 1 ? "fica só o" : `ficam só os ${novos}`} do arquivo`]
            : [
                `Limites: ${novos} ${novos === 1 ? "novo" : "novos"}`,
                ...(mantidos ? [`${mantidos} com outro valor (${mantidos === 1 ? "fica o seu" : "ficam os seus"})`] : [])
            ])],
        muda: mudou
    };
}

function atualizarPreviaImportar() {
    if (!importacao) return;

    const leitura = lerImportacao();
    seletorImportar.mostrarErro(leitura.erro);
    importarConflitosEl.hidden = true;
    importarAlertaEl.hidden = true;
    if (leitura.erro) {
        importarPreviaEl.textContent = "";
        btnConfirmarImportarEl.disabled = true;
        return;
    }

    const { periodo, modo, escolhidas, eventosDoPeriodo, conflito } = leitura;
    const descricao = Regras.descreverPeriodo(periodo);
    const minhasNoPeriodo = Regras.filtrarPorPeriodo(movimentacoes, periodo).length;

    // Opção da agenda: só aparece se o arquivo tem eventos
    importarAgendaGrupoEl.hidden = importacao.eventos.length === 0;
    importarAgendaTextoEl.textContent = eventosDoPeriodo.length
        ? `${textoEventos(eventosDoPeriodo.length)} nesse período. Seguem o mesmo modo escolhido acima.`
        : "O arquivo não tem eventos nesse período.";
    importarNotasGrupoEl.hidden = importacao.notas.length === 0;
    importarNotasTextoEl.textContent = `${textoNotas(importacao.notas.length)} no arquivo. `
        + `As suas notas atuais ${modo === MODO_IMPORTACAO.SUBSTITUIR_TUDO ? "são apagadas" : "não mudam"}.`;

    importarModoPeriodoTextoEl.textContent = `Apaga as suas ${textoQuantidade(minhasNoPeriodo)} desse período `
        + `(${descricao}) e coloca as do arquivo. O resto fica igual.`;
    importarModoTudoTextoEl.textContent = movimentacoes.length
        ? `Apaga as ${textoQuantidade(movimentacoes.length)} do CashFlow e fica só com o arquivo.`
        : "O CashFlow está vazio: fica só com o arquivo.";

    // Agenda e notas, que acompanham as movimentações
    const agenda = previaDaAgenda(leitura);
    const previaNotas = previaDasNotas(leitura);
    const previaLimites = previaDosLimites(leitura);
    const linhasExtras = [...agenda.linhas, ...previaNotas.linhas, ...previaLimites.linhas];
    const extrasMudam = agenda.muda || previaNotas.muda || previaLimites.muda;

    if (escolhidas.length === 0) {
        if (linhasExtras.length === 0) {
            importarPreviaEl.textContent = `O arquivo não tem movimentações em ${descricao}.`;
            btnConfirmarImportarEl.disabled = true;
            return;
        }
        // Só a agenda ou as notas: as movimentações atuais não mudam
        importarPreviaEl.replaceChildren(
            criarLinhaDeTexto(["Nenhuma movimentação para importar (as suas não mudam)"]),
            ...linhasExtras
        );
        if (agenda.conflitos.length) mostrarConflitos([], agenda.conflitos);
        btnConfirmarImportarEl.disabled = !extrasMudam || (agenda.conflitos.length > 0 && !conflito);
        return;
    }

    if (modo === MODO_IMPORTACAO.SUBSTITUIR_PERIODO) {
        importarPreviaEl.replaceChildren(
            criarLinhaDeTexto([descricao, `entram ${textoQuantidade(escolhidas.length)} do arquivo`]),
            criarLinhaDeTexto([`saem as suas ${textoQuantidade(minhasNoPeriodo)} desse período`]),
            ...linhasExtras
        );
        btnConfirmarImportarEl.disabled = false;
        return;
    }

    if (modo === MODO_IMPORTACAO.SUBSTITUIR_TUDO) {
        importarPreviaEl.replaceChildren(
            criarLinhaDeTexto([`Fica só com as ${textoQuantidade(escolhidas.length)} do arquivo (${descricao})`]),
            criarLinhaDeTexto([`saem todas as ${textoQuantidade(movimentacoes.length)} atuais`]),
            ...linhasExtras
        );
        btnConfirmarImportarEl.disabled = false;
        return;
    }

    // Incorporar
    const { novas, iguais, conflitos } = Regras.compararImportacao(movimentacoes, escolhidas);
    const desfeitos = Regras.ajustesDesfeitos(movimentacoes, importacao.periodoDoArquivo, periodo);
    const sobrepostos = Regras.ajustesSobrepostos(movimentacoes, periodo, desfeitos);

    const linhas = [
        criarLinhaDeTexto([`${descricao}: ${textoQuantidade(escolhidas.length)} no arquivo`]),
        criarLinhaDeTexto([
            `${novas.length} ${novas.length === 1 ? "nova" : "novas"}`,
            `${iguais.length} já ${iguais.length === 1 ? "está" : "estão"} no CashFlow`,
            `${conflitos.length} em conflito`
        ])
    ];
    desfeitos.forEach((mov) => {
        linhas.push(criarLinhaDeTexto([`O ajuste "${mov.descricao}" sai, porque as movimentações originais voltam`]));
    });
    importarPreviaEl.replaceChildren(...linhas, ...linhasExtras);

    if (sobrepostos.length > 0) {
        const nomes = sobrepostos.map((mov) => `"${mov.descricao}"`).join(", ");
        importarAlertaEl.textContent = `Atenção: o CashFlow tem o ajuste de saldo ${nomes} nesse período. `
            + "Importar essas movimentações pode contar os mesmos valores duas vezes. "
            + "Para desfazer um ajuste, importe o arquivo inteiro daquela exportação.";
        importarAlertaEl.hidden = false;
    }

    const totalConflitos = conflitos.length + agenda.conflitos.length;
    if (totalConflitos > 0) mostrarConflitos(conflitos, agenda.conflitos);

    const nadaMuda = novas.length === 0 && conflitos.length === 0 && desfeitos.length === 0 && !extrasMudam;
    if (nadaMuda) {
        importarPreviaEl.append(criarLinhaDeTexto(["Nada novo: tudo isso já está no CashFlow."]));
    }
    btnConfirmarImportarEl.disabled = nadaMuda || (totalConflitos > 0 && !conflito);
}

// Lista o que está em conflito: "Mercado (12/10/2025): valor R$ 450,00 → R$ 460,00"
// e, da agenda, "Dentista (09/12/2026): classificação comum → urgente"
function mostrarConflitos(conflitos, conflitosAgenda = []) {
    const NOMES_CAMPOS = {
        tipo: "tipo", valor: "valor", data: "data", descricao: "descrição", categoria: "categoria", subcategoria: "subcategoria",
        pago: "situação", titulo: "título", prioridade: "classificação", concluido: "situação"
    };
    const formatar = (campo, valor) => {
        if (campo === "pago") return valor === true ? "paga" : (valor === false ? "em aberto" : "(vazio)");
        if (campo === "valor") return exibirValor(valor);
        if (campo === "data") return Regras.formatarData(valor);
        if (campo === "tipo") return valor === TIPO.ENTRADA ? "entrada" : "saída";
        if (campo === "prioridade") return Agenda.NOME_PRIORIDADE[valor]?.toLowerCase() || valor;
        if (campo === "concluido") return valor ? "concluído" : "pendente";
        return valor || "(vazio)";
    };
    const criarItem = (nomeTexto, diferencas) => {
        const li = document.createElement("li");
        const nome = document.createElement("strong");
        nome.textContent = nomeTexto;
        li.append(nome, ` ${diferencas
            .map(({ campo, atual: minha, arquivo }) => `${NOMES_CAMPOS[campo]}: ${formatar(campo, minha)} → ${formatar(campo, arquivo)}`)
            .join("; ")}`);
        return li;
    };

    const partes = [];
    if (conflitos.length) {
        partes.push(conflitos.length === 1 ? "1 movimentação" : `${conflitos.length} movimentações`);
    }
    if (conflitosAgenda.length) {
        partes.push(conflitosAgenda.length === 1 ? "1 evento da agenda" : `${conflitosAgenda.length} eventos da agenda`);
    }
    const total = conflitos.length + conflitosAgenda.length;
    importarConflitosTextoEl.textContent = `${partes.join(" e ")} do arquivo já ${total === 1 ? "existe" : "existem"} `
        + "no CashFlow com dados diferentes:";

    const todos = [
        ...conflitos.map(({ atual, importada }) => (
            () => criarItem(`${atual.descricao} (${Regras.formatarData(atual.data)})`, Regras.diferencasDeConteudo(atual, importada))
        )),
        ...conflitosAgenda.map(({ atual, importado }) => (
            () => criarItem(`Evento "${atual.titulo}" (${Regras.formatarData(atual.data)})`, Agenda.diferencasDeConteudo(atual, importado))
        ))
    ];
    const itens = todos.slice(0, MAX_CONFLITOS_MOSTRADOS).map((criar) => criar());
    if (todos.length > MAX_CONFLITOS_MOSTRADOS) {
        const resto = document.createElement("li");
        resto.textContent = `e mais ${todos.length - MAX_CONFLITOS_MOSTRADOS}...`;
        itens.push(resto);
    }
    importarConflitosListaEl.replaceChildren(...itens);
    importarConflitosEl.hidden = false;
}

async function confirmarImportar(evento) {
    evento.preventDefault();
    if (!importacao) return;

    const leitura = lerImportacao();
    if (leitura.erro || (leitura.escolhidas.length === 0 && leitura.eventosEscolhidos.length === 0
        && leitura.notasEscolhidas.length === 0 && !importarLimitesDoArquivo(leitura.modo).mudou)) return;
    const { periodo, modo, escolhidas, eventosEscolhidos, notasEscolhidas, conflito } = leitura;

    // A nota aberta é gravada e fechada antes: a importação trabalha com a lista inteira
    if (!fecharNota()) return;
    // Sem movimentações no período escolhido, as movimentações atuais não mudam (só a agenda)
    const comMovimentacoes = escolhidas.length > 0;
    const comAgenda = eventosEscolhidos.length > 0;
    const comNotas = notasEscolhidas.length > 0;

    const apagaMovimentacoes = comMovimentacoes && modo === MODO_IMPORTACAO.SUBSTITUIR_TUDO && movimentacoes.length > 0;
    const apagaAgenda = comAgenda && modo === MODO_IMPORTACAO.SUBSTITUIR_TUDO && eventos.length > 0;
    const apagaNotas = comNotas && modo === MODO_IMPORTACAO.SUBSTITUIR_TUDO && notas.length > 0;
    if (apagaMovimentacoes || apagaAgenda || apagaNotas) {
        const confirmou = await confirmar({
            tipo: TIPO_CONFIRMACAO.PERIGO,
            titulo: "Substituir todos os seus dados?",
            texto: "O que está em \"Saem\" é apagado e fica só o que vem do arquivo.",
            resumo: [
                [
                    "Saem",
                    ...(apagaMovimentacoes ? [textoQuantidade(movimentacoes.length)] : []),
                    ...(apagaAgenda ? [textoEventos(eventos.length)] : []),
                    ...(apagaNotas ? [textoNotas(notas.length)] : [])
                ],
                [
                    "Entram",
                    ...(comMovimentacoes ? [textoQuantidade(escolhidas.length)] : []),
                    ...(comAgenda ? [textoEventos(eventosEscolhidos.length)] : []),
                    ...(comNotas ? [textoNotas(notasEscolhidas.length)] : [])
                ]
            ],
            alerta: ALERTA_EXCLUSAO,
            dica: "Se quiser manter o que já tem e só acrescentar o que é novo, escolha \"Incorporar aos meus dados\".",
            botao: "Substituir tudo"
        });
        if (!confirmou) return;
    }

    const antes = fotografarDados();
    const agora = Date.now();
    const opcoes = {
        modo,
        periodo,
        periodoDoArquivo: importacao.periodoDoArquivo,
        usarArquivoNosConflitos: conflito === "arquivo",
        gerarId: (indice) => agora + indice
    };

    const comparacao = comMovimentacoes && modo === MODO_IMPORTACAO.INCORPORAR
        ? Regras.compararImportacao(movimentacoes, escolhidas)
        : null;
    const resultado = comMovimentacoes ? Regras.aplicarImportacao(movimentacoes, escolhidas, opcoes) : null;
    const comparacaoAgenda = comAgenda && modo === MODO_IMPORTACAO.INCORPORAR
        ? Agenda.compararImportacao(eventos, eventosEscolhidos)
        : null;
    const resultadoAgenda = comAgenda
        ? Agenda.aplicarImportacao(eventos, eventosEscolhidos, { ...opcoes, gerarId: (indice) => agora + escolhidas.length + indice })
        : null;

    const resultadoNotas = comNotas
        ? Notas.aplicarImportacao(notas, notasEscolhidas, { substituirTudo: modo === MODO_IMPORTACAO.SUBSTITUIR_TUDO, agora })
        : null;

    const resultadoLimites = importarLimitesDoArquivo(modo);

    if ((resultado && !Armazenamento.salvarMovimentacoes(resultado.lista))
        || (resultadoAgenda && !Armazenamento.salvarEventos(resultadoAgenda.lista))
        || (resultadoNotas && !Armazenamento.salvarNotas(resultadoNotas.lista))
        || (resultadoLimites.mudou && !Armazenamento.salvarCategorias(resultadoLimites.categorias))) {
        // Pode ter faltado espaço no meio: volta tudo ao que era, para não importar pela metade
        Armazenamento.salvarMovimentacoes(movimentacoes);
        Armazenamento.salvarEventos(eventos);
        Armazenamento.salvarNotas(notas);
        Armazenamento.salvarCategorias(categorias);
        importarErroEl.textContent = "Não foi possível salvar os dados importados.";
        importarErroEl.hidden = false;
        return;
    }

    if (resultado) {
        movimentacoes = resultado.lista;
        if (idEmEdicao !== null) sairModoEdicao();
        selecionadas.clear();
        resetarFiltros();
    }
    if (resultadoAgenda) eventos = resultadoAgenda.lista;
    if (resultadoNotas) notas = resultadoNotas.lista;
    categorias = resultadoLimites.categorias;
    dialogoImportarEl.close();
    atualizarTela();

    const mensagens = [];
    if (resultado) mensagens.push(mensagemImportacao(modo, resultado, comparacao));
    if (resultadoAgenda) mensagens.push(mensagemImportacaoAgenda(modo, resultadoAgenda, comparacaoAgenda));
    if (resultadoNotas) {
        const entraram = resultadoNotas.adicionadas + resultadoNotas.copias;
        mensagens.push(`Notas: ${textoQuantidade(entraram, "importada", "importadas")}.`);
    }
    if (resultadoLimites.mudou) mensagens.push(`Limites: ${textoQuantidade(resultadoLimites.novos, "importado", "importados")}.`);
    mostrarAvisoComDesfazer(mensagens.join(" "), antes);
}

// ---------- Configurações ----------

function ligado(id) {
    return Recursos.ligado(configuracoes, id);
}

// "Alimentação › Mercado", ou "" com as categorias desligadas
function rotuloDaCategoria(mov) {
    return ligado("categorias") ? Regras.rotuloCategoria(mov) : "";
}

// Primeira abertura: escolher uma das versões, com a Completa já marcada
function abrirBoasVindas() {
    boasVindasOpcoesEl.replaceChildren(...Recursos.PREDEFINICOES.map((item) => criarCartaoDaPredefinicao(item, false)));
    marcarBoasVindas("completo");
    dialogoBoasVindasEl.showModal();
    btnComecarEl.focus();
}

function marcarBoasVindas(id) {
    boasVindasOpcoesEl.querySelectorAll("[data-predefinicao]").forEach((cartao) => {
        cartao.setAttribute("aria-pressed", String(cartao.dataset.predefinicao === id));
    });
    const { ligados } = Recursos.PREDEFINICOES.find((item) => item.id === id);
    const extras = Recursos.LISTA.filter((recurso) => ligados.includes(recurso.id)).map((recurso) => recurso.nome);
    boasVindasIncluiEl.replaceChildren(criarLinhaDeTexto(["Saldo", "Contas a pagar", "Histórico", ...extras]));
}

function abrirConfiguracoes() {
    fecharMenuDados();
    desenharConfiguracoes();
    dialogoConfiguracoesEl.showModal();
}

// Grava e mostra na hora. Nenhum dado é apagado: só muda o que aparece.
function mudarConfiguracoes(novas) {
    const desligando = (id) => ligado(id) && !Recursos.ligado(novas, id);
    // A nota aberta é gravada antes de sumir; se não der, nada muda
    if (desligando("notas") && !fecharNota()) {
        desenharConfiguracoes();
        return;
    }
    const semCategorias = desligando("categorias");
    const semRepetir = desligando("repetir");
    if (desligando("calculadora")) {
        calculadoraPainelEl.hidden = true;
        btnCalculadoraEl.setAttribute("aria-expanded", "false");
    }

    configuracoes = novas;
    if (!Armazenamento.salvarConfiguracoes(novas)) {
        mostrarAviso("Não foi possível salvar. A mudança vale só até você fechar o app.", "erro");
    }

    if (semCategorias) {
        // Um filtro ou uma categoria escolhida não pode continuar valendo escondido.
        // Editando, a categoria da movimentação continua: ela não é perdida ao salvar.
        fecharGerenciador();
        filtroCategoriaEl.value = FILTRO_TODOS.CATEGORIA;
        atualizarOpcoesSubcategoria();
        if (idEmEdicao === null) {
            categoriaEl.value = "";
            subcategoriaEl.value = "";
        }
    }
    if (semRepetir) {
        repetirEl.checked = false;
        parcelarEl.checked = false;
        atualizarOpcoesRecorrencia();
        atualizarOpcaoPaga();
    }
    aplicarRecursos();
    if (!Recursos.abasDisponiveis(configuracoes).some((aba) => aba.id === visao)) {
        visao = VISAO.GERAL;
        eventosSelecionados = null;
        Graficos.esconderDica();
        reiniciarPaginacao();
    }
    atualizarTela();
    desenharConfiguracoes();
}

// O CSS esconde o que tem data-recurso="agenda" quando o <html> tem a classe "sem-agenda"
function aplicarRecursos() {
    Recursos.LISTA.forEach(({ id }) => document.documentElement.classList.toggle(`sem-${id}`, !ligado(id)));
    buscaEl.placeholder = ligado("categorias") ? "Buscar por descrição ou categoria" : "Buscar por descrição";
}

// O que continua guardado num recurso desligado: "12 eventos guardados"
function textoGuardado(id) {
    const quantidades = {
        agenda: () => [eventos.length, "evento guardado", "eventos guardados"],
        notas: () => [notas.length, "nota guardada", "notas guardadas"],
        categorias: () => [categorias.length, "categoria guardada", "categorias guardadas"],
        limites: () => [Regras.listarLimites(categorias).length, "limite guardado", "limites guardados"]
    };
    const [quantidade, um, varios] = quantidades[id]?.() || [0];
    return quantidade ? textoQuantidade(quantidade, um, varios) : "";
}

function desenharConfiguracoes() {
    const focado = document.activeElement?.dataset || {};
    const atual = Recursos.predefinicaoAtual(configuracoes);
    configAtualEl.textContent = atual ? atual.nome : "Personalizado";
    configPredefinicoesEl.replaceChildren(...Recursos.PREDEFINICOES.map((item) => criarCartaoDaPredefinicao(item, atual?.id === item.id)));
    configRecursosEl.replaceChildren(...Recursos.LISTA.map(criarLinhaDoRecurso));

    configTemaEl.value = temaAtual;
    configAbaEl.replaceChildren(...Recursos.abasDisponiveis(configuracoes).map((aba) => new Option(aba.nome, aba.id)));
    configAbaEl.value = Recursos.abaAoAbrir(configuracoes);
    configOcultarEl.checked = configuracoes.ocultarAoAbrir;

    // As listas foram refeitas: o foco do teclado volta para onde estava
    if (focado.predefinicao) {
        configPredefinicoesEl.querySelector(`[data-predefinicao="${focado.predefinicao}"]`)?.focus({ preventScroll: true });
    } else if (focado.id) {
        configRecursosEl.querySelector(`[data-id="${focado.id}"]`)?.focus({ preventScroll: true });
    }
}

function criarCartaoDaPredefinicao({ id, nome, descricao }, escolhida) {
    const cartao = document.createElement("button");
    cartao.type = "button";
    cartao.className = "config-predefinicao";
    cartao.dataset.predefinicao = id;
    cartao.setAttribute("aria-pressed", String(escolhida));
    const titulo = document.createElement("strong");
    titulo.textContent = nome;
    const texto = document.createElement("small");
    texto.textContent = descricao;
    cartao.append(titulo, texto);
    return cartao;
}

function criarLinhaDoRecurso({ id, nome, descricao, precisaDe }) {
    const li = document.createElement("li");
    const linha = document.createElement("label");
    linha.className = "config-linha";

    const texto = document.createElement("span");
    const detalhe = document.createElement("small");
    const guardado = ligado(id) ? "" : textoGuardado(id);
    detalhe.textContent = guardado ? `Desligado · ${guardado}` : descricao;
    if (precisaDe && !ligado(precisaDe)) detalhe.textContent += " · ligar também liga as Categorias";
    texto.append(nome, detalhe);

    const interruptor = document.createElement("input");
    interruptor.type = "checkbox";
    interruptor.className = "interruptor";
    interruptor.setAttribute("role", "switch");
    interruptor.dataset.id = id;
    interruptor.checked = ligado(id);

    linha.append(texto, interruptor);
    li.append(linha);
    return li;
}

// ---------- Importar extrato do banco ----------

async function abrirExtrato() {
    fecharMenuDados();
    const arquivo = arquivoExtratoEl.files[0];
    arquivoExtratoEl.value = ""; // permite escolher o mesmo arquivo de novo depois
    if (!arquivo) return;

    let lido;
    try {
        lido = Extrato.lerExtrato(Extrato.decodificar(await arquivo.arrayBuffer()));
    } catch (erro) {
        console.error("CashFlow: não foi possível ler o extrato.", erro);
        lido = { erro: "Não foi possível ler esse arquivo." };
    }
    if (lido.erro) {
        mostrarAviso(lido.erro, "erro");
        return;
    }

    const { SITUACAO } = Extrato;
    const comparados = Extrato.compararComApp(lido.itens, movimentacoes, lido.fatura);
    // O que já veio de outro extrato nem aparece na lista
    itensDoExtrato = comparados.filter((item) => item.situacao !== SITUACAO.IMPORTADA)
        .sort((a, b) => b.data.localeCompare(a.data));
    const jaImportadas = comparados.length - itensDoExtrato.length;

    categoriasDoExtrato = [{ categoria: "", subcategoria: "" }, ...categorias.flatMap((item) => [
        { categoria: item.nome, subcategoria: "" },
        ...item.subcategorias.map((sub) => ({ categoria: item.nome, subcategoria: sub.nome }))
    ])];

    const datas = comparados.map((item) => item.data).sort();
    extratoResumoEl.replaceChildren(criarLinhaDeTexto([
        arquivo.name,
        textoQuantidade(comparados.length),
        `${Regras.formatarData(datas[0])} a ${Regras.formatarData(datas[datas.length - 1])}`,
        ...(jaImportadas ? [`${jaImportadas} já ${jaImportadas === 1 ? "importada" : "importadas"} antes`] : []),
        ...(lido.ignoradas ? [textoQuantidade(lido.ignoradas, "linha não reconhecida", "linhas não reconhecidas")] : [])
    ]));
    extratoListaEl.replaceChildren(...itensDoExtrato.map(criarLinhaDoExtrato));
    extratoTodasGrupoEl.hidden = itensDoExtrato.length === 0;
    extratoListaEl.hidden = itensDoExtrato.length === 0;
    extratoErroEl.textContent = "Nada novo: todas as movimentações desse extrato já estão no CashFlow.";
    extratoErroEl.hidden = itensDoExtrato.length > 0;
    atualizarContagemDoExtrato();
    dialogoExtratoEl.showModal();
    extratoListaEl.scrollTop = 0;
}

function criarLinhaDoExtrato(item, indice) {
    const nova = item.situacao === Extrato.SITUACAO.NOVA;
    const li = document.createElement("li");
    li.className = "extrato-item";
    li.dataset.indice = indice;

    const caixa = document.createElement("input");
    caixa.type = "checkbox";
    caixa.className = "extrato-marcar";
    caixa.checked = nova;
    caixa.setAttribute("aria-label", `Importar ${item.descricao}, ${Regras.formatarData(item.data)}`);

    const descricao = document.createElement("input");
    descricao.type = "text";
    descricao.className = "extrato-descricao";
    descricao.maxLength = LIMITES.DESCRICAO_MAX;
    descricao.autocomplete = "off";
    descricao.value = item.descricao;
    descricao.title = item.original;
    descricao.setAttribute("aria-label", "Descrição");

    const valor = document.createElement("strong");
    valor.className = `extrato-valor ${item.tipo}`;
    valor.textContent = valorComSinal(item);

    const data = document.createElement("small");
    data.className = "extrato-data";
    data.textContent = Regras.formatarData(item.data);

    const categoria = document.createElement("select");
    categoria.className = "extrato-categoria";
    categoria.dataset.recurso = "categorias";
    categoria.setAttribute("aria-label", `Categoria de ${item.descricao}`);
    categoria.append(...categoriasDoExtrato.map((opcao, posicao) => (
        new Option(opcao.categoria ? Regras.rotuloCategoria(opcao) : "Sem categoria", posicao)
    )));
    const sugerida = Extrato.sugerirCategoria(item, movimentacoes);
    categoria.value = Math.max(0, categoriasDoExtrato.findIndex((opcao) => (
        Regras.mesmoNome(opcao.categoria, sugerida.categoria) && Regras.mesmoNome(opcao.subcategoria, sugerida.subcategoria)
    )));

    li.append(caixa, descricao, valor, data, categoria);
    if (!nova) {
        const nota = document.createElement("small");
        nota.className = "extrato-nota";
        nota.textContent = item.parecida
            ? `Parece repetida: você já tem "${item.parecida.descricao}" ${item.parecida.pago === false
                ? `em aberto, com vencimento em ${Regras.formatarData(item.parecida.data)}`
                : `em ${Regras.formatarData(item.parecida.data)}`}.`
            : "Parece dinheiro que só mudou de lugar, e não um gasto ou ganho.";
        li.append(nota);
    }
    return li;
}

function tratarMudancaNoExtrato(evento) {
    const li = evento.target.closest(".extrato-item");
    if (evento.target.matches(".extrato-categoria")) {
        // A escolha vale também para as outras com a mesma descrição que ainda não foram mexidas
        li.dataset.mexida = "sim";
        const nome = li.querySelector(".extrato-descricao").value;
        const { tipo } = itensDoExtrato[li.dataset.indice];
        extratoListaEl.querySelectorAll(".extrato-item:not([data-mexida])").forEach((outra) => {
            if (itensDoExtrato[outra.dataset.indice].tipo === tipo
                && Regras.mesmoNome(outra.querySelector(".extrato-descricao").value, nome)) {
                outra.querySelector(".extrato-categoria").value = evento.target.value;
            }
        });
    }
    atualizarContagemDoExtrato();
}

function linhasMarcadasDoExtrato() {
    return [...extratoListaEl.querySelectorAll(".extrato-item")].filter((li) => li.querySelector(".extrato-marcar").checked);
}

function atualizarContagemDoExtrato() {
    const marcadas = linhasMarcadasDoExtrato();
    const { entradas, saidas } = Regras.calcularResumo(marcadas.map((li) => itensDoExtrato[li.dataset.indice]));
    extratoContagemEl.replaceChildren(criarLinhaDeTexto([
        `${marcadas.length} de ${itensDoExtrato.length} marcadas`,
        `Entradas: ${exibirValor(entradas)}`,
        `Saídas: ${exibirValor(saidas)}`
    ]));
    extratoTodasEl.checked = marcadas.length > 0 && marcadas.length === itensDoExtrato.length;
    extratoTodasEl.indeterminate = marcadas.length > 0 && !extratoTodasEl.checked;
    btnConfirmarExtratoEl.disabled = marcadas.length === 0;
    btnConfirmarExtratoEl.textContent = marcadas.length ? `Importar ${marcadas.length}` : "Importar";
}

function confirmarExtrato(evento) {
    evento.preventDefault();
    const primeiroId = novoId();
    const novas = [];
    for (const li of linhasMarcadasDoExtrato()) {
        const item = itensDoExtrato[li.dataset.indice];
        const campo = li.querySelector(".extrato-descricao");
        const dados = {
            tipo: item.tipo,
            valor: item.valor,
            data: item.data,
            descricao: campo.value,
            ...categoriasDoExtrato[li.querySelector(".extrato-categoria").value]
        };
        const erro = Regras.validarMovimentacao(dados);
        if (erro) {
            extratoErroEl.textContent = `${Regras.formatarData(item.data)}, ${exibirValor(item.valor)}: ${erro}`;
            extratoErroEl.hidden = false;
            campo.focus();
            return;
        }
        // Está no extrato: já foi paga (a não ser um lançamento com data futura)
        const [nova] = Regras.criarMovimentacoes(dados, primeiroId + novas.length, 1, { paga: item.data <= hoje(), hoje: hoje() });
        novas.push(item.idBanco ? { ...nova, idBanco: item.idBanco } : nova);
    }
    if (novas.length === 0) return;

    const antes = fotografarDados();
    if (!salvar(Regras.adicionarMovimentacoes(movimentacoes, novas))) {
        extratoErroEl.textContent = "Não foi possível salvar. O navegador pode estar sem espaço.";
        extratoErroEl.hidden = false;
        return;
    }
    dialogoExtratoEl.close();
    resetarFiltros();
    atualizarTela();
    mostrarAvisoComDesfazer(`${textoQuantidade(novas.length)} ${novas.length === 1 ? "importada" : "importadas"} do extrato.`, antes);
}

function mensagemImportacao(modo, resultado, comparacao) {
    const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
    if (modo !== MODO_IMPORTACAO.INCORPORAR) {
        return `${plural(resultado.adicionadas, "movimentação importada", "movimentações importadas")}`
            + ` (${plural(resultado.removidas, "substituída", "substituídas")}).`;
    }
    const partes = [plural(resultado.adicionadas, "movimentação adicionada", "movimentações adicionadas")];
    if (resultado.substituidas) partes.push(plural(resultado.substituidas, "atualizada", "atualizadas"));
    if (comparacao.iguais.length) partes.push(plural(comparacao.iguais.length, "já existia", "já existiam"));
    if (comparacao.conflitos.length && !resultado.substituidas) {
        partes.push(plural(comparacao.conflitos.length, "mantida como estava", "mantidas como estavam"));
    }
    if (resultado.ajustesRemovidos) partes.push("ajuste de saldo desfeito");
    return `${partes.join(", ")}.`;
}

function mensagemImportacaoAgenda(modo, resultado, comparacao) {
    const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
    if (modo !== MODO_IMPORTACAO.INCORPORAR) {
        return `Agenda: ${plural(resultado.adicionados, "evento importado", "eventos importados")}`
            + ` (${plural(resultado.removidos, "substituído", "substituídos")}).`;
    }
    const partes = [plural(resultado.adicionados, "evento adicionado", "eventos adicionados")];
    if (resultado.substituidos) partes.push(plural(resultado.substituidos, "atualizado", "atualizados"));
    if (comparacao.iguais.length) partes.push(plural(comparacao.iguais.length, "já existia", "já existiam"));
    return `Agenda: ${partes.join(", ")}.`;
}

// ---------- Agenda ----------

// Trocar entre Mês, Semana e Dia (pelos botões) volta para hoje: o dia que estava aberto
// antes não fica "preso". Para abrir um dia específico, clique no número dele.
function trocarVisaoAgenda(novaVisao) {
    if (!Object.values(Agenda.VISAO).includes(novaVisao)) return;
    visaoAgenda = novaVisao;
    dataAgenda = hoje();
    atualizarAgenda();
}

function irParaDataAgenda(data) {
    dataAgenda = data;
    atualizarAgenda();
}

// Abre o dia na visão "Dia" (clicar no número do dia, em "+N mais" ou num dia no celular)
function abrirDiaNaAgenda(data) {
    dataAgenda = data;
    visaoAgenda = Agenda.VISAO.DIA;
    atualizarAgenda();
}

function atualizarAgenda() {
    agendaTituloEl.textContent = Agenda.descreverVisao(dataAgenda, visaoAgenda);
    agendaVisoesEl.querySelectorAll("[data-agenda-visao]").forEach((botao) => {
        botao.setAttribute("aria-pressed", String(botao.dataset.agendaVisao === visaoAgenda));
    });
    const [anterior, proximo] = {
        [Agenda.VISAO.MES]: ["Mês anterior", "Próximo mês"],
        [Agenda.VISAO.SEMANA]: ["Semana anterior", "Próxima semana"],
        [Agenda.VISAO.DIA]: ["Dia anterior", "Próximo dia"]
    }[visaoAgenda];
    btnAgendaAnteriorEl.setAttribute("aria-label", anterior);
    btnAgendaAnteriorEl.title = anterior;
    btnAgendaProximoEl.setAttribute("aria-label", proximo);
    btnAgendaProximoEl.title = proximo;

    // "Hoje" fica apagado quando hoje já está na tela
    const mostraHoje = {
        [Agenda.VISAO.MES]: dataAgenda.slice(0, 7) === mesDeHoje(),
        [Agenda.VISAO.SEMANA]: Agenda.inicioDaSemana(dataAgenda) === Agenda.inicioDaSemana(hoje()),
        [Agenda.VISAO.DIA]: dataAgenda === hoje()
    }[visaoAgenda];
    btnAgendaHojeEl.disabled = mostraHoje;

    const intervalo = Agenda.intervaloDaVisao(dataAgenda, visaoAgenda);
    const eventosPorDia = Agenda.agruparPorDia(eventos, intervalo);
    const movimentacoesPorDia = Agenda.agruparPorDia(movimentacoes, intervalo);

    atualizarSelecaoDeEventos();
    agendaConteudoEl.dataset.visao = visaoAgenda;
    if (visaoAgenda === Agenda.VISAO.MES) {
        agendaConteudoEl.replaceChildren(desenharMesAgenda(eventosPorDia, movimentacoesPorDia));
    } else if (visaoAgenda === Agenda.VISAO.SEMANA) {
        agendaConteudoEl.replaceChildren(desenharSemanaAgenda(eventosPorDia, movimentacoesPorDia));
    } else {
        agendaConteudoEl.replaceChildren(...desenharDiaAgenda(eventosPorDia.get(dataAgenda) || [],
            movimentacoesPorDia.get(dataAgenda) || []));
    }
}

// Classes do dia: hoje, já passou, fora do mês mostrado, escolhido
function classesDoDia(elemento, data, mes = null) {
    elemento.classList.toggle("hoje", data === hoje());
    elemento.classList.toggle("passado", data < hoje());
    if (mes) elemento.classList.toggle("fora-do-mes", data.slice(0, 7) !== mes);
}

// Número do dia, que abre a visão do dia
function criarNumeroDoDia(data, texto = String(Number(data.slice(8)))) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "agenda-numero";
    botao.dataset.acao = "abrir-dia";
    botao.dataset.data = data;
    botao.textContent = texto;
    botao.title = `Ver ${Agenda.diaEMes(data)}`;
    botao.setAttribute("aria-label", `${Agenda.NOMES_DIAS[Agenda.diaDaSemana(data)]}, ${Agenda.diaEMes(data)}`);
    return botao;
}

// Etiqueta de um evento (clique abre o card de edição)
function criarChipEvento(evento) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = `agenda-chip ${evento.prioridade}`;
    if (evento.concluido) botao.classList.add("concluido");
    botao.dataset.acao = eventosSelecionados ? "selecionar-evento" : "editar-evento";
    botao.dataset.id = evento.id;
    botao.textContent = evento.titulo;
    const nome = `${Agenda.NOME_PRIORIDADE[evento.prioridade]}${evento.concluido ? ", concluído" : ""}`;
    botao.title = [
        `${evento.titulo} (${nome})`,
        evento.serie && textoDaSerie(evento.serie),
        evento.descricao,
        !eventosSelecionados && podeArrastarEventos() && "Arraste para mudar de dia"
    ].filter(Boolean).join("\n");
    botao.setAttribute("aria-label", `${evento.titulo}, ${nome.toLowerCase()}. ${eventosSelecionados ? "Selecionar" : "Abrir evento"}`);
    if (eventosSelecionados) marcarSelecao(botao, botao, evento.id);
    return botao;
}

// "Movimentações (3)": atalho para o Mensal com o filtro De/Até só nesse dia
function criarChipMovimentacoes(data, lista) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "agenda-chip movimentacoes";
    botao.dataset.acao = "movimentacoes";
    botao.dataset.data = data;
    const contas = Regras.calcularContas(lista, hoje());
    if (contas.quantidadeAtrasadas > 0) botao.classList.add("com-atraso");
    botao.textContent = `Movimentações (${lista.length})`;
    botao.title = `${textoQuantidade(lista.length)} em ${Regras.formatarData(data)}. Clique para ver no Mensal.`;
    botao.setAttribute("aria-label", `${textoQuantidade(lista.length)} em ${Agenda.diaEMes(data)}. Ver no Mensal`);
    return botao;
}

function criarCabecalhoDiasDaSemana() {
    const linha = document.createElement("div");
    linha.className = "agenda-dias-semana";
    linha.setAttribute("aria-hidden", "true");
    Agenda.NOMES_DIAS_CURTOS.forEach((nome) => {
        const dia = document.createElement("span");
        dia.textContent = nome;
        linha.append(dia);
    });
    return linha;
}

// Quadro do mês: semanas de domingo a sábado. Clicar no espaço vazio de um dia cria um evento
// nele (no celular, abre o dia); o número abre a visão do dia.
function desenharMesAgenda(eventosPorDia, movimentacoesPorDia) {
    const mes = dataAgenda.slice(0, 7);
    const quadro = document.createElement("div");
    quadro.className = "agenda-mes";
    quadro.append(criarCabecalhoDiasDaSemana());

    Agenda.gradeDoMes(mes).forEach((semana) => {
        const linha = document.createElement("div");
        linha.className = "agenda-semana-linha";
        semana.forEach((data) => {
            const celula = document.createElement("div");
            celula.className = "agenda-celula";
            celula.dataset.acao = "dia-vazio";
            celula.dataset.data = data;
            classesDoDia(celula, data, mes);

            const doDia = eventosPorDia.get(data) || [];
            const movs = movimentacoesPorDia.get(data) || [];
            const itens = doDia.map(criarChipEvento);
            if (movs.length) itens.push(criarChipMovimentacoes(data, movs));

            const lista = document.createElement("div");
            lista.className = "agenda-itens";
            lista.append(...itens.slice(0, MAX_ITENS_DIA_MES));
            if (itens.length > MAX_ITENS_DIA_MES) {
                const mais = document.createElement("button");
                mais.type = "button";
                mais.className = "agenda-mais";
                mais.dataset.acao = "abrir-dia";
                mais.dataset.data = data;
                mais.textContent = `+${itens.length - MAX_ITENS_DIA_MES} mais`;
                lista.append(mais);
            }

            celula.append(criarNumeroDoDia(data), lista);
            celula.title = telaEstreita.matches ? "Ver o dia" : "Clique no espaço vazio para criar um evento";
            linha.append(celula);
        });
        quadro.append(linha);
    });
    return quadro;
}

// Semana: uma coluna por dia (no celular, uma linha por dia), com todos os eventos
function desenharSemanaAgenda(eventosPorDia, movimentacoesPorDia) {
    const quadro = document.createElement("div");
    quadro.className = "agenda-semana";

    Agenda.diasDaSemana(dataAgenda).forEach((data) => {
        const coluna = document.createElement("div");
        coluna.className = "agenda-coluna";
        coluna.dataset.data = data;
        classesDoDia(coluna, data);

        const cabecalho = document.createElement("div");
        cabecalho.className = "agenda-coluna-cabecalho";
        const nome = document.createElement("span");
        nome.className = "agenda-coluna-dia";
        nome.textContent = Agenda.NOMES_DIAS_CURTOS[Agenda.diaDaSemana(data)];
        cabecalho.append(nome, criarNumeroDoDia(data));

        const lista = document.createElement("div");
        lista.className = "agenda-itens";
        lista.append(...(eventosPorDia.get(data) || []).map(criarChipEvento));
        const movs = movimentacoesPorDia.get(data) || [];
        if (movs.length) lista.append(criarChipMovimentacoes(data, movs));

        const adicionar = document.createElement("button");
        adicionar.type = "button";
        adicionar.className = "agenda-adicionar";
        adicionar.dataset.acao = "novo-evento";
        adicionar.dataset.data = data;
        adicionar.append(criarIcone(["M12 5v14", "M5 12h14"]), "Evento");
        adicionar.setAttribute("aria-label", `Novo evento em ${Agenda.diaEMes(data)}`);

        coluna.append(cabecalho, lista, adicionar);
        quadro.append(coluna);
    });
    return quadro;
}

// Dia: o atalho das movimentações (se houver) e os eventos em cartões
function desenharDiaAgenda(doDia, movs) {
    const partes = [];

    if (movs.length) {
        const { entradas, saidas } = Regras.calcularResumo(movs);
        const contas = Regras.calcularContas(movs, hoje());
        const cartao = document.createElement("button");
        cartao.type = "button";
        cartao.className = "agenda-movimentacoes-dia";
        cartao.dataset.acao = "movimentacoes";
        cartao.dataset.data = dataAgenda;
        if (contas.quantidadeAtrasadas > 0) cartao.classList.add("com-atraso");

        const titulo = document.createElement("strong");
        titulo.textContent = `Movimentações do dia · ${textoQuantidade(movs.length)}`;
        const resumo = [];
        if (entradas) resumo.push(`Entradas: ${exibirValor(entradas)}`);
        if (saidas) resumo.push(`Saídas: ${exibirValor(saidas)}`);
        if (contas.quantidadeAPagar) resumo.push(`A pagar: ${exibirValor(contas.aPagar)}`);
        const ver = document.createElement("span");
        ver.className = "agenda-movimentacoes-ver";
        ver.append("Ver no Mensal", criarIcone(["M9 6l6 6-6 6"]));
        cartao.append(titulo, criarLinhaDeTexto(resumo), ver);
        partes.push(cartao);
    }

    if (doDia.length === 0) {
        const vazio = document.createElement("div");
        vazio.className = "agenda-dia-vazio";
        const texto = document.createElement("p");
        texto.textContent = dataAgenda < hoje() ? "Nenhum evento neste dia." : "Nada marcado para este dia.";
        const botao = document.createElement("button");
        botao.type = "button";
        botao.className = "btn-secundario";
        botao.dataset.acao = "novo-evento";
        botao.dataset.data = dataAgenda;
        botao.append(criarIcone(["M12 5v14", "M5 12h14"]), "Novo evento");
        vazio.append(texto, botao);
        partes.push(vazio);
        return partes;
    }

    const lista = document.createElement("ul");
    lista.className = "agenda-lista-dia";
    doDia.forEach((evento) => {
        const li = document.createElement("li");
        li.className = `agenda-evento ${evento.prioridade}`;
        if (evento.concluido) li.classList.add("concluido");

        // Botão redondo de concluir, à esquerda (como o de pagar das saídas)
        const concluir = document.createElement("button");
        concluir.type = "button";
        concluir.className = "btn-concluir";
        concluir.dataset.acao = "concluir-evento";
        concluir.dataset.id = evento.id;
        concluir.title = evento.concluido ? "Concluído. Clique para voltar a ficar pendente" : "Marcar como concluído";
        concluir.setAttribute("aria-label", evento.concluido
            ? `Desfazer conclusão de ${evento.titulo}`
            : `Marcar ${evento.titulo} como concluído`);
        concluir.setAttribute("aria-pressed", String(Boolean(evento.concluido)));
        concluir.append(criarIcone(ICONE.check));

        const info = document.createElement("div");
        info.className = "agenda-evento-info";
        const selos = document.createElement("div");
        selos.className = "agenda-evento-selos";
        const selo = document.createElement("span");
        selo.className = `selo-prioridade ${evento.prioridade}`;
        selo.textContent = Agenda.NOME_PRIORIDADE[evento.prioridade];
        selos.append(selo);
        if (evento.concluido) {
            const feito = document.createElement("span");
            feito.className = "selo-status paga";
            feito.textContent = "Concluído";
            selos.append(feito);
        }
        if (evento.serie) {
            const repete = document.createElement("span");
            repete.className = "selo-parcela";
            repete.title = textoDaSerie(evento.serie);
            repete.append(criarIcone(ICONE.repetir), `${evento.serie.numero}/${evento.serie.total}`);
            selos.append(repete);
        }
        const titulo = document.createElement("strong");
        titulo.className = "agenda-evento-titulo";
        titulo.textContent = evento.titulo;
        info.append(selos, titulo);
        if (evento.descricao) {
            const descricao = document.createElement("p");
            descricao.className = "agenda-evento-descricao";
            descricao.textContent = evento.descricao;
            info.append(descricao);
        }

        const acoes = document.createElement("div");
        acoes.className = "agenda-evento-acoes";
        const editar = criarBotaoAcao("editar-evento", "✎", `Editar ${evento.titulo}`, evento.id);
        editar.classList.add("btn-editar");
        const excluir = criarBotaoAcao("excluir-evento", "×", `Excluir ${evento.titulo}`, evento.id);
        excluir.classList.add("btn-excluir");
        acoes.append(editar, excluir);

        const principal = document.createElement("div");
        principal.className = "agenda-evento-principal";
        principal.append(concluir, info);

        if (eventosSelecionados) {
            // Selecionando: o evento inteiro é clicável, e o botão redondo marca em vez de concluir
            li.dataset.acao = "selecionar-evento";
            li.dataset.id = evento.id;
            concluir.className = "btn-concluir btn-selecionar-evento";
            concluir.dataset.acao = "selecionar-evento";
            concluir.title = "Selecionar";
            concluir.setAttribute("aria-label", `Selecionar ${evento.titulo}`);
            marcarSelecao(li, concluir, evento.id);
            li.append(principal);
        } else li.append(principal, acoes);
        lista.append(li);
    });
    partes.push(lista);
    return partes;
}

// ---------- Agenda: arrastar para outro dia ----------

// No mês do celular os eventos são bolinhas, pequenas demais para arrastar
function podeArrastarEventos() {
    return !(telaEstreita.matches && visaoAgenda === Agenda.VISAO.MES);
}

// Muda só a data. Se o evento se repete, os próximos podem acompanhar.
async function mudarDiaDoEvento(id, data) {
    const alvo = eventos.find((item) => item.id === id);
    if (!alvo || alvo.data === data) return;

    const proximos = Agenda.proximosDaSerie(eventos, id);
    let escopo = "uma";
    if (proximos.length > 0) {
        escopo = await perguntarEscopoDoEvento("mover", alvo, proximos);
        if (!escopo) return;
    }

    const antes = fotografarDados();
    const dados = { titulo: alvo.titulo, descricao: alvo.descricao, prioridade: alvo.prioridade, data };
    const quando = new Date().toISOString();
    const novaLista = escopo === "serie"
        ? Agenda.editarSerie(eventos, id, dados, quando)
        : Agenda.editarEvento(eventos, id, dados, quando);
    if (!Armazenamento.salvarEventos(novaLista)) {
        mostrarAviso("Não foi possível salvar. Verifique se o navegador permite armazenamento local.", "erro");
        return;
    }
    eventos = novaLista;
    atualizarAgenda();
    agendaConteudoEl.querySelector(`.agenda-chip[data-id="${id}"]`)?.focus({ preventScroll: true });
    mostrarAvisoComDesfazer(escopo === "serie"
        ? `"${alvo.titulo}" e mais ${textoQuantidade(proximos.length, "evento movido", "eventos movidos")}.`
        : `"${alvo.titulo}" foi para ${Regras.formatarData(data)}.`, antes);
}

// ---------- Agenda: excluir vários e limpar ----------

function mudarSelecaoDeEventos(selecao) {
    eventosSelecionados = selecao;
    atualizarAgenda();
}

function marcarSelecao(elemento, botao, id) {
    const marcado = eventosSelecionados.has(id);
    elemento.classList.add("selecionavel");
    elemento.classList.toggle("selecionado", marcado);
    botao.setAttribute("aria-pressed", String(marcado));
}

function atualizarSelecaoDeEventos() {
    if (eventos.length === 0) eventosSelecionados = null;
    // Um evento que deixou de existir (ex.: desfazer) sai da seleção
    if (eventosSelecionados) {
        eventosSelecionados = new Set(eventos.filter((item) => eventosSelecionados.has(item.id)).map((item) => item.id));
    }
    agendaFerramentasEl.hidden = eventos.length === 0 || Boolean(eventosSelecionados);
    agendaSelecaoEl.hidden = !eventosSelecionados;
    if (!eventosSelecionados) return;

    const quantidade = eventosSelecionados.size;
    agendaSelecaoResumoEl.textContent = quantidade
        ? textoQuantidade(quantidade, "evento selecionado", "eventos selecionados")
        : "Clique nos eventos que quer excluir";
    btnExcluirEventosEl.disabled = quantidade === 0;
    btnExcluirEventosEl.textContent = quantidade ? `Excluir ${quantidade}` : "Excluir";
    btnSelecionarTelaEl.textContent = { mes: "Selecionar o mês", semana: "Selecionar a semana", dia: "Selecionar o dia" }[visaoAgenda];
    btnSelecionarTelaEl.hidden = eventosDaTela().every((item) => eventosSelecionados.has(item.id));
}

function eventosDaTela() {
    return Agenda.eventosDoEscopo(eventos, dataAgenda, visaoAgenda);
}

function alternarSelecaoDoEvento(id) {
    if (!eventosSelecionados.delete(id)) eventosSelecionados.add(id);
    atualizarAgenda();
    agendaConteudoEl.querySelector(`button[data-acao="selecionar-evento"][data-id="${id}"]`)?.focus({ preventScroll: true });
}

function selecionarEventosDaTela() {
    mudarSelecaoDeEventos(new Set([...eventosSelecionados, ...eventosDaTela().map((item) => item.id)]));
}

// Grava a agenda sem esses eventos; devolve false se não deu
function tirarEventos(ids) {
    const antes = fotografarDados();
    const novaLista = Agenda.excluirEventos(eventos, ids);
    if (!Armazenamento.salvarEventos(novaLista)) return false;
    eventos = novaLista;
    eventosSelecionados = null;
    atualizarAgenda();
    mostrarAvisoComDesfazer(ids.size === 1 ? "1 evento excluído." : `${ids.size} eventos excluídos.`, antes);
    return true;
}

async function excluirEventosSelecionados() {
    const escolhidos = eventos.filter((item) => eventosSelecionados.has(item.id)).sort((a, b) => a.data.localeCompare(b.data));
    if (escolhidos.length === 0) return;
    const confirmou = await confirmar({
        tipo: TIPO_CONFIRMACAO.EXCLUIR,
        titulo: escolhidos.length === 1 ? "Excluir o evento selecionado?" : `Excluir os ${escolhidos.length} eventos selecionados?`,
        texto: "Eles saem da agenda. As movimentações não mudam.",
        lista: escolhidos.map((item) => `${item.titulo} · ${Regras.formatarData(item.data)}`),
        alerta: ALERTA_EXCLUSAO,
        botao: escolhidos.length === 1 ? "Excluir" : `Excluir ${escolhidos.length}`
    });
    if (!confirmou) return;
    if (!tirarEventos(new Set(escolhidos.map((item) => item.id)))) {
        mostrarAviso("Não foi possível excluir. Verifique se o navegador permite armazenamento local.", "erro");
    }
}

// Abre já com o período que está na tela
function abrirLimparAgenda() {
    limparAgendaDataEl.value = dataAgenda;
    formLimparAgendaEl.querySelector(`[name="limpar-agenda"][value="${visaoAgenda}"]`).checked = true;
    limparAgendaAlertaEl.textContent = ALERTA_EXCLUSAO;
    atualizarLimparAgenda();
    dialogoLimparAgendaEl.showModal();
}

function eventosParaLimpar() {
    const escopo = formLimparAgendaEl.querySelector('[name="limpar-agenda"]:checked').value;
    return Agenda.eventosDoEscopo(eventos, limparAgendaDataEl.value, escopo);
}

function atualizarLimparAgenda() {
    const data = limparAgendaDataEl.value;
    const valida = Agenda.dataValida(data);
    formLimparAgendaEl.querySelectorAll('[name="limpar-agenda"]').forEach((radio) => {
        const tudo = radio.value === Agenda.ESCOPO_TUDO;
        const quantidade = textoQuantidade(Agenda.eventosDoEscopo(eventos, data, radio.value).length, "evento", "eventos");
        let periodo = "Escolha uma data";
        if (tudo) periodo = "Todos os eventos, de qualquer data";
        else if (valida) periodo = Agenda.descreverVisao(data, radio.value);
        radio.parentElement.querySelector("small").textContent = tudo || valida ? `${periodo} · ${quantidade}` : periodo;
    });
    limparAgendaErroEl.hidden = true;
    const total = eventosParaLimpar().length;
    btnConfirmarLimparAgendaEl.disabled = total === 0;
    btnConfirmarLimparAgendaEl.textContent = total ? `Excluir ${textoQuantidade(total, "evento", "eventos")}` : "Nada para excluir";
}

function confirmarLimparAgenda(evento) {
    evento.preventDefault();
    const ids = new Set(eventosParaLimpar().map((item) => item.id));
    if (ids.size === 0) return;
    if (!tirarEventos(ids)) {
        limparAgendaErroEl.textContent = "Não foi possível excluir. Verifique se o navegador permite armazenamento local.";
        limparAgendaErroEl.hidden = false;
        return;
    }
    dialogoLimparAgendaEl.close();
}

function tratarCliqueNaAgenda(evento) {
    const alvo = evento.target.closest("[data-acao]");
    if (!alvo || !agendaConteudoEl.contains(alvo)) return;
    const { acao, data } = alvo.dataset;

    switch (acao) {
    case "abrir-dia":
        abrirDiaNaAgenda(data);
        break;
    case "dia-vazio":
        // No celular os eventos são bolinhas: tocar no dia abre o dia
        if (telaEstreita.matches) abrirDiaNaAgenda(data);
        else if (!eventosSelecionados) abrirEvento({ data });
        break;
    case "selecionar-evento":
        alternarSelecaoDoEvento(Number(alvo.dataset.id));
        break;
    case "novo-evento":
        abrirEvento({ data });
        break;
    case "editar-evento":
        abrirEvento({ id: Number(alvo.dataset.id) });
        break;
    case "excluir-evento":
        excluirEvento(Number(alvo.dataset.id));
        break;
    case "concluir-evento":
        alternarConclusaoEvento(Number(alvo.dataset.id));
        break;
    case "movimentacoes":
        abrirMovimentacoesDoDia(data);
        break;
    }
}

// Botão redondo: conclui o evento (verde e riscado) ou volta para pendente
function alternarConclusaoEvento(id) {
    const alvo = eventos.find((item) => item.id === id);
    if (!alvo) return;
    const antes = fotografarDados();
    const novaLista = Agenda.alternarConclusao(eventos, id);
    if (!Armazenamento.salvarEventos(novaLista)) {
        mostrarAviso("Não foi possível salvar. Verifique se o navegador permite armazenamento local.", "erro");
        return;
    }
    eventos = novaLista;
    atualizarAgenda();
    agendaConteudoEl.querySelector(`.btn-concluir[data-id="${id}"]`)?.focus({ preventScroll: true });
    mostrarAvisoComDesfazer(alvo.concluido ? `"${alvo.titulo}" voltou a ficar pendente.` : `"${alvo.titulo}" concluído.`, antes);
}

// Atalho: abre a visão Mensal com o filtro De/Até só nesse dia (e os outros filtros limpos)
function abrirMovimentacoesDoDia(data) {
    visao = VISAO.MENSAL;
    mesVisao = data.slice(0, 7);
    resetarFiltros();
    periodoInicioEl.value = data;
    periodoFimEl.value = data;
    periodo = { inicio: data, fim: data };
    reiniciarPaginacao();
    atualizarTela();
    document.querySelector(".historico-container").scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- Agenda: card do evento ----------

function prioridadeDoFormulario() {
    return formEventoEl.querySelector('input[name="evento-prioridade"]:checked')?.value || Agenda.PRIORIDADE.COMUM;
}

function atualizarContadoresEvento() {
    eventoContadorTituloEl.textContent = `${eventoTituloEl.value.length}/${Agenda.LIMITES.TITULO_MAX}`;
    eventoContadorDescricaoEl.textContent = `opcional · ${eventoDescricaoEl.value.length}/${Agenda.LIMITES.DESCRICAO_MAX}`;
}

// { data } abre um evento novo nesse dia; { id } abre o evento para editar
function abrirEvento({ data = hoje(), id = null }) {
    const existente = id === null ? null : eventos.find((item) => item.id === id);
    idEventoEmEdicao = existente ? existente.id : null;

    tituloEventoEl.textContent = existente ? "Editar evento" : "Novo evento";
    eventoTituloEl.value = existente ? existente.titulo : "";
    eventoDataEl.value = existente ? existente.data : data;
    eventoDescricaoEl.value = existente ? existente.descricao : "";
    const prioridade = existente ? existente.prioridade : Agenda.PRIORIDADE.COMUM;
    formEventoEl.querySelectorAll('input[name="evento-prioridade"]').forEach((radio) => {
        radio.checked = radio.value === prioridade;
    });
    btnExcluirEventoEl.hidden = !existente;
    eventoRepetirGrupoEl.hidden = Boolean(existente);
    eventoRepetirEl.value = "";
    eventoVezesEl.value = "";
    atualizarRepeticaoDoEvento();
    const serie = existente?.serie;
    eventoSerieEl.hidden = !serie;
    if (serie) eventoSerieEl.replaceChildren(criarIcone(ICONE.repetir), textoDaSerie(serie));
    // "Concluído" só aparece ao editar: um evento novo começa pendente
    eventoConcluidoGrupoEl.hidden = !existente;
    eventoConcluidoEl.checked = Boolean(existente?.concluido);
    eventoErroEl.hidden = true;
    atualizarContadoresEvento();

    dialogoEventoEl.showModal();
    eventoTituloEl.focus();
}

// "Evento 3 de 12 (toda semana)"
function textoDaSerie({ numero, total, frequencia }) {
    const NOMES = { semana: "toda semana", mes: "todo mês", ano: "todo ano" };
    return `Evento ${numero} de ${total} (${NOMES[frequencia]})`;
}

// Campo "Quantas vezes" e a prévia: "Toda terça-feira, de 15/12/2026 a 02/03/2027"
function atualizarRepeticaoDoEvento() {
    const frequencia = eventoRepetirEl.value;
    eventoVezesGrupoEl.hidden = !frequencia;
    eventoRepetirPreviaEl.replaceChildren();
    if (!frequencia || !Agenda.dataValida(eventoDataEl.value)) return;

    const data = eventoDataEl.value;
    const vezes = Number(eventoVezesEl.value);
    if (Agenda.validarRepeticao(frequencia, vezes)) {
        eventoRepetirPreviaEl.textContent = `De ${Agenda.LIMITES.REPETICOES_MIN} a ${Agenda.LIMITES.REPETICOES_MAX} vezes, contando a primeira.`;
        return;
    }
    const quando = Agenda.descreverRepeticao(data, frequencia);
    const linhas = [criarLinhaDeTexto([
        quando[0].toUpperCase() + quando.slice(1),
        `de ${Regras.formatarData(data)} a ${Regras.formatarData(Agenda.avancar(data, frequencia, vezes - 1))}`
    ])];
    const dia = Number(data.slice(8));
    if (frequencia === Agenda.FREQUENCIA.MES && dia > 28) {
        linhas.push(criarLinhaDeTexto([`Nos meses sem dia ${dia}, fica no último dia do mês.`]));
    } else if (frequencia === Agenda.FREQUENCIA.ANO && data.endsWith("-02-29")) {
        linhas.push(criarLinhaDeTexto(["Nos anos sem 29 de fevereiro, fica no dia 28."]));
    }
    eventoRepetirPreviaEl.replaceChildren(...linhas);
}

async function salvarEvento(evento) {
    evento.preventDefault();
    const dados = {
        titulo: eventoTituloEl.value,
        data: eventoDataEl.value,
        prioridade: prioridadeDoFormulario(),
        descricao: eventoDescricaoEl.value,
        ...(idEventoEmEdicao !== null ? { concluido: eventoConcluidoEl.checked } : {})
    };
    const id = idEventoEmEdicao;
    const editando = id !== null;
    const frequencia = editando ? "" : eventoRepetirEl.value;
    const vezes = Number(eventoVezesEl.value);
    const erro = Agenda.validarEvento(dados) || (frequencia ? Agenda.validarRepeticao(frequencia, vezes) : null);
    if (erro) {
        eventoErroEl.textContent = erro;
        eventoErroEl.hidden = false;
        return;
    }

    // Um dos que se repetem: só este ou este e os próximos? ("Concluído" é sempre só deste)
    let escopo = "uma";
    const atual = eventos.find((item) => item.id === id);
    const proximos = editando ? Agenda.proximosDaSerie(eventos, id) : [];
    const mudou = atual && ["titulo", "data", "prioridade", "descricao"].some((campo) => dados[campo].trim() !== atual[campo]);
    if (proximos.length > 0 && mudou) {
        escopo = await perguntarEscopoDoEvento("editar", atual, proximos);
        if (!escopo) return;
    }

    const antes = fotografarDados();
    const quando = new Date().toISOString();
    const novoIdDoEvento = Math.max(Date.now(), ...eventos.map((item) => item.id + 1));
    let novaLista;
    if (escopo === "serie") novaLista = Agenda.editarSerie(eventos, id, dados, quando);
    else if (editando) novaLista = Agenda.editarEvento(eventos, id, dados, quando);
    else if (frequencia) novaLista = Agenda.adicionarSerie(eventos, dados, novoIdDoEvento, frequencia, vezes);
    else novaLista = Agenda.adicionarEvento(eventos, dados, novoIdDoEvento);
    if (!Armazenamento.salvarEventos(novaLista)) {
        eventoErroEl.textContent = "Não foi possível salvar. Verifique se o navegador permite armazenamento local.";
        eventoErroEl.hidden = false;
        return;
    }

    eventos = novaLista;
    dialogoEventoEl.close();
    // A agenda vai para o dia do evento, se ele estiver fora do que aparece agora
    const { inicio, fim } = Agenda.intervaloDaVisao(dataAgenda, visaoAgenda);
    if (dados.data < inicio || dados.data > fim) dataAgenda = dados.data;
    atualizarAgenda();
    const titulo = dados.titulo.trim();
    if (escopo === "serie") {
        mostrarAvisoComDesfazer(`"${titulo}" e mais ${textoQuantidade(proximos.length, "evento salvo", "eventos salvos")}.`, antes);
    } else if (editando) mostrarAvisoComDesfazer(`Evento "${titulo}" salvo.`, antes);
    else if (frequencia) {
        mostrarAvisoComDesfazer(`"${titulo}" marcado ${vezes} vezes, `
            + `até ${Regras.formatarData(Agenda.avancar(dados.data, frequencia, vezes - 1))}.`, antes);
    } else mostrarAviso(`Evento "${dados.titulo.trim()}" marcado para ${Regras.formatarData(dados.data)}.`);
}

async function excluirEvento(id) {
    const alvo = eventos.find((item) => item.id === id);
    if (!alvo) return false;

    const proximos = Agenda.proximosDaSerie(eventos, id);
    let escopo = "uma";
    if (proximos.length > 0) {
        escopo = await perguntarEscopoDoEvento("excluir", alvo, proximos);
        if (!escopo) return false;
    } else if (!await confirmar({
        tipo: TIPO_CONFIRMACAO.EXCLUIR,
        titulo: "Excluir este evento?",
        texto: "Ele sai da agenda. As movimentações não mudam.",
        resumo: [
            [alvo.titulo, Regras.formatarData(alvo.data), Agenda.NOME_PRIORIDADE[alvo.prioridade]],
            ...(alvo.descricao ? [[alvo.descricao]] : [])
        ],
        alerta: ALERTA_EXCLUSAO,
        botao: "Excluir evento"
    })) return false;

    const antes = fotografarDados();
    const novaLista = escopo === "serie" ? Agenda.excluirSerie(eventos, id) : Agenda.excluirEvento(eventos, id);
    if (!Armazenamento.salvarEventos(novaLista)) {
        mostrarAviso("Não foi possível excluir. Verifique se o navegador permite armazenamento local.", "erro");
        return false;
    }
    eventos = novaLista;
    atualizarAgenda();
    mostrarAvisoComDesfazer(escopo === "serie"
        ? `"${alvo.titulo}": ${proximos.length + 1} eventos excluídos.`
        : `Evento "${alvo.titulo}" excluído.`, antes);
    return true;
}

// Botão "Excluir" do card de edição
async function excluirEventoAberto() {
    if (idEventoEmEdicao === null) return;
    if (await excluirEvento(idEventoEmEdicao)) dialogoEventoEl.close();
}

// ---------- Calculadora ----------

function alternarCalculadora(abrir) {
    calculadoraPainelEl.hidden = !abrir;
    btnCalculadoraEl.setAttribute("aria-expanded", String(abrir));
    // Aberta, já dá para digitar a conta no teclado
    (abrir ? calculadoraVisorEl : btnCalculadoraEl).focus({ preventScroll: true });
}

function apertarTeclaDaCalculadora(tecla) {
    calculo = Calculadora.apertar(calculo, tecla);
    const { conta, valor } = Calculadora.mostrar(calculo);
    calculadoraContaEl.textContent = conta;
    calculadoraValorEl.textContent = valor;
    calculadoraValorEl.classList.toggle("erro", Boolean(calculo.erro));
    calculadoraVisorEl.scrollTop = calculadoraVisorEl.scrollHeight; // conta longa: mostra o fim
}

function tratarCliqueNaCalculadora(evento) {
    const botao = evento.target.closest("[data-tecla]");
    if (!botao) return;
    apertarTeclaDaCalculadora(botao.dataset.tecla);
    // Clique do mouse ou toque: o foco volta para o visor, senão o próximo Enter repetiria este botão
    if (evento.detail > 0) calculadoraVisorEl.focus({ preventScroll: true });
}

function tratarTeclaNaCalculadora(evento) {
    if (evento.key === "Escape") {
        evento.stopPropagation(); // fecha só a calculadora
        alternarCalculadora(false);
        return;
    }
    if (evento.ctrlKey || evento.metaKey || evento.altKey) return; // Ctrl+C copia o resultado
    // Num botão escolhido com o Tab, o Enter aperta aquele botão
    if (evento.key === "Enter" && evento.target.closest("button")) return;
    const tecla = Calculadora.lerTeclado(evento.key);
    if (!tecla) return;
    evento.preventDefault();
    apertarTeclaDaCalculadora(tecla);
}

// ---------- Aplicativo: instalar, versão nova e lembrete de backup ----------

function instalarAplicativo() {
    if (Pwa.modoDeInstalar() === "botao") {
        Pwa.instalar();
        return;
    }
    confirmar({
        titulo: "Instalar no iPhone ou iPad",
        texto: "O CashFlow fica na tela de início, como um aplicativo:",
        lista: [
            "Toque em Compartilhar (o quadrado com uma seta para cima)",
            "Escolha \"Adicionar à Tela de Início\"",
            "Toque em \"Adicionar\""
        ],
        dica: "O app instalado começa vazio: ele não enxerga o que foi salvo no Safari. "
            + "Se você já tem dados aqui, use Exportar dados antes e importe o arquivo no app.",
        botao: "Entendi",
        cancelar: ""
    });
}

// A página recarrega: grava antes a nota aberta. O que está no formulário sem registrar se perde,
// por isso a atualização só acontece quando a pessoa pede.
function atualizarVersaoDoApp() {
    if (!fecharNota()) return;
    btnAtualizarVersaoEl.disabled = true;
    Pwa.atualizar();
}

function mudarRegistroDeBackup(campos) {
    Armazenamento.salvarBackup({ ...Regras.lerRegistroDeBackup(Armazenamento.carregarBackup(), hoje()), ...campos });
    atualizarLembreteDeBackup();
}

function atualizarLembreteDeBackup() {
    const salvo = Armazenamento.carregarBackup();
    const temDados = movimentacoes.length > 0 || eventos.length > 0 || notas.length > 0;
    const registro = Regras.lerRegistroDeBackup(salvo, hoje());
    if (temDados && !salvo) Armazenamento.salvarBackup(registro); // começa a contar a partir de hoje

    const lembrete = temDados ? Regras.lembreteDeBackup(registro, hoje()) : null;
    faixaBackupEl.hidden = !lembrete;
    if (!lembrete) return;
    faixaBackupTextoEl.textContent = lembrete.dias === null
        ? "Seus dados ficam só neste aparelho e você ainda não guardou uma cópia deles."
        : `Faz ${lembrete.dias} dias que você não guarda uma cópia dos seus dados. Eles ficam só neste aparelho.`;
}

// ---------- Notas: cards ----------

// Mostra os cards ou, com uma nota aberta, a página dela (que não é redesenhada aqui:
// quem cuida do conteúdo é o editor)
function atualizarNotas() {
    notasListaPainelEl.hidden = notaAberta !== null;
    notaPaginaEl.hidden = notaAberta === null;
    if (notaAberta) return;

    notasVazioEl.hidden = notas.length > 0;
    ordemNotasGrupoEl.hidden = notas.length < 2;
    ordemNotasEl.value = ordemDasNotas();
    cardsEmOrdem = null;
    notasListaEl.replaceChildren(...notasNaOrdem().map(criarCardDaNota));
}

// ---------- Notas: ordem ----------

// Quem nunca escolheu vê as mais recentes; se as notas já têm uma ordem (veio de um backup), vê a ordem
function ordemDasNotas() {
    return configuracoes.ordemNotas || (Notas.temOrdemPropria(notas) ? "minha" : "recentes");
}

function notasNaOrdem() {
    return ordemDasNotas() === "minha" ? Notas.ordenarPorMinhaOrdem(notas) : Notas.ordenarNotas(notas);
}

function guardarEscolhaDaOrdem(ordemNotas) {
    configuracoes = { ...configuracoes, ordemNotas };
    Armazenamento.salvarConfiguracoes(configuracoes);
}

function escolherOrdemDasNotas(ordem) {
    // Primeira vez em "Minha ordem": começa do jeito que está na tela
    if (ordem === "minha" && !Notas.temOrdemPropria(notas)) {
        const arrumadas = Notas.definirOrdem(notas, notasNaOrdem().map((nota) => nota.id));
        if (Armazenamento.salvarNotas(arrumadas)) notas = arrumadas;
    }
    guardarEscolhaDaOrdem(ordem);
    atualizarNotas();
}

// Enquanto arrasta, os outros cards abrem espaço. Muda só a posição na tela (CSS "order"):
// mexer nos elementos durante o toque faria alguns celulares soltarem o card.
function abrirEspacoParaNota(card, alvo) {
    cardsEmOrdem ??= [...notasListaEl.children].filter((item) => !item.classList.contains("arrastar-copia"));
    const destino = cardsEmOrdem.indexOf(alvo);
    cardsEmOrdem.splice(cardsEmOrdem.indexOf(card), 1);
    cardsEmOrdem.splice(destino, 0, card);
    cardsEmOrdem.forEach((item, indice) => {
        item.style.order = indice;
    });
}

function soltarNota(card) {
    const id = Number(card.querySelector("[data-id]").dataset.id);
    const idsAntes = notasNaOrdem().map((nota) => nota.id);
    const ids = cardsEmOrdem?.map((item) => Number(item.querySelector("[data-id]").dataset.id)) || idsAntes;
    if (ids.join() === idsAntes.join()) {
        atualizarNotas();
        return;
    }

    // Desfazer volta à ordem que estava: a própria, se já havia uma, ou a que estava na tela
    const antes = fotografarDados();
    if (!Notas.temOrdemPropria(notas)) antes.notas = Notas.definirOrdem(notas, idsAntes);
    const novaLista = Notas.definirOrdem(notas, ids);
    if (!Armazenamento.salvarNotas(novaLista)) {
        atualizarNotas();
        mostrarAviso("Não foi possível salvar. Verifique se o navegador permite armazenamento local.", "erro");
        return;
    }
    const trocouDeModo = ordemDasNotas() !== "minha";
    notas = novaLista;
    guardarEscolhaDaOrdem("minha");
    atualizarNotas();
    notasListaEl.querySelector(`.nota-card-abrir[data-id="${id}"]`)?.focus({ preventScroll: true });
    mostrarAvisoComDesfazer(trocouDeModo ? "Nota movida. As notas agora seguem a sua ordem." : "Nota movida.", antes);
}

// "Editada hoje", "Editada em 09/12/2026"
function textoEdicaoDaNota(nota) {
    const dia = Regras.dataISO(new Date(nota.atualizadaEm));
    return dia === hoje() ? "Editada hoje" : `Editada em ${Regras.formatarData(dia)}`;
}

function criarCardDaNota(nota) {
    const titulo = Notas.tituloDaNota(nota);
    const li = document.createElement("li");
    li.className = "nota-card";

    const abrir = document.createElement("button");
    abrir.type = "button";
    abrir.className = "nota-card-abrir";
    abrir.dataset.acao = "abrir-nota";
    abrir.dataset.id = nota.id;

    const nome = document.createElement("strong");
    nome.className = "nota-card-titulo";
    nome.textContent = titulo;
    abrir.append(nome);

    const resumo = Notas.resumoDaNota(nota);
    if (resumo) {
        const texto = document.createElement("span");
        texto.className = "nota-card-resumo";
        texto.textContent = resumo;
        abrir.append(texto);
    }

    const { total, feitas } = Notas.contarTarefas(nota);
    const rodape = document.createElement("small");
    rodape.className = "nota-card-rodape";
    rodape.textContent = [textoEdicaoDaNota(nota), ...(total ? [`${feitas}/${total} ${total === 1 ? "tarefa" : "tarefas"}`] : [])].join(" · ");
    abrir.append(rodape);

    const excluir = criarBotaoAcao("excluir-nota", "×", `Excluir ${titulo}`, nota.id);
    excluir.classList.add("btn-excluir");
    li.append(abrir, excluir);
    return li;
}

function tratarCliqueNasNotas(evento) {
    const botao = evento.target.closest("button[data-acao]");
    if (!botao) return;
    const id = Number(botao.dataset.id);
    if (botao.dataset.acao === "abrir-nota") abrirNota(notas.find((nota) => nota.id === id));
    else if (botao.dataset.acao === "excluir-nota") excluirNota(id);
}

// ---------- Notas: página aberta ----------

function iniciarNota() {
    const agora = new Date();
    abrirNota(Notas.criarNota(Notas.novoId(notas, agora.getTime()), agora.toISOString()), true);
}

function abrirNota(nota, nova = false) {
    if (!nota) return;
    notaAberta = nota;
    notaEhNova = nova;
    notaMudou = false;
    notaTituloEl.value = nota.titulo;
    notaDescricaoEl.value = nota.descricao;
    mostrarSituacaoDaNota(nova ? "" : textoEdicaoDaNota(nota));
    atualizarNotas();

    // Só depois de a página aparecer dá para medir a altura dos textos
    [notaTituloEl, notaDescricaoEl].forEach(EditorNotas.ajustarAltura);
    editorNotas.abrir(nota.blocos);
    window.scrollTo(0, 0);
    if (nova) notaTituloEl.focus();
}

function mostrarSituacaoDaNota(texto, erro = false) {
    notaSituacaoEl.textContent = texto;
    notaSituacaoEl.classList.toggle("erro", erro);
}

// Algo mudou na página: guarda e agenda a gravação para quando a digitação parar
function mudarNotaAberta(campos) {
    if (!notaAberta) return;
    notaAberta = { ...notaAberta, ...campos, atualizadaEm: new Date().toISOString() };
    notaMudou = true;
    clearTimeout(timerNota);
    timerNota = setTimeout(salvarNotaAberta, ESPERA_SALVAR_NOTA_MS);
}

// Grava a nota aberta, se algo mudou. Devolve false só se não conseguiu gravar.
function salvarNotaAberta() {
    clearTimeout(timerNota);
    if (!notaAberta || !notaMudou) return true;

    // Uma página em branco que nunca foi gravada não vira nota
    const jaGravada = notas.some((nota) => nota.id === notaAberta.id);
    if (jaGravada || !Notas.estaVazia(notaAberta)) {
        const novaLista = Notas.guardarNota(notas, notaAberta);
        if (!Armazenamento.salvarNotas(novaLista)) {
            mostrarSituacaoDaNota("Não foi possível salvar. O navegador pode estar sem espaço.", true);
            return false;
        }
        notas = novaLista;
        mostrarSituacaoDaNota("Salva");
    }
    notaMudou = false;
    return true;
}

// Grava e volta para os cards. Se não conseguir gravar, a nota continua aberta (devolve false).
function fecharNota() {
    if (!notaAberta) return true;
    if (!salvarNotaAberta()) {
        mostrarAviso("Não foi possível salvar a nota. Ela continua aberta: copie o texto antes de fechar a página.", "erro");
        return false;
    }
    // Criada agora e deixada em branco: não fica um card vazio
    if (notaEhNova && Notas.estaVazia(notaAberta)) {
        const semEla = Notas.excluirNota(notas, notaAberta.id);
        if (semEla.length !== notas.length && Armazenamento.salvarNotas(semEla)) notas = semEla;
    }
    notaAberta = null;
    atualizarNotas();
    return true;
}

async function excluirNota(id) {
    const nota = notaAberta?.id === id ? notaAberta : notas.find((item) => item.id === id);
    if (!nota) return;

    const gravada = notas.some((item) => item.id === id);
    if (gravada || !Notas.estaVazia(nota)) {
        const resumo = Notas.resumoDaNota(nota);
        const confirmou = await confirmar({
            tipo: TIPO_CONFIRMACAO.EXCLUIR,
            titulo: "Excluir esta nota?",
            texto: "A página inteira é apagada.",
            resumo: [[Notas.tituloDaNota(nota)], ...(resumo ? [[resumo]] : [])],
            alerta: ALERTA_EXCLUSAO,
            botao: "Excluir nota"
        });
        if (!confirmou) return;
    }

    if (gravada) salvarNotaAberta();
    const antes = fotografarDados();
    const novaLista = Notas.excluirNota(notas, id);
    if (!Armazenamento.salvarNotas(novaLista)) {
        mostrarAviso("Não foi possível excluir. Verifique se o navegador permite armazenamento local.", "erro");
        return;
    }
    clearTimeout(timerNota);
    notas = novaLista;
    notaAberta = null;
    notaMudou = false;
    atualizarNotas();
    if (gravada) mostrarAvisoComDesfazer(`Nota "${Notas.tituloDaNota(nota)}" excluída.`, antes);
}

function focarFimDoCampo(campo) {
    campo.focus();
    campo.setSelectionRange(campo.value.length, campo.value.length);
}

// Título e descrição: uma linha só (que quebra se for longa). Enter e as setas levam ao vizinho.
function prepararCampoDaNota(campo, nome, limite, irParaCima, irParaBaixo) {
    campo.maxLength = limite;
    campo.addEventListener("input", () => {
        if (/[\r\n]/.test(campo.value)) campo.value = campo.value.replace(/[\r\n]+/g, " "); // texto colado
        EditorNotas.ajustarAltura(campo);
        mudarNotaAberta({ [nome]: campo.value });
    });
    campo.addEventListener("keydown", (evento) => {
        if (evento.isComposing) return;
        const noFim = campo.selectionStart === campo.value.length;
        const noInicio = campo.selectionEnd === 0;
        if (evento.key === "Enter" || (evento.key === "ArrowDown" && noFim)) {
            evento.preventDefault();
            irParaBaixo();
        } else if (evento.key === "ArrowUp" && noInicio && irParaCima) {
            evento.preventDefault();
            irParaCima();
        }
    });
}

// ---------- Aviso rápido ----------

// Mostra uma mensagem por alguns segundos no canto da tela
function mostrarAviso(mensagem, tipo = "sucesso") {
    desfazivel = null;
    avisoTextoEl.textContent = mensagem;
    btnDesfazerEl.hidden = true;
    avisoEl.classList.toggle("erro", tipo === "erro");
    avisoEl.hidden = false;
    contarTempoDoAviso();
}

function contarTempoDoAviso() {
    clearTimeout(timerAviso);
    timerAviso = setTimeout(() => {
        avisoEl.hidden = true;
        desfazivel = null;
    }, desfazivel ? DURACAO_DESFAZER_MS : DURACAO_AVISO_MS);
}

// ---------- Desfazer ----------

// Os dados neste momento. As listas nunca são alteradas (cada mudança cria outra), então
// guardar a referência já é guardar uma cópia.
function fotografarDados() {
    return { movimentacoes, categorias, eventos, notas };
}

// Aviso de uma mudança que já foi feita, com o botão para voltar ao que era em "antes"
function mostrarAvisoComDesfazer(mensagem, antes) {
    mostrarAviso(mensagem);
    desfazivel = { antes, depois: fotografarDados() };
    btnDesfazerEl.hidden = false;
    contarTempoDoAviso();
}

function gravarDados(dados, nomes) {
    const GRAVAR = {
        movimentacoes: Armazenamento.salvarMovimentacoes,
        categorias: Armazenamento.salvarCategorias,
        eventos: Armazenamento.salvarEventos,
        notas: Armazenamento.salvarNotas
    };
    return nomes.every((nome) => GRAVAR[nome](dados[nome]));
}

// A categoria escolhida no formulário acompanha o desfazer: volta ao nome antigo (se foi
// renomeada) ou sai (se deixou de existir). Senão, registrar recriaria a categoria.
function voltarCategoriaDoFormulario(categoriasDeAntes) {
    const trocada = categoriasDeAntes.find((item) => Regras.mesmoNome(item.nome, categoriaEl.value));
    const categoria = categorias.find((item) => item.id === trocada?.id);
    const subTrocada = trocada?.subcategorias.find((item) => Regras.mesmoNome(item.nome, subcategoriaEl.value));
    const subcategoria = categoria?.subcategorias.find((item) => item.id === subTrocada?.id);
    categoriaEl.value = categoria?.nome || "";
    subcategoriaEl.value = subcategoria?.nome || "";
}

function desfazer() {
    if (!desfazivel) return;
    const { antes, depois } = desfazivel;
    const atuais = fotografarDados();
    const mudados = Object.keys(antes).filter((nome) => antes[nome] !== depois[nome]);

    // Algo novo foi gravado depois: voltar a lista antiga apagaria essa mudança
    if (mudados.some((nome) => atuais[nome] !== depois[nome])) {
        mostrarAviso("Não dá mais para desfazer: os dados já mudaram depois disso.", "erro");
        return;
    }
    if (!gravarDados(antes, mudados)) {
        gravarDados(atuais, mudados);
        mostrarAviso("Não foi possível desfazer. O navegador pode estar sem espaço.", "erro");
        return;
    }
    ({ movimentacoes, categorias, eventos, notas } = { ...atuais, ...Object.fromEntries(mudados.map((nome) => [nome, antes[nome]])) });

    if (mudados.includes("categorias")) voltarCategoriaDoFormulario(depois.categorias);

    // O que está aberto pode ter deixado de existir (ex.: veio na importação desfeita)
    if (idEmEdicao !== null) {
        if (movimentacoes.some((mov) => mov.id === idEmEdicao)) acompanharPagamentoNoFormulario();
        else sairModoEdicao();
    }
    if (notaAberta && !notaEhNova && !notas.some((nota) => nota.id === notaAberta.id)) {
        clearTimeout(timerNota);
        notaAberta = null;
        notaMudou = false;
    }
    atualizarTela();
    mostrarAviso("Desfeito.");
}

// ---------- Utilitários da tela ----------

function atualizarTela() {
    atualizarVisao();
    atualizarResumo();
    atualizarOpcoesMes();
    atualizarOpcoesCategoria();
    sincronizarCategorias();
    desenharLimites();
    atualizarSeletoresCategoria();
    atualizarHistorico();
    if (visao === VISAO.RELATORIOS) atualizarRelatorio();
    if (visao === VISAO.AGENDA) atualizarAgenda();
    if (visao === VISAO.NOTAS) atualizarNotas();
    atualizarLembreteDeBackup();
}

function atualizarContador() {
    contadorEl.textContent = `${descricaoEl.value.length}/${LIMITES.DESCRICAO_MAX}`;
}

function mostrarErro(mensagem) {
    erroEl.textContent = mensagem;
    erroEl.hidden = false;
}

function esconderErro() {
    erroEl.textContent = "";
    erroEl.hidden = true;
}

function hoje() {
    return Regras.dataISO(new Date());
}

function algumDialogoAberto() {
    return document.querySelector("dialog[open]") !== null;
}

// Gera um arquivo e faz o download por um link temporário
function baixarArquivo(conteudo, nome, tipo) {
    const arquivo = new Blob([conteudo], { type: tipo });
    const url = URL.createObjectURL(arquivo);
    const link = document.createElement("a");
    link.href = url;
    link.download = nome;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // O Safari ainda está lendo o arquivo neste momento: libera a memória só depois
    setTimeout(() => URL.revokeObjectURL(url), 60 * 1000);
}

// "38 KB", "1,2 MB"
function textoTamanho(caracteres) {
    const kb = caracteres / 1024;
    if (kb < 1024) return `${Math.max(1, Math.round(kb)).toLocaleString("pt-BR")} KB`;
    return `${(kb / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

// Grava a lista e, se deu certo, passa a usá-la. Devolve true/false.
function salvar(novaLista) {
    if (!Armazenamento.salvarMovimentacoes(novaLista)) return false;
    movimentacoes = novaLista;
    return true;
}

// Ícone SVG com os traços informados (ver ICONE)
function criarIcone(caminhos) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icone");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    caminhos.forEach((d) => {
        const caminho = document.createElementNS("http://www.w3.org/2000/svg", "path");
        caminho.setAttribute("d", d);
        svg.append(caminho);
    });
    return svg;
}

// "AAAA-MM" de hoje
function mesDeHoje() {
    return hoje().slice(0, 7);
}
