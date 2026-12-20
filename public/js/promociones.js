/**
 * NECUTLA — Página de promociones de temporada (todas las vigentes).
 */
document.addEventListener("DOMContentLoaded", async () => {
  const grid = document.getElementById("promos-grid");
  const vacio = document.getElementById("promos-empty");
  pintarEsqueletos(grid, 3, "letrero");
  try {
    const promos = await api("/promociones");
    grid.innerHTML = promos.map(tarjetaPromocion).join("");
    pintarMuestras(grid);
    if (!promos.length) {
      vacio.innerHTML = `<p>Por ahora no hay promociones de temporada. Mientras, revisa las ofertas de cada tienda.</p>
        <div class="form-actions"><a class="btn" href="/">Explorar las tiendas</a></div>`;
    }
  } catch (error) {
    grid.innerHTML = "";
    vacio.innerHTML = `<p>${escapeHTML(error.message)}</p>`;
  }
});
