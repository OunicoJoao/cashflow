/*
 * storage.js
 * Camada de armazenamento: lê e grava os dados no localStorage.
 * Nenhuma outra parte do código acessa o localStorage diretamente.
 * Decisão registrada na ADR 01 (aplicação client-side com localStorage).
 *
 * Padrão de projeto: Repository. O objeto "Armazenamento" é a única porta de
 * entrada para os dados. Se um dia o CashFlow trocar o localStorage por outra
 * forma de guardar (IndexedDB, um servidor...), só este arquivo muda.
 *
 * (O nome não é "Storage" porque esse nome já existe no navegador.)
 *
 * O app se chamava Coinn e guardava os dados em chaves "coinn.*". Agora as chaves são
 * "cashflow.*"; enquanto a chave nova não existe, a leitura usa a antiga, assim quem já
 * usava não perde nada. A primeira gravação passa os dados para a chave nova.
 */

/* exported Armazenamento */
const Armazenamento = (function () {
    "use strict";

    // Espaço que os navegadores costumam dar ao localStorage de cada site (aproximado)
    const LIMITE_APROXIMADO = 5 * 1024 * 1024;

    // Chave única do projeto, para não colidir com outros apps no mesmo navegador
    const CHAVE_MOVIMENTACOES = "cashflow.movimentacoes";

    // Categorias e subcategorias cadastradas no gerenciador de categorias
    const CHAVE_CATEGORIAS = "cashflow.categorias";

    // Preferência do botão "olho" (mostrar/ocultar valores)
    const CHAVE_VALORES_VISIVEIS = "cashflow.valoresVisiveis";

    // Eventos da Agenda (separados das movimentações)
    const CHAVE_EVENTOS = "cashflow.eventos";

    // Notas (páginas feitas de blocos)
    const CHAVE_NOTAS = "cashflow.notas";

    // Lembrete de backup: quando foi a última exportação completa
    const CHAVE_BACKUP = "cashflow.backup";

    // Configurações: recursos desligados e como o app abre (ver recursos.js)
    const CHAVE_CONFIGURACOES = "cashflow.configuracoes";

    // Preferência do tema (claro ou noturno)
    const CHAVE_TEMA = "cashflow.tema";

    // Prefixo das chaves de quando o app se chamava Coinn
    const PREFIXO_ANTIGO = "coinn.";

    // Chave antiga equivalente: "cashflow.tema" -> "coinn.tema"
    function chaveAntiga(chave) {
        return PREFIXO_ANTIGO + chave.slice(chave.indexOf(".") + 1);
    }

    // Lê a chave nova; se ela ainda não existe, a antiga (dados salvos pela Coinn)
    function ler(chave) {
        const valor = localStorage.getItem(chave);
        return valor !== null ? valor : localStorage.getItem(chaveAntiga(chave));
    }

    // Temas possíveis; o claro é o padrão
    const TEMA = Object.freeze({
        CLARO: "claro",
        ESCURO: "escuro"
    });

    // Retorna a lista de movimentações salva, ou uma lista vazia
    function carregarMovimentacoes() {
        try {
            const dados = ler(CHAVE_MOVIMENTACOES);
            if (!dados) return [];

            const lista = JSON.parse(dados);
            // Se o conteúdo salvo não for uma lista, ignora para não quebrar o app
            return Array.isArray(lista) ? lista : [];
        } catch (erro) {
            console.error("CashFlow: não foi possível ler os dados salvos.", erro);
            return [];
        }
    }

    // Grava a lista inteira de movimentações; retorna true se deu certo
    function salvarMovimentacoes(lista) {
        try {
            localStorage.setItem(CHAVE_MOVIMENTACOES, JSON.stringify(lista));
            return true;
        } catch (erro) {
            // Pode acontecer com o armazenamento cheio ou bloqueado pelo navegador
            console.error("CashFlow: não foi possível salvar os dados.", erro);
            return false;
        }
    }

    // Apaga todas as movimentações salvas (usado pelo "Limpar tudo"); retorna true se deu certo.
    // As preferências (mostrar/ocultar valores e tema) continuam salvas.
    function removerTodasMovimentacoes() {
        try {
            localStorage.removeItem(CHAVE_MOVIMENTACOES);
            // A chave antiga também sai; senão os dados da Coinn voltariam a aparecer
            localStorage.removeItem(chaveAntiga(CHAVE_MOVIMENTACOES));
            return true;
        } catch (erro) {
            console.error("CashFlow: não foi possível apagar os dados.", erro);
            return false;
        }
    }

    // Retorna as categorias cadastradas (como foram salvas), ou uma lista vazia.
    // Quem usa confere o conteúdo com Regras.lerCategorias.
    function carregarCategorias() {
        try {
            const dados = ler(CHAVE_CATEGORIAS);
            if (!dados) return [];
            const lista = JSON.parse(dados);
            return Array.isArray(lista) ? lista : [];
        } catch (erro) {
            console.error("CashFlow: não foi possível ler as categorias.", erro);
            return [];
        }
    }

    // Grava as categorias cadastradas; retorna true se deu certo.
    // O "Limpar tudo" grava uma lista vazia.
    function salvarCategorias(lista) {
        try {
            localStorage.setItem(CHAVE_CATEGORIAS, JSON.stringify(lista));
            return true;
        } catch (erro) {
            console.error("CashFlow: não foi possível salvar as categorias.", erro);
            return false;
        }
    }

    // Eventos da Agenda como foram salvos, ou lista vazia. Quem usa confere com Agenda.lerEventos.
    function carregarEventos() {
        try {
            const dados = localStorage.getItem(CHAVE_EVENTOS);
            if (!dados) return [];
            const lista = JSON.parse(dados);
            return Array.isArray(lista) ? lista : [];
        } catch (erro) {
            console.error("CashFlow: não foi possível ler a agenda.", erro);
            return [];
        }
    }

    // Grava os eventos da Agenda; retorna true se deu certo. O "Limpar tudo" não apaga a agenda.
    function salvarEventos(lista) {
        try {
            localStorage.setItem(CHAVE_EVENTOS, JSON.stringify(lista));
            return true;
        } catch (erro) {
            console.error("CashFlow: não foi possível salvar a agenda.", erro);
            return false;
        }
    }

    // Notas como foram salvas, ou lista vazia. Quem usa confere com Notas.lerNotas.
    function carregarNotas() {
        try {
            const dados = localStorage.getItem(CHAVE_NOTAS);
            if (!dados) return [];
            const lista = JSON.parse(dados);
            return Array.isArray(lista) ? lista : [];
        } catch (erro) {
            console.error("CashFlow: não foi possível ler as notas.", erro);
            return [];
        }
    }

    // Grava as notas; retorna true se deu certo. O "Limpar tudo" não apaga as notas.
    function salvarNotas(lista) {
        try {
            localStorage.setItem(CHAVE_NOTAS, JSON.stringify(lista));
            return true;
        } catch (erro) {
            console.error("CashFlow: não foi possível salvar as notas.", erro);
            return false;
        }
    }

    // Registro do lembrete de backup como foi salvo, ou null. Quem usa confere com Regras.lerRegistroDeBackup.
    function carregarBackup() {
        try {
            return JSON.parse(localStorage.getItem(CHAVE_BACKUP));
        } catch {
            return null;
        }
    }

    function salvarBackup(registro) {
        try {
            localStorage.setItem(CHAVE_BACKUP, JSON.stringify(registro));
        } catch (erro) {
            // Não é grave: o lembrete só aparece de novo
            console.error("CashFlow: não foi possível salvar o lembrete de backup.", erro);
        }
    }

    // Configurações como foram salvas, ou null. Quem usa confere com Recursos.ler.
    function carregarConfiguracoes() {
        try {
            return JSON.parse(localStorage.getItem(CHAVE_CONFIGURACOES));
        } catch {
            return null;
        }
    }

    function salvarConfiguracoes(configuracoes) {
        try {
            localStorage.setItem(CHAVE_CONFIGURACOES, JSON.stringify(configuracoes));
            return true;
        } catch (erro) {
            console.error("CashFlow: não foi possível salvar as configurações.", erro);
            return false;
        }
    }

    // true se ninguém usou o app neste navegador: nenhum dado e nenhuma configuração salvos.
    // Quem apagou tudo ("[]" salvo) ou usava a Coinn não é primeira vez.
    function primeiraVez() {
        try {
            return [CHAVE_MOVIMENTACOES, CHAVE_CATEGORIAS, CHAVE_EVENTOS, CHAVE_NOTAS, CHAVE_CONFIGURACOES]
                .every((chave) => ler(chave) === null);
        } catch {
            // Armazenamento bloqueado: a escolha não ficaria salva, e a tela apareceria sempre
            return false;
        }
    }

    // Tamanho aproximado das movimentações salvas, em caracteres (≈ bytes).
    // Os navegadores costumam permitir cerca de 5 MB por site no localStorage.
    function tamanhoDasMovimentacoes() {
        try {
            const dados = ler(CHAVE_MOVIMENTACOES);
            return dados ? dados.length : 0;
        } catch {
            return 0;
        }
    }

    // Retorna true se os valores devem aparecer (padrão), false se o usuário escolheu ocultar
    function carregarValoresVisiveis() {
        try {
            return ler(CHAVE_VALORES_VISIVEIS) !== "false";
        } catch {
            return true;
        }
    }

    function salvarValoresVisiveis(visiveis) {
        try {
            localStorage.setItem(CHAVE_VALORES_VISIVEIS, String(visiveis));
        } catch (erro) {
            // Não é grave: a preferência só não fica salva para a próxima visita
            console.error("CashFlow: não foi possível salvar a preferência.", erro);
        }
    }

    // Retorna o tema salvo; claro se nada foi salvo ou se o valor salvo for desconhecido
    function carregarTema() {
        try {
            return ler(CHAVE_TEMA) === TEMA.ESCURO ? TEMA.ESCURO : TEMA.CLARO;
        } catch {
            return TEMA.CLARO;
        }
    }

    function salvarTema(tema) {
        try {
            localStorage.setItem(CHAVE_TEMA, tema === TEMA.ESCURO ? TEMA.ESCURO : TEMA.CLARO);
        } catch (erro) {
            // Não é grave: o tema só não fica salvo para a próxima visita
            console.error("CashFlow: não foi possível salvar o tema.", erro);
        }
    }

    return Object.freeze({
        TEMA,
        LIMITE_APROXIMADO,
        carregarMovimentacoes,
        salvarMovimentacoes,
        removerTodasMovimentacoes,
        tamanhoDasMovimentacoes,
        carregarCategorias,
        salvarCategorias,
        carregarEventos,
        salvarEventos,
        carregarNotas,
        salvarNotas,
        carregarBackup,
        salvarBackup,
        carregarConfiguracoes,
        salvarConfiguracoes,
        primeiraVez,
        carregarValoresVisiveis,
        salvarValoresVisiveis,
        carregarTema,
        salvarTema
    });
})();

// Permite carregar o arquivo nos testes do Node com require()
if (typeof module !== "undefined" && module.exports) {
    module.exports = Armazenamento;
}
