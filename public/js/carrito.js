/**
 * NECUTLA — Carrito agrupado por tienda.
 * Los precios y las ofertas los calcula el servidor (/api/carrito/precios);
 * cada grupo se envía por WhatsApp a los vendedores de su tienda. Un paquete se envía a cada una de sus tiendas.
 * El envío y la pregunta al volver están en js/pedidos.js (plan 2026-12-19-paquetes-confirmacion-y-codigos).
 */

let grupos = [];
let codigos = []; // Lo que dijo el servidor de cada código: { codigo, aplicado, existe, mensaje, descuento, tiendas }
const avisosEnvio = {}; // Por grupo: lo que hay que decirle después de guardar el pedido (código que ya no alcanzó…)
let grupoConAvisos = null; // El grupo donde se ofrecen las notificaciones después de enviar

const CODIGOS_KEY = "necutla_codigos";
const MAX_CODIGOS = 5;

function leerCodigos() {
  try {
    const lista = JSON.parse(localStorage.getItem(CODIGOS_KEY));
    return Array.isArray(lista) ? lista.filter(c => typeof c === "string" && /^[A-Z0-9]{4,20}$/.test(c)).slice(0, MAX_CODIGOS) : [];
  } catch (e) {
    return [];
  }
}

function guardarCodigos(lista) {
  try { localStorage.setItem(CODIGOS_KEY, JSON.stringify(lista)); } catch (e) { /* valen solo en esta visita */ }
}

// El servidor manda los colores con nombre; el carrito guardado, solo los ids
const coloresDe = item => (item.colores && item.colores.length ? Object.fromEntries(item.colores.map(c => [c.producto_id, c.id])) : null);
const claveDe = item => claveItem({ tipo: item.tipo, id: item.id, color: item.color ? item.color.id : null, colores: coloresDe(item) });

function filaItem(item) {
  const clave = claveDe(item);
  const descuento = item.subtotal < item.subtotal_base;
  return `
    <div class="cart-row">
      <div>
        <div class="cart-item-title">${escapeHTML(item.nombre)}</div>
        <div class="cart-item-store">${money(item.precio)} c/u</div>
        ${item.colores && item.colores.length ? `<div class="cart-item-store">${item.colores.map(c => `${escapeHTML(c.producto)}: ${escapeHTML(c.nombre)}`).join(" · ")}</div>` : ""}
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
    ? `${grupo.clase === "paquete" ? "Paquete" : "Promoción de temporada"}. ${grupo.contactos.length > 1 ? "Manda un mensaje a cada tienda: " : "Pedido para "}${grupo.tiendas.join(" y ")}`
    : `Pedido para los vendedores de ${grupo.nombre}`;
  const incluye = esPaquete
    ? `<p>Incluye: ${grupo.incluye.map(i => `${i.cantidad} × ${escapeHTML(i.nombre)}`).join(", ")}</p>` : "";
  return `
    <section class="cart-group" aria-label="${escapeHTML(grupo.nombre)}">
      <div class="cart-group-head">
        <div>
          <h3 class="cart-tienda" tabindex="-1">${icon(!esPaquete ? "store" : grupo.clase === "paquete" ? "package" : "gift")}${escapeHTML(grupo.nombre)}</h3>
          <p>${escapeHTML(destino)}</p>
          ${incluye}
        </div>
        ${grupo.slug ? `<a class="btn ghost btn-sm" href="/t/${escapeHTML(grupo.slug)}">Ver tienda</a>` : ""}
      </div>
      ${grupo.items.map(filaItem).join("")}
      <div class="cart-totals">
        ${grupo.descuento > 0 || grupo.codigo ? `<div class="total-line"><span>Subtotal</span><span>${money(grupo.subtotal_base)}</span></div>` : ""}
        ${grupo.descuento > 0 ? `<div class="total-line"><span>Ofertas de hoy</span><span>−${money(grupo.descuento)}</span></div>` : ""}
        ${grupo.codigo ? `<div class="total-line"><span>Código ${escapeHTML(grupo.codigo)}</span><span>−${money(grupo.descuento_codigo)}</span></div>` : ""}
        <div class="total-line total-final"><span>Total</span><span>${money(grupo.total)}</span></div>
      </div>
      <div class="cart-envios" data-envios="${escapeHTML(grupo.clave)}" aria-live="polite">${enviosHTML(grupo)}</div>
      ${puedePedir() ? `<p class="cart-privacidad">Guardamos el pedido con tu cuenta y la tienda ve tu nombre para darle seguimiento.</p>` : ""}
      <div data-enviado="${escapeHTML(grupo.clave)}">${avisoEnvioHTML(grupo.clave)}</div>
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

// Sin sesión el carrito se ve completo, con precios; la cuenta se pide solo al enviar (plan 2026-12-12).
// Lo agregado se queda guardado en el navegador: al entrar, cuenta.html regresa al carrito y sigue ahí.
// Con cuenta, cada tienda del grupo tiene su botón y, después de abrir WhatsApp, su estado.
function enviosHTML(grupo) {
  if (!puedePedir()) {
    const incompleta = Boolean(compra && compra.autenticado);
    return `<div class="cart-group-actions"><a class="btn wa" href="${escapeHTML(rutaACuenta("/carrito.html"))}">
          ${icon("log-in")}${incompleta ? "Completar mi cuenta y enviar" : `Entrar y enviar a ${escapeHTML(grupo.nombre)}`}
        </a></div>`;
  }
  const envio = envioDe(grupo);
  const varias = grupo.contactos.length > 1;
  const sinGuardar = envio && !envio.guardado && !guardando.has(envio.folio);
  const partes = grupo.contactos.map(c => {
    const va = envio && envio.tiendas[c.stand_id];
    const tienda = escapeHTML(c.tienda);
    if (va && va.estado === "enviado") return `<p class="envio-hecho">${icon("check")}Enviado a ${tienda}</p>`;
    if (va) {
      return `<div class="notice success">${icon("message-circle")}<div>
          <span>Se abrió WhatsApp con tu mensaje para ${tienda}. Pulsa “Enviar” y confírmanos aquí. Tu pedido es el NK-${escapeHTML(envio.folio)}${Number.isFinite(envio.total) ? `, por ${money(envio.total)}` : ""}.</span>
          <div class="wa-more">
            <button type="button" class="btn secondary btn-sm" data-action="ya-enviado" data-folio="${escapeHTML(envio.folio)}" data-stand="${Number(c.stand_id)}">${icon("check")}Ya lo envié</button>
            ${enlacesWhatsApp(va.numeros, va.mensaje)}
          </div></div></div>`;
    }
    if (!c.numeros.length) return `<p class="cart-privacidad">${tienda} todavía no tiene WhatsApp. Intenta más tarde.</p>`;
    return `<div class="cart-group-actions"><button type="button" class="btn wa" data-action="enviar" data-clave="${escapeHTML(grupo.clave)}" data-stand="${Number(c.stand_id)}">
          ${icon("message-circle")}${varias ? `Enviar a ${tienda} por WhatsApp` : `Enviar pedido a ${tienda} por WhatsApp`}
        </button></div>`;
  });
  const faltan = envio ? grupo.contactos.filter(c => !envio.tiendas[c.stand_id]).map(c => c.tienda) : [];
  if (sinGuardar) partes.unshift(`<div class="cart-group-actions"><button type="button" class="btn secondary" data-action="guardar-pedido" data-clave="${escapeHTML(grupo.clave)}">
          ${icon("rotate-cw")}Guardar el pedido otra vez</button></div>`);
  if (varias && faltan.length) partes.push(`<p class="cart-privacidad">Falta enviar a ${escapeHTML(faltan.join(" y "))}. El pedido queda completo cuando todas las tiendas lo confirman.</p>`);
  return partes.join("");
}

function avisoEnvioHTML(clave) {
  return avisosEnvio[clave] ? `<div class="notice" data-aviso-envio>${icon("info")}<span>${escapeHTML(avisosEnvio[clave])}</span></div>` : "";
}

// Solo el bloque de envío de un grupo: no toca el resto de la página ni lo que se está escribiendo
function pintarEnvios(grupo) {
  const caja = document.querySelector(`[data-envios="${CSS.escape(grupo.clave)}"]`);
  if (caja) caja.innerHTML = enviosHTML(grupo);
}

// ================= Códigos de descuento =================
function pintarCodigos() {
  document.getElementById("codigos-lista").innerHTML = codigos.map(c => `
    <li class="codigo-fila${c.aplicado ? "" : " is-sin-aplicar"}">
      ${icon(c.aplicado ? "ticket-percent" : "circle-alert")}
      <div>
        <strong>${escapeHTML(c.codigo)}</strong>${c.aplicado ? ` <span class="precio-num">−${money(c.descuento)}</span>` : ""}
        <p>${escapeHTML(c.aplicado ? (c.tiendas.length ? `En ${c.tiendas.join(" y ")}` : "") : c.mensaje)}</p>
      </div>
      <button type="button" class="btn ghost btn-sm" data-action="quitar-codigo" data-codigo="${escapeHTML(c.codigo)}" aria-label="Quitar el código ${escapeHTML(c.codigo)}">Quitar</button>
    </li>`).join("");
  document.getElementById("codigos-sin-cuenta").hidden = puedePedir() || !codigos.some(c => c.aplicado);
}

function estadoCodigo(texto) {
  document.getElementById("codigo-estado").innerHTML = texto ? `${icon("circle-alert")}${escapeHTML(texto)}` : "";
  document.getElementById("codigo-campo").closest(".form-group").classList.toggle("is-invalido", Boolean(texto));
  document.getElementById("codigo-campo").setAttribute("aria-invalid", String(Boolean(texto)));
}

async function aplicarCodigo() {
  const campo = document.getElementById("codigo-campo");
  const boton = document.getElementById("codigo-aplicar");
  if (boton.getAttribute("aria-busy") === "true") return;
  const texto = campo.value.replace(/\s+/g, "").toUpperCase();
  const actuales = leerCodigos();
  if (!texto) { estadoCodigo("Escribe el código."); return campo.focus(); }
  if (!/^[A-Z0-9]{4,20}$/.test(texto)) { estadoCodigo("Los códigos llevan de 4 a 20 letras o números."); return campo.focus(); }
  if (actuales.includes(texto)) { estadoCodigo("Ese código ya está en tu carrito."); return campo.focus(); }
  if (actuales.length >= MAX_CODIGOS) { estadoCodigo(`Puedes usar hasta ${MAX_CODIGOS} códigos a la vez. Quita uno para poner otro.`); return; }
  estadoCodigo("");
  botonOcupado(boton, "Revisando");
  guardarCodigos([...actuales, texto]);
  await cargar(0, texto);
  botonListo(boton);
  const r = codigos.find(c => c.codigo === texto);
  if (r) campo.value = ""; // ya está en la lista, con su ahorro o con el motivo
  if (r && r.aplicado) {
    showToast(`Código ${texto} aplicado: ahorras ${money(r.descuento)}.`);
  }
}

function pintarDatos() {
  const conCuenta = puedePedir();
  document.getElementById("cart-sin-cuenta").hidden = conCuenta;
  document.getElementById("cart-campos").hidden = !conCuenta;
}

function render() {
  if (!grupos.length) return renderVacio();
  document.getElementById("cart-summary").hidden = false;
  pintarDatos();
  pintarCodigos();
  document.getElementById("cart-groups").innerHTML = grupos.map(grupoHTML).join("");
  const total = grupos.reduce((suma, g) => suma + g.total, 0);
  document.getElementById("cart-total-amount").textContent = money(total);
  pintarCajaAvisos();
  irAlDestino();
}

// ¿Te avisamos cuando cambie tu pedido? (si aún no hay avisos en este navegador). Se vuelve a poner al repintar.
function pintarCajaAvisos() {
  const contenedor = grupoConAvisos && document.querySelector(`[data-enviado="${CSS.escape(grupoConAvisos)}"]`);
  if (contenedor) ofrecerAvisos(contenedor);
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

// codigoNuevo: el que se acaba de escribir; si no sirve, se dice junto al campo y no se guarda
async function cargar(ajustados, codigoNuevo = null) {
  if (typeof ajustados !== "number") ajustados = 0;
  cargarConEspera.cancelar();
  const turno = ++turnoCarga;
  const items = leerCarrito();
  if (!items.length) {
    grupos = [];
    codigos = [];
    return render();
  }
  try {
    const respuesta = await api("/carrito/precios", { method: "POST", body: { items, codigos: leerCodigos() } });
    if (turno !== turnoCarga) return;
    // Si de algo quedan menos piezas que las pedidas, se baja la cantidad a lo que queda y se vuelve a calcular
    const bajar = respuesta.faltantes.filter(f => f.quedan);
    if (bajar.length) {
      guardarCarrito(items.map(i => {
        const f = bajar.find(x => claveItem(x) === claveItem(i));
        return f ? { ...i, cantidad: f.quedan } : i;
      }));
      return cargar(ajustados + bajar.length, codigoNuevo);
    }
    grupos = respuesta.grupos;
    const avisos = [];
    codigos = respuesta.codigos || [];
    // Uno que ya no existe (lo pausaron o lo borraron) se quita; el recién escrito que no existe ni se guarda
    const perdidos = codigos.filter(c => !c.existe);
    if (perdidos.length) {
      guardarCodigos(leerCodigos().filter(c => !perdidos.some(p => p.codigo === c)));
      codigos = codigos.filter(c => c.existe);
      const nuevo = perdidos.find(p => p.codigo === codigoNuevo);
      if (nuevo) estadoCodigo(nuevo.mensaje);
      perdidos.filter(p => p !== nuevo).forEach(p => avisos.push(`El código ${p.codigo} ya no está disponible.`));
    }
    if (ajustados) avisos.push(`${ajustados === 1 ? "De 1 producto quedan" : `De ${ajustados} productos quedan`} menos piezas de las que pediste: ajustamos la cantidad a las que hay.`);
    if (respuesta.faltantes.length) {
      quitarDelCarrito(respuesta.faltantes.map(claveItem));
      avisos.push(`Quitamos ${respuesta.faltantes.length === 1 ? "1 producto que ya no está disponible o se agotó" : `${respuesta.faltantes.length} productos que ya no están disponibles o se agotaron`}.`);
    }
    if (avisos.length) document.getElementById("cart-alert").innerHTML = `
        <div class="notice">${icon("info")}<span>${escapeHTML(avisos.join(" "))}</span></div>`;
    render();
  } catch (error) {
    if (codigoNuevo) guardarCodigos(leerCodigos().filter(c => c !== codigoNuevo));
    if (turno !== turnoCarga) return;
    if (codigoNuevo) return estadoCodigo(error.message);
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
  document.querySelectorAll('[data-action="enviar"]').forEach(b => botonOcupado(b, "Actualizando el total"));
  document.querySelectorAll(".cart-totals").forEach(t => t.setAttribute("aria-busy", "true"));
  cargarConEspera();
}

function mensajeDe(grupo, contacto, folio) {
  const paquete = grupo.tipo === "paquete";
  return mensajePedido({
    folio, paquete: paquete ? grupo.nombre : null, destino: contacto.tienda, tiendas: paquete ? grupo.tiendas : [],
    cliente: document.getElementById("order-customer-name").value.trim(),
    notas: document.getElementById("order-customer-notes").value.trim(),
    lineas: grupo.items.map(i => ({
      nombre: i.nombre, cantidad: i.cantidad, precio: i.precio, base: i.subtotal_base, subtotal: i.subtotal, oferta: i.oferta,
      contenido: paquete ? grupo.incluye.map(x => ({ nombre: x.nombre, cantidad: x.cantidad * i.cantidad, tienda: x.tienda, suyo: x.stand_id === contacto.stand_id,
        color: (i.colores.find(c => c.producto_id === x.producto_id) || {}).nombre })) : []
    })),
    subtotal: grupo.subtotal_base, ahorro: grupo.descuento, codigo: grupo.codigo, descuento: grupo.descuento_codigo, total: grupo.total
  });
}

// Un evento por tienda. value es lo que el servidor calculó: con 2x1 el precio por pieza sale del subtotal.
function medirPedido(grupo) {
  const items = grupo.items.map(i => itemMedido(i.tipo === "paquete" ? "Paquete" : "Producto", i.id, i.nombre, grupo.nombre,
    Math.round(i.subtotal / i.cantidad * 100) / 100, i.cantidad));
  medirCompra("begin_checkout", items, `pedido-${grupo.clave}-${grupo.items.map(i => `${claveDe(i)}x${i.cantidad}`).join(",")}`);
}

// ================= El envío de cada grupo =================
const baseDe = grupo => `${grupo.clave}|${grupo.items.map(i => `${claveDe(i)}x${i.cantidad}`).join(",")}`;

// El mismo carrito es el mismo pedido y usa el mismo folio. Después de enviarlo, el código puede salir ya como usado:
// por eso un grupo sin código también reconoce el envío que sí lo llevaba.
function envioDe(grupo) {
  const base = baseDe(grupo);
  return leerEnvios().find(e => e.base === base && (e.codigo === grupo.codigo || (e.codigo && !grupo.codigo))) || null;
}

// Guarda el pedido para Necutools y Mis pedidos. Sale antes de abrir WhatsApp y con keepalive: en el celular,
// al abrir WhatsApp el navegador queda en segundo plano y antes el pedido a veces no llegaba (2026-12-08).
async function registrarPedido(grupo, folio) {
  delete avisosEnvio[grupo.clave];
  try {
    const r = await guardarPedido(folio);
    if (!r) return;
    if (r.estado === "cancelado") avisosEnvio[grupo.clave] = `El pedido NK-${folio} ya estaba cancelado. Vuelve a enviarlo para hacer uno nuevo.`;
    else if (grupo.codigo && !r.codigo) {
      const motivo = (r.codigos || []).find(c => c.codigo === grupo.codigo);
      avisosEnvio[grupo.clave] = `Tu pedido se guardó sin el descuento de ${grupo.codigo}: ${motivo && motivo.mensaje ? motivo.mensaje : "ya no está disponible."} El total es ${money(r.total)}; avísale a la tienda en el chat.`;
    }
  } catch (e) {
    avisosEnvio[grupo.clave] = `El pedido NK-${folio} no se guardó en Necutla y la tienda no lo puede abrir: ${e.message}`;
  }
  const caja = document.querySelector(`[data-enviado="${CSS.escape(grupo.clave)}"]`);
  if (caja) {
    caja.querySelector("[data-aviso-envio]")?.remove();
    caja.insertAdjacentHTML("afterbegin", avisoEnvioHTML(grupo.clave));
  }
  pintarEnvios(grupo);
}

// Lo que se guarda. Con códigos va el carrito completo: uno general se reparte entre las tiendas igual que en pantalla
function pedidoDe(grupo) {
  const items = grupo.codigo ? leerCarrito() : grupo.items.map(i => ({ tipo: i.tipo, id: i.id, cantidad: i.cantidad,
    ...(i.color ? { color: i.color.id } : {}), ...(coloresDe(i) ? { colores: coloresDe(i) } : {}) }));
  return { clave: grupo.clave, items, ...(grupo.codigo ? { codigos: codigos.filter(c => c.aplicado).map(c => c.codigo) } : {}) };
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
  const grupo = grupos.find(g => g.clave === boton.dataset.clave);
  const contacto = grupo && grupo.contactos.find(c => c.stand_id === Number(boton.dataset.stand));
  if (!contacto || boton.getAttribute("aria-busy") === "true" || cargarConEspera.pendiente() || !nombreListo()) return;
  if (!contacto.numeros.length) return avisarError("Esta tienda todavía no tiene números de WhatsApp. Intenta más tarde.");
  const lista = leerEnvios();
  let envio = envioDe(grupo);
  if (envio) envio = lista.find(e => e.folio === envio.folio);
  else {
    envio = { folio: folioNuevo(), base: baseDe(grupo), codigo: grupo.codigo, total: grupo.total, claves: grupo.items.map(claveDe),
      esperadas: grupo.contactos.filter(c => c.numeros.length).map(c => c.stand_id), creado: Date.now(),
      pedido: pedidoDe(grupo), guardado: false, tiendas: {} };
    lista.push(envio);
  }
  const mensaje = mensajeDe(grupo, contacto, envio.folio);
  envio.tiendas[contacto.stand_id] = { tienda: contacto.tienda, numeros: contacto.numeros, mensaje, estado: "abierto", en: Date.now(), preguntado: false };
  guardarEnvios(lista);
  registrarPedido(grupo, envio.folio); // primero: la petición sale antes de que WhatsApp mande el navegador a segundo plano
  botonOcupado(boton, "Abriendo WhatsApp");
  window.open(enlaceWhatsApp(contacto.numeros[0], mensaje), "_blank", "noopener");
  medirPedido(grupo);
  grupoConAvisos = grupo.clave;
  setTimeout(() => { pintarEnvios(grupo); pintarCajaAvisos(); }, 600);
}

// "Ya lo envié" (aquí o en la ventana): si era la última tienda, el pedido sale del carrito
document.addEventListener("necutla:envios", () => cargar());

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
  enviar: el => enviar(el),
  "guardar-pedido": async el => {
    const grupo = grupos.find(g => g.clave === el.dataset.clave);
    const envio = grupo && envioDe(grupo);
    if (!envio) return;
    botonOcupado(el, "Guardando el pedido");
    await registrarPedido(grupo, envio.folio);
    const guardado = envioDe(grupo);
    if (guardado && guardado.guardado) showToast("Pedido guardado.");
  },
  "quitar-codigo": el => {
    guardarCodigos(leerCodigos().filter(c => c !== el.dataset.codigo));
    estadoCodigo("");
    cargar();
    document.getElementById("codigo-campo").focus();
  }
});

document.addEventListener("DOMContentLoaded", async () => {
  const conItems = leerCarrito().length > 0;
  if (conItems) pintarEsqueletos(document.getElementById("cart-groups"), 2, "grupo");
  // En celular "Tus datos" va arriba de los pedidos: si apareciera al llegar los precios, los bajaría de golpe
  // (CLS de 0.24). Con sesión (el nombre en la barra o la pista de comun.js) sale desde el principio.
  if (conItems && (document.querySelector(".barra-nombre") || pistaCuenta())) document.getElementById("cart-summary").hidden = false;
  await sesionCompra();
  const nombre = document.getElementById("order-customer-name");
  if (compra && compra.nombre) nombre.value = compra.nombre;
  nombre.addEventListener("input", () => { if (nombre.value.trim()) nombreListo(); });
  document.getElementById("form-codigo").addEventListener("submit", event => { event.preventDefault(); aplicarCodigo(); });
  document.getElementById("codigo-campo").addEventListener("input", () => estadoCodigo(""));
  await cargar();
  if (puedePedir() && leerEnvios().length) {
    const antes = JSON.stringify(leerEnvios());
    await ponerEnviosAlDia();
    if (JSON.stringify(leerEnvios()) !== antes) await cargar();
  }
  preguntarEnvio(); // por si la página se cerró al abrir WhatsApp
});
