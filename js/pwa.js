/*
 * pwa.js
 * CashFlow como aplicativo instalável: registra o service worker (sw.js, que faz o app abrir
 * sem internet), oferece a instalação e avisa quando há uma versão nova.
 *
 * Não mexe na tela: quem usa passa as funções em Pwa.iniciar (veja app.js).
 * Abrindo o index.html direto do computador (file://), nada disso existe e o app funciona igual.
 */

/* exported Pwa */
const Pwa = (function () {
    "use strict";

    const INTERVALO_VERIFICACAO_MS = 60 * 60 * 1000;

    // O navegador avisa que dá para instalar logo no começo: guarda o pedido até a tela ficar pronta
    let pedidoDeInstalacao = null;
    let registro = null;
    let aoMudarInstalacao = () => {};

    window.addEventListener("beforeinstallprompt", (evento) => {
        evento.preventDefault();
        pedidoDeInstalacao = evento;
        aoMudarInstalacao();
    });
    window.addEventListener("appinstalled", () => {
        pedidoDeInstalacao = null;
        protegerDados();
        aoMudarInstalacao();
    });

    // Aberto pelo ícone, em janela própria (navigator.standalone é o do iPhone)
    function estaInstalado() {
        return window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    }

    // No iPhone e no iPad não existe botão de instalar: é pelo menu Compartilhar.
    // O iPad se apresenta como Mac, mas tem tela de toque.
    function ehAppleMovel() {
        return /iphone|ipad|ipod/i.test(navigator.userAgent)
            || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    }

    function naInternet() {
        return location.protocol === "https:" || location.protocol === "http:";
    }

    // "botao" (o navegador instala), "instrucoes" (iPhone e iPad) ou null (não dá, ou já está instalado)
    function modoDeInstalar() {
        if (estaInstalado()) return null;
        if (pedidoDeInstalacao) return "botao";
        return naInternet() && ehAppleMovel() ? "instrucoes" : null;
    }

    async function instalar() {
        const pedido = pedidoDeInstalacao;
        if (!pedido) return;
        pedidoDeInstalacao = null; // cada pedido só pode ser usado uma vez
        await pedido.prompt();
        aoMudarInstalacao();
    }

    // Pede ao navegador para não apagar os dados do app quando faltar espaço no aparelho
    function protegerDados() {
        navigator.storage?.persist?.().catch(() => {});
    }

    // No computador de quem desenvolve, o cache esconderia as alterações: só com ?pwa no endereço
    function usaServiceWorker() {
        const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
        return "serviceWorker" in navigator && naInternet()
            && (!local || new URLSearchParams(location.search).has("pwa"));
    }

    async function registrar(aoHaverVersaoNova) {
        try {
            registro = await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
        } catch (erro) {
            console.error("CashFlow: não foi possível preparar o uso sem internet.", erro);
            return;
        }

        // Só é "versão nova" se já havia uma controlando a página (senão é a primeira visita)
        const avisar = () => {
            if (registro.waiting && navigator.serviceWorker.controller) aoHaverVersaoNova();
        };
        avisar();
        registro.addEventListener("updatefound", () => {
            registro.installing?.addEventListener("statechange", avisar);
        });

        // Um app instalado pode ficar dias aberto: ao voltar para ele, procura uma versão nova
        let ultimaVerificacao = Date.now();
        document.addEventListener("visibilitychange", () => {
            if (document.hidden || Date.now() - ultimaVerificacao < INTERVALO_VERIFICACAO_MS) return;
            ultimaVerificacao = Date.now();
            registro.update().catch(() => {}); // sem internet: tenta na próxima
        });
    }

    // Passa para a versão nova e recarrega a página
    function atualizar() {
        navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
        if (registro?.waiting) registro.waiting.postMessage("ativar");
        else location.reload(); // outra janela já atualizou
    }

    // opcoes: { aoMudarInstalacao(), aoHaverVersaoNova() }
    function iniciar(opcoes) {
        aoMudarInstalacao = opcoes.aoMudarInstalacao;
        aoMudarInstalacao();
        if (estaInstalado()) protegerDados();
        if (usaServiceWorker()) registrar(opcoes.aoHaverVersaoNova);
    }

    return Object.freeze({ iniciar, modoDeInstalar, instalar, atualizar });
})();
