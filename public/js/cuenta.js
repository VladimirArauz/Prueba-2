/**
 * NECUTLA — Cuenta de cliente: iniciar sesión (usuario o correo), crear cuenta, completar una cuenta
 * vieja, cambiar contraseña, restablecerla y cerrar sesión. La validación en vivo está en validacion.js.
 * Entrar, crear la cuenta, restablecer y eliminar la cuenta piden el código que llega al correo (codigo.js).
 * Crear la cuenta pide la casilla de edad; las cuentas de antes la marcan en "Completa tu cuenta".
 * ?volver=/p/12 regresa al producto después de entrar.
 */

const MIN_PASSWORD_CLIENTE = 10; // igual que server/clientes.js

const $ = id => document.getElementById(id);

// Tarjeta visible fuera de la cuenta: "fuera" (entrar / crear), "codigo", "restablecer" o "nueva"
const VISTAS = { fuera: "cuenta-fuera", codigo: "cuenta-codigo", restablecer: "cuenta-restablecer", nueva: "cuenta-nueva" };

function vista(nombre) {
  for (const [clave, id] of Object.entries(VISTAS)) $(id).hidden = clave !== nombre;
}

// Paso del código: a qué ruta se manda y qué pasa al acertar
const PASOS_CODIGO = {
  login: { ruta: "/clientes/login/codigo", titulo: "Revisa tu correo para entrar" },
  registro: { ruta: "/clientes/registro/codigo", titulo: "Revisa tu correo para crear tu cuenta" },
  restablecer: { ruta: "/clientes/restablecer/codigo", titulo: "Revisa tu correo para cambiar tu contraseña" },
  eliminar: { ruta: "/clientes/eliminar/codigo", titulo: "Revisa tu correo para eliminar tu cuenta" }
};

let campoCodigo = null;
let pasoCodigo = null;
let cuentaAtras = null;

function estadoCodigo(texto, tipo = "") {
  const estado = $("codigo-estado");
  estado.className = `codigo-estado${tipo ? ` is-${tipo}` : ""}`;
  estado.innerHTML = tipo === "ok" ? `${icon("circle-check")}<span>${escapeHTML(texto)}</span>` : escapeHTML(texto);
}

// "Reenviar código en 45 s" hasta que pase la espera
function esperarReenvio(segundos) {
  const boton = $("codigo-reenviar");
  clearInterval(cuentaAtras);
  let quedan = Math.max(0, Math.round(segundos));
  const pintar = () => {
    boton.disabled = quedan > 0;
    boton.textContent = quedan > 0 ? `Reenviar código en ${quedan} s` : "Reenviar código";
  };
  pintar();
  if (!quedan) return;
  cuentaAtras = setInterval(() => {
    quedan -= 1;
    pintar();
    if (quedan <= 0) clearInterval(cuentaAtras);
  }, 1000);
}

function mostrarCodigo(respuesta) {
  pasoCodigo = respuesta.proposito;
  $("codigo-title").textContent = PASOS_CODIGO[pasoCodigo].titulo;
  $("codigo-desc").textContent = respuesta.correo
    ? `Te mandamos un código de 6 dígitos a ${respuesta.correo}. Vence en 10 minutos.`
    : "Si tienes cuenta, te mandamos un código de 6 dígitos a tu correo. Vence en 10 minutos.";
  campoCodigo.limpiar();
  estadoCodigo("");
  esperarReenvio(respuesta.espera ?? 0);
  $("cuenta-dentro").hidden = true; // eliminar la cuenta: el código se pide con la sesión abierta
  vista("codigo");
  campoCodigo.enfocar();
}

// Después de acertar se ve el verde un momento antes de seguir (sin espera con movimiento reducido)
const pausaExito = () => new Promise(listo => setTimeout(listo, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900));

async function verificarCodigo(codigo) {
  if (!pasoCodigo || codigo.length !== DIGITOS_CODIGO) {
    estadoCodigo("Escribe los 6 dígitos del código.", "error");
    return;
  }
  const boton = $("form-codigo").querySelector('[type="submit"]');
  if (boton.getAttribute("aria-busy") === "true") return;
  botonOcupado(boton);
  campoCodigo.habilitar(false);
  try {
    const respuesta = await api(PASOS_CODIGO[pasoCodigo].ruta, { method: "POST", body: { codigo } });
    campoCodigo.exito();
    estadoCodigo("Verificado", "ok");
    clearInterval(cuentaAtras);
    await pausaExito();
    const paso = pasoCodigo;
    pasoCodigo = null;
    if (paso === "restablecer") {
      vista("nueva");
      $("nueva-password").focus();
    } else if (paso === "eliminar") {
      guardarEnvios([]); // los mensajes llevan su nombre y sus indicaciones
      render(null);
      showToast("Eliminamos tu cuenta.");
    } else {
      entrar(respuesta, paso === "registro" ? `Cuenta creada. Te damos la bienvenida, ${respuesta.nombre}.` : `Sesión iniciada: ${respuesta.nombre}`);
    }
  } catch (error) {
    campoCodigo.habilitar(true);
    campoCodigo.error();
    estadoCodigo(error.message, "error");
    if (error.status === 410) esperarReenvio(0); // venció o sin intentos: ya se puede pedir otro
  } finally {
    botonListo(boton);
  }
}

function volverDelCodigo() {
  clearInterval(cuentaAtras);
  const paso = pasoCodigo;
  pasoCodigo = null;
  if (location.hash === "#restablecer") history.replaceState(null, "", location.pathname + location.search);
  if (paso === "eliminar") {
    vista(null);
    $("cuenta-dentro").hidden = false;
    $("eliminar-cuenta").focus();
    return;
  }
  vista("fuera");
  modoAuth(paso === "registro", true);
}

// Solo rutas de este sitio ("/p/12"), nunca otra página ("//otro.com")
function destinoDeVuelta() {
  const volver = new URLSearchParams(location.search).get("volver") || "";
  return /^\/[a-z0-9/?=&_.-]*$/i.test(volver) && !volver.startsWith("//") ? volver : "";
}

// La tarjeta mide lo del formulario visible (en celular, más el panel de arriba); CSS anima el cambio
function ajustarAlto() {
  const auth = $("cuenta-fuera");
  if (auth.hidden) return;
  const form = auth.classList.contains("is-registro") ? $("auth-registro") : $("auth-entrar");
  const panel = matchMedia("(max-width: 47.5em)").matches ? auth.querySelector(".auth-panel").offsetHeight : 0;
  auth.style.setProperty("--alto-auth", `${form.offsetHeight + panel + 16}px`);
}

// Contraseña equivocada: las ventanas de los edificios se ponen rojas y parpadean un momento
let alarmaAuth = null;
function alarmaVentanas() {
  const auth = $("cuenta-fuera");
  clearTimeout(alarmaAuth);
  auth.classList.remove("is-alarma");
  void auth.offsetWidth; // reinicia el parpadeo si vuelve a fallar
  auth.classList.add("is-alarma");
  alarmaAuth = setTimeout(() => auth.classList.remove("is-alarma"), 1800);
}

// Panel deslizante: muestra "Iniciar sesión" o "Crear cuenta"; el otro formulario queda inerte
function modoAuth(registro, enfocar = false) {
  $("cuenta-fuera").classList.toggle("is-registro", registro);
  $("auth-entrar").inert = registro;
  $("auth-registro").inert = !registro;
  ajustarAlto();
  if (enfocar) {
    const campo = registro ? $("registro-nombre") : $("entrar-identificador");
    campo.focus({ preventScroll: true });
  }
}

// Permiso de notificaciones dado en el panel de la primera visita sin sesión (permisos.js): al entrar, la
// suscripción se hace sola, una vez. Si el navegador no puede, se dice por qué y no se vuelve a intentar.
// Solo vale 30 minutos: en una compu compartida, quien entre después no queda suscrito por lo que aceptó otro.
const PENDIENTE_VIGENCIA = 30 * 60 * 1000;
async function activarAvisosPendientes() {
  let pendiente = null;
  try { pendiente = localStorage.getItem("necutla_avisos_pendiente"); } catch (e) { /* sin almacenamiento */ }
  if (!pendiente) return;
  const [para, hora] = pendiente.split(":");
  const edad = Date.now() - Number(hora);
  if (para !== "cliente" || !(edad >= 0 && edad < PENDIENTE_VIGENCIA)) {
    try { localStorage.removeItem("necutla_avisos_pendiente"); } catch (e) { /* sin almacenamiento */ }
    return;
  }
  try { localStorage.removeItem("necutla_avisos_pendiente"); } catch (e) { /* sin almacenamiento */ }
  if (!avisosPosibles() || Notification.permission !== "granted" || tieneMarcaAvisos("cliente")) return;
  try {
    await activarAvisos("cliente");
    showToast("Avisos activados en este navegador.", "bell");
  } catch (e) {
    avisarError(e.message);
  }
  pintarTodasLasCajasDeAvisos();
}

function render(sesion) {
  if (sesion && sesion.pausa) {
    $("cuenta-fuera").hidden = true;
    $("cuenta-dentro").hidden = true;
    $("cuenta-pausa").hidden = false;
    return;
  }
  const dentro = Boolean(sesion && sesion.autenticado);
  pintarCuentaBarra(dentro ? sesion.nombre : null);
  $("cuenta-dentro").hidden = !dentro;
  if (!dentro) {
    vista("fuera");
    modoAuth(location.hash === "#crear-cuenta");
    // Al recargar a medio paso se retoma (el código ya va en el correo)
    if (sesion && sesion.codigoPendiente) mostrarCodigo({ ...sesion.codigoPendiente, espera: 0 });
    else if (location.hash === "#restablecer") abrirRestablecer(false);
    return;
  }
  vista(null);
  renovarAvisos("cliente");
  activarAvisosPendientes();
  $("dentro-title").textContent = `Hola, ${sesion.nombre}`;
  // /cuenta.html?sub=pedidos (al tocar el aviso de un pedido): abre Mis pedidos una vez
  if (new URLSearchParams(location.search).get("sub") === "pedidos" && !render.subAbierta) {
    render.subAbierta = true;
    setTimeout(() => mostrarSubseccion("mi-cuenta", "pedidos"), 0);
  }
  $("dentro-correo").textContent = sesion.usuario
    ? `Tu usuario es ${sesion.usuario} y tu correo ${sesion.correo}.`
    : `Entraste con ${sesion.correo}.`;
  const falta = sesion.falta || { usuario: !sesion.usuario, telefono: Boolean(sesion.incompleta), edad: false };
  $("cuenta-completar").hidden = !sesion.incompleta;
  $("completar-usuario-grupo").hidden = !falta.usuario;
  $("completar-telefono-grupo").hidden = !falta.telefono;
  $("completar-edad-grupo").hidden = !falta.edad;
  const volver = destinoDeVuelta();
  $("dentro-seguir").href = volver || "/";
  $("dentro-seguir").textContent = !volver ? "Explorar las tiendas" : volver.startsWith("/carrito") ? "Volver al carrito"
    : volver.startsWith("/t/") ? "Volver a la tienda" : "Volver al producto";
  // Al recargar a medio paso de eliminar la cuenta, se retoma el código
  if (sesion.codigoPendiente && sesion.codigoPendiente.proposito === "eliminar") mostrarCodigo({ ...sesion.codigoPendiente, espera: 0 });
  else preguntarEnvio(); // ¿quedó un WhatsApp por confirmar? (js/pedidos.js)
}

function abrirRestablecer(enfocar = true) {
  vista("restablecer");
  const campo = $("restablecer-identificador");
  if (!campo.value) campo.value = $("entrar-identificador").value;
  if (enfocar) campo.focus();
}

// Respuesta de entrar o crear cuenta: falta el código del correo, o ya hay sesión
function siguientePaso(respuesta, mensaje) {
  if (respuesta && respuesta.codigo) mostrarCodigo(respuesta);
  else entrar(respuesta, mensaje);
}

// Después de entrar o crear la cuenta: de regreso a donde estaba, o se muestra la cuenta
function entrar(sesion, mensaje) {
  const volver = destinoDeVuelta();
  if (volver) {
    location.href = volver;
    return;
  }
  render(sesion);
  showToast(mensaje);
}

// Revisa los campos (si hay errores, enfoca el primero), manda el formulario y llama a listo(respuesta)
// captcha: la acción de Turnstile si el formulario lo pide (su <div class="captcha">, ver js/captcha.js)
async function enviarForm(event, { ruta, metodo = "POST", campos, captcha: accion, listo, alFallar }) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!(await validarFormulario(form))) return;
  const boton = form.querySelector('[type="submit"]');
  const valorDe = el => (el.type === "checkbox" ? el.checked : el.value);
  const body = Object.fromEntries(campos.map(c => [c, valorDe(form.elements[c])]));
  botonOcupado(boton);
  try {
    if (accion) body.captcha = await tokenCaptcha(form.querySelector(".captcha"), accion);
    const respuesta = await api(ruta, { method: metodo, body });
    form.reset();
    reiniciarCampos(form);
    listo(respuesta);
  } catch (error) {
    showToast(error.message, "info");
    if (alFallar) alFallar(error);
  } finally {
    botonListo(boton);
  }
}

// Teléfono con su país: la regla cambia según la lada elegida
// Se prepara de inmediato con México; cuando llega la lista de países, se usa esa
async function prepararTelefono(select, input) {
  let paises = [MEXICO];
  const pais = () => paises.find(p => p.iso === select.value);
  prepararCampo(input, valor => revisarTelefono(valor, pais()));
  select.addEventListener("change", () => revisarSiTocado(input));
  paises = await llenarPaises(select);
}

const revisarEdad = casilla => () => (casilla.checked
  ? { ok: true, mensaje: "" }
  : { ok: false, mensaje: "Marca la casilla para seguir." });

function prepararValidacion() {
  prepararCampo($("registro-nombre"), valor => (valor.trim().length >= 2
    ? { ok: true, mensaje: "" }
    : { ok: false, mensaje: "Escribe tu nombre con al menos 2 letras." }));
  prepararCampo($("registro-usuario"), valor => revisarUsuario(valor));
  prepararCampo($("registro-correo"), revisarCorreo, { enVivo: revisarCorreoEnVivo });
  prepararTelefono($("registro-pais"), $("registro-telefono"));
  prepararPassword($("registro-password"), { minimo: MIN_PASSWORD_CLIENTE, confirmar: $("registro-confirmar") });
  prepararCampo($("registro-edad"), revisarEdad($("registro-edad")));

  prepararCampo($("completar-usuario"), valor => revisarUsuario(valor));
  prepararTelefono($("completar-pais"), $("completar-telefono"));
  prepararCampo($("completar-edad"), revisarEdad($("completar-edad")));

  prepararCampo($("restablecer-identificador"), valor => (valor.trim() ? { ok: true, mensaje: "" } : { ok: false, mensaje: "Escribe tu usuario o correo." }));
  prepararPassword($("nueva-password"), { minimo: MIN_PASSWORD_CLIENTE, confirmar: $("nueva-confirmar") });

  prepararCampo($("password-actual"), valor => (valor ? { ok: true, mensaje: "" } : { ok: false, mensaje: "Escribe tu contraseña actual." }));
  prepararPassword($("password-nueva"), { minimo: MIN_PASSWORD_CLIENTE, confirmar: $("password-confirmar") });
}

// ================= Mis pedidos (plan 2026-11-22-app-nativa-mis-pedidos-y-descarga) =================
const ESTADO_PEDIDO = { por_confirmar: "Por confirmar", en_proceso: "En proceso", listos: "Listo para entregar", pagado: "Entregado y pagado", cancelado: "Cancelado" };

// Los pasos del pedido (plan 2026-12-21-pedidos-por-etapas-y-entrega-acordada): la tienda marca cuándo ya lo tiene listo
const PASOS_PEDIDO = ["Lo enviaste", "La tienda lo confirmó", "Listo para entregar", "Entregado y pagado"];

function pasosHTML(p) {
  if (p.estado === "cancelado") return "";
  const hecho = p.estado === "pagado" ? 4 : p.estado === "en_proceso" ? (p.listo ? 3 : 2) : 1;
  return `<ol class="pedido-pasos" aria-label="Avance del pedido">${PASOS_PEDIDO.map((texto, i) => {
    const listo = i < hecho;
    return `<li class="${listo ? "is-hecho" : ""}"${i === hecho - 1 ? ' aria-current="step"' : ""}>${listo ? icon("check") : icon("clock")}${texto}</li>`;
  }).join("")}</ol>
  ${p.listo && p.estado === "en_proceso" ? '<p class="mis-pedidos-meta">Acuerda la entrega con la tienda por WhatsApp.</p>' : ""}`;
}
const misPedidos = { cargando: false, ultimo: null, vistos: 0, porFolio: new Map() };

function fechaPedido(iso) {
  return new Date(iso).toLocaleString("es-MX", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
}

// El mismo mensaje del carrito, con lo que quedó guardado (por si se envía desde otro aparato o días después)
function mensajeDePedido(p, t) {
  const suma = p.items.reduce((n, i) => n + (i.subtotal || 0), 0);
  return mensajePedido({
    folio: p.folio, paquete: p.paquete, destino: t.nombre, tiendas: p.tiendas.map(x => x.nombre), cliente: compra && compra.nombre, notas: "",
    lineas: p.items.map(i => ({ nombre: i.color && !i.nombre.includes(`(${i.color})`) ? `${i.nombre} (${i.color})` : i.nombre, cantidad: i.cantidad, precio: i.precio ?? i.subtotal / i.cantidad,
      base: i.subtotal, subtotal: i.subtotal, contenido: (i.contenido || []).map(c => ({ ...c, suyo: c.stand_id === t.stand_id })) })),
    subtotal: suma, ahorro: 0, codigo: p.codigo, descuento: p.descuento, total: p.total
  });
}

// Mientras la tienda no confirma: qué falta y qué puede hacer el cliente
function porConfirmarHTML(p) {
  const faltan = p.tiendas.filter(t => !t.recibido);
  const filas = p.tiendas.map(t => {
    const nombre = escapeHTML(t.nombre);
    if (t.recibido) return `<li class="envio-hecho">${icon("check")}${nombre} ya confirmó</li>`;
    return `<li>
      <p>${t.enviado ? `${nombre} todavía no confirma que le llegó tu mensaje.` : `¿Ya le enviaste el mensaje a ${nombre}?`}</p>
      <div class="wa-more">
        ${t.enviado ? "" : `<button type="button" class="btn secondary btn-sm" data-action="pedido-enviado" data-folio="${escapeHTML(p.folio)}" data-stand="${Number(t.stand_id)}">${icon("check")}Ya lo envié</button>`}
        ${t.numeros.length ? enlacesWhatsApp(t.numeros, mensajeDePedido(p, t), t.enviado ? undefined : "Abrir WhatsApp") : ""}
      </div></li>`;
  }).join("");
  return `<div class="pedido-por-confirmar">
    <p>${faltan.length > 1 || p.tiendas.length > 1 ? "Queda en proceso cuando todas las tiendas confirmen que les llegó tu mensaje." : "Queda en proceso cuando la tienda confirme que le llegó tu mensaje."}</p>
    <ul>${filas}</ul>
    ${faltan.length === p.tiendas.length ? `<button type="button" class="btn danger btn-sm" data-action="pedido-cancelar" data-folio="${escapeHTML(p.folio)}">${icon("x")}Cancelar pedido</button>` : ""}
  </div>`;
}

function avanceHTML(p) {
  if (p.estado !== "en_proceso" || p.listo || p.tiendas.length < 2) return "";
  return `<ul class="pedido-avance">${p.tiendas.map(t => `<li class="${t.listo ? "envio-hecho" : ""}">${t.listo ? icon("check") : icon("clock")}${escapeHTML(t.nombre)}: ${t.listo ? "lista su parte" : "preparando su parte"}</li>`).join("")}</ul>`;
}

function tarjetaPedido(p) {
  const estado = p.estado === "en_proceso" && p.listo ? "listos" : (ESTADO_PEDIDO[p.estado] ? p.estado : "en_proceso");
  const donde = p.paquete ? `Paquete ${p.paquete}` : (p.tienda || "Tienda que ya no existe");
  const lineas = p.items.map(i => `<li><span>${Number(i.cantidad)} × ${escapeHTML(i.nombre)}${i.color && !i.nombre.includes(`(${i.color})`) ? ` (${escapeHTML(i.color)})` : ""}${
    (i.contenido || []).some(c => c.color) ? `<br><span class="mis-pedidos-meta">${i.contenido.filter(c => c.color).map(c => `${escapeHTML(c.nombre)}: ${escapeHTML(c.color)}`).join(" · ")}</span>` : ""
  }</span>${i.subtotal != null ? `<span class="precio-num">${money(i.subtotal)}</span>` : ""}</li>`).join("");
  if (p.folio) misPedidos.porFolio.set(p.folio, p);
  return `<li class="card mis-pedidos-item" data-pedido="${escapeHTML(p.folio || "")}">
    <div class="mis-pedidos-cabeza">
      <h3>Pedido ${p.folio ? `NK-${escapeHTML(p.folio)}` : Number(p.id)}</h3>
      <span class="status-badge is-${estado}">${ESTADO_PEDIDO[estado]}</span>
    </div>
    <p class="mis-pedidos-meta">${escapeHTML(donde)} · ${escapeHTML(fechaPedido(p.creado_en))}</p>
    ${p.nota ? `<p class="mis-pedidos-nota">Nota de la tienda: ${escapeHTML(p.nota)}</p>` : ""}
    <ul class="pedido-items">${lineas}${p.codigo ? `<li><span>Código ${escapeHTML(p.codigo)}</span><span class="precio-num">−${money(p.descuento)}</span></li>` : ""}</ul>
    <p class="mis-pedidos-total">Total <strong class="precio-num">${money(p.total)}</strong></p>
    ${pasosHTML(p)}
    ${p.estado === "por_confirmar" && p.folio ? porConfirmarHTML(p) : avanceHTML(p)}
  </li>`;
}

function repintarPedido(p) {
  const li = document.querySelector(`[data-pedido="${CSS.escape(p.folio)}"]`);
  if (li) li.outerHTML = tarjetaPedido(p);
}

// "Ya lo envié", desde la tarjeta o desde la ventana que sale al volver de WhatsApp
document.addEventListener("necutla:envios", event => {
  const p = misPedidos.porFolio.get(event.detail.folio);
  if (p) cargarMisPedidos(true);
});

async function cargarMisPedidos(reiniciar = false) {
  if (misPedidos.cargando) return;
  misPedidos.cargando = true;
  const lista = $("mis-pedidos");
  const mas = $("mis-pedidos-mas");
  if (reiniciar) {
    misPedidos.ultimo = null;
    misPedidos.vistos = 0;
    lista.innerHTML = "";
    mas.hidden = true;
    pintarEsqueletos(lista, 2, "grupo");
  }
  const boton = mas.querySelector("button");
  if (!reiniciar) botonOcupado(boton, "Cargando pedidos");
  try {
    const r = await api(`/clientes/pedidos${misPedidos.ultimo ? `?antes=${misPedidos.ultimo}` : ""}`);
    if (reiniciar) lista.innerHTML = "";
    lista.insertAdjacentHTML("beforeend", r.pedidos.map(tarjetaPedido).join(""));
    misPedidos.vistos += r.pedidos.length;
    if (r.pedidos.length) misPedidos.ultimo = r.pedidos[r.pedidos.length - 1].id;
    mas.hidden = !r.hay_mas;
    $("mis-pedidos-estado").innerHTML = misPedidos.vistos ? ""
      : 'Todavía no tienes pedidos. <a href="/">Explorar las tiendas</a> y manda el primero por WhatsApp.';
    if (!reiniciar && misPedidos.vistos) $("mis-pedidos-estado").textContent = `Mostrando ${misPedidos.vistos} pedidos.`;
  } catch (error) {
    if (reiniciar) lista.innerHTML = "";
    $("mis-pedidos-estado").textContent = `${error.message} Vuelve a abrir Mis pedidos para intentar de nuevo.`;
  } finally {
    misPedidos.cargando = false;
    botonListo(boton);
  }
}

document.addEventListener("subseccion", event => {
  if (event.detail.grupo === "mi-cuenta" && event.detail.sub === "pedidos") cargarMisPedidos(true);
});

Object.assign(ACCIONES, {
  "mis-pedidos-mas": () => cargarMisPedidos(),
  "pedido-enviado": async el => {
    const { folio, stand } = el.dataset;
    if (leerEnvios().some(e => e.folio === folio)) return marcarEnviado(folio, stand); // también lo quita del carrito
    botonOcupado(el);
    try {
      const r = await api(`/clientes/pedidos/${encodeURIComponent(folio)}/enviado`, { method: "POST", body: { stand_id: Number(stand) } });
      const p = misPedidos.porFolio.get(folio);
      if (!p) return;
      if (r.estado !== p.estado) return cargarMisPedidos(true);
      p.tiendas.find(t => t.stand_id === Number(stand)).enviado = true;
      repintarPedido(p);
    } catch (error) {
      botonListo(el);
      avisarError(error.message);
    }
  },
  "pedido-cancelar": async el => {
    const { folio } = el.dataset;
    if (!(await confirmar({ tipo: "peligro", titulo: "¿Cancelar este pedido?",
      mensaje: "Si ya le escribiste a la tienda, avísale también por WhatsApp.", aceptar: "Cancelar pedido" }))) return;
    botonOcupado(el);
    try {
      await api(`/clientes/pedidos/${encodeURIComponent(folio)}/cancelar`, { method: "POST" });
      olvidarEnvio(folio);
      showToast("Pedido cancelado.");
    } catch (error) {
      botonListo(el);
      avisarError(error.message);
      if (error.status !== 409) return;
    }
    cargarMisPedidos(true);
  },
  "codigo-volver": () => volverDelCodigo(),
  "codigo-reenviar": async el => {
    botonOcupado(el);
    try {
      const captcha = await tokenCaptcha($("form-codigo").querySelector(".captcha"), "reenviar");
      const respuesta = await api("/clientes/codigo/reenviar", { method: "POST", body: { captcha } });
      botonListo(el);
      campoCodigo.limpiar();
      esperarReenvio(respuesta.espera ?? 60);
      estadoCodigo("Te mandamos otro código. Usa el del último correo.");
      campoCodigo.enfocar();
    } catch (error) {
      botonListo(el);
      if (error.status === 410) {
        volverDelCodigo();
        showToast(error.message, "info");
      } else {
        estadoCodigo(error.message, "error");
      }
    }
  },
  "auth-cambiar": () => modoAuth(!$("cuenta-fuera").classList.contains("is-registro"), true),
  "ver-password": el => {
    const campo = $(el.getAttribute("aria-controls"));
    const ver = campo.type === "password";
    campo.type = ver ? "text" : "password";
    el.setAttribute("aria-label", ver ? "Ocultar contraseña" : "Mostrar contraseña");
    el.innerHTML = icon(ver ? "eye-off" : "eye");
  },
  "eliminar-cuenta": async el => {
    const seguro = await confirmar({
      tipo: "peligro", titulo: "¿Eliminar tu cuenta?",
      mensaje: "Se borran tu nombre, usuario, correo y teléfono. Tus opiniones se quedan sin tu nombre. Para confirmar, te mandamos un código a tu correo.",
      aceptar: "Mandar código para eliminar", volver: "Volver"
    });
    if (!seguro) return;
    botonOcupado(el, "Mandando código");
    try {
      mostrarCodigo(await api("/clientes/eliminar", { method: "POST" }));
    } catch (error) {
      avisarError(error.message);
    } finally {
      botonListo(el);
    }
  },
  salir: async () => {
    // En un navegador compartido, quien entre después no recibe los avisos de esta cuenta
    if (!(await salirDe("cliente", "/clientes/logout"))) return;
    render(null);
    showToast("Sesión cerrada.");
  }
});

// Un enlace a #crear-cuenta desde esta misma página también abre el registro
window.addEventListener("hashchange", () => {
  if (!$("cuenta-dentro").hidden) return;
  if (location.hash === "#restablecer") abrirRestablecer();
  else if (!$("cuenta-fuera").hidden) modoAuth(location.hash === "#crear-cuenta", true);
});

document.addEventListener("DOMContentLoaded", async () => {
  prepararValidacion();
  campoCodigo = crearCampoCodigo($("codigo-campo"), { alCompletar: verificarCodigo });
  // Los mensajes de validación cambian el alto del formulario: la tarjeta lo sigue
  const observador = new ResizeObserver(() => ajustarAlto());
  observador.observe($("auth-entrar"));
  observador.observe($("auth-registro"));
  window.addEventListener("resize", ajustarAlto);
  $("form-codigo").addEventListener("submit", event => {
    event.preventDefault();
    verificarCodigo(campoCodigo.valor());
  });
  $("form-entrar").addEventListener("submit", event => enviarForm(event, {
    ruta: "/clientes/login", campos: ["identificador", "password"], captcha: "login",
    listo: s => siguientePaso(s, `Sesión iniciada: ${s.nombre}`),
    alFallar: error => { if (error.status === 401) alarmaVentanas(); }
  }));
  $("form-registro").addEventListener("submit", event => enviarForm(event, {
    ruta: "/clientes/registro", campos: ["nombre", "usuario", "correo", "pais", "telefono", "password", "confirmar", "edad"], captcha: "registro",
    listo: s => siguientePaso(s, `Cuenta creada. Te damos la bienvenida, ${s.nombre}.`)
  }));
  $("form-restablecer").addEventListener("submit", event => enviarForm(event, {
    ruta: "/clientes/restablecer", campos: ["identificador"], captcha: "restablecer",
    listo: s => mostrarCodigo(s)
  }));
  $("form-nueva").addEventListener("submit", event => enviarForm(event, {
    ruta: "/clientes/restablecer/password", campos: ["nueva", "confirmar"],
    listo: s => entrar(s, "Contraseña cambiada. Ya entraste a tu cuenta.")
  }));
  $("form-completar").addEventListener("submit", event => enviarForm(event, {
    ruta: "/clientes/completar", metodo: "PUT", campos: ["usuario", "pais", "telefono", "edad"],
    listo: s => {
      render(s);
      showToast("Datos guardados.");
    }
  }));
  $("form-password").addEventListener("submit", event => enviarForm(event, {
    ruta: "/clientes/password", metodo: "PUT", campos: ["actual", "nueva", "confirmar"],
    listo: () => {
      renovarAvisos("cliente");
      showToast("Contraseña cambiada.");
    }
  }));
  try {
    render(await api("/clientes/sesion"));
  } catch (error) {
    render(null);
  }
});
