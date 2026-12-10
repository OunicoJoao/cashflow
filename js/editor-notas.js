/*
 * editor-notas.js
 * Editor das Notas: desenha os blocos de uma página e reage ao que a pessoa digita.
 * - "/" abre o menu de elementos (títulos, listas, checklist...); o botão "+" faz o mesmo
 * - Enter cria o próximo bloco; Backspace no começo desfaz o tipo ou junta com o de cima
 * - Ctrl+Z e Ctrl+Y desfazem e refazem (histórico próprio: criar e juntar blocos redesenha
 *   os campos, e o desfazer do navegador não sobrevive a isso)
 *
 * O que cada tecla faz com os blocos está em notas.js (funções puras). Este arquivo não
 * conhece o armazenamento nem o resto da tela: avisa as mudanças por "aoMudar".
 *
 * Cada bloco é um <textarea> que cresce com o texto: só entra texto puro, nunca HTML.
 */

/* exported EditorNotas */
/* global Notas */
const EditorNotas = (function () {
    "use strict";

    const { TIPO } = Notas;

    const MAX_HISTORICO = 200;

    // Letras digitadas em seguida, no mesmo bloco, são desfeitas de uma vez
    const PAUSA_DO_HISTORICO_MS = 800;

    const PLACEHOLDER = Object.freeze({
        [TIPO.TEXTO]: "Escreva, ou digite / para inserir um elemento",
        [TIPO.TITULO_1]: "Título 1",
        [TIPO.TITULO_2]: "Título 2",
        [TIPO.TITULO_3]: "Título 3",
        [TIPO.LISTA]: "Item da lista",
        [TIPO.NUMERADA]: "Item da lista",
        [TIPO.TAREFA]: "Tarefa",
        [TIPO.CITACAO]: "Citação"
    });

    // Navegadores com "field-sizing" aumentam o campo sozinhos (css/style.css); nos outros, é aqui
    const cresceSozinho = typeof CSS !== "undefined" && CSS.supports("field-sizing", "content");

    function ajustarAltura(campo) {
        if (cresceSozinho) return;
        campo.style.height = "auto";
        campo.style.height = `${campo.scrollHeight}px`;
    }

    function criarElemento(nome, classe) {
        const elemento = document.createElement(nome);
        elemento.className = classe;
        return elemento;
    }

    // container: onde os blocos aparecem
    // aoMudar(blocos): chamada a cada mudança
    // aoSairPorCima(): seta para cima (ou Backspace) no primeiro bloco
    function criar(container, { aoMudar, aoSairPorCima }) {
        let blocos = [Notas.criarBloco()];
        let passado = [];
        let futuro = [];
        let ultimaDigitacao = { indice: -1, quando: 0 };

        // Menu "/" aberto: { indice, comando, opcoes, ativa } ou null.
        // comandoIgnorado: a "/" que a pessoa fechou com Esc (o menu não volta para ela)
        let menu = null;
        let comandoIgnorado = null;

        const menuEl = criarElemento("div", "menu-elementos");
        menuEl.id = "menu-elementos";
        menuEl.setAttribute("role", "listbox");
        menuEl.setAttribute("aria-label", "Inserir elemento");
        menuEl.hidden = true;

        // ---------- Desenhar ----------

        function campoDoBloco(indice) {
            return container.querySelector(`.bloco[data-indice="${indice}"] .bloco-texto`);
        }

        function criarLinha(bloco, indice) {
            const linha = criarElemento("div", `bloco ${bloco.tipo}`);
            linha.dataset.indice = indice;

            const mais = criarElemento("button", "bloco-mais");
            mais.type = "button";
            mais.textContent = "+";
            mais.title = "Inserir elemento";
            mais.setAttribute("aria-label", "Inserir elemento");
            linha.append(mais);

            if (bloco.tipo === TIPO.DIVISOR) {
                linha.append(criarElemento("hr", "bloco-divisor"));
                return linha;
            }
            if (bloco.tipo === TIPO.LISTA || bloco.tipo === TIPO.NUMERADA) {
                const marcador = criarElemento("span", "bloco-marcador");
                marcador.setAttribute("aria-hidden", "true");
                marcador.textContent = bloco.tipo === TIPO.LISTA ? "•" : `${Notas.numeroDoItem(blocos, indice)}.`;
                linha.append(marcador);
            }
            if (bloco.tipo === TIPO.TAREFA) {
                const caixa = criarElemento("input", "bloco-caixa");
                caixa.type = "checkbox";
                caixa.checked = bloco.marcado;
                caixa.setAttribute("aria-label", bloco.texto ? `Concluir: ${bloco.texto}` : "Concluir tarefa");
                linha.classList.toggle("feita", bloco.marcado);
                linha.append(caixa);
            }

            const campo = criarElemento("textarea", "bloco-texto");
            campo.rows = 1;
            campo.value = bloco.texto;
            campo.placeholder = PLACEHOLDER[bloco.tipo];
            campo.setAttribute("aria-label", Notas.ELEMENTOS.find((item) => item.tipo === bloco.tipo).nome);
            linha.append(campo);
            return linha;
        }

        function desenhar(foco = null) {
            fecharMenu();
            container.replaceChildren(...blocos.map(criarLinha), menuEl);
            container.classList.toggle("bloco-unico", blocos.length === 1);
            container.querySelectorAll(".bloco-texto").forEach(ajustarAltura);
            if (foco) focar(foco.indice, foco.posicao);
        }

        function focar(indice, posicao) {
            const campo = campoDoBloco(indice);
            if (!campo) return;
            campo.focus({ preventScroll: true });
            campo.setSelectionRange(posicao, posicao);
            campo.closest(".bloco").scrollIntoView({ block: "nearest" });
        }

        // ---------- Mudanças e histórico ----------

        function fotografar() {
            const linha = document.activeElement?.closest?.(".bloco");
            const campo = linha && container.contains(linha) ? document.activeElement : null;
            return {
                blocos,
                foco: linha && campo ? { indice: Number(linha.dataset.indice), posicao: campo.selectionStart ?? 0 } : null
            };
        }

        function guardarNoHistorico() {
            passado.push(fotografar());
            if (passado.length > MAX_HISTORICO) passado.shift();
            futuro = [];
            ultimaDigitacao = { indice: -1, quando: 0 };
        }

        // Aplica o resultado de uma função de notas.js ({ blocos, foco }, ou null = nada a fazer)
        function aplicar(resultado) {
            if (!resultado) return false;
            guardarNoHistorico();
            blocos = resultado.blocos;
            desenhar(resultado.foco);
            aoMudar(blocos);
            return true;
        }

        function irNoHistorico(origem, destino) {
            const foto = origem.pop();
            if (!foto) return;
            destino.push(fotografar());
            blocos = foto.blocos;
            ultimaDigitacao = { indice: -1, quando: 0 };
            desenhar(foto.foco);
            aoMudar(blocos);
        }

        // ---------- Menu "/" ----------

        function fecharMenu() {
            menu = null;
            menuEl.hidden = true;
            container.querySelectorAll("[aria-activedescendant]").forEach((campo) => {
                campo.removeAttribute("aria-activedescendant");
                campo.removeAttribute("aria-controls");
            });
        }

        function atualizarMenu(indice, campo) {
            const comando = campo.selectionStart === campo.selectionEnd
                ? Notas.procurarComando(campo.value, campo.selectionStart)
                : null;
            if (!comando) {
                comandoIgnorado = null;
                fecharMenu();
                return;
            }
            if (comandoIgnorado?.indice === indice && comandoIgnorado.inicio === comando.inicio) return;

            const opcoes = Notas.filtrarElementos(comando.termo);
            if (opcoes.length === 0) {
                fecharMenu();
                return;
            }
            menu = { indice, comando, opcoes, ativa: 0 };
            desenharMenu(campo);
        }

        function desenharMenu(campo) {
            menuEl.replaceChildren(...menu.opcoes.map((item, posicao) => {
                const opcao = criarElemento("div", "menu-elemento");
                opcao.id = `elemento-${item.tipo}`;
                opcao.dataset.posicao = posicao;
                opcao.setAttribute("role", "option");
                const simbolo = criarElemento("span", "menu-elemento-simbolo");
                simbolo.setAttribute("aria-hidden", "true");
                simbolo.textContent = item.simbolo;
                const textos = criarElemento("span", "menu-elemento-textos");
                const detalhe = document.createElement("small");
                detalhe.textContent = item.detalhe;
                textos.append(item.nome, detalhe);
                opcao.append(simbolo, textos);
                return opcao;
            }));
            menuEl.hidden = false;
            campo.setAttribute("aria-controls", menuEl.id);

            // Embaixo do bloco; em cima, se embaixo não couber na tela
            const linha = campo.closest(".bloco");
            const { top, bottom } = linha.getBoundingClientRect();
            const altura = menuEl.offsetHeight;
            const cabeEmbaixo = bottom + altura + 8 <= window.innerHeight;
            menuEl.style.top = cabeEmbaixo || top < altura + 8
                ? `${linha.offsetTop + linha.offsetHeight + 4}px`
                : `${linha.offsetTop - altura - 4}px`;
            destacarOpcao(campo);
        }

        function destacarOpcao(campo) {
            [...menuEl.children].forEach((opcao, posicao) => {
                const ativa = posicao === menu.ativa;
                opcao.setAttribute("aria-selected", String(ativa));
                if (!ativa) return;
                campo.setAttribute("aria-activedescendant", opcao.id);
                // Rola só a lista do menu, não a página
                if (opcao.offsetTop < menuEl.scrollTop) {
                    menuEl.scrollTop = opcao.offsetTop;
                } else if (opcao.offsetTop + opcao.offsetHeight > menuEl.scrollTop + menuEl.clientHeight) {
                    menuEl.scrollTop = opcao.offsetTop + opcao.offsetHeight - menuEl.clientHeight;
                }
            });
        }

        function escolherElemento(posicao) {
            const { indice, comando, opcoes } = menu;
            aplicar(Notas.inserirElemento(blocos, indice, comando, opcoes[posicao].tipo));
        }

        // Botão "+": escreve a "/" por você, no próprio bloco (se está vazio) ou num novo, abaixo
        function inserirPeloBotao(indice) {
            const bloco = blocos[indice];
            const usarEste = bloco.tipo !== TIPO.DIVISOR && !bloco.texto;
            const novo = usarEste ? { ...bloco, texto: "/" } : Notas.criarBloco(TIPO.TEXTO, "/");
            const destino = usarEste ? indice : indice + 1;
            aplicar({
                blocos: [...blocos.slice(0, destino), novo, ...blocos.slice(indice + 1)],
                foco: { indice: destino, posicao: 1 }
            });
            comandoIgnorado = null;
            atualizarMenu(destino, campoDoBloco(destino));
        }

        // Devolve true se a tecla era do menu
        function tratarTeclaDoMenu(evento, campo) {
            const total = menu.opcoes.length;
            switch (evento.key) {
            case "ArrowDown":
                menu.ativa = (menu.ativa + 1) % total;
                destacarOpcao(campo);
                return true;
            case "ArrowUp":
                menu.ativa = (menu.ativa + total - 1) % total;
                destacarOpcao(campo);
                return true;
            case "Enter":
            case "Tab":
                escolherElemento(menu.ativa);
                return true;
            case "Escape":
                comandoIgnorado = { indice: menu.indice, inicio: menu.comando.inicio };
                fecharMenu();
                return true;
            default:
                return false;
            }
        }

        // ---------- Teclado ----------

        // Vai para o bloco de texto de cima (-1) ou de baixo (1), pulando os divisores
        function irParaVizinho(indice, sentido, posicao) {
            let destino = indice + sentido;
            while (blocos[destino]?.tipo === TIPO.DIVISOR) destino += sentido;
            if (blocos[destino]) focar(destino, Math.min(posicao, blocos[destino].texto.length));
            else if (sentido < 0) aoSairPorCima();
        }

        // Setas ↑ e ↓: dentro de um texto de várias linhas o cursor anda normalmente;
        // quando não tem mais para onde ir, passa para o bloco vizinho
        function tratarSeta(evento, indice, campo) {
            const sentido = evento.key === "ArrowUp" ? -1 : 1;
            const posicao = campo.selectionStart;
            const estilo = getComputedStyle(campo);
            const umaLinha = campo.scrollHeight < parseFloat(estilo.lineHeight) * 2;
            if (umaLinha) {
                evento.preventDefault();
                irParaVizinho(indice, sentido, posicao);
                return;
            }
            setTimeout(() => {
                if (document.activeElement === campo && campo.selectionStart === posicao) {
                    irParaVizinho(indice, sentido, sentido < 0 ? Infinity : 0);
                }
            });
        }

        function tratarTecla(evento) {
            const campo = evento.target.closest(".bloco-texto");
            if (evento.isComposing) return;

            const tecla = evento.key.toLowerCase();
            if ((evento.ctrlKey || evento.metaKey) && !evento.altKey && (tecla === "z" || tecla === "y")) {
                evento.preventDefault();
                if (tecla === "y" || evento.shiftKey) irNoHistorico(futuro, passado);
                else irNoHistorico(passado, futuro);
                return;
            }
            if (!campo || evento.ctrlKey || evento.metaKey || evento.altKey) return;

            if (menu && tratarTeclaDoMenu(evento, campo)) {
                evento.preventDefault();
                evento.stopPropagation(); // o Esc fecha só o menu
                return;
            }
            if (evento.shiftKey) return; // Shift+Enter quebra a linha dentro do bloco

            const indice = Number(campo.closest(".bloco").dataset.indice);
            const { selectionStart: inicio, selectionEnd: fim } = campo;
            switch (evento.key) {
            case "Enter":
                evento.preventDefault();
                aplicar(Notas.dividirBloco(blocos, indice, inicio, fim));
                break;
            case "Backspace":
                if (inicio === 0 && fim === 0 && aplicar(Notas.apagarParaTras(blocos, indice))) evento.preventDefault();
                break;
            case "Delete":
                if (inicio === campo.value.length && fim === inicio
                    && aplicar(Notas.apagarParaFrente(blocos, indice))) evento.preventDefault();
                break;
            case "ArrowUp":
            case "ArrowDown":
                if (inicio === fim) tratarSeta(evento, indice, campo);
                break;
            }
        }

        // ---------- Digitar, colar e clicar ----------

        function tratarDigitacao(evento) {
            const campo = evento.target.closest(".bloco-texto");
            if (!campo) return;
            const indice = Number(campo.closest(".bloco").dataset.indice);

            const agora = Date.now();
            if (ultimaDigitacao.indice !== indice || agora - ultimaDigitacao.quando > PAUSA_DO_HISTORICO_MS) {
                guardarNoHistorico();
            }
            futuro = [];
            ultimaDigitacao = { indice, quando: agora };

            blocos = blocos.map((bloco, i) => (i === indice ? { ...bloco, texto: campo.value } : bloco));
            ajustarAltura(campo);

            // "- ", "# ", "[] "...: só quando o espaço acabou de ser digitado
            if (evento.data?.endsWith(" ") && aplicar(Notas.aplicarAtalho(blocos, indice, campo.selectionStart))) return;

            aoMudar(blocos);
            atualizarMenu(indice, campo);
        }

        function tratarColar(evento) {
            const campo = evento.target.closest(".bloco-texto");
            if (!campo) return;
            const indice = Number(campo.closest(".bloco").dataset.indice);
            const colado = evento.clipboardData?.getData("text/plain") || "";
            if (aplicar(Notas.colarLinhas(blocos, indice, campo.selectionStart, campo.selectionEnd, colado))) {
                evento.preventDefault();
            }
        }

        function tratarClique(evento) {
            const linha = evento.target.closest(".bloco");
            if (evento.target.closest(".bloco-mais")) {
                inserirPeloBotao(Number(linha.dataset.indice));
            } else if (evento.target === container) {
                focarFim(); // espaço em branco da página
            } else if (menu) {
                const campo = evento.target.closest(".bloco-texto");
                if (campo) atualizarMenu(Number(linha.dataset.indice), campo);
            }
        }

        function tratarCaixa(evento) {
            const caixa = evento.target.closest(".bloco-caixa");
            if (!caixa) return;
            const linha = caixa.closest(".bloco");
            guardarNoHistorico();
            blocos = Notas.alternarTarefa(blocos, Number(linha.dataset.indice));
            linha.classList.toggle("feita", caixa.checked); // sem redesenhar: o foco fica na caixinha
            aoMudar(blocos);
        }

        function focarFim() {
            const ultimo = blocos.length - 1;
            if (blocos[ultimo].tipo === TIPO.DIVISOR) {
                aplicar({ blocos: [...blocos, Notas.criarBloco()], foco: { indice: ultimo + 1, posicao: 0 } });
                return;
            }
            focar(ultimo, blocos[ultimo].texto.length);
        }

        container.addEventListener("keydown", tratarTecla);
        container.addEventListener("input", tratarDigitacao);
        container.addEventListener("paste", tratarColar);
        container.addEventListener("click", tratarClique);
        container.addEventListener("change", tratarCaixa);
        container.addEventListener("keyup", (evento) => {
            // O cursor saiu de perto da "/": o menu fecha
            if (!menu || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(evento.key)) return;
            atualizarMenu(menu.indice, campoDoBloco(menu.indice));
        });
        container.addEventListener("focusout", (evento) => {
            if (menu && !container.contains(evento.relatedTarget)) fecharMenu();
        });

        // O clique no menu não pode tirar o foco do texto
        menuEl.addEventListener("pointerdown", (evento) => evento.preventDefault());
        menuEl.addEventListener("mousedown", (evento) => evento.preventDefault());
        menuEl.addEventListener("click", (evento) => {
            const opcao = evento.target.closest(".menu-elemento");
            if (!opcao || !menu) return;
            evento.stopPropagation();
            escolherElemento(Number(opcao.dataset.posicao));
        });

        if (!cresceSozinho) {
            window.addEventListener("resize", () => container.querySelectorAll(".bloco-texto").forEach(ajustarAltura));
        }

        return Object.freeze({
            // Mostra os blocos de outra nota, com o histórico zerado
            abrir(novos) {
                blocos = novos;
                passado = [];
                futuro = [];
                comandoIgnorado = null;
                ultimaDigitacao = { indice: -1, quando: 0 };
                desenhar();
            },
            focarInicio() {
                irParaVizinho(-1, 1, 0);
            }
        });
    }

    return Object.freeze({ criar, ajustarAltura });
})();
