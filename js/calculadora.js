/*
 * calculadora.js
 * Regras da calculadora: o que cada tecla faz com a conta e como o resultado é calculado.
 *
 * Igual ao regras.js: só funções puras (nada de tela), testadas em tests/calculadora.test.js.
 * A conta nunca é executada como código (nada de eval): é uma lista de números e sinais.
 *
 * Estado: { itens, conta, erro }
 *   itens: números (texto com vírgula, ex.: "12,5", "-3", "10%") e sinais, alternados:
 *          posição par = número, ímpar = sinal. Por isso um "-" em posição par é o começo
 *          de um número negativo, e não o sinal de menos.
 *   conta: a conta que deu o resultado mostrado ("2 + 3 ="), ou "" enquanto se digita
 *   erro:  mensagem no lugar do resultado, ou ""
 *
 * × e ÷ são feitos antes de + e −. A porcentagem segue as calculadoras comuns:
 *   200 + 10% = 220 (10% de 200)  |  200 × 10% = 20
 */

/* exported Calculadora */
const Calculadora = (function () {
    "use strict";

    const SINAIS = Object.freeze(["+", "-", "×", "÷"]);

    // Acima disso o JavaScript começa a errar os centavos
    const MAX_DIGITOS = 13;
    const MAX_CASAS = 10;

    // Teclas do teclado com outro nome na calculadora
    const TECLADO = Object.freeze({
        ".": ",", "*": "×", x: "×", X: "×", "/": "÷", Enter: "=", Backspace: "apagar", Delete: "limpar", c: "limpar", C: "limpar"
    });

    const ERRO = Object.freeze({
        DIVISAO_POR_ZERO: "Não dá para dividir por zero",
        GRANDE_DEMAIS: "Número grande demais"
    });

    const INICIAL = Object.freeze({ itens: Object.freeze([]), conta: "", erro: "" });

    // Esperando um número: conta vazia ou terminada em sinal
    function esperaNumero(itens) {
        return itens.length % 2 === 0;
    }

    function contarDigitos(numero) {
        return numero.replace(/\D/g, "").length;
    }

    function editando(itens) {
        return { itens, conta: "", erro: "" };
    }

    // Troca o último item da conta
    function trocarUltimo(itens, novo) {
        return editando([...itens.slice(0, -1), novo]);
    }

    // ---------- Números ----------

    // "1234,5" -> 1234.5 | "10%" -> 10 (a porcentagem é tratada em calcular)
    function lerNumero(item) {
        return Number(item.replace("%", "").replace(",", "."));
    }

    // 1234.5 -> "1234,5", sem restos do ponto flutuante (0.1 + 0.2 vira "0,3")
    function escreverNumero(numero) {
        const inteiros = String(Math.trunc(Math.abs(numero))).length;
        const casas = Math.max(0, Math.min(MAX_CASAS, 15 - inteiros));
        const texto = numero.toFixed(casas).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
        return texto === "-0" ? "0" : texto.replace(".", ",");
    }

    // "-1234567,8%" -> "−1.234.567,8%"
    function formatarNumero(item) {
        const [, negativo, inteiro, resto] = /^(-?)(\d*)(.*)$/.exec(item);
        return (negativo ? "−" : "") + inteiro.replace(/\B(?=(\d{3})+$)/g, ".") + resto;
    }

    // ---------- Teclas ----------

    function digitarNumero({ itens, conta, erro }, digito) {
        const ultimo = itens[itens.length - 1];
        // Depois de um resultado (ou erro), um número começa outra conta
        if (conta || erro) return editando([digito]);
        if (esperaNumero(itens)) return editando([...itens, digito]);
        if (ultimo.endsWith("%") || contarDigitos(ultimo) >= MAX_DIGITOS) return editando(itens);
        // "0" seguido de "5" é "5", não "05"
        return trocarUltimo(itens, ultimo.replace(/^(-?)0$/, "$1") + digito);
    }

    function digitarVirgula({ itens, conta, erro }) {
        const ultimo = itens[itens.length - 1];
        if (conta || erro) return editando(["0,"]);
        if (esperaNumero(itens)) return editando([...itens, "0,"]);
        if (/[,%]/.test(ultimo)) return editando(itens);
        return trocarUltimo(itens, ultimo === "-" ? "-0," : `${ultimo},`);
    }

    // Depois de um resultado, o sinal continua a conta a partir dele
    function digitarSinal({ itens, erro }, sinal) {
        if (erro) return INICIAL;
        const ultimo = itens[itens.length - 1];
        if (esperaNumero(itens)) {
            // "−" no começo ou depois de × e ÷ (5 × −3) é do próximo número
            if (sinal === "-" && [undefined, "×", "÷"].includes(ultimo)) return editando([...itens, "-"]);
            return ultimo === undefined ? INICIAL : trocarUltimo(itens, sinal);
        }
        // Só o "−" do número negativo, ainda sem dígitos: o novo sinal fica no lugar dos dois
        if (ultimo === "-") {
            if (sinal === "-") return editando(itens);
            return itens.length === 1 ? INICIAL : editando([...itens.slice(0, -2), sinal]);
        }
        return editando([...itens.slice(0, -1), ultimo.replace(/,$/, ""), sinal]);
    }

    function digitarPorcentagem({ itens, erro }) {
        const ultimo = itens[itens.length - 1];
        if (erro) return INICIAL;
        if (esperaNumero(itens) || ultimo === "-" || ultimo.endsWith("%")) return editando(itens);
        return trocarUltimo(itens, `${ultimo.replace(/,$/, "")}%`);
    }

    function apagar({ itens, conta, erro }) {
        const ultimo = itens[itens.length - 1];
        if (conta || erro || ultimo === undefined) return INICIAL;
        const menor = ultimo.slice(0, -1);
        return menor ? trocarUltimo(itens, menor) : editando(itens.slice(0, -1));
    }

    // ---------- Calcular ----------

    // Tira o que ficou pela metade no fim: "5 +" e "5 × −" viram "5"
    function completar(itens) {
        const semNumero = itens[itens.length - 1] === "-" && !esperaNumero(itens) ? itens.slice(0, -1) : itens;
        return esperaNumero(semNumero) ? semNumero.slice(0, -1) : semNumero;
    }

    // itens completos (número, sinal, número...) -> número. Divisão por zero dá Infinity ou NaN.
    function calcular(itens) {
        let total = 0;
        for (let i = 0; i < itens.length;) {
            // Um termo: números ligados por × e ÷
            const sinal = i === 0 ? "+" : itens[i - 1];
            const sozinho = !["×", "÷"].includes(itens[i + 1]);
            const porcento = itens[i].endsWith("%");
            let termo = lerNumero(itens[i]) / (porcento ? 100 : 1);
            // 200 + 10%: a porcentagem é do que veio antes
            if (porcento && sozinho && i > 0) termo *= total;

            while (["×", "÷"].includes(itens[i + 1])) {
                const fator = lerNumero(itens[i + 2]) / (itens[i + 2].endsWith("%") ? 100 : 1);
                termo = itens[i + 1] === "×" ? termo * fator : termo / fator;
                i += 2;
            }
            total += sinal === "-" ? -termo : termo;
            i += 2;
        }
        return total;
    }

    function igual(estado) {
        if (estado.conta || estado.erro) return estado;
        const itens = completar(estado.itens);
        // Um número sozinho já é o resultado dele
        if (itens.length === 0) return estado;
        if (itens.length === 1 && !itens[0].endsWith("%")) return editando(itens);

        const conta = `${formatarConta(itens)} =`;
        const resultado = calcular(itens);
        if (!Number.isFinite(resultado)) return { itens: [], conta, erro: ERRO.DIVISAO_POR_ZERO };
        if (Math.abs(resultado) >= 10 ** MAX_DIGITOS) return { itens: [], conta, erro: ERRO.GRANDE_DEMAIS };
        return { itens: [escreverNumero(resultado)], conta, erro: "" };
    }

    // ---------- Mostrar ----------

    // ["1234,5", "×", "-2"] -> "1.234,5 × −2"
    function formatarConta(itens) {
        return itens.map((item, posicao) => (posicao % 2 ? item.replace("-", "−") : formatarNumero(item))).join(" ");
    }

    // O que aparece no visor: { conta, valor }
    function mostrar({ itens, conta, erro }) {
        return { conta, valor: erro || formatarConta(itens) || "0" };
    }

    // tecla: "0" a "9", ",", "+", "-", "×", "÷", "%", "=", "apagar" ou "limpar"
    function apertar(estado, tecla) {
        if (/^\d$/.test(tecla)) return digitarNumero(estado, tecla);
        if (SINAIS.includes(tecla)) return digitarSinal(estado, tecla);
        switch (tecla) {
        case ",": return digitarVirgula(estado);
        case "%": return digitarPorcentagem(estado);
        case "=": return igual(estado);
        case "apagar": return apagar(estado);
        case "limpar": return INICIAL;
        default: return estado;
        }
    }

    // Tecla do teclado -> tecla da calculadora (null se não for dela)
    function lerTeclado(tecla) {
        if (/^[\d+\-%=,]$/.test(tecla)) return tecla;
        return Object.hasOwn(TECLADO, tecla) ? TECLADO[tecla] : null;
    }

    return Object.freeze({ INICIAL, ERRO, MAX_DIGITOS, apertar, mostrar, lerTeclado });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = Calculadora;
}
