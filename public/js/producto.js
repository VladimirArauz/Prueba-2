/**
 * NECUTLA — Página de un producto o servicio (/p/<id>): datos, oferta y opiniones.
 * Leer opiniones es libre; para opinar hace falta una cuenta de cliente (cuenta.html).
 */

const est = { id: 0, producto: null, color: null, opiniones: null, orden: "recientes", pagina: 1, editando: false };
const $ = id => document.getElementById(id);

function idDeLaUrl() {
  const partes = location.pathname.split("/").filter(Boolean);
  return partes[0] === "p" ? Number(partes[1]) || 0 : 0;
}

function fechaLarga(iso) {
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" });
}

// ================= Producto =================
function renderProducto() {
  const p = est.producto;
  const volver = $("producto-volver");
  volver.href = `/t/${encodeURIComponent(p.slug)}${p.tipo === "servicio" ? "#servicios" : ""}`;
  volver.innerHTML = `${icon("arrow-left")}Volver a ${escapeHTML(p.tienda)}`;
  const fotos = fotosDe(p);
  $("producto-img").src = fotos[0];
  $("producto-img").alt = p.nombre;
  iniciarGaleria(fotos);
  // La tienda va abajo, como letrero aparte (antes iba encima del título: plan 2026-11-27-jerarquia-precio-tienda-y-nombre-en-barra)
  const tienda = $("producto-tienda");
  tienda.href = `/t/${encodeURIComponent(p.slug)}`;
  tienda.innerHTML = `${iconoTienda(p.icono)}<span>Vendido por ${escapeHTML(p.tienda)}${p.subcategoria ? ` · ${escapeHTML(p.subcategoria)}` : ""}</span>`;
  tienda.hidden = false;
  $("producto-nombre").textContent = p.nombre;
  $("producto-rating").innerHTML = estrellas(p.calificacion, p.resenas);
  $("producto-tags").innerHTML = etiquetasProducto(p);
  $("producto-oferta").textContent = p.oferta ? detalleOferta(p.oferta) : "";
  $("producto-desc").textContent = p.descripcion;
  $("producto-precio").innerHTML = precioProducto(p);
  $("producto-accion").innerHTML = accionProducto(p, { enDetalle: true });
  renderColores();
  if (est.carrusel) est.carrusel.iniciar();
}

// ================= Carrusel de fotos =================
function marcarPunto(i) {
  $("producto-puntos").querySelectorAll(".carrusel-punto").forEach((punto, n) => {
    if (n === i) punto.setAttribute("aria-current", "true");
    else punto.removeAttribute("aria-current");
  });
}

// Flechas y puntos solo si hay más de una foto
function pintarControles(fotos) {
  $("producto-fotos").hidden = fotos.length < 2;
  $("producto-puntos").innerHTML = fotos.length < 2 ? "" : fotos.map((_, i) =>
    `<button type="button" class="carrusel-punto" data-action="foto-ir" data-i="${i}" aria-label="Ver foto ${i + 1} de ${fotos.length}"${i ? "" : ' aria-current="true"'}></button>`).join("");
}

function iniciarGaleria(fotos) {
  pintarControles(fotos);
  // También hace falta si el base tiene una sola foto, pero algún color tiene varias
  if (![fotos, ...(est.producto.colores || []).map(c => c.fotos)].some(lista => lista.length > 1)) return;
  const marco = $("producto-img").parentElement;
  marco.classList.add("carrusel-marco");
  const carrusel = crearCarrusel(marco, fotos, { espera: 4000, alCambiar: marcarPunto });
  est.carrusel = carrusel;
  const galeria = marco.parentElement;
  galeria.addEventListener("mouseenter", () => { carrusel.pausado = true; });
  galeria.addEventListener("mouseleave", () => { carrusel.pausado = galeria.matches(":has(:focus-visible)"); });
  galeria.addEventListener("focusin", event => { if (event.target.matches(":focus-visible")) carrusel.pausado = true; });
  galeria.addEventListener("focusout", () => { carrusel.pausado = galeria.matches(":hover"); });
}

function cambiarFotoAMano(accion) {
  if (!est.carrusel) return;
  $("producto-img").alt = est.producto.nombre;
  accion(est.carrusel);
  est.carrusel.reiniciar();
}

Object.assign(ACCIONES, {
  "foto-anterior": () => cambiarFotoAMano(c => c.retroceder()),
  "foto-siguiente": () => cambiarFotoAMano(c => c.avanzar()),
  "foto-ir": el => cambiarFotoAMano(c => c.ir(Number(el.dataset.i)))
});

// ================= Barra de colores =================
// Al entrar se elige el color de la URL (?color=) o el primero disponible
function renderColores() {
  const colores = est.producto.colores || [];
  $("producto-colores").hidden = !colores.length;
  if (!colores.length) return;
  const pedido = Number(new URLSearchParams(location.search).get("color"));
  const inicial = colores.find(c => c.id === pedido && c.disponible) || colores.find(c => c.disponible) || null;
  $("producto-color-opciones").innerHTML = colores.map(c => `
    <input type="radio" class="visually-hidden" id="color-${c.id}" name="color" value="${c.id}"${c.disponible ? "" : " disabled"}${inicial && inicial.id === c.id ? " checked" : ""}>
    <label class="color-opcion" for="color-${c.id}">
      <span class="color-muestra" data-hex="${escapeHTML(c.hex)}"></span>
      <span>${escapeHTML(c.nombre)}${c.disponible ? "" : `<span class="color-agotado"> · Agotado</span>`}</span>
    </label>`).join("");
  pintarMuestras($("producto-color-opciones"));
  // El color que se elige solo al cargar deja el carrusel base; el de un enlace con ?color= muestra el suyo
  elegirColor(inicial, !(inicial && inicial.id === pedido));
}

function elegirColor(color, automatico = false) {
  const p = est.producto;
  est.color = color;
  $("producto-color-texto").textContent = color ? `Color: ${color.nombre}` : "Color";
  if (color && !(automatico && est.carrusel)) {
    if (est.carrusel) {
      pintarControles(color.fotos);
      est.carrusel.cambiar(color.fotos);
    } else {
      $("producto-img").src = color.fotos[0];
    }
    $("producto-img").alt = `${p.nombre}, color ${color.nombre.toLowerCase()}`;
    const url = new URL(location.href);
    url.searchParams.set("color", color.id);
    history.replaceState(null, "", url);
  }
  // "Pedir ahora" y "Agregar al carrito" llevan el mismo color
  const botones = $("producto-accion").querySelectorAll('[data-action="agregar"], [data-action="pedir-ahora"]');
  if (!botones.length) return;
  if (color) {
    botones.forEach(boton => {
      boton.dataset.color = color.id;
      boton.dataset.nombre = `${p.nombre} (${color.nombre})`;
    });
  } else {
    // Ningún color disponible: un solo botón deshabilitado
    $("producto-accion").innerHTML = `<button type="button" class="btn secondary" disabled>${icon("shopping-cart")}Agotado en todos los colores</button>`;
  }
}

function pedirServicio(boton) {
  if (!puedePedir()) return void (location.href = rutaACuenta());
  const p = est.producto;
  const mensaje = mensajeServicio(p, p.tienda);
  if (enviarPorWhatsApp(boton, p.whatsapp, mensaje, $("producto-wa"), "Chat abierto en WhatsApp")) medirServicio(p, p.tienda);
}

// ================= Opiniones =================
async function cargarOpiniones() {
  try {
    est.opiniones = await api(`/productos/${est.id}/resenas?orden=${est.orden}&pagina=${est.pagina}`);
  } catch (error) {
    $("opiniones-vacio").innerHTML = `<p>${escapeHTML(error.message)}</p>`;
    $("opiniones").hidden = false;
    return;
  }
  const { resumen } = est.opiniones;
  $("producto-rating").innerHTML = estrellas(resumen.promedio, resumen.total);
  renderResumen();
  renderOpinar();
  renderLista();
  $("opiniones").hidden = false;
}

function renderResumen() {
  const { promedio, total, distribucion } = est.opiniones.resumen;
  if (!total) {
    $("resumen").innerHTML = `<p>Todavía nadie opina sobre este producto. Sé el primero en calificarlo.</p>`;
    return;
  }
  const filas = [5, 4, 3, 2, 1].map(n => `
    <li class="dist-row">
      <span>${n} ${n === 1 ? "estrella" : "estrellas"}</span>
      <progress max="${total}" value="${distribucion[n]}" aria-label="${distribucion[n]} de ${total} opiniones con ${n} ${n === 1 ? "estrella" : "estrellas"}"></progress>
      <span>${distribucion[n]}</span>
    </li>`).join("");
  $("resumen").innerHTML = `
    <div class="resumen-promedio">${promedio.toFixed(1)}</div>
    ${estrellas(promedio, total)}
    <ul class="dist-list">${filas}</ul>`;
}

function formularioOpinion(mia) {
  const radios = [5, 4, 3, 2, 1].map(n => `
    <input type="radio" class="visually-hidden" id="estrella-${n}" name="calificacion" value="${n}"${mia && mia.calificacion === n ? " checked" : ""} required>
    <label for="estrella-${n}" title="${n} ${n === 1 ? "estrella" : "estrellas"}">
      ${icon("star", "star-vacia")}${icon("star-fill", "star-llena")}
      <span class="visually-hidden">${n} ${n === 1 ? "estrella" : "estrellas"}</span>
    </label>`).join("");
  const comentario = mia ? mia.comentario : "";
  return `
    <h3>${mia ? "Editar tu opinión" : "Da tu opinión"}</h3>
    <p class="form-hint">Opinas como ${escapeHTML(est.opiniones.cliente.nombre)}.</p>
    <form id="form-opinion">
      <fieldset class="form-group">
        <legend>Calificación</legend>
        <div class="star-input">${radios}</div>
      </fieldset>
      <div class="form-group">
        <label for="opinion-comentario">Comentario</label>
        <textarea id="opinion-comentario" name="comentario" rows="4" minlength="3" maxlength="500" required placeholder="¿Qué te pareció? ¿Lo recomiendas?">${escapeHTML(comentario)}</textarea>
        <span class="form-hint" id="opinion-cuenta">${comentario.length} de 500 caracteres</span>
      </div>
      <div class="captcha"></div>
      <div class="form-actions">
        <button type="submit" class="btn">Publicar opinión</button>
        ${mia ? `<button type="button" class="btn secondary" data-action="cancelar-opinion">Cancelar</button>` : ""}
      </div>
    </form>`;
}

function renderOpinar() {
  const { cliente, mia } = est.opiniones;
  const caja = $("opinar");
  if (est.opiniones.cuentas === false) {
    caja.innerHTML = `
      <h3>Da tu opinión</h3>
      <p>Las opiniones nuevas están en pausa por ahora. Puedes leer las que ya hay.</p>`;
    return;
  }
  if (!cliente) {
    caja.innerHTML = `
      <h3>Da tu opinión</h3>
      <p>Inicia sesión o crea tu cuenta para calificar este producto.</p>
      <div class="form-actions">
        <a class="btn" href="/cuenta.html?volver=${encodeURIComponent(`/p/${est.id}`)}">${icon("user")}Iniciar sesión para opinar</a>
      </div>`;
    return;
  }
  if (mia && !est.editando) {
    caja.innerHTML = `
      <h3>Tu opinión</h3>
      ${estrellasDe(mia.calificacion)}
      <p>${escapeHTML(mia.comentario)}</p>
      ${mia.visible ? "" : `<div class="notice">${icon("eye-off")}<span>La tienda ocultó tu opinión. Puedes editarla para que vuelva a revisarla.</span></div>`}
      <div class="form-actions">
        <button type="button" class="btn secondary btn-sm" data-action="editar-opinion">${icon("pencil")}Editar mi opinión</button>
        <button type="button" class="btn danger btn-sm" data-action="borrar-opinion">${icon("trash-2")}Borrar mi opinión</button>
      </div>`;
    return;
  }
  caja.innerHTML = formularioOpinion(mia);
  $("form-opinion").addEventListener("submit", guardarOpinion);
  $("opinion-comentario").addEventListener("input", event => {
    $("opinion-cuenta").textContent = `${event.target.value.length} de 500 caracteres`;
  });
}

function renderLista() {
  const { resenas, resumen, pagina, paginas, mia } = est.opiniones;
  const tienda = est.producto.tienda;
  $("opinion-list").innerHTML = resenas.map(r => `
    <li class="opinion${mia && mia.id === r.id ? " is-mia" : ""}">
      <div class="opinion-head">
        <span class="opinion-autor">${escapeHTML(r.nombre)}</span>
        ${estrellasDe(r.calificacion)}
        <span class="opinion-fecha">${escapeHTML(fechaLarga(r.creado_en))}${r.editada ? " · Editada" : ""}</span>
      </div>
      <p>${escapeHTML(r.comentario)}</p>
      ${r.respuesta ? `<div class="opinion-respuesta"><strong>Respuesta de ${escapeHTML(tienda)}</strong>${escapeHTML(r.respuesta)}</div>` : ""}
    </li>`).join("");
  $("opiniones-vacio").innerHTML = resumen.total ? "" : `<p>Aquí aparecerán las opiniones de quienes lo compren.</p>`;
  $("opiniones-orden").hidden = resumen.total < 2;
  $("paginacion").hidden = paginas < 2;
  $("paginacion-texto").textContent = `Página ${pagina} de ${paginas}`;
  document.querySelector('[data-action="pagina"][data-delta="-1"]').disabled = pagina <= 1;
  document.querySelector('[data-action="pagina"][data-delta="1"]').disabled = pagina >= paginas;
}

async function guardarOpinion(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const boton = form.querySelector('[type="submit"]');
  const elegida = form.querySelector('input[name="calificacion"]:checked');
  if (!elegida) {
    showToast("Elige de 1 a 5 estrellas.", "info");
    return;
  }
  const nueva = !est.opiniones.mia;
  botonOcupado(boton);
  try {
    const captcha = await tokenCaptcha(form.querySelector(".captcha"), "opinion");
    await api(`/productos/${est.id}/resena`, {
      method: "PUT",
      body: { calificacion: Number(elegida.value), comentario: form.elements.comentario.value, captcha }
    });
    est.editando = false;
    est.pagina = 1;
    await cargarOpiniones();
    showToast(nueva ? "Opinión publicada. Gracias por opinar." : "Opinión actualizada.");
  } catch (error) {
    if (error.status === 401) await cargarOpiniones();
    showToast(error.message, "info");
  } finally {
    botonListo(boton);
  }
}

async function borrarOpinion() {
  if (!(await confirmar({ tipo: "peligro", titulo: "¿Borrar tu opinión?",
    mensaje: "Ya no se verá en este producto. Puedes escribir otra después.", aceptar: "Borrar opinión" }))) return;
  try {
    await api(`/productos/${est.id}/resena`, { method: "DELETE" });
    est.editando = false;
    await cargarOpiniones();
    showToast("Opinión borrada.");
  } catch (error) {
    showToast(error.message, "info");
  }
}

Object.assign(ACCIONES, {
  "pedir-servicio": el => pedirServicio(el),
  "editar-opinion": () => {
    est.editando = true;
    renderOpinar();
    $("opinion-comentario").focus();
  },
  "cancelar-opinion": () => {
    est.editando = false;
    renderOpinar();
  },
  "borrar-opinion": () => borrarOpinion(),
  pagina: el => {
    est.pagina = Math.max(1, est.pagina + Number(el.dataset.delta));
    cargarOpiniones().then(() => $("opiniones").scrollIntoView({ behavior: "smooth", block: "start" }));
  }
});

document.addEventListener("DOMContentLoaded", async () => {
  est.id = idDeLaUrl();
  sesionCompra();
  try {
    est.producto = await api(`/productos/${est.id}`);
  } catch (error) {
    document.title = "Producto no encontrado | Necutla";
    $("producto-nombre").textContent = error.status === 404 ? "Producto no encontrado" : "No se pudo cargar el producto";
    $("producto-desc").textContent = error.message;
    $("producto-accion").innerHTML = `<a class="btn" href="/">Explorar las tiendas</a>`;
    return;
  }
  renderProducto();
  // Con click y no con change: tocar el color que ya venía marcado también debe mostrar su foto
  $("producto-color-opciones").addEventListener("click", event => {
    if (!event.target.matches('input[name="color"]')) return;
    elegirColor(est.producto.colores.find(c => c.id === Number(event.target.value)) || null);
  });
  $("orden").addEventListener("change", event => {
    est.orden = event.target.value;
    est.pagina = 1;
    cargarOpiniones();
  });
  cargarOpiniones();
});
