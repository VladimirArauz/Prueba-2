/**
 * NECUTLA — Necutools: administración de tiendas, catálogo, ofertas, promociones y usuarios.
 * El servidor revisa cada permiso; aquí solo se ocultan las secciones que el rol no puede usar.
 */

const MAX_IMAGE_BYTES = 1024 * 1024;
const NOMBRES_ICONOS = {
  "store": "Tienda", "shirt": "Ropa", "cpu": "Tecnología", "candy": "Dulces", "megaphone": "Propaganda",
  "pencil-ruler": "Papelería", "gift": "Regalos", "shapes": "Figuras", "wrench": "Reparaciones",
  "smartphone": "Celulares", "headphones": "Audífonos", "cake": "Pasteles", "cookie": "Galletas", "coffee": "Café",
  "book-open": "Libros", "palette": "Arte", "scissors": "Manualidades", "sparkles": "Belleza", "heart": "Detalles",
  "party-popper": "Fiestas"
};
const NOMBRE_TIPO_OFERTA = { porcentaje: "Descuento", precio_especial: "Precio especial", dos_por_uno: "2x1" };
const NOMBRE_CLASE_OFERTA = { semanal: "Semanal", temporada: "De temporada", remate: "Remate" };
const NOMBRE_ESTADO = { por_confirmar: "Por confirmar", en_proceso: "En proceso", pagado: "Entregado y pagado", cancelado: "Cancelado" };
// Pestañas de Pedidos (plan 2026-12-21-pedidos-por-etapas-y-entrega-acordada): salen del avance de cada artículo
const NOMBRE_ETAPA = { nuevos: "Nuevo", preparacion: "En preparación", listos: "Listo para entregar", entregados: "Entregado y pagado", cancelados: "Cancelado", archivados: "Archivado" };
const ETAPAS_ACTIVAS = ["nuevos", "preparacion", "listos"];
const TITULOS_PANEL = {
  resumen: "Resumen", pedidos: "Pedidos", tiendas: "Tiendas", productos: "Productos y servicios",
  ofertas: "Ofertas de la tienda", resenas: "Opiniones", promociones: "Promociones generales",
  paquetes: "Paquetes", codigos: "Códigos de descuento", usuarios: "Usuarios", bitacora: "Bitácora", cuenta: "Mi cuenta"
};

const NOMBRE_TABLA = {
  tiendas: "Tienda", subcategorias: "Subcategoría", productos: "Producto", ofertas: "Oferta", opiniones: "Opinión",
  promociones: "Promoción", paquetes: "Paquete", codigos: "Código", usuarios: "Usuario", pedidos: "Pedido", pedido_items: "Pedido", sesiones: "Sesión",
  producto_colores: "Color", producto_fotos: "Foto de producto", producto_color_fotos: "Foto de color"
};

const st = {
  sesion: null,
  panel: "resumen",
  resumen: null,
  pedidos: { pedidos: [], pagina: 1, paginas: 1, total: 0, pendientes: 0, etapas: {} },
  pedidosEtapa: "nuevos",
  pedidosEtapaElegida: false,
  conseguir: null,
  pedidosFolio: "",
  pedidosPagina: 1,
  editorPedido: null,
  bitacora: { registros: [], pagina: 1, paginas: 1, total: 0 },
  bitacoraUsuario: "",
  bitacoraPagina: 1,
  iconos: [],
  tiendas: [],
  productos: [],
  ofertas: [],
  resenas: [],
  promos: [],
  paquetes: [],
  codigos: [],
  clasePromo: "promos", // qué muestra el panel compartido: "promos" o "paquetes"
  usuarios: [],
  productoSucio: false,
  carrusel: "base",
  editando: { tienda: null, producto: null, color: null, oferta: null, resena: null, promo: null, codigo: null, usuario: null }
};

const $ = id => document.getElementById(id);
const esDueno = () => st.sesion && st.sesion.rol === "dueno";
const tiendaPorId = id => st.tiendas.find(t => t.id === Number(id));

// ================= Utilidades de formularios =================
function campo(form, nombre) {
  return form.elements[nombre];
}

function marcados(form, nombre) {
  return [...form.querySelectorAll(`input[name="${nombre}"]:checked`)].map(i => i.value);
}

async function leerImagen(input) {
  const archivo = input.files[0];
  if (!archivo) return undefined;
  if (!/^image\/(png|jpeg|webp|gif)$/.test(archivo.type) || archivo.size > MAX_IMAGE_BYTES) {
    throw new Error("Usa una imagen PNG, JPG, WEBP o GIF de hasta 1 MB.");
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("No se pudo leer la imagen. Elige otra."));
    reader.readAsDataURL(archivo);
  });
}

// ================= Caja para subir fotos (plan 2026-12-04-ficha-menus-y-subir-fotos) =================
// Envuelve un <input type="file"> (mismo id y name) en una caja para arrastrar o elegir, con vista previa,
// avance, error, "Cambiar foto" y "Quitar". Con opciones.quitar (la casilla quitar_imagen), "Quitar" sobre
// la foto guardada la marca para borrarla al guardar.
const TIPOS_IMAGEN = /^image\/(png|jpeg|webp|gif)$/;

function pesoLegible(bytes) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// El mensaje dice qué pasó y cómo arreglarlo
function problemaDeImagen(archivo) {
  if (!TIPOS_IMAGEN.test(archivo.type)) return `"${archivo.name}" no es una foto. Elige un PNG, JPG, WebP o GIF.`;
  if (archivo.size > MAX_IMAGE_BYTES) return `"${archivo.name}" pesa ${pesoLegible(archivo.size)}. Elige una de hasta 1 MB o redúcela antes de subirla.`;
  return "";
}

function crearZonaFoto(input, opciones = {}) {
  const varias = input.multiple;
  const caja = document.createElement("div");
  caja.className = "zona-foto";
  caja.dataset.estado = "vacia";
  input.classList.add("zona-foto-input");
  input.before(caja);
  caja.innerHTML = `
    <div class="zona-foto-vacia">
      ${icon("image-up", "zona-foto-icono")}
      <p><strong>Arrastra ${varias ? "las fotos" : "la foto"} aquí</strong> o ${varias ? "elígelas" : "elígela"} de tu equipo</p>
      <p class="form-hint">PNG, JPG, WebP o GIF, hasta 1 MB${varias ? " cada una" : ""}.</p>
      <span class="btn secondary btn-sm" aria-hidden="true">${varias ? "Elegir fotos" : "Elegir foto"}</span>
    </div>
    <div class="zona-foto-arrastra">${icon("image-up", "zona-foto-icono")}<p><strong>Suelta ${varias ? "las fotos" : "la foto"} para agregarla${varias ? "s" : ""}</strong></p></div>
    <div class="zona-foto-lista">
      <img class="zona-foto-previa" alt="">
      <div class="zona-foto-datos">
        <p class="zona-foto-estado"></p>
        <p class="zona-foto-nombre form-hint"></p>
        <div class="zona-foto-barra" role="progressbar" aria-label="Avance de la subida" aria-valuemin="0" aria-valuemax="100" hidden><span></span></div>
        <div class="zona-foto-acciones">
          <button type="button" class="btn secondary btn-sm" data-zona="cambiar">${varias ? "Cambiar fotos" : "Cambiar foto"}</button>
          <button type="button" class="btn danger btn-sm" data-zona="quitar">${icon("x")}Quitar</button>
          <button type="button" class="btn secondary btn-sm" data-zona="cancelar" hidden>Cancelar</button>
        </div>
      </div>
    </div>
    <div class="zona-foto-error">
      <p class="zona-foto-mensaje" role="alert"></p>
      <span class="btn secondary btn-sm" aria-hidden="true">Elegir otra foto</span>
    </div>`;
  caja.prepend(input);
  const previa = caja.querySelector(".zona-foto-previa");
  const estadoTexto = caja.querySelector(".zona-foto-estado");
  const nombre = caja.querySelector(".zona-foto-nombre");
  const barra = caja.querySelector(".zona-foto-barra");
  const botonQuitar = caja.querySelector('[data-zona="quitar"]');
  const botonCambiar = caja.querySelector('[data-zona="cambiar"]');
  const botonCancelar = caja.querySelector('[data-zona="cancelar"]');
  let url = null; // vista previa de lo elegido (data: URL: la CSP no permite blob:)
  let turno = 0;
  let actual = null; // la foto ya guardada (al editar)
  let peticion = null;
  let fondoEstado = "vacia";

  const poner = estado => {
    caja.dataset.estado = estado;
    if (estado !== "arrastra") fondoEstado = estado;
  };
  const soltarUrl = () => { url = null; turno++; };
  const mostrarFoto = (src, texto, detalle, conQuitar) => {
    if (src) previa.src = src; else previa.removeAttribute("src");
    estadoTexto.innerHTML = texto;
    nombre.textContent = detalle;
    botonQuitar.hidden = !conQuitar;
    botonCambiar.hidden = false;
    botonCancelar.hidden = true;
    barra.hidden = true;
    poner("lista");
  };

  function vacia(aviso = "") {
    soltarUrl();
    poner("vacia");
    caja.querySelector(".zona-foto-vacia .form-hint").textContent = aviso || `PNG, JPG, WebP o GIF, hasta 1 MB${varias ? " cada una" : ""}.`;
  }

  function mostrarActual() {
    if (actual) mostrarFoto(actual, "Foto actual", "Se conserva si no eliges otra.", Boolean(opciones.quitar));
    else vacia();
  }

  function revisar() {
    if (opciones.quitar) opciones.quitar.checked = false;
    const archivos = [...input.files];
    if (!archivos.length) return mostrarActual();
    const malo = archivos.map(problemaDeImagen).find(Boolean);
    if (malo) {
      input.value = "";
      caja.querySelector(".zona-foto-mensaje").innerHTML = `${icon("circle-alert")}<span>${escapeHTML(malo)}</span>`;
      poner("error");
      return;
    }
    soltarUrl();
    const mio = turno;
    url = "pendiente";
    const lector = new FileReader();
    lector.onload = () => { if (mio === turno) { url = lector.result; previa.src = url; } };
    lector.readAsDataURL(archivos[0]);
    const detalle = archivos.length > 1
      ? `${archivos.length} fotos · ${pesoLegible(archivos.reduce((n, a) => n + a.size, 0))}`
      : `${archivos[0].name} · ${pesoLegible(archivos[0].size)}`;
    mostrarFoto("", `${icon("check")}${archivos.length > 1 ? `${archivos.length} fotos listas` : "Foto lista"}`,
      `${detalle}. ${opciones.alGuardar || (varias ? "Se suben al guardar." : "Se sube al guardar.")}`, true);
  }

  input.addEventListener("change", revisar);
  caja.addEventListener("click", event => {
    const accion = event.target.closest("[data-zona]")?.dataset.zona;
    if (accion === "cancelar") { if (peticion) peticion.abort(); return; }
    if (accion === "quitar") {
      input.value = "";
      if (url) {
        // Quitar una foto recién elegida regresa a la guardada (si hay)
        soltarUrl();
        mostrarActual();
      } else if (actual && opciones.quitar) {
        opciones.quitar.checked = true;
        opciones.quitar.dispatchEvent(new Event("change", { bubbles: true }));
        vacia("La foto actual se quitará al guardar. Elige otra si quieres reemplazarla.");
      }
      showToast("Foto quitada");
      return;
    }
    if (accion === "cambiar" || (!accion && caja.dataset.estado !== "lista" && event.target !== input)) {
      if (caja.dataset.estado === "subiendo") return;
      input.click();
    }
  });
  // La caja completa se abre con el teclado (el input recibe el foco)
  input.addEventListener("keydown", event => {
    if (event.key === "Enter") { event.preventDefault(); input.click(); }
  });
  ["dragenter", "dragover"].forEach(tipo => caja.addEventListener(tipo, event => {
    if (caja.dataset.estado === "subiendo") return;
    event.preventDefault();
    caja.dataset.estado = "arrastra";
  }));
  caja.addEventListener("dragleave", event => {
    if (!caja.contains(event.relatedTarget) && caja.dataset.estado === "arrastra") caja.dataset.estado = fondoEstado;
  });
  caja.addEventListener("drop", event => {
    event.preventDefault();
    caja.dataset.estado = fondoEstado;
    const archivos = [...(event.dataTransfer?.files || [])];
    if (!archivos.length) return;
    const datos = new DataTransfer();
    (varias ? archivos : archivos.slice(0, 1)).forEach(a => datos.items.add(a));
    input.files = datos.files;
    // Como si se hubiera elegido: así el formulario también sabe que hay cambios sin guardar
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  input.form?.addEventListener("reset", () => { actual = null; queueMicrotask(vacia); });

  const zona = {
    // La foto guardada que se ve al editar (null si no tiene)
    actual(src) { actual = src && !/\.svg(\?|$)/.test(src) ? src : null; input.value = ""; if (opciones.quitar) opciones.quitar.checked = false; mostrarActual(); },
    limpiar() { actual = null; input.value = ""; vacia(); },
    // Avance de la subida: texto como "Subiendo la foto" y porcentaje
    subiendo(texto, porcentaje) {
      poner("subiendo");
      barra.hidden = false;
      barra.setAttribute("aria-valuenow", String(porcentaje));
      barra.firstElementChild.style.width = `${porcentaje}%`;
      estadoTexto.textContent = `${texto}: ${porcentaje} %`;
      botonCambiar.hidden = true;
      botonQuitar.hidden = true;
      botonCancelar.hidden = false;
    },
    peticion(xhr) { peticion = xhr; },
    terminar() { peticion = null; barra.hidden = true; botonCancelar.hidden = true; if (caja.dataset.estado === "subiendo") revisar(); }
  };
  input.zona = zona;
  return zona;
}

// Sube con avance si hay foto nueva; si no, como siempre
async function guardarConFoto(input, ruta, opciones) {
  const zona = input.zona;
  if (!zona || !opciones.body.imagen) return api(ruta, opciones);
  try {
    return await apiConAvance(ruta, opciones, {
      alEmpezar: xhr => zona.peticion(xhr),
      alAvanzar: n => zona.subiendo("Subiendo la foto", n)
    });
  } finally {
    zona.terminar();
  }
}

function modoEdicion(form, nombreForm, editando, titulo, tituloEdicion) {
  form.querySelectorAll("[data-solo-edicion]").forEach(el => { el.hidden = !editando; });
  const cancelar = document.querySelector(`[data-action="cancelar"][data-form="${nombreForm}"]`);
  if (cancelar) cancelar.hidden = !editando;
  const encabezado = $(`form-${nombreForm}-title`);
  if (encabezado) encabezado.textContent = editando ? tituloEdicion : titulo;
}

function opcionesTiendas(seleccion, { todas = false } = {}) {
  return (todas ? `<option value="">Todas mis tiendas</option>` : "") +
    st.tiendas.map(t => `<option value="${t.id}"${Number(seleccion) === t.id ? " selected" : ""}>${escapeHTML(t.nombre)}</option>`).join("");
}

function opcionesSubcategorias(standId, seleccion, vacio = "Sin subcategoría") {
  const tienda = tiendaPorId(standId);
  const subs = tienda ? tienda.subcategorias : [];
  return `<option value="">${vacio}</option>` +
    subs.map(s => `<option value="${s.id}"${Number(seleccion) === s.id ? " selected" : ""}>${escapeHTML(s.nombre)}</option>`).join("");
}

function estadoBadge(activo, si = "Visible", no = "Oculto") {
  return `<span class="status-badge${activo ? "" : " is-off"}">${activo ? si : no}</span>`;
}

function botonesFila(tipo, id, nombre, { borrar = true } = {}) {
  return `
    <button type="button" class="btn secondary btn-sm btn-icon" data-action="editar" data-tipo="${tipo}" data-id="${id}" aria-label="Editar ${escapeHTML(nombre)}" title="Editar">${icon("pencil")}</button>
    ${borrar ? `<button type="button" class="btn danger btn-sm btn-icon" data-action="borrar" data-tipo="${tipo}" data-id="${id}" aria-label="Eliminar ${escapeHTML(nombre)}" title="Eliminar">${icon("trash-2")}</button>` : ""}`;
}

function filaVacia(columnas, mensaje) {
  return `<tr><td colspan="${columnas}" class="cell-empty">${escapeHTML(mensaje)}</td></tr>`;
}

function manejarError(error) {
  // Cancelar una subida no es un error: solo se avisa
  if (error.cancelada) return void showToast(error.message, "info");
  if (error.status === 401) {
    st.sesion = null;
    renderAcceso();
  }
  avisarError(error.message);
}

// Envía un formulario con su botón ocupado ("Guardando…") mientras espera
async function enviar(form, accion, boton = form.querySelector('[type="submit"]')) {
  botonOcupado(boton);
  try {
    await accion();
  } catch (error) {
    manejarError(error);
  } finally {
    botonListo(boton);
  }
}

// ================= Sesión =================
function renderAcceso() {
  const dentro = Boolean(st.sesion);
  $("admin-auth").hidden = dentro;
  $("admin-workspace").hidden = !dentro;
  if (!dentro) return;
  const rol = esDueno() ? "Dueño" : "Encargado";
  const tiendas = !esDueno() && st.tiendas.length ? ` · ${st.tiendas.map(t => t.nombre).join(", ")}` : "";
  $("admin-user").innerHTML = `${icon("user")}<span>Hola, ${escapeHTML(st.sesion.usuario)} · ${rol}${escapeHTML(tiendas)}</span>`;
  document.querySelectorAll("[data-solo-dueno]").forEach(el => { el.hidden = !esDueno(); });
  $("tienda-card").hidden = !esDueno() && !st.editando.tienda;
  $("sub-btn-tienda").hidden = !esDueno() && !st.editando.tienda;
  $("tiendas-intro").textContent = esDueno()
    ? "Crea tiendas nuevas para vender algo distinto, ocúltalas o cambia su orden en el directorio."
    : "Estas son las tiendas que tienes a tu cargo.";
}

async function iniciarSesion(event) {
  event.preventDefault();
  const form = event.currentTarget;
  await enviar(form, async () => {
    const r = await api("/auth/login", {
      method: "POST",
      body: { identificador: $("admin-login-user").value, password: $("admin-login-password").value }
    });
    form.reset();
    if (r.segundoPaso) {
      mostrarCodigo(true);
      return;
    }
    await cargarTodo();
    showToast(`Sesión iniciada: ${st.sesion.usuario}`);
  });
}

// Segundo paso del login: el código de la app de autenticación
function mostrarCodigo(visible) {
  $("admin-login-form").hidden = visible;
  $("admin-codigo-form").hidden = !visible;
  $(visible ? "admin-codigo" : "admin-login-user").focus();
}

async function enviarCodigo(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const boton = form.querySelector('[type="submit"]');
  botonOcupado(boton);
  try {
    await api("/auth/login/codigo", { method: "POST", body: { codigo: $("admin-codigo").value } });
    form.reset();
    mostrarCodigo(false);
    await cargarTodo();
    showToast(`Sesión iniciada: ${st.sesion.usuario}`);
  } catch (error) {
    avisarError(error.message);
    // Si el primer paso venció, se vuelve a pedir usuario y contraseña
    const sesion = await api("/auth/sesion").catch(() => ({}));
    if (!sesion.segundoPaso) mostrarCodigo(false);
  } finally {
    botonListo(boton);
  }
}

async function cerrarSesion() {
  if (!(await salirDe("admin", "/auth/logout"))) return;
  st.sesion = null;
  renderAcceso();
  showToast("Sesión cerrada.");
}

function mostrarPanel(panel) {
  st.panel = panel;
  // Promociones y Paquetes son el mismo panel con otros textos
  if (panel === "promociones" || panel === "paquetes") elegirClasePromo(panel === "paquetes" ? "paquetes" : "promos");
  const seccion = panel === "paquetes" ? "promociones" : panel;
  document.querySelectorAll(".admin-panel").forEach(sec => { sec.hidden = sec.id !== `panel-${seccion}`; });
  document.querySelectorAll('#admin-tabs [data-action="panel"]').forEach(btn => {
    const activo = btn.dataset.panel === panel;
    btn.setAttribute("aria-pressed", String(activo));
    // En celular el menú es una fila con scroll: la sección elegida queda a la vista
    if (activo) btn.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  $("dash-titulo").textContent = TITULOS_PANEL[panel];
  $("dash-filtros").hidden = panel !== "resumen" && panel !== "pedidos";
  // Las gráficas se dibujan con el panel visible para que tomen su tamaño real
  if (panel === "resumen" && st.resumen) renderGraficas();
  if (panel === "bitacora") cargarBitacora();
  if (panel === "cuenta" && esDueno()) cargarSistema();
}

// Versiones del servidor (solo dueños): PHP y MariaDB que atienden la página, no las de la terminal
async function cargarSistema() {
  try {
    const s = await api("/admin/sistema");
    const filas = [
      `PHP ${s.php}: ${s.phpAlDia ? "al día" : `falta actualizar a ${s.phpMinimo} o más nuevo`}`,
      `MariaDB ${s.mariadb}`,
      `Contraseñas: ${s.argon2 ? "Argon2id" : "bcrypt"}`,
      `Captcha: ${s.captcha ? "activo" : "apagado"}`,
      `Progreso de subidas de PHP: ${s.subidaProgreso ? "encendido (debería estar apagado)" : "apagado"}`,
      `Errores en pantalla: ${s.errores ? "encendidos (deberían estar apagados)" : "apagados"}`
    ];
    $("sistema-lista").innerHTML = filas.map(texto => `<li>${escapeHTML(texto)}</li>`).join("");
  } catch (error) {
    manejarError(error);
  }
}

// ================= Carga de datos =================
async function cargarTodo() {
  try {
    const sesion = await api("/auth/sesion");
    st.sesion = sesion.autenticado ? await api("/admin/yo") : null;
    if (!st.sesion && sesion.segundoPaso) mostrarCodigo(true);
  } catch (error) {
    st.sesion = null;
  }
  if (!st.sesion) {
    renderAcceso();
    return;
  }
  renderAcceso();
  render2fa();
  renovarAvisos("admin");
  pintarEsqueletosDash();
  try {
    const [iconos, tiendas, productos, ofertas, resenas, codigos, resumen, pedidos] = await Promise.all([
      api("/admin/iconos"), api("/admin/tiendas"), api("/admin/productos"), api("/admin/ofertas"), api("/admin/resenas"),
      api("/admin/codigos"), api(rutaResumen()), api(rutaPedidos())
    ]);
    Object.assign(st, { iconos, tiendas, productos, ofertas, resenas, codigos, resumen, pedidos });
    await elegirEtapaInicial();
    if (esDueno()) {
      [st.promos, st.paquetes, st.usuarios] = await Promise.all([api("/admin/promociones"), api("/admin/paquetes"), api("/admin/usuarios")]);
    }
  } catch (error) {
    $("resumen-kpis").innerHTML = "";
    $("pedidos-tbody").innerHTML = "";
    manejarError(error);
    return;
  }
  renderTodo();
}

// El resumen se recarga siempre: sus pendientes dependen de productos, ofertas y opiniones
async function recargar(...que) {
  const rutas = { tiendas: "/admin/tiendas", productos: "/admin/productos", ofertas: "/admin/ofertas", resenas: "/admin/resenas",
    promos: "/admin/promociones", paquetes: "/admin/paquetes", codigos: "/admin/codigos", usuarios: "/admin/usuarios", resumen: rutaResumen(), pedidos: rutaPedidos() };
  if (!que.includes("resumen")) que.push("resumen");
  const datos = await Promise.all(que.map(clave => api(rutas[clave])));
  que.forEach((clave, i) => { st[clave] = datos[i]; });
  renderTodo();
}

function renderTodo({ animar = false } = {}) {
  renderAcceso();
  renderFiltrosDash();
  renderResumen({ animar });
  renderPedidos();
  renderContadores();
  renderTiendas();
  renderSubcategorias();
  renderProductos();
  renderOfertas();
  renderResenas();
  renderCodigos();
  if (esDueno()) {
    renderPromos();
    renderUsuarios();
  }
}

// ================= Resumen (dashboard) =================
function rutaResumen() {
  const tienda = $("dash-tienda").value || "todas";
  return `/admin/resumen?dias=${encodeURIComponent($("dash-periodo").value)}&tienda=${encodeURIComponent(tienda)}`;
}

function rutaPedidos() {
  const params = new URLSearchParams({ pagina: st.pedidosPagina });
  if ($("dash-tienda").value) params.set("tienda", $("dash-tienda").value);
  // Con el folio del mensaje se busca en todas las pestañas
  if (st.pedidosFolio) params.set("folio", st.pedidosFolio);
  else params.set("etapa", st.pedidosEtapa);
  return `/admin/pedidos?${params}`;
}

function renderFiltrosDash() {
  const select = $("dash-tienda");
  const actual = select.value;
  select.innerHTML = `<option value="">${esDueno() ? "Todas las tiendas" : "Todas mis tiendas"}</option>`
    + st.tiendas.map(t => `<option value="${t.id}">${escapeHTML(t.nombre)}</option>`).join("");
  select.value = st.tiendas.some(t => String(t.id) === actual) ? actual : "";
}

// Pedidos pendientes y opiniones sin responder en el menú
function renderContadores() {
  const pendientes = st.pedidos.pendientes;
  const sinResponder = st.resenas.filter(r => r.visible && !r.respuesta).length;
  [["nav-pedidos", pendientes], ["nav-resenas", sinResponder]].forEach(([id, n]) => {
    $(id).textContent = n > 99 ? "99+" : String(n);
    $(id).classList.toggle("is-cero", !n);
  });
}

function fechaCorta(iso) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

function fechaPedido(iso) {
  return new Date(iso).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function estadoPedido(estado) {
  return `<span class="status-badge is-${estado}">${NOMBRE_ESTADO[estado]}</span>`;
}

// En la lista, la pestaña del pedido; "Por confirmar" se queda con su nombre
function etapaPedido(p) {
  if (p.estado === "por_confirmar" || !NOMBRE_ETAPA[p.etapa]) return estadoPedido(p.estado);
  return `<span class="status-badge is-${p.etapa}">${NOMBRE_ETAPA[p.etapa]}</span>`;
}

function tiendaPedido(p) {
  return p.stand_id ? (p.tienda || "Tienda borrada") : `Paquete: ${p.paquete || "promoción borrada"}`;
}

// "12% más que los 30 días anteriores"
function textoCambio(indicador, dias) {
  const periodo = `los ${dias} días anteriores`;
  if (indicador.cambio === null) return `<div class="kpi-cambio"><span>Sin datos de ${periodo}</span></div>`;
  if (indicador.cambio === 0) return `<div class="kpi-cambio"><span>Igual que ${periodo}</span></div>`;
  const sube = indicador.cambio > 0;
  return `<div class="kpi-cambio ${sube ? "is-sube" : "is-baja"}">${icon(sube ? "trending-up" : "trending-down")}
    <span><strong>${Math.abs(indicador.cambio)}%</strong> ${sube ? "más" : "menos"} que ${periodo}</span></div>`;
}

function kpi(titulo, icono, valor, pie) {
  return `
    <div class="kpi">
      <div class="kpi-head"><span>${titulo}</span><span class="kpi-ico">${icon(icono)}</span></div>
      <div class="kpi-valor">${valor}</div>
      ${pie}
    </div>`;
}

function renderResumen({ animar = false } = {}) {
  const r = st.resumen;
  if (!r) return;
  const i = r.indicadores;
  const cal = i.calificacion;
  $("resumen-kpis").innerHTML = [
    kpi("Pedidos", "receipt", i.pedidos.valor, textoCambio(i.pedidos, r.dias)),
    kpi("Ventas confirmadas", "chart-column", pesos(i.ventas.valor), textoCambio(i.ventas, r.dias)),
    kpi("Ticket promedio", "shopping-cart", pesos(i.ticket.valor), textoCambio(i.ticket, r.dias)),
    kpi("Calificación promedio", "star", cal.valor ? `${cal.valor} de 5` : `<span class="kpi-sin-dato">Sin opiniones</span>`,
      `<div class="kpi-cambio"><span>${cal.nuevas === 1 ? "1 opinión nueva" : `${cal.nuevas} opiniones nuevas`} en el periodo</span></div>`)
  ].join("");

  const totalEtapas = r.por_etapa.reduce((suma, e) => suma + e.pedidos, 0);
  $("leyenda-estados").innerHTML = totalEtapas ? r.por_etapa.map(e => `
    <li><span class="punto is-${e.etapa}" aria-hidden="true"></span>${NOMBRE_ETAPA[e.etapa]}<strong>${e.pedidos}</strong></li>`).join("") : "";

  $("resumen-productos").innerHTML = r.productos.length ? r.productos.map((p, n) => `
    <li>
      <span class="dash-lista-num">${n + 1}</span>
      <span class="dash-lista-nombre">${escapeHTML(p.nombre)}</span>
      <span class="dash-lista-dato"><strong>${p.piezas} ${p.piezas === 1 ? "pieza" : "piezas"}</strong>${money(p.total)}</span>
    </li>`).join("") : `<li class="dash-vacio">Cuando lleguen pedidos, aquí verás lo que más se pide.</li>`;

  $("resumen-recientes").innerHTML = r.recientes.length ? r.recientes.map(p => `
    <tr>
      <td><div class="cell-title">Pedido ${p.id}</div><div class="cell-sub">${escapeHTML(fechaPedido(p.creado_en))}</div></td>
      <td>${escapeHTML(tiendaPedido(p))}</td>
      <td class="cell-price">${money(p.total)}</td>
      <td>${etapaPedido(p)}</td>
    </tr>`).join("") : filaVacia(4, "Aún no hay pedidos. Comparte el enlace de tu tienda para recibir los primeros.");

  const t = r.por_hacer;
  const tareas = [
    [t.pedidos_pendientes, "pedidos", "pedido pendiente", "pedidos pendientes"],
    [t.opiniones_sin_responder, "resenas", "opinión sin responder", "opiniones sin responder"],
    [t.sin_foto, "productos", "producto con imagen de ejemplo", "productos con imagen de ejemplo"],
    [t.texto_ejemplo, "productos", "producto con texto de ejemplo", "productos con texto de ejemplo"],
    [t.ofertas_por_vencer, "ofertas", "oferta que vence esta semana", "ofertas que vencen esta semana"]
  ].filter(([n]) => n > 0);
  $("resumen-tareas").innerHTML = tareas.length ? tareas.map(([n, panel, uno, varios]) => `
    <li><button type="button" class="btn secondary" data-action="panel" data-panel="${panel}">
      <span><span class="dash-tarea-num">${n}</span> ${n === 1 ? uno : varios}</span>${icon("chevron-right")}
    </button></li>`).join("") : `<li class="dash-vacio">${icon("circle-check")} Todo al día en tus tiendas.</li>`;

  if (st.panel === "resumen") renderGraficas({ animar });
}

// Solo se animan cuando el usuario cambia de tienda o de periodo (plans/CLAUDE.md: movimiento como respuesta)
function renderGraficas({ animar = false } = {}) {
  const r = st.resumen;
  const vacio = mensaje => `<p class="dash-vacio">${mensaje}</p>`;
  const totalPedidos = r.serie.reduce((suma, d) => suma + d.pedidos, 0);

  if (totalPedidos) {
    graficaLinea($("grafica-dias"), {
      titulo: `Pedidos y ventas confirmadas por día, del ${fechaCorta(r.desde)} al ${fechaCorta(r.hasta)}`,
      etiquetas: r.serie.map(d => fechaCorta(d.fecha)),
      pedidos: r.serie.map(d => d.pedidos),
      ventas: r.serie.map(d => d.ventas)
    }, { animar });
  } else {
    $("grafica-dias").innerHTML = vacio("Aún no hay pedidos en este periodo. Comparte el enlace de tu tienda para recibir los primeros.");
  }

  if (r.por_etapa.some(e => e.pedidos)) {
    graficaDona($("grafica-estados"), {
      titulo: "Pedidos del periodo por etapa",
      etiquetas: r.por_etapa.map(e => NOMBRE_ETAPA[e.etapa]),
      valores: r.por_etapa.map(e => e.pedidos),
      colores: ["hoja", "senal", "tinta-2", "tinta", "linea", "gis"]
    }, { animar });
  } else {
    $("grafica-estados").innerHTML = vacio("Sin pedidos en el periodo.");
  }

  if (r.por_tienda.length) {
    graficaBarras($("grafica-tiendas"), {
      titulo: "Pedidos del periodo por tienda",
      etiquetas: r.por_tienda.map(t => t.nombre),
      valores: r.por_tienda.map(t => t.pedidos),
      nombre: "Pedidos"
    }, { animar });
  } else {
    $("grafica-tiendas").innerHTML = vacio("Cuando lleguen pedidos, aquí verás qué tienda vende más.");
  }
}

// Indicadores y tabla de pedidos con esqueletos mientras llega el resumen (plan 2026-10-29)
function pintarEsqueletosDash() {
  pintarEsqueletos($("resumen-kpis"), 4, "kpi");
  pintarEsqueletos($("pedidos-tbody"), 5, "tabla", 5);
}

async function cambiarFiltrosDash() {
  st.pedidosPagina = 1;
  pintarEsqueletosDash();
  try {
    [st.resumen, st.pedidos] = await Promise.all([api(rutaResumen()), api(rutaPedidos())]);
    if (st.conseguir) await cargarPorConseguir();
  } catch (error) {
    // Se vuelve a pintar lo que ya había para quitar los esqueletos
    renderResumen();
    renderPedidos();
    return manejarError(error);
  }
  renderResumen({ animar: true });
  renderPedidos();
  renderContadores();
}

// ================= Pedidos =================
function renderPedidos() {
  const etapas = st.pedidos.etapas || {};
  document.querySelectorAll('#pedidos-estados [data-action="pedidos-etapa"]').forEach(btn => {
    btn.setAttribute("aria-pressed", String(!st.pedidosFolio && btn.dataset.etapa === st.pedidosEtapa));
    btn.querySelector(".tab-num").textContent = String(etapas[btn.dataset.etapa] || 0);
  });
  const { pedidos, pagina, paginas, total } = st.pedidos;
  $("pedidos-folio").innerHTML = st.pedidosFolio ? `
    <div class="notice">${icon("receipt")}<div>
      <span>${pedidos.length ? `Este es el pedido NK-${escapeHTML(st.pedidosFolio)} del mensaje de WhatsApp.` : `El pedido NK-${escapeHTML(st.pedidosFolio)} no está en tus tiendas. Si el cliente lo acaba de enviar, vuelve a cargar la página en un momento; también puede ser de una tienda que no manejas.`}</span>
      <div class="wa-more"><button type="button" class="btn secondary btn-sm" data-action="pedidos-sin-folio">Ver todos los pedidos</button></div>
    </div></div>` : "";
  $("pedidos-tbody").innerHTML = st.pedidosFolio && !pedidos.length ? "" : pedidos.length ? pedidos.map(p => `
    <tr>
      <td>
        <div class="cell-title">Pedido ${p.id}</div>
        ${p.folio ? `<div class="cell-sub">NK-${escapeHTML(p.folio)}</div>` : ""}
        <div class="cell-sub">${escapeHTML(fechaPedido(p.creado_en))}</div>
        <div class="cell-sub">${escapeHTML(tiendaPedido(p))}</div>
        ${p.atrasado_dias ? `<div class="pedido-nota pedido-atrasado">${icon("clock")}Lleva ${p.atrasado_dias} días sin avanzar</div>` : ""}
      </td>
      <td>${escapeHTML(p.cliente || "Sin cuenta")}</td>
      <td><ul class="pedido-items">${p.items.map(i => `<li>${i.cantidad} × ${escapeHTML(i.nombre)}${contenidoPaquete(i)}${p.estado === "en_proceso" || p.estado === "por_confirmar" ? avisoStock(i) : ""}${avanceLinea(p, i)}</li>`).join("")}</ul></td>
      <td class="cell-price">${money(p.total)}<div class="cell-sub">${p.piezas} ${p.piezas === 1 ? "pieza" : "piezas"}</div>${p.codigo ? `<div class="cell-sub">Código ${escapeHTML(p.codigo)}: −${money(p.descuento)}</div>` : ""}</td>
      <td>${etapaPedido(p)}${avancePedido(p)}${p.nota ? `<div class="pedido-nota">${escapeHTML(p.nota)}</div>` : ""}</td>
      <td class="col-actions"><div class="pedido-acciones">${accionesPedido(p)}</div></td>
    </tr>`).join("") : filaVacia(6, VACIO_ETAPA[st.pedidosEtapa] || "No hay pedidos aquí.");
  $("pedidos-paginas").innerHTML = paginas > 1 ? `
    <button type="button" class="btn secondary btn-sm" data-action="pedidos-pagina" data-pagina="${pagina - 1}" ${pagina <= 1 ? "disabled" : ""}>${icon("arrow-left")}Anteriores</button>
    <span>Página ${pagina} de ${paginas} · ${total} pedidos</span>
    <button type="button" class="btn secondary btn-sm" data-action="pedidos-pagina" data-pagina="${pagina + 1}" ${pagina >= paginas ? "disabled" : ""}>Siguientes${icon("chevron-right")}</button>` : "";
  renderPorConseguir();
}

const VACIO_ETAPA = {
  nuevos: "No hay pedidos nuevos. Cuando un cliente envíe su carrito por WhatsApp, aparecerá aquí.",
  preparacion: "No hay pedidos en preparación. Toca \u201cEmpecé\u201d en un artículo cuando lo mandes a hacer o vayas a comprarlo.",
  listos: "No hay pedidos listos para entregar.",
  entregados: "Aún no hay pedidos entregados.",
  cancelados: "No hay pedidos cancelados.",
  archivados: "No hay pedidos archivados. Los entregados y cancelados que quites de tu lista aparecen aquí."
};

function quitarFolio() {
  if (!st.pedidosFolio) return;
  st.pedidosFolio = "";
  history.replaceState(null, "", "/necutools.html?seccion=pedidos");
}

// Solo con la primera carga: Nuevos o, si está vacía, la primera pestaña activa con pedidos
async function elegirEtapaInicial() {
  if (st.pedidosEtapaElegida || st.pedidosFolio) return;
  st.pedidosEtapaElegida = true;
  if (st.pedidos.pedidos.length) return;
  const otra = ETAPAS_ACTIVAS.find(e => (st.pedidos.etapas || {})[e]);
  if (otra && otra !== st.pedidosEtapa) {
    st.pedidosEtapa = otra;
    st.pedidos = await api(rutaPedidos());
  }
}

async function cargarPedidos() {
  try {
    st.pedidos = await api(rutaPedidos());
    await elegirEtapaInicial();
  } catch (error) {
    return manejarError(error);
  }
  renderPedidos();
  renderContadores();
}

// Debajo de cada artículo de un pedido en proceso: si alcanza el stock o falta elegir un color
function avisoStock(i) {
  const aviso = texto => `<div class="pedido-nota">${escapeHTML(texto)}</div>`;
  if (i.tipo === "paquete") {
    const sinColor = (i.contenido || []).filter(c => c.colores.length && !c.color_id).map(c => c.nombre);
    return sinColor.length ? aviso(`Falta elegir el color de: ${sinColor.join(", ")}`) : "";
  }
  if (i.id === null) return aviso("Este producto ya no existe");
  if (i.falta_color) return aviso("Falta elegir el color");
  if (i.stock === null) return aviso("Sin stock capturado");
  if (i.stock < i.cantidad) return aviso(i.stock ? `Solo hay ${i.stock} en stock` : "Agotado");
  return "";
}

// Lo que lleva cada paquete, con el color que eligió el cliente
function contenidoPaquete(i) {
  if (i.tipo !== "paquete" || !i.contenido) return "";
  return `<div class="cell-sub">${i.contenido.map(c => {
    const color = c.color_id && c.colores.find(x => x.id === c.color_id);
    return `${c.cantidad} × ${escapeHTML(c.nombre)}${color ? ` (${escapeHTML(color.nombre)})` : ""}`;
  }).join(", ")}</div>`;
}
// Debajo de cada artículo de un pedido en proceso: cuántas piezas tienes y, si lo manejas, los botones
function avanceLinea(p, i) {
  if (p.estado !== "en_proceso" || i.tipo !== "producto" || !p.stand_id) return "";
  const cant = i.cantidad, listas = i.listas || 0, prep = i.en_preparacion || 0;
  const texto = listas === cant ? "Ya lo tienes" : listas || prep ? `${listas} de ${cant} ${cant === 1 ? "lista" : "listas"}${prep ? ` · ${prep} en preparación` : ""}` : "Sin empezar";
  if (!p.puede_avanzar) return `<div class="pedido-nota">${texto}</div>`;
  const boton = (clase, txt, icono, nPrep, nListas) =>
    `<button type="button" class="btn ${clase} btn-sm" data-action="pedido-avance" data-id="${p.id}" data-linea="${i.linea}" data-prep="${nPrep}" data-listas="${nListas}">${icono ? icon(icono) : ""}${txt}</button>`;
  const botones = [
    cant - listas - prep > 0 ? boton("secondary", "Empecé", "clock", cant - listas, listas) : "",
    listas < cant ? boton("secondary", "Ya lo tengo", "check", 0, cant) : "",
    listas || prep ? boton("ghost", "Deshacer", "", 0, 0) : ""
  ].join("");
  const tengo = cant > 1 ? `<label class="pedido-tengo">Tengo
      <select data-avance-select data-id="${p.id}" data-linea="${i.linea}" data-prep="${prep}" aria-label="Piezas listas de ${escapeHTML(i.nombre)}">
        ${Array.from({ length: cant + 1 }, (_, n) => `<option value="${n}"${n === listas ? " selected" : ""}>${n}</option>`).join("")}
      </select> de ${cant}</label>` : "";
  return `<div class="pedido-avance-linea"><span class="pedido-nota">${texto}</span><div class="pedido-avance-botones">${botones}${tengo}</div></div>`;
}

// Debajo del estado: si el cliente dice que lo envió y, en los paquetes, cómo va cada tienda
function avancePedido(p) {
  if (p.estado !== "por_confirmar" && p.estado !== "en_proceso") return "";
  if (p.stand_id) {
    return p.estado === "por_confirmar" && p.tiendas[0] && p.tiendas[0].enviado_en ? `<div class="pedido-nota">El cliente dice que lo envió</div>` : "";
  }
  return p.tiendas.map(t => `<div class="pedido-nota">${escapeHTML(t.nombre)}: ${t.listo_en ? "su parte está lista" : t.preparando_en ? "está preparando su parte"
    : t.recibido_en ? "le llegó el WhatsApp" : t.enviado_en ? "falta confirmar (el cliente dice que lo envió)" : "falta confirmar"}</div>`).join("");
}

// Confirmar y el avance de un paquete son por tienda; un dueño maneja todas y las ve por su nombre
function botonesTienda(p, accion, texto, prefijo, faltan, clase, { deshacer = false, icono = "check" } = {}) {
  return faltan.map(t => `<button type="button" class="btn ${clase} btn-sm" data-action="pedido-tienda" data-paso="${accion}" data-id="${p.id}" data-stand="${t.stand_id}"${deshacer ? ' data-deshacer="1"' : ""}>${icono ? icon(icono) : ""}${
    escapeHTML(p.tiendas.length > 1 ? `${prefijo} ${t.nombre}` : texto)}</button>`).join("");
}

// Botones de la parte de cada tienda en un paquete (las que maneja quien está en Necutools)
function partesPaquete(p) {
  if (p.stand_id || (p.estado !== "en_proceso" && p.estado !== "por_confirmar")) return "";
  const mias = p.tiendas.filter(t => t.mia && t.recibido_en);
  return botonesTienda(p, "preparando", "Empecé mi parte", "Empecé:", mias.filter(t => !t.preparando_en && !t.listo_en), "secondary", { icono: "clock" })
    + botonesTienda(p, "listo", "Mi parte está lista", "Lista:", mias.filter(t => !t.listo_en), "secondary")
    + botonesTienda(p, "preparando", "Deshacer mi parte", "Deshacer:", mias.filter(t => t.preparando_en || t.listo_en), "ghost", { deshacer: true, icono: "" });
}

function todoListo(p) {
  return p.stand_id ? p.items.length > 0 && p.items.every(i => (i.listas || 0) >= i.cantidad) : p.tiendas.length > 0 && p.tiendas.every(t => t.listo_en);
}

// Un solo botón principal por pedido: "Me llegó el WhatsApp" mientras está por confirmar; en proceso, "Todo el pedido
// está listo" y, cuando ya está listo, "Entregado y pagado"
function accionesPedido(p) {
  const boton = (estado, clase, texto, icono = "") =>
    `<button type="button" class="btn ${clase} btn-sm" data-action="pedido-estado" data-id="${p.id}" data-estado="${estado}">${icono ? icon(icono) : ""}${texto}</button>`;
  const nota = `<button type="button" class="btn secondary btn-sm btn-icon" data-action="pedido-nota" data-id="${p.id}" aria-label="Agregar nota al pedido ${p.id}" title="Agregar nota">${icon("pencil")}</button>`;
  const archivar = p.archivado_en
    ? `<button type="button" class="btn secondary btn-sm" data-action="pedido-archivar" data-id="${p.id}" data-regresar="1">Regresar a mi lista</button>`
    : p.puede_archivar ? `<button type="button" class="btn secondary btn-sm" data-action="pedido-archivar" data-id="${p.id}">Quitar de mi lista</button>` : "";
  const mias = p.tiendas.filter(t => t.mia);
  if (p.estado === "por_confirmar") {
    const faltan = mias.filter(t => !t.recibido_en);
    return botonesTienda(p, "recibido", "Me llegó el WhatsApp", "Llegó a", faltan.slice(0, 1), "") + botonesTienda(p, "recibido", "Me llegó el WhatsApp", "Llegó a", faltan.slice(1), "secondary")
      + partesPaquete(p)
      + (p.puede_cobrar ? `${p.stand_id ? boton("pagado", "secondary", "Entregado y pagado") : ""}${boton("cancelado", "danger", "Cancelar pedido")}${nota}` : "");
  }
  if (p.estado === "en_proceso") {
    const listo = todoListo(p);
    const todo = p.puede_avanzar && !listo
      ? `<button type="button" class="btn btn-sm" data-action="pedido-avance" data-id="${p.id}" data-todo="listo">${icon("check")}Todo el pedido está listo</button>` : "";
    const partes = partesPaquete(p);
    if (!p.puede_cobrar) return todo + partes || `<span class="cell-sub">Lo cobra un dueño</span>`;
    return `${todo}${partes}${boton("pagado", listo || !todo ? "" : "secondary", "Entregado y pagado", listo ? "check" : "")}
      <button type="button" class="btn secondary btn-sm" data-action="pedido-editar" data-id="${p.id}">${icon("clipboard-list")}Editar pedido</button>
      ${boton("cancelado", "danger", "Cancelar pedido")}${nota}`;
  }
  if (p.archivado_en) return `${archivar}${nota}`;
  if (p.estado === "pagado") return `${p.puede_cobrar ? `${boton("en_proceso", "secondary", "Regresar a en proceso", "arrow-left")}${boton("cancelado", "danger", "Cancelar pedido")}` : ""}${archivar}${p.puede_cobrar ? nota : ""}`;
  return `${p.puede_cobrar ? boton("en_proceso", "secondary", "Reabrir pedido", "arrow-left") : ""}${archivar}${p.puede_cobrar ? nota : ""}`;
}

async function pasoTienda(boton) {
  const { id, stand, paso } = boton.dataset;
  const deshacer = boton.dataset.deshacer === "1";
  botonOcupado(boton);
  try {
    const r = await api(`/admin/pedidos/${id}/${paso}`, { method: "POST", body: { stand_id: Number(stand), ...(deshacer ? { deshacer: true } : {}) } });
    await recargar("pedidos");
    if (deshacer) showToast("Tu parte regresó a sin empezar.");
    else if (paso === "preparando") showToast(`Pedido ${id}: anotado que empezaste tu parte.`);
    else if (paso === "listo") showToast(r.faltan ? "Anotado. Faltan las otras tiendas." : "Listas todas las partes del paquete. Le avisamos al cliente.");
    else showToast(r.faltan ? "Anotado. Falta que confirmen las otras tiendas." : `Pedido ${id} en proceso. Le avisamos al cliente.`);
  } catch (error) {
    botonListo(boton);
    manejarError(error);
  }
}

// Avance por artículo: un botón ("Empecé", "Ya lo tengo", "Deshacer", "Todo el pedido está listo") o el selector "Tengo N"
async function avanzarPedido(id, body, boton) {
  const antes = st.pedidos.pedidos.find(p => p.id === id);
  if (boton) botonOcupado(boton);
  try {
    const r = await api(`/admin/pedidos/${id}/avance`, { method: "PUT", body });
    await recargar("pedidos");
    if (st.conseguir) await cargarPorConseguir();
    showToast(r.etapa === "listos" && antes && antes.etapa !== "listos" ? `Pedido ${id} listo para entregar. Le avisamos al cliente.`
      : r.etapa === "preparacion" && antes && antes.etapa === "nuevos" ? `Pedido ${id} en preparación` : "Avance guardado");
  } catch (error) {
    if (boton) botonListo(boton);
    manejarError(error);
  }
}

async function archivarPedido(boton) {
  const id = Number(boton.dataset.id);
  const regresar = boton.dataset.regresar === "1";
  botonOcupado(boton);
  try {
    await api(`/admin/pedidos/${id}/${regresar ? "desarchivar" : "archivar"}`, { method: "POST" });
    await recargar("pedidos");
    showToast(regresar ? `Pedido ${id} de regreso en tu lista` : `Pedido ${id} quitado de tu lista. El cliente lo sigue viendo en Mis pedidos.`);
  } catch (error) {
    botonListo(boton);
    manejarError(error);
  }
}

// ================= Por conseguir: lo que falta de los pedidos activos =================
async function cargarPorConseguir() {
  try {
    const tienda = $("dash-tienda").value;
    st.conseguir = await api(`/admin/pedidos/por-conseguir${tienda ? `?tienda=${encodeURIComponent(tienda)}` : ""}`);
  } catch (error) {
    return manejarError(error);
  }
  renderPorConseguir();
}

function renderPorConseguir() {
  const caja = $("pedidos-conseguir");
  caja.hidden = !st.conseguir;
  if (!st.conseguir) return;
  const filas = st.conseguir.productos;
  // data-etiqueta: en el celular cada fila se apila y el número lleva su nombre al lado
  const num = (n, etiqueta) => `<td class="cell-num" data-etiqueta="${etiqueta}">${n}</td>`;
  $("conseguir-tbody").innerHTML = filas.length ? filas.map(f => `
    <tr>
      <td><div class="cell-title">${escapeHTML(f.nombre)}</div><div class="cell-sub">${escapeHTML(f.tienda || "")}${f.existe ? "" : " · Ya no existe"}</div></td>
      <td class="cell-num conseguir-faltan" data-etiqueta="Sin empezar"><strong>${f.sin_empezar}</strong></td>
      ${num(f.pedidos, "Pedidos")}${num(f.piezas, "Piezas")}${num(f.listas, "Ya tienes")}${num(f.en_preparacion, "En preparación")}
      ${num(f.por_confirmar, "Por confirmar")}${num(f.stock === null ? "—" : f.stock, "En stock")}
    </tr>`).join("") : filaVacia(8, "No te falta nada por conseguir.");
}

async function guardarPedido(id, cambios, aviso) {
  try {
    await api(`/admin/pedidos/${id}`, { method: "PUT", body: cambios });
    // El stock cambia al pagar o al regresar un pedido pagado
    await recargar("pedidos", "productos");
    if (st.editorPedido && st.editorPedido.id === id) cerrarEditorPedido();
    showToast(aviso);
  } catch (error) {
    manejarError(error);
  }
}

// ================= Editar un pedido en proceso =================
// Copia de las líneas mientras se edita; solo se guarda con "Guardar cambios"
async function abrirEditorPedido(id) {
  const p = st.pedidos.pedidos.find(x => x.id === id);
  if (!p || p.estado !== "en_proceso") return;
  let articulos = [];
  if (p.stand_id) {
    try {
      articulos = await api(`/admin/pedidos/articulos?tienda=${p.stand_id}`);
    } catch (error) {
      return manejarError(error);
    }
  }
  st.editorPedido = {
    id: p.id, deTienda: Boolean(p.stand_id), articulos,
    lineas: p.items.map(i => ({
      tipo: i.tipo, id: i.id, color: i.color ? i.color.id : null, cantidad: i.cantidad, nombre: i.nombre, stock: i.stock,
      contenido: i.contenido || [],
      colores: Object.fromEntries((i.contenido || []).filter(c => c.color_id).map(c => [c.producto_id, c.color_id]))
    }))
  };
  $("pedido-editor-title").textContent = `Editar pedido ${p.id}`;
  $("pedido-editor-desc").textContent = p.stand_id
    ? `Cambia las piezas, quita artículos o agrega otros de ${p.tienda || "la tienda"}. Los precios y el total los calcula el servidor al guardar.`
    : "Cambia las piezas del paquete y elige el color de los productos que lo necesitan. Solo un dueño edita paquetes.";
  $("pedido-agregar").hidden = !p.stand_id;
  $("pedido-articulo").innerHTML = `<option value="">Elige un artículo</option>` + articulos.map(a =>
    `<option value="${a.id}">${escapeHTML(a.nombre)} · ${money(a.precio)} · ${escapeHTML(textoPiezas(a))}${a.visible ? "" : " · oculto"}</option>`).join("");
  actualizarColorArticulo();
  renderEditorPedido();
  $("pedido-editor").hidden = false;
  $("pedido-editor").scrollIntoView({ behavior: "smooth", block: "start" });
  $("pedido-editor-title").focus({ preventScroll: true });
}

function textoPiezas(a) {
  if (a.colores.length) return a.colores.map(c => `${c.nombre}: ${c.stock ?? "sin stock"}`).join(", ");
  return a.stock === null ? "sin stock capturado" : `${a.stock} en stock`;
}

function cerrarEditorPedido() {
  st.editorPedido = null;
  $("pedido-editor").hidden = true;
}

// Lo que se escribió en las piezas y los colores pasa a la copia antes de volver a pintar
function leerEditorPedido() {
  const ed = st.editorPedido;
  document.querySelectorAll("#pedido-lineas [data-linea-cantidad]").forEach(input => {
    ed.lineas[Number(input.dataset.lineaCantidad)].cantidad = Number(input.value);
  });
  document.querySelectorAll("#pedido-lineas [data-linea-color]").forEach(sel => {
    const linea = ed.lineas[Number(sel.dataset.lineaColor)];
    if (sel.value) linea.colores[sel.dataset.producto] = Number(sel.value);
    else delete linea.colores[sel.dataset.producto];
  });
}

function renderEditorPedido() {
  const ed = st.editorPedido;
  $("pedido-lineas").innerHTML = ed.lineas.length ? ed.lineas.map((l, n) => `
    <li class="sub-row pedido-linea">
      <div>
        <div class="cell-title">${escapeHTML(l.nombre)}</div>
        ${l.tipo === "producto" && l.stock !== null && l.stock !== undefined ? `<div class="cell-sub">${l.stock} en stock</div>` : ""}
        ${l.contenido.filter(c => c.colores.length).map(c => `
          <div class="form-group pedido-color">
            <label for="pedido-color-${n}-${c.producto_id}">Color de ${escapeHTML(c.nombre)}</label>
            <select id="pedido-color-${n}-${c.producto_id}" data-linea-color="${n}" data-producto="${c.producto_id}">
              <option value="">Elige un color</option>
              ${c.colores.map(o => `<option value="${o.id}" ${l.colores[c.producto_id] === o.id ? "selected" : ""}>${escapeHTML(o.nombre)} (${o.stock ?? "sin stock"})</option>`).join("")}
            </select>
          </div>`).join("")}
      </div>
      <div class="form-group">
        <label class="visually-hidden" for="pedido-cantidad-${n}">Piezas de ${escapeHTML(l.nombre)}</label>
        <input id="pedido-cantidad-${n}" type="number" min="1" max="30" step="1" inputmode="numeric" value="${Number(l.cantidad)}" data-linea-cantidad="${n}">
      </div>
      <span class="sub-actions">
        <button type="button" class="btn danger btn-sm btn-icon" data-action="pedido-quitar" data-linea="${n}" aria-label="Quitar ${escapeHTML(l.nombre)} del pedido" title="Quitar">${icon("trash-2")}</button>
      </span>
    </li>`).join("") : `<li class="sub-row color-row-vacia"><span class="form-hint">El pedido no tiene artículos. Agrega uno o cancela el pedido.</span></li>`;
}

function actualizarColorArticulo() {
  const ed = st.editorPedido;
  const a = ed && ed.articulos.find(x => x.id === Number($("pedido-articulo").value));
  const colores = a ? a.colores : [];
  $("pedido-articulo-color-group").hidden = !colores.length;
  $("pedido-articulo-color").innerHTML = colores.map(c =>
    `<option value="${c.id}">${escapeHTML(c.nombre)} (${c.stock ?? "sin stock"})</option>`).join("");
}

function agregarArticuloPedido() {
  const ed = st.editorPedido;
  const a = ed.articulos.find(x => x.id === Number($("pedido-articulo").value));
  if (!a) return avisarError("Elige el artículo que quieres agregar.");
  const cantidad = Number($("pedido-articulo-cantidad").value);
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 30) return avisarError("Escribe de 1 a 30 piezas.");
  leerEditorPedido();
  const color = a.colores.length ? a.colores.find(c => c.id === Number($("pedido-articulo-color").value)) : null;
  if (a.colores.length && !color) return avisarError(`Elige el color de ${a.nombre}.`);
  const previa = ed.lineas.find(l => l.tipo === "producto" && l.id === a.id && l.color === (color ? color.id : null));
  if (previa) previa.cantidad += cantidad;
  else ed.lineas.push({ tipo: "producto", id: a.id, color: color ? color.id : null, cantidad, contenido: [], colores: {},
    nombre: color ? `${a.nombre} (${color.nombre})` : a.nombre, stock: color ? color.stock : a.stock });
  $("pedido-articulo").value = "";
  $("pedido-articulo-cantidad").value = 1;
  actualizarColorArticulo();
  renderEditorPedido();
}

function quitarLineaPedido(n) {
  leerEditorPedido();
  st.editorPedido.lineas.splice(n, 1);
  renderEditorPedido();
}

async function guardarEditorPedido(boton) {
  const ed = st.editorPedido;
  leerEditorPedido();
  const items = ed.lineas.map(l => l.tipo === "paquete"
    ? { tipo: "paquete", id: l.id, cantidad: l.cantidad, colores: l.colores }
    : { tipo: "producto", id: l.id, cantidad: l.cantidad, ...(l.color ? { color: l.color } : {}) });
  botonOcupado(boton);
  try {
    await api(`/admin/pedidos/${ed.id}/items`, { method: "PUT", body: { items } });
    const id = ed.id;
    cerrarEditorPedido();
    await recargar("pedidos");
    showToast(`Pedido actualizado: ${id}`);
  } catch (error) {
    manejarError(error);
  } finally {
    botonListo(boton);
  }
}

async function notaPedido(id) {
  const pedido = st.pedidos.pedidos.find(p => p.id === id);
  if (!pedido) return;
  const nota = await pedirTexto({
    titulo: `Nota del pedido ${id}`,
    mensaje: "El cliente la ve en Mis pedidos y le llega un aviso si los activó. Déjala vacía para quitarla.",
    etiqueta: "Nota",
    valor: pedido.nota || "",
    max: 200,
    aceptar: "Guardar nota"
  });
  if (nota === null) return;
  guardarPedido(id, { nota: nota.slice(0, 200) }, nota.trim() ? `Nota guardada en el pedido ${id}` : `Nota quitada del pedido ${id}`);
}

// ================= Tiendas =================
function renderTiendas() {
  const form = $("form-tienda");
  $("tienda-icono").innerHTML = st.iconos.map(n => `<option value="${n}">${escapeHTML(NOMBRES_ICONOS[n] || n)}</option>`).join("");
  if (st.editando.tienda) campo(form, "icono").value = st.editando.tienda.icono;

  $("tiendas-tbody").innerHTML = st.tiendas.length ? st.tiendas.map(t => `
    <tr>
      <td><div class="cell-title">${icon(t.icono)} ${escapeHTML(t.nombre)}</div><div class="cell-sub">${escapeHTML(t.whatsapp.length ? `${t.whatsapp.length} número(s) de WhatsApp` : "Usa los números generales")}</div></td>
      <td><a href="/t/${escapeHTML(t.slug)}">/t/${escapeHTML(t.slug)}</a></td>
      <td>${estadoBadge(t.visible, "Visible", "Oculta")}</td>
      <td>${Number(t.productos)}</td>
      <td class="col-actions">${botonesFila("tienda", t.id, t.nombre, { borrar: esDueno() })}</td>
    </tr>`).join("") : filaVacia(5, esDueno() ? "Todavía no hay tiendas. Crea la primera abajo." : "No tienes tiendas asignadas. Pídele a un dueño que te asigne una.");

  // Selects de tienda en todos los formularios
  const selects = [["sub-tienda", false], ["prod-tienda", false], ["prod-filtro", true], ["oferta-tienda", false], ["oferta-filtro", true], ["resena-filtro", true]];
  for (const [id, todas] of selects) {
    const select = $(id);
    const actual = select.value;
    select.innerHTML = opcionesTiendas(actual, { todas });
    if (actual && [...select.options].some(o => o.value === actual)) select.value = actual;
  }
}

function editarTienda(id) {
  const t = tiendaPorId(id);
  if (!t) return;
  const form = $("form-tienda");
  st.editando.tienda = t;
  campo(form, "nombre").value = t.nombre;
  campo(form, "slug").value = t.slug;
  campo(form, "descripcion").value = t.descripcion;
  campo(form, "icono").value = t.icono;
  campo(form, "whatsapp").value = t.whatsapp.join(", ");
  campo(form, "orden").value = t.orden;
  campo(form, "visible").checked = t.visible;
  campo(form, "imagen").zona?.actual(t.tiene_portada ? t.imagen_url : null);
  modoEdicion(form, "tienda", true, "Crear tienda", `Editar tienda: ${t.nombre}`);
  $("tienda-card").hidden = false;
  $("sub-btn-tienda").hidden = false;
  $("sub-btn-tienda").textContent = "Editar tienda";
  mostrarSubseccion("tiendas", "editor");
  window.scrollTo(0, 0);
}

function cancelarTienda() {
  st.editando.tienda = null;
  const form = $("form-tienda");
  form.reset();
  modoEdicion(form, "tienda", false, "Crear tienda", "");
  renderAcceso();
  $("sub-btn-tienda").textContent = "Crear tienda";
  mostrarSubseccion("tiendas", "lista");
}

async function guardarTienda(event) {
  event.preventDefault();
  const form = event.currentTarget;
  await enviar(form, async () => {
    const body = {
      nombre: campo(form, "nombre").value,
      slug: campo(form, "slug").value,
      descripcion: campo(form, "descripcion").value,
      icono: campo(form, "icono").value,
      whatsapp: campo(form, "whatsapp").value,
      orden: campo(form, "orden").value,
      visible: campo(form, "visible").checked,
      quitar_imagen: campo(form, "quitar_imagen").checked,
      imagen: await leerImagen(campo(form, "imagen"))
    };
    const editando = st.editando.tienda;
    const guardada = editando
      ? await guardarConFoto(campo(form, "imagen"), `/admin/tiendas/${editando.id}`, { method: "PUT", body })
      : await guardarConFoto(campo(form, "imagen"), "/admin/tiendas", { method: "POST", body });
    cancelarTienda();
    await recargar("tiendas");
    showToast(`${editando ? "Tienda actualizada" : "Tienda creada"}: ${guardada.nombre}`);
  });
}

async function borrarTienda(id) {
  const t = tiendaPorId(id);
  if (!t || !(await confirmar({ tipo: "peligro", titulo: `¿Eliminar la tienda "${t.nombre}"?`,
    mensaje: "Solo se puede si ya no tiene productos. No se puede deshacer.", aceptar: "Eliminar tienda" }))) return;
  try {
    await api(`/admin/tiendas/${t.id}`, { method: "DELETE" });
    await recargar("tiendas");
    showToast(`Tienda eliminada: ${t.nombre}`);
  } catch (error) {
    manejarError(error);
  }
}

// ================= Subcategorías =================
function renderSubcategorias() {
  const tienda = tiendaPorId($("sub-tienda").value) || st.tiendas[0];
  const lista = $("sub-list");
  $("form-subcategoria").hidden = !tienda;
  if (!tienda) {
    lista.innerHTML = "";
    return;
  }
  lista.innerHTML = tienda.subcategorias.length ? tienda.subcategorias.map(s => `
    <li>
      <div class="sub-row">
        <div class="form-group"><label class="visually-hidden" for="sub-n-${s.id}">Nombre</label><input id="sub-n-${s.id}" value="${escapeHTML(s.nombre)}" maxlength="60"></div>
        <div class="form-group"><label class="visually-hidden" for="sub-o-${s.id}">Orden</label><input id="sub-o-${s.id}" type="number" min="0" max="9999" value="${Number(s.orden)}" title="Orden"></div>
        <div class="sub-actions">
          <button type="button" class="btn secondary btn-sm" data-action="sub-guardar" data-id="${s.id}">Guardar</button>
          <button type="button" class="btn danger btn-sm btn-icon" data-action="sub-borrar" data-id="${s.id}" aria-label="Eliminar ${escapeHTML(s.nombre)}" title="Eliminar">${icon("trash-2")}</button>
        </div>
      </div>
    </li>`).join("") : `<li><div class="sub-row"><span class="form-hint">Esta tienda todavía no tiene subcategorías.</span></div></li>`;
}

async function agregarSubcategoria(event) {
  event.preventDefault();
  const form = event.currentTarget;
  await enviar(form, async () => {
    const standId = $("sub-tienda").value;
    const sub = await api(`/admin/tiendas/${standId}/subcategorias`, {
      method: "POST", body: { nombre: campo(form, "nombre").value, orden: 0 }
    });
    form.reset();
    await recargar("tiendas");
    showToast(`Subcategoría creada: ${sub.nombre}`);
  });
}

async function guardarSubcategoria(id) {
  try {
    await api(`/admin/subcategorias/${id}`, {
      method: "PUT", body: { nombre: $(`sub-n-${id}`).value, orden: $(`sub-o-${id}`).value }
    });
    await recargar("tiendas", "productos");
    showToast("Subcategoría guardada.");
  } catch (error) {
    manejarError(error);
  }
}

async function borrarSubcategoria(id) {
  if (!(await confirmar({ tipo: "peligro", titulo: "¿Eliminar esta subcategoría?",
    mensaje: "Sus productos se quedan en la tienda, sin subcategoría.", aceptar: "Eliminar subcategoría" }))) return;
  try {
    await api(`/admin/subcategorias/${id}`, { method: "DELETE" });
    await recargar("tiendas", "productos", "ofertas");
    showToast("Subcategoría eliminada.");
  } catch (error) {
    manejarError(error);
  }
}

// ================= Productos y servicios =================
// Barra de guardar: común a los datos del producto y a sus colores y fotos
function pintarBarraProducto() {
  const sub = subseccionActiva("productos");
  const p = st.editando.producto;
  const enColores = sub === "colores";
  const sucio = st.productoSucio;
  const servicio = p && p.tipo === "servicio";
  $("producto-barra").hidden = sub === "catalogo";
  $("producto-guardar").hidden = enColores && !sucio;
  document.querySelector('[data-action="cancelar"][data-form="producto"]').hidden = !p || (enColores && !sucio);
  $("producto-volver").hidden = !enColores || sucio;
  $("producto-estado").textContent = enColores && !sucio
    ? (servicio ? "Las fotos se guardan al agregarlas" : "Los colores y las fotos se guardan al agregarlos")
    : `${p ? `Editando: ${p.nombre} · ` : ""}${sucio ? "Cambios sin guardar" : p ? "Todo guardado" : "Llena los datos y guarda"}`;
}

function marcarProducto(sucio) {
  st.productoSucio = sucio;
  pintarBarraProducto();
}

// Antes de dejar un producto con cambios sin guardar
async function puedeDejarProducto() {
  if (!st.productoSucio) return true;
  return confirmar({ tipo: "peligro", titulo: "¿Salir sin guardar?",
    mensaje: st.editando.producto && st.editando.producto.tipo === "servicio"
      ? "Los cambios que hiciste en los datos del servicio se pierden. Las fotos ya están guardadas."
      : "Los cambios que hiciste en los datos del producto se pierden. Los colores y las fotos ya están guardados.", aceptar: "Salir sin guardar" });
}

// Un campo obligatorio vacío en una subsección oculta no puede recibir el foco: primero se muestra
function guardarDesdeBarra(event) {
  const form = $("form-producto");
  if (form.checkValidity()) return;
  event.preventDefault();
  mostrarSubseccion("productos", "datos");
  form.reportValidity();
}

function actualizarFormProducto() {
  const form = $("form-producto");
  const servicio = campo(form, "tipo").value === "servicio";
  $("producto-guardar-texto").textContent = servicio ? "Guardar servicio" : "Guardar producto";
  $("prod-modo-group").hidden = !servicio;
  if (!servicio) campo(form, "precio_modo").value = "fijo";
  const cotizar = servicio && campo(form, "precio_modo").value === "cotizar";
  $("prod-precio-group").hidden = cotizar;
  campo(form, "precio").required = !cotizar;
  // Stock obligatorio en productos; si el producto tiene colores, va en cada color
  const editando = st.editando.producto && st.productos.find(x => x.id === st.editando.producto.id);
  const conColores = Boolean(editando && editando.colores.length);
  $("prod-stock-group").hidden = servicio || conColores;
  $("prod-minimo-group").hidden = servicio;
  campo(form, "stock").required = !servicio && !conColores;
}

// Piezas de un producto (o la suma de sus colores) para el catálogo
function textoStock(p) {
  if (p.tipo !== "producto") return "";
  if (p.falta_stock) return `<span class="status-badge">Falta stock</span>`;
  const piezas = p.colores.length ? p.colores.reduce((s, c) => s + (c.stock || 0), 0) : p.stock;
  const faltan = p.colores_por_resurtir.map(c => `${escapeHTML(c.nombre)}: ${c.stock}`).join(", ");
  return `${piezas ? `<div class="cell-sub">${piezas} ${piezas === 1 ? "pieza" : "piezas"}</div>` : `<span class="status-badge is-off">Agotado</span>`}
    <div class="cell-sub">Mínimo: ${p.stock_minimo}</div>
    ${faltan ? `<div class="cell-sub">Por resurtir: ${faltan}</div>` : ""}`;
}

function stockDe(p) {
  if (p.tipo !== "producto") return null;
  return p.colores.length ? p.colores.reduce((s, c) => s + (c.stock || 0), 0) : (p.stock || 0);
}

function renderProductos() {
  const form = $("form-producto");
  const sub = campo(form, "subcategoria_id");
  const actualSub = st.editando.producto ? st.editando.producto.subcategoria_id : sub.value;
  sub.innerHTML = opcionesSubcategorias(campo(form, "stand_id").value, actualSub);
  actualizarFormProducto();

  const filtro = Number($("prod-filtro").value) || null;
  const filtroStock = $("prod-stock-filtro").value;
  const lista = st.productos.filter(p => (!filtro || p.stand_id === filtro)
    && (filtroStock !== "resurtir" || p.por_resurtir)
    && (filtroStock !== "falta" || p.falta_stock)
    && (filtroStock !== "agotado" || (!p.falta_stock && stockDe(p) === 0)));
  $("productos-tbody").innerHTML = lista.length ? lista.map(p => `
    <tr>
      <td><img class="admin-thumb" src="${escapeHTML(imagenDe(p))}" alt=""></td>
      <td><div class="cell-title">${escapeHTML(p.nombre)}</div><div class="cell-sub">${p.tipo === "servicio" ? "Servicio" : "Producto"}${p.subcategoria ? ` · ${escapeHTML(p.subcategoria)}` : ""}${p.colores.length ? ` · ${p.colores.length} ${p.colores.length === 1 ? "color" : "colores"}` : ""}</div></td>
      <td>${escapeHTML(p.stand)}</td>
      <td class="cell-price">${escapeHTML(textoPrecio(p))}</td>
      <td>${estadoBadge(p.visible)}${p.disponibilidad !== "Disponible" ? ` <span class="status-badge">${escapeHTML(p.disponibilidad)}</span>` : ""}${textoStock(p)}</td>
      <td class="col-actions">${botonesFila("producto", p.id, p.nombre)}</td>
    </tr>`).join("") : filaVacia(6, filtroStock === "resurtir" ? "Nada por resurtir en esta tienda. Elige Todos en Stock para ver el catálogo completo."
    : filtroStock ? "No hay productos con ese stock en esta tienda." : "Todavía no hay productos aquí. Agrega el primero en Agregar producto.");
  renderColores();
}

// ================= Colores de un producto =================
// Solo mientras se edita un producto (no servicio): se agregan uno por uno, cada uno con su foto
function productoConColores() {
  const editando = st.editando.producto;
  if (!editando) return null;
  const p = st.productos.find(x => x.id === editando.id);
  return p && p.tipo === "producto" ? p : null;
}

// Producto o servicio que se está editando: los dos tienen carrusel (plan 2026-11-21-servicios-carrusel-y-mensaje-whatsapp)
function productoEnEdicion() {
  const editando = st.editando.producto;
  return editando ? st.productos.find(x => x.id === editando.id) || null : null;
}

// ================= Más fotos de un producto (plan 2026-11-08-carrusel-fotos-producto) =================
const MAX_FOTOS_EXTRA = 5;

// El carrusel que se está editando: el del producto base o el de un color
function destinoCarrusel(p) {
  const color = p.colores.find(c => c.id === st.carrusel);
  if (!color) {
    st.carrusel = "base";
    const servicio = p.tipo === "servicio";
    return { nombre: servicio ? "Servicio" : "Producto base", sujeto: p.nombre, principal: imagenDe(p), fotos: p.fotos, ruta: `/admin/productos/${p.id}/fotos`,
      borrar: id => `/admin/fotos/${id}`, ayuda: `La foto principal se cambia en ${servicio ? "Editar servicio" : "Editar producto"}.` };
  }
  return { nombre: color.nombre, sujeto: `${p.nombre} (${color.nombre})`, principal: color.imagen_url || imagenDe(p), fotos: color.fotos, ruta: `/admin/colores/${color.id}/fotos`,
    borrar: id => `/admin/color-fotos/${id}`, ayuda: "La foto principal se cambia al editar este color." };
}

function renderFotos() {
  const p = productoEnEdicion();
  $("fotos-card").hidden = !p;
  if (!p) return;
  const d = destinoCarrusel(p);
  const total = d.fotos.length;
  const servicio = p.tipo === "servicio";
  $("fotos-title").textContent = `Carrusel de ${p.nombre}`;
  $("fotos-intro").textContent = servicio
    ? "Las fotos del servicio pasan solas en su página y al pasar el mouse por su tarjeta."
    : "Producto base: lo primero que ve el cliente al entrar. Cada color tiene su propio carrusel, que se ve cuando el cliente elige ese color.";
  // Un servicio no tiene colores: solo hay un carrusel
  $("carrusel-destinos").hidden = servicio;
  $("carrusel-destinos").innerHTML = [{ id: "base", nombre: "Producto base" }, ...p.colores].map(o => `
    <button type="button" class="btn secondary btn-sm" data-action="carrusel-destino" data-destino="${o.id}" aria-pressed="${o.id === st.carrusel}">${escapeHTML(o.nombre)}</button>`).join("");
  $("fotos-ayuda").textContent = `Estás editando: ${d.nombre}. ${d.ayuda} Puedes agregar hasta ${MAX_FOTOS_EXTRA} fotos más.`;
  $("foto-list").innerHTML = `
    <li class="sub-row foto-row">
      <img class="admin-thumb" src="${escapeHTML(d.principal)}" alt="">
      <span class="cell-sub">Foto 1 de ${total + 1}: principal</span>
      <span class="sub-actions"></span>
    </li>` + d.fotos.map((f, i) => `
    <li class="sub-row foto-row">
      <img class="admin-thumb" src="${escapeHTML(f.imagen_url)}" alt="">
      <span class="cell-sub">Foto ${i + 2} de ${total + 1}</span>
      <span class="sub-actions">
        <button type="button" class="btn secondary btn-sm btn-icon" data-action="foto-subir" data-id="${f.id}" aria-label="Mover la foto ${i + 2} antes" title="Mover antes"${i ? "" : " disabled"}>${icon("chevron-up")}</button>
        <button type="button" class="btn secondary btn-sm btn-icon" data-action="foto-bajar" data-id="${f.id}" aria-label="Mover la foto ${i + 2} después" title="Mover después"${i < total - 1 ? "" : " disabled"}>${icon("chevron-down")}</button>
        <button type="button" class="btn danger btn-sm btn-icon" data-action="foto-borrar" data-id="${f.id}" aria-label="Eliminar la foto ${i + 2}" title="Eliminar">${icon("trash-2")}</button>
      </span>
    </li>`).join("");
  $("form-foto").hidden = total >= MAX_FOTOS_EXTRA;
}

async function guardarFoto(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const p = productoEnEdicion();
  if (!p) return;
  const input = campo(form, "imagen");
  await enviar(form, async () => {
    const d = destinoCarrusel(p);
    const elegidas = [...input.files];
    if (!elegidas.length) throw new Error("Elige las fotos que quieres agregar.");
    // Solo entran las que caben en el carrusel; las demás se avisan
    const caben = Math.max(0, MAX_FOTOS_EXTRA - d.fotos.length);
    const subir = elegidas.slice(0, caben);
    let subidas = 0;
    try {
      for (const archivo of subir) {
        const datos = new DataTransfer();
        datos.items.add(archivo);
        const imagen = await leerImagen({ files: datos.files });
        const texto = subir.length > 1 ? `Subiendo la foto ${subidas + 1} de ${subir.length}` : "Subiendo la foto";
        await apiConAvance(d.ruta, { method: "POST", body: { imagen } }, {
          alEmpezar: xhr => input.zona.peticion(xhr),
          alAvanzar: n => input.zona.subiendo(texto, n)
        });
        subidas++;
      }
    } finally {
      input.zona.terminar();
      if (subidas) await recargar("productos");
    }
    form.reset();
    const sobran = elegidas.length - subir.length;
    showToast(`${subidas === 1 ? "Foto agregada" : `${subidas} fotos agregadas`} a ${d.sujeto}${sobran ? `. No entraron ${sobran}: el carrusel lleva hasta ${MAX_FOTOS_EXTRA} fotos más` : ""}`);
  });
}

async function moverFoto(id, cambio) {
  const p = productoEnEdicion();
  if (!p) return;
  const d = destinoCarrusel(p);
  const ids = d.fotos.map(f => f.id);
  const desde = ids.indexOf(id);
  if (desde < 0 || !ids[desde + cambio]) return;
  [ids[desde], ids[desde + cambio]] = [ids[desde + cambio], ids[desde]];
  try {
    await api(`${d.ruta}/orden`, { method: "PUT", body: { ids } });
    await recargar("productos");
  } catch (error) {
    manejarError(error);
  }
}

async function borrarFoto(id) {
  const p = productoEnEdicion();
  if (!p) return;
  const d = destinoCarrusel(p);
  if (!(await confirmar({ tipo: "peligro", titulo: "¿Eliminar esta foto?",
    mensaje: `Se quita de ${d.sujeto}.`, aceptar: "Eliminar foto" }))) return;
  try {
    await api(d.borrar(id), { method: "DELETE" });
    await recargar("productos");
    showToast(`Foto eliminada de ${d.sujeto}`);
  } catch (error) {
    manejarError(error);
  }
}

function renderColores() {
  renderFotos();
  const p = productoConColores();
  const enEdicion = productoEnEdicion();
  $("colores-card").hidden = !p;
  // En un servicio la subsección solo lleva el carrusel
  $("sub-btn-colores").hidden = !enEdicion;
  $("sub-btn-colores").textContent = enEdicion && enEdicion.tipo === "servicio" ? "Fotos" : "Colores y fotos";
  if (!enEdicion && subseccionActiva("productos") === "colores") mostrarSubseccion("productos", "datos");
  if (!p) return;
  $("colores-title").textContent = `Colores de ${p.nombre}`;
  $("color-list").innerHTML = p.colores.length ? p.colores.map(c => `
    <li class="sub-row color-row">
      <img class="admin-thumb" src="${escapeHTML(c.imagen_url || imagenDe(p))}" alt="">
      <span class="color-nombre"><span class="color-muestra" data-hex="${escapeHTML(c.hex)}"></span><span class="cell-title">${escapeHTML(c.nombre)}</span></span>
      ${estadoBadge(c.disponible && c.stock > 0, "Disponible", "Agotado")}
      <span class="cell-sub">${c.stock === null ? "Falta stock" : `${c.stock} ${c.stock === 1 ? "pieza" : "piezas"}`}</span>
      <span class="sub-actions">
        <button type="button" class="btn secondary btn-sm btn-icon" data-action="color-editar" data-id="${c.id}" aria-label="Editar el color ${escapeHTML(c.nombre)}" title="Editar">${icon("pencil")}</button>
        <button type="button" class="btn danger btn-sm btn-icon" data-action="color-borrar" data-id="${c.id}" aria-label="Eliminar el color ${escapeHTML(c.nombre)}" title="Eliminar">${icon("trash-2")}</button>
      </span>
    </li>`).join("") : `<li class="sub-row color-row-vacia"><span class="form-hint">Este producto todavía no tiene colores. Agrega el primero abajo.</span></li>`;
  pintarMuestras($("color-list"));
}

function modoColor(editando) {
  $("color-submit-texto").textContent = editando ? "Guardar color" : "Agregar color";
  $("color-imagen-hint").textContent = editando ? "Déjala vacía para conservar la foto actual." : "Obligatoria para un color nuevo.";
  document.querySelector('[data-action="color-cancelar"]').hidden = !editando;
}

function editarColor(id) {
  const p = productoConColores();
  const c = p && p.colores.find(x => x.id === id);
  if (!c) return;
  st.editando.color = c;
  st.carrusel = c.id;
  renderFotos();
  const form = $("form-color");
  campo(form, "nombre").value = c.nombre;
  campo(form, "hex").value = c.hex;
  campo(form, "orden").value = c.orden;
  campo(form, "stock").value = c.stock ?? "";
  campo(form, "disponible").checked = c.disponible;
  campo(form, "imagen").zona?.actual(c.imagen_url);
  modoColor(true);
  campo(form, "nombre").focus();
}

function cancelarColor() {
  st.editando.color = null;
  const form = $("form-color");
  form.reset();
  const p = productoConColores();
  campo(form, "orden").value = p ? p.colores.length : 0;
  modoColor(false);
}

async function guardarColor(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const p = productoConColores();
  if (!p) return;
  await enviar(form, async () => {
    const body = {
      nombre: campo(form, "nombre").value,
      hex: campo(form, "hex").value,
      stock: campo(form, "stock").value,
      orden: campo(form, "orden").value,
      disponible: campo(form, "disponible").checked,
      imagen: await leerImagen(campo(form, "imagen"))
    };
    const editando = st.editando.color;
    if (!editando && !body.imagen) throw new Error("Sube la foto del producto en ese color.");
    const guardado = editando
      ? await guardarConFoto(campo(form, "imagen"), `/admin/colores/${editando.id}`, { method: "PUT", body })
      : await guardarConFoto(campo(form, "imagen"), `/admin/productos/${p.id}/colores`, { method: "POST", body });
    // Un color nuevo queda elegido para seguir con sus fotos
    if (!editando) st.carrusel = guardado.id;
    await recargar("productos");
    cancelarColor();
    if (!editando) $("fotos-card").scrollIntoView({ behavior: "smooth", block: "nearest" });
    showToast(`${editando ? "Color actualizado" : "Color agregado"}: ${guardado.nombre} · ${Number(body.stock)} en stock`);
  });
}

async function borrarColor(id) {
  const p = productoConColores();
  const c = p && p.colores.find(x => x.id === id);
  if (!c || !(await confirmar({ tipo: "peligro", titulo: `¿Eliminar el color "${c.nombre}"?`,
    mensaje: `Se quita de ${p.nombre} junto con su foto y su stock.`, aceptar: "Eliminar color" }))) return;
  try {
    await api(`/admin/colores/${c.id}`, { method: "DELETE" });
    if (st.editando.color && st.editando.color.id === c.id) cancelarColor();
    await recargar("productos");
    showToast(`Color eliminado: ${c.nombre}`);
  } catch (error) {
    manejarError(error);
  }
}

function editarProducto(id) {
  const p = st.productos.find(x => x.id === id);
  if (!p) return;
  const form = $("form-producto");
  st.editando.producto = p;
  st.carrusel = "base";
  campo(form, "stand_id").value = p.stand_id;
  campo(form, "tipo").value = p.tipo;
  campo(form, "nombre").value = p.nombre;
  campo(form, "precio_modo").value = p.precio_modo;
  campo(form, "precio").value = p.precio ?? "";
  campo(form, "disponibilidad").value = p.disponibilidad;
  campo(form, "stock").value = p.stock ?? "";
  campo(form, "stock_minimo").value = p.stock_minimo;
  campo(form, "orden").value = p.orden;
  campo(form, "descripcion").value = p.descripcion;
  campo(form, "visible").checked = p.visible;
  campo(form, "imagen").zona?.actual(p.imagen_url);
  renderProductos();
  cancelarColor();
  modoEdicion(form, "producto", true, "Agregar producto o servicio", `Editar: ${p.nombre}`);
  $("sub-btn-producto").textContent = p.tipo === "servicio" ? "Editar servicio" : "Editar producto";
  mostrarSubseccion("productos", "datos");
  marcarProducto(false);
  window.scrollTo(0, 0);
}

function cancelarProducto() {
  st.editando.producto = null;
  st.editando.color = null;
  const form = $("form-producto");
  const tienda = campo(form, "stand_id").value;
  form.reset();
  campo(form, "stand_id").value = tienda;
  modoEdicion(form, "producto", false, "Agregar producto o servicio", "");
  renderProductos();
  $("sub-btn-producto").textContent = "Agregar producto";
  mostrarSubseccion("productos", "catalogo");
  marcarProducto(false);
}

async function guardarProducto(event) {
  event.preventDefault();
  const form = event.currentTarget;
  await enviar(form, async () => {
    const body = {
      stand_id: campo(form, "stand_id").value,
      tipo: campo(form, "tipo").value,
      nombre: campo(form, "nombre").value,
      subcategoria_id: campo(form, "subcategoria_id").value,
      precio_modo: campo(form, "precio_modo").value,
      precio: campo(form, "precio").value,
      disponibilidad: campo(form, "disponibilidad").value,
      stock: campo(form, "stock").value,
      stock_minimo: campo(form, "stock_minimo").value,
      orden: campo(form, "orden").value,
      descripcion: campo(form, "descripcion").value,
      visible: campo(form, "visible").checked,
      quitar_imagen: campo(form, "quitar_imagen").checked,
      imagen: await leerImagen(campo(form, "imagen"))
    };
    const editando = st.editando.producto;
    const guardado = editando
      ? await guardarConFoto(campo(form, "imagen"), `/admin/productos/${editando.id}`, { method: "PUT", body })
      : await guardarConFoto(campo(form, "imagen"), "/admin/productos", { method: "POST", body });
    cancelarProducto();
    await recargar("productos", "tiendas");
    // El stock guardado se muestra en el aviso para que se vea si es el que se escribió
    const guardadoP = st.productos.find(x => x.id === guardado.id);
    const piezas = guardadoP && guardadoP.tipo === "producto" && !guardadoP.colores.length && guardadoP.stock !== null ? ` · ${guardadoP.stock} en stock` : "";
    // La lista abre en "Por resurtir": si no sale ahí, que no parezca que no se guardó
    const fuera = guardadoP && $("prod-stock-filtro").value === "resurtir" && !guardadoP.por_resurtir ? ". Lo ves eligiendo Todos en Stock" : "";
    showToast(`${editando ? "Actualizado" : "Guardado"}: ${guardado.nombre}${piezas}${fuera}`);
    // Un producto nuevo se queda abierto para agregarle sus colores; un servicio, para sus fotos
    if (!editando) {
      editarProducto(guardado.id);
      mostrarSubseccion("productos", "colores");
    }
  }, $("producto-guardar"));
}

async function borrarProducto(id) {
  const p = st.productos.find(x => x.id === id);
  if (!p || !(await confirmar({ tipo: "peligro", titulo: `¿Eliminar "${p.nombre}"?`,
    mensaje: "También se quita de sus ofertas, y los paquetes y promociones que lo llevan se pausan. No se puede deshacer.", aceptar: p.tipo === "servicio" ? "Eliminar servicio" : "Eliminar producto" }))) return;
  try {
    const r = await api(`/admin/productos/${p.id}`, { method: "DELETE" });
    if (st.editando.producto && st.editando.producto.id === p.id) cancelarProducto();
    await recargar("productos", "tiendas", "ofertas", "codigos", ...(esDueno() ? ["promos", "paquetes"] : []));
    const pausados = r && r.pausados ? r.pausados.length : 0;
    showToast(`Eliminado: ${p.nombre}${pausados ? `. Se ${pausados === 1 ? "pausó 1 paquete o promoción que lo llevaba" : `pausaron ${pausados} paquetes o promociones que lo llevaban`}` : ""}`);
  } catch (error) {
    manejarError(error);
  }
}

// ================= Ofertas de la tienda =================
function actualizarFormOferta() {
  const form = $("form-oferta");
  const standId = campo(form, "stand_id").value;
  const aplica = campo(form, "aplica").value;
  const tipo = campo(form, "tipo").value;
  const editando = st.editando.oferta;

  $("oferta-sub-group").hidden = aplica !== "subcategoria";
  $("oferta-prod-group").hidden = aplica !== "producto";
  const sub = campo(form, "subcategoria_id");
  const subActual = editando ? editando.subcategoria_id : sub.value;
  sub.innerHTML = opcionesSubcategorias(standId, subActual, "Elige una subcategoría");
  const prod = campo(form, "producto_id");
  const prodActual = editando ? editando.producto_id : prod.value;
  prod.innerHTML = `<option value="">Elige un producto</option>` + st.productos
    .filter(p => p.stand_id === Number(standId) && p.tipo === "producto")
    .map(p => `<option value="${p.id}"${Number(prodActual) === p.id ? " selected" : ""}>${escapeHTML(p.nombre)} (${money(p.precio)})</option>`).join("");

  // Semanal: días. Temporada: nombre y fechas. Remate: fecha límite y piezas (opcionales).
  const clase = campo(form, "clase").value;
  $("oferta-dias-group").hidden = clase !== "semanal";
  $("oferta-temporada-group").hidden = clase !== "temporada";
  $("oferta-temporada-otra-group").hidden = clase !== "temporada" || $("oferta-temporada").value !== "otra";
  $("oferta-inicio-group").hidden = clase !== "temporada";
  $("oferta-fin-group").hidden = clase === "semanal";
  $("oferta-piezas-group").hidden = clase !== "remate";
  $("oferta-fin-label").textContent = clase === "remate" ? "Fecha límite (opcional)" : "Fecha de fin";
  campo(form, "inicio").required = clase === "temporada";
  campo(form, "fin").required = clase === "temporada";
  $("oferta-temporada-otra").required = !$("oferta-temporada-otra-group").hidden;

  const valor = campo(form, "valor");
  $("oferta-valor-group").hidden = tipo === "dos_por_uno";
  if (tipo === "porcentaje") {
    $("oferta-valor-label").textContent = "Descuento (%)";
    Object.assign(valor, { min: 1, max: 90, step: 1, placeholder: "Ej. 15" });
  } else {
    $("oferta-valor-label").textContent = "Precio especial (MXN)";
    Object.assign(valor, { min: 1, max: 99999999, step: 0.5, placeholder: "Ej. 25.00" });
  }
  valor.required = tipo !== "dos_por_uno";
}

function textoAplica(o) {
  if (o.producto) return o.producto;
  if (o.subcategoria) return `Subcategoría: ${o.subcategoria}`;
  return "Toda la tienda";
}

function textoValor(o) {
  if (o.tipo === "porcentaje") return `${o.valor}% de descuento`;
  if (o.tipo === "precio_especial") return `Precio especial: ${money(o.valor)}`;
  return "2x1";
}

// "Lunes y miércoles", "Navidad: 1 de diciembre al 25 de diciembre", "Hasta que se acabe · 5 piezas"
function textoCuando(o) {
  if (o.clase === "temporada") return `${o.temporada}: ${fechaCorta(o.inicio)} al ${fechaCorta(o.fin)}`;
  if (o.clase === "remate") {
    return [o.fin ? `Hasta el ${fechaCorta(o.fin)}` : "Hasta que se acabe", o.piezas ? `${o.piezas} piezas` : ""].filter(Boolean).join(" · ");
  }
  return o.dias_texto;
}

function estadoOferta(o) {
  if (o.fin && o.fin < hoyISO()) return estadoBadge(false, "", "Vencida");
  return estadoBadge(o.activa, "Activa", "Pausada");
}

function renderOfertas() {
  actualizarFormOferta();
  const filtro = Number($("oferta-filtro").value) || null;
  const clase = $("oferta-clase-filtro").value;
  const lista = st.ofertas.filter(o => (!filtro || o.stand_id === filtro) && (!clase || o.clase === clase));
  $("ofertas-tbody").innerHTML = lista.length ? lista.map(o => `
    <tr>
      <td><div class="cell-title">${escapeHTML(o.titulo)}</div><div class="cell-sub">${escapeHTML(NOMBRE_CLASE_OFERTA[o.clase])} · ${escapeHTML(textoValor(o))}</div></td>
      <td>${escapeHTML(o.stand)}</td>
      <td>${escapeHTML(textoAplica(o))}</td>
      <td>${escapeHTML(textoCuando(o))}</td>
      <td>${estadoOferta(o)}</td>
      <td class="col-actions">${botonesFila("oferta", o.id, o.titulo)}</td>
    </tr>`).join("") : filaVacia(6, st.ofertas.length ? "No hay ofertas con ese filtro." : "Todavía no hay ofertas. Crea la primera con el formulario de arriba.");
}

function editarOferta(id) {
  const o = st.ofertas.find(x => x.id === id);
  if (!o) return;
  const form = $("form-oferta");
  st.editando.oferta = o;
  campo(form, "stand_id").value = o.stand_id;
  campo(form, "titulo").value = o.titulo;
  campo(form, "aplica").value = o.producto_id ? "producto" : o.subcategoria_id ? "subcategoria" : "tienda";
  campo(form, "tipo").value = o.tipo;
  campo(form, "clase").value = o.clase;
  const conocida = [...$("oferta-temporada").options].some(op => op.value === o.temporada);
  $("oferta-temporada").value = !o.temporada || conocida ? (o.temporada || "Navidad") : "otra";
  $("oferta-temporada-otra").value = o.temporada && !conocida ? o.temporada : "";
  campo(form, "inicio").value = o.inicio || "";
  campo(form, "fin").value = o.fin || "";
  campo(form, "piezas").value = o.piezas ?? "";
  campo(form, "valor").value = o.valor ?? "";
  campo(form, "descripcion").value = o.descripcion;
  campo(form, "activa").checked = o.activa;
  form.querySelectorAll('input[name="dias"]').forEach(c => { c.checked = o.dias.includes(Number(c.value)); });
  actualizarFormOferta();
  modoEdicion(form, "oferta", true, "Crear oferta de la tienda", `Editar oferta: ${o.titulo}`);
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

function cancelarOferta() {
  st.editando.oferta = null;
  const form = $("form-oferta");
  const tienda = campo(form, "stand_id").value;
  form.reset();
  campo(form, "stand_id").value = tienda;
  modoEdicion(form, "oferta", false, "Crear oferta de la tienda", "");
  actualizarFormOferta();
}

async function guardarOferta(event) {
  event.preventDefault();
  const form = event.currentTarget;
  await enviar(form, async () => {
    const body = {
      stand_id: campo(form, "stand_id").value,
      titulo: campo(form, "titulo").value,
      aplica: campo(form, "aplica").value,
      subcategoria_id: campo(form, "subcategoria_id").value,
      producto_id: campo(form, "producto_id").value,
      tipo: campo(form, "tipo").value,
      valor: campo(form, "valor").value,
      clase: campo(form, "clase").value,
      temporada: $("oferta-temporada").value === "otra" ? $("oferta-temporada-otra").value : $("oferta-temporada").value,
      inicio: campo(form, "inicio").value,
      fin: campo(form, "fin").value,
      piezas: campo(form, "piezas").value,
      dias: marcados(form, "dias").map(Number),
      descripcion: campo(form, "descripcion").value,
      activa: campo(form, "activa").checked
    };
    const editando = st.editando.oferta;
    const guardada = editando
      ? await api(`/admin/ofertas/${editando.id}`, { method: "PUT", body })
      : await api("/admin/ofertas", { method: "POST", body });
    cancelarOferta();
    await recargar("ofertas");
    showToast(`${editando ? "Oferta actualizada" : "Oferta creada"}: ${guardada.titulo}`);
  });
}

async function borrarOferta(id) {
  const o = st.ofertas.find(x => x.id === id);
  if (!o || !(await confirmar({ tipo: "peligro", titulo: `¿Eliminar la oferta "${o.titulo}"?`,
    mensaje: "Los precios vuelven a ser los normales.", aceptar: "Eliminar oferta" }))) return;
  try {
    await api(`/admin/ofertas/${o.id}`, { method: "DELETE" });
    if (st.editando.oferta && st.editando.oferta.id === o.id) cancelarOferta();
    await recargar("ofertas");
    showToast(`Oferta eliminada: ${o.titulo}`);
  } catch (error) {
    manejarError(error);
  }
}

// ================= Opiniones de los clientes =================
function estrellasFila(n) {
  const iconos = [1, 2, 3, 4, 5].map(i => (i <= n ? icon("star-fill", "star is-on") : icon("star", "star"))).join("");
  return `<span class="rating" role="img" aria-label="${n} de 5 estrellas">${iconos}</span>`;
}

function fechaOpinion(iso) {
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
}

function recortar(texto, max) {
  return texto.length > max ? `${texto.slice(0, max - 1)}…` : texto;
}

function renderResenas() {
  const filtro = Number($("resena-filtro").value) || null;
  const lista = st.resenas.filter(r => !filtro || r.stand_id === filtro);
  $("resenas-tbody").innerHTML = lista.length ? lista.map(r => `
    <tr>
      <td>${estrellasFila(r.calificacion)}<div class="cell-sub">${escapeHTML(recortar(r.comentario, 140))}</div></td>
      <td><div class="cell-title"><a href="/p/${Number(r.producto_id)}">${escapeHTML(r.producto)}</a></div><div class="cell-sub">${escapeHTML(r.stand)}</div></td>
      <td><div class="cell-title">${escapeHTML(r.cliente)}</div><div class="cell-sub">${escapeHTML(fechaOpinion(r.creado_en))}</div></td>
      <td>${estadoBadge(r.visible, "Visible", "Oculta")}${r.respuesta ? `<div class="cell-sub">Respondida</div>` : ""}</td>
      <td class="col-actions">
        <button type="button" class="btn secondary btn-sm btn-icon" data-action="editar" data-tipo="resena" data-id="${r.id}" aria-label="Responder la opinión de ${escapeHTML(r.cliente)}" title="Responder">${icon("message-circle")}</button>
      </td>
    </tr>`).join("") : filaVacia(5, "Todavía no hay opiniones de clientes en tus tiendas.");
}

function editarResena(id) {
  const r = st.resenas.find(x => x.id === id);
  if (!r) return;
  st.editando.resena = r;
  const form = $("form-resena");
  $("resena-detalle").innerHTML = `
    <div class="opinion-head">
      <span class="opinion-autor">${escapeHTML(r.cliente)}</span>
      ${estrellasFila(r.calificacion)}
      <span class="opinion-fecha">${escapeHTML(r.producto)} · ${escapeHTML(fechaOpinion(r.creado_en))}</span>
    </div>
    <p>${escapeHTML(r.comentario)}</p>`;
  campo(form, "respuesta").value = r.respuesta || "";
  campo(form, "visible").checked = r.visible;
  $("resena-card").hidden = false;
  $("resena-card").scrollIntoView({ behavior: "smooth", block: "start" });
  campo(form, "respuesta").focus({ preventScroll: true });
}

function cancelarResena() {
  st.editando.resena = null;
  $("form-resena").reset();
  $("resena-card").hidden = true;
}

async function guardarResena(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const r = st.editando.resena;
  if (!r) return;
  await enviar(form, async () => {
    await api(`/admin/resenas/${r.id}`, {
      method: "PUT",
      body: { respuesta: campo(form, "respuesta").value, visible: campo(form, "visible").checked }
    });
    cancelarResena();
    await recargar("resenas");
    showToast(`Opinión de ${r.cliente} guardada`);
  });
}

// ================= Promociones generales =================
function hoyISO() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
}

// Textos y ruta de cada uso del panel compartido. Los paquetes son productos que se venden juntos, con o sin fechas.
const CLASES_PROMO = {
  promos: {
    ruta: "/admin/promociones", crear: "Crear promoción de temporada", editar: "Editar promoción", guardar: "Guardar promoción", nombre: "Título", lista: "Promociones registradas",
    columna: "Promoción", ejemplo: "Ej. Día de Muertos: playera + dulces", solo: "Solo en Promociones", vacia: "Todavía no hay promociones. Crea la primera con el formulario de arriba.",
    intro: "Productos juntos a un precio especial por una temporada (Día de Muertos, Navidad, Buen Fin). Al pedirla, se manda un WhatsApp a cada tienda incluida.",
    creada: "Promoción creada", editada: "Promoción actualizada", borrada: "Promoción eliminada", borrar: "Eliminar promoción", pregunta: "la promoción", donde: "Promociones"
  },
  paquetes: {
    ruta: "/admin/paquetes", crear: "Crear paquete", editar: "Editar paquete", guardar: "Guardar paquete", nombre: "Nombre del paquete", lista: "Paquetes registrados",
    columna: "Paquete", ejemplo: "Ej. Cable USB-C + gomitas", solo: "Solo en Paquetes", vacia: "Todavía no hay paquetes. Crea el primero con el formulario de arriba.",
    intro: "Junta de 2 a 10 productos, de una o varias tiendas, con un precio propio. Si un producto tiene colores, el cliente los elige. Al pedirlo, se manda un WhatsApp a cada tienda incluida.",
    creada: "Paquete creado", editada: "Paquete actualizado", borrada: "Paquete eliminado", borrar: "Eliminar paquete", pregunta: "el paquete", donde: "Paquetes"
  }
};
const clasePromo = () => CLASES_PROMO[st.clasePromo];

function elegirClasePromo(clase) {
  const cambia = st.clasePromo !== clase;
  st.clasePromo = clase;
  const c = clasePromo();
  const opcional = clase === "paquetes" ? " (opcional)" : "";
  $("promo-intro").textContent = c.intro;
  $("promo-titulo-label").textContent = c.nombre;
  $("promo-titulo").placeholder = c.ejemplo;
  $("promo-inicio-label").textContent = `Empieza${opcional}`;
  $("promo-fin-label").textContent = `Termina${opcional}`;
  $("promo-inicio").required = $("promo-fin").required = clase !== "paquetes";
  $("promo-guardar").textContent = c.guardar;
  $("promos-lista-title").textContent = c.lista;
  $("promos-col").textContent = c.columna;
  if (cambia || !$("form-promo-title").dataset.lista) cancelarPromo();
  $("form-promo-title").dataset.lista = "1";
  if (st.sesion && esDueno() && st.tiendas.length) renderPromos();
}

// Suma a precio normal, ahorro y avisos que conviene ver antes de guardar
function pintarCuentasPromo() {
  const filas = [...document.querySelectorAll("#promo-items .pack-row")].map(f => ({
    p: st.productos.find(x => x.id === Number(f.querySelector('[data-item="producto"]').value)), n: Number(f.querySelector('[data-item="cantidad"]').value) || 1
  })).filter(x => x.p);
  const suma = filas.reduce((t, { p, n }) => t + (p.precio_modo === "fijo" ? p.precio * n : 0), 0);
  const precio = Number($("promo-precio").value);
  const tiendas = [...new Set(filas.map(x => x.p.stand_id))].map(tiendaPorId).filter(Boolean);
  const avisos = [];
  tiendas.filter(t => !(t.whatsapp || []).length).forEach(t => avisos.push(`${t.nombre} no tiene números de WhatsApp propios: captúralos en Tiendas.`));
  if (precio > 0 && suma > 0 && precio >= suma) avisos.push("El precio no es menor que comprarlos por separado.");
  const ocultos = filas.filter(x => !x.p.visible).map(x => x.p.nombre);
  if (ocultos.length) avisos.push(`No se podrá pedir mientras esté oculto: ${ocultos.join(", ")}.`);
  $("promo-cuentas").innerHTML = filas.length ? `
    <p class="promo-suma">Por separado cuestan <strong>${money(suma)}</strong>${precio > 0 && precio < suma ? `. El cliente ahorra <strong>${money(suma - precio)}</strong>` : ""}.</p>
    ${avisos.map(a => `<p class="campo-estado">${icon("circle-alert")}${escapeHTML(a)}</p>`).join("")}` : "";
}

function filaItemPaquete(item = {}) {
  const opciones = st.tiendas.map(t => {
    const productos = st.productos.filter(p => p.stand_id === t.id && p.tipo === "producto");
    if (!productos.length) return "";
    return `<optgroup label="${escapeHTML(t.nombre)}">${productos.map(p =>
      `<option value="${p.id}"${item.producto_id === p.id ? " selected" : ""}>${escapeHTML(p.nombre)} (${money(p.precio)})</option>`).join("")}</optgroup>`;
  }).join("");
  const n = ++filaItemPaquete.n; // único aunque se quiten filas
  return `
    <div class="pack-row">
      <div class="form-group"><label class="visually-hidden" for="pack-p-${n}">Producto</label><select id="pack-p-${n}" data-item="producto" required><option value="">Elige un producto</option>${opciones}</select></div>
      <div class="form-group"><label class="visually-hidden" for="pack-c-${n}">Cantidad</label><input id="pack-c-${n}" data-item="cantidad" type="number" min="1" max="99" value="${Number(item.cantidad) || 1}" title="Cantidad"></div>
      <button type="button" class="btn danger btn-sm btn-icon" data-action="promo-item-quitar" aria-label="Quitar producto del paquete" title="Quitar">${icon("x")}</button>
    </div>`;
}

filaItemPaquete.n = 0;
const filasIniciales = () => filaItemPaquete() + (st.clasePromo === "paquetes" ? filaItemPaquete() : "");

function estadoPromo(p) {
  const hoy = hoyISO();
  if (!p.activa) return estadoBadge(false, "", "Pausada");
  if (p.fin && p.fin < hoy) return estadoBadge(false, "", "Terminó");
  if (p.inicio && p.inicio > hoy) return `<span class="status-badge">Programada</span>`;
  return estadoBadge(true, "Vigente");
}

function textoFechas({ inicio, fin }) {
  if (!inicio && !fin) return "Sin fechas";
  if (!fin) return `Desde el ${fechaCorta(inicio)}`;
  return inicio ? `${fechaCorta(inicio)} al ${fechaCorta(fin)}` : `Hasta el ${fechaCorta(fin)}`;
}

function renderPromos() {
  const c = clasePromo();
  const lista = st[st.clasePromo];
  $("promos-tbody").innerHTML = lista.length ? lista.map(p => `
    <tr>
      <td><div class="cell-title">${escapeHTML(p.titulo)}</div><div class="cell-sub">${p.destacada ? "Destacado en la portada" : c.solo}</div></td>
      <td>${escapeHTML(textoFechas(p))}</td>
      <td class="cell-price">${money(p.precio)}</td>
      <td>${p.items.map(i => `${i.cantidad} × ${escapeHTML(i.nombre)} <span class="cell-sub">(${escapeHTML(i.stand)})</span>`).join("<br>")}</td>
      <td>${estadoPromo(p)}</td>
      <td class="col-actions">${botonesFila("promo", p.id, p.titulo)}</td>
    </tr>`).join("") : filaVacia(6, c.vacia);
  const items = $("promo-items");
  if (!items.querySelector("option[value]:not([value=''])")) items.innerHTML = filasIniciales();
  pintarCuentasPromo();
}

function editarPromo(id) {
  const p = st[st.clasePromo].find(x => x.id === id);
  if (!p) return;
  const form = $("form-promo");
  st.editando.promo = p;
  campo(form, "titulo").value = p.titulo;
  campo(form, "precio").value = p.precio;
  campo(form, "inicio").value = p.inicio || "";
  campo(form, "fin").value = p.fin || "";
  campo(form, "descripcion").value = p.descripcion;
  campo(form, "destacada").checked = p.destacada;
  campo(form, "activa").checked = p.activa;
  campo(form, "imagen").zona?.actual(p.imagen_url);
  $("promo-items").innerHTML = "";
  p.items.forEach(item => $("promo-items").insertAdjacentHTML("beforeend", filaItemPaquete(item)));
  pintarCuentasPromo();
  modoEdicion(form, "promo", true, clasePromo().crear, `${clasePromo().editar}: ${p.titulo}`);
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

function cancelarPromo() {
  st.editando.promo = null;
  const form = $("form-promo");
  form.reset();
  campo(form, "inicio").value = st.clasePromo === "paquetes" ? "" : hoyISO();
  $("promo-items").innerHTML = filasIniciales();
  pintarCuentasPromo();
  modoEdicion(form, "promo", false, clasePromo().crear, "");
}

async function guardarPromo(event) {
  event.preventDefault();
  const form = event.currentTarget;
  await enviar(form, async () => {
    const items = [...document.querySelectorAll("#promo-items .pack-row")].map(fila => ({
      producto_id: Number(fila.querySelector('[data-item="producto"]').value),
      cantidad: Number(fila.querySelector('[data-item="cantidad"]').value)
    })).filter(i => i.producto_id);
    const body = {
      titulo: campo(form, "titulo").value,
      precio: campo(form, "precio").value,
      inicio: campo(form, "inicio").value,
      fin: campo(form, "fin").value,
      descripcion: campo(form, "descripcion").value,
      destacada: campo(form, "destacada").checked,
      activa: campo(form, "activa").checked,
      quitar_imagen: campo(form, "quitar_imagen").checked,
      imagen: await leerImagen(campo(form, "imagen")),
      items
    };
    const editando = st.editando.promo;
    const c = clasePromo();
    const clase = st.clasePromo;
    const guardada = editando
      ? await guardarConFoto(campo(form, "imagen"), `${c.ruta}/${editando.id}`, { method: "PUT", body })
      : await guardarConFoto(campo(form, "imagen"), c.ruta, { method: "POST", body });
    cancelarPromo();
    await recargar(clase);
    showToast(`${editando ? c.editada : c.creada}: ${guardada.titulo}`);
  });
}

async function borrarPromo(id) {
  const c = clasePromo();
  const clase = st.clasePromo;
  const p = st[clase].find(x => x.id === id);
  if (!p || !(await confirmar({ tipo: "peligro", titulo: `¿Eliminar ${c.pregunta} "${p.titulo}"?`,
    mensaje: `Deja de verse en ${c.donde}. Los pedidos que ya se hicieron se conservan. No se puede deshacer.`, aceptar: c.borrar }))) return;
  try {
    await api(`${c.ruta}/${p.id}`, { method: "DELETE" });
    if (st.editando.promo && st.editando.promo.id === p.id) cancelarPromo();
    await recargar(clase);
    showToast(`${c.borrada}: ${p.titulo}`);
  } catch (error) {
    manejarError(error);
  }
}

// ================= Códigos de descuento (plan 2026-12-19) =================
const textoDescuento = c => (c.tipo === "porcentaje" ? `${c.valor} %` : money(c.valor));

function estadoCodigo(c) {
  const hoy = hoyISO();
  if (!c.activo) return estadoBadge(false, "", "En pausa");
  if (c.fin && c.fin < hoy) return estadoBadge(false, "", "Venció");
  if (c.limite_total && c.usos >= c.limite_total) return estadoBadge(false, "", "Agotado");
  if (c.inicio && c.inicio > hoy) return `<span class="status-badge">Programado</span>`;
  return estadoBadge(true, "Vigente");
}

function textoAplicaCodigo(c) {
  const donde = c.stand_id ? c.tienda : "Todas las tiendas";
  if (c.alcance === "todo") return donde;
  const subs = st.tiendas.flatMap(t => t.subcategorias).filter(s => c.subcategorias.includes(s.id)).map(s => s.nombre);
  const prods = st.productos.filter(p => c.productos.includes(p.id)).map(p => p.nombre);
  const nombres = [...subs, ...prods];
  const otros = c.subcategorias.length + c.productos.length - nombres.length;
  return `${donde}: ${nombres.slice(0, 3).join(", ")}${nombres.length > 3 ? ` y ${nombres.length - 3} más` : ""}${!nombres.length ? (otros ? `${otros} de otras tiendas` : "ya no queda ningún producto de los elegidos") : ""}`;
}

function renderCodigos() {
  $("codigos-intro").textContent = esDueno() ? "Los generales valen en todas las tiendas; los demás, solo en la suya."
    : "Puedes crear y cambiar los de tus tiendas. Los generales los maneja un dueño; aquí los ves porque también valen en tu tienda.";
  $("codigos-tbody").innerHTML = st.codigos.length ? st.codigos.map(c => `
    <tr>
      <td><div class="cell-title">${escapeHTML(c.codigo)}</div>${c.descripcion ? `<div class="cell-sub">${escapeHTML(c.descripcion)}</div>` : ""}</td>
      <td>${escapeHTML(textoDescuento(c))}${[c.minimo && `Compra mínima de ${money(c.minimo)}`, c.primera_compra && "Solo primera compra", c.con_ofertas && "Se suma a ofertas"]
        .filter(Boolean).map(t => `<div class="cell-sub">${escapeHTML(t)}</div>`).join("")}</td>
      <td>${escapeHTML(textoAplicaCodigo(c))}</td>
      <td>${escapeHTML(textoFechas(c))}</td>
      <td>${c.limite_total ? `${c.usos} de ${c.limite_total}` : c.usos}${c.limite_persona ? `<div class="cell-sub">${c.limite_persona} por persona</div>` : ""}</td>
      <td>${estadoCodigo(c)}</td>
      <td class="col-actions">${c.editable ? `
        <button type="button" class="btn secondary btn-sm btn-icon" data-action="codigo-reporte" data-id="${c.id}" aria-label="Ver el reporte de ${escapeHTML(c.codigo)}" title="Reporte">${icon("chart-column")}</button>
        ${botonesFila("codigo", c.id, c.codigo, { borrar: !c.usado })}` : `<span class="cell-sub">General</span>`}</td>
    </tr>`).join("") : filaVacia(7, "Todavía no hay códigos. Crea el primero con el formulario de arriba.");
  // El formulario solo se vuelve a armar si no se está escribiendo en él
  const select = $("cod-tienda");
  const opciones = (esDueno() ? `<option value="">General: todas las tiendas</option>` : "") + st.tiendas.map(t => `<option value="${t.id}">${escapeHTML(t.nombre)}</option>`).join("");
  if (select.dataset.opciones !== opciones) { // otra cuenta en la misma página, o una tienda nueva
    const previa = select.value;
    const habia = select.options.length > 0;
    select.innerHTML = select.dataset.opciones = opciones;
    if (habia) select.value = previa;
    if (select.selectedIndex < 0 || !habia) { // la tienda de antes ya no está: se empieza de nuevo
      select.selectedIndex = 0;
      cancelarCodigo();
    }
  }
}

function actualizarFormCodigo() {
  const form = $("form-codigo");
  const pesos = campo(form, "tipo").value === "cantidad";
  $("cod-valor-label").textContent = pesos ? "Descuento en pesos (MXN)" : "Descuento (%)";
  Object.assign(campo(form, "valor"), pesos ? { min: 1, max: 100000, step: 0.5, placeholder: "Ej. 50" } : { min: 1, max: 90, step: 1, placeholder: "Ej. 15" });
  $("cod-seleccion-group").hidden = campo(form, "alcance").value !== "seleccion";
  $("cod-primera-texto").textContent = campo(form, "stand_id").value ? "Solo para quien nunca le ha comprado a esta tienda" : "Solo para quien nunca ha pedido en Necutla";
}

// Casillas con las subcategorías y productos de la tienda (o de todas, si es general)
function pintarSeleccionCodigo(elegidos = { subcategorias: [], productos: [] }) {
  const tienda = Number(campo($("form-codigo"), "stand_id").value) || null;
  const caja = (tipo, id, texto, marcado) => `<label class="check-label"><input type="checkbox" data-cod="${tipo}" value="${id}"${marcado ? " checked" : ""}> <span>${escapeHTML(texto)}</span></label>`;
  $("cod-seleccion").innerHTML = st.tiendas.filter(t => !tienda || t.id === tienda).map(t => {
    const productos = st.productos.filter(p => p.stand_id === t.id && p.tipo === "producto");
    if (!productos.length && !t.subcategorias.length) return "";
    return `<div class="cod-tienda" role="group" aria-label="${escapeHTML(t.nombre)}"><p class="cell-title">${escapeHTML(t.nombre)}</p>
      ${t.subcategorias.map(s => caja("subcategorias", s.id, `Todo ${s.nombre}`, elegidos.subcategorias.includes(s.id))).join("")}
      ${productos.map(p => caja("productos", p.id, `${p.nombre} (${money(p.precio)})`, elegidos.productos.includes(p.id))).join("")}</div>`;
  }).join("") || `<p class="cell-sub">Esta tienda todavía no tiene productos.</p>`;
  $("cod-buscar").value = "";
  contarSeleccionCodigo();
}

const seleccionCodigo = tipo => [...document.querySelectorAll(`#cod-seleccion input[data-cod="${tipo}"]:checked`)].map(i => Number(i.value));

function contarSeleccionCodigo() {
  const n = seleccionCodigo("subcategorias").length + seleccionCodigo("productos").length;
  $("cod-seleccion-cuenta").textContent = n ? `· ${n} ${n === 1 ? "elegido" : "elegidos"}` : "";
}

function filtrarSeleccionCodigo() {
  const plano = t => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const busca = plano($("cod-buscar").value.trim());
  document.querySelectorAll("#cod-seleccion .cod-tienda").forEach(grupo => {
    let alguno = false;
    grupo.querySelectorAll("label").forEach(l => {
      l.hidden = Boolean(busca) && !plano(l.textContent).includes(busca) && !l.querySelector("input").checked;
      alguno = alguno || !l.hidden;
    });
    grupo.hidden = !alguno;
  });
}

function bloquearCodigo(usado) {
  $("codigo-usado").hidden = !usado;
  document.querySelectorAll("#form-codigo [data-fijo], #cod-seleccion input").forEach(el => { el.disabled = usado; });
}

function editarCodigo(id) {
  const c = st.codigos.find(x => x.id === id);
  if (!c || !c.editable) return;
  const form = $("form-codigo");
  st.editando.codigo = c;
  for (const k of ["codigo", "tipo", "valor", "alcance", "descripcion"]) campo(form, k).value = c[k];
  for (const k of ["stand_id", "inicio", "fin", "limite_total", "limite_persona", "minimo"]) campo(form, k).value = c[k] ?? "";
  for (const k of ["primera_compra", "con_ofertas", "activo"]) campo(form, k).checked = c[k];
  actualizarFormCodigo();
  pintarSeleccionCodigo(c);
  bloquearCodigo(c.usado);
  modoEdicion(form, "codigo", true, "Crear código de descuento", `Editar código: ${c.codigo}`);
  form.closest(".admin-card").scrollIntoView({ behavior: "smooth", block: "start" });
}

function cancelarCodigo() {
  st.editando.codigo = null;
  const form = $("form-codigo");
  form.reset();
  bloquearCodigo(false);
  actualizarFormCodigo();
  pintarSeleccionCodigo();
  modoEdicion(form, "codigo", false, "Crear código de descuento", "");
}

async function guardarCodigo(event) {
  event.preventDefault();
  const form = event.currentTarget;
  await enviar(form, async () => {
    const texto = k => campo(form, k).value;
    const numero = k => (texto(k) === "" ? null : Number(texto(k)));
    const elegidos = texto("alcance") === "seleccion";
    const body = {
      codigo: texto("codigo"), stand_id: numero("stand_id"), tipo: texto("tipo"), valor: numero("valor"), alcance: texto("alcance"), descripcion: texto("descripcion"),
      productos: elegidos ? seleccionCodigo("productos") : [], subcategorias: elegidos ? seleccionCodigo("subcategorias") : [],
      inicio: texto("inicio"), fin: texto("fin"), limite_total: numero("limite_total"), limite_persona: numero("limite_persona"), minimo: numero("minimo"),
      primera_compra: campo(form, "primera_compra").checked, con_ofertas: campo(form, "con_ofertas").checked, activo: campo(form, "activo").checked
    };
    const editando = st.editando.codigo;
    const r = await api(editando ? `/admin/codigos/${editando.id}` : "/admin/codigos", { method: editando ? "PUT" : "POST", body });
    cancelarCodigo();
    await recargar("codigos");
    showToast(`${editando ? "Código actualizado" : "Código creado"}: ${r.codigo}`);
  });
}

async function borrarCodigo(id) {
  const c = st.codigos.find(x => x.id === id);
  if (!c || !(await confirmar({ tipo: "peligro", titulo: `¿Eliminar el código ${c.codigo}?`,
    mensaje: "Nadie más podrá usarlo. No se puede deshacer.", aceptar: "Eliminar código" }))) return;
  try {
    await api(`/admin/codigos/${c.id}`, { method: "DELETE" });
    if (st.editando.codigo && st.editando.codigo.id === c.id) cancelarCodigo();
    await recargar("codigos");
    showToast(`Código eliminado: ${c.codigo}`);
  } catch (error) {
    manejarError(error);
  }
}

async function verReporteCodigo(id) {
  let r;
  try {
    r = await api(`/admin/codigos/${id}/reporte`);
  } catch (error) {
    return manejarError(error);
  }
  const caja = $("codigo-reporte");
  const dato = (titulo, valor) => `<div class="kpi"><div class="kpi-head">${titulo}</div><div class="kpi-valor">${valor}</div></div>`;
  caja.innerHTML = `
    <h3 tabindex="-1">Reporte de ${escapeHTML(r.codigo)}</h3>
    <div class="kpi-grid">
      ${dato("Usos", r.limite_total ? `${r.usos} de ${r.limite_total}` : r.usos)}
      ${dato("Descontado", money(r.descontado))}
      ${dato("Ventas pagadas", money(r.ventas))}
    </div>
    <p class="cell-sub">No cuentan los pedidos cancelados ni los que llevan 3 días sin confirmar. Se ven los 100 pedidos más recientes.</p>
    <div class="admin-table-wrap"><table class="admin-table">
      <thead><tr><th>Pedido</th><th>Cliente</th><th>Descuento</th><th>Total</th><th>Estado</th></tr></thead>
      <tbody>${r.pedidos.length ? r.pedidos.map(p => `<tr>
        <td><div class="cell-title">Pedido ${p.id}</div><div class="cell-sub">${escapeHTML(fechaPedido(p.creado_en))} · ${escapeHTML(p.tienda || "Tienda borrada")}</div></td>
        <td>${escapeHTML(p.cliente || "Sin cuenta")}</td><td class="cell-price">−${money(p.descuento)}</td><td class="cell-price">${money(p.total)}</td><td>${estadoPedido(p.estado)}</td></tr>`).join("")
        : filaVacia(5, "Todavía nadie ha usado este código.")}</tbody></table></div>
    <div class="form-actions"><button type="button" class="btn secondary" data-action="codigo-reporte-cerrar">Cerrar reporte</button></div>`;
  caja.hidden = false;
  caja.scrollIntoView({ behavior: "smooth", block: "start" });
  caja.querySelector("h3").focus({ preventScroll: true });
}

// ================= Usuarios =================
function actualizarFormUsuario() {
  const form = $("form-usuario");
  $("usuario-tiendas-group").hidden = campo(form, "rol").value !== "encargado";
}

function renderUsuarios() {
  const form = $("form-usuario");
  const asignadas = st.editando.usuario ? st.editando.usuario.tiendas : marcados(form, "tiendas").map(Number);
  $("usuario-tiendas").innerHTML = st.tiendas.map(t =>
    `<label><input type="checkbox" name="tiendas" value="${t.id}"${asignadas.includes(t.id) ? " checked" : ""}> ${escapeHTML(t.nombre)}</label>`).join("");
  actualizarFormUsuario();

  $("usuarios-tbody").innerHTML = st.usuarios.map(u => `
    <tr>
      <td><div class="cell-title">${escapeHTML(u.usuario)}</div>${u.correo ? `<div class="cell-sub">${escapeHTML(u.correo)}</div>` : ""}${u.id === st.sesion.id ? `<div class="cell-sub">Tú</div>` : ""}</td>
      <td>${u.rol === "dueno" ? "Dueño" : "Encargado"}</td>
      <td>${u.rol === "dueno" ? "Todas" : escapeHTML(u.tiendas.map(id => (tiendaPorId(id) || {}).nombre).filter(Boolean).join(", ") || "Ninguna")}</td>
      <td>${estadoBadge(u.activo, "Activa", "Desactivada")}${u.totp_activo ? `<div class="cell-sub">Con verificación en dos pasos</div>` : ""}</td>
      <td class="col-actions">${botonesFila("usuario", u.id, u.usuario, { borrar: false })}</td>
    </tr>`).join("");
}

function editarUsuario(id) {
  const u = st.usuarios.find(x => x.id === id);
  if (!u) return;
  const form = $("form-usuario");
  st.editando.usuario = u;
  reiniciarCampos(form);
  campo(form, "usuario").value = u.usuario;
  campo(form, "usuario").disabled = true;
  campo(form, "correo").value = u.correo || "";
  campo(form, "password").value = "";
  campo(form, "confirmar").value = "";
  campo(form, "password").dispatchEvent(new Event("input"));
  campo(form, "password").required = false;
  $("usuario-password-label").textContent = "Contraseña nueva (opcional)";
  $("usuario-confirmar-label").textContent = "Repite la contraseña nueva";
  campo(form, "rol").value = u.rol;
  campo(form, "activo").checked = u.activo;
  campo(form, "quitar_2fa").checked = false;
  $("usuario-2fa-group").hidden = !u.totp_activo || u.id === st.sesion.id;
  renderUsuarios();
  modoEdicion(form, "usuario", true, "Crear usuario", `Editar usuario: ${u.usuario}`);
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

function cancelarUsuario() {
  st.editando.usuario = null;
  const form = $("form-usuario");
  form.reset();
  reiniciarCampos(form);
  campo(form, "usuario").disabled = false;
  campo(form, "password").required = true;
  $("usuario-password-label").textContent = "Contraseña";
  $("usuario-confirmar-label").textContent = "Repite la contraseña";
  $("usuario-2fa-group").hidden = true;
  modoEdicion(form, "usuario", false, "Crear usuario", "");
  renderUsuarios();
}

async function guardarUsuario(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!(await validarFormulario(form))) return;
  await enviar(form, async () => {
    const editando = st.editando.usuario;
    const password = campo(form, "password").value;
    const body = {
      rol: campo(form, "rol").value,
      tiendas: marcados(form, "tiendas").map(Number),
      password: password || undefined,
      confirmar: password ? campo(form, "confirmar").value : undefined
    };
    // Al editar, el correo solo se manda si cambió (si no, el servidor no lo vuelve a revisar)
    const correo = campo(form, "correo").value.trim();
    if (!editando || correo !== (editando.correo || "")) body.correo = correo;
    const guardado = editando
      ? await api(`/admin/usuarios/${editando.id}`, {
        method: "PUT", body: { ...body, activo: campo(form, "activo").checked, quitar_2fa: campo(form, "quitar_2fa").checked }
      })
      : await api("/admin/usuarios", { method: "POST", body: { ...body, usuario: campo(form, "usuario").value } });
    cancelarUsuario();
    await recargar("usuarios");
    showToast(`${editando ? "Usuario actualizado" : "Usuario creado"}: ${guardado.usuario}`);
  });
}

// ================= Mi cuenta =================
async function cambiarPassword(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!(await validarFormulario(form))) return;
  await enviar(form, async () => {
    await api("/admin/mi-password", {
      method: "PUT",
      body: { actual: campo(form, "actual").value, nueva: campo(form, "nueva").value, confirmar: campo(form, "confirmar").value }
    });
    form.reset();
    reiniciarCampos(form);
    renovarAvisos("admin");
    showToast("Contraseña cambiada.");
  });
}

async function guardarMiCorreo(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!(await validarFormulario(form))) return;
  await enviar(form, async () => {
    const { correo } = await api("/admin/mi-correo", {
      method: "PUT", body: { correo: campo(form, "correo").value.trim(), password: campo(form, "password").value }
    });
    st.sesion.correo = correo;
    campo(form, "password").value = "";
    reiniciarCampos(form);
    renderMiCorreo();
    showToast(correo ? "Correo guardado." : "Correo quitado.");
  });
}

// Validación en vivo de Usuarios y Mi cuenta (validacion.js). Contraseñas de admin: 12 caracteres o más.
const MIN_PASSWORD_ADMIN = 12; // igual que server/admin.js
const correoOpcional = valor => (valor.trim() ? revisarCorreo(valor) : { ok: true, mensaje: "" });
const correoOpcionalEnVivo = valor => (valor.trim() ? revisarCorreoEnVivo(valor) : { ok: null, mensaje: "" });

function prepararValidacion() {
  const usuario = $("form-usuario");
  prepararCampo(campo(usuario, "usuario"), valor => revisarUsuario(valor, 50));
  // Al editar, el correo que ya tenía no se vuelve a revisar (si su dominio dejó de existir, igual se puede guardar)
  const sinCambio = valor => st.editando.usuario && valor.trim().toLowerCase() === (st.editando.usuario.correo || "");
  prepararCampo(campo(usuario, "correo"), valor => (sinCambio(valor) ? { ok: true, mensaje: "" } : correoOpcional(valor)),
    { enVivo: valor => (sinCambio(valor) ? { ok: true, mensaje: "" } : correoOpcionalEnVivo(valor)) });
  prepararPassword(campo(usuario, "password"), {
    minimo: MIN_PASSWORD_ADMIN, confirmar: campo(usuario, "confirmar"), opcional: () => Boolean(st.editando.usuario)
  });
  const cuenta = $("form-cuenta");
  prepararCampo(campo(cuenta, "actual"), valor => (valor ? { ok: true, mensaje: "" } : { ok: false, mensaje: "Escribe tu contraseña actual." }));
  prepararPassword(campo(cuenta, "nueva"), { minimo: MIN_PASSWORD_ADMIN, confirmar: campo(cuenta, "confirmar") });
  const correo = $("form-mi-correo");
  prepararCampo(campo(correo, "correo"), correoOpcional, { enVivo: correoOpcionalEnVivo });
  prepararCampo(campo(correo, "password"), valor => (valor ? { ok: true, mensaje: "" } : { ok: false, mensaje: "Escribe tu contraseña para confirmar el cambio." }));
}

// ================= Bitácora (solo dueños) =================
async function cargarBitacora() {
  try {
    const params = new URLSearchParams({ pagina: st.bitacoraPagina });
    if (st.bitacoraUsuario) params.set("usuario", st.bitacoraUsuario);
    st.bitacora = await api(`/admin/bitacora?${params}`);
    renderBitacora();
  } catch (error) {
    manejarError(error);
  }
}

function renderBitacora() {
  const select = $("bitacora-usuario");
  select.innerHTML = `<option value="">Todos</option>` + (st.usuarios || []).map(u =>
    `<option value="${u.id}"${String(u.id) === st.bitacoraUsuario ? " selected" : ""}>${escapeHTML(u.usuario)}</option>`).join("");
  const { registros, pagina, paginas, total } = st.bitacora;
  $("bitacora-tbody").innerHTML = registros.length ? registros.map(r => `
    <tr>
      <td>${escapeHTML(fechaPedido(r.creado_en))}</td>
      <td>${escapeHTML(r.usuario)}</td>
      <td>${escapeHTML(r.accion.charAt(0).toUpperCase() + r.accion.slice(1))} · ${escapeHTML(NOMBRE_TABLA[r.tabla] || r.tabla)}${r.registro_id ? ` ${r.registro_id}` : ""}</td>
      <td>${escapeHTML(r.resumen)}</td>
    </tr>`).join("") : filaVacia(4, "Aún no hay movimientos registrados.");
  $("bitacora-paginas").innerHTML = paginas > 1 ? `
    <button type="button" class="btn secondary btn-sm" data-action="bitacora-pagina" data-pagina="${pagina - 1}" ${pagina <= 1 ? "disabled" : ""}>${icon("arrow-left")}Anteriores</button>
    <span>Página ${pagina} de ${paginas} · ${total} movimientos</span>
    <button type="button" class="btn secondary btn-sm" data-action="bitacora-pagina" data-pagina="${pagina + 1}" ${pagina >= paginas ? "disabled" : ""}>Siguientes${icon("chevron-right")}</button>` : "";
}

async function cancelarPedidosViejos() {
  if (!(await confirmar({ tipo: "importante", titulo: "¿Cancelar los pedidos de más de 7 días?",
    mensaje: "Se cancelan los pedidos de más de 7 días que nadie ha empezado. Los que tienen algo en preparación o listo se quedan. Puedes reabrirlos uno por uno.", aceptar: "Cancelar pedidos viejos" }))) return;
  try {
    const { cancelados } = await api("/admin/pedidos/cancelar-viejos", { method: "POST" });
    await recargar("pedidos");
    showToast(cancelados ? `Pedidos cancelados: ${cancelados}` : "No había pedidos sin empezar de más de 7 días.");
  } catch (error) {
    manejarError(error);
  }
}

// ================= Verificación en dos pasos =================
function renderMiCorreo() {
  const correo = st.sesion && st.sesion.correo;
  $("mi-correo").value = correo || "";
  $("mi-correo-estado").textContent = correo
    ? `Puedes iniciar sesión con tu usuario o con ${correo}. Para quitarlo, deja el campo vacío.`
    : "Con tu correo también puedes iniciar sesión en Necutools. Es opcional.";
}

function render2fa() {
  renderMiCorreo();
  const activa = Boolean(st.sesion && st.sesion.totp_activo);
  $("estado-2fa").textContent = activa
    ? "Está activa: al entrar, Necutools te pide el código de tu celular. Para quitarla escribe tu contraseña y un código."
    : "Además de tu contraseña, Necutools te pedirá un código de tu celular. Así nadie entra aunque sepa tu contraseña.";
  $("form-2fa-iniciar").hidden = activa;
  $("form-2fa-desactivar").hidden = !activa;
  $("form-2fa-activar").hidden = true;
  $("tfa-respaldo").hidden = true;
}

async function iniciar2fa(event) {
  event.preventDefault();
  const form = event.currentTarget;
  await enviar(form, async () => {
    const { secreto, enlace } = await api("/admin/2fa/iniciar", { method: "POST", body: { password: campo(form, "password").value } });
    form.reset();
    form.hidden = true;
    $("tfa-secreto").textContent = secreto.match(/.{1,4}/g).join(" ");
    $("tfa-enlace").href = enlace;
    $("form-2fa-activar").hidden = false;
    $("tfa-codigo").focus();
  });
}

async function activar2fa(event) {
  event.preventDefault();
  const form = event.currentTarget;
  await enviar(form, async () => {
    const { respaldo } = await api("/admin/2fa/activar", { method: "POST", body: { codigo: campo(form, "codigo").value } });
    renovarAvisos("admin"); // activar los 2 pasos cierra las otras sesiones y olvida sus avisos
    form.reset();
    form.hidden = true;
    st.sesion.totp_activo = true;
    $("estado-2fa").textContent = "Está activa: al entrar, Necutools te pedirá el código de tu celular.";
    $("tfa-respaldo-lista").innerHTML = respaldo.map(c => `<li>${escapeHTML(c)}</li>`).join("");
    $("tfa-respaldo").hidden = false;
    showToast("Verificación en dos pasos activada.");
  });
}

async function desactivar2fa(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!(await confirmar({ tipo: "peligro", titulo: "¿Desactivar la verificación en dos pasos?",
    mensaje: "Tu cuenta quedará protegida solo con la contraseña.", aceptar: "Desactivar verificación" }))) return;
  await enviar(form, async () => {
    await api("/admin/2fa/desactivar", {
      method: "POST", body: { password: campo(form, "password").value, codigo: campo(form, "codigo").value }
    });
    form.reset();
    st.sesion.totp_activo = false;
    render2fa();
    showToast("Verificación en dos pasos desactivada.");
  });
}

// ================= Eventos =================
const EDITAR = { tienda: editarTienda, producto: async id => { if (await puedeDejarProducto()) editarProducto(id); }, oferta: editarOferta, resena: editarResena, promo: editarPromo, codigo: editarCodigo, usuario: editarUsuario };
const BORRAR = { tienda: borrarTienda, producto: borrarProducto, oferta: borrarOferta, promo: borrarPromo, codigo: borrarCodigo };
const CANCELAR = { tienda: cancelarTienda, producto: async () => { if (await puedeDejarProducto()) cancelarProducto(); }, oferta: cancelarOferta, resena: cancelarResena, promo: cancelarPromo, codigo: cancelarCodigo, usuario: cancelarUsuario };

Object.assign(ACCIONES, {
  logout: () => cerrarSesion(),
  "codigo-volver": () => mostrarCodigo(false),
  "2fa-cancelar": () => render2fa(),
  "2fa-guardados": () => {
    $("tfa-respaldo-lista").innerHTML = "";
    render2fa();
  },
  panel: async el => {
    if (st.panel === "productos" && st.productoSucio) {
      if (!(await puedeDejarProducto())) return;
      cancelarProducto();
    }
    mostrarPanel(el.dataset.panel);
  },
  "producto-guardar": (el, event) => guardarDesdeBarra(event),
  "producto-volver": () => cancelarProducto(),
  "pedidos-etapa": el => {
    quitarFolio();
    st.pedidosEtapa = el.dataset.etapa;
    st.pedidosEtapaElegida = true;
    st.pedidosPagina = 1;
    cargarPedidos();
  },
  "pedido-avance": el => {
    const id = Number(el.dataset.id);
    avanzarPedido(id, el.dataset.todo ? { todo: el.dataset.todo }
      : { lineas: [{ linea: Number(el.dataset.linea), en_preparacion: Number(el.dataset.prep), listas: Number(el.dataset.listas) }] }, el);
  },
  "pedido-archivar": el => archivarPedido(el),
  "pedidos-conseguir": async el => {
    if (st.conseguir) {
      st.conseguir = null;
      renderPorConseguir();
      el.setAttribute("aria-expanded", "false");
      return;
    }
    el.setAttribute("aria-expanded", "true");
    await cargarPorConseguir();
    $("conseguir-title").focus();
  },
  "pedidos-sin-folio": () => {
    quitarFolio();
    cargarPedidos();
  },
  "pedido-tienda": el => pasoTienda(el),
  "codigo-reporte": el => verReporteCodigo(Number(el.dataset.id)),
  "codigo-reporte-cerrar": () => { $("codigo-reporte").hidden = true; },
  "pedidos-pagina": el => {
    st.pedidosPagina = Number(el.dataset.pagina);
    cargarPedidos();
  },
  "pedido-estado": async el => {
    const id = Number(el.dataset.id);
    const estado = el.dataset.estado;
    const pedido = st.pedidos.pedidos.find(p => p.id === id);
    const pagado = pedido && pedido.estado === "pagado";
    const preguntas = {
      pagado: { tipo: "importante", titulo: `¿El pedido ${id} ya se entregó y se pagó?`,
        mensaje: "Sus piezas se descuentan del stock.", aceptar: "Entregado y pagado" },
      cancelado: { tipo: "peligro", titulo: `¿Cancelar el pedido ${id}?`,
        mensaje: `${pagado ? "Sus piezas regresan al stock. " : ""}Puedes reabrirlo después.`, aceptar: "Cancelar pedido" },
      en_proceso: pagado ? { tipo: "importante", titulo: `¿Regresar el pedido ${id} a en proceso?`,
        mensaje: "Sus piezas regresan al stock y podrás editarlo.", aceptar: "Regresar a en proceso" } : null
    };
    if (preguntas[estado] && !(await confirmar(preguntas[estado]))) return;
    const avisos = { pagado: "Pedido entregado y pagado", cancelado: "Pedido cancelado", en_proceso: pagado ? "Pedido regresado a en proceso" : "Pedido reabierto" };
    guardarPedido(id, { estado }, `${avisos[estado]}: ${id}`);
  },
  "pedido-editar": el => abrirEditorPedido(Number(el.dataset.id)),
  "pedido-quitar": el => quitarLineaPedido(Number(el.dataset.linea)),
  "pedido-agregar": () => agregarArticuloPedido(),
  "pedido-guardar": el => guardarEditorPedido(el),
  "pedido-editor-cerrar": () => cerrarEditorPedido(),
  "pedido-nota": el => notaPedido(Number(el.dataset.id)),
  "pedidos-cancelar-viejos": () => cancelarPedidosViejos(),
  "bitacora-pagina": el => {
    st.bitacoraPagina = Number(el.dataset.pagina);
    cargarBitacora();
  },
  editar: el => EDITAR[el.dataset.tipo](Number(el.dataset.id)),
  borrar: el => BORRAR[el.dataset.tipo](Number(el.dataset.id)),
  cancelar: el => CANCELAR[el.dataset.form](),
  "color-editar": el => editarColor(Number(el.dataset.id)),
  "color-borrar": el => borrarColor(Number(el.dataset.id)),
  "color-cancelar": () => cancelarColor(),
  "carrusel-destino": el => {
    st.carrusel = el.dataset.destino === "base" ? "base" : Number(el.dataset.destino);
    renderFotos();
  },
  "foto-subir": el => moverFoto(Number(el.dataset.id), -1),
  "foto-bajar": el => moverFoto(Number(el.dataset.id), 1),
  "foto-borrar": el => borrarFoto(Number(el.dataset.id)),
  "sub-guardar": el => guardarSubcategoria(Number(el.dataset.id)),
  "sub-borrar": el => borrarSubcategoria(Number(el.dataset.id)),
  "promo-item-agregar": () => {
    if (document.querySelectorAll("#promo-items .pack-row").length < 10) $("promo-items").insertAdjacentHTML("beforeend", filaItemPaquete());
    else showToast("Un paquete puede llevar hasta 10 productos.", "info");
  },
  "promo-item-quitar": el => {
    if (document.querySelectorAll("#promo-items .pack-row").length > 1) el.closest(".pack-row").remove();
    pintarCuentasPromo();
  }
});

document.addEventListener("DOMContentLoaded", () => {
  $("admin-login-form").addEventListener("submit", iniciarSesion);
  $("form-tienda").addEventListener("submit", guardarTienda);
  $("form-subcategoria").addEventListener("submit", agregarSubcategoria);
  $("form-producto").addEventListener("submit", guardarProducto);
  $("form-color").addEventListener("submit", guardarColor);
  $("form-foto").addEventListener("submit", guardarFoto);
  crearZonaFoto($("tienda-imagen"), { quitar: campo($("form-tienda"), "quitar_imagen") });
  crearZonaFoto($("prod-imagen"), { quitar: campo($("form-producto"), "quitar_imagen") });
  crearZonaFoto($("color-imagen"));
  crearZonaFoto($("foto-imagen"), { alGuardar: "Se suben al tocar Agregar fotos." });
  crearZonaFoto($("promo-imagen"), { quitar: campo($("form-promo"), "quitar_imagen") });
  $("form-oferta").addEventListener("submit", guardarOferta);
  $("form-resena").addEventListener("submit", guardarResena);
  $("form-promo").addEventListener("submit", guardarPromo);
  ["input", "change"].forEach(tipo => $("form-promo").addEventListener(tipo, pintarCuentasPromo));
  $("form-codigo").addEventListener("submit", guardarCodigo);
  ["cod-tipo", "cod-alcance"].forEach(id => $(id).addEventListener("change", actualizarFormCodigo));
  $("cod-tienda").addEventListener("change", () => { actualizarFormCodigo(); pintarSeleccionCodigo(); });
  $("cod-buscar").addEventListener("input", filtrarSeleccionCodigo);
  $("cod-seleccion").addEventListener("change", contarSeleccionCodigo);
  $("form-usuario").addEventListener("submit", guardarUsuario);
  $("form-cuenta").addEventListener("submit", cambiarPassword);
  $("form-mi-correo").addEventListener("submit", guardarMiCorreo);
  prepararValidacion();
  ["input", "change"].forEach(tipo => $("form-producto").addEventListener(tipo, () => marcarProducto(true)));
  document.addEventListener("subseccion", event => { if (event.detail.grupo === "productos") pintarBarraProducto(); });
  window.addEventListener("beforeunload", event => { if (st.productoSucio) event.preventDefault(); });
  $("admin-codigo-form").addEventListener("submit", enviarCodigo);
  $("form-2fa-iniciar").addEventListener("submit", iniciar2fa);
  $("form-2fa-activar").addEventListener("submit", activar2fa);
  $("form-2fa-desactivar").addEventListener("submit", desactivar2fa);

  $("sub-tienda").addEventListener("change", renderSubcategorias);
  $("prod-filtro").addEventListener("change", renderProductos);
  $("prod-stock-filtro").addEventListener("change", renderProductos);
  $("pedido-articulo").addEventListener("change", actualizarColorArticulo);
  // "Tengo N de M" en un artículo: las piezas listas; las de preparación no pasan de lo que queda
  $("pedidos-tbody").addEventListener("change", event => {
    const sel = event.target.closest("[data-avance-select]");
    if (!sel) return;
    const listas = Number(sel.value);
    const cant = sel.options.length - 1;
    avanzarPedido(Number(sel.dataset.id), { lineas: [{ linea: Number(sel.dataset.linea), listas, en_preparacion: Math.min(Number(sel.dataset.prep), cant - listas) }] });
  });
  $("oferta-filtro").addEventListener("change", renderOfertas);
  $("oferta-clase-filtro").addEventListener("change", renderOfertas);
  $("resena-filtro").addEventListener("change", renderResenas);
  $("dash-tienda").addEventListener("change", cambiarFiltrosDash);
  $("dash-periodo").addEventListener("change", cambiarFiltrosDash);
  $("oferta-temporada").addEventListener("change", actualizarFormOferta);
  $("oferta-clase").addEventListener("change", () => {
    const form = $("form-oferta");
    if (campo(form, "clase").value === "temporada" && !campo(form, "inicio").value) campo(form, "inicio").value = hoyISO();
    actualizarFormOferta();
  });
  $("prod-tienda").addEventListener("change", () => {
    if (st.editando.producto) st.editando.producto = { ...st.editando.producto, subcategoria_id: null };
    renderProductos();
  });
  $("prod-tipo").addEventListener("change", actualizarFormProducto);
  $("prod-modo").addEventListener("change", actualizarFormProducto);
  ["oferta-tienda", "oferta-aplica", "oferta-tipo"].forEach(id => $(id).addEventListener("change", () => {
    if (st.editando.oferta) st.editando.oferta = { ...st.editando.oferta, producto_id: null, subcategoria_id: null };
    actualizarFormOferta();
  }));
  $("usuario-rol").addEventListener("change", actualizarFormUsuario);
  $("bitacora-usuario").addEventListener("change", event => {
    st.bitacoraUsuario = event.target.value;
    st.bitacoraPagina = 1;
    cargarBitacora();
  });
  $("tienda-nombre").addEventListener("input", event => {
    if (!st.editando.tienda) {
      $("tienda-slug").placeholder = event.target.value.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "Se arma sola con el nombre";
    }
  });

  // /necutools.html?seccion=pedidos (al tocar el aviso de un pedido nuevo)
  const params = new URLSearchParams(location.search);
  // /necutools.html?folio=… (el enlace del mensaje de WhatsApp): abre ese pedido. Se conserva mientras se inicia sesión.
  const folio = (params.get("folio") || "").toUpperCase();
  if (/^[2-9A-HJ-NP-Z]{8}$/.test(folio)) st.pedidosFolio = folio;
  const seccion = st.pedidosFolio ? "pedidos" : params.get("seccion");
  mostrarPanel(Object.hasOwn(TITULOS_PANEL, seccion || "") ? seccion : "resumen");
  cargarTodo();
});
