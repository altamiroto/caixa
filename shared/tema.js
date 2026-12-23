/*
 * Filtro de lista e estoque seguem o tema claro/escuro escolhido na calculadora
 * (localStorage "theme"), também quando abertos na gaveta dela. Carregue logo
 * depois de <body>: aplica antes de pintar.
 */
(function () {
    function aplicar(tema) {
        document.body.setAttribute('data-theme', tema === 'dark' ? 'dark' : 'light');
        // Na gaveta, a calculadora já mostra o nome da ferramenta e as abas.
        document.body.classList.toggle('na-gaveta', window.self !== window.top);
    }
    var tema = null;
    try { tema = localStorage.getItem('theme'); } catch (e) { /* navegação privada */ }
    aplicar(tema);
    window.addEventListener('storage', function (e) {
        if (e.key === 'theme') aplicar(e.newValue);
    });
})();
