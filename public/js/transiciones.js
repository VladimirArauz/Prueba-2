/**
 * NECUTLA — Transiciones entre páginas sin errores en la consola.
 * Se carga en el <head> (sin defer) porque el navegador lanza "pagereveal" en cuanto puede pintar la página,
 * antes de que lleguen los scripts del final del <body>. Si cancela la transición ("ViewTransition opt-in
 * disabled"), sus promesas se rechazan; aquí se atienden en la página que se va (pageswap) y en la que llega
 * (pagereveal). El nombrado de tarjetas sigue en comun.js.
 */
(function () {
  function atender(event) {
    const vt = event.viewTransition;
    if (!vt) return;
    [vt.ready, vt.finished, vt.updateCallbackDone].forEach(promesa => { if (promesa) promesa.catch(() => {}); });
  }
  window.addEventListener("pageswap", atender);
  window.addEventListener("pagereveal", atender);
})();
