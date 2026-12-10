/*
 * versao.js
 * Atualiza no sw.js a lista de arquivos do app e a versão (calculada pelo conteúdo deles).
 * Rodar com: node scripts/versao.js
 *
 * É a mudança no sw.js que faz os aparelhos de quem já usa o CashFlow baixarem a versão nova.
 * A publicação (.github/workflows/publicar.yml) roda isto sozinha antes de enviar o site.
 */

const { createHash } = require("node:crypto");
const { readFileSync, readdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const RAIZ = join(__dirname, "..");
const PASTAS = ["css", "fonts", "img", "js"];
const EXTENSOES = /\.(css|js|png|svg|woff2)$/;

// "./" é o index.html
function listarArquivos() {
    return [
        "./",
        "manifest.webmanifest",
        ...PASTAS.flatMap((pasta) => readdirSync(join(RAIZ, pasta))
            .filter((nome) => EXTENSOES.test(nome))
            .sort()
            .map((nome) => `${pasta}/${nome}`))
    ];
}

// O final de linha não conta: a versão é a mesma no Windows (CRLF) e no servidor (LF)
function calcularVersao(arquivos) {
    const soma = createHash("sha256");
    arquivos.forEach((arquivo) => {
        const conteudo = readFileSync(join(RAIZ, arquivo === "./" ? "index.html" : arquivo));
        soma.update(arquivo);
        soma.update(/\.(png|woff2)$/.test(arquivo) ? conteudo : conteudo.toString("utf8").replace(/\r\n/g, "\n"));
    });
    return soma.digest("hex").slice(0, 12);
}

function atualizar() {
    const caminho = join(RAIZ, "sw.js");
    const arquivos = listarArquivos();
    const versao = calcularVersao(arquivos);
    const lista = arquivos.map((arquivo) => `    ${JSON.stringify(arquivo)}`).join(",\n");
    const atual = readFileSync(caminho, "utf8").replace(/\r\n/g, "\n");
    writeFileSync(caminho, atual
        .replace(/^const VERSAO = .*;$/m, `const VERSAO = "${versao}";`)
        .replace(/^const ARQUIVOS = \[[^\]]*\];$/m, `const ARQUIVOS = [\n${lista}\n];`));
    console.log(`sw.js: versão ${versao}, ${arquivos.length} arquivos`);
}

if (require.main === module) atualizar();

module.exports = { listarArquivos };
