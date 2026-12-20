/**
 * NECUTLA — Envío de pedidos por WhatsApp y "¿Enviaste el mensaje?" (plan 2026-12-19-paquetes-confirmacion-y-codigos).
 * Lo usan el carrito y Mis pedidos. Necutla no puede saber si se pulsó "Enviar" en WhatsApp: se le pregunta al cliente
 * al volver y el pedido queda "Por confirmar" hasta que la tienda dice en Necutools que le llegó.
 */

const ENVIOS_KEY = "necutla_envios"; // Se borra al cerrar sesión (salirDe en comun.js): lleva el mensaje con el nombre
const ENVIOS_DIAS = 3;
const FOLIO_LETRAS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // Sin 0, O, 1 ni I: se confunden al leerlo

// El folio lo pone el navegador para que el mensaje ya lo lleve sin esperar al servidor
function folioNuevo() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), n => FOLIO_LETRAS[n % 32]).join("");
}

// ================= Envíos pendientes de este navegador =================
// [{ folio, base, codigo, total, claves, esperadas, creado, pedido, guardado, tiendas: { <stand_id>: { tienda, numeros, mensaje, estado, en, preguntado } } }]
// estado: "abierto" (se abrió WhatsApp) o "enviado" (el cliente dijo que sí)
function leerEnvios() {
  try {
    const lista = JSON.parse(localStorage.getItem(ENVIOS_KEY));
    if (!Array.isArray(lista)) return [];
    const limite = Date.now() - ENVIOS_DIAS * 86400000;
    return lista.filter(e => e && /^[2-9A-HJ-NP-Z]{8}$/.test(e.folio) && e.creado > limite && e.tiendas && typeof e.tiendas === "object");
  } catch (e) {
    return [];
  }
}

function guardarEnvios(lista) {
  try {
    localStorage.setItem(ENVIOS_KEY, JSON.stringify(lista.slice(-10)));
  } catch (e) { /* almacenamiento no disponible: no se pregunta al volver */ }
}

function cambiarEnvio(folio, cambio) {
  const lista = leerEnvios();
  const envio = lista.find(e => e.folio === folio);
  if (!envio) return null;
  cambio(envio);
  guardarEnvios(lista);
  return envio;
}

function olvidarEnvio(folio) {
  guardarEnvios(leerEnvios().filter(e => e.folio !== folio));
}

// ================= Mensaje =================
// d: { folio, paquete, destino, tiendas, slug, cliente, notas, lineas, subtotal, ahorro, codigo, descuento, total }
// lineas: [{ nombre, cantidad, precio, base, subtotal, oferta, contenido: [{ nombre, cantidad, color, tienda, suyo }] }]
function mensajePedido(d) {
  // Lo que escriben las tiendas va en una línea y sin * ni _: no puede fingir otra parte del mensaje
  const wa = texto => textoPlanoWA(texto, 120);
  const varias = d.paquete && d.tiendas.length > 1;
  const lineas = [
    "🛍️ *Nuevo pedido desde Necutla*",
    SEPARADOR_WA,
    d.paquete
      ? `¡Hola, *${wa(d.destino)}*! Vi el paquete *${wa(d.paquete)}* en Necutla y quiero hacer este pedido.`
      : `¡Hola, *${wa(d.destino)}*! Vi su catálogo en Necutla y quiero hacer este pedido.`,
    "",
    `🧾 *Pedido:* NK-${d.folio}`,
    `🏪 *${varias ? "Tiendas" : "Tienda"}:* ${(d.paquete ? d.tiendas : [d.destino]).map(wa).join(", ")}`
  ];
  if (d.cliente) lineas.push(`👤 *Cliente:* ${textoPlanoWA(d.cliente, 80)}`);
  lineas.push(`📅 *Fecha:* ${fechaMensaje()}`, "");

  if (d.paquete) {
    d.lineas.forEach(item => {
      lineas.push(`🎁 *Paquete:* ${wa(d.paquete)}`, `    ${item.cantidad} × ${money(item.precio)} = *${money(item.subtotal)}*`);
      const pone = i => `• ${i.cantidad} × ${wa(i.nombre)}${i.color ? ` (${wa(i.color)})` : ""}`;
      const suyos = item.contenido.filter(i => i.suyo);
      const otros = item.contenido.filter(i => !i.suyo);
      if (suyos.length) lineas.push(`📦 *Lo que te toca a ti${item.cantidad > 1 ? " (en total)" : ""}:*`, ...suyos.map(pone));
      if (otros.length) lineas.push("📦 *Lo de las otras tiendas:*", ...otros.map(i => `${pone(i)}${i.tienda ? `, ${wa(i.tienda)}` : ""}`));
      lineas.push("");
    });
    lineas.pop();
  } else {
    const total = d.lineas.reduce((suma, i) => suma + i.cantidad, 0);
    lineas.push(`🛒 *Productos (${total === 1 ? "1 pieza" : `${total} piezas`})*`);
    d.lineas.forEach((item, n) => {
      const conOferta = item.base > item.subtotal;
      lineas.push(`${n + 1}. *${wa(item.nombre)}*`, `    ${item.cantidad} × ${money(item.precio)} = ${conOferta ? money(item.base) : `*${money(item.subtotal)}*`}`);
      if (conOferta) lineas.push(`    🏷️ Oferta${item.oferta ? `: ${wa(item.oferta)}` : ""} → *${money(item.subtotal)}*`);
    });
  }

  lineas.push(SEPARADOR_WA);
  if (d.ahorro > 0 || d.codigo) lineas.push(`🧾 Subtotal: ${money(d.subtotal)}`);
  if (d.ahorro > 0) lineas.push(`✨ Ofertas: −${money(d.ahorro)}`);
  if (d.codigo) lineas.push(`🎟️ Código ${wa(d.codigo)}: −${money(d.descuento)}`);
  lineas.push(`💰 *Total a pagar: ${money(d.total)}*`);
  if (varias) lineas.push("    (es el total del paquete, entre todas las tiendas)");
  if (d.notas) lineas.push("", `📝 *Indicaciones:* ${d.notas}`);
  lineas.push(
    SEPARADOR_WA,
    "✅ *Para la tienda:* confirma aquí que te llegó este pedido:",
    enlaceSitio(`/necutools.html?folio=${d.folio}`),
    "",
    "Quedo pendiente de su confirmación y de cómo hacemos la entrega y el pago. ¡Gracias! 🙌"
  );
  return lineas.join("\n");
}

// Enlaces para volver a abrir el chat, uno por vendedor
function enlacesWhatsApp(numeros, mensaje, texto = "Abrir WhatsApp otra vez") {
  return numeros.map((n, i) => `<a class="btn ghost btn-sm" href="${escapeHTML(enlaceWhatsApp(n, mensaje))}" target="_blank" rel="noopener">${icon("message-circle")}${
    i === 0 ? texto : `Escribir al vendedor ${i + 1}`}</a>`).join("");
}

// ================= Guardar el pedido en Necutla =================
// Cada envío lleva lo que hay que guardar (e.pedido). guardado solo es true cuando el servidor contestó que sí: si se
// cayó la red o se cerró la página, se vuelve a mandar con el mismo folio, y el servidor lo reconoce y no lo duplica.
const guardando = new Map(); // folio → petición en curso

function guardarPedido(folio) {
  if (guardando.has(folio)) return guardando.get(folio);
  const envio = leerEnvios().find(e => e.folio === folio);
  if (!envio || envio.guardado || !envio.pedido) return Promise.resolve(null);
  const peticion = api("/pedidos", { method: "POST", body: { ...envio.pedido, folio }, keepalive: true }).then(r => {
    if (r.estado === "cancelado") olvidarEnvio(folio);
    else cambiarEnvio(folio, e => { e.guardado = true; e.total = r.total; });
    return r;
  }).finally(() => guardando.delete(folio));
  guardando.set(folio, peticion);
  return peticion;
}

// Al abrir el carrito o Mi cuenta: manda lo que no se alcanzó a guardar y suelta lo que ya se canceló en otro lado
async function ponerEnviosAlDia() {
  const lista = leerEnvios();
  if (!lista.length) return;
  await Promise.all(lista.filter(e => !e.guardado).map(e => guardarPedido(e.folio).catch(() => { /* el carrito ofrece guardarlo otra vez */ })));
  if (!lista.some(e => e.guardado)) return;
  try {
    const { pedidos } = await api("/clientes/pedidos");
    pedidos.filter(p => p.estado === "cancelado").forEach(p => olvidarEnvio(p.folio));
  } catch (e) { /* sin sesión o sin red: se queda como estaba */ }
}

// ================= "Ya lo envié" =================
// stand: la tienda (sin ella, todas). El servidor lo guarda como dato; el estado lo cambia la tienda.
async function marcarEnviado(folio, stand = null) {
  try {
    await guardarPedido(folio); // si no se había guardado, primero eso: la tienda lo busca por su folio
  } catch (e) {
    return avisarError(`Tu pedido todavía no se guarda en Necutla: ${e.message} Guárdalo desde el carrito.`);
  }
  const enCamino = api(`/clientes/pedidos/${encodeURIComponent(folio)}/enviado`, { method: "POST", body: stand === null ? {} : { stand_id: Number(stand) }, keepalive: true });
  const envio = cambiarEnvio(folio, e => {
    // El chat también se abre desde Mis pedidos: esa tienda puede no estar apuntada aquí
    for (const id of stand === null ? e.esperadas : [Number(stand)]) {
      e.tiendas[id] = { tienda: "", numeros: [], mensaje: "", en: Date.now(), ...e.tiendas[id], estado: "enviado", preguntado: true };
    }
  });
  const faltan = envio ? envio.esperadas.filter(id => envio.tiendas[id]?.estado !== "enviado") : [];
  if (envio && !faltan.length) {
    quitarDelCarrito(envio.claves);
    olvidarEnvio(folio);
  }
  showToast(faltan.length ? "Anotado. Falta enviarlo a las otras tiendas del paquete." : "Listo. Cuando la tienda confirme que le llegó, lo verás en Mis pedidos.");
  try {
    await enCamino;
  } catch (e) {
    // 401: cuentas en pausa o sesión cerrada
    if (e.status !== 401 && e.status !== 404) avisarError(e.message);
  }
  document.dispatchEvent(new CustomEvent("necutla:envios", { detail: { folio } }));
}

// Al volver de WhatsApp (o en la siguiente visita) se pregunta una vez por tienda. Cerrar la ventana no insiste:
// los botones del carrito y de Mis pedidos se quedan.
let preguntando = false;

async function preguntarEnvio() {
  if (preguntando || document.visibilityState !== "visible") return;
  let folio, id, tienda, otras = false;
  for (const e of leerEnvios()) {
    const par = Object.entries(e.tiendas).find(([, t]) => t.estado === "abierto" && !t.preguntado && Date.now() - t.en > 1500);
    if (par) {
      folio = e.folio; [id, tienda] = par;
      otras = e.esperadas.some(s => String(s) !== id && e.tiendas[s]?.estado !== "enviado");
      break;
    }
  }
  if (!folio) return;
  preguntando = true;
  cambiarEnvio(folio, e => { e.tiendas[id].preguntado = true; });
  const respuesta = await abrirDialogo({
    tipo: "info", tres: true, titulo: `¿Enviaste el mensaje a ${tienda.tienda}?`,
    mensaje: `Tu pedido NK-${folio} le llega a la tienda hasta que pulsas “Enviar” en WhatsApp. ${otras ? "Después falta enviarlo a las otras tiendas del paquete." : "Si ya lo enviaste, lo quitamos de tu carrito."}`,
    aceptar: "Sí, ya lo envié", volver: "No, abrir WhatsApp otra vez"
  });
  preguntando = false;
  if (respuesta === "aceptar") await marcarEnviado(folio, id);
  else if (respuesta === "volver") {
    cambiarEnvio(folio, e => Object.assign(e.tiendas[id], { preguntado: false, en: Date.now() }));
    window.open(enlaceWhatsApp(tienda.numeros[0], tienda.mensaje), "_blank", "noopener");
    return; // la siguiente pregunta, al volver
  }
  preguntarEnvio();
}

document.addEventListener("visibilitychange", preguntarEnvio);
window.addEventListener("focus", preguntarEnvio); // en la compu, WhatsApp puede abrirse en otra ventana

Object.assign(ACCIONES, {
  "ya-enviado": el => marcarEnviado(el.dataset.folio, el.dataset.stand || null)
});
