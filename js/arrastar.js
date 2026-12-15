/*
 * arrastar.js
 * Arrastar e soltar com o mouse ou com o dedo. Não sabe o que está sendo arrastado: quem usa
 * diz quais elementos se movem, onde podem ser soltos e o que fazer ao soltar.
 *
 * O arrastar nativo do navegador (draggable) não funciona com o dedo, por isso aqui são
 * usados os eventos de ponteiro:
 * - Mouse: começa depois de andar alguns pixels, então um clique simples continua um clique.
 * - Dedo: começa depois de segurar um instante, então deslizar continua rolando a página.
 * Esc cancela. Perto da borda de cima ou de baixo, a página rola sozinha.
 */

/* exported Arrastar */
const Arrastar = (function () {
    "use strict";

    const DISTANCIA_MOUSE = 6;    // pixels até o mouse começar a arrastar
    const TOLERANCIA_DEDO = 10;   // pixels que o dedo pode tremer enquanto segura
    const TEMPO_SEGURANDO = 450;  // milissegundos segurando o dedo
    const BORDA_ROLAGEM = 80;     // pixels da borda em que a página rola
    const PASSO_ROLAGEM = 10;

    /*
     * container: elemento fixo da página (o conteúdo dele pode ser refeito)
     * item:  seletor do que se arrasta
     * alvo:  seletor de onde se solta
     * pode(itemEl, clicado): false para não arrastar agora (opcional)
     * aoSoltar(itemEl, alvoEl): chamado ao soltar em cima de um alvo
     *
     * Para reordenar (a lista se ajeita enquanto a pessoa arrasta):
     * aoPassar(itemEl, alvoEl): passou por cima de outro item. Com ele, aoSoltar é chamado
     *                           mesmo fora de um alvo, porque a ordem já está à vista
     * aoCancelar(): a pessoa desistiu (Esc, ou o aparelho interrompeu)
     */
    function iniciar(container, { item, alvo, pode = () => true, aoSoltar, aoPassar = null, aoCancelar = () => {} }) {
        // O que está acontecendo agora: null ou { itemEl, ponteiro, inicio, arrastando, ... }
        let atual = null;

        function aoApertar(evento) {
            if (atual || evento.button !== 0 || !evento.isPrimary) return;
            const itemEl = evento.target.closest(item);
            if (!itemEl || !container.contains(itemEl) || !pode(itemEl, evento.target)) return;

            atual = {
                itemEl,
                ponteiro: evento.pointerId,
                dedo: evento.pointerType !== "mouse",
                x: evento.clientX,
                y: evento.clientY,
                inicioX: evento.clientX,
                inicioY: evento.clientY,
                arrastando: false
            };
            if (atual.dedo) atual.timer = setTimeout(comecar, TEMPO_SEGURANDO);

            document.addEventListener("pointermove", aoMover);
            document.addEventListener("pointerup", aoLargar);
            document.addEventListener("pointercancel", cancelar);
            document.addEventListener("keydown", aoTeclar, true);
            // Sem "passive", para poder segurar a rolagem enquanto o dedo arrasta
            document.addEventListener("touchmove", segurarRolagem, { passive: false });
            document.addEventListener("contextmenu", segurarMenu);
        }

        function comecar() {
            const { itemEl, inicioX, inicioY } = atual;
            const caixa = itemEl.getBoundingClientRect();
            const copia = itemEl.cloneNode(true);
            copia.removeAttribute("id");
            copia.setAttribute("aria-hidden", "true");
            copia.classList.add("arrastar-copia");
            copia.style.width = `${caixa.width}px`;
            copia.style.height = `${caixa.height}px`;
            copia.style.left = `${caixa.left}px`;
            copia.style.top = `${caixa.top}px`;

            atual.arrastando = true;
            atual.copia = copia;
            atual.deslocamentoX = inicioX - caixa.left;
            atual.deslocamentoY = inicioY - caixa.top;
            itemEl.classList.add("arrastar-origem");
            // Dentro do container, para a cópia ter as mesmas cores e letras do original
            container.append(copia);
            document.body.classList.add("arrastando");
            window.getSelection()?.removeAllRanges();
            if (atual.dedo) navigator.vibrate?.(15);
            atual.quadro = requestAnimationFrame(rolarNaBorda);
            posicionar();
        }

        function aoMover(evento) {
            if (evento.pointerId !== atual.ponteiro) return;
            atual.x = evento.clientX;
            atual.y = evento.clientY;
            if (!atual.arrastando) {
                const distancia = Math.hypot(atual.x - atual.inicioX, atual.y - atual.inicioY);
                if (atual.dedo) {
                    // Andou antes da hora: a pessoa está rolando a página
                    if (distancia > TOLERANCIA_DEDO) encerrar();
                    return;
                }
                if (distancia < DISTANCIA_MOUSE) return;
                comecar();
            }
            posicionar();
        }

        // Leva a cópia até o ponteiro e destaca o alvo que está embaixo
        function posicionar() {
            atual.copia.style.left = `${atual.x - atual.deslocamentoX}px`;
            atual.copia.style.top = `${atual.y - atual.deslocamentoY}px`;
            const alvoEl = document.elementFromPoint(atual.x, atual.y)?.closest(alvo) || null;
            const novo = alvoEl && container.contains(alvoEl) ? alvoEl : null;
            if (novo === atual.alvoEl) return;
            atual.alvoEl?.classList.remove("arrastar-alvo");
            atual.alvoEl = novo;
            if (!aoPassar) novo?.classList.add("arrastar-alvo");
            else if (novo && novo !== atual.itemEl) aoPassar(atual.itemEl, novo);
        }

        function rolarNaBorda() {
            if (!atual?.arrastando) return;
            const passo = atual.y < BORDA_ROLAGEM ? -PASSO_ROLAGEM
                : (atual.y > window.innerHeight - BORDA_ROLAGEM ? PASSO_ROLAGEM : 0);
            if (passo) {
                window.scrollBy({ top: passo, behavior: "instant" });
                posicionar();
            }
            atual.quadro = requestAnimationFrame(rolarNaBorda);
        }

        function aoLargar(evento) {
            if (evento.pointerId !== atual.ponteiro) return;
            const { arrastando, itemEl, alvoEl } = atual;
            encerrar();
            if (!arrastando) return;
            engolirClique();
            if (alvoEl || aoPassar) aoSoltar(itemEl, alvoEl);
        }

        // Soltar o botão do mouse também gera um clique, que abriria o item
        function engolirClique() {
            const engolir = (evento) => {
                evento.preventDefault();
                evento.stopPropagation();
            };
            document.addEventListener("click", engolir, { capture: true, once: true });
            setTimeout(() => document.removeEventListener("click", engolir, { capture: true }), 50);
        }

        function aoTeclar(evento) {
            if (evento.key !== "Escape" || !atual.arrastando) return;
            // Este Esc só cancela o arrastar
            evento.preventDefault();
            evento.stopPropagation();
            cancelar();
            // O botão do mouse ainda está apertado: o clique ao soltar também não vale
            document.addEventListener("pointerup", engolirClique, { once: true });
        }

        function segurarRolagem(evento) {
            if (atual?.arrastando && evento.cancelable) evento.preventDefault();
        }

        function segurarMenu(evento) {
            if (atual?.dedo) evento.preventDefault();
        }

        function cancelar() {
            const arrastava = atual?.arrastando;
            encerrar();
            if (arrastava) aoCancelar();
        }

        function encerrar() {
            if (!atual) return;
            clearTimeout(atual.timer);
            cancelAnimationFrame(atual.quadro);
            atual.copia?.remove();
            atual.itemEl.classList.remove("arrastar-origem");
            atual.alvoEl?.classList.remove("arrastar-alvo");
            document.body.classList.remove("arrastando");
            atual = null;
            document.removeEventListener("pointermove", aoMover);
            document.removeEventListener("pointerup", aoLargar);
            document.removeEventListener("pointercancel", cancelar);
            document.removeEventListener("keydown", aoTeclar, true);
            document.removeEventListener("touchmove", segurarRolagem);
            document.removeEventListener("contextmenu", segurarMenu);
        }

        container.addEventListener("pointerdown", aoApertar);
    }

    return Object.freeze({ iniciar });
})();
