/**
 * NECUTLA — Funciones compartidas por todas las páginas:
 * API, formato, avisos, carrito (localStorage), WhatsApp y eventos delegados.
 * El carrito solo guarda {tipo, id, cantidad}: nombres y precios siempre los da el servidor.
 */

const CARRITO_KEY = "necutla_carrito";
const CARRITOS_VIEJOS = ["necutla_carrito_global", "carrito_ropa", "carrito_tecnologia", "carrito_dulces",
  "carrito_propaganda", "carrito_papeleria", "carrito_regalos", "carrito_otra"];
const MAX_CANTIDAD = 99;

// ================= API =================
async function api(path, { method = "GET", body, keepalive = false } = {}) {
  // keepalive: la petición sigue aunque la pestaña pase a segundo plano o se cierre (el pedido al abrir WhatsApp)
  const options = { method, headers: {}, credentials: "same-origin", keepalive };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch (e) {
    const sinRed = new Error("No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.");
    sinRed.status = 0;
    throw sinRed;
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "No se pudo completar la acción. Intenta de nuevo.");
    error.status = response.status;
    error.datos = data; // ej. la sugerencia de correo de /clientes/revisar-correo
    throw error;
  }
  return data;
}

// Igual que api(), pero con el avance de la subida (las fotos de Necutools: plan 2026-12-04-ficha-menus-y-subir-fotos).
// alAvanzar recibe de 0 a 100; alEmpezar recibe la petición para poder cancelarla con abort().
function apiConAvance(path, { method = "POST", body } = {}, { alAvanzar = () => {}, alEmpezar = () => {} } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `/api${path}`);
    xhr.withCredentials = true;
    xhr.responseType = "text";
    if (body !== undefined) xhr.setRequestHeader("Content-Type", "application/json");
    xhr.upload.addEventListener("progress", event => {
      if (event.lengthComputable) alAvanzar(Math.round((event.loaded / event.total) * 100));
    });
    xhr.addEventListener("error", () => reject(new Error("No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.")));
    xhr.addEventListener("abort", () => {
      const error = new Error("Subida cancelada. Vuelve a guardar cuando quieras.");
      error.cancelada = true;
      reject(error);
    });
    xhr.addEventListener("load", () => {
      if (xhr.status === 204) return resolve(null);
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* sin JSON */ }
      if (xhr.status < 200 || xhr.status >= 300) {
        const error = new Error(data.error || "No se pudo completar la acción. Intenta de nuevo.");
        error.status = xhr.status;
        error.datos = data;
        return reject(error);
      }
      alAvanzar(100);
      resolve(data);
    });
    alEmpezar(xhr);
    alAvanzar(0); // la caja pasa a "Subiendo" desde que empieza, aunque el navegador tarde en avisar el avance
    xhr.send(body === undefined ? null : JSON.stringify(body));
  });
}

// ================= Formato =================
function money(amount) {
  return "$" + Number(amount).toFixed(2) + " MXN";
}

function escapeHTML(str) {
  return String(str ?? "").replace(/[&<>"']/g, m => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[m]));
}

// "$150.00 MXN", "Desde $150.00 MXN" o "Cotiza tu precio"
function textoPrecio(item) {
  if (item.precio_modo === "cotizar" || item.precio === null) return "Cotiza tu precio";
  return (item.precio_modo === "desde" ? "Desde " : "") + money(item.precio);
}

function imagenDe(item) {
  return item.imagen_url || (item.tipo === "servicio" ? "/imagenes/servicio.svg" : "/imagenes/producto.svg");
}

// ================= Aviso flotante (toast) =================
// El tipo "error" lleva la admiración en rojo, un botón para cerrarlo y dura más
function showToast(message, iconName = "check", { tipo } = {}) {
  let toast = document.getElementById("app-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "app-toast";
    toast.className = "toast-notice";
    document.body.appendChild(toast);
    toast.addEventListener("click", event => {
      if (event.target.closest(".toast-cerrar")) toast.classList.remove("show");
    });
  }
  const error = tipo === "error";
  toast.setAttribute("role", error ? "alert" : "status");
  toast.classList.remove("is-error");
  toast.innerHTML = error
    ? `<span class="toast-insignia">${icon(iconName)}</span><span>${escapeHTML(message)}</span>
       <button type="button" class="toast-cerrar" aria-label="Cerrar aviso">${icon("x")}</button>`
    : `${icon(iconName)}<span>${escapeHTML(message)}</span>`;
  // Se vuelve a poner la clase en otro cuadro para que el temblor se repita con cada error
  if (error) requestAnimationFrame(() => toast.classList.add("is-error"));
  toast.classList.add("show");
  clearTimeout(window._toastTimeout);
  window._toastTimeout = setTimeout(() => toast.classList.remove("show"), error ? 6000 : 3200);
}

function avisarError(message) {
  showToast(message, "circle-alert", { tipo: "error" });
}

// ================= Ventanas de confirmación =================
// Reemplazan a confirm() y prompt(): una sola <dialog> con showModal (atrapa el foco y deja el resto inerte).
// Escape y el clic en el fondo cuentan como "Volver". Si ya hay una abierta, la siguiente espera su turno.
const INSIGNIAS_DIALOGO = { peligro: "triangle-alert", importante: "circle-alert", info: "info", nota: "pencil" };
let colaDialogo = Promise.resolve();

// tres: true → devuelve "aceptar", "volver" o "cerrar" (Escape o clic en el fondo), para cuando "Volver" también hace algo
function abrirDialogo({ titulo, mensaje = "", aceptar, volver = "Volver", tipo = "importante", campo = null, tres = false }) {
  const turno = colaDialogo.then(() => new Promise(resolver => {
    let dialogo = document.getElementById("app-dialogo");
    if (!dialogo) {
      dialogo = document.createElement("dialog");
      dialogo.id = "app-dialogo";
      dialogo.className = "dialogo";
      dialogo.setAttribute("aria-labelledby", "dialogo-titulo");
      dialogo.setAttribute("aria-describedby", "dialogo-mensaje");
      document.body.appendChild(dialogo);
    }
    const peligro = tipo === "peligro";
    dialogo.innerHTML = `
      <form method="dialog" class="dialogo-caja">
        <div class="dialogo-cabeza">
          <span class="dialogo-insignia is-${escapeHTML(tipo)}">${icon(INSIGNIAS_DIALOGO[tipo] || "info")}</span>
          <h2 id="dialogo-titulo">${escapeHTML(titulo)}</h2>
        </div>
        <p id="dialogo-mensaje" class="dialogo-mensaje"${mensaje ? "" : " hidden"}>${escapeHTML(mensaje)}</p>
        ${campo ? `
        <div class="form-group">
          <label for="dialogo-campo">${escapeHTML(campo.etiqueta)}</label>
          <textarea id="dialogo-campo" rows="3" maxlength="${campo.max}">${escapeHTML(campo.valor)}</textarea>
          <span class="dialogo-contador" id="dialogo-contador" aria-live="polite"></span>
        </div>` : ""}
        <div class="dialogo-acciones">
          <button type="submit" class="btn secondary" value="volver">${escapeHTML(volver)}</button>
          <button type="submit" class="btn${peligro ? " danger" : ""}" value="aceptar">${escapeHTML(aceptar)}</button>
        </div>
      </form>`;
    // Cierre con fundido: primero la animación de salida y después el close() nativo.
    // Con movimiento reducido (o si la animación no termina) se cierra en seguida.
    let cerrando = false;
    const cerrar = valor => {
      if (cerrando || !dialogo.open) return;
      cerrando = true;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) { dialogo.close(valor); return; }
      dialogo.classList.add("is-cerrando");
      const alTerminar = event => { if (event.target === dialogo) terminar(); };
      const terminar = () => {
        clearTimeout(respaldo);
        dialogo.removeEventListener("animationend", alTerminar);
        if (dialogo.open) dialogo.close(valor);
      };
      const respaldo = setTimeout(terminar, 400);
      dialogo.addEventListener("animationend", alTerminar);
    };
    const form = dialogo.querySelector("form");
    form.addEventListener("submit", event => {
      event.preventDefault();
      cerrar(event.submitter?.value === "aceptar" ? "aceptar" : "volver");
    });
    // Escape: el navegador lo cerraría de golpe (Chrome no siempre deja frenar "cancel", por eso también la tecla)
    const alCancelar = event => { event.preventDefault(); cerrar("cerrar"); };
    form.addEventListener("keydown", event => { if (event.key === "Escape") alCancelar(event); });
    dialogo.addEventListener("cancel", alCancelar);
    const textarea = dialogo.querySelector("#dialogo-campo");
    if (textarea) {
      const contar = () => { dialogo.querySelector("#dialogo-contador").textContent = `${textarea.value.length} de ${campo.max}`; };
      textarea.addEventListener("input", contar);
      textarea.addEventListener("keydown", event => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) cerrar("aceptar");
      });
      contar();
    }
    // Clic en el fondo (fuera de la tarjeta) = Volver
    const alClicFondo = event => { if (event.target === dialogo) cerrar("cerrar"); };
    dialogo.addEventListener("click", alClicFondo);
    const previo = document.activeElement;
    dialogo.addEventListener("close", () => {
      dialogo.classList.remove("is-cerrando");
      dialogo.removeEventListener("click", alClicFondo);
      dialogo.removeEventListener("cancel", alCancelar);
      if (previo && previo.isConnected) previo.focus();
      const ok = dialogo.returnValue === "aceptar";
      if (tres) return resolver(ok || dialogo.returnValue === "volver" ? dialogo.returnValue : "cerrar");
      resolver(ok ? (textarea ? textarea.value : true) : (textarea ? null : false));
    }, { once: true });
    dialogo.returnValue = "";
    dialogo.showModal();
    // En lo peligroso el foco empieza en Volver; en lo demás, en el campo o en la acción
    (textarea || dialogo.querySelector(peligro ? '[value="volver"]' : '[value="aceptar"]')).focus();
  }));
  colaDialogo = turno.catch(() => {});
  return turno;
}

// confirmar({ titulo, mensaje, aceptar, volver, tipo: "peligro" | "importante" | "info" }) → true / false
function confirmar(opciones) {
  return abrirDialogo(opciones);
}

// pedirTexto({ titulo, mensaje, etiqueta, valor, max, aceptar }) → el texto, o null si eligió Volver
function pedirTexto({ etiqueta, valor = "", max = 200, tipo = "nota", ...resto }) {
  return abrirDialogo({ ...resto, tipo, campo: { etiqueta, valor, max } });
}

// ================= Medición (Google Analytics por Tag Manager) =================
// window.dataLayer solo existe si la persona aceptó las cookies (public/js/etiquetas.js): sin él no se mide nada.
// Nunca se manda el nombre, el correo ni el teléfono del cliente: solo datos del producto.
const compraMedida = new Set();
let tiendaDeLaPagina = ""; // En /t/<slug> los productos no traen su tienda: la pone tienda.js

// Un artículo como lo pide GA4. La tienda va en item_category para ver los reportes por tienda sin dimensiones extra.
function itemMedido(tipo, id, nombre, tienda, precio, cantidad = 1) {
  const item = { item_id: `${tipo.toLowerCase()}-${id}`, item_name: nombre, item_category: tienda, item_category2: tipo, quantity: cantidad };
  if (Number.isFinite(precio)) item.price = precio;
  return item;
}

// firma: evita contar dos veces lo mismo si se vuelve a tocar el botón en esta visita
function medirCompra(evento, items, firma = null) {
  if (!window.dataLayer) return;
  if (firma) {
    if (compraMedida.has(firma)) return;
    compraMedida.add(firma);
  }
  const value = Math.round(items.reduce((suma, i) => suma + (i.price || 0) * i.quantity, 0) * 100) / 100;
  window.dataLayer.push({ ecommerce: null }); // Limpia el evento anterior para que no se mezclen sus artículos
  window.dataLayer.push({ event: evento, ecommerce: { currency: "MXN", value, items } });
}

// Pedir información de un servicio cuenta como pedido enviado. Con "desde" o "a cotizar" no hay precio que sumar.
function medirServicio(servicio, tienda) {
  const precio = servicio.precio_modo === "fijo" ? servicio.precio : null;
  medirCompra("begin_checkout", [itemMedido("Servicio", servicio.id, servicio.nombre, tienda, precio)], `servicio-${servicio.id}`);
}

// ================= Carrito =================
function leerCarrito() {
  try {
    const items = JSON.parse(localStorage.getItem(CARRITO_KEY));
    if (!Array.isArray(items)) return [];
    return items.filter(i => i && (i.tipo === "producto" || i.tipo === "paquete")
      && Number.isInteger(i.id) && Number.isInteger(i.cantidad) && i.cantidad > 0
      && (i.color === undefined || Number.isInteger(i.color)) && (i.colores === undefined || coloresValidos(i.colores)));
  } catch (e) {
    return [];
  }
}

// Colores elegidos en un paquete: {id del producto: id del color}
function coloresValidos(colores) {
  return Boolean(colores) && typeof colores === "object" && !Array.isArray(colores)
    && Object.entries(colores).every(([producto, color]) => /^[1-9]\d{0,9}$/.test(producto) && Number.isInteger(color) && color > 0);
}

// Un mismo producto en dos colores son dos renglones del carrito, y un paquete en dos combinaciones también.
// Es la misma clave que arma leer_carrito() en app/api.php (los ids salen ordenados). Sin comas: "quitar" las separa con una.
function claveItem(i) {
  const colores = i.colores ? Object.keys(i.colores).sort((a, b) => a - b).map(p => i.colores[p]) : [];
  return `${i.tipo}-${i.id}${i.color ? `-c${i.color}` : ""}${colores.length ? `-k${colores.join(".")}` : ""}`;
}

// Las muestras de color llevan el color real del producto (dato del vendedor) en data-hex;
// se pinta por CSSOM porque la CSP no permite style="" en el HTML
function pintarMuestras(raiz = document) {
  raiz.querySelectorAll("[data-hex]").forEach(el => {
    if (/^#[0-9a-f]{6}$/i.test(el.dataset.hex)) el.style.setProperty("--muestra", el.dataset.hex);
  });
}

function guardarCarrito(items) {
  try {
    localStorage.setItem(CARRITO_KEY, JSON.stringify(items));
  } catch (e) { /* almacenamiento no disponible */ }
  actualizarContador(true);
}

// colores: solo en los paquetes, {id del producto: id del color}
function agregarAlCarrito(tipo, id, nombre, color = null, colores = null) {
  const items = leerCarrito();
  const nuevo = { tipo, id, ...(color ? { color } : {}), ...(colores && Object.keys(colores).length ? { colores } : {}), cantidad: 1 };
  const existente = items.find(i => claveItem(i) === claveItem(nuevo));
  if (existente) existente.cantidad = Math.min(MAX_CANTIDAD, existente.cantidad + 1);
  else items.push(nuevo);
  guardarCarrito(items);
  showToast(`Agregado al carrito: ${nombre}`);
}

function cambiarCantidad(clave, delta) {
  const items = leerCarrito();
  const item = items.find(i => claveItem(i) === clave);
  if (!item) return;
  item.cantidad = Math.min(MAX_CANTIDAD, item.cantidad + delta);
  guardarCarrito(items.filter(i => i.cantidad > 0));
}

function quitarDelCarrito(claves) {
  const quitar = new Set(claves);
  guardarCarrito(leerCarrito().filter(i => !quitar.has(claveItem(i))));
}

function actualizarContador(pulso = false) {
  const total = leerCarrito().reduce((suma, i) => suma + i.cantidad, 0);
  document.querySelectorAll(".cart-count").forEach(el => {
    el.textContent = total;
    el.classList.toggle("is-cero", total === 0);
  });
  if (!pulso) return;
  document.querySelectorAll(".cart-pill").forEach(pill => {
    pill.classList.remove("pulse");
    void pill.offsetWidth;
    pill.classList.add("pulse");
  });
}

// Los carritos de antes guardaban nombre y precio sin id: no se pueden convertir con seguridad
function migrarCarritoViejo() {
  let teniaProductos = false;
  try {
    for (const key of CARRITOS_VIEJOS) {
      const viejo = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(viejo) && viejo.length) teniaProductos = true;
      localStorage.removeItem(key);
    }
  } catch (e) { /* almacenamiento no disponible */ }
  if (teniaProductos) {
    setTimeout(() => showToast("Actualizamos el carrito. Vuelve a agregar los productos que tenías.", "info"), 400);
  }
}

// ================= WhatsApp =================
// Directo a api.whatsapp.com: la redirección de wa.me cambia cada emoji por "�" (se ve en WhatsApp Web)
function enlaceWhatsApp(numero, mensaje) {
  return `https://api.whatsapp.com/send?phone=${String(numero).replace(/\D/g, "")}&text=${encodeURIComponent(mensaje)}`;
}

// Piezas compartidas de los mensajes (los emojis solo se permiten en el texto que va a WhatsApp)
const SEPARADOR_WA = "━".repeat(15);

function fechaMensaje() {
  return new Date().toLocaleString("es-MX", {
    weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "America/Mexico_City"
  });
}

function enlaceSitio(ruta) {
  return location.origin + ruta;
}

// Texto del vendedor dentro del mensaje: en una línea y sin * ni _ (WhatsApp los toma como negritas o cursivas)
function textoPlanoWA(texto, maximo) {
  const limpio = String(texto || "").replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim();
  if (limpio.length <= maximo) return limpio;
  const corte = limpio.slice(0, maximo);
  return `${corte.slice(0, corte.lastIndexOf(" ") > maximo * 0.6 ? corte.lastIndexOf(" ") : maximo).replace(/[\s.,;:]+$/, "")}…`;
}

// Mensaje para pedir información de un servicio: el mismo desde la tienda y desde /p/<id>
// (plan 2026-11-21-servicios-carrusel-y-mensaje-whatsapp)
function mensajeServicio(servicio, tienda) {
  const cotizar = servicio.precio_modo === "cotizar" || servicio.precio === null;
  const lineas = [
    "🛠️ *Solicitud de servicio desde Necutla*",
    SEPARADOR_WA,
    `¡Hola, *${textoPlanoWA(tienda, 120)}*! Vi su servicio en Necutla y me interesa.`,
    "",
    `🔧 *Servicio:* ${textoPlanoWA(servicio.nombre, 120)}`,
    `💵 *Precio:* ${cotizar ? "A cotizar" : textoPrecio(servicio)}`
  ];
  if (cotizar) lineas.push("    Me gustaría saber cuánto costaría.");
  else if (servicio.precio_modo === "desde") lineas.push("    Entiendo que el precio final depende de lo que necesite.");
  const detalles = /de ejemplo/i.test(servicio.descripcion || "") ? "" : textoPlanoWA(servicio.descripcion, 160);
  if (detalles) lineas.push(`📝 *Detalles:* ${detalles}`);
  const cliente = compra && compra.autenticado && compra.nombre ? textoPlanoWA(compra.nombre, 80) : "";
  if (cliente) lineas.push(`👤 *Cliente:* ${cliente}`);
  lineas.push(
    `📅 *Fecha:* ${fechaMensaje()}`,
    SEPARADOR_WA,
    "❓ *Me gustaría saber:*",
    "• ¿Tienen disponibilidad?",
    "• ¿Cuánto tarda y qué necesitan de mi parte?",
    "• ¿Cómo lo agendamos y cómo se paga?",
    SEPARADOR_WA,
    `🔗 Ver el servicio: ${enlaceSitio(`/p/${servicio.id}`)}`,
    "",
    "¡Gracias! Quedo al pendiente 🙌"
  );
  return lineas.join("\n");
}

// Abre el chat con el primer número. Si hay más vendedores, deja botones para escribirles también
// (abrir varias ventanas seguidas lo bloquea el navegador).
function abrirWhatsApp(numeros, mensaje, contenedor) {
  if (!numeros.length) {
    avisarError("Esta tienda todavía no tiene números de WhatsApp. Intenta más tarde.");
    return false;
  }
  window.open(enlaceWhatsApp(numeros[0], mensaje), "_blank", "noopener");
  if (contenedor) {
    // Por si la pestaña no se abrió o se cerró: el mismo mensaje, sin volver a registrar nada
    const reabrir = `<a class="btn ghost btn-sm" href="${escapeHTML(enlaceWhatsApp(numeros[0], mensaje))}" target="_blank" rel="noopener">${icon("message-circle")}Volver a abrir WhatsApp</a>`;
    contenedor.innerHTML = numeros.length > 1 ? `
      <div class="notice success">
        ${icon("check")}
        <div>
          <span>Se abrió el chat con el vendedor 1. Pulsa "Enviar" en WhatsApp. También puedes escribirle a:</span>
          <div class="wa-more">
            ${numeros.slice(1).map((n, i) => `<a class="btn wa btn-sm" href="${escapeHTML(enlaceWhatsApp(n, mensaje))}" target="_blank" rel="noopener">${icon("message-circle")}Vendedor ${i + 2}</a>`).join("")}
            ${reabrir}
          </div>
        </div>
      </div>` : `
      <div class="notice success">
        ${icon("check")}
        <div>
          <span>Se abrió WhatsApp con tu mensaje. Solo pulsa "Enviar".</span>
          <div class="wa-more">${reabrir}</div>
        </div>
      </div>`;
  }
  return true;
}

// ================= Botón de WhatsApp con 3 estados (plan 2026-11-08) =================
// 1. Al tocarlo dice "Abriendo WhatsApp" y se deshabilita. 2. Abre WhatsApp. 3. Queda en "hecho" con palomita:
// otro toque ya no abre otro chat ni repite el pedido. Si no se pudo abrir, regresa como estaba.
function enviarPorWhatsApp(boton, numeros, mensaje, contenedor, textoHecho) {
  if (boton && (boton.classList.contains("is-hecho") || boton.getAttribute("aria-busy") === "true")) return false;
  botonOcupado(boton, "Abriendo WhatsApp");
  if (!abrirWhatsApp(numeros, mensaje, contenedor)) {
    botonListo(boton);
    return false;
  }
  const terminar = () => botonHecho(boton, textoHecho);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) terminar();
  else setTimeout(terminar, 600);
  return true;
}

function botonHecho(boton, texto) {
  if (!boton || !boton.isConnected) return;
  const conFoco = document.activeElement === boton || document.activeElement === document.body;
  TEXTOS_LISTOS.delete(boton);
  boton.innerHTML = `${icon("check")}${escapeHTML(texto)}`;
  boton.classList.add("is-hecho");
  boton.removeAttribute("aria-busy");
  boton.disabled = false;
  boton.setAttribute("aria-disabled", "true");
  if (conFoco) boton.focus();
}

// Hecho por un rato (plan 2026-12-07): "Agregar al carrito" dice "Agregado al carrito" 2 s y regresa.
// No deshabilita: se puede volver a tocar para sumar otra pieza. Los de solo icono cambian solo el icono.
const HECHOS_UN_RATO = new WeakMap();
function botonHechoUnRato(boton, texto, ms = 2000) {
  if (!boton || !boton.isConnected) return;
  const previo = HECHOS_UN_RATO.get(boton);
  if (previo) clearTimeout(previo.temporizador);
  const antes = previo ? previo.antes : boton.innerHTML;
  const conTexto = boton.textContent.trim() !== "";
  boton.innerHTML = conTexto ? `${icon("check")}${escapeHTML(texto)}` : icon("check");
  boton.classList.add("is-hecho");
  const temporizador = setTimeout(() => {
    HECHOS_UN_RATO.delete(boton);
    if (!boton.isConnected) return;
    boton.innerHTML = antes;
    boton.classList.remove("is-hecho");
  }, matchMedia("(prefers-reduced-motion: reduce)").matches ? ms + 1000 : ms);
  HECHOS_UN_RATO.set(boton, { antes, temporizador });
}

// ================= Esperar a que paren las llamadas (debounce, plan 2026-11-08) =================
// fn corre una sola vez, ms después de la última llamada. .ya() la corre en seguida si había una pendiente.
function conEspera(fn, ms) {
  let temporizador = null;
  let ultimos = [];
  const envuelta = (...args) => {
    ultimos = args;
    clearTimeout(temporizador);
    temporizador = setTimeout(() => { temporizador = null; fn(...ultimos); }, ms);
  };
  envuelta.pendiente = () => temporizador !== null;
  envuelta.cancelar = () => { clearTimeout(temporizador); temporizador = null; };
  return envuelta;
}

// ================= Calificaciones =================
// Estrellas rellenas según el promedio redondeado. Sin opiniones, un texto corto.
function estrellas(promedio, total) {
  if (!total) return `<div class="rating rating-none">Sin opiniones todavía</div>`;
  const llenas = Math.round(promedio);
  const iconos = [1, 2, 3, 4, 5].map(i => (i <= llenas ? icon("star-fill", "star is-on") : icon("star", "star"))).join("");
  const texto = `${Number(promedio).toFixed(1)} de 5 estrellas, ${total} ${total === 1 ? "opinión" : "opiniones"}`;
  return `<div class="rating" role="img" aria-label="${texto}">${iconos}<span>${Number(promedio).toFixed(1)} (${total})</span></div>`;
}

// Estrellas de una sola opinión (sin promedio ni conteo)
function estrellasDe(n) {
  const iconos = [1, 2, 3, 4, 5].map(i => (i <= n ? icon("star-fill", "star is-on") : icon("star", "star"))).join("");
  return `<span class="rating" role="img" aria-label="${n} de 5 estrellas">${iconos}</span>`;
}

// ================= Ofertas en tarjetas =================
const DIAS_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

function fechaCorta(iso) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: "UTC" });
}

// "Temporada de Navidad · Hasta el 25 de diciembre", "Remate · Quedan 3 piezas"
function detalleOferta(oferta) {
  const partes = [];
  if (oferta.clase === "temporada") partes.push(`Temporada de ${oferta.temporada}`);
  if (oferta.clase === "remate") partes.push("Remate");
  if (oferta.piezas) partes.push(oferta.piezas === 1 ? "Queda 1 pieza" : `Quedan ${oferta.piezas} piezas`);
  if (oferta.fin) partes.push(`Hasta el ${fechaCorta(oferta.fin)}`);
  return partes.join(" · ");
}

// ================= Tarjetas de producto y servicio =================
// Partes que comparten la tarjeta y la página del producto
function etiquetasProducto(p) {
  const oferta = p.oferta;
  return [
    oferta ? `<span class="tag-oferta${oferta.clase === "remate" ? " is-remate" : ""}">${icon("tag")}${escapeHTML(oferta.titulo)}</span>` : "",
    p.disponibilidad && p.disponibilidad !== "Disponible" ? `<span class="status-badge">${escapeHTML(p.disponibilidad)}</span>` : "",
    p.colores_total > 1 ? `<span class="status-badge">${p.colores_total} colores</span>` : ""
    // "Agotado" ya lo dice el botón deshabilitado (plan 2026-12-13-unslop): no se repite en etiqueta
  ].join("");
}

// El precio va en texto --tinta grande, sin placa amarilla (plan 2026-12-13-unslop)
function precioProducto(p) {
  const oferta = p.oferta;
  const clase = "price";
  if (!oferta || oferta.precio_oferta === null) return `<div class="${clase}">${escapeHTML(textoPrecio(p))}</div>`;
  return `<div class="price-row"><span class="${clase}">${money(oferta.precio_oferta)}</span><s class="price-old">${money(p.precio)}</s>${oferta.descuento ? `<span class="price-off">Ahorras ${oferta.descuento}%</span>` : ""}</div>`;
}

// opciones.conTienda: en búsqueda y vitrina los servicios llevan a su tienda
function accionProducto(p, opciones = {}) {
  if (p.tipo === "servicio" && opciones.conTienda) {
    return `<a class="btn secondary" href="/t/${escapeHTML(p.slug)}#servicios">${icon("store")}Ver en ${escapeHTML(p.tienda)}</a>`;
  }
  if (p.tipo === "servicio") {
    return `<button type="button" class="btn wa" data-action="pedir-servicio" data-id="${Number(p.id)}">${icon("message-circle")}Pedir información por WhatsApp</button>`;
  }
  if (p.agotado) {
    return `<button type="button" class="btn secondary" disabled>${icon("shopping-cart")}Agotado</button>`;
  }
  // Con colores, el color se elige en la página del producto
  if (p.colores_total > 0 && !opciones.enDetalle) {
    return `<a class="btn secondary" href="/p/${Number(p.id)}">${icon("palette")}Elegir color</a>`;
  }
  const datos = `data-tipo="producto" data-id="${Number(p.id)}" data-nombre="${escapeHTML(p.nombre)}" data-precio="${Number(p.oferta?.precio_oferta ?? p.precio)}" data-tienda="${escapeHTML(p.tienda || "")}"`;
  // En la tarjeta el botón va secundario: con 20 tarjetas, 20 botones amarillos competirían con los productos.
  if (!opciones.enDetalle) return `<button type="button" class="btn secondary" data-action="agregar" ${datos}>${icon("shopping-cart")}Agregar al carrito</button>`;
  // En la ficha, "Pedir ahora" es la acción principal (plan 2026-11-29-pedir-ahora-e-investigacion-de-pagos)
  return `<div class="producto-botones">
    <button type="button" class="btn" data-action="pedir-ahora" ${datos}>${icon("zap")}Pedir ahora</button>
    <button type="button" class="btn secondary" data-action="agregar" ${datos}>${icon("shopping-cart")}Agregar al carrito</button>
  </div>`;
}

// ================= Subsecciones con botones (plan 2026-11-09-fotos-editor-carrusel-color-y-footer) =================
function subseccionActiva(grupo) {
  const boton = document.querySelector(`[data-action="subseccion"][data-grupo="${grupo}"][aria-pressed="true"]`);
  return boton ? boton.dataset.sub : null;
}

// Si el botón pedido está oculto, se muestra el primero visible
function mostrarSubseccion(grupo, sub) {
  const botones = [...document.querySelectorAll(`[data-action="subseccion"][data-grupo="${grupo}"]`)];
  const elegido = botones.find(b => b.dataset.sub === sub && !b.hidden) || botones.find(b => !b.hidden);
  if (!elegido) return;
  botones.forEach(b => b.setAttribute("aria-pressed", String(b === elegido)));
  document.querySelectorAll(`.subseccion[data-grupo="${grupo}"]`).forEach(el => { el.hidden = el.dataset.sub !== elegido.dataset.sub; });
  document.dispatchEvent(new CustomEvent("subseccion", { detail: { grupo, sub: elegido.dataset.sub } }));
}

// ================= Fotos que no caben en su marco (plan 2026-11-09-fotos-editor-carrusel-color-y-footer) =================
// Solo cambia cómo se muestran: el archivo guardado no se toca. Las proporciones son fijas porque hay imágenes en paneles ocultos.
const MARCOS_DE_FOTO = [
  [".producto-img img", 1],
  [".card-producto .card-img-wrap img", 1],
  [".card-img-wrap img, .card > img, .letrero-img img", 16 / 10],
  [".admin-thumb", 1]
];
const RECORTE_MAXIMO = 0.2;
const ANGOSTA = 0.75; // Más angosta que esto respecto a su marco: agrandarla la dejaría borrosa
const BORDE_PAREJO = 18; // Diferencia promedio por canal para considerar que el borde es de un solo color
const lienzoFoto = document.createElement("canvas");
lienzoFoto.width = lienzoFoto.height = 32;

// Color del borde que queda junto a las franjas; null si es variado o transparente (entonces se usa --gis)
function colorDeBorde(fuente, alta) {
  try {
    const ctx = lienzoFoto.getContext("2d", { willReadFrequently: true });
    ctx.clearRect(0, 0, 32, 32);
    ctx.drawImage(fuente, 0, 0, 32, 32);
    const { data } = ctx.getImageData(0, 0, 32, 32);
    const puntos = [];
    for (let i = 0; i < 32; i++) puntos.push(...(alta ? [[0, i], [31, i]] : [[i, 0], [i, 31]]));
    const pixeles = puntos.map(([x, y]) => Array.from(data.subarray((y * 32 + x) * 4, (y * 32 + x) * 4 + 4)));
    if (pixeles.some(c => c[3] < 250)) return null;
    const promedio = [0, 1, 2].map(n => pixeles.reduce((suma, c) => suma + c[n], 0) / pixeles.length);
    const diferencia = pixeles.reduce((suma, c) => suma + promedio.reduce((d, v, n) => d + Math.abs(c[n] - v), 0) / 3, 0) / pixeles.length;
    return diferencia <= BORDE_PAREJO ? `rgb(${promedio.map(Math.round).join(" ")})` : null;
  } catch {
    return null;
  }
}

// fuente: la imagen de donde salen las medidas, si todavía no es la que se ve (carrusel)
function ajustarFoto(img, fuente = img) {
  const marco = MARCOS_DE_FOTO.find(([selector]) => img.matches(selector));
  if (!marco || !fuente.naturalWidth || /\.svg(\?|$)/.test(fuente.currentSrc || fuente.src)) {
    if (marco) quitarAjuste(img);
    return;
  }
  const proporcion = fuente.naturalWidth / fuente.naturalHeight;
  const recorte = 1 - Math.min(proporcion / marco[1], marco[1] / proporcion);
  const chica = img.clientWidth > 0 && !img.srcset && fuente.naturalWidth < img.clientWidth * ANGOSTA;
  if (recorte <= RECORTE_MAXIMO && !chica) return quitarAjuste(img);
  img.classList.add("foto-completa");
  const fondo = colorDeBorde(fuente, proporcion < marco[1]);
  if (fondo) img.style.setProperty("--foto-fondo", fondo);
  else img.style.removeProperty("--foto-fondo");
}

function quitarAjuste(img) {
  img.classList.remove("foto-completa");
  img.style.removeProperty("--foto-fondo");
}

document.addEventListener("load", event => {
  if (event.target instanceof HTMLImageElement) ajustarFoto(event.target);
}, true);
document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll("img").forEach(img => { if (img.complete) ajustarFoto(img); });
});

// ================= Carrusel de fotos (plan 2026-11-08-carrusel-fotos-producto) =================
// Excepción de movimiento autorizada por el usuario solo para ese plan. Con movimiento reducido no cambia solo.
function fotosDe(p) {
  return p.fotos && p.fotos.length ? p.fotos : [imagenDe(p)];
}

function crearCarrusel(marco, fotos, { espera, alCambiar = () => {} }) {
  const img = marco.querySelector("img");
  const sinMovimiento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let actual = 0, turno = 0, reloj = null;

  // La foto nueva ya decodificada entra mientras una copia de la anterior sale: no hay parpadeo ni salto
  async function pintar(url, atras) {
    const mio = ++turno;
    const previa = new Image();
    previa.src = url;
    try { await previa.decode(); } catch { return; }
    if (mio !== turno || !img.isConnected) return;
    marco.querySelectorAll(".carrusel-sale").forEach(el => el.remove());
    if (!sinMovimiento()) {
      const sale = img.cloneNode();
      const fondo = img.style.getPropertyValue("--foto-fondo");
      sale.removeAttribute("id");
      sale.removeAttribute("loading");
      sale.removeAttribute("style");
      sale.alt = "";
      sale.className = `carrusel-sale${atras ? " is-atras" : ""}${img.classList.contains("foto-completa") ? " foto-completa" : ""}`;
      if (fondo) sale.style.setProperty("--foto-fondo", fondo);
      sale.addEventListener("animationend", () => sale.remove(), { once: true });
      marco.append(sale);
      img.classList.remove("carrusel-entra", "is-atras");
      void img.offsetWidth; // para que la animación vuelva a correr
      img.classList.add("carrusel-entra");
      img.classList.toggle("is-atras", atras);
    }
    ajustarFoto(img, previa);
    img.src = url;
  }

  const carrusel = {
    pausado: false,
    ir(i, atras = false) {
      actual = (i + fotos.length) % fotos.length;
      alCambiar(actual);
      pintar(fotos[actual], atras);
    },
    avanzar() { carrusel.ir(actual + 1); },
    retroceder() { carrusel.ir(actual - 1, true); },
    aLaPrimera() { if (actual) carrusel.ir(0, true); },
    detener() { clearTimeout(reloj); reloj = null; },
    programar() {
      carrusel.detener();
      reloj = setTimeout(() => {
        if (!img.isConnected) return;
        if (!carrusel.pausado && !document.hidden) carrusel.avanzar();
        carrusel.programar();
      }, espera);
    },
    iniciar(inmediato = false) {
      if (sinMovimiento() || fotos.length < 2) return;
      if (inmediato) carrusel.avanzar();
      carrusel.programar();
    },
    // Después de cambiar a mano, la siguiente foto espera el tiempo completo
    reiniciar() { if (reloj) carrusel.programar(); },
    // Otra lista de fotos (el carrusel de un color): empieza desde la primera y sigue corriendo
    cambiar(lista) {
      fotos = lista;
      actual = 0;
      carrusel.detener();
      alCambiar(0);
      pintar(fotos[0], false);
      carrusel.iniciar();
    }
  };
  return carrusel;
}

// Tarjetas: el carrusel empieza cuando el cursor entra y, al salir, vuelve a la primera foto.
// En pantallas táctiles no hay cursor: se queda la primera foto.
if (matchMedia("(hover: hover)").matches) {
  const carruselesDeTarjeta = new WeakMap();
  const marcoDe = (event) => {
    const tarjeta = event.target.closest && event.target.closest(".card");
    if (!tarjeta || tarjeta.contains(event.relatedTarget)) return null;
    return tarjeta.querySelector(".card-img-wrap[data-fotos]");
  };
  document.addEventListener("mouseover", event => {
    const marco = marcoDe(event);
    if (!marco) return;
    if (!carruselesDeTarjeta.has(marco)) carruselesDeTarjeta.set(marco, crearCarrusel(marco, marco.dataset.fotos.split(" "), { espera: 2000 }));
    carruselesDeTarjeta.get(marco).iniciar(true);
  });
  document.addEventListener("mouseout", event => {
    const marco = marcoDe(event);
    const carrusel = marco && carruselesDeTarjeta.get(marco);
    if (!carrusel) return;
    carrusel.detener();
    carrusel.aLaPrimera();
  });
}

// Icono de la tienda; si el nombre no está en el sprite (o no viene), el de tienda
function iconoTienda(nombre) {
  return icon(typeof NECUTLA_ICONS !== "undefined" && Object.hasOwn(NECUTLA_ICONS, nombre || "") ? nombre : "store");
}

// opciones.conTienda: muestra la tienda (búsqueda y vitrina)
// opciones.primera: tarjeta de la primera fila, que se ve al abrir; su foto se pide de inmediato y no al acercarse
function tarjetaProducto(p, opciones = {}) {
  const enlace = `/p/${Number(p.id)}`;
  const etiquetas = etiquetasProducto(p);
  const detalle = p.oferta ? detalleOferta(p.oferta) : "";
  const fotos = fotosDe(p);
  const carrusel = fotos.length > 1 ? ` carrusel-marco" data-fotos="${escapeHTML(fotos.join(" "))}` : "";
  // Tarjeta de tienda en línea (plan 2026-11-24-rediseno-tienda-en-linea): foto cuadrada, precio primero,
  // nombre en dos líneas, calificación y la acción. La descripción se lee en la página del producto.
  // Regla 60-30-10 (plan 2026-11-27-jerarquia-precio-tienda-y-nombre-en-barra): el precio es lo único amarillo y la
  // tienda va en un letrero sobre la foto, aparte de lo que dice el producto. Es hermano del enlace de la foto (un
  // enlace no puede ir dentro de otro).
  const letrero = opciones.conTienda && p.slug
    ? `<a class="card-tienda" href="/t/${escapeHTML(p.slug)}">${iconoTienda(p.icono)}<span>${escapeHTML(p.tienda)}</span></a>` : "";
  return `
    <article class="card card-producto">
      <div class="card-foto">
        <a class="card-img-wrap${carrusel}" href="${enlace}" tabindex="-1" aria-hidden="true"><img src="${escapeHTML(fotos[0])}" alt="" ${opciones.primera ? "" : `loading="lazy" `}decoding="async"></a>
        ${letrero}
      </div>
      ${precioProducto(p)}
      <h3><a class="card-link" href="${enlace}">${escapeHTML(p.nombre)}</a></h3>
      ${estrellas(p.calificacion, p.resenas)}
      ${etiquetas ? `<div class="card-tags">${etiquetas}</div>` : ""}
      ${detalle ? `<div class="offer-detail">${escapeHTML(detalle)}</div>` : ""}
      ${accionProducto(p, opciones)}
      <div data-wa-for="${Number(p.id)}"></div>
    </article>`;
}

// ================= Cargar al acercarse (plan 2026-11-11-carga-progresiva-y-cache-de-fotos) =================
// Llama fn cuando el elemento queda a `margen` de entrar a la pantalla. Así lo de abajo (más tarjetas, la vitrina,
// las opiniones) se pide y se pinta solo si el usuario baja hasta ahí. Sin IntersectionObserver, llama fn de una vez.
// Con repetir, sigue observando: fn se llama cada vez que el elemento se acerca, y si devuelve true (pintó más)
// se vuelve a revisar, porque el elemento puede seguir cerca. Devuelve esa misma función de revisar, para usarla
// cuando la lista cambia (un filtro, otra pestaña).
function alAcercarse(elemento, fn, { margen = "600px", repetir = false } = {}) {
  if (!elemento) return () => {};
  if (!("IntersectionObserver" in window)) {
    fn();
    return () => {};
  }
  const observador = new IntersectionObserver(entradas => {
    if (!entradas.some(e => e.isIntersecting)) return;
    if (!repetir) {
      observador.disconnect();
      fn();
      return;
    }
    if (fn()) revisar();
  }, { rootMargin: `${margen} 0px ${margen} 0px` });
  // Al volver a observar, el navegador manda de nuevo si está cerca o no
  function revisar() {
    observador.unobserve(elemento);
    requestAnimationFrame(() => observador.observe(elemento));
  }
  observador.observe(elemento);
  return revisar;
}

// ================= Vitrina de ofertas (final de la portada y de cada tienda) =================
const VITRINA_INICIAL = 6;

function textosBloque(bloque, dia, deTienda) {
  if (bloque.clase === "temporada") {
    return {
      titulo: `Temporada de ${bloque.temporada}`,
      desc: deTienda ? "Descuentos de temporada en esta tienda, por tiempo limitado." : "Descuentos de temporada en las tiendas de Necutla, por tiempo limitado."
    };
  }
  if (bloque.clase === "semanal") {
    return { titulo: `Ofertas de este ${DIAS_SEMANA[dia]}`, desc: "Ofertas que se repiten cada semana y hoy sí aplican." };
  }
  return { titulo: "Remates", desc: "Liquidación de piezas: se venden hasta que se acaben." };
}

function bloqueVitrina(bloque, i, dia, deTienda) {
  const { titulo, desc } = textosBloque(bloque, dia, deTienda);
  const tarjetas = bloque.productos.map((p, j) => tarjetaProducto(p, { conTienda: !deTienda })
    .replace('<article class="card card-producto">', `<article class="card card-producto"${j >= VITRINA_INICIAL ? " hidden" : ""}>`)).join("");
  const ocultas = bloque.productos.length - VITRINA_INICIAL;
  return `
    <section class="vitrina-bloque" aria-labelledby="vitrina-${i}">
      <div class="vitrina-head">
        <h3 id="vitrina-${i}">${escapeHTML(titulo)}</h3>
        <p>${escapeHTML(desc)}</p>
      </div>
      <div class="grid grid-productos">${tarjetas}</div>
      ${ocultas > 0 ? `
        <div class="list-more">
          <button type="button" class="btn secondary" data-action="vitrina-mas">${icon("chevron-down")}Mostrar ${ocultas} más</button>
        </div>` : ""}
    </section>`;
}

// Llena la sección #vitrina; si no hay ofertas vigentes, se queda oculta
async function cargarVitrina(slugTienda = "") {
  const seccion = document.getElementById("vitrina");
  if (!seccion) return;
  try {
    const { dia, bloques } = await api(`/vitrina${slugTienda ? `?tienda=${encodeURIComponent(slugTienda)}` : ""}`);
    if (!bloques.length) return;
    document.getElementById("vitrina-bloques").innerHTML = bloques.map((b, i) => bloqueVitrina(b, i, dia, Boolean(slugTienda))).join("");
    seccion.hidden = false;
  } catch (e) { /* sin vitrina, la página sigue igual */ }
}

// ================= Botón ocupado (plan 2026-10-29) =================
// Mientras espera al servidor, el botón dice la acción en curso ("Guardar producto" → "Guardando producto"),
// queda deshabilitado y con aria-busy; sin spinner. botonListo() lo regresa como estaba.
const VERBOS_OCUPADO = {
  Activar: "Activando", Agregar: "Agregando", Buscar: "Buscando", Cambiar: "Cambiando", Confirmar: "Confirmando",
  Crear: "Creando", Desactivar: "Desactivando", Entrar: "Entrando", Enviar: "Enviando", Guardar: "Guardando",
  Iniciar: "Iniciando", Publicar: "Publicando", Reenviar: "Reenviando", Verificar: "Verificando"
};

const TEXTOS_LISTOS = new WeakMap();

function botonOcupado(boton, texto) {
  if (!boton || boton.getAttribute("aria-busy") === "true") return;
  // El texto puede ir suelto o dentro de un <span> (ej. "Agregar color")
  const recorrido = document.createTreeWalker(boton, NodeFilter.SHOW_TEXT, { acceptNode: n => n.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP });
  const nodo = recorrido.nextNode();
  if (nodo) {
    const actual = nodo.textContent.trim();
    const verbo = actual.split(" ")[0];
    const ocupado = texto || (VERBOS_OCUPADO[verbo] ? actual.replace(verbo, VERBOS_OCUPADO[verbo]) : "Un momento");
    TEXTOS_LISTOS.set(boton, { nodo, antes: nodo.textContent, ocupado });
    nodo.textContent = ocupado;
  }
  boton.disabled = true;
  boton.setAttribute("aria-busy", "true");
}

function botonListo(boton) {
  if (!boton) return;
  const guardado = TEXTOS_LISTOS.get(boton);
  // Si mientras esperaba otra función ya cambió el texto (ej. el formulario volvió a "Agregar"), se respeta
  if (guardado && guardado.nodo.textContent === guardado.ocupado) guardado.nodo.textContent = guardado.antes;
  TEXTOS_LISTOS.delete(boton);
  boton.disabled = false;
  boton.removeAttribute("aria-busy");
}

// ================= Esqueletos de carga (plan 2026-10-29) =================
// Mientras llega la API, el contenedor muestra bloques planos con la forma de lo que va a llegar.
// aria-busy se quita solo cuando se pinta otra cosa en el contenedor (datos, vacío o error).
const PIEZAS_ESQUELETO = {
  // Mismo orden que la tarjeta: foto, precio, nombre en dos líneas, estrellas y botón
  tarjeta: () => `<div class="card card-producto esqueleto-card"><span class="esqueleto esqueleto-img"></span>
    <span class="esqueleto esqueleto-placa"></span><span class="esqueleto esqueleto-nombre"></span>
    <span class="esqueleto esqueleto-linea is-corta"></span><span class="esqueleto esqueleto-boton"></span></div>`,
  fila: () => `<li class="board-row esqueleto-fila"><span class="esqueleto esqueleto-linea is-larga"></span></li>`,
  letrero: () => `<div class="letrero-item esqueleto-letrero"><span class="esqueleto esqueleto-img"></span>
    <span class="esqueleto esqueleto-linea is-larga"></span><span class="esqueleto esqueleto-linea"></span></div>`,
  kpi: () => `<div class="kpi esqueleto-kpi"><span class="esqueleto esqueleto-linea is-corta"></span>
    <span class="esqueleto esqueleto-cifra"></span><span class="esqueleto esqueleto-linea"></span></div>`,
  grupo: () => `<div class="cart-group esqueleto-grupo"><span class="esqueleto esqueleto-linea is-larga"></span>
    <span class="esqueleto esqueleto-linea"></span><span class="esqueleto esqueleto-linea is-corta"></span>
    <span class="esqueleto esqueleto-boton"></span></div>`,
  tabla: columnas => `<tr class="esqueleto-tr">${`<td><span class="esqueleto esqueleto-linea"></span></td>`.repeat(columnas)}</tr>`
};

function pintarEsqueletos(contenedor, n, tipo = "tarjeta", columnas = 1) {
  if (!contenedor) return;
  contenedor.innerHTML = Array.from({ length: n }, () => PIEZAS_ESQUELETO[tipo](columnas)).join("");
  [...contenedor.children].forEach(pieza => pieza.setAttribute("aria-hidden", "true"));
  contenedor.setAttribute("aria-busy", "true");
  const observador = new MutationObserver(() => {
    if (contenedor.querySelector(".esqueleto")) return;
    contenedor.removeAttribute("aria-busy");
    observador.disconnect();
  });
  observador.observe(contenedor, { childList: true });
}

// ================= Promociones de temporada y paquetes =================
// Colores que elige el cliente en cada producto del paquete. Si solo hay uno que alcance, ya viene marcado.
function coloresPaquete(promo, i) {
  if (!i.colores || !i.colores.length) return "";
  const grupo = `paquete-${Number(promo.id)}-${Number(i.producto_id)}`;
  const libres = i.colores.filter(c => c.disponible);
  return `
    <fieldset class="paquete-colores" data-producto="${Number(i.producto_id)}" data-nombre="${escapeHTML(i.nombre)}">
      <legend>Color de ${escapeHTML(i.nombre)}</legend>
      <div class="color-opciones">
        ${i.colores.map(c => `
          <input type="radio" class="visually-hidden" id="${grupo}-${Number(c.id)}" name="${grupo}" value="${Number(c.id)}"${c.disponible ? "" : " disabled"}${libres.length === 1 && c.disponible ? " checked" : ""}>
          <label class="color-opcion" for="${grupo}-${Number(c.id)}">
            <span class="color-muestra" data-hex="${escapeHTML(c.hex)}"></span>
            <span>${escapeHTML(c.nombre)}${c.disponible ? "" : `<span class="color-agotado"> · Agotado</span>`}</span>
          </label>`).join("")}
      </div>
    </fieldset>`;
}

// Promoción de temporada (en el letrero azul, con fechas) o paquete (tarjeta blanca; las fechas son opcionales).
// Quien la pinta llama después a pintarMuestras() para los colores.
function tarjetaPromocion(promo) {
  const esPaquete = promo.clase === "paquete";
  const vigencia = !promo.fin ? "" : promo.inicio === promo.fin ? `Solo el ${fechaCorta(promo.fin)}` : `Hasta el ${fechaCorta(promo.fin)}`;
  const boton = promo.agotado
    ? `<button type="button" class="btn secondary" disabled>${icon("shopping-cart")}Paquete agotado</button>`
    : `<button type="button" class="btn" data-action="agregar-paquete" data-id="${Number(promo.id)}" data-nombre="${escapeHTML(promo.titulo)}" data-precio="${Number(promo.precio)}">
        ${icon("shopping-cart")}Agregar paquete al carrito
      </button>`;
  return `
    <article class="${esPaquete ? "card paquete-card" : "letrero-item"}">
      ${promo.imagen_url ? `<div class="${esPaquete ? "card-img-wrap" : "letrero-img"}"><img src="${escapeHTML(promo.imagen_url)}" alt="${escapeHTML(promo.titulo)}" loading="lazy"></div>` : ""}
      <h3>${escapeHTML(promo.titulo)}</h3>
      ${promo.descripcion ? `<p>${escapeHTML(promo.descripcion)}</p>` : ""}
      <ul${esPaquete ? ` class="paquete-lista"` : ""}>
        ${promo.incluye.map(i => `<li>${i.cantidad} × ${escapeHTML(i.nombre)} <span class="letrero-dates">(${escapeHTML(i.tienda)})</span></li>`).join("")}
      </ul>
      ${promo.agotado ? "" : promo.incluye.map(i => coloresPaquete(promo, i)).join("")}
      <div class="price-row">
        <span class="price">${money(promo.precio)}</span>
        ${promo.precio_normal ? `<s class="price-old">${money(promo.precio_normal)}</s>` : ""}
      </div>
      ${vigencia ? `<div class="letrero-dates">${escapeHTML(vigencia)}</div>` : ""}
      <p class="campo-estado paquete-estado" role="status"></p>
      ${boton}
    </article>`;
}

// ================= Eventos (delegados, sin onclick en el HTML) =================
const ACCIONES = {
  agregar: el => {
    const { tipo, id, nombre, precio, tienda } = el.dataset;
    agregarAlCarrito(tipo, Number(id), nombre, Number(el.dataset.color) || null);
    botonHechoUnRato(el, "Agregado al carrito");
    medirCompra("add_to_cart", [itemMedido("Producto", id, nombre, tienda || tiendaDeLaPagina, Number(precio))]);
  },
  // Un paquete con productos de colores no se agrega hasta elegirlos todos
  "agregar-paquete": el => {
    const tarjeta = el.closest("article");
    const estado = tarjeta.querySelector(".paquete-estado");
    const colores = {};
    for (const grupo of tarjeta.querySelectorAll(".paquete-colores")) {
      const elegido = grupo.querySelector("input:checked");
      if (!elegido) {
        estado.innerHTML = `${icon("circle-alert")}Elige el color de ${escapeHTML(grupo.dataset.nombre)}.`;
        grupo.querySelector("input:not(:disabled)").focus();
        return;
      }
      colores[grupo.dataset.producto] = Number(elegido.value);
    }
    estado.textContent = "";
    const { id, nombre, precio } = el.dataset;
    agregarAlCarrito("paquete", Number(id), nombre, null, colores);
    botonHechoUnRato(el, "Paquete agregado");
    medirCompra("add_to_cart", [itemMedido("Paquete", id, nombre, "Paquetes", Number(precio))]);
  },
  // Agrega el producto (si aún no está) y lleva al carrito, al grupo de su tienda
  "pedir-ahora": el => {
    const { tipo, id, nombre, precio, tienda } = el.dataset;
    const color = Number(el.dataset.color) || null;
    const clave = claveItem({ tipo, id: Number(id), color });
    if (!leerCarrito().some(i => claveItem(i) === clave)) {
      agregarAlCarrito(tipo, Number(id), nombre, color);
      medirCompra("add_to_cart", [itemMedido("Producto", id, nombre, tienda || tiendaDeLaPagina, Number(precio))]);
    }
    location.href = `/carrito.html?ir=${encodeURIComponent(clave)}`;
  },
  "vitrina-mas": el => {
    const bloque = el.closest(".vitrina-bloque");
    bloque.querySelectorAll(".card[hidden]").forEach(card => { card.hidden = false; });
    el.closest(".list-more").remove();
  }
};

// En Chrome, la rueda del mouse sobre un campo numérico con el foco cambia su valor (80 → 77 al bajar la
// página). Se quita el foco para que la rueda solo mueva la página.
document.addEventListener("wheel", event => {
  const el = event.target;
  if (el instanceof HTMLInputElement && el.type === "number" && document.activeElement === el) el.blur();
}, { passive: true });

document.addEventListener("click", event => {
  const el = event.target.closest("[data-action]");
  if (el && ACCIONES[el.dataset.action]) ACCIONES[el.dataset.action](el, event);
});

// ================= Transición entre páginas (plan 2026-11-22) =================
// style.css activa @view-transition; aquí se nombra solo la tarjeta tocada (si dos elementos llevan el mismo nombre,
// el navegador cancela la transición). Al regresar, se nombra la tarjeta del producto o tienda de donde se viene.
// Los que ya llevan el nombre fijo en style.css: si en la misma página hay una tarjeta del mismo tipo, ceden su nombre
const NOMBRES_FIJOS = { producto: ["producto-img", "producto-nombre"], tienda: ["store-title"] };

function nombrarTarjeta(card, tipo) {
  NOMBRES_FIJOS[tipo].forEach(id => { const el = document.getElementById(id); if (el) el.style.viewTransitionName = "none"; });
  const img = tipo === "producto" ? card.querySelector(".card-img-wrap img") : null;
  const titulo = card.querySelector("h3");
  if (img) img.style.viewTransitionName = `foto-${tipo}`;
  if (titulo) titulo.style.viewTransitionName = `nombre-${tipo}`;
}

function limpiarNombresTransicion() {
  const ids = Object.values(NOMBRES_FIJOS).flat().map(id => `#${id}`).join(", ");
  document.querySelectorAll(`.card img, .card h3, ${ids}`).forEach(el => { if (el.style.viewTransitionName) el.style.viewTransitionName = ""; });
}

document.addEventListener("click", event => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const enlace = event.target.closest('a[href^="/p/"], a[href^="/t/"]');
  const card = enlace && enlace.closest(".card");
  if (!card) return;
  limpiarNombresTransicion();
  nombrarTarjeta(card, enlace.getAttribute("href").startsWith("/p/") ? "producto" : "tienda");
});

// Las promesas de una transición cancelada las atiende /js/transiciones.js, que se carga en el <head>
window.addEventListener("pagereveal", event => {
  limpiarNombresTransicion();
  const desde = window.navigation && navigation.activation && navigation.activation.from;
  if (!event.viewTransition || !desde || !desde.url) return;
  const ruta = new URL(desde.url).pathname.replace(/\/$/, "");
  const m = ruta.match(/^\/(p|t)\/[a-z0-9-]+$/);
  if (!m) return;
  const enlace = [...document.querySelectorAll(".card a[href]")].find(a => a.getAttribute("href") === ruta);
  if (!enlace) return;
  nombrarTarjeta(enlace.closest(".card"), m[1] === "p" ? "producto" : "tienda");
  event.viewTransition.finished.catch(() => {}).finally(limpiarNombresTransicion);
});

// ================= Avisos de pedidos en el navegador (Web Push, plan 2026-11-22-icono-actualizador-y-notificaciones) =================
// El permiso se pide solo cuando la persona toca el botón. El navegador guarda una sola suscripción; en el servidor
// puede quedar ligada al cliente y al admin (los dos en el mismo navegador). Lo que este navegador activó se recuerda
// en localStorage solo para pintar el botón; lo que manda es el servidor.
const AVISOS_TEXTOS = {
  cliente: { activar: "Avisarme cuando cambie mi pedido", listo: "Avisos activados en este navegador. Te avisamos cuando cambie tu pedido." },
  admin: { activar: "Avisarme de pedidos nuevos", listo: "Avisos activados en este navegador. Te avisamos cuando llegue un pedido a tus tiendas." }
};

function avisosPosibles() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function esIphone() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function marcaAvisos(para, valor) {
  try {
    if (valor) localStorage.setItem(`necutla_avisos_${para}`, "1");
    else localStorage.removeItem(`necutla_avisos_${para}`);
  } catch (e) { /* sin almacenamiento, el botón solo no recuerda */ }
}

function tieneMarcaAvisos(para) {
  try { return localStorage.getItem(`necutla_avisos_${para}`) === "1"; } catch (e) { return false; }
}

async function suscripcionActual() {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}

// "activo", "inactivo", "bloqueado" o "no" (el navegador no puede: en iPhone, solo desde la pantalla de inicio)
async function estadoAvisos(para) {
  if (!avisosPosibles()) return "no";
  if (Notification.permission === "denied") return "bloqueado";
  const sub = await suscripcionActual().catch(() => null);
  return sub && Notification.permission === "granted" && tieneMarcaAvisos(para) ? "activo" : "inactivo";
}

function llaveABytes(b64) {
  const base = (b64 + "=".repeat((4 - b64.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base), c => c.charCodeAt(0));
}

const AVISOS_BLOQUEADOS = "Bloqueaste los avisos para Necutla. Para activarlos, toca el candado junto a la dirección de la página y permite las notificaciones.";
const AVISOS_BRAVE = "Brave trae apagados los avisos. Abre brave://settings/privacy, activa \u201cUsar los servicios de Google para mensajes push\u201d y vuelve a cargar la página.";

// Brave no dice en el agente de usuario quién es; lo dice navigator.brave.isBrave()
let esBraveCache = null;
async function esBrave() {
  if (esBraveCache === null) {
    try { esBraveCache = Boolean(navigator.brave && await navigator.brave.isBrave()); } catch (e) { esBraveCache = false; }
  }
  return esBraveCache;
}

// Los errores del navegador al suscribirse llegan en inglés ("Registration failed - push service error"):
// se cambian por qué pasó y cómo arreglarlo. Los del servidor (api) ya vienen en español.
async function mensajeErrorAvisos(e) {
  const nombre = e && e.name;
  const texto = String(e && e.message || "");
  if (nombre === "NotAllowedError") return AVISOS_BLOQUEADOS;
  if (await esBrave() || nombre === "AbortError" || /push service/i.test(texto)) {
    return await esBrave() ? AVISOS_BRAVE
      : "El servicio de avisos de tu navegador no respondió. Revisa tu conexión, vuelve a cargar la página e inténtalo de nuevo.";
  }
  return "No se pudieron activar los avisos en este navegador. Vuelve a cargar la página e inténtalo de nuevo.";
}

async function activarAvisos(para) {
  if (!avisosPosibles()) throw new Error(esIphone()
    ? "En iPhone, primero agrega Necutla a tu pantalla de inicio (Compartir, Agregar a inicio) y ábrela desde ahí."
    : "Tu navegador no permite avisos. Prueba con Chrome, Edge, Firefox o Safari.");
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") throw new Error(AVISOS_BLOQUEADOS);
  const { llave } = await api("/notificaciones/llave");
  if (!llave) throw new Error("Los avisos todavía no están listos. Inténtalo más tarde.");
  let sub;
  try {
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    sub = await reg.pushManager.getSubscription()
      || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llaveABytes(llave) });
  } catch (e) {
    throw new Error(await mensajeErrorAvisos(e));
  }
  const datos = sub.toJSON();
  await api("/notificaciones/suscribir", { method: "POST", body: { para, tipo: "web", endpoint: datos.endpoint, p256dh: datos.keys.p256dh, auth: datos.keys.auth } });
  marcaAvisos(para, true);
}

// Al cambiar la contraseña el servidor olvida los avisos de la cuenta (por si alguien más los activó con una
// sesión robada). Si este navegador los tenía y ya dio permiso, se vuelven a ligar sin preguntar nada.
// Se llama con sesión: al abrir Mi cuenta o Necutools y justo después de cambiar la contraseña.
async function renovarAvisos(para) {
  if (!avisosPosibles() || Notification.permission !== "granted" || !tieneMarcaAvisos(para)) return;
  try {
    const sub = await suscripcionActual();
    if (!sub) return;
    const datos = sub.toJSON();
    await api("/notificaciones/suscribir", { method: "POST", body: { para, tipo: "web", endpoint: datos.endpoint, p256dh: datos.keys.p256dh, auth: datos.keys.auth } });
  } catch (e) { /* sin red o sin sesión: se intenta la próxima vez que abra la página */ }
}

const SALIR_SIN_RED = "No se pudo cerrar la sesión. Revisa tu internet e inténtalo de nuevo.";
// Al cerrar sesión: primero se quitan los avisos y luego la sesión. Un 401 es que ya no había sesión (sigue);
// sin red o con error del servidor se avisa y no se dice que salió (la cookie seguiría en el navegador).
async function salirDe(para, ruta) {
  // Solo frenan la falta de red y los errores del servidor; un error del navegador al soltar la suscripción no
  const sigue = e => !(e.status === 0 || e.status >= 500 || e.status === 429);
  try {
    if (tieneMarcaAvisos(para)) await quitarAvisos(para);
  } catch (e) {
    if (!sigue(e)) { avisarError(SALIR_SIN_RED); return false; }
    marcaAvisos(para, false);
  }
  try {
    await api(ruta, { method: "POST" });
  } catch (e) {
    if (!sigue(e)) { avisarError(SALIR_SIN_RED); return false; }
  }
  // Los mensajes pendientes llevan el nombre del cliente (js/pedidos.js)
  if (para === "cliente") try { localStorage.removeItem("necutla_envios"); } catch (e) { /* sin almacenamiento no hay nada */ }
  return true;
}

async function quitarAvisos(para) {
  const sub = await suscripcionActual();
  if (sub) await api("/notificaciones/quitar", { method: "POST", body: { para, tipo: "web", endpoint: sub.endpoint } });
  marcaAvisos(para, false);
  // Si ni el cliente ni el admin los quieren en este navegador, se suelta la suscripción
  if (sub && !tieneMarcaAvisos("cliente") && !tieneMarcaAvisos("admin")) await sub.unsubscribe();
}

async function pintarAvisos(caja) {
  const para = caja.dataset.avisos;
  const textos = AVISOS_TEXTOS[para];
  const texto = caja.querySelector("[data-avisos-texto]");
  const botones = caja.querySelector("[data-avisos-botones]");
  if (!texto.dataset.original) texto.dataset.original = texto.textContent;
  const estado = await estadoAvisos(para);
  caja.dataset.estado = estado;
  if (estado === "activo") {
    texto.textContent = textos.listo;
    botones.innerHTML = `<button type="button" class="btn ghost" data-action="avisos-quitar" data-para="${para}">${icon("bell-off")}Desactivar avisos</button>`;
  } else if (estado === "no") {
    texto.textContent = esIphone()
      ? "En iPhone, los avisos solo llegan si agregas Necutla a tu pantalla de inicio (Compartir, Agregar a inicio) y la abres desde ahí."
      : "Este navegador no permite avisos. Prueba con Chrome, Edge, Firefox o Safari.";
    botones.innerHTML = "";
  } else if (estado === "bloqueado") {
    texto.textContent = "Bloqueaste los avisos para Necutla. Para activarlos, toca el candado junto a la dirección de la página, permite las notificaciones y vuelve a cargar.";
    botones.innerHTML = "";
  } else {
    texto.textContent = await esBrave()
      ? `${texto.dataset.original} En Brave, antes activa \u201cUsar los servicios de Google para mensajes push\u201d en brave://settings/privacy.`
      : texto.dataset.original;
    botones.innerHTML = `<button type="button" class="btn secondary" data-action="avisos-activar" data-para="${para}">${icon("bell")}${textos.activar}</button>`;
  }
}

function pintarTodasLasCajasDeAvisos() {
  document.querySelectorAll("[data-avisos]").forEach(caja => { pintarAvisos(caja); });
}

Object.assign(ACCIONES, {
  "avisos-activar": async el => {
    botonOcupado(el, "Activando los avisos");
    try {
      await activarAvisos(el.dataset.para);
      showToast("Avisos activados en este navegador.", "bell");
    } catch (e) {
      avisarError(e.message);
    }
    pintarTodasLasCajasDeAvisos();
  },
  "avisos-quitar": async el => {
    botonOcupado(el, "Desactivando los avisos");
    try {
      await quitarAvisos(el.dataset.para);
      showToast("Avisos desactivados en este navegador.", "bell-off");
    } catch (e) {
      avisarError(e.message);
    }
    pintarTodasLasCajasDeAvisos();
  }
});

// Tarjeta que invita a activar los avisos (después de mandar un pedido). Solo si todavía no están activos.
async function ofrecerAvisos(contenedor, para = "cliente") {
  if (!contenedor || contenedor.querySelector("[data-avisos]")) return;
  const estado = await estadoAvisos(para);
  if (estado === "activo" || estado === "bloqueado") return;
  contenedor.insertAdjacentHTML("beforeend", `
    <div class="avisos-caja" data-avisos="${para}">
      <h3>¿Te avisamos cuando cambie tu pedido?</h3>
      <p class="avisos-texto" data-avisos-texto>Te llega un aviso en este navegador cuando la tienda lo tenga listo para entregar, lo marque como entregado y pagado, te deje una nota o ajuste las piezas.</p>
      <div class="form-actions" data-avisos-botones></div>
    </div>`);
  pintarAvisos(contenedor.querySelector("[data-avisos]"));
}

document.addEventListener("DOMContentLoaded", pintarTodasLasCajasDeAvisos);

// ================= Buscadores: botón para borrar lo escrito (plan 2026-11-22) =================
// Cada campo de búsqueda lleva una X que aparece al escribir. Borra, avisa con "input" (la portada quita los
// resultados) y regresa el foco al campo.
function conBotonBorrar(input) {
  if (input.nextElementSibling && input.nextElementSibling.classList.contains("campo-borrar")) return;
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "btn ghost btn-icon btn-sm campo-borrar";
  boton.dataset.action = "borrar-campo";
  boton.setAttribute("aria-label", "Borrar búsqueda");
  boton.innerHTML = icon("x");
  boton.hidden = !input.value;
  input.insertAdjacentElement("afterend", boton);
  input.addEventListener("input", () => { boton.hidden = !input.value; });
}

ACCIONES["borrar-campo"] = el => {
  const input = el.previousElementSibling;
  input.value = "";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.focus();
};

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll('input[type="search"]').forEach(conBotonBorrar);
});

// ================= Tiendas (una sola petición por página) =================
let tiendasPromesa = null;
function obtenerTiendas() {
  tiendasPromesa = tiendasPromesa || api("/stands").catch(err => { tiendasPromesa = null; throw err; });
  return tiendasPromesa;
}

// ================= Pie de página: lista de tiendas =================
async function cargarTiendasPie() {
  const lista = document.getElementById("footer-stores");
  if (!lista) return;
  try {
    const tiendas = await obtenerTiendas();
    lista.innerHTML = tiendas.map(t => `<li><a href="/t/${escapeHTML(t.slug)}">${escapeHTML(t.nombre)}</a></li>`).join("");
  } catch (e) { /* el pie se queda sin la lista */ }
}

// ================= Barra lateral (plan 2026-10-20) =================
// Escritorio: se abre con hover o foco (CSS); "Tiendas" abre un panel con hover, clic, Enter o →.
// ≤ 860px: cajón que abre el botón "Abrir menú"; "Tiendas" entra como segundo panel.
const CON_MOUSE = window.matchMedia("(hover: hover) and (min-width: 861px)");
const ES_CAJON = window.matchMedia("(max-width: 860px)");
const CIERRE_NORMAL = 150;
const CIERRE_RUMBO = 300; // ms de gracia mientras el cursor va en diagonal hacia el panel
const APERTURA_INTENCION = 80; // ms quieto sobre "Tiendas" antes de abrir: cruzarlo de paso no lo abre
let cierreTiendas = null;
let aperturaTiendas = null;
let puntoPrevio = null;

function programarCierreTiendas(espera) {
  clearTimeout(cierreTiendas);
  cierreTiendas = setTimeout(() => abrirTiendas(false), espera);
}

// Triángulo seguro: actual cae entre el punto anterior y las dos esquinas izquierdas del panel
function vaHaciaPanel(anterior, actual, rect) {
  if (!anterior || actual.x <= anterior.x) return false;
  const lado = (a, b) => (b.x - a.x) * (actual.y - a.y) - (b.y - a.y) * (actual.x - a.x);
  const arriba = { x: rect.left, y: rect.top };
  const abajo = { x: rect.left, y: rect.bottom };
  const signos = [lado(anterior, arriba), lado(arriba, abajo), lado(abajo, anterior)];
  return signos.every(n => n >= 0) || signos.every(n => n <= 0);
}

function seguirCursor(event) {
  if (event.pointerType !== "mouse") return;
  const actual = { x: event.clientX, y: event.clientY };
  // Movimientos de menos de 4 px son ruido: no dicen hacia dónde va el cursor
  if (puntoPrevio && Math.hypot(actual.x - puntoPrevio.x, actual.y - puntoPrevio.y) < 4) return;
  const nav = document.getElementById("main-navbar");
  const panel = nav.querySelector(".side-flyout");
  if (event.target.closest?.(".side-tiendas, .side-flyout, .side-puente")) {
    nav.classList.remove("is-rumbo");
  } else if (vaHaciaPanel(puntoPrevio, actual, panel.getBoundingClientRect())) {
    nav.classList.add("is-rumbo");
    programarCierreTiendas(CIERRE_RUMBO);
  } else if (nav.classList.contains("is-rumbo")) {
    nav.classList.remove("is-rumbo");
    programarCierreTiendas(CIERRE_NORMAL);
  }
  puntoPrevio = actual;
}

function abrirTiendas(abrir, enfocar = false) {
  const nav = document.getElementById("main-navbar");
  const boton = document.getElementById("side-tiendas-btn");
  if (!nav || !boton || !boton.dataset.action) return;
  clearTimeout(cierreTiendas);
  clearTimeout(aperturaTiendas);
  nav.classList.toggle("is-open", abrir);
  boton.setAttribute("aria-expanded", String(abrir));
  if (abrir && CON_MOUSE.matches) {
    document.addEventListener("pointermove", seguirCursor, { passive: true });
  } else {
    document.removeEventListener("pointermove", seguirCursor);
    nav.classList.remove("is-rumbo");
    puntoPrevio = null;
  }
  if (abrir && enfocar) {
    const primero = document.querySelector(ES_CAJON.matches ? ".side-volver" : ".side-tienda");
    if (primero) primero.focus();
  }
}

function abrirCajon(abrir) {
  const nav = document.getElementById("main-navbar");
  const boton = document.getElementById("menu-abrir");
  if (!nav) return;
  nav.classList.toggle("is-drawer", abrir);
  document.getElementById("side-fondo").classList.toggle("is-visible", abrir);
  document.body.classList.toggle("sin-scroll", abrir);
  if (boton) boton.setAttribute("aria-expanded", String(abrir));
  if (abrir) {
    nav.querySelector(".side-brand").focus();
  } else {
    abrirTiendas(false);
    if (boton && ES_CAJON.matches) boton.focus();
  }
}

// Lo que se puede enfocar dentro del cajón (para que Tab no salga de él)
function enfocablesCajon(nav) {
  return [...nav.querySelectorAll("a[href], button, input")]
    .filter(el => el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : el.offsetParent !== null);
}

async function cargarDepartamentos() {
  const lista = document.getElementById("departamentos-lista");
  if (!lista || lista.children.length) return;
  try {
    const tiendas = await obtenerTiendas();
    lista.innerHTML = tiendas.map(t => `<li><a href="/t/${escapeHTML(t.slug)}">${icon(t.icono || "store")}${escapeHTML(t.nombre)}</a></li>`).join("")
      + `<li><a href="/promociones.html">${icon("tag")}Promociones</a></li><li><a href="/paquetes.html">${icon("package")}Paquetes</a></li>`;
  } catch (e) { /* sin la fila, quedan la barra lateral y el buscador */ }
}

async function cargarTiendasMenu() {
  const lista = document.getElementById("side-tiendas-list");
  const boton = document.getElementById("side-tiendas-btn");
  if (!lista || !boton) return;
  try {
    const tiendas = await obtenerTiendas();
    const actual = (location.pathname.match(/^\/t\/([^/]+)/) || [])[1] || "";
    lista.innerHTML = tiendas.map(t => `
      <li><a class="side-tienda" href="/t/${escapeHTML(t.slug)}"${t.slug === actual ? ' aria-current="page"' : ""}>
        <span class="side-ico">${icon(t.icono || "store")}</span>
        <span><strong>${escapeHTML(t.nombre)}</strong>${t.descripcion ? `<small>${escapeHTML(t.descripcion)}</small>` : ""}</span>
      </a></li>`).join("");
  } catch (e) {
    // Sin la lista, "Tiendas" funciona como enlace normal a las tiendas de la portada
    boton.removeAttribute("data-action");
    boton.removeAttribute("aria-expanded");
  }
}

function initBarraLateral() {
  const nav = document.getElementById("main-navbar");
  if (!nav) return;
  const boton = document.getElementById("side-tiendas-btn");

  const esperaCierre = () => (nav.classList.contains("is-rumbo") ? CIERRE_RUMBO : CIERRE_NORMAL);

  // Hover: abre al entrar a "Tiendas" o al panel; cierra con una pequeña tolerancia al salir,
  // mayor si el cursor va rumbo al panel (seguirCursor)
  // Puente invisible entre la barra y el panel (plan 2026-12-04-ficha-menus-y-subir-fotos): el panel está
  // 12px a la derecha y, sin el puente, en ese hueco el cursor "salía" del menú
  const puente = document.createElement("div");
  puente.className = "side-puente";
  puente.setAttribute("aria-hidden", "true");
  nav.append(puente);

  nav.addEventListener("mouseover", event => {
    if (!CON_MOUSE.matches) return;
    const abierto = nav.classList.contains("is-open");
    if (event.target.closest(".side-flyout, .side-puente") || (abierto && event.target.closest(".side-tiendas"))) {
      abrirTiendas(true);
    } else if (event.target.closest(".side-tiendas")) {
      // Abre solo si el cursor se queda sobre "Tiendas"; el clic abre al instante
      clearTimeout(aperturaTiendas);
      aperturaTiendas = setTimeout(() => abrirTiendas(true), APERTURA_INTENCION);
    } else {
      clearTimeout(aperturaTiendas);
      if (abierto) programarCierreTiendas(esperaCierre());
    }
  });
  nav.addEventListener("mouseleave", () => {
    clearTimeout(aperturaTiendas);
    if (!CON_MOUSE.matches || !nav.classList.contains("is-open")) return;
    programarCierreTiendas(esperaCierre());
  });

  // Teclado fuera del cajón: al salir de la barra con Tab se cierra el panel
  nav.addEventListener("focusout", event => {
    if (!ES_CAJON.matches && !nav.contains(event.relatedTarget)) abrirTiendas(false);
  });

  nav.addEventListener("keydown", event => {
    if (event.key === "ArrowRight" && event.target === boton) {
      event.preventDefault();
      abrirTiendas(true, true);
    } else if (event.key === "ArrowLeft" && event.target.closest(".side-flyout")) {
      event.preventDefault();
      abrirTiendas(false);
      boton.focus();
    } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && event.target.closest(".side-flyout")) {
      // Arriba y abajo recorren las tiendas del panel (y dan la vuelta)
      const tiendas = [...nav.querySelectorAll(".side-flyout .side-tienda")];
      if (!tiendas.length) return;
      event.preventDefault();
      const i = tiendas.indexOf(document.activeElement);
      const paso = event.key === "ArrowDown" ? 1 : -1;
      tiendas[(i + paso + tiendas.length) % tiendas.length].focus();
    } else if (event.key === "Tab" && nav.classList.contains("is-drawer")) {
      const enfocables = enfocablesCajon(nav);
      const primero = enfocables[0];
      const ultimo = enfocables[enfocables.length - 1];
      if (event.shiftKey && document.activeElement === primero) {
        event.preventDefault();
        ultimo.focus();
      } else if (!event.shiftKey && document.activeElement === ultimo) {
        event.preventDefault();
        primero.focus();
      }
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (nav.classList.contains("is-open")) {
      abrirTiendas(false);
      boton.focus();
    } else if (nav.classList.contains("is-drawer")) {
      abrirCajon(false);
    }
  });

  // Clic fuera de la barra cierra el panel
  document.addEventListener("click", event => {
    if (nav.classList.contains("is-open") && !nav.contains(event.target)) abrirTiendas(false);
  });

  // Al pasar de celular a escritorio, el cajón no se queda abierto
  ES_CAJON.addEventListener("change", () => {
    if (!ES_CAJON.matches && nav.classList.contains("is-drawer")) abrirCajon(false);
  });

  cargarTiendasMenu();
  cargarDepartamentos();
}

ACCIONES.subseccion = el => mostrarSubseccion(el.dataset.grupo, el.dataset.sub);

Object.assign(ACCIONES, {
  "menu-tiendas": (el, event) => {
    event.preventDefault();
    const nav = document.getElementById("main-navbar");
    const abrir = !nav.classList.contains("is-open");
    abrirTiendas(abrir, abrir && event.detail === 0);
    if (!abrir && ES_CAJON.matches) document.getElementById("side-tiendas-btn").focus();
  },
  "menu-abrir": () => abrirCajon(true),
  "menu-cerrar": () => abrirCajon(false)
});

// ================= Pedir con cuenta =================
// Para pedir hace falta una cuenta completa; sin ella el servidor no entrega los números de WhatsApp.
// Se pregunta una vez al cargar: abrir WhatsApp después de esperar a la red lo bloquea el navegador.
let compra = null;
let compraEnCamino = null;

// Si varias partes la piden al mismo tiempo (la barra, la tienda, el aviso de permisos) va una sola petición.
// Con la respuesta también se corrige el nombre de la barra.
function sesionCompra() {
  if (!compraEnCamino) {
    compraEnCamino = (async () => {
      try {
        compra = await api("/clientes/sesion");
        pintarCuentaBarra(compra && compra.autenticado ? compra.nombre : null);
      } catch (e) {
        compra = null; // Sin conexión: las llamadas de después dirán qué pasó; la barra se queda como está
      }
      compraEnCamino = null;
      return compra;
    })();
  }
  return compraEnCamino;
}

function puedePedir() {
  return !compra || Boolean(compra.pausa) || (compra.autenticado === true && !compra.incompleta);
}

// El enlace "Mi cuenta" de la barra de la tienda dice el primer nombre del cliente (el servidor ya lo pinta al cargar,
// app/paginas.php con_nombre_cuenta); esto lo cambia al entrar o salir sin recargar.
// La cookie de sesión es SameSite=Strict: si se llega desde otro sitio (un enlace de WhatsApp o de Google), el navegador
// no la manda en esa carga y el servidor pinta "Mi cuenta". Por eso el navegador guarda una pista (sin el nombre) de
// que hay sesión, y con ella pregunta al cargar (plan 2026-11-27-jerarquia-precio-tienda-y-nombre-en-barra).
const PISTA_CUENTA = "necutla_cuenta";

function pistaCuenta(valor) {
  try {
    if (valor === undefined) return localStorage.getItem(PISTA_CUENTA) === "1";
    if (valor) localStorage.setItem(PISTA_CUENTA, "1");
    else localStorage.removeItem(PISTA_CUENTA);
  } catch (e) { /* Sin almacenamiento: queda lo que pinte el servidor */ }
  return false;
}

function pintarCuentaBarra(nombre) {
  const primero = String(nombre || "").trim().split(/\s+/)[0];
  pistaCuenta(Boolean(primero));
  const enlace = document.querySelector('.barra-acciones a[href="/cuenta.html"]');
  const texto = enlace && enlace.querySelector(".barra-texto");
  if (!texto) return;
  texto.textContent = primero || "Mi cuenta";
  texto.classList.toggle("barra-nombre", Boolean(primero));
  if (primero) enlace.setAttribute("aria-label", `Mi cuenta: ${primero}`);
  else enlace.removeAttribute("aria-label");
}

function rutaACuenta(volver = location.pathname + location.search) {
  return `/cuenta.html?volver=${encodeURIComponent(volver)}`;
}

// Cuentas de cliente en pausa (app/config.php): sin enlaces a "Mi cuenta"
async function revisarCuentas() {
  try {
    const config = await api("/config");
    if (config.cuentas !== false) return;
    document.querySelectorAll('a[href^="/cuenta.html"]').forEach(a => (a.closest("li") || a).remove());
  } catch (e) {
    // Sin conexión: los enlaces se quedan; cuenta.html avisa de la pausa
  }
}

// Al cargar (y al volver con Atrás desde la caché del navegador): si la barra no trae el nombre pero hay pista de
// sesión, se pregunta. Sin pista no se pide nada, así quien no tiene cuenta no gasta peticiones.
function revisarCuentaBarra(desdeCache = false) {
  const conNombre = document.querySelector(".barra-acciones .barra-nombre");
  if (conNombre && !desdeCache) return pistaCuenta(true);
  if (conNombre || pistaCuenta()) sesionCompra();
}

window.addEventListener("pageshow", event => { if (event.persisted) revisarCuentaBarra(true); });

document.addEventListener("DOMContentLoaded", () => {
  revisarCuentaBarra();
  migrarCarritoViejo();
  actualizarContador();
  cargarTiendasPie();
  initBarraLateral();
  revisarCuentas();
});
