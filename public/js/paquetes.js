/**
 * NECUTLA — Página de paquetes: productos de una o varias tiendas a un solo precio
 * (plan 2026-12-19-paquetes-confirmacion-y-codigos).
 */
document.addEventListener("DOMContentLoaded", async () => {
  const grid = document.getElementById("paquetes-grid");
  const vacio = document.getElementById("paquetes-empty");
  pintarEsqueletos(grid, 3);
  try {
    const paquetes = await api("/paquetes");
    grid.innerHTML = paquetes.map(tarjetaPromocion).join("");
    pintarMuestras(grid);
    if (!paquetes.length) {
      vacio.innerHTML = `<div class="cart-items-card"><div class="cart-empty">${icon("package", "icon-lg")}
        <h2>Por ahora no hay paquetes</h2>
        <p>Mientras, arma el tuyo con lo que vende cada tienda.</p>
        <a class="btn" href="/">Explorar las tiendas</a></div></div>`;
    }
  } catch (error) {
    grid.innerHTML = "";
    vacio.innerHTML = `<div class="notice">${icon("info")}<span>${escapeHTML(error.message)}</span></div>`;
  }
});
