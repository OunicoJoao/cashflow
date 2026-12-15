/*
 * sw.js
 * Service worker: guarda os arquivos do CashFlow no aparelho, para ele abrir sem internet.
 * Os dados da pessoa NÃO passam por aqui (ficam no localStorage, veja js/storage.js).
 *
 * Todos os arquivos são guardados juntos, por versão: nunca se mistura um arquivo novo com um
 * antigo. O navegador só percebe que há versão nova quando ESTE arquivo muda; por isso
 * "node scripts/versao.js" atualiza as duas linhas abaixo (a publicação no GitHub faz isso sozinha).
 */

const VERSAO = "b584fb6f640b";
const ARQUIVOS = [
    "./",
    "manifest.webmanifest",
    "css/style.css",
    "fonts/poppins-latin-400-normal.woff2",
    "fonts/poppins-latin-500-normal.woff2",
    "fonts/poppins-latin-600-normal.woff2",
    "img/apple-touch-icon.png",
    "img/icone-192.png",
    "img/icone-512.png",
    "img/icone-mascara-512.png",
    "img/icone.svg",
    "js/agenda.js",
    "js/app.js",
    "js/arrastar.js",
    "js/calculadora.js",
    "js/editor-notas.js",
    "js/extrato.js",
    "js/graficos.js",
    "js/notas.js",
    "js/pwa.js",
    "js/recursos.js",
    "js/regras.js",
    "js/relatorios.js",
    "js/storage.js"
];

// O mesmo endereço (usuario.github.io) pode ter outros projetos: o nome inclui a pasta deste,
// para nunca apagar o que é de outro
const PREFIXO = `cashflow ${self.registration.scope} `;
const CACHE = PREFIXO + VERSAO;

const INICIO = new URL("./", self.registration.scope).href;
const PAGINAS = [INICIO, `${INICIO}index.html`];
const GUARDADOS = new Set(ARQUIVOS.map((arquivo) => new URL(arquivo, INICIO).href));

// Se um arquivo falhar, a instalação inteira falha e a versão anterior continua valendo
self.addEventListener("install", (evento) => {
    evento.waitUntil(caches.open(CACHE).then((cache) => (
        cache.addAll(ARQUIVOS.map((arquivo) => new Request(arquivo, { cache: "reload" })))
    )));
});

self.addEventListener("activate", (evento) => {
    evento.waitUntil(caches.keys().then((nomes) => Promise.all(
        nomes.filter((nome) => nome.startsWith(PREFIXO) && nome !== CACHE).map((nome) => caches.delete(nome))
    )));
});

// A versão nova espera a pessoa clicar em "Atualizar" (js/pwa.js) ou fechar o app
self.addEventListener("message", (evento) => {
    if (evento.data === "ativar") self.skipWaiting();
});

self.addEventListener("fetch", (evento) => {
    if (evento.request.method !== "GET") return;
    const url = new URL(evento.request.url);
    const endereco = url.origin + url.pathname;
    const procurado = PAGINAS.includes(endereco) ? INICIO : endereco;
    if (!GUARDADOS.has(procurado)) return; // não é do app: segue normalmente pela internet

    evento.respondWith(caches.open(CACHE)
        .then((cache) => cache.match(procurado))
        .then((resposta) => resposta || fetch(evento.request)));
});
