/**
 * NECUTLA — Carrito agrupado por tienda.
 * Los precios y las ofertas los calcula el servidor (/api/carrito/precios);
 * cada grupo se envía por WhatsApp a los vendedores de su tienda.
 */

let grupos = [];
// Pedidos ya registrados en esta visita: no se duplican si se vuelve a tocar el botón
const registrados = new Set();

// El servidor manda el color como {id, nombre}; el carrito guardado, solo el id
const claveDe = item => claveItem({ tipo: item.tipo, id: item.id, color: item.color ? item.color.id : null });

function filaItem(item) {
  const clave = claveDe(item);
  const descuento = item.subtotal < item.subtotal_base;
  return `
    <div class="cart-row">
      <div>
        <div class="cart-item-title">${escapeHTML(item.nombre)}</div>
        <div class="cart-item-store">${money(item.precio)} c/u</div>
        ${item.oferta ? `<div class="cart-item-tags"><span class="tag-oferta">${icon("tag")}${escapeHTML(item.oferta)}</span></div>` : ""}
      </div>
      <div class="cart-col-center">
        <div class="qty-control">
          <button type="button" data-action="cantidad" data-clave="${clave}" data-delta="-1" aria-label="Quitar uno de ${escapeHTML(item.nombre)}">${icon("minus")}</button>
          <span class="qty-value">${item.cantidad}</span>
          <button type="button" data-action="cantidad" data-clave="${clave}" data-delta="1" aria-label="Agregar uno de ${escapeHTML(item.nombre)}">${icon("plus")}</button>
        </div>
      </div>
      <div class="cart-col-right subtotal">
        ${money(item.subtotal)}
        ${descuento ? `<div><s class="price-old">${money(item.subtotal_base)}</s></div>` : ""}
      </div>
      <div class="cart-col-center">
        <button type="button" class="btn danger btn-sm btn-icon" data-action="quitar" data-claves="${clave}" aria-label="Eliminar ${escapeHTML(item.nombre)}" title="Eliminar">
          ${icon("trash-2")}
        </button>
      </div>
    </div>`;
}

function grupoHTML(grupo) {
  const esPaquete = grupo.tipo === "paquete";
  const destino = esPaquete
    ? `Paquete de temporada. Se avisa a ${grupo.tiendas.join(" y ")}.`
    : `Pedido para los vendedores de ${grupo.nombre}.`;
  const incluye = esPaquete
    ? `<p>Incluye: ${grupo.incluye.map(i => `${i.cantidad} × ${escapeHTML(i.nombre)}`).join(", ")}</p>` : "";
  return `
    <section class="cart-group" aria-label="${escapeHTML(grupo.nombre)}">
      <div class="cart-group-head">
        <div>
          <h3 class="cart-tienda" tabindex="-1">${icon(esPaquete ? "gift" : "store")}${escapeHTML(grupo.nombre)}</h3>
          <p>${escapeHTML(destino)}</p>
          ${incluye}
        </div>
        ${grupo.slug ? `<a class="btn ghost btn-sm" href="/t/${escapeHTML(grupo.slug)}">Ver tienda</a>` : ""}
      </div>
      ${grupo.items.map(filaItem).join("")}
      <div class="cart-totals">
        ${grupo.descuento > 0 ? `
          <div class="total-line"><span>Subtotal</span><span>${money(grupo.subtotal_base)}</span></div>
          <div class="total-line"><span>Ofertas de hoy</span><span>−${money(grupo.descuento)}</span></div>` : ""}
        <div class="total-line total-final"><span>Total</span><span>${money(grupo.total)}</span></div>
      </div>
      <div class="cart-group-actions">
        <button type="button" class="btn wa" data-action="enviar" data-clave="${escapeHTML(grupo.clave)}">
          ${icon("message-circle")}Enviar pedido a ${escapeHTML(grupo.nombre)} por WhatsApp
        </button>
      </div>
      <p class="cart-privacidad">Guardamos el pedido con tu cuenta y la tienda ve tu nombre para darle seguimiento.</p>
      <div data-enviado="${escapeHTML(grupo.clave)}"></div>
    </section>`;
}

function renderVacio() {
  document.getElementById("cart-summary").hidden = true;
  document.getElementById("cart-groups").innerHTML = `
    <div class="cart-items-card">
      <div class="cart-empty">
        ${icon("shopping-cart", "icon-lg")}
        <h3>Tu carrito está vacío</h3>
        <p>Entra a una tienda y agrega lo que quieras pedir.</p>
        <a class="btn" href="/">Explorar las tiendas</a>
      </div>
    </div>`;
}

// Lo agregado se queda guardado en el navegador: al entrar, regresa al carrito y sigue ahí
function renderSinCuenta() {
  const incompleta = Boolean(compra && compra.autenticado);
  document.getElementById("cart-summary").hidden = true;
  document.getElementById("cart-groups").innerHTML = `
    <div class="cart-items-card">
      <div class="cart-empty">
        ${icon("user", "icon-lg")}
        <h3>${incompleta ? "Completa tu cuenta para ver tu carrito" : "Inicia sesión para ver tu carrito"}</h3>
        <p>Necesitas una cuenta para mandar pedidos. Lo que agregaste se queda guardado.</p>
        <a class="btn" href="${escapeHTML(rutaACuenta())}">${incompleta ? "Completar mi cuenta" : "Iniciar sesión"}</a>
      </div>
    </div>`;
}

function render() {
  if (!grupos.length) return renderVacio();
  document.getElementById("cart-summary").hidden = false;
  document.getElementById("cart-groups").innerHTML = grupos.map(grupoHTML).join("");
  const total = grupos.reduce((suma, g) => suma + g.total, 0);
  document.getElementById("cart-total-amount").textContent = money(total);
  irAlDestino();
}

// "Pedir ahora" llega con ?ir=<clave>: se baja al grupo de esa tienda, se marca y se le pone el foco.
// Después se quita ?ir= para que al recargar no vuelva a saltar.
function irAlDestino() {
  const url = new URL(location.href);
  const clave = url.searchParams.get("ir");
  if (!clave) return;
  url.searchParams.delete("ir");
  history.replaceState(null, "", url.pathname + url.search + url.hash);
  const indice = grupos.findIndex(g => g.items.some(item => claveDe(item) === clave));
  if (indice < 0) return;
  const grupo = document.querySelectorAll("#cart-groups .cart-group")[indice];
  if (!grupo) return;
  grupo.classList.add("is-destino");
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  grupo.scrollIntoView({ behavior: quieto ? "auto" : "smooth", block: "start" });
  grupo.querySelector(".cart-tienda").focus({ preventScroll: true });
}

// ajustados: productos a los que ya se les bajó la cantidad (para avisar de todo junto)
// Cada carga lleva su turno: si mientras esperaba al servidor empezó otra, su respuesta ya no se pinta
let turnoCarga = 0;

async function cargar(ajustados) {
  if (typeof ajustados !== "number") ajustados = 0;
  cargarConEspera.cancelar();
  const turno = ++turnoCarga;
  const items = leerCarrito();
  if (!items.length) {
    grupos = [];
    return render();
  }
  try {
    const respuesta = await api("/carrito/precios", { method: "POST", body: { items } });
    if (turno !== turnoCarga) return;
    // Si de algo quedan menos piezas que las pedidas, se baja la cantidad a lo que queda y se vuelve a calcular
    const bajar = respuesta.faltantes.filter(f => f.quedan);
    if (bajar.length) {
      guardarCarrito(items.map(i => {
        const f = bajar.find(x => claveItem(x) === claveItem(i));
        return f ? { ...i, cantidad: f.quedan } : i;
      }));
      return cargar(ajustados + bajar.length);
    }
    grupos = respuesta.grupos;
    const avisos = [];
    if (ajustados) avisos.push(`${ajustados === 1 ? "De 1 producto quedan" : `De ${ajustados} productos quedan`} menos piezas de las que pediste: ajustamos la cantidad a las que hay.`);
    if (respuesta.faltantes.length) {
      quitarDelCarrito(respuesta.faltantes.map(claveItem));
      avisos.push(`Quitamos ${respuesta.faltantes.length === 1 ? "1 producto que ya no está disponible o se agotó" : `${respuesta.faltantes.length} productos que ya no están disponibles o se agotaron`}.`);
    }
    if (avisos.length) document.getElementById("cart-alert").innerHTML = `
        <div class="notice">${icon("info")}<span>${escapeHTML(avisos.join(" "))}</span></div>`;
    render();
  } catch (error) {
    if (turno !== turnoCarga) return;
    document.getElementById("cart-groups").innerHTML = `
      <div class="notice">${icon("info")}<span>${escapeHTML(error.message)}</span></div>`;
  }
}

// Los botones + y − cambian el número al momento; los precios se piden 350 ms después del último toque
const cargarConEspera = conEspera(() => cargar(), 350);

function cambiarCantidadEnPantalla(boton) {
  const clave = boton.dataset.clave;
  cambiarCantidad(clave, Number(boton.dataset.delta));
  const item = leerCarrito().find(i => claveItem(i) === clave);
  if (!item) return cargar(); // llegó a 0: se quita en seguida
  boton.closest(".qty-control").querySelector(".qty-value").textContent = item.cantidad;
  // Mientras llega el total nuevo no se puede mandar el pedido con las cantidades de antes
  document.querySelectorAll('[data-action="enviar"]:not(.is-hecho)').forEach(b => botonOcupado(b, "Actualizando el total"));
  document.querySelectorAll(".cart-totals").forEach(t => t.setAttribute("aria-busy", "true"));
  cargarConEspera();
}

function piezas(n) {
  return n === 1 ? "1 pieza" : `${n} piezas`;
}

function mensajeDe(grupo) {
  const nombre = document.getElementById("order-customer-name").value.trim();
  const notas = document.getElementById("order-customer-notes").value.trim();
  const paquete = grupo.tipo === "paquete";
  // Lo que escriben las tiendas va en una línea y sin * ni _: no puede fingir otra parte del mensaje
  const wa = texto => textoPlanoWA(texto, 120);
  const lineas = [
    "🛍️ *Nuevo pedido desde Necutla*",
    SEPARADOR_WA,
    paquete
      ? `¡Hola! Vi la promoción *${wa(grupo.nombre)}* en Necutla y quiero hacer este pedido.`
      : `¡Hola, *${wa(grupo.nombre)}*! Vi su catálogo en Necutla y quiero hacer este pedido.`,
    "",
    paquete ? `🏪 *Tiendas:* ${grupo.tiendas.map(wa).join(", ")}` : `🏪 *Tienda:* ${wa(grupo.nombre)}`
  ];
  if (nombre) lineas.push(`👤 *Cliente:* ${textoPlanoWA(nombre, 80)}`);
  lineas.push(`📅 *Fecha:* ${fechaMensaje()}`, "");

  if (paquete) {
    const item = grupo.items[0];
    lineas.push(`🎁 *Paquete:* ${wa(grupo.nombre)}`, `    ${item.cantidad} × ${money(item.precio)} = *${money(item.subtotal)}*`, "", "📦 *Incluye (por paquete):*");
    grupo.incluye.forEach(i => lineas.push(`• ${i.cantidad} × ${wa(i.nombre)} (${wa(i.tienda)})`));
  } else {
    const total = grupo.items.reduce((suma, i) => suma + i.cantidad, 0);
    lineas.push(`🛒 *Productos (${piezas(total)})*`);
    grupo.items.forEach((item, n) => {
      const conOferta = item.subtotal < item.subtotal_base;
      lineas.push(`${n + 1}. *${wa(item.nombre)}*`, `    ${item.cantidad} × ${money(item.precio)} = ${conOferta ? money(item.subtotal_base) : `*${money(item.subtotal)}*`}`);
      if (conOferta) lineas.push(`    🏷️ Oferta${item.oferta ? `: ${wa(item.oferta)}` : ""} → *${money(item.subtotal)}*`);
    });
  }

  lineas.push(SEPARADOR_WA);
  if (grupo.descuento > 0) lineas.push(`🧾 Subtotal: ${money(grupo.subtotal_base)}`, `✨ Ahorras: ${money(grupo.descuento)}`);
  lineas.push(`💰 *Total a pagar: ${money(grupo.total)}*`);
  if (notas) lineas.push("", `📝 *Indicaciones:* ${notas}`);
  lineas.push(
    SEPARADOR_WA,
    paquete ? `🔗 Promociones: ${enlaceSitio("/promociones.html")}` : `🔗 Catálogo: ${enlaceSitio(`/t/${grupo.slug}`)}`,
    "",
    "Quedo pendiente de su confirmación y de cómo hacemos la entrega y el pago. ¡Gracias! 🙌"
  );
  return lineas.join("\n");
}

// Un evento por tienda. value es lo que el servidor calculó: con 2x1 el precio por pieza sale del subtotal.
function medirPedido(grupo) {
  const items = grupo.items.map(i => itemMedido(i.tipo === "paquete" ? "Paquete" : "Producto", i.id, i.nombre, grupo.nombre,
    Math.round(i.subtotal / i.cantidad * 100) / 100, i.cantidad));
  medirCompra("begin_checkout", items, `pedido-${grupo.clave}-${grupo.items.map(i => `${claveDe(i)}x${i.cantidad}`).join(",")}`);
}

// Guarda el pedido para Necutools y Mis pedidos. Sale antes de abrir WhatsApp y con keepalive: en el celular,
// al abrir WhatsApp el navegador queda en segundo plano y antes el pedido a veces no llegaba (2026-12-08).
async function registrarPedido(grupo) {
  const items = grupo.items.map(i => ({ tipo: i.tipo, id: i.id, ...(i.color ? { color: i.color.id } : {}), cantidad: i.cantidad }));
  const firma = `${grupo.clave}|${items.map(i => `${claveItem(i)}x${i.cantidad}`).join(",")}`;
  if (registrados.has(firma)) return;
  registrados.add(firma);
  try {
    await api("/pedidos", { method: "POST", body: { clave: grupo.clave, items }, keepalive: true });
  } catch (e) {
    registrados.delete(firma);
    avisarError(e.status === 401 || e.status === 403 ? e.message
      : `Tu mensaje de WhatsApp está listo, pero el pedido no se guardó en Necutla: ${e.message}`);
  }
}

function nombreListo() {
  const input = document.getElementById("order-customer-name");
  const vacio = !input.value.trim();
  input.closest(".form-group").classList.toggle("is-invalido", vacio);
  input.setAttribute("aria-invalid", String(vacio));
  const estado = document.getElementById("order-customer-name-estado");
  estado.innerHTML = vacio ? `${icon("circle-alert")}Escribe tu nombre para que la tienda sepa quién pide.` : "";
  if (vacio) input.focus();
  return !vacio;
}

function enviar(boton) {
  const clave = boton.dataset.clave;
  const grupo = grupos.find(g => g.clave === clave);
  if (!grupo || boton.classList.contains("is-hecho") || cargarConEspera.pendiente() || !nombreListo()) return;
  const contenedor = document.querySelector(`[data-enviado="${CSS.escape(clave)}"]`);
  if (!grupo.whatsapp.length) return avisarError("Esta tienda todavía no tiene números de WhatsApp. Intenta más tarde.");
  registrarPedido(grupo); // primero: la petición sale antes de que WhatsApp mande el navegador a segundo plano
  enviarPorWhatsApp(boton, grupo.whatsapp, mensajeDe(grupo), contenedor, "Pedido abierto en WhatsApp");
  medirPedido(grupo);
  ofrecerAvisos(contenedor); // ¿Te avisamos cuando cambie tu pedido? (si aún no hay avisos en este navegador)
  const claves = grupo.items.map(claveDe).join(",");
  contenedor.insertAdjacentHTML("beforeend", `
    <div class="form-actions">
      <button type="button" class="btn secondary btn-sm" data-action="quitar" data-claves="${escapeHTML(claves)}">
        ${icon("check")}Ya lo envié: quitar del carrito
      </button>
    </div>`);
}

Object.assign(ACCIONES, {
  cantidad: el => cambiarCantidadEnPantalla(el),
  quitar: el => {
    quitarDelCarrito(el.dataset.claves.split(","));
    cargar();
  },
  vaciar: async () => {
    if (!(await confirmar({ tipo: "peligro", titulo: "¿Vaciar todo el carrito?",
      mensaje: "Se quitan todos los productos de todas las tiendas.", aceptar: "Vaciar carrito" }))) return;
    guardarCarrito([]);
    cargar();
    showToast("Carrito vaciado.");
  },
  enviar: el => enviar(el)
});

document.addEventListener("DOMContentLoaded", async () => {
  const conItems = leerCarrito().length > 0;
  if (conItems) pintarEsqueletos(document.getElementById("cart-groups"), 2, "grupo");
  // En celular "Tus datos" va arriba de los pedidos: si apareciera al llegar los precios, los bajaría de golpe
  // (CLS de 0.24). Con sesión (el nombre en la barra o la pista de comun.js) sale desde el principio.
  if (conItems && (document.querySelector(".barra-nombre") || pistaCuenta())) document.getElementById("cart-summary").hidden = false;
  await sesionCompra();
  if (conItems && !puedePedir()) return renderSinCuenta();
  const nombre = document.getElementById("order-customer-name");
  if (compra && compra.nombre) nombre.value = compra.nombre;
  nombre.addEventListener("input", () => { if (nombre.value.trim()) nombreListo(); });
  cargar();
});
