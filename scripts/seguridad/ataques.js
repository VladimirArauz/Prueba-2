/**
 * NECUTLA — Pruebas de ataque contra el servidor LOCAL (nunca contra IONOS ni Render).
 *
 *   node scripts/seguridad/ataques.js [http://localhost:8081]
 *
 * Variables opcionales: NECUTLA_DUENO_USUARIO y NECUTLA_DUENO_PASSWORD (un dueño de la base local).
 * Crea datos de prueba (encargados, clientes, productos) con un sufijo único y desactiva a los
 * encargados al terminar. Cada prueba dice qué espera y a qué hallazgo de
 * plans/auditorias/2026-10-20-seguridad.md corresponde. Sale con código 1 si alguna falla.
 *
 * Entrar, registrarse, restablecer y eliminar la cuenta piden el código del correo: en local, app/config.php lleva
 * 'correo' => ['modo' => 'archivo'] y el código se lee de /tmp/necutla-correos/ (codigoDe).
 *
 * Cada petición lleva su propia IP en X-Forwarded-For para que el límite general de la API no
 * mezcle las pruebas (en local, app/config.php la acepta con confiar_x_forwarded_for; en IONOS se usa REMOTE_ADDR).
 */
const BASE = (process.argv[2] || "http://localhost:8081").replace(/\/$/, "");
const host = new URL(BASE).hostname;
if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
  console.error("Estas pruebas solo corren contra localhost.");
  process.exit(2);
}
const DUENO = process.env.NECUTLA_DUENO_USUARIO || "dueno";
const DUENO_PASS = process.env.NECUTLA_DUENO_PASSWORD || "prueba-dueno-123";
const SUFIJO = Date.now().toString(36);
const totp = require("./totp");
const fs = require("fs");

// ================= Utilidades =================
let ipSeq = 0;
const nuevaIp = () => { ipSeq += 1; return `10.${(ipSeq >> 16) & 255}.${(ipSeq >> 8) & 255}.${ipSeq & 255}`; };

// Rutas con captcha (app/captcha.php). En local, app/config.php usa las llaves de prueba de Cloudflare
// (site_key 1x00000000000000000000AA, secret 1x0000000000000000000000000000000AA), que aceptan este token.
const TOKEN_PRUEBA = "XXXX.DUMMY.TOKEN.XXXX";
const CON_CAPTCHA = /^\/api\/(clientes\/(login|registro|restablecer|codigo\/reenviar)|productos\/\d+\/resena)$/;

// Para pedir hace falta cuenta: las pruebas de pedidos usan esta, salvo las que piden sinSesion
let comprador = null;

async function pedir(metodo, ruta, { body, sesion, origin = BASE, ip = nuevaIp(), headers = {}, crudo, sinCaptcha = false, sinSesion = false } = {}) {
  if (!sesion && !sinSesion && metodo === "POST" && ruta === "/api/pedidos") sesion = comprador;
  // Las pruebas de siempre mandan el token de prueba; las del captcha lo quitan con sinCaptcha
  if (!sinCaptcha && (metodo === "POST" || metodo === "PUT") && CON_CAPTCHA.test(ruta)) {
    body = body && typeof body === "object" && !Array.isArray(body) ? { captcha: TOKEN_PRUEBA, ...body } : body === undefined ? { captcha: TOKEN_PRUEBA } : body;
  }
  const h = { "X-Forwarded-For": ip, ...headers };
  if (origin) h.Origin = origin;
  if (sesion && sesion.cookie) h.Cookie = sesion.cookie;
  let data;
  if (crudo !== undefined) data = crudo;
  else if (body !== undefined) { data = JSON.stringify(body); h["Content-Type"] = h["Content-Type"] || "application/json"; }
  const inicio = Date.now();
  const res = await fetch(BASE + ruta, { method: metodo, headers: h, body: data, redirect: "manual" });
  const ms = Date.now() - inicio;
  const galletas = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const sid = galletas.map(c => c.split(";")[0]).find(c => /necutla\.sid=/.test(c));
  if (sesion && sid) sesion.cookie = sid;
  const buf = Buffer.from(await res.arrayBuffer());
  let json = null;
  try { json = JSON.parse(buf.toString("utf8")); } catch { /* no es JSON */ }
  return { status: res.status, headers: res.headers, json, texto: buf.toString("utf8"), buf, ms, galletas, sid };
}

const resultados = [];
async function prueba(hallazgo, nombre, fn) {
  try {
    const r = await fn();
    const ok = r === true || (r && r.ok === true);
    resultados.push({ hallazgo, nombre, ok, detalle: ok ? "" : (r && r.detalle) || JSON.stringify(r) });
  } catch (err) {
    resultados.push({ hallazgo, nombre, ok: false, detalle: `excepción: ${err.message}` });
  }
}
const no = detalle => ({ ok: false, detalle });
const espera = (cond, detalle) => (cond ? true : no(detalle));

async function loginAdmin(usuario, password, ip) {
  const sesion = {};
  const r = await pedir("POST", "/api/auth/login", { body: { usuario, password }, sesion, ip });
  if (r.status !== 200) throw new Error(`login ${usuario}: ${r.status} ${r.texto}`);
  return sesion;
}

// Contraseñas de prueba que cumplen las reglas (mayúscula, minúscula, número y carácter especial)
const PASS_CLIENTE = "Clave-cliente-larga-1";
let telSeq = 0;
// Cuerpo completo de registro; `extra` cambia o agrega campos
function datosCliente(nombre, extra = {}) {
  telSeq += 1;
  return {
    nombre, usuario: `${nombre}-${SUFIJO}`.toLowerCase().slice(0, 30), correo: `${nombre}-${SUFIJO}@prueba.local`,
    pais: "MX", telefono: `55${String(Date.now() % 1e4).padStart(4, "0")}${String(telSeq).padStart(4, "0")}`,
    password: PASS_CLIENTE, confirmar: PASS_CLIENTE, edad: true, ...extra
  };
}

// ================= Código por correo (plan 2026-10-30-codigo-por-correo-y-sesion-permanente) =================
const CARPETA_CORREOS = "/tmp/necutla-correos";
const CORREO_DE_USUARIO = new Map();

// Código del correo más reciente que se mandó a `correo` (modo 'archivo' de app/correo.php)
async function codigoDe(correo) {
  const para = `To: <${correo.toLowerCase()}>`;
  for (let i = 0; i < 40; i++) {
    const archivos = fs.existsSync(CARPETA_CORREOS) ? fs.readdirSync(CARPETA_CORREOS).map(f => `${CARPETA_CORREOS}/${f}`) : [];
    archivos.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    for (const f of archivos) {
      const txt = fs.readFileSync(f, "utf8");
      if (!txt.includes(para)) continue;
      const parte = txt.split(/Content-Type: text\/plain; charset=UTF-8\r?\nContent-Transfer-Encoding: base64\r?\n\r?\n/)[1] || "";
      const plano = Buffer.from(parte.split("--necutla-")[0].replace(/\s+/g, ""), "base64").toString("utf8");
      const m = plano.match(/^(\d{6})$/m);
      if (m) return m[1];
    }
    await new Promise(listo => setTimeout(listo, 100));
  }
  throw new Error(`no llegó el código de ${correo}`);
}

// Si la respuesta pide el código, lo lee del correo y lo manda con la misma sesión
async function conCodigo(r, proposito, correo, sesion) {
  if (r.status !== 200 || !r.json || !r.json.codigo) return r;
  return pedir("POST", `/api/clientes/${proposito}/codigo`, { body: { codigo: await codigoDe(correo) }, sesion });
}

async function registrarConDatos(body, sesion = {}) {
  CORREO_DE_USUARIO.set(String(body.usuario).toLowerCase(), String(body.correo).toLowerCase());
  const r = await pedir("POST", "/api/clientes/registro", { body, sesion });
  return conCodigo(r, "registro", body.correo, sesion);
}

async function registrarCliente(nombre) {
  const sesion = {};
  const body = datosCliente(nombre);
  const correo = body.correo;
  const r = await registrarConDatos(body, sesion);
  if (r.status !== 200) throw new Error(`registro ${nombre}: ${r.status} ${r.texto}`);
  return { sesion, correo };
}

// Entrar como cliente completo: contraseña y después el código del correo
async function entrarCliente(identificador, password, sesion = {}) {
  const r = await pedir("POST", "/api/clientes/login", { body: { identificador, password }, sesion });
  const id = String(identificador).toLowerCase();
  return conCodigo(r, "login", id.includes("@") ? id : CORREO_DE_USUARIO.get(id) || id, sesion);
}

const PNG_1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const dataUrl = (tipo, buf) => `data:${tipo};base64,${buf.toString("base64")}`;

// JPEG con un segmento APP1 "Exif" con coordenadas GPS falsas (lo que guarda la cámara de un celular)
function jpegConExif() {
  const exif = Buffer.concat([Buffer.from("Exif\0\0MM\0*\0\0\0\x08", "latin1"), Buffer.from("GPSLatitude 19.4326 N GPSLongitude 99.1332 W")]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255]), exif]);
  const resto = Buffer.from("/9j/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=", "base64").subarray(2);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app1, resto]);
}

// ================= Preparación =================
async function preparar() {
  const dueno = await loginAdmin(DUENO, DUENO_PASS);
  const tiendas = (await pedir("GET", "/api/admin/tiendas", { sesion: dueno })).json;
  if (!Array.isArray(tiendas) || tiendas.length < 2) throw new Error("Hacen falta al menos 2 tiendas en la base local.");
  const [A, B] = tiendas;
  const pass = "Clave-encargado-larga-1";
  for (const [nombre, tienda] of [["enc-a", A], ["enc-b", B]]) {
    const r = await pedir("POST", "/api/admin/usuarios", {
      body: { usuario: `${nombre}-${SUFIJO}`, password: pass, confirmar: pass, rol: "encargado", tiendas: [tienda.id] }, sesion: dueno });
    if (r.status !== 201) throw new Error(`crear ${nombre}: ${r.status} ${r.texto}`);
  }
  const encA = await loginAdmin(`enc-a-${SUFIJO}`, pass);
  const encB = await loginAdmin(`enc-b-${SUFIJO}`, pass);
  const producto = async (tienda, extra = {}) => {
    const r = await pedir("POST", "/api/admin/productos", {
      body: { stand_id: tienda.id, tipo: "producto", nombre: `Prueba seguridad ${SUFIJO}`, precio: 50, stock: 100, ...extra }, sesion: dueno });
    if (r.status !== 201) throw new Error(`producto: ${r.status} ${r.texto}`);
    return r.json.id;
  };
  const prodA = await producto(A);
  const prodB = await producto(B);
  const cli1 = await registrarCliente("cliente1");
  const cli2 = await registrarCliente("cliente2");
  comprador = (await registrarCliente("comprador")).sesion;
  return { dueno, encA, encB, A, B, prodA, prodB, cli1, cli2, pass, producto };
}

// ================= Pruebas =================
async function main() {
  const ctx = await preparar();
  const { dueno, encA, encB, A, B, prodA, prodB, cli1, cli2 } = ctx;

  // ---------- Archivos privados y recorrido de rutas ----------
  for (const ruta of ["/.env", "/plans/CLAUDE.md", "/server/index.js", "/package.json", "/.git/config", "/db/schema.sql",
    "/render.yaml", "/app/config.php", "/app/arranque.php", "/scripts/seguridad/ataques.js", "/%2e%2e/package.json", "/..%2fpackage.json", "/js/..%2f..%2fpackage.json",
    "/js/%2e%2e/%2e%2e/server/db.js", "/imagenes/..%5c..%5cpackage.json", "/node_modules/chart.js/package.json"]) {
    await prueba("—", `archivo privado ${ruta} no se sirve`, async () => {
      const r = await pedir("GET", ruta);
      return espera(r.status === 404 || r.status === 400 || r.status === 403, `${r.status}`) && espera(!/"dependencies"|DATABASE_URL|require\(|<\?php|'secreto'/.test(r.texto), "contenido filtrado");
    });
  }

  // ---------- Cabeceras ----------
  await prueba("—", "cabeceras base (CSP, nosniff, frame, referrer, sin X-Powered-By)", async () => {
    const h = (await pedir("GET", "/")).headers;
    const csp = h.get("content-security-policy") || "";
    return espera(/script-src 'self'/.test(csp) && /frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp)
      && h.get("x-content-type-options") === "nosniff" && h.get("referrer-policy") && !h.get("x-powered-by"), csp);
  });
  await prueba("H13", "Permissions-Policy presente", async () => {
    const h = (await pedir("GET", "/")).headers;
    return espera(/camera=\(\)/.test(h.get("permissions-policy") || ""), h.get("permissions-policy"));
  });
  await prueba("H13", "X-Robots-Tag noindex en /necutools.html y /api", async () => {
    const a = (await pedir("GET", "/necutools.html")).headers.get("x-robots-tag") || "";
    const b = (await pedir("GET", "/api/stands")).headers.get("x-robots-tag") || "";
    return espera(/noindex/.test(a) && /noindex/.test(b), `${a} | ${b}`);
  });
  await prueba("H13", "Cache-Control no-store en /api/admin y /api/auth", async () => {
    const a = (await pedir("GET", "/api/admin/yo", { sesion: dueno })).headers.get("cache-control") || "";
    const b = (await pedir("GET", "/api/auth/sesion", { sesion: dueno })).headers.get("cache-control") || "";
    return espera(/no-store/.test(a) && /no-store/.test(b), `${a} | ${b}`);
  });
  await prueba("—", "TRACE no se acepta", async () => {
    const r = await pedir("TRACE", "/api/stands").catch(() => ({ status: 405 }));
    return espera(r.status >= 400, r.status);
  });

  // ---------- Inyección SQL ----------
  const cargasSql = ["' OR '1'='1", "1 OR 1=1", "1; DROP TABLE productos;--", "'; SELECT pg_sleep(3);--", "1)) UNION SELECT usuario, password_hash FROM admins--"];
  for (const carga of cargasSql) {
    const c = encodeURIComponent(carga);
    for (const ruta of [`/api/buscar?q=${c}`, `/api/stands/${c}`, `/api/vitrina?tienda=${c}`, `/api/productos/${c}`,
      `/api/productos/${prodA}/resenas?orden=${c}`, `/api/productos/${prodA}/resenas?pagina=${c}`]) {
      await prueba("—", `SQLi GET ${ruta.slice(0, 70)}`, async () => {
        const r = await pedir("GET", ruta);
        return espera(r.status < 500 && r.ms < 2500 && !/password_hash|\$2[aby]\$/.test(r.texto), `${r.status} ${r.ms}ms`);
      });
    }
    for (const ruta of [`/api/admin/productos?stand=${c}`, `/api/admin/pedidos?estado=${c}`, `/api/admin/pedidos?tienda=${c}`,
      `/api/admin/resumen?dias=${c}`, `/api/admin/ofertas?stand=${c}`, `/api/admin/resenas?stand=${c}`]) {
      await prueba("—", `SQLi admin ${ruta.slice(0, 60)}`, async () => {
        const r = await pedir("GET", ruta, { sesion: dueno });
        return espera(r.status < 500 && r.ms < 2500, `${r.status} ${r.ms}ms`);
      });
    }
    await prueba("—", `SQLi en login admin (${carga.slice(0, 20)})`, async () => {
      const r = await pedir("POST", "/api/auth/login", { body: { usuario: carga, password: carga } });
      return espera(r.status === 401 || r.status === 400, r.status);
    });
    await prueba("—", `SQLi en login cliente (${carga.slice(0, 20)})`, async () => {
      const r = await pedir("POST", "/api/clientes/login", { body: { correo: carga, password: carga } });
      return espera(r.status === 401 || r.status === 400, r.status);
    });
  }
  await prueba("—", "la tabla productos sigue existiendo después de las cargas", async () => {
    const r = await pedir("GET", `/api/productos/${prodA}`);
    return espera(r.status === 200, r.status);
  });

  // ---------- Autenticación requerida ----------
  for (const [m, ruta] of [["GET", "/api/admin/yo"], ["GET", "/api/admin/tiendas"], ["GET", "/api/admin/productos"],
    ["GET", "/api/admin/usuarios"], ["GET", "/api/admin/pedidos"], ["GET", "/api/admin/resumen"], ["GET", "/api/admin/resenas"],
    ["POST", "/api/admin/productos"], ["PUT", `/api/admin/productos/${prodA}`], ["DELETE", `/api/admin/productos/${prodA}`],
    ["PUT", "/api/admin/pedidos/1"], ["PUT", "/api/admin/mi-password"], ["POST", "/api/admin/usuarios"],
    ["PUT", `/api/productos/${prodA}/resena`], ["DELETE", `/api/productos/${prodA}/resena`]]) {
    await prueba("—", `401 sin sesión: ${m} ${ruta}`, async () => {
      const r = await pedir(m, ruta, { body: m === "GET" ? undefined : {} });
      return espera(r.status === 401, r.status);
    });
  }
  await prueba("—", "un cliente no entra a Necutools", async () => {
    const r = await pedir("GET", "/api/admin/yo", { sesion: cli1.sesion });
    return espera(r.status === 401, r.status);
  });
  await prueba("—", "cookie de sesión inventada o alterada no da acceso", async () => {
    const r = await pedir("GET", "/api/admin/yo", { sesion: { cookie: dueno.cookie.replace(/.$/, c => (c === "A" ? "B" : "A")) } });
    return espera(r.status === 401, r.status);
  });

  // ---------- Control de acceso entre encargados (IDOR) ----------
  const idor = [
    ["GET", `/api/admin/productos?stand=${B.id}`],
    ["PUT", `/api/admin/productos/${prodB}`, { stand_id: B.id, tipo: "producto", nombre: "x", precio: 1 }],
    ["DELETE", `/api/admin/productos/${prodB}`],
    ["PUT", `/api/admin/productos/${prodA}`, { stand_id: B.id, tipo: "producto", nombre: "mover", precio: 1 }],
    ["POST", "/api/admin/productos", { stand_id: B.id, tipo: "producto", nombre: "ajeno", precio: 1 }],
    ["PUT", `/api/admin/tiendas/${B.id}`, { nombre: B.nombre }],
    ["POST", `/api/admin/tiendas/${B.id}/subcategorias`, { nombre: "ajena" }],
    ["POST", "/api/admin/ofertas", { stand_id: B.id, tipo: "porcentaje", aplica: "tienda", valor: 10, titulo: "x", dias: [1] }],
    ["GET", `/api/admin/ofertas?stand=${B.id}`],
    ["GET", `/api/admin/resenas?stand=${B.id}`],
    ["GET", `/api/admin/pedidos?tienda=${B.id}`],
    ["GET", `/api/admin/resumen?dias=7&tienda=${B.id}`],
    ["GET", "/api/admin/usuarios"],
    ["POST", "/api/admin/usuarios", { usuario: `escala-${SUFIJO}`, password: "x".repeat(14), rol: "dueno" }],
    ["GET", "/api/admin/promociones"],
    ["POST", "/api/admin/tiendas", { nombre: `Tienda ${SUFIJO}` }],
    ["DELETE", `/api/admin/tiendas/${A.id}`]
  ];
  for (const [m, ruta, body] of idor) {
    await prueba("—", `encargado A no puede: ${m} ${ruta}`, async () => {
      const r = await pedir(m, ruta, { body, sesion: encA });
      return espera(r.status === 403, `${r.status} ${r.texto.slice(0, 80)}`);
    });
  }
  await prueba("—", "encargado A no ve productos de B en su lista", async () => {
    const r = await pedir("GET", "/api/admin/productos", { sesion: encA });
    return espera(r.status === 200 && r.json.every(p => p.stand_id === A.id || (p.stand_id === null && p.tiendas.some(t => t.stand_id === A.id))), r.status);
  });
  await prueba("—", "oferta de A con producto de B se rechaza", async () => {
    const r = await pedir("POST", "/api/admin/ofertas", { sesion: encA,
      body: { stand_id: A.id, tipo: "porcentaje", aplica: "producto", producto_id: prodB, valor: 10, titulo: "x", dias: [1] } });
    return espera(r.status === 400, r.status);
  });
  await prueba("—", "encargado no ve pedidos de otras tiendas", async () => {
    await pedir("POST", "/api/pedidos", { body: { clave: `tienda-${B.id}`, items: [{ tipo: "producto", id: prodB, cantidad: 1 }] } });
    const r = await pedir("GET", "/api/admin/pedidos", { sesion: encA });
    return espera(r.status === 200 && r.json.pedidos.every(p => p.stand_id === A.id || (p.stand_id === null && p.tiendas.some(t => t.stand_id === A.id))), r.status);
  });
  await prueba("—", "encargado B no cambia el estado de un pedido de A", async () => {
    const p = await pedir("POST", "/api/pedidos", { body: { clave: `tienda-${A.id}`, items: [{ tipo: "producto", id: prodA, cantidad: 3 }] } });
    const r = await pedir("PUT", `/api/admin/pedidos/${p.json.id}`, { body: { estado: "pagado" }, sesion: encB });
    return espera(r.status === 403, r.status);
  });
  await prueba("—", "encargado A no agrega un producto de B a su pedido", async () => {
    const p = await pedir("POST", "/api/pedidos", { body: { clave: `tienda-${A.id}`, items: [{ tipo: "producto", id: prodA, cantidad: 4 }] } });
    await pedir("POST", `/api/admin/pedidos/${p.json.id}/recibido`, { sesion: encA });
    const r = await pedir("PUT", `/api/admin/pedidos/${p.json.id}/items`, {
      body: { items: [{ tipo: "producto", id: prodA, cantidad: 1 }, { tipo: "producto", id: prodB, cantidad: 1 }] }, sesion: encA });
    return espera(r.status === 403, r.status);
  });
  await prueba("—", "pagar más piezas de las que hay en stock → 409 y el stock no cambia", async () => {
    const p = await pedir("POST", "/api/pedidos", { body: { clave: `tienda-${A.id}`, items: [{ tipo: "producto", id: prodA, cantidad: 5 }] } });
    await pedir("POST", `/api/admin/pedidos/${p.json.id}/recibido`, { sesion: encA });
    await pedir("PUT", `/api/admin/pedidos/${p.json.id}/items`, { body: { items: [{ tipo: "producto", id: prodA, cantidad: 30 }] }, sesion: encA });
    const antes = (await pedir("GET", "/api/admin/productos", { sesion: dueno })).json.find(x => x.id === prodA).stock;
    await pedir("PUT", `/api/admin/productos/${prodA}`, { sesion: dueno, body: { stand_id: A.id, tipo: "producto", nombre: `Prueba seguridad ${SUFIJO}`, precio: 50, stock: 5 } });
    const r = await pedir("PUT", `/api/admin/pedidos/${p.json.id}`, { body: { estado: "pagado" }, sesion: encA });
    const despues = (await pedir("GET", "/api/admin/productos", { sesion: dueno })).json.find(x => x.id === prodA).stock;
    await pedir("PUT", `/api/admin/productos/${prodA}`, { sesion: dueno, body: { stand_id: A.id, tipo: "producto", nombre: `Prueba seguridad ${SUFIJO}`, precio: 50, stock: antes } });
    return espera(r.status === 409 && despues === 5, `${r.status} stock ${despues}`);
  });
  await prueba("—", "la lista de usuarios no devuelve hashes", async () => {
    const r = await pedir("GET", "/api/admin/usuarios", { sesion: dueno });
    return espera(r.status === 200 && !/password|\$2[aby]\$/.test(r.texto), r.status);
  });

  // ---------- Opiniones: cada cliente solo la suya ----------
  await prueba("—", "un cliente no puede editar ni borrar la opinión de otro", async () => {
    await pedir("PUT", `/api/productos/${prodA}/resena`, { body: { calificacion: 5, comentario: "Muy bueno, lo recomiendo" }, sesion: cli1.sesion });
    await pedir("DELETE", `/api/productos/${prodA}/resena`, { sesion: cli2.sesion });
    const r = await pedir("GET", `/api/productos/${prodA}/resenas`);
    return espera(r.json.resenas.some(x => x.comentario === "Muy bueno, lo recomiendo"), r.texto.slice(0, 120));
  });
  await prueba("—", "las opiniones públicas no muestran correos", async () => {
    const r = await pedir("GET", `/api/productos/${prodA}/resenas`);
    return espera(!r.texto.includes(cli1.correo) && !/@prueba\.local/.test(r.texto), "aparece un correo");
  });
  await prueba("—", "asignación masiva: el registro ignora rol, activo e id", async () => {
    const sesion = {};
    const crudo = JSON.stringify(datosCliente("masivo")).slice(0, -1) + "," +
      `"id":1,"activo":true,"rol":"dueno","adminId":1,"__proto__":{"adminId":1},"constructor":{"prototype":{"adminId":1}}}`;
    await pedir("POST", "/api/clientes/registro", { sesion, crudo, headers: { "Content-Type": "application/json" } });
    const r = await pedir("GET", "/api/admin/yo", { sesion });
    return espera(r.status === 401, r.status);
  });

  // ---------- CSRF ----------
  for (const [nombre, origin, extra] of [["sin Origin", null], ["Origin ajeno", "https://evil.example"], ["Origin null", "null"],
    ["Origin ajeno con formulario", "https://evil.example", { "Content-Type": "application/x-www-form-urlencoded" }]]) {
    await prueba("—", `CSRF ${nombre} → 403`, async () => {
      const r = await pedir("PUT", `/api/admin/productos/${prodA}`, { sesion: dueno, origin, headers: extra || {},
        body: { stand_id: A.id, tipo: "producto", nombre: "csrf", precio: 1 } });
      return espera(r.status === 403, r.status);
    });
  }
  await prueba("H4", "Sec-Fetch-Site cross-site → 403 aunque el Origin coincida", async () => {
    const r = await pedir("POST", "/api/clientes/logout", { sesion: {}, headers: { "Sec-Fetch-Site": "cross-site" } });
    return espera(r.status === 403, r.status);
  });

  // ---------- Sesión ----------
  await prueba("—", "fijación de sesión: el login cambia el id de sesión", async () => {
    const anon = {};
    await pedir("POST", "/api/clientes/logout", { sesion: anon });
    const fijada = { cookie: "necutla.sid=s%3Afijada.firmafalsa" };
    await pedir("POST", "/api/auth/login", { body: { usuario: DUENO, password: DUENO_PASS }, sesion: fijada });
    return espera(fijada.cookie && !fijada.cookie.includes("fijada"), fijada.cookie);
  });
  await prueba("—", "cookie HttpOnly y SameSite=Strict", async () => {
    const r = await pedir("POST", "/api/auth/login", { body: { usuario: DUENO, password: DUENO_PASS } });
    const c = r.galletas.find(x => /necutla\.sid/.test(x)) || "";
    return espera(/HttpOnly/i.test(c) && /SameSite=Strict/i.test(c), c);
  });
  await prueba("—", "después del logout la cookie vieja ya no sirve", async () => {
    const s = await loginAdmin(DUENO, DUENO_PASS);
    const vieja = { cookie: s.cookie };
    await pedir("POST", "/api/auth/logout", { sesion: s });
    const r = await pedir("GET", "/api/admin/yo", { sesion: vieja });
    return espera(r.status === 401, r.status);
  });
  await prueba("H9", "cerrar Necutools con un cliente en el mismo navegador cambia el id de sesión", async () => {
    const s = {};
    await entrarCliente(cli1.correo, PASS_CLIENTE, s);
    await pedir("POST", "/api/auth/login", { body: { usuario: DUENO, password: DUENO_PASS }, sesion: s });
    const antes = s.cookie;
    await pedir("POST", "/api/auth/logout", { sesion: s });
    const r = await pedir("GET", "/api/admin/yo", { sesion: { cookie: antes } });
    return espera(s.cookie !== antes && r.status === 401, `misma cookie: ${s.cookie === antes}, vieja: ${r.status}`);
  });
  await prueba("—", "admin desactivado pierde la sesión al instante", async () => {
    const usuarios = (await pedir("GET", "/api/admin/usuarios", { sesion: dueno })).json;
    const u = usuarios.find(x => x.usuario === `enc-b-${SUFIJO}`);
    await pedir("PUT", `/api/admin/usuarios/${u.id}`, { sesion: dueno, body: { rol: "encargado", activo: false, tiendas: [B.id] } });
    const r = await pedir("GET", "/api/admin/yo", { sesion: encB });
    return espera(r.status === 401, r.status);
  });

  // ---------- Fuerza bruta ----------
  await prueba("—", "login admin: 429 tras 10 fallos desde la misma IP", async () => {
    const ip = nuevaIp();
    let ultimo;
    for (let i = 0; i < 11; i++) ultimo = await pedir("POST", "/api/auth/login", { ip, body: { usuario: `ip-${i}-${SUFIJO}`, password: `mala-${i}` } });
    return espera(ultimo.status === 429, ultimo.status);
  });
  await prueba("H7", "login admin: 15 fallos desde 15 IPs contra la misma cuenta se frenan (también con la contraseña correcta)", async () => {
    const usuario = `frenado-${SUFIJO}`;
    await pedir("POST", "/api/admin/usuarios", { sesion: dueno, body: { usuario, password: ctx.pass, confirmar: ctx.pass, rol: "encargado", tiendas: [A.id] } });
    let ultimo;
    for (let i = 0; i < 15; i++) ultimo = await pedir("POST", "/api/auth/login", { body: { usuario, password: `mala-${i}` } });
    const correcta = await pedir("POST", "/api/auth/login", { body: { usuario, password: ctx.pass } });
    return espera(ultimo.status === 429 && correcta.status === 429, `último: ${ultimo.status}, correcta: ${correcta.status}`);
  });
  await prueba("H7", "una cuenta que no existe se frena igual (no revela cuáles existen)", async () => {
    let ultimo;
    for (let i = 0; i < 11; i++) ultimo = await pedir("POST", "/api/auth/login", { body: { usuario: `fantasma-${SUFIJO}`, password: `mala-${i}` } });
    return espera(ultimo.status === 429, `último: ${ultimo.status}`);
  });
  await prueba("H7", "login cliente: 15 fallos desde 15 IPs contra el mismo correo se frenan", async () => {
    let ultimo;
    for (let i = 0; i < 15; i++) ultimo = await pedir("POST", "/api/clientes/login", { body: { correo: cli2.correo, password: `mala-${i}` } });
    return espera(ultimo.status === 429, `último: ${ultimo.status}`);
  });
  await prueba("H7", "cambiar contraseña: adivinar la actual se frena", async () => {
    const s = await loginAdmin(`enc-a-${SUFIJO}`, ctx.pass, nuevaIp());
    // Cada intento desde otra IP: el freno es por cuenta, no por IP
    let ultimo;
    for (let i = 0; i < 12; i++) ultimo = await pedir("PUT", "/api/admin/mi-password", { sesion: s, body: { actual: `mala-${i}`, nueva: "Otra-clave-larga-123", confirmar: "Otra-clave-larga-123" } });
    return espera(ultimo.status === 429, `último: ${ultimo.status}`);
  });
  await prueba("H16", "registro con correo repetido cuenta para el límite (bcrypt sin freno)", async () => {
    const ip = nuevaIp();
    let ultimo;
    for (let i = 0; i < 32; i++) ultimo = await pedir("POST", "/api/clientes/registro", { ip, body: datosCliente("repetido", { correo: cli1.correo }) });
    return espera(ultimo.status === 429, `último: ${ultimo.status}`);
  });
  await prueba("—", "login: mismo tiempo con usuario existente y no existente", async () => {
    const t = async usuario => { let s = 0; for (let i = 0; i < 3; i++) s += (await pedir("POST", "/api/auth/login", { body: { usuario, password: "mala-clave" } })).ms; return s / 3; };
    const a = await t(DUENO); const b = await t(`no-existe-${SUFIJO}`);
    return espera(Math.abs(a - b) < 120, `${Math.round(a)}ms vs ${Math.round(b)}ms`);
  });

  // ---------- Verificación en dos pasos ----------
  await (async () => {
    const usuario = `tfa-${SUFIJO}`;
    await pedir("POST", "/api/admin/usuarios", { sesion: dueno, body: { usuario, password: ctx.pass, confirmar: ctx.pass, rol: "encargado", tiendas: [A.id] } });
    const s = await loginAdmin(usuario, ctx.pass);
    let secreto, respaldo, pasoActivacion;
    await prueba("H14", "2 pasos: iniciar pide la contraseña", async () => {
      const r = await pedir("POST", "/api/admin/2fa/iniciar", { sesion: s, body: { password: "otra-mala-123" } });
      return espera(r.status === 400, r.status);
    });
    await prueba("H14", "2 pasos: un código equivocado no la activa", async () => {
      const ini = await pedir("POST", "/api/admin/2fa/iniciar", { sesion: s, body: { password: ctx.pass } });
      secreto = ini.json && ini.json.secreto;
      const r = await pedir("POST", "/api/admin/2fa/activar", { sesion: s, body: { codigo: "000000" } });
      return espera(secreto && /^otpauth:\/\/totp\//.test(ini.json.enlace) && r.status === 400, `${ini.status} ${r.status}`);
    });
    await prueba("H14", "2 pasos: se activa con el código correcto y entrega 8 códigos de respaldo", async () => {
      pasoActivacion = totp.pasoActual();
      const r = await pedir("POST", "/api/admin/2fa/activar", { sesion: s, body: { codigo: totp.codigoDe(secreto, pasoActivacion) } });
      respaldo = r.json && r.json.respaldo;
      return espera(r.status === 200 && Array.isArray(respaldo) && respaldo.length === 8, `${r.status} ${r.texto.slice(0, 80)}`);
    });
    await prueba("H14", "2 pasos: con la contraseña sola no se entra", async () => {
      const p = {};
      const r = await pedir("POST", "/api/auth/login", { sesion: p, body: { usuario, password: ctx.pass } });
      const yo = await pedir("GET", "/api/admin/yo", { sesion: p });
      return espera(r.status === 200 && r.json.segundoPaso === true && yo.status === 401, `${r.texto} ${yo.status}`);
    });
    await prueba("H14", "2 pasos: código equivocado → 401", async () => {
      const p = {};
      await pedir("POST", "/api/auth/login", { sesion: p, body: { usuario, password: ctx.pass } });
      const r = await pedir("POST", "/api/auth/login/codigo", { sesion: p, body: { codigo: "123456" } });
      return espera(r.status === 401, r.status);
    });
    await prueba("H14", "2 pasos: el código sin haber puesto la contraseña → 401", async () => {
      const r = await pedir("POST", "/api/auth/login/codigo", { sesion: {}, body: { codigo: totp.codigoDe(secreto, totp.pasoActual()) } });
      return espera(r.status === 401, r.status);
    });
    await prueba("H14", "2 pasos: el mismo código de la app no sirve dos veces", async () => {
      const p = {};
      await pedir("POST", "/api/auth/login", { sesion: p, body: { usuario, password: ctx.pass } });
      // El código exacto de la activación (si ya pasaron 30 s, el del paso actual es otro y sí vale)
      const r = await pedir("POST", "/api/auth/login/codigo", { sesion: p, body: { codigo: totp.codigoDe(secreto, pasoActivacion) } });
      return espera(r.status === 401, `${r.status}: el código de la activación se aceptó otra vez`);
    });
    await prueba("H14", "2 pasos: un código de respaldo sirve una sola vez", async () => {
      const p = {};
      await pedir("POST", "/api/auth/login", { sesion: p, body: { usuario, password: ctx.pass } });
      const a = await pedir("POST", "/api/auth/login/codigo", { sesion: p, body: { codigo: respaldo[0] } });
      const yo = await pedir("GET", "/api/admin/yo", { sesion: p });
      const q = {};
      await pedir("POST", "/api/auth/login", { sesion: q, body: { usuario, password: ctx.pass } });
      const b = await pedir("POST", "/api/auth/login/codigo", { sesion: q, body: { codigo: respaldo[0] } });
      return espera(a.status === 200 && yo.status === 200 && b.status === 401, `${a.status} ${yo.status} ${b.status}`);
    });
    await prueba("H14", "2 pasos: desactivar pide contraseña y código", async () => {
      const p = {};
      await pedir("POST", "/api/auth/login", { sesion: p, body: { usuario, password: ctx.pass } });
      await pedir("POST", "/api/auth/login/codigo", { sesion: p, body: { codigo: respaldo[1] } });
      const r = await pedir("POST", "/api/admin/2fa/desactivar", { sesion: p, body: { password: ctx.pass, codigo: "000000" } });
      return espera(r.status === 400, r.status);
    });
    await prueba("H14", "2 pasos: un dueño se la quita a otro usuario y vuelve a entrar solo con contraseña", async () => {
      const lista = (await pedir("GET", "/api/admin/usuarios", { sesion: dueno })).json;
      const u = lista.find(x => x.usuario === usuario);
      const r = await pedir("PUT", `/api/admin/usuarios/${u.id}`, { sesion: dueno, body: { rol: "encargado", activo: true, tiendas: [A.id], quitar_2fa: true } });
      const p = {};
      const l = await pedir("POST", "/api/auth/login", { sesion: p, body: { usuario, password: ctx.pass } });
      return espera(u.totp_activo === true && r.status === 200 && l.json && l.json.autenticado === true, `${u.totp_activo} ${r.status} ${l.texto}`);
    });
  })();

  // ---------- Contraseñas ----------
  await prueba("H12", "contraseñas de más de 72 bytes se rechazan (bcrypt ignora el resto)", async () => {
    const base = "a".repeat(72);
    const r = await pedir("POST", "/api/admin/usuarios", { sesion: dueno, body: { usuario: `largo-${SUFIJO}`, password: `${base}Uno-1`, confirmar: `${base}Uno-1`, rol: "encargado", tiendas: [A.id] } });
    if (r.status !== 201) return true;
    const l = await pedir("POST", "/api/auth/login", { body: { usuario: `largo-${SUFIJO}`, password: `${base}otra-distinta` } });
    await pedir("PUT", `/api/admin/usuarios/${r.json.id}`, { sesion: dueno, body: { rol: "encargado", activo: false, tiendas: [] } });
    return no(`se creó y se entra con otra contraseña: ${l.status}`);
  });
  for (const password of ["12345678", "1234567890", "contraseña123", "aaaaaaaaaaaa", `comun-${SUFIJO}-clave`]) {
    await prueba("H12", `cliente: contraseña débil "${password}" se rechaza`, async () => {
      const r = await pedir("POST", "/api/clientes/registro", { body: datosCliente("comun", { password, confirmar: password }) });
      return espera(r.status === 400 && /contraseña/i.test(r.json && r.json.error), `${r.status} ${r.texto}`);
    });
  }
  await prueba("H12", "admin: contraseña con el nombre de usuario se rechaza", async () => {
    const r = await pedir("POST", "/api/admin/usuarios", { sesion: dueno, body: { usuario: `debil-${SUFIJO}`, password: `Debil-${SUFIJO}-2026!`, confirmar: `Debil-${SUFIJO}-2026!`, rol: "encargado", tiendas: [A.id] } });
    return espera(r.status === 400 && /usuario/.test(r.json && r.json.error), `${r.status} ${r.texto}`);
  });

  // ---------- Cuerpos enormes y JSON roto ----------
  const enorme = JSON.stringify({ clave: `tienda-${A.id}`, items: [], relleno: "x".repeat(1900 * 1024) });
  for (const ruta of ["/api/pedidos", "/api/clientes/registro", "/api/carrito/precios", "/api/auth/login"]) {
    await prueba("H4", `cuerpo de 1.9 MB en ${ruta} → 413`, async () => {
      const r = await pedir("POST", ruta, { crudo: enorme, headers: { "Content-Type": "application/json" } });
      return espera(r.status === 413, `${r.status} en ${r.ms}ms`);
    });
  }
  await prueba("—", "JSON mal formado → 400 sin detalles internos", async () => {
    const r = await pedir("POST", "/api/carrito/precios", { crudo: "{\"items\": [", headers: { "Content-Type": "application/json" } });
    return espera(r.status === 400 && !/at |node_modules|stack/i.test(r.texto), `${r.status} ${r.texto.slice(0, 80)}`);
  });
  await prueba("—", "números fuera de rango en el carrito → 400", async () => {
    const malos = [[{ tipo: "producto", id: prodA, cantidad: -1 }], [{ tipo: "producto", id: prodA, cantidad: 1e9 }],
      [{ tipo: "producto", id: 99999999999, cantidad: 1 }], [{ tipo: "otro", id: prodA, cantidad: 1 }], "no-lista"];
    for (const items of malos) {
      const r = await pedir("POST", "/api/carrito/precios", { body: { items } });
      if (r.status !== 400) return no(`${JSON.stringify(items)} → ${r.status}`);
    }
    return true;
  });
  await prueba("—", "precio enorme o negativo → 400", async () => {
    for (const precio of [-5, 1e20, "NaN", "1e400"]) {
      const r = await pedir("POST", "/api/admin/productos", { sesion: dueno, body: { stand_id: A.id, tipo: "producto", nombre: "p", precio, stock: 1 } });
      if (r.status !== 400) return no(`${precio} → ${r.status}`);
    }
    return true;
  });

  // ---------- Pedidos falsos ----------
  await prueba("—", "el pedido ignora el precio que manda el navegador", async () => {
    const r = await pedir("POST", "/api/pedidos", { body: { clave: `tienda-${A.id}`, items: [{ tipo: "producto", id: prodA, cantidad: 6, precio: 0.01 }], total: 0.01 } });
    const l = await pedir("GET", `/api/admin/pedidos?tienda=${A.id}`, { sesion: dueno });
    const p = l.json.pedidos.find(x => x.id === r.json.id);
    return espera(p && p.total === 300, `${r.texto} ${JSON.stringify(p)}`);
  });
  await prueba("—", "pedidos: 429 tras 40 en una hora desde la misma IP", async () => {
    const ip = nuevaIp();
    let ultimo;
    for (let i = 0; i < 41; i++) ultimo = await pedir("POST", "/api/pedidos", { ip, body: { clave: `tienda-${A.id}`, items: [{ tipo: "producto", id: prodA, cantidad: 1 }] } });
    return espera(ultimo.status === 429, ultimo.status);
  });
  await prueba("H5", "pedido con 60 productos × 99 piezas se rechaza", async () => {
    const items = [{ tipo: "producto", id: prodA, cantidad: 99 }];
    const r = await pedir("POST", "/api/pedidos", { body: { clave: `tienda-${A.id}`, items } });
    return espera(r.status === 400, `${r.status}: un pedido de 99 piezas se guardó`);
  });
  await prueba("H5", "el mismo pedido dos veces seguidas desde la misma IP no se duplica", async () => {
    const ip = nuevaIp();
    const body = { clave: `tienda-${A.id}`, items: [{ tipo: "producto", id: prodA, cantidad: 2 }] };
    const a = await pedir("POST", "/api/pedidos", { ip, body });
    const b = await pedir("POST", "/api/pedidos", { ip, body });
    return espera(a.json && b.json && a.json.id === b.json.id, `${a.json && a.json.id} y ${b.json && b.json.id}`);
  });

  // ---------- Compra con cuenta y números de WhatsApp (plan 2026-11-05-resurtir-y-compra-con-cuenta) ----------
  const pedidoDe = (tienda, id, cantidad) => ({ clave: `tienda-${tienda.id}`, items: [{ tipo: "producto", id, cantidad }] });
  const conNumeros = o => JSON.stringify(o).match(/"whatsapp":\[("|\d)/) !== null;
  await prueba("CTA", "pedido sin cuenta → 401 y no se guarda", async () => {
    const antes = (await pedir("GET", `/api/admin/pedidos?tienda=${A.id}`, { sesion: dueno })).json.total;
    const r = await pedir("POST", "/api/pedidos", { body: pedidoDe(A, prodA, 7), sinSesion: true });
    const despues = (await pedir("GET", `/api/admin/pedidos?tienda=${A.id}`, { sesion: dueno })).json.total;
    return espera(r.status === 401 && antes === despues, `${r.status}, ${antes} → ${despues}`);
  });
  await prueba("CTA", "sin cuenta, ninguna ruta pública entrega números de WhatsApp", async () => {
    const servicio = await ctx.producto(A, { tipo: "servicio", precio_modo: "fijo", stock: undefined });
    const rutas = [["GET", "/api/config"], ["GET", `/api/stands/${A.slug}`], ["GET", `/api/productos/${servicio}`]];
    const respuestas = [];
    for (const [m, ruta] of rutas) respuestas.push(await pedir(m, ruta));
    respuestas.push(await pedir("POST", "/api/carrito/precios", { body: { items: [{ tipo: "producto", id: prodA, cantidad: 1 }] } }));
    return espera(respuestas.every(r => r.status === 200 && !conNumeros(r.json) && !/52\d{10}/.test(r.texto)), respuestas.map(r => r.status).join());
  });
  await prueba("CTA", "con cuenta sí llegan los números", async () => {
    const r = await pedir("POST", "/api/carrito/precios", { sesion: comprador, body: { items: [{ tipo: "producto", id: prodA, cantidad: 1 }] } });
    return espera(conNumeros(r.json), r.texto.slice(0, 200));
  });
  await prueba("CTA", "lo que trae números no se guarda en caché", async () => {
    const respuestas = [await pedir("GET", "/api/config"), await pedir("GET", `/api/stands/${A.slug}`), await pedir("GET", `/api/productos/${prodA}`)];
    return espera(respuestas.every(r => r.headers.get("cache-control") === "no-store"), respuestas.map(r => r.headers.get("cache-control")).join());
  });
  await prueba("CTA", "la tienda ve el nombre del cliente, no su correo ni su teléfono", async () => {
    const c = datosCliente("privado");
    const sesion = {};
    await registrarConDatos(c, sesion);
    const p = await pedir("POST", "/api/pedidos", { sesion, body: pedidoDe(A, prodA, 8) });
    const r = await pedir("GET", `/api/admin/pedidos?tienda=${A.id}`, { sesion: encA });
    const fila = r.json.pedidos.find(x => x.id === p.json.id);
    return espera(fila && fila.cliente === c.nombre && !r.texto.includes(c.correo) && !r.texto.includes(c.telefono), r.texto.slice(0, 200));
  });
  await prueba("CTA", "dos cuentas en la misma red con el mismo carrito son 2 pedidos", async () => {
    const ip = nuevaIp();
    const otro = (await registrarCliente("vecino")).sesion;
    const a = await pedir("POST", "/api/pedidos", { ip, sesion: comprador, body: pedidoDe(A, prodA, 9) });
    const b = await pedir("POST", "/api/pedidos", { ip, sesion: otro, body: pedidoDe(A, prodA, 9) });
    return espera(a.json.id && b.json.id && a.json.id !== b.json.id, `${a.json.id} y ${b.json.id}`);
  });
  await prueba("CTA", "pedidos: 429 tras 20 en una hora con la misma cuenta", async () => {
    const sesion = (await registrarCliente("muchos")).sesion;
    const estados = [];
    for (let i = 1; i <= 21; i++) estados.push((await pedir("POST", "/api/pedidos", { sesion, body: pedidoDe(A, prodA, i) })).status);
    return espera(estados.slice(0, 20).every(x => x === 201) && estados[20] === 429, estados.join());
  });
  await prueba("CTA", "al eliminar la cuenta, sus pedidos se quedan sin cliente", async () => {
    const c = await registrarCliente("adios");
    const p = await pedir("POST", "/api/pedidos", { sesion: c.sesion, body: pedidoDe(A, prodA, 11) });
    await pedir("POST", "/api/clientes/eliminar", { sesion: c.sesion });
    const fin = await pedir("POST", "/api/clientes/eliminar/codigo", { sesion: c.sesion, body: { codigo: await codigoDe(c.correo) } });
    const r = await pedir("GET", `/api/admin/pedidos?tienda=${A.id}`, { sesion: dueno });
    const fila = r.json.pedidos.find(x => x.id === p.json.id);
    return espera(fin.status === 200 && fila && fila.cliente === null, `${fin.status} ${JSON.stringify(fila)}`);
  });

  // ---------- Por resurtir ----------
  const deCatalogo = async id => (await pedir("GET", "/api/admin/productos", { sesion: dueno })).json.find(x => x.id === id);
  await prueba("RES", "stock igual al mínimo sale; con una pieza más, no", async () => {
    const igual = await ctx.producto(A, { stock: 5, stock_minimo: 5 });
    const arriba = await ctx.producto(A, { stock: 6, stock_minimo: 5 });
    return espera((await deCatalogo(igual)).por_resurtir === true && (await deCatalogo(arriba)).por_resurtir === false, "por_resurtir mal");
  });
  await prueba("RES", "agotado sin mínimo sale; oculto no", async () => {
    const agotado = await ctx.producto(A, { stock: 0 });
    const oculto = await ctx.producto(A, { stock: 0, visible: false });
    return espera((await deCatalogo(agotado)).por_resurtir === true && (await deCatalogo(oculto)).por_resurtir === false, "por_resurtir mal");
  });
  await prueba("RES", "con colores se compara cada color y dice cuál falta", async () => {
    const id = await ctx.producto(A, { stock: 50, stock_minimo: 3 });
    for (const [nombre, stock] of [["Rojo", 2], ["Azul", 40]]) {
      await pedir("POST", `/api/admin/productos/${id}/colores`, { sesion: dueno, body: { nombre, hex: "#112233", stock, imagen: dataUrl("image/png", PNG_1x1) } });
    }
    const p = await deCatalogo(id);
    return espera(p.por_resurtir === true && JSON.stringify(p.colores_por_resurtir) === '[{"nombre":"Rojo","stock":2}]', JSON.stringify(p.colores_por_resurtir));
  });
  await prueba("RES", "mínimo inválido → 400", async () => {
    const r = await pedir("POST", "/api/admin/productos", { sesion: dueno, body: { stand_id: A.id, tipo: "producto", nombre: "m", precio: 1, stock: 1, stock_minimo: -1 } });
    return espera(r.status === 400, r.status);
  });

  // ---------- Imágenes ----------
  await prueba("—", "imagen falsa (texto con cabecera PNG declarada) → 400", async () => {
    const r = await pedir("POST", "/api/admin/productos", { sesion: dueno, body: { stand_id: A.id, tipo: "producto", nombre: "img", precio: 1, stock: 1,
      imagen: dataUrl("image/png", Buffer.from("<script>alert(1)</script>")) } });
    return espera(r.status === 400, r.status);
  });
  await prueba("—", "SVG no se acepta", async () => {
    const r = await pedir("POST", "/api/admin/productos", { sesion: dueno, body: { stand_id: A.id, tipo: "producto", nombre: "svg", precio: 1, stock: 1,
      imagen: `data:image/svg+xml;base64,${Buffer.from("<svg onload=alert(1)>").toString("base64")}` } });
    return espera(r.status === 400, r.status);
  });
  let poliglota;
  await prueba("—", "imagen políglota (PNG + HTML) se sirve como imagen con nosniff", async () => {
    const buf = Buffer.concat([PNG_1x1, Buffer.from("<html><script>alert(1)</script></html>")]);
    poliglota = await ctx.producto(A, { imagen: dataUrl("image/png", buf) });
    const r = await pedir("GET", `/api/productos/${poliglota}/imagen`);
    return espera(r.headers.get("content-type") === "image/png" && r.headers.get("x-content-type-options") === "nosniff"
      && /default-src 'self'/.test(r.headers.get("content-security-policy") || ""), r.headers.get("content-type"));
  });
  await prueba("H6", "los metadatos EXIF (GPS) se quitan al subir una foto", async () => {
    const id = await ctx.producto(A, { imagen: dataUrl("image/jpeg", jpegConExif()) });
    const r = await pedir("GET", `/api/productos/${id}/imagen`);
    return espera(r.status === 200 && !r.buf.includes(Buffer.from("Exif")) && !r.buf.includes(Buffer.from("GPSLatitude")), "la imagen conserva el EXIF con GPS");
  });
  await prueba("H11", "la imagen de un producto oculto no es pública", async () => {
    const id = await ctx.producto(A, { imagen: dataUrl("image/png", PNG_1x1), visible: false });
    const anon = await pedir("GET", `/api/productos/${id}/imagen`);
    const admin = await pedir("GET", `/api/productos/${id}/imagen`, { sesion: dueno });
    return espera(anon.status === 404 && admin.status === 200, `anónimo ${anon.status}, dueño ${admin.status}`);
  });
  await prueba("—", "un producto oculto no aparece en la API pública", async () => {
    const id = await ctx.producto(A, { visible: false, nombre: `Oculto ${SUFIJO}` });
    const a = await pedir("GET", `/api/productos/${id}`);
    const b = await pedir("GET", `/api/buscar?q=${encodeURIComponent(`Oculto ${SUFIJO}`)}`);
    return espera(a.status === 404 && Array.isArray(b.json) && !b.json.length, `${a.status} ${b.texto.slice(0, 60)}`);
  });

  // ---------- Registro con usuario y teléfono; login con usuario o correo (plan 2026-10-20-registro-validacion-y-login) ----------
  const registro = body => pedir("POST", "/api/clientes/registro", { body });
  const error400 = (r, patron) => espera(r.status === 400 && patron.test((r.json && r.json.error) || ""), `${r.status} ${r.texto}`);
  for (const [nombre, extra, patron] of [
    ["sin usuario", { usuario: "" }, /usuario/],
    ["usuario con @", { usuario: "ana@algo" }, /usuario/],
    ["usuario de 2 letras", { usuario: "ab" }, /usuario/],
    ["teléfono de México con 9 dígitos", { telefono: "551234567" }, /10 dígitos/],
    ["teléfono de México con 11 dígitos", { telefono: "55123456789" }, /10 dígitos/],
    ["sin teléfono", { telefono: "" }, /teléfono/],
    ["país que no existe", { pais: "XX" }, /país/],
    ["correo sin dominio real", { correo: `nadie-${SUFIJO}@sin-correo.prueba.local` }, /no recibe correos/],
    ["correo con dominio .invalid", { correo: `nadie-${SUFIJO}@algo.invalid` }, /no recibe correos/],
    ["correo sin punto en el dominio", { correo: `nadie-${SUFIJO}@gmail` }, /correo válido/],
    ["correo con dos @", { correo: `na@die-${SUFIJO}@gmail.com` }, /correo válido/],
    ["contraseña sin mayúscula", { password: "clave-larga-sin-1", confirmar: "clave-larga-sin-1" }, /mayúscula/],
    ["contraseña sin minúscula", { password: "CLAVE-LARGA-SIN-1", confirmar: "CLAVE-LARGA-SIN-1" }, /minúscula/],
    ["contraseña sin número", { password: "Clave-larga-sin-n", confirmar: "Clave-larga-sin-n" }, /número/],
    ["contraseña sin carácter especial", { password: "ClaveLargaSin1", confirmar: "ClaveLargaSin1" }, /especial/],
    ["contraseña de 9 caracteres", { password: "Clave-12a", confirmar: "Clave-12a" }, /10 caracteres/],
    ["confirmación distinta", { confirmar: `${PASS_CLIENTE}x` }, /no coinciden/],
    ["sin confirmación", { confirmar: undefined }, /no coinciden/]
  ]) {
    await prueba("R", `registro: ${nombre} → 400`, async () => error400(await registro(datosCliente(`val-${nombre.length}`, extra)), patron));
  }
  await prueba("R", "revisar-correo: un error de dedo trae la sugerencia (sin bloquear si el dominio recibe correos)", async () => {
    const r = await pedir("POST", "/api/clientes/revisar-correo", { body: { correo: `dedo-${SUFIJO}@gmial.com` } });
    return espera(r.status === 200 && r.json.sugerencia === `dedo-${SUFIJO}@gmail.com`, r.texto);
  });
  await prueba("R", "admin: una contraseña con la parte del correo antes de la @ se rechaza", async () => {
    const r = await pedir("POST", "/api/admin/usuarios", { sesion: dueno, body: { usuario: `pc-${SUFIJO}`, correo: `fernanda.${SUFIJO}@prueba.local`, password: `Fernanda.${SUFIJO}!1`, confirmar: `Fernanda.${SUFIJO}!1`, rol: "encargado", tiendas: [A.id] } });
    return error400(r, /usuario o tu correo/);
  });
  await prueba("R", "contraseña: letras de otros idiomas cuentan como letras, no como especiales", async () => {
    const r = await registro(datosCliente("idioma", { password: "Çàèabcxyz12", confirmar: "Çàèabcxyz12" }));
    return error400(r, /especial/);
  });
  await prueba("R", "registro: teléfono de España con 9 dígitos se acepta y se guarda privado", async () => {
    const r = await registrarConDatos(datosCliente("espana", { pais: "ES", telefono: "612 345 678" }));
    return espera(r.status === 200 && !/612345678|"telefono"\s*:\s*"/.test(r.texto) && r.json.usuario === `espana-${SUFIJO}`, `${r.status} ${r.texto}`);
  });
  await prueba("R", "registro: usuario o correo repetido → 409 con el mismo mensaje (no dice cuál)", async () => {
    const a = await registro(datosCliente("cliente1", { correo: `otro-${SUFIJO}@prueba.local` }));
    const b = await registro(datosCliente("otro-usuario", { correo: cli1.correo }));
    const c = await registro(datosCliente("cliente1", { usuario: `CLIENTE1-${SUFIJO}`, correo: `otro2-${SUFIJO}@prueba.local` }));
    return espera(a.status === 409 && b.status === 409 && c.status === 409 && a.json.error === b.json.error, `${a.status} ${b.status} ${c.status}`);
  });
  await prueba("R", "revisar-correo: misma respuesta si el correo ya tiene cuenta o no", async () => {
    const a = await pedir("POST", "/api/clientes/revisar-correo", { body: { correo: cli1.correo } });
    const b = await pedir("POST", "/api/clientes/revisar-correo", { body: { correo: `libre-${SUFIJO}@prueba.local` } });
    const c = await pedir("POST", "/api/clientes/revisar-correo", { body: { correo: "x@algo.invalid" } });
    return espera(a.status === 200 && b.status === 200 && Object.keys(a.json).join() === Object.keys(b.json).join() && c.status === 400,
      `${a.texto} ${b.texto} ${c.status}`);
  });
  await prueba("R", "revisar-correo: sin Origin → 403", async () => {
    const r = await pedir("POST", "/api/clientes/revisar-correo", { origin: null, body: { correo: cli1.correo } });
    return espera(r.status === 403, r.status);
  });
  const loginCliente = (identificador, password = PASS_CLIENTE, sesion = {}) => entrarCliente(identificador, password, sesion);
  await prueba("R", "cliente: entra con el usuario (sin importar mayúsculas)", async () => {
    const r = await loginCliente(`CLIENTE1-${SUFIJO}`.toUpperCase());
    return espera(r.status === 200 && r.json.usuario === `cliente1-${SUFIJO}`, `${r.status} ${r.texto}`);
  });
  await prueba("R", "cliente: entra con el correo (sin importar mayúsculas)", async () => {
    const r = await loginCliente(cli1.correo.toUpperCase());
    return espera(r.status === 200, `${r.status} ${r.texto}`);
  });
  await prueba("R", "cliente: el campo viejo `correo` sigue funcionando (pide el código)", async () => {
    const r = await pedir("POST", "/api/clientes/login", { body: { correo: cli1.correo, password: PASS_CLIENTE } });
    return espera(r.status === 200 && r.json.codigo === true && r.json.autenticado === false, `${r.status} ${r.texto}`);
  });
  await prueba("R", "cliente: el freno por cuenta se comparte entre usuario y correo", async () => {
    const { correo } = await registrarCliente("freno");
    for (let i = 0; i < 5; i++) await loginCliente(`freno-${SUFIJO}`, `Mala-clave-${i}`);
    for (let i = 0; i < 5; i++) await loginCliente(correo, `Mala-clave-${i}`);
    const r = await loginCliente(`freno-${SUFIJO}`);
    return espera(r.status === 429, `${r.status} ${r.texto}`);
  });
  await prueba("R", "cliente: el teléfono no sale en /sesion ni en las opiniones", async () => {
    const s = {};
    await loginCliente(cli1.correo, PASS_CLIENTE, s);
    await pedir("PUT", `/api/productos/${prodA}/resena`, { sesion: s, body: { estrellas: 5, comentario: "Muy bueno" } });
    const a = await pedir("GET", "/api/clientes/sesion", { sesion: s });
    const b = await pedir("GET", `/api/productos/${prodA}/resenas`);
    return espera(!/\+52|"telefono"\s*:\s*"|"pais"/.test(a.texto + b.texto) && a.json.incompleta === false, `${a.texto} ${b.texto.slice(0, 120)}`);
  });
  await prueba("R", "cliente: cambiar contraseña pide la actual, la confirma y saca a los otros navegadores", async () => {
    const { correo } = await registrarCliente("cambio");
    const s1 = {};
    const s2 = {};
    await loginCliente(correo, PASS_CLIENTE, s1);
    await loginCliente(correo, PASS_CLIENTE, s2);
    const nueva = "Nueva-clave-cliente-2";
    const malaActual = await pedir("PUT", "/api/clientes/password", { sesion: s1, body: { actual: "Otra-cosa-1", nueva, confirmar: nueva } });
    const distinta = await pedir("PUT", "/api/clientes/password", { sesion: s1, body: { actual: PASS_CLIENTE, nueva, confirmar: `${nueva}x` } });
    const debil = await pedir("PUT", "/api/clientes/password", { sesion: s1, body: { actual: PASS_CLIENTE, nueva: "nueva-clave-2", confirmar: "nueva-clave-2" } });
    const ok = await pedir("PUT", "/api/clientes/password", { sesion: s1, body: { actual: PASS_CLIENTE, nueva, confirmar: nueva } });
    const vieja = await loginCliente(correo);
    const otra = await pedir("GET", "/api/clientes/sesion", { sesion: s2 });
    const sigue = await pedir("GET", "/api/clientes/sesion", { sesion: s1 });
    return espera(malaActual.status === 400 && distinta.status === 400 && debil.status === 400 && ok.status === 200 &&
      vieja.status === 401 && otra.json.autenticado === false && sigue.json.autenticado === true,
      [malaActual.status, distinta.status, debil.status, ok.status, vieja.status, otra.texto, sigue.texto].join(" "));
  });
  await prueba("R", "cliente: cambiar contraseña sin sesión → 401", async () => {
    const r = await pedir("PUT", "/api/clientes/password", { body: { actual: "a", nueva: "b", confirmar: "b" } });
    return espera(r.status === 401, r.status);
  });
  // Completar solo pide lo que falta (plan 2026-11-04): un teléfono que ya está no se cambia por ahí
  await prueba("R", "cliente: completar no cambia un teléfono que ya está, aunque llegue uno inválido", async () => {
    const r = await pedir("PUT", "/api/clientes/completar", { sesion: cli2.sesion, body: { pais: "MX", telefono: "123" } });
    return espera(r.status === 200 && r.json.incompleta === false && !/123/.test(JSON.stringify(r.json.falta)), `${r.status} ${r.texto}`);
  });

  // Necutools: correo opcional y login con usuario o correo
  const passC = "Clave-encargado-larga-1";
  const correoC = `enc-c-${SUFIJO}@prueba.local`;
  await prueba("R", "admin: crear usuario sin confirmar la contraseña → 400", async () => {
    const r = await pedir("POST", "/api/admin/usuarios", { sesion: dueno, body: { usuario: `sinconf-${SUFIJO}`, password: passC, rol: "encargado", tiendas: [A.id] } });
    return error400(r, /no coinciden/);
  });
  await prueba("R", "admin: contraseña sin carácter especial → 400", async () => {
    const r = await pedir("POST", "/api/admin/usuarios", { sesion: dueno, body: { usuario: `sinesp-${SUFIJO}`, password: "ClaveEncargado12", confirmar: "ClaveEncargado12", rol: "encargado", tiendas: [A.id] } });
    return error400(r, /especial/);
  });
  let encC = null;
  await prueba("R", "admin: crear usuario con correo", async () => {
    const r = await pedir("POST", "/api/admin/usuarios", { sesion: dueno, body: { usuario: `enc-c-${SUFIJO}`, correo: correoC, password: passC, confirmar: passC, rol: "encargado", tiendas: [A.id] } });
    encC = r.json && r.json.id;
    return espera(r.status === 201, `${r.status} ${r.texto}`);
  });
  await prueba("R", "admin: correo repetido → 409 y usuario repetido en mayúsculas → 409", async () => {
    const a = await pedir("POST", "/api/admin/usuarios", { sesion: dueno, body: { usuario: `enc-d-${SUFIJO}`, correo: correoC.toUpperCase(), password: passC, confirmar: passC, rol: "encargado", tiendas: [A.id] } });
    const b = await pedir("POST", "/api/admin/usuarios", { sesion: dueno, body: { usuario: `ENC-C-${SUFIJO}`, password: passC, confirmar: passC, rol: "encargado", tiendas: [A.id] } });
    return espera(a.status === 409 && b.status === 409, `${a.status} ${b.status}`);
  });
  await prueba("R", "admin: entra con el correo y con el usuario en mayúsculas", async () => {
    const a = await pedir("POST", "/api/auth/login", { body: { identificador: correoC.toUpperCase(), password: passC } });
    const b = await pedir("POST", "/api/auth/login", { body: { identificador: `ENC-C-${SUFIJO}`, password: passC } });
    const c = await pedir("POST", "/api/auth/login", { body: { usuario: `enc-c-${SUFIJO}`, password: passC } });
    return espera(a.status === 200 && b.status === 200 && c.status === 200, `${a.status} ${b.status} ${c.status}`);
  });
  await prueba("R", "admin: el freno por cuenta se comparte entre usuario y correo", async () => {
    const usuario = `enc-f-${SUFIJO}`;
    const correo = `${usuario}@prueba.local`;
    await pedir("POST", "/api/admin/usuarios", { sesion: dueno, body: { usuario, correo, password: passC, confirmar: passC, rol: "encargado", tiendas: [A.id] } });
    for (let i = 0; i < 5; i++) await pedir("POST", "/api/auth/login", { body: { identificador: usuario, password: `Mala-${i}` } });
    for (let i = 0; i < 5; i++) await pedir("POST", "/api/auth/login", { body: { identificador: correo, password: `Mala-${i}` } });
    const r = await pedir("POST", "/api/auth/login", { body: { identificador: usuario, password: passC } });
    return espera(r.status === 429, `${r.status} ${r.texto}`);
  });
  await prueba("R", "admin: mi-correo pide la contraseña actual", async () => {
    const s = {};
    await pedir("POST", "/api/auth/login", { sesion: s, body: { identificador: correoC, password: passC } });
    const mala = await pedir("PUT", "/api/admin/mi-correo", { sesion: s, body: { correo: `nuevo-${SUFIJO}@prueba.local`, password: "Mala-clave-1" } });
    const ok = await pedir("PUT", "/api/admin/mi-correo", { sesion: s, body: { correo: `nuevo-${SUFIJO}@prueba.local`, password: passC } });
    const yo = await pedir("GET", "/api/admin/yo", { sesion: s });
    return espera(mala.status === 400 && ok.status === 200 && yo.json.correo === `nuevo-${SUFIJO}@prueba.local`, `${mala.status} ${ok.status} ${yo.texto}`);
  });
  await prueba("R", "admin: reiniciar contraseña de otro exige confirmación", async () => {
    const r = await pedir("PUT", `/api/admin/usuarios/${encC}`, { sesion: dueno, body: { rol: "encargado", activo: true, tiendas: [A.id], password: "Otra-clave-larga-12" } });
    return error400(r, /no coinciden/);
  });

  // ---------- Correo y usuario: sin importar mayúsculas, pero sí los acentos ----------
  {
    const body = datosCliente("acento");
    await registrarConDatos(body);
    const entrar = identificador => pedir("POST", "/api/clientes/login", { body: { identificador, password: PASS_CLIENTE } });
    await prueba("C", "login cliente: el correo en mayúsculas entra", async () => {
      const r = await entrar(body.correo.toUpperCase());
      return espera(r.status === 200, `${r.status} ${r.texto}`);
    });
    await prueba("C", "login cliente: el usuario en mayúsculas entra", async () => {
      const r = await entrar(body.usuario.toUpperCase());
      return espera(r.status === 200, `${r.status} ${r.texto}`);
    });
    await prueba("C", "login cliente: el correo con acento (acénto-…) no es la misma cuenta → 401", async () => {
      const r = await entrar(body.correo.replace("acento", "acénto"));
      return espera(r.status === 401, `${r.status} ${r.texto}`);
    });
    await prueba("C", "login cliente: el usuario con acento no es la misma cuenta → 401", async () => {
      const r = await entrar(body.usuario.replace("acento", "acénto"));
      return espera(r.status === 401, `${r.status} ${r.texto}`);
    });
  }
  await prueba("C", "rutas privadas en mayúsculas (/api/Admin/yo) también van con no-store", async () => {
    const r = await pedir("GET", "/api/Admin/yo");
    return espera(/no-store/.test(r.headers.get("cache-control") || ""), r.headers.get("cache-control"));
  });

  // ---------- Código por correo y sesión de cliente sin vencimiento (plan 2026-10-30) ----------
  {
    const body = datosCliente("codigo");
    const s = {};
    const pide = await pedir("POST", "/api/clientes/registro", { body, sesion: s });
    await prueba("OTP", "registro: responde que falta el código, sin el código ni la cuenta", async () => {
      const codigo = await codigoDe(body.correo);
      const entra = await pedir("POST", "/api/clientes/login", { body: { identificador: body.usuario, password: PASS_CLIENTE } });
      return espera(pide.status === 200 && pide.json.codigo === true && !pide.texto.includes(codigo) && entra.status === 401,
        `${pide.status} ${pide.texto} / login ${entra.status}`);
    });
    await prueba("OTP", "el código no sirve en otro navegador → 410", async () => {
      const r = await pedir("POST", "/api/clientes/registro/codigo", { body: { codigo: await codigoDe(body.correo) } });
      return espera(r.status === 410, `${r.status} ${r.texto}`);
    });
    await prueba("OTP", "código equivocado → 401; 5 intentos lo anulan (410 aun con el correcto)", async () => {
      const bueno = await codigoDe(body.correo);
      const malo = String((Number(bueno) + 1) % 1e6).padStart(6, "0");
      const fallos = [];
      for (let i = 0; i < 5; i++) fallos.push((await pedir("POST", "/api/clientes/registro/codigo", { body: { codigo: malo }, sesion: s })).status);
      const r = await pedir("POST", "/api/clientes/registro/codigo", { body: { codigo: bueno }, sesion: s });
      return espera(fallos.every(x => x === 401) && r.status === 410, `${fallos.join(",")} ${r.status}`);
    });
    await prueba("OTP", "código con letras o incompleto → 400", async () => {
      const r = await pedir("POST", "/api/clientes/registro/codigo", { body: { codigo: "12a45" }, sesion: s });
      return espera(r.status === 400, `${r.status} ${r.texto}`);
    });
    const otro = datosCliente("codigo2");
    const s2 = {};
    await prueba("OTP", "registro con el código correcto crea la cuenta y entra sola; la cookie dura 400 días", async () => {
      const r = await registrarConDatos(otro, s2);
      const ses = await pedir("GET", "/api/clientes/sesion", { sesion: s2 });
      const vence = (r.galletas.find(c => /necutla\.sid=/.test(c)) || "").match(/Expires=([^;]+)/);
      const dias = vence ? (Date.parse(vence[1]) - Date.now()) / 864e5 : 0;
      return espera(r.status === 200 && r.json.autenticado === true && ses.json.autenticado === true && dias > 399,
        `${r.status} ${r.texto} ${ses.texto} ${dias}`);
    });
    await prueba("OTP", "el mismo código no sirve dos veces", async () => {
      const r = await pedir("POST", "/api/clientes/registro/codigo", { body: { codigo: await codigoDe(otro.correo) }, sesion: s2 });
      return espera(r.status === 410, `${r.status} ${r.texto}`);
    });
    await prueba("OTP", "entrar: la contraseña sola no inicia sesión", async () => {
      const s3 = {};
      const r = await pedir("POST", "/api/clientes/login", { body: { identificador: otro.usuario, password: PASS_CLIENTE }, sesion: s3 });
      const ses = await pedir("GET", "/api/clientes/sesion", { sesion: s3 });
      return espera(r.status === 200 && r.json.autenticado === false && ses.json.autenticado === false, `${r.texto} ${ses.texto}`);
    });
    await prueba("OTP", "restablecer: misma respuesta con un usuario que existe y uno que no", async () => {
      const a = await pedir("POST", "/api/clientes/restablecer", { body: { identificador: otro.usuario } });
      const b = await pedir("POST", "/api/clientes/restablecer", { body: { identificador: `nadie-${SUFIJO}` } });
      return espera(a.status === 200 && a.texto === b.texto, `${a.texto} / ${b.texto}`);
    });
    await prueba("OTP", "restablecer: con el código pone otra contraseña, entra y saca a los otros navegadores", async () => {
      const s4 = {};
      await new Promise(listo => setTimeout(listo, 300)); // el correo de restablecer sale después de responder
      const nueva = "Otra-clave-cliente-3";
      const pide2 = await pedir("POST", "/api/clientes/restablecer", { body: { identificador: otro.correo }, sesion: s4 });
      await new Promise(listo => setTimeout(listo, 300));
      const cod = await pedir("POST", "/api/clientes/restablecer/codigo", { body: { codigo: await codigoDe(otro.correo) }, sesion: s4 });
      const pw = await pedir("POST", "/api/clientes/restablecer/password", { body: { nueva, confirmar: nueva }, sesion: s4 });
      const fuera = await pedir("GET", "/api/clientes/sesion", { sesion: s2 });
      const vieja = await pedir("POST", "/api/clientes/login", { body: { identificador: otro.usuario, password: PASS_CLIENTE } });
      return espera(pide2.status === 200 && cod.status === 200 && pw.status === 200 && pw.json.autenticado === true &&
        fuera.json.autenticado === false && vieja.status === 401, [pide2.status, cod.status, pw.status, fuera.texto, vieja.status].join(" "));
    });
    await prueba("OTP", "restablecer: la contraseña nueva sin el código → 410", async () => {
      const r = await pedir("POST", "/api/clientes/restablecer/password", { body: { nueva: "Otra-clave-cliente-4", confirmar: "Otra-clave-cliente-4" } });
      return espera(r.status === 410, `${r.status} ${r.texto}`);
    });
    await prueba("OTP", "Necutools sigue con su cookie de 8 horas", async () => {
      const r = await pedir("POST", "/api/auth/login", { body: { usuario: DUENO, password: DUENO_PASS } });
      const vence = (r.galletas.find(c => /necutla\.sid=/.test(c)) || "").match(/Expires=([^;]+)/);
      const horas = vence ? (Date.parse(vence[1]) - Date.now()) / 36e5 : 99;
      return espera(r.status === 200 && horas <= 8.1, `${r.status} ${horas}`);
    });
  }

  // ---------- Casilla de edad y eliminar la cuenta (plan 2026-11-04-cumplimiento-legal-cuenta-y-edad) ----------
  {
    for (const [nombre, edad] of [["sin la casilla", undefined], ["con la casilla en texto", "true"], ["con la casilla en false", false]]) {
      await prueba("LEG", `registro ${nombre} → 400`, async () => {
        const body = datosCliente(`edad-${nombre.length}`);
        if (edad === undefined) delete body.edad; else body.edad = edad;
        const r = await pedir("POST", "/api/clientes/registro", { body });
        return espera(r.status === 400 && /casilla de edad/.test(r.texto), `${r.status} ${r.texto}`);
      });
    }
    const borrar = datosCliente("borrar");
    const sb = {};
    await registrarConDatos(borrar, sb);
    await prueba("LEG", "una cuenta nueva no queda incompleta", async () => {
      const r = await pedir("GET", "/api/clientes/sesion", { sesion: sb });
      return espera(r.json && r.json.incompleta === false && r.json.falta && r.json.falta.edad === false, r.texto);
    });
    await prueba("LEG", "eliminar sin sesión → 401", async () => {
      const a = await pedir("POST", "/api/clientes/eliminar");
      const b = await pedir("POST", "/api/clientes/eliminar/codigo", { body: { codigo: "123456" } });
      return espera(a.status === 401 && b.status === 401, `${a.status} ${b.status}`);
    });
    await pedir("PUT", `/api/productos/${prodA}/resena`, { sesion: sb, body: { calificacion: 4, comentario: "Opinión que se queda sin nombre" } });
    const pide = await pedir("POST", "/api/clientes/eliminar", { sesion: sb });
    const codigo = await codigoDe(borrar.correo);
    await prueba("LEG", "eliminar: responde que falta el código, sin mandarlo en la respuesta", async () =>
      espera(pide.status === 200 && pide.json.codigo === true && pide.json.proposito === "eliminar" && !pide.texto.includes(codigo), `${pide.status} ${pide.texto}`));
    await prueba("LEG", "el código de eliminar no sirve en la sesión de otra cuenta → 410", async () => {
      const r = await pedir("POST", "/api/clientes/eliminar/codigo", { body: { codigo }, sesion: cli1.sesion });
      const sigue = await pedir("GET", "/api/clientes/sesion", { sesion: cli1.sesion });
      return espera(r.status === 410 && sigue.json.autenticado === true, `${r.status} ${sigue.texto}`);
    });
    await prueba("LEG", "el código de eliminar no sirve para entrar → 410", async () => {
      const r = await pedir("POST", "/api/clientes/login/codigo", { body: { codigo }, sesion: sb });
      return espera(r.status === 410, `${r.status} ${r.texto}`);
    });
    await prueba("LEG", "código equivocado → 401 y la cuenta sigue", async () => {
      const malo = String((Number(codigo) + 1) % 1e6).padStart(6, "0");
      const r = await pedir("POST", "/api/clientes/eliminar/codigo", { body: { codigo: malo }, sesion: sb });
      const sigue = await pedir("GET", "/api/clientes/sesion", { sesion: sb });
      return espera(r.status === 401 && sigue.json.autenticado === true, `${r.status} ${sigue.texto}`);
    });
    await prueba("LEG", "con el código correcto se elimina, se cierra la sesión y la opinión queda sin nombre", async () => {
      const pide2 = await pedir("POST", "/api/clientes/eliminar", { sesion: sb });
      const r = await pedir("POST", "/api/clientes/eliminar/codigo", { body: { codigo: pide2.status === 200 ? await codigoDe(borrar.correo) : "" }, sesion: sb });
      const ses = await pedir("GET", "/api/clientes/sesion", { sesion: sb });
      const entra = await pedir("POST", "/api/clientes/login", { body: { identificador: borrar.usuario, password: PASS_CLIENTE } });
      const opiniones = await pedir("GET", `/api/productos/${prodA}/resenas`);
      return espera(r.status === 200 && r.json.eliminada === true && ses.json.autenticado === false && entra.status === 401
        && opiniones.texto.includes("Cliente de Necutla") && !opiniones.texto.includes(borrar.nombre),
        `${r.status} ${r.texto} ${ses.texto} ${entra.status}`);
    });
    await prueba("LEG", "el mismo correo y usuario se pueden registrar otra vez", async () => {
      const r = await registrarConDatos({ ...borrar }, {});
      return espera(r.status === 200 && r.json.autenticado === true, `${r.status} ${r.texto}`);
    });
  }

  // ---------- Groserías en lo que se publica (plan 2026-11-04-filtro-groserias) ----------
  {
    const grs = r => espera(r.status === 400 && /no se permiten en Necutla/.test(r.texto), `${r.status} ${r.texto}`);
    await prueba("GRS", "registro: nombre con groserías → 400", async () =>
      grs(await pedir("POST", "/api/clientes/registro", { body: datosCliente("grsnombre", { nombre: "Pinche Pend3jo" }) })));
    await prueba("GRS", "registro: usuario con una grosería pegada → 400", async () =>
      grs(await pedir("POST", "/api/clientes/registro", { body: datosCliente("grsusuario", { usuario: `elpendejo-${SUFIJO}` }) })));
    await prueba("GRS", "opinión con groserías (letras repetidas y separadas) → 400", async () =>
      grs(await pedir("PUT", `/api/productos/${prodA}/resena`, { sesion: cli1.sesion, body: { calificacion: 1, comentario: "Qué puuuta m i e r d a" } })));
    await prueba("GRS", "opinión en inglés con groserías → 400", async () =>
      grs(await pedir("PUT", `/api/productos/${prodA}/resena`, { sesion: cli1.sesion, body: { calificacion: 1, comentario: "This is bullsh1t" } })));
    await prueba("GRS", "opinión limpia con palabras parecidas (computadora, disputa, class) → 200", async () => {
      const r = await pedir("PUT", `/api/productos/${prodA}/resena`, { sesion: cli1.sesion, body: { calificacion: 5, comentario: "Computadora de primera class, sin disputa" } });
      return espera(r.status === 200 || r.status === 201, `${r.status} ${r.texto}`);
    });
    await prueba("GRS", "Necutools: nombre de producto → 400", async () =>
      grs(await pedir("POST", "/api/admin/productos", { sesion: dueno, body: { stand_id: A.id, tipo: "producto", nombre: "Playera chingona", precio: 1, stock: 1 } })));
    await prueba("GRS", "Necutools: descripción de producto → 400", async () =>
      grs(await pedir("POST", "/api/admin/productos", { sesion: dueno, body: { stand_id: A.id, tipo: "producto", nombre: "Playera", descripcion: "What the fuck", precio: 1, stock: 1 } })));
    await prueba("GRS", "Necutools: color → 400", async () =>
      grs(await pedir("POST", `/api/admin/productos/${prodA}/colores`, { sesion: dueno, body: { nombre: "Verga", hex: "#000000", stock: 1, imagen: dataUrl("image/png", PNG_1x1) } })));
    await prueba("GRS", "Necutools: subcategoría → 400", async () =>
      grs(await pedir("POST", `/api/admin/tiendas/${A.id}/subcategorias`, { sesion: dueno, body: { nombre: "Cabrones" } })));
    await prueba("GRS", "Necutools: nombre de la tienda → 400", async () =>
      grs(await pedir("PUT", `/api/admin/tiendas/${A.id}`, { sesion: dueno, body: { nombre: "P u t a" } })));
    await prueba("GRS", "Necutools: título de oferta → 400", async () =>
      grs(await pedir("POST", "/api/admin/ofertas", { sesion: dueno, body: { stand_id: A.id, tipo: "porcentaje", aplica: "tienda", valor: 10, titulo: "Oferta de mierda", dias: [1] } })));
    await prueba("GRS", "Necutools: título de promoción → 400", async () =>
      grs(await pedir("POST", "/api/admin/promociones", { sesion: dueno, body: { titulo: "Promo culera", precio: 10,
        inicio: "2026-01-01", fin: "2026-12-31", items: [{ producto_id: prodA, cantidad: 1 }] } })));
    await prueba("GRS", "Necutools: respuesta a una opinión → 400", async () => {
      const lista = (await pedir("GET", "/api/admin/resenas", { sesion: dueno })).json || [];
      const opinion = lista.find(o => o.producto_id === prodA);
      if (!opinion) return no("no hay opinión para responder");
      return grs(await pedir("PUT", `/api/admin/resenas/${opinion.id}`, { sesion: dueno, body: { respuesta: "No mames, mamón" } }));
    });
    await prueba("GRS", "Necutools: nombre limpio con palabras parecidas → 201", async () => {
      const r = await pedir("POST", "/api/admin/productos", { sesion: dueno, body: { stand_id: A.id, tipo: "producto", nombre: `Película y computadora ${SUFIJO}`, precio: 1, stock: 1 } });
      return espera(r.status === 201, `${r.status} ${r.texto}`);
    });
  }

  // ---------- Captcha (plan 2026-10-31-seguridad-turnstile-y-cloudflare-aparte) ----------
  const captchaActivo = Boolean(((await pedir("GET", "/api/config")).json || {}).captcha);
  await prueba("N11", "/api/config manda la llave pública del captcha", async () => espera(captchaActivo, "captcha vacío en app/config.php"));
  if (captchaActivo) {
    const rutasCaptcha = [
      ["POST", "/api/clientes/login", { identificador: "nadie", password: "x" }],
      ["POST", "/api/clientes/registro", datosCliente("captcha")],
      ["POST", "/api/clientes/restablecer", { identificador: "nadie" }],
      ["POST", "/api/clientes/codigo/reenviar", {}],
    ];
    for (const [metodo, ruta, body] of rutasCaptcha) {
      await prueba("N11", `${ruta} sin token del captcha → 400`, async () => {
        const r = await pedir(metodo, ruta, { body, sinCaptcha: true });
        return espera(r.status === 400 && /robot/.test(r.texto), `${r.status} ${r.texto}`);
      });
    }
    await prueba("N11", "opinión sin token del captcha → 400", async () => {
      const r = await pedir("PUT", `/api/productos/${prodA}/resena`, { sesion: cli1.sesion, sinCaptcha: true, body: { calificacion: 5, comentario: "Muy bueno, sin captcha" } });
      return espera(r.status === 400 && /robot/.test(r.texto), `${r.status} ${r.texto}`);
    });
    await prueba("N11", "un token de más de 2048 caracteres → 400 sin llamar a Cloudflare", async () => {
      const r = await pedir("POST", "/api/clientes/login", { sinCaptcha: true, body: { identificador: "nadie", password: "x", captcha: "a".repeat(3000) } });
      return espera(r.status === 400, `${r.status} ${r.texto}`);
    });
    // La llave secreta de prueba 1x… acepta cualquier token. El token inventado o reusado se prueba poniendo en
    // app/config.php el secret 2x0000000000000000000000000000000AA (siempre falla) o 3x… (token repetido): 400.
  }

  // ---------- Portada: cifras y opiniones reales (plan 2026-11-08-reels-botones-debounce-texto-y-portada) ----------
  await prueba("PRT", "el resumen de la portada no trae correos, teléfonos, usuarios ni contraseñas", async () => {
    const r = await pedir("GET", "/api/portada/resumen");
    const llaves = JSON.stringify(r.json).match(/"(correo|telefono|usuario|password|password_hash|cliente_id|email)"/);
    return espera(r.status === 200 && !llaves && !/@/.test(r.texto) && !/\d{10}/.test(r.texto), `${r.status} ${llaves} ${r.texto.slice(0, 200)}`);
  });
  await prueba("PRT", "el resumen solo se guarda en el navegador, por poco tiempo", async () => {
    const r = await pedir("GET", "/api/portada/resumen");
    return espera(/^private, max-age=\d+$/.test(r.headers.get("cache-control") || ""), r.headers.get("cache-control"));
  });
  await prueba("PRT", "los pedidos solo salen cuando son 20 o más", async () => {
    const r = await pedir("GET", "/api/portada/resumen");
    return espera(r.json.pedidos === null || r.json.pedidos >= 20, r.json.pedidos);
  });
  await prueba("PRT", "una opinión de 5 estrellas sale con el nombre (no el usuario); una de 2 no sale", async () => {
    const buena = `Me encantó la portada ${SUFIJO}`;
    const mala = `No me gustó nada ${SUFIJO}`;
    await pedir("PUT", `/api/productos/${prodA}/resena`, { body: { calificacion: 2, comentario: mala }, sesion: cli1.sesion });
    await pedir("PUT", `/api/productos/${prodA}/resena`, { body: { calificacion: 5, comentario: buena }, sesion: cli2.sesion });
    const r = await pedir("GET", "/api/portada/resumen");
    const recientes = r.json.recientes || [];
    const suya = recientes.find(x => x.comentario === buena);
    return espera(suya && suya.nombre === "cliente2" && !r.texto.includes(`cliente2-${SUFIJO}`) && !recientes.some(x => x.comentario === mala)
      && recientes.length <= 3 && suya.producto.id === prodA, r.texto.slice(0, 300));
  });

  // ---------- Productos de la portada (plan 2026-11-24-rediseno-tienda-en-linea) ----------
  await prueba("PRT", "los productos de la portada: máximo 10, sin datos de clientes ni números, en caché privada", async () => {
    const r = await pedir("GET", "/api/portada/productos");
    const lista = r.json?.productos || [];
    const llaves = JSON.stringify(r.json).match(/"(correo|telefono|usuario|password|password_hash|cliente_id|whatsapp|numeros|imagen)"/);
    return espera(r.status === 200 && ["pedidos", "nuevos"].includes(r.json.criterio) && lista.length <= 10 && !llaves
      && /^private, max-age=\d+$/.test(r.headers.get("cache-control") || "") && !/\d{10}/.test(r.texto),
      `${r.status} ${r.json?.criterio} ${lista.length} ${llaves} ${r.headers.get("cache-control")}`);
  });
  await prueba("PRT", "los productos de la portada no traen productos ocultos ni servicios", async () => {
    const r = await pedir("GET", "/api/portada/productos");
    const lista = r.json?.productos || [];
    return espera(lista.every(p => p.tipo === undefined || p.tipo === "producto") && lista.every(p => p.visible !== false),
      JSON.stringify(lista.map(p => [p.id, p.tipo, p.visible])));
  });
  // ---------- Nombre del cliente en la barra (plan 2026-11-24-cookies-metro-libros-y-nombre) ----------
  await prueba("NOM", "sin sesión la barra dice Mi cuenta y la página solo se guarda en el navegador", async () => {
    const r = await pedir("GET", "/t/" + A.slug, { origin: null });
    return espera(r.status === 200 && /<span class="barra-texto">Mi cuenta<\/span>/.test(r.texto) && !/barra-nombre/.test(r.texto)
      && /^private, no-cache$/.test(r.headers.get("cache-control") || ""), `${r.status} ${r.headers.get("cache-control")}`);
  });
  await prueba("NOM", "con sesión sale solo su primer nombre, no el de otro cliente, y la página no renueva la sesión", async () => {
    const [uno, dos] = await Promise.all([pedir("GET", "/", { sesion: cli1.sesion, origin: null }), pedir("GET", "/", { sesion: cli2.sesion, origin: null })]);
    const nombre = t => (t.match(/<span class="barra-texto barra-nombre">([^<]*)<\/span>/) || [])[1];
    return espera(nombre(uno.texto) === "cliente1" && nombre(dos.texto) === "cliente2" && !uno.texto.includes("cliente2")
      && !uno.galletas.length && !dos.galletas.length && !uno.texto.includes(`cliente1-${SUFIJO}`),
      `${nombre(uno.texto)} ${nombre(dos.texto)} ${uno.galletas.length}`);
  });
  await prueba("NOM", "una cookie de sesión inventada no rompe la página ni muestra nombre", async () => {
    const r = await pedir("GET", "/", { origin: null, headers: { Cookie: "necutla.sid=" + "a".repeat(43) } });
    return espera(r.status === 200 && !/barra-nombre/.test(r.texto), r.status);
  });

  await prueba("PRT", "los productos de la portada no aceptan escribir", async () => {
    const r = await pedir("POST", "/api/portada/productos", { body: {} });
    return espera([403, 404, 405].includes(r.status), r.status);
  });

  // ---------- Carrusel de cada color (plan 2026-11-09-fotos-editor-carrusel-color-y-footer) ----------
  const productoColor = await ctx.producto(A);
  const colorA = (await pedir("POST", `/api/admin/productos/${productoColor}/colores`, { sesion: dueno,
    body: { nombre: "Negro", hex: "#112233", stock: 3, imagen: dataUrl("image/png", PNG_1x1) } })).json.id;
  const fotoColor = { imagen: dataUrl("image/png", PNG_1x1) };
  // Encargado nuevo de la tienda B: las pruebas de arriba pueden haber cerrado la sesión de encB
  const creado = await pedir("POST", "/api/admin/usuarios", { sesion: dueno,
    body: { usuario: `foto-b-${SUFIJO}`, password: ctx.pass, confirmar: ctx.pass, rol: "encargado", tiendas: [B.id] } });
  const encAjeno = await loginAdmin(`foto-b-${SUFIJO}`, ctx.pass);
  const sesionAjena = (await pedir("GET", "/api/auth/sesion", { sesion: encAjeno })).texto;
  await prueba("CFO", "el encargado ajeno solo tiene la tienda B", async () =>
    espera(creado.status === 201 && JSON.parse(sesionAjena).tiendas.join() === String(B.id), `${creado.status} ${creado.texto.slice(0, 120)} ${sesionAjena} A=${A.id} B=${B.id}`));
  await prueba("CFO", "sin sesión no se agregan, ordenan ni borran fotos de un color", async () => {
    const [a, b, c] = await Promise.all([pedir("POST", `/api/admin/colores/${colorA}/fotos`, { body: fotoColor }),
      pedir("PUT", `/api/admin/colores/${colorA}/fotos/orden`, { body: { ids: [] } }), pedir("DELETE", "/api/admin/color-fotos/1")]);
    return espera(a.status === 401 && b.status === 401 && c.status === 401, `${a.status} ${b.status} ${c.status}`);
  });
  await prueba("CFO", "un encargado de otra tienda no toca las fotos del color", async () => {
    const r = await pedir("POST", `/api/admin/colores/${colorA}/fotos`, { body: fotoColor, sesion: encAjeno });
    return espera(r.status === 403, r.status);
  });
  await prueba("CFO", "imagen falsa en la foto de un color → 400", async () => {
    const r = await pedir("POST", `/api/admin/colores/${colorA}/fotos`, { sesion: dueno,
      body: { imagen: dataUrl("image/png", Buffer.from("<script>alert(1)</script>")) } });
    return espera(r.status === 400, r.status);
  });
  const fotosDelColor = [];
  await prueba("CFO", "el encargado de la tienda agrega hasta 5 y la sexta → 400", async () => {
    for (let i = 0; i < 5; i++) fotosDelColor.push((await pedir("POST", `/api/admin/colores/${colorA}/fotos`, { body: fotoColor, sesion: encA })).json.id);
    const r = await pedir("POST", `/api/admin/colores/${colorA}/fotos`, { body: fotoColor, sesion: encA });
    return espera(fotosDelColor.every(Boolean) && r.status === 400, `${fotosDelColor} ${r.status}`);
  });
  await prueba("CFO", "el orden solo acepta las fotos de ese color", async () => {
    const r = await pedir("PUT", `/api/admin/colores/${colorA}/fotos/orden`, { sesion: dueno, body: { ids: [...fotosDelColor.slice(1), 999999999] } });
    return espera(r.status === 400, r.status);
  });
  await prueba("CFO", "un encargado de otra tienda no borra la foto", async () => {
    const r = await pedir("DELETE", `/api/admin/color-fotos/${fotosDelColor[0]}`, { sesion: encAjeno });
    return espera(r.status === 403, r.status);
  });
  await prueba("CFO", "la foto de un producto oculto no se ve sin sesión", async () => {
    const url = `/api/colores/${colorA}/fotos/${fotosDelColor[0]}`;
    const visible = await pedir("GET", url);
    await pedir("PUT", `/api/admin/productos/${productoColor}`, { sesion: dueno, body: { stand_id: A.id, tipo: "producto", nombre: `Prueba seguridad ${SUFIJO}`, precio: 50, stock: 100, visible: false } });
    const oculta = await pedir("GET", url);
    await pedir("PUT", `/api/admin/productos/${productoColor}`, { sesion: dueno, body: { stand_id: A.id, tipo: "producto", nombre: `Prueba seguridad ${SUFIJO}`, precio: 50, stock: 100, visible: true } });
    return espera(visible.status === 200 && oculta.status === 404, `${visible.status} ${oculta.status}`);
  });
  await prueba("CFO", "una foto solo se pide con su propio color", async () => {
    const r = await pedir("GET", `/api/colores/${colorA + 999999}/fotos/${fotosDelColor[0]}`);
    return espera(r.status === 404, r.status);
  });
  await prueba("CFO", "al borrar el color se borran sus fotos", async () => {
    await pedir("DELETE", `/api/admin/colores/${colorA}`, { sesion: dueno });
    const r = await pedir("GET", `/api/colores/${colorA}/fotos/${fotosDelColor[0]}`);
    return espera(r.status === 404, r.status);
  });

  // ---------- Carrusel de los servicios (plan 2026-11-21-servicios-carrusel-y-mensaje-whatsapp) ----------
  const servicioFotos = await ctx.producto(A, { tipo: "servicio", precio_modo: "fijo", stock: undefined });
  const fotosDelServicio = [];
  await prueba("SRV", "sin sesión no se agregan fotos a un servicio", async () => {
    const r = await pedir("POST", `/api/admin/productos/${servicioFotos}/fotos`, { body: fotoColor });
    return espera(r.status === 401, r.status);
  });
  await prueba("SRV", "un encargado de otra tienda no agrega fotos al servicio", async () => {
    const r = await pedir("POST", `/api/admin/productos/${servicioFotos}/fotos`, { body: fotoColor, sesion: encAjeno });
    return espera(r.status === 403, r.status);
  });
  await prueba("SRV", "imagen falsa en la foto de un servicio → 400", async () => {
    const r = await pedir("POST", `/api/admin/productos/${servicioFotos}/fotos`, { sesion: dueno,
      body: { imagen: dataUrl("image/png", Buffer.from("<script>alert(1)</script>")) } });
    return espera(r.status === 400, r.status);
  });
  await prueba("SRV", "el encargado de la tienda agrega hasta 5 al servicio y la sexta → 400", async () => {
    for (let i = 0; i < 5; i++) fotosDelServicio.push((await pedir("POST", `/api/admin/productos/${servicioFotos}/fotos`, { body: fotoColor, sesion: encA })).json.id);
    const r = await pedir("POST", `/api/admin/productos/${servicioFotos}/fotos`, { body: fotoColor, sesion: encA });
    return espera(fotosDelServicio.every(Boolean) && r.status === 400 && /Un servicio/.test(r.json.error), `${fotosDelServicio} ${r.status}`);
  });
  await prueba("SRV", "las fotos del servicio salen en su detalle y en su tienda", async () => {
    const [detalle, tienda] = await Promise.all([pedir("GET", `/api/productos/${servicioFotos}`), pedir("GET", `/api/stands/${A.slug}`)]);
    const enTienda = (tienda.json.servicios || []).find(s => s.id === servicioFotos);
    return espera(detalle.json.fotos.length === 5 && enTienda && enTienda.fotos.length === 5, `${detalle.json.fotos.length} ${enTienda && enTienda.fotos.length}`);
  });
  await prueba("SRV", "un encargado de otra tienda no borra la foto del servicio", async () => {
    const r = await pedir("DELETE", `/api/admin/fotos/${fotosDelServicio[0]}`, { sesion: encAjeno });
    return espera(r.status === 403, r.status);
  });

  // ---------- Mis pedidos (plan 2026-11-22-app-nativa-mis-pedidos-y-descarga) ----------
  await prueba("MPD", "Mis pedidos sin sesión → 401", async () => {
    const r = await pedir("GET", "/api/clientes/pedidos", { sesion: {} });
    return espera(r.status === 401, r.status);
  });
  await prueba("MPD", "cada cliente ve solo sus pedidos con su nota, sin la nota ajena ni la huella, y sin caché", async () => {
    const yo = (await registrarCliente("mispedidos")).sesion;
    const otro = (await registrarCliente("ajeno")).sesion;
    const mio = await pedir("POST", "/api/pedidos", { sesion: yo, body: pedidoDe(A, prodA, 13) });
    const suyo = await pedir("POST", "/api/pedidos", { sesion: otro, body: pedidoDe(A, prodA, 14) });
    await pedir("PUT", `/api/admin/pedidos/${mio.json.id}`, { body: { nota: "Nota para ti de la tienda" }, sesion: dueno });
    await pedir("PUT", `/api/admin/pedidos/${suyo.json.id}`, { body: { nota: "Nota del pedido ajeno" }, sesion: dueno });
    const r = await pedir("GET", "/api/clientes/pedidos", { sesion: yo });
    const ids = (r.json.pedidos || []).map(p => p.id);
    return espera(r.status === 200 && ids.length === 1 && ids[0] === mio.json.id && !ids.includes(suyo.json.id)
      && r.json.pedidos[0].nota === "Nota para ti de la tienda" && !r.texto.includes("Nota del pedido ajeno") && !r.texto.includes("huella") && r.headers.get("cache-control") === "no-store"
      && r.json.pedidos[0].estado === "por_confirmar" && r.json.pedidos[0].items[0].cantidad === 13, `${r.status} ${r.texto.slice(0, 200)}`);
  });
  for (const malo of ["0", "-1", "abc", "1 OR 1=1", "99999999999"]) {
    await prueba("MPD", `Mis pedidos con ?antes=${malo} → 400`, async () => {
      const r = await pedir("GET", `/api/clientes/pedidos?antes=${encodeURIComponent(malo)}`, { sesion: comprador });
      return espera(r.status === 400, r.status);
    });
  }

  // ---------- Avisos de pedidos (plan 2026-11-22-icono-actualizador-y-notificaciones) ----------
  // Llaves válidas de un "navegador" de prueba. Cada suscripción se quita al final, para no mandar nada a Google.
  const ecdh = require("crypto").createECDH("prime256v1");
  ecdh.generateKeys();
  const b64u = b => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const llavesNav = { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(require("crypto").randomBytes(16)) };
  const endpointPrueba = `https://fcm.googleapis.com/fcm/send/prueba-seguridad-${SUFIJO}`;
  await prueba("NOT", "la llave pública de avisos es pública y sin caché", async () => {
    const r = await pedir("GET", "/api/notificaciones/llave");
    return espera(r.status === 200 && (r.json.llave === null || /^[A-Za-z0-9_-]{87}$/.test(r.json.llave)) && r.headers.get("cache-control") === "no-store",
      `${r.status} ${r.headers.get("cache-control")}`);
  });
  await prueba("NOT", "suscribirse sin sesión → 401", async () => {
    const r = await pedir("POST", "/api/notificaciones/suscribir", { sesion: {}, body: { para: "cliente", tipo: "web", endpoint: endpointPrueba, ...llavesNav } });
    return espera(r.status === 401, r.status);
  });
  await prueba("NOT", "un cliente no se suscribe como admin → 401", async () => {
    const r = await pedir("POST", "/api/notificaciones/suscribir", { sesion: comprador, body: { para: "admin", tipo: "web", endpoint: endpointPrueba, ...llavesNav } });
    return espera(r.status === 401, r.status);
  });
  // El servidor manda a esa dirección: solo se aceptan los servicios de push de los navegadores (sin SSRF)
  for (const malo of ["https://evil.example/push", "http://fcm.googleapis.com/fcm/send/x", "https://127.0.0.1/push", "https://fcm.googleapis.com:8443/x",
    "https://user@fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.example/x", "javascript:alert(1)", "x".repeat(800)]) {
    await prueba("NOT", `endpoint no permitido (${malo.slice(0, 40)}) → 400`, async () => {
      const r = await pedir("POST", "/api/notificaciones/suscribir", { sesion: comprador, body: { para: "cliente", tipo: "web", endpoint: malo, ...llavesNav } });
      return espera(r.status === 400, `${r.status} ${r.texto.slice(0, 120)}`);
    });
  }
  for (const [campo, valor] of [["p256dh", "AAAA"], ["p256dh", b64u(Buffer.alloc(65, 1))], ["auth", "corto"], ["auth", "!!!!"]]) {
    await prueba("NOT", `llaves inválidas (${campo}) → 400`, async () => {
      const r = await pedir("POST", "/api/notificaciones/suscribir", { sesion: comprador, body: { para: "cliente", tipo: "web", endpoint: endpointPrueba, ...llavesNav, [campo]: valor } });
      return espera(r.status === 400, `${r.status} ${r.texto.slice(0, 120)}`);
    });
  }
  for (const malo of ["corto", "con espacios en el token de la app", "<script>x</script>aaaaaaaaaaaaaa", "a".repeat(501)]) {
    await prueba("NOT", `token de la app inválido (${malo.slice(0, 20)}) → 400`, async () => {
      const r = await pedir("POST", "/api/notificaciones/suscribir", { sesion: comprador, body: { para: "cliente", tipo: "fcm", token: malo } });
      return espera(r.status === 400, r.status);
    });
  }
  await prueba("NOT", "tipo desconocido → 400", async () => {
    const r = await pedir("POST", "/api/notificaciones/suscribir", { sesion: comprador, body: { para: "cliente", tipo: "sms", endpoint: endpointPrueba } });
    return espera(r.status === 400, r.status);
  });
  await prueba("NOT", "suscribirse y quitarse con sesión (sin caché)", async () => {
    const r = await pedir("POST", "/api/notificaciones/suscribir", { sesion: comprador, body: { para: "cliente", tipo: "web", endpoint: endpointPrueba, ...llavesNav } });
    const q = await pedir("POST", "/api/notificaciones/quitar", { sesion: comprador, body: { para: "cliente", tipo: "web", endpoint: endpointPrueba } });
    return espera(r.status === 200 && q.status === 200 && r.headers.get("cache-control") === "no-store", `${r.status} ${q.status} ${r.texto.slice(0, 120)}`);
  });
  await prueba("NOT", "quitar sin sesión con el destino exacto → 200 (la sesión pudo vencer) y desde otro origen → 403", async () => {
    const a = await pedir("POST", "/api/notificaciones/quitar", { sesion: {}, body: { para: "cliente", tipo: "web", endpoint: endpointPrueba } });
    const b = await pedir("POST", "/api/notificaciones/quitar", { sesion: comprador, origin: "https://evil.example", body: { para: "cliente", tipo: "web", endpoint: endpointPrueba } });
    const c = await pedir("POST", "/api/notificaciones/quitar", { sesion: {}, body: { para: "cliente", tipo: "web" } });
    return espera(a.status === 200 && b.status === 403 && c.status === 400, `${a.status} ${b.status} ${c.status}`);
  });

  // ---------- Caché de fotos (plan 2026-11-11-carga-progresiva-y-cache-de-fotos) ----------
  const datosFoto = { stand_id: A.id, tipo: "producto", nombre: `Prueba seguridad ${SUFIJO}`, stock: 100, visible: true };
  const prodFoto = await ctx.producto(A, { imagen: dataUrl("image/png", PNG_1x1) });
  const urlFoto = async () => (await pedir("GET", `/api/productos/${prodFoto}`)).json.imagen_url;
  const fotoInicial = await urlFoto();
  await prueba("FOT", "foto con su versión: un año, ETag y sin tocar la sesión aunque llegue con cookie", async () => {
    const r = await pedir("GET", fotoInicial, { sesion: { cookie: dueno.cookie } });
    return espera(r.status === 200 && /max-age=31536000/.test(r.headers.get("cache-control")) && /immutable/.test(r.headers.get("cache-control"))
      && r.headers.get("etag") && !r.galletas.length, `${r.status} ${r.headers.get("cache-control")} ${r.headers.get("etag")} ${r.galletas.length}`);
  });
  await prueba("FOT", "con If-None-Match de la misma foto → 304 sin cuerpo", async () => {
    const etag = (await pedir("GET", fotoInicial)).headers.get("etag");
    const r = await pedir("GET", fotoInicial, { headers: { "If-None-Match": etag } });
    return espera(r.status === 304 && r.buf.length === 0, `${r.status} ${r.buf.length}`);
  });
  await prueba("FOT", "versión vieja o sin ?v= → solo 5 minutos", async () => {
    const [a, b] = await Promise.all([pedir("GET", fotoInicial.replace(/\?v=.*/, "?v=vieja")), pedir("GET", fotoInicial.replace(/\?v=.*/, ""))]);
    return espera(a.status === 200 && b.status === 200 && /max-age=300\b/.test(a.headers.get("cache-control")) && /max-age=300\b/.test(b.headers.get("cache-control")),
      `${a.headers.get("cache-control")} | ${b.headers.get("cache-control")}`);
  });
  await prueba("FOT", "cambiar el precio no cambia la dirección de la foto; cambiar la foto sí", async () => {
    await pedir("PUT", `/api/admin/productos/${prodFoto}`, { sesion: dueno, body: { ...datosFoto, precio: 77 } });
    const trasPrecio = await urlFoto();
    await pedir("PUT", `/api/admin/productos/${prodFoto}`, { sesion: dueno, body: { ...datosFoto, precio: 77, imagen: dataUrl("image/jpeg", jpegConExif()) } });
    const trasFoto = await urlFoto();
    return espera(trasPrecio === fotoInicial && trasFoto !== fotoInicial && /\?v=[0-9a-f]{12}$/.test(trasFoto), `${fotoInicial} ${trasPrecio} ${trasFoto}`);
  });
  await prueba("FOT", "foto de un producto oculto: 404 sin sesión, sin caché con el dueño", async () => {
    const url = await urlFoto();
    await pedir("PUT", `/api/admin/productos/${prodFoto}`, { sesion: dueno, body: { ...datosFoto, precio: 77, visible: false } });
    const [sin, con] = await Promise.all([pedir("GET", url), pedir("GET", url, { sesion: { cookie: dueno.cookie } })]);
    return espera(sin.status === 404 && con.status === 200 && /no-store/.test(con.headers.get("cache-control")),
      `${sin.status} ${con.status} ${con.headers.get("cache-control")}`);
  });
  await prueba("FOT", "las fotos no gastan el límite de 300 peticiones de la API", async () => {
    const ip = nuevaIp();
    for (let i = 0; i < 31; i++) await Promise.all(Array.from({ length: 10 }, () => pedir("GET", fotoInicial, { ip })));
    const r = await pedir("GET", "/api/stands", { ip });
    return espera(r.status === 200, r.status);
  });

  // ---------- Auditoría con la skill de Cloudflare (plan 2026-12-09-auditoria-de-seguridad-cloudflare) ----------
  {
    const passCfa = "Clave-cfa-larga-12345";
    const nuevoAdmin = async nombre => {
      const r = await pedir("POST", "/api/admin/usuarios", {
        body: { usuario: `${nombre}-${SUFIJO}`, password: passCfa, confirmar: passCfa, rol: "encargado", tiendas: [A.id] }, sesion: dueno });
      if (r.status !== 201) throw new Error(`crear ${nombre}: ${r.status} ${r.texto}`);
      return { usuario: `${nombre}-${SUFIJO}`, id: r.json.id };
    };

    await prueba("CFA", "cambiar la contraseña de Necutools saca a las otras sesiones de esa cuenta y no las revive", async () => {
      const a = await nuevoAdmin("cfa-pass");
      const s1 = await loginAdmin(a.usuario, passCfa);
      const s2 = await loginAdmin(a.usuario, passCfa);
      const nueva = "Otra-clave-cfa-67890";
      const cambio = await pedir("PUT", "/api/admin/mi-password", { sesion: s1, body: { actual: passCfa, nueva, confirmar: nueva } });
      const [yo1, yo2] = await Promise.all([pedir("GET", "/api/admin/yo", { sesion: s1 }), pedir("GET", "/api/admin/yo", { sesion: s2 })]);
      return espera(cambio.status === 200 && yo1.status === 200 && yo2.status === 401, [cambio.status, yo1.status, yo2.status].join(" "));
    });

    await prueba("CFA", "escribir \"id:<número>\" como usuario no bloquea la cuenta con ese id", async () => {
      const a = await nuevoAdmin("cfa-freno");
      for (let i = 0; i < 12; i++) await pedir("POST", "/api/auth/login", { body: { usuario: `id:${a.id}`, password: `mala-${i}` } });
      const r = await pedir("POST", "/api/auth/login", { body: { usuario: a.usuario, password: passCfa } });
      return espera(r.status === 200, `${r.status} ${r.texto.slice(0, 120)}`);
    });

    await prueba("CFA", "el código de entrar es de cada navegador: pedir otro en otro navegador no borra el primero", async () => {
      const { correo } = await registrarCliente("cfa-codigo");
      const sA = {}, sB = {};
      const a = await pedir("POST", "/api/clientes/login", { body: { identificador: correo, password: PASS_CLIENTE }, sesion: sA });
      const codA = await codigoDe(correo);
      await new Promise(listo => setTimeout(listo, 1100));
      const b = await pedir("POST", "/api/clientes/login", { body: { identificador: correo, password: PASS_CLIENTE }, sesion: sB });
      const malos = [];
      for (let i = 0; i < 4; i++) malos.push((await pedir("POST", "/api/clientes/login/codigo", { body: { codigo: "000000" }, sesion: sB })).status);
      const okA = await pedir("POST", "/api/clientes/login/codigo", { body: { codigo: codA }, sesion: sA });
      return espera(a.status === 200 && b.status === 200 && okA.status === 200 && okA.json.autenticado === true,
        [a.status, b.status, malos.join(","), okA.status, okA.texto.slice(0, 100)].join(" "));
    });

    await prueba("CFA", "el permiso de restablecer deja de servir si la contraseña cambió mientras tanto", async () => {
      const { sesion: dentro, correo } = await registrarCliente("cfa-reset");
      const sR = {};
      await new Promise(listo => setTimeout(listo, 300));
      const pide = await pedir("POST", "/api/clientes/restablecer", { body: { identificador: correo }, sesion: sR });
      await new Promise(listo => setTimeout(listo, 300));
      const cod = await pedir("POST", "/api/clientes/restablecer/codigo", { body: { codigo: await codigoDe(correo) }, sesion: sR });
      const nueva = "Otra-clave-cfa-cliente-1";
      const cambio = await pedir("PUT", "/api/clientes/password", { sesion: dentro, body: { actual: PASS_CLIENTE, nueva, confirmar: nueva } });
      const otra = "Otra-clave-cfa-cliente-2";
      const pw = await pedir("POST", "/api/clientes/restablecer/password", { body: { nueva: otra, confirmar: otra }, sesion: sR });
      const entra = await pedir("POST", "/api/clientes/login", { body: { identificador: correo, password: nueva } });
      return espera(pide.status === 200 && cod.status === 200 && cambio.status === 200 && pw.status === 410 && entra.status === 200,
        [pide.status, cod.status, cambio.status, pw.status, entra.status].join(" "));
    });

    await prueba("CFA", "una tienda tiene tope de 50 subcategorías", async () => {
      const creadas = [];
      let ultimo = null;
      for (let i = 0; i < 60; i++) {
        ultimo = await pedir("POST", `/api/admin/tiendas/${A.id}/subcategorias`, { sesion: dueno, body: { nombre: `Sub cfa ${SUFIJO} ${i}` } });
        if (ultimo.status !== 201) break;
        creadas.push(ultimo.json.id);
      }
      for (const id of creadas) await pedir("DELETE", `/api/admin/subcategorias/${id}`, { sesion: dueno });
      return espera(ultimo.status === 400 && /hasta 50/.test(ultimo.texto), `${creadas.length} creadas, ${ultimo.status} ${ultimo.texto.slice(0, 100)}`);
    });

    await prueba("CFA", "la foto pierde lo que va después del fin de la imagen y los trozos privados", async () => {
      const secreto = Buffer.from(`SECRETO-CFA-${SUFIJO}`);
      const crc = buf => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
      const tipo = Buffer.from("prIv");
      const largo = Buffer.alloc(4); largo.writeUInt32BE(secreto.length);
      const suma = Buffer.alloc(4); suma.writeUInt32BE(crc(Buffer.concat([tipo, secreto])));
      const png = Buffer.concat([PNG_1x1.subarray(0, PNG_1x1.length - 12), largo, tipo, secreto, suma, PNG_1x1.subarray(PNG_1x1.length - 12), secreto]);
      const jpg = Buffer.concat([jpegConExif(), Buffer.from([0xff, 0xd9]), secreto]); // con su fin de imagen y algo escondido después
      const malos = [];
      for (const [mime, buf] of [["image/png", png], ["image/jpeg", jpg]]) {
        const id = await ctx.producto(A, { imagen: dataUrl(mime, buf) });
        const url = (await pedir("GET", `/api/productos/${id}`)).json.imagen_url;
        const r = await pedir("GET", url);
        if (r.status !== 200 || r.buf.includes(secreto)) malos.push(`${mime} ${r.status}`);
      }
      return espera(!malos.length, malos.join(", "));
    });

    await prueba("CFA", "una opinión que la tienda ocultó sigue oculta si la borran y la publican otra vez", async () => {
      const prod = await ctx.producto(A);
      const texto = `Opinión de prueba cfa ${SUFIJO}`;
      await pedir("PUT", `/api/productos/${prod}/resena`, { sesion: cli2.sesion, body: { calificacion: 4, comentario: texto } });
      const lista = (await pedir("GET", `/api/admin/resenas?stand=${A.id}`, { sesion: dueno })).json;
      const suya = (Array.isArray(lista) ? lista : (lista && lista.resenas) || []).find(x => x.comentario === texto);
      if (!suya) return no("no apareció en Necutools");
      const oculta = await pedir("PUT", `/api/admin/resenas/${suya.id}`, { sesion: dueno, body: { visible: false } });
      await pedir("DELETE", `/api/productos/${prod}/resena`, { sesion: cli2.sesion });
      await pedir("PUT", `/api/productos/${prod}/resena`, { sesion: cli2.sesion, body: { calificacion: 5, comentario: texto } });
      const publica = await pedir("GET", `/api/productos/${prod}/resenas`);
      return espera(oculta.status === 200 && !publica.texto.includes(texto), `${oculta.status} ${publica.texto.slice(0, 160)}`);
    });
  }

  // ---------- Nada oculto ni borrado se alcanza (plan 2026-12-14-direcciones-de-tiendas-borradas) ----------
  {
    const nombre = `Tienda apagada ${SUFIJO}`;
    const datos = { nombre, descripcion: "Prueba de tienda apagada", visible: true, imagen: dataUrl("image/png", PNG_1x1) };
    const nueva = await pedir("POST", "/api/admin/tiendas", { sesion: dueno, body: datos });
    const T = nueva.json || {};
    const articulo = `Articulo apagado ${SUFIJO}`;
    const pid = await ctx.producto(T, { nombre: articulo, imagen: dataUrl("image/png", PNG_1x1) });
    const color = await pedir("POST", `/api/admin/productos/${pid}/colores`, { sesion: dueno, body: { nombre: "Rojo", hex: "#112233", stock: 5, imagen: dataUrl("image/png", PNG_1x1) } });
    const directas = [`/t/${T.slug}`, `/p/${pid}`, `/api/stands/${T.slug}`, `/api/stands/${T.id}/portada`, `/api/stands/${T.id}/vista`,
      `/api/productos/${pid}`, `/api/productos/${pid}/imagen`, `/api/productos/${pid}/resenas`, `/api/colores/${color.json?.id}/imagen`];
    const listas = ["/", "/api/stands", "/api/hoy", "/api/vitrina", "/api/promociones", "/api/portada/resumen", "/api/portada/productos",
      `/api/buscar?q=${encodeURIComponent(articulo)}`];
    // Devuelve lo que todavía se alcanza; el sitemap va aparte porque se guarda una hora
    const alcanzables = async () => {
      const malos = [];
      for (const ruta of directas) { const r = await pedir("GET", ruta); if (r.status !== 404) malos.push(`${ruta} ${r.status}`); }
      for (const ruta of listas) {
        const r = await pedir("GET", ruta);
        if (r.status !== 200 || r.texto.includes(nombre) || r.texto.includes(articulo) || r.texto.includes(`/t/${T.slug}`)) malos.push(`${ruta} ${r.status}`);
      }
      const carrito = await pedir("POST", "/api/carrito/precios", { body: { items: [{ tipo: "producto", id: pid, cantidad: 1 }] } });
      if (carrito.texto.includes(articulo)) malos.push("carrito");
      return malos;
    };
    const paginaLimpia = r => r.status === 404 && /no está en Necutla<\/h1>/.test(r.texto) && /name="robots" content="noindex"/.test(r.texto)
      && !/id="store-title"|id="producto-nombre"|cloudflareinsights|etiquetas\.js|property="og:url"|rel="canonical"/.test(r.texto)
      && !r.texto.includes(nombre) && !r.texto.includes(articulo);

    await prueba("APA", "con la tienda visible, sus direcciones sí abren (control de la prueba)", async () => {
      const malos = [];
      for (const ruta of directas) { const r = await pedir("GET", ruta); if (r.status !== 200) malos.push(`${ruta} ${r.status}`); }
      const busca = await pedir("GET", listas[listas.length - 1]);
      const tiendas = await pedir("GET", "/api/stands");
      return espera(nueva.status === 201 && !malos.length && busca.texto.includes(articulo) && tiendas.texto.includes(nombre), malos.join(", ") || `busca ${busca.status}`);
    });
    await pedir("PUT", `/api/admin/tiendas/${T.id}`, { sesion: dueno, body: { ...datos, imagen: undefined, slug: T.slug, visible: false } });
    await prueba("APA", "tienda oculta: nada suyo se alcanza (página, API, fotos, listas, búsqueda, carrito)", async () => {
      const malos = await alcanzables();
      return espera(!malos.length, malos.join(", "));
    });
    await prueba("APA", "tienda y producto ocultos: sale la página de no está, sin la plantilla, sin medir y sin decir qué hay", async () => {
      const [t, p] = [await pedir("GET", `/t/${T.slug}`), await pedir("GET", `/p/${pid}`)];
      return espera(paginaLimpia(t) && paginaLimpia(p), `${t.status} ${p.status}`);
    });
    await prueba("APA", "tienda oculta: no se le puede pedir", async () => {
      const r = await pedir("POST", "/api/pedidos", { body: { items: [{ tipo: "producto", id: pid, cantidad: 1 }] } });
      return espera(r.status >= 400 && r.status < 500 && !r.texto.includes(articulo), `${r.status} ${r.texto.slice(0, 120)}`);
    });
    const borrado = await pedir("DELETE", `/api/admin/productos/${pid}`, { sesion: dueno });
    const borrada = await pedir("DELETE", `/api/admin/tiendas/${T.id}`, { sesion: dueno });
    await prueba("APA", "tienda borrada: nada suyo se alcanza y sale la página de no está", async () => {
      const malos = await alcanzables();
      const [t, p] = [await pedir("GET", `/t/${T.slug}`), await pedir("GET", `/p/${pid}`)];
      return espera(borrado.status === 204 && borrada.status === 204 && !malos.length && paginaLimpia(t) && paginaLimpia(p),
        `${borrado.status} ${borrada.status} ${malos.join(", ")}`);
    });
    await prueba("APA", "el mapa del sitio solo lleva direcciones que abren", async () => {
      const r = await pedir("GET", "/sitemap.xml");
      const rutas = [...r.texto.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]).pathname);
      const malas = [];
      for (const ruta of rutas) { const x = await pedir("GET", ruta); if (x.status !== 200) malas.push(`${ruta} ${x.status}`); }
      return espera(r.status === 200 && rutas.length > 0 && !malas.length && !rutas.includes(`/t/${T.slug}`), malas.join(", ") || r.status);
    });
  }

  // ---------- Paquetes, confirmación del WhatsApp y códigos (plan 2026-12-19-paquetes-confirmacion-y-codigos) ----------
  {
    const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    // Encargados nuevos: las pruebas de arriba pueden haber cerrado las sesiones de encA y encB
    const encargado = async (nombre, tienda) => {
      await pedir("POST", "/api/admin/usuarios", { sesion: dueno, body: { usuario: `${nombre}-${SUFIJO}`, password: ctx.pass, confirmar: ctx.pass, rol: "encargado", tiendas: [tienda.id] } });
      return loginAdmin(`${nombre}-${SUFIJO}`, ctx.pass);
    };
    const encA = await encargado("enc-pa", A);
    const encB = await encargado("enc-pb", B);
    const letras = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    const folio = () => Array.from(require("crypto").randomBytes(8), b => letras[b % 32]).join("");
    const prod = (tienda, nombre, extra = {}) => ctx.producto(tienda, { nombre: `${nombre} ${SUFIJO}`, ...extra });
    const nuevo = async nombre => (await registrarCliente(nombre)).sesion;
    const item = (id, cantidad = 1, extra = {}) => ({ tipo: "producto", id, cantidad, ...extra });
    const precios = (sesion, items, codigos, extra = {}) => pedir("POST", "/api/carrito/precios", { sesion, body: { items, ...(codigos ? { codigos } : {}) }, ...extra });
    const mandar = (sesion, clave, items, extra = {}) => pedir("POST", "/api/pedidos", { sesion, body: { clave, items, folio: folio(), ...extra } });
    const stockDe = async id => (await pedir("GET", "/api/admin/productos", { sesion: dueno })).json.find(x => x.id === id).stock;

    const cable = await prod(A, "Cable", { precio: 100 });
    const cargador = await prod(A, "Cargador", { precio: 200 });
    const dulce = await prod(B, "Dulce", { precio: 100 });
    const conColor = await prod(B, "Goma", { precio: 20, stock: 0 });
    const color = async (nombre, stock) => (await pedir("POST", `/api/admin/productos/${conColor}/colores`, { sesion: dueno, body: { nombre, hex: "#aa0000", stock, imagen: PNG } })).json.id;
    const rojo = await color("Rojo", 4);
    const azul = await color("Azul", 1);

    // ===== PAQ =====
    const cuerpoPaq = { titulo: `Paquete ${SUFIJO}`, precio: 150, items: [{ producto_id: cable, cantidad: 2 }, { producto_id: conColor, cantidad: 1 }] };
    await prueba("PAQ", "solo un dueño crea, edita, ve o borra paquetes en Necutools", async () => {
      const rs = [await pedir("POST", "/api/admin/paquetes", { sesion: encA, body: cuerpoPaq }), await pedir("GET", "/api/admin/paquetes", { sesion: encA }),
        await pedir("PUT", "/api/admin/paquetes/1", { sesion: encA, body: cuerpoPaq }), await pedir("DELETE", "/api/admin/paquetes/1", { sesion: encA }),
        await pedir("POST", "/api/admin/paquetes", { body: cuerpoPaq })];
      return espera(rs.slice(0, 4).every(r => r.status === 403) && rs[4].status === 401, rs.map(r => r.status).join());
    });
    const paq = (await pedir("POST", "/api/admin/paquetes", { sesion: dueno, body: cuerpoPaq })).json.id;
    const clavePaq = `paquete-${paq}`;
    const itemPaq = (cantidad = 1, colores) => ({ tipo: "paquete", id: paq, cantidad, ...(colores ? { colores } : {}) });
    await prueba("PAQ", "un paquete pide 2 productos distintos, y una promoción de temporada sigue pidiendo fechas", async () => {
      const a = await pedir("POST", "/api/admin/paquetes", { sesion: dueno, body: { ...cuerpoPaq, items: [{ producto_id: cable, cantidad: 2 }] } });
      const b = await pedir("POST", "/api/admin/promociones", { sesion: dueno, body: cuerpoPaq });
      return espera(a.status === 400 && b.status === 400, `${a.status} ${b.status}`);
    });
    await prueba("PAQ", "las rutas de promociones no tocan paquetes ni al revés", async () => {
      const a = await pedir("DELETE", `/api/admin/promociones/${paq}`, { sesion: dueno });
      const b = await pedir("PUT", `/api/admin/promociones/${paq}`, { sesion: dueno, body: { ...cuerpoPaq, inicio: "2026-01-01", fin: "2030-01-01" } });
      const c = (await pedir("GET", "/api/promociones")).json.some(p => p.id === paq);
      const d = (await pedir("GET", "/api/paquetes")).json.some(p => p.id === paq);
      return espera(a.status === 404 && b.status === 404 && !c && d, `${a.status} ${b.status} ${c} ${d}`);
    });
    await prueba("PAQ", "lo público de un paquete no trae números de WhatsApp ni cuántas piezas quedan", async () => {
      const r = await pedir("GET", "/api/paquetes");
      return espera(r.status === 200 && !/"(whatsapp|contactos|numeros|hay|stock)"/.test(r.texto), r.texto.slice(0, 200));
    });
    await prueba("PAQ", "sin sesión el carrito del paquete no trae números; con cuenta, separados por tienda", async () => {
      const a = await precios(undefined, [itemPaq()]);
      const b = await precios(comprador, [itemPaq()]);
      const con = b.json.grupos[0].contactos;
      return espera(!/"numeros":\["/.test(a.texto) && !/"whatsapp":\["/.test(a.texto) && con.length === 2 && con.every(c => c.numeros.length), a.texto.slice(0, 200));
    });
    await prueba("PAQ", "colores: ajeno se rechaza, agotado para esa cantidad se ajusta y dos combinaciones son dos renglones", async () => {
      const ajeno = await precios(comprador, [itemPaq(1, { [conColor]: 999999 })]);
      const otro = await precios(comprador, [itemPaq(1, { [dulce]: rojo })]);
      const poco = await precios(comprador, [itemPaq(3, { [conColor]: azul })]);
      const dos = await precios(comprador, [itemPaq(1, { [conColor]: rojo }), itemPaq(1, { [conColor]: azul })]);
      const raros = [];
      for (const c of ["x", [1], { a: 1 }, { [conColor]: "1 OR 1=1" }, { [conColor]: { $gt: 0 } }]) raros.push((await precios(comprador, [itemPaq(1, c)])).status);
      return espera(!ajeno.json.grupos.length && !otro.json.grupos.length && poco.json.faltantes[0].quedan === 1 && dos.json.grupos.length === 1
        && dos.json.grupos[0].items.length === 2 && dos.json.grupos[0].total === 300 && raros.every(x => x === 400), `${JSON.stringify(poco.json.faltantes)} ${raros}`);
    });

    // ===== CNF =====
    const cliente = await nuevo("pkconfirma");
    const otroCliente = await nuevo("pkajeno");
    const pPaq = await mandar(cliente, clavePaq, [itemPaq(1, { [conColor]: rojo })], { total: 1, estado: "pagado" });
    const verPedido = async (sesion, id) => (await pedir("GET", "/api/admin/pedidos", { sesion })).json.pedidos.find(p => p.id === id);
    await prueba("CNF", "el pedido nace por confirmar, con el precio del servidor y el color elegido", async () => {
      const p = await verPedido(dueno, pPaq.json.id);
      return espera(pPaq.status === 201 && p.estado === "por_confirmar" && p.total === 150 && p.tiendas.length === 2 && JSON.stringify(p.items).includes(`"color_id":${rojo}`), JSON.stringify(p).slice(0, 300));
    });
    await prueba("CNF", "folio: ajeno no se puede reusar ni se dice de quién es, el propio no duplica y los raros → 400", async () => {
      const f = pPaq.json.folio;
      const a = await pedir("POST", "/api/pedidos", { sesion: otroCliente, body: { clave: clavePaq, items: [itemPaq()], folio: f } });
      const b = await pedir("POST", "/api/pedidos", { sesion: cliente, body: { clave: clavePaq, items: [itemPaq(1, { [conColor]: rojo })], folio: f } });
      const raros = [];
      for (const x of ["abc", "' OR 1=1", 5, ["A"], "ABCDEFGI", "ABCDEFGH\n"]) raros.push((await pedir("POST", "/api/pedidos", { sesion: cliente, body: { clave: clavePaq, items: [itemPaq()], folio: x } })).status);
      return espera(a.status === 409 && !a.texto.includes(String(pPaq.json.id)) && b.json.id === pPaq.json.id && raros.every(x => x === 400), `${a.status} ${b.texto} ${raros}`);
    });
    await prueba("CNF", "otro cliente no marca ni cancela un pedido ajeno: igual que si no existiera", async () => {
      const rs = [];
      for (const que of ["enviado", "cancelar"]) {
        rs.push(await pedir("POST", `/api/clientes/pedidos/${pPaq.json.folio}/${que}`, { sesion: otroCliente }));
        rs.push(await pedir("POST", `/api/clientes/pedidos/${folio()}/${que}`, { sesion: otroCliente }));
      }
      const sin = await pedir("POST", `/api/clientes/pedidos/${pPaq.json.folio}/cancelar`);
      return espera(rs.every(r => r.status === 404 && r.texto === rs[0].texto) && sin.status === 401, rs.map(r => r.status).join());
    });
    await prueba("CNF", "el cliente no puede confirmar por la tienda, y su 'ya lo envié' no cambia el estado", async () => {
      const a = await pedir("POST", `/api/admin/pedidos/${pPaq.json.id}/recibido`, { sesion: cliente, body: { stand_id: A.id } });
      await pedir("POST", `/api/clientes/pedidos/${pPaq.json.folio}/enviado`, { sesion: cliente, body: { stand_id: A.id } });
      const p = await verPedido(dueno, pPaq.json.id);
      return espera(a.status === 401 && p.estado === "por_confirmar" && p.tiendas.filter(t => t.enviado_en).length === 1, `${a.status} ${JSON.stringify(p.tiendas)}`);
    });
    await prueba("CNF", "el folio solo abre el pedido a quien maneja esa tienda, y abrirlo no confirma nada", async () => {
      const solo = await mandar(cliente, `tienda-${B.id}`, [item(dulce, 2)]);
      const a = await pedir("GET", `/api/admin/pedidos?folio=${solo.json.folio}`, { sesion: encA });
      const b = await pedir("GET", `/api/admin/pedidos?folio=${solo.json.folio}`, { sesion: encB });
      const pagina = await pedir("GET", `/necutools.html?folio=${solo.json.folio}`, { headers: { "User-Agent": "WhatsApp/2.0" } });
      const mal = await pedir("GET", `/api/admin/pedidos?folio=${encodeURIComponent("' OR '1'='1")}`, { sesion: encB });
      return espera(!a.json.pedidos.length && b.json.pedidos.length === 1 && b.json.pedidos[0].estado === "por_confirmar" && pagina.status === 200 && !pagina.texto.includes(solo.json.folio) && !mal.json.pedidos.length, `${a.texto.slice(0, 80)}`);
    });
    await prueba("CNF", "cada encargado confirma solo su tienda; en proceso hasta que confirman todas", async () => {
      const ruta = `/api/admin/pedidos/${pPaq.json.id}`;
      const ajena = await pedir("POST", `${ruta}/recibido`, { sesion: encA, body: { stand_id: B.id } });
      const antes = await pedir("POST", `${ruta}/listo`, { sesion: encA, body: { stand_id: A.id } });
      const a = await pedir("POST", `${ruta}/recibido`, { sesion: encA, body: { stand_id: A.id } });
      const tarde = await pedir("POST", `/api/clientes/pedidos/${pPaq.json.folio}/cancelar`, { sesion: cliente });
      const b = await pedir("POST", `${ruta}/recibido`, { sesion: encB, body: { stand_id: B.id } });
      return espera(ajena.status === 403 && antes.status === 409 && a.json.estado === "por_confirmar" && tarde.status === 409 && b.json.estado === "en_proceso", `${ajena.status} ${antes.status} ${a.texto} ${tarde.status} ${b.texto}`);
    });
    await prueba("CNF", "un encargado ve el paquete pero no lo cobra, edita, cancela ni le pone nota", async () => {
      const ruta = `/api/admin/pedidos/${pPaq.json.id}`;
      const rs = [];
      for (const body of [{ estado: "pagado" }, { estado: "cancelado" }, { nota: "x" }]) rs.push((await pedir("PUT", ruta, { sesion: encA, body })).status);
      rs.push((await pedir("PUT", `${ruta}/items`, { sesion: encA, body: { items: [{ tipo: "paquete", id: paq, cantidad: 2 }] } })).status);
      const p = await verPedido(encA, pPaq.json.id);
      return espera(p && p.puede_cobrar === false && rs.every(x => x === 403), rs.join());
    });
    await prueba("PAQ", "acepta una foto de más de 20 KB y la misma ruta no acepta basura grande sin permiso", async () => {
      const ruido = require("zlib").deflateSync(require("crypto").randomBytes(120 * 120 * 3 + 120).map((b, i) => i % 361 === 0 ? 0 : b));
      const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
      const parte = (t, d) => { const c = Buffer.concat([Buffer.from(t), d]); const l = Buffer.alloc(4), z = Buffer.alloc(4); l.writeUInt32BE(d.length); z.writeUInt32BE(crc(c)); return Buffer.concat([l, c, z]); };
      const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), parte("IHDR", Buffer.from("00000078000000780802000000", "hex")), parte("IDAT", ruido), parte("IEND", Buffer.alloc(0))]);
      const body = { ...cuerpoPaq, imagen: `data:image/png;base64,${png.toString("base64")}` };
      const a = await pedir("PUT", `/api/admin/paquetes/${paq}`, { sesion: dueno, body });
      const b = await pedir("PUT", `/api/admin/paquetes/${paq}`, { body });
      return espera(body.imagen.length > 40000 && a.status === 200 && b.status === 401, `${a.texto} ${b.status}`);
    });
    await prueba("CNF", "editar un pedido con dos combinaciones de color no las junta; mandar otra vez lo mismo es otro pedido", async () => {
      const c = await nuevo("pkcombina");
      const dos = [itemPaq(1, { [conColor]: rojo }), itemPaq(1, { [conColor]: azul })];
      const p = await mandar(c, clavePaq, dos);
      const otro = await mandar(c, clavePaq, dos);
      const mismo = await pedir("POST", "/api/pedidos", { sesion: c, body: { clave: clavePaq, items: dos, folio: p.json.folio } });
      for (const t of [A, B]) await pedir("POST", `/api/admin/pedidos/${p.json.id}/recibido`, { sesion: dueno, body: { stand_id: t.id } });
      const r = await pedir("PUT", `/api/admin/pedidos/${p.json.id}/items`, { sesion: dueno, body: { items: dos } });
      return espera(r.json.items.length === 2 && r.json.total === 300 && otro.status === 201 && otro.json.id !== p.json.id && mismo.json.id === p.json.id, `${r.texto.slice(0, 300)} ${otro.texto}`);
    });
    await prueba("CNF", "el mismo folio en 5 peticiones a la vez guarda un solo pedido", async () => {
      const c = await nuevo("pkveces");
      const f = folio();
      const rs = await Promise.all([1, 2, 3, 4, 5].map(() => mandar(c, `tienda-${A.id}`, [item(cable)], { folio: f })));
      return espera(rs.every(r => r.status < 300) && new Set(rs.map(r => r.json.id)).size === 1, rs.map(r => r.status).join());
    });
    await prueba("CNF", "un paquete cancelado sin confirmar y reabierto sí se puede marcar listo", async () => {
      const c = await nuevo("pkreabre");
      const p = await mandar(c, clavePaq, [itemPaq(1, { [conColor]: rojo })]);
      await pedir("POST", `/api/clientes/pedidos/${p.json.folio}/cancelar`, { sesion: c });
      const r = await pedir("PUT", `/api/admin/pedidos/${p.json.id}`, { sesion: dueno, body: { estado: "en_proceso" } });
      const l = await pedir("POST", `/api/admin/pedidos/${p.json.id}/listo`, { sesion: encA, body: { stand_id: A.id } });
      return espera(r.status === 200 && l.status === 200, `${r.texto} ${l.texto}`);
    });
    await prueba("CNF", "el dueño lo cobra y baja el stock de las dos tiendas", async () => {
      const antes = await stockDe(cable);
      const r = await pedir("PUT", `/api/admin/pedidos/${pPaq.json.id}`, { sesion: dueno, body: { estado: "pagado" } });
      const c = (await pedir("GET", "/api/admin/productos", { sesion: dueno })).json.find(x => x.id === conColor).colores.find(x => x.id === rojo);
      return espera(r.status === 200 && await stockDe(cable) === antes - 2 && c.stock === 3, `${r.texto} ${c.stock}`);
    });
    await prueba("CNF", "el cliente cancela mientras nadie confirma, y el pedido sin folio (app vieja) también funciona", async () => {
      const p = await mandar(cliente, `tienda-${A.id}`, [item(cable, 3)]);
      const c = await pedir("POST", `/api/clientes/pedidos/${p.json.folio}/cancelar`, { sesion: cliente });
      const viejo = await pedir("POST", "/api/pedidos", { sesion: cliente, body: { clave: `tienda-${A.id}`, items: [item(cable, 3)] } });
      return espera(c.json.estado === "cancelado" && viejo.status === 201 && viejo.json.id !== p.json.id && /^[2-9A-HJ-NP-Z]{8}$/.test(viejo.json.folio), `${c.texto} ${viejo.texto}`);
    });

    // ===== COD =====
    const crear = async (sesion, sub, extra) => pedir("POST", "/api/admin/codigos", { sesion, body: { codigo: `${sub}${SUFIJO}`, tipo: "porcentaje", valor: 10, ...extra } });
    const C = sub => `${sub}${SUFIJO}`.toUpperCase();
    const prueba1 = async (sesion, items, sub) => (await precios(sesion, items, [C(sub)])).json.codigos[0];
    await prueba("COD", "encargado: solo códigos de su tienda, nunca generales, ajenos ni con productos de otra", async () => {
      const ok = await crear(encA, "TIENDA", { stand_id: A.id });
      const general = await crear(encA, "GENERALX", {});
      const ajeno = await crear(encA, "AJENO", { stand_id: B.id });
      const cruzado = await crear(encA, "CRUZADO", { stand_id: A.id, alcance: "seleccion", productos: [dulce] });
      const g = await crear(dueno, "CIEN", { tipo: "cantidad", valor: 100, limite_persona: 1 });
      const editar = await pedir("PUT", `/api/admin/codigos/${g.json.id}`, { sesion: encA, body: { codigo: C("CIEN"), tipo: "cantidad", valor: 1, stand_id: A.id } });
      const borrar = await pedir("DELETE", `/api/admin/codigos/${g.json.id}`, { sesion: encA });
      const reporte = await pedir("GET", `/api/admin/codigos/${g.json.id}/reporte`, { sesion: encA });
      const robar = await pedir("PUT", `/api/admin/codigos/${ok.json.id}`, { sesion: encA, body: { codigo: C("TIENDA"), tipo: "porcentaje", valor: 10 } });
      const sin = await crear(undefined, "NADIE", {});
      const est = [ok, general, ajeno, cruzado, editar, borrar, reporte, robar, sin].map(r => r.status).join();
      return espera(est === "201,403,403,400,403,403,403,403,401", est);
    });
    await prueba("COD", "datos inválidos → 400 y repetido → 409", async () => {
      const malos = [{ valor: 0 }, { valor: 91 }, { valor: -5 }, { valor: 10.5 }, { tipo: "gratis" }, { tipo: "cantidad", valor: 1e9 }, { codigo: "A B' OR 1" }, { codigo: "ABC" }, { codigo: ["X"] },
        { inicio: "2027-02-01", fin: "2027-01-01" }, { limite_total: 0 }, { limite_total: "1;DROP" }, { alcance: "seleccion" }, { alcance: "seleccion", productos: "1" }, { minimo: -1 }];
      const est = [];
      for (const m of malos) est.push((await crear(dueno, "MALO", m)).status);
      const rep = await crear(dueno, "CIEN", {});
      return espera(est.every(x => x === 400) && rep.status === 409, `${est} ${rep.status}`);
    });
    await crear(dueno, "CARGAS", { stand_id: A.id, alcance: "seleccion", productos: [cargador] });
    await prueba("COD", "ejemplos del usuario: sin Tecnología no aplica, de cargadores con un cable no, de toda la tienda con un cable sí", async () => {
      const a = await prueba1(comprador, [item(dulce)], "TIENDA");
      const b = await prueba1(comprador, [item(cable)], "CARGAS");
      const c = await prueba1(comprador, [item(cable)], "TIENDA");
      const d = await prueba1(comprador, [item(cable), item(cargador)], "CARGAS");
      return espera(!a.aplicado && !b.aplicado && c.aplicado && c.descuento === 10 && d.aplicado && d.descuento === 20, JSON.stringify([a, b, c, d]));
    });
    await prueba("COD", "no aplica a paquetes, y uno pausado responde igual que uno que no existe", async () => {
      const p = await prueba1(comprador, [itemPaq()], "CIEN");
      const x = await crear(dueno, "PAUSA", { activo: false });
      const a = await prueba1(comprador, [item(cable)], "PAUSA");
      const b = await prueba1(comprador, [item(cable)], "NOHAY");
      return espera(x.status === 201 && !p.aplicado && !a.aplicado && a.mensaje.replace(C("PAUSA"), "X") === b.mensaje.replace(C("NOHAY"), "X") && !a.existe, JSON.stringify([p, a, b]));
    });
    await prueba("COD", "vencido, sin empezar y bajo el mínimo no aplican", async () => {
      await crear(dueno, "VENCIO", { fin: "2020-01-01" });
      await crear(dueno, "FUTURO", { inicio: "2099-01-01" });
      await crear(dueno, "MINIMO", { minimo: 150 });
      const r = [await prueba1(comprador, [item(cable)], "VENCIO"), await prueba1(comprador, [item(cable)], "FUTURO"), await prueba1(comprador, [item(cable)], "MINIMO"), await prueba1(comprador, [item(cable, 2)], "MINIMO")];
      return espera(r.map(x => x.aplicado).join() === "false,false,false,true" && r[2].mensaje.includes("$50"), JSON.stringify(r));
    });
    await prueba("COD", "uno general en pesos se reparte al centavo y nunca pasa del total", async () => {
      const r = (await precios(comprador, [item(cable, 3), item(dulce)], [C("CIEN")])).json;
      const partes = r.grupos.map(g => g.descuento_codigo).sort((a, b) => a - b).join();
      const chico = (await precios(comprador, [item(prodA)], [C("CIEN")])).json.grupos[0];
      return espera(partes === "25,75" && chico.total === 0 && chico.descuento_codigo === 50, `${partes} ${chico.total}`);
    });
    await prueba("COD", "una tienda acepta un solo código; cada tienda puede llevar el suyo", async () => {
      await crear(encB, "DULCES", { stand_id: B.id });
      const a = (await precios(comprador, [item(cable), item(dulce)], [C("TIENDA"), C("DULCES")])).json.codigos.map(c => c.aplicado).join();
      const b = (await precios(comprador, [item(cable)], [C("TIENDA"), C("CIEN")])).json.codigos.map(c => c.aplicado).join();
      return espera(a === "true,true" && b === "true,false", `${a} ${b}`);
    });
    await prueba("COD", "uso general: las dos tiendas cuentan como uno, no se repite por tienda ni pasa del monto", async () => {
      const c = await nuevo("pkgeneral");
      const carrito = [item(cable, 3), item(dulce)];
      const a = await mandar(c, `tienda-${A.id}`, carrito, { codigos: [C("CIEN")] });
      const b = await mandar(c, `tienda-${B.id}`, carrito.slice(1), { codigos: [C("CIEN")] });
      const otra = await mandar(c, `tienda-${A.id}`, [item(cable, 2)], { codigos: [C("CIEN")] });
      return espera(a.json.descuento === 75 && a.json.total === 225 && b.json.descuento === 25 && otra.status === 201 && otra.json.codigo_aplicado === false && otra.json.total === 200, `${a.texto} ${b.texto} ${otra.texto}`);
    });
    await prueba("COD", "usos por persona y primera compra; al cancelar se liberan", async () => {
      await crear(dueno, "PRIMERA", { primera_compra: true, stand_id: A.id });
      const c = await nuevo("pkprimera");
      const a = await mandar(c, `tienda-${A.id}`, [item(cable)], { codigos: [C("PRIMERA")] });
      const otra = await prueba1(c, [item(cable, 2)], "PRIMERA");
      await pedir("POST", `/api/clientes/pedidos/${a.json.folio}/cancelar`, { sesion: c });
      const libre = await prueba1(c, [item(cable, 2)], "PRIMERA");
      const viejo = await prueba1(cliente, [item(cable)], "PRIMERA");
      return espera(a.json.descuento === 10 && !otra.aplicado && libre.aplicado && !viejo.aplicado, JSON.stringify([a.json, otra, libre, viejo]));
    });
    await prueba("COD", "primera compra: mandar antes otra parte del carrito no la gasta; una compra confirmada sí", async () => {
      await crear(dueno, "ESTRENO", { primera_compra: true });
      const c = await nuevo("pkestreno");
      const a = await mandar(c, `tienda-${B.id}`, [item(dulce)]);
      const sigue = await prueba1(c, [item(cable)], "ESTRENO");
      const r = await pedir("POST", `/api/admin/pedidos/${a.json.id}/recibido`, { sesion: dueno, body: { stand_id: B.id } });
      const ya = await prueba1(c, [item(cable)], "ESTRENO");
      return espera(sigue.aplicado && r.status < 300 && !ya.aplicado, JSON.stringify([a.json, sigue, r.status, ya]));
    });
    await prueba("COD", "límite total con 6 pedidos a la vez: solo uno se lo lleva", async () => {
      await crear(dueno, "UNICO", { limite_total: 1 });
      const cs = [];
      for (let i = 0; i < 6; i++) cs.push(await nuevo(`pkc${i}`));
      const rs = await Promise.all(cs.map(c => mandar(c, `tienda-${A.id}`, [item(cable)], { codigos: [C("UNICO")] })));
      return espera(rs.every(r => r.status === 201) && rs.filter(r => r.json.codigo_aplicado).length === 1, rs.map(r => `${r.status} ${r.json.codigo_aplicado}`).join());
    });
    await prueba("COD", "un código usado no cambia de descuento ni se borra; sí se pausa", async () => {
      const lista = (await pedir("GET", "/api/admin/codigos", { sesion: dueno })).json;
      const u = lista.find(x => x.codigo === C("UNICO"));
      const a = await pedir("PUT", `/api/admin/codigos/${u.id}`, { sesion: dueno, body: { ...u, valor: 90 } });
      const b = await pedir("DELETE", `/api/admin/codigos/${u.id}`, { sesion: dueno });
      const c = await pedir("PUT", `/api/admin/codigos/${u.id}`, { sesion: dueno, body: { ...u, activo: false } });
      const r = await pedir("GET", `/api/admin/codigos/${u.id}/reporte`, { sesion: dueno });
      return espera(a.status === 409 && b.status === 409 && c.status === 200 && r.json.usos === 1 && r.json.descontado === 10, `${a.status} ${b.status} ${c.texto} ${r.texto.slice(0, 120)}`);
    });
    await prueba("COD", "general con 2 usos por persona: dos compras el mismo día en la misma tienda, y la tercera no", async () => {
      await crear(dueno, "DOSVECES", { limite_persona: 2 });
      const c = await nuevo("pkdosveces");
      const rs = [];
      for (const n of [1, 2, 3]) rs.push((await mandar(c, `tienda-${A.id}`, [item(cable, n)], { codigos: [C("DOSVECES")] })).json);
      return espera(rs[0].codigo_aplicado && rs[1].codigo_aplicado && !rs[2].codigo_aplicado, JSON.stringify(rs));
    });
    await prueba("COD", "un código usado se puede pausar aunque uno de sus productos cambie de tienda o se borre", async () => {
      const uno = await prod(A, "Mudable", { precio: 50 });
      await crear(dueno, "MUDABLE", { stand_id: A.id, alcance: "seleccion", productos: [uno] });
      const c = await nuevo("pkmudable");
      const p = await mandar(c, `tienda-${A.id}`, [item(uno)], { codigos: [C("MUDABLE")] });
      await pedir("DELETE", `/api/admin/productos/${uno}`, { sesion: dueno });
      const u = (await pedir("GET", "/api/admin/codigos", { sesion: dueno })).json.find(x => x.codigo === C("MUDABLE"));
      const r = await pedir("PUT", `/api/admin/codigos/${u.id}`, { sesion: encA, body: { ...u, productos: [cable], activo: false } });
      const d = (await pedir("GET", "/api/admin/codigos", { sesion: dueno })).json.find(x => x.id === u.id);
      return espera(p.json.codigo_aplicado && r.status === 200 && !d.activo && !d.productos.length, `${p.texto} ${r.texto} ${JSON.stringify(d)}`);
    });
    await prueba("COD", "al editar el pedido se recalcula el descuento y el total no baja de 0", async () => {
      const c = await nuevo("pkeditado");
      const p = await mandar(c, `tienda-${A.id}`, [item(cable, 2)], { codigos: [C("TIENDA")] });
      await pedir("POST", `/api/admin/pedidos/${p.json.id}/recibido`, { sesion: encA });
      const r = await pedir("PUT", `/api/admin/pedidos/${p.json.id}/items`, { sesion: encA, body: { items: [item(cable, 1)] } });
      return espera(p.json.total === 180 && r.json.total === 90 && r.json.descuento === 10, `${p.texto} ${r.texto.slice(0, 200)}`);
    });
    await prueba("COD", "adivinar códigos: frena a los 20 fallos y los buenos no gastan intentos", async () => {
      const c = await nuevo("pkadivina");
      for (let i = 0; i < 25; i++) await prueba1(c, [item(cable)], "TIENDA");
      const bueno = await prueba1(c, [item(cable)], "TIENDA");
      let ultimo;
      for (let i = 0; i < 21; i++) ultimo = await prueba1(c, [item(cable)], `NO${i}`);
      const raros = [];
      for (const codigos of ["X", [{}], [1], Array(6).fill("ABCD"), ["A".repeat(61)]]) raros.push((await pedir("POST", "/api/carrito/precios", { sesion: comprador, body: { items: [item(cable)], codigos } })).status);
      return espera(bueno.aplicado && ultimo.mensaje.includes("15 minutos") && raros.every(x => x === 400), `${JSON.stringify(ultimo)} ${raros}`);
    });
    await prueba("APA", "ocultar un producto quita el paquete de la lista, el carrito, el pedido y su foto; borrarlo lo pausa", async () => {
      const p = await prod(A, "Temporal");
      const r = await pedir("POST", "/api/admin/paquetes", { sesion: dueno, body: { titulo: `Apagable ${SUFIJO}`, precio: 50, imagen: PNG, items: [{ producto_id: p }, { producto_id: cable }] } });
      const id = r.json.id;
      const esta = async () => [(await pedir("GET", "/api/paquetes")).json.some(x => x.id === id), (await precios(comprador, [{ tipo: "paquete", id, cantidad: 1 }])).json.grupos.length > 0,
        (await pedir("GET", `/api/promociones/${id}/imagen`)).status === 200, (await mandar(comprador, `paquete-${id}`, [{ tipo: "paquete", id, cantidad: 1 }])).status === 201];
      const antes = (await esta()).join();
      await pedir("PUT", `/api/admin/productos/${p}`, { sesion: dueno, body: { stand_id: A.id, tipo: "producto", nombre: "Temporal", precio: 50, stock: 100, visible: false } });
      const oculto = (await esta()).join();
      const borrar = await pedir("DELETE", `/api/admin/productos/${p}`, { sesion: dueno });
      const borrado = (await esta()).join();
      const admin = (await pedir("GET", "/api/admin/paquetes", { sesion: dueno })).json.find(x => x.id === id);
      return espera(antes === "true,true,true,true" && oculto === "false,false,false,false" && borrado === oculto && borrar.json.pausados.length === 1 && admin.activa === false, `${antes} | ${oculto} | ${borrado} | ${borrar.texto}`);
    });

    // ===== AVA: pedidos por etapas, avance por artículo, archivar y "Por conseguir" (plan 2026-12-21) =====
    const playera = await prod(A, "Playera DTF", { precio: 150, stock: 50 });
    const carga = await prod(A, "Cargador USB-C", { precio: 90, stock: 50 });
    const confirmar = async (id, sesion = encA, stand = A.id) => pedir("POST", `/api/admin/pedidos/${id}/recibido`, { sesion, body: { stand_id: stand } });
    const avance = (id, body, sesion = encA) => pedir("PUT", `/api/admin/pedidos/${id}/avance`, { sesion, body });
    // Por folio: en local hay pedidos viejos que llenan la primera página de cada pestaña
    const FOLIOS = new Map();
    const etapaDe = async (id, sesion = dueno) => {
      for (const etapa of ["nuevos", "preparacion", "listos", "entregados", "cancelados", "archivados"]) {
        if ((await pedir("GET", `/api/admin/pedidos?etapa=${etapa}&folio=${FOLIOS.get(id)}`, { sesion })).json.pedidos.some(p => p.id === id)) return etapa;
      }
      return null;
    };
    const cAva = await nuevo("pkava");
    const pAva = await mandar(cAva, `tienda-${A.id}`, [item(playera, 3), item(carga, 1)]);
    const lineasDe = async id => (await pedir("GET", `/api/admin/pedidos?folio=${FOLIOS.get(id)}`, { sesion: dueno })).json.pedidos.find(p => p.id === id).items;
    for (const r of [pAva, pPaq]) FOLIOS.set(r.json.id, r.json.folio);
    await prueba("AVA", "por confirmar no se avanza; sin sesión, otra tienda o un cliente tampoco", async () => {
      const l = await lineasDe(pAva.json.id);
      const antes = await avance(pAva.json.id, { todo: "listo" });
      await confirmar(pAva.json.id);
      const rs = [(await avance(pAva.json.id, { todo: "listo" }, encB)).status, (await avance(pAva.json.id, { todo: "listo" }, cAva)).status,
        (await pedir("PUT", `/api/admin/pedidos/${pAva.json.id}/avance`, { body: { todo: "listo" } })).status];
      return espera(antes.status === 409 && rs.join() === "403,401,401" && l.every(x => x.en_preparacion === 0 && x.listas === 0), `${antes.status} ${rs}`);
    });
    await prueba("AVA", "piezas fuera de rango, artículos ajenos y datos raros → 400 sin tocar nada", async () => {
      const [a, b] = await lineasDe(pAva.json.id);
      const otro = (await lineasDe(pPaq.json.id))[0];
      const malos = [[{ linea: a.linea, en_preparacion: 0, listas: 4 }], [{ linea: a.linea, en_preparacion: 2, listas: 2 }], [{ linea: a.linea, en_preparacion: -1, listas: 0 }],
        [{ linea: a.linea, en_preparacion: 0.5, listas: 0 }], [{ linea: otro.linea, en_preparacion: 0, listas: 1 }], [{ linea: a.linea, en_preparacion: 0, listas: 1 }, { linea: a.linea, en_preparacion: 0, listas: 1 }],
        [{ linea: "1 OR 1=1", listas: 1 }], [], "x"];
      const rs = [];
      for (const lineas of malos) rs.push((await avance(pAva.json.id, { lineas })).status);
      rs.push((await avance(pAva.json.id, { todo: "todo" })).status);
      const l = await lineasDe(pAva.json.id);
      return espera(rs.every(x => x === 400) && l.every(x => x.listas === 0 && x.en_preparacion === 0) && b, rs.join());
    });
    await prueba("AVA", "el avance mueve la pestaña: nuevos → en preparación → listos, y el cliente lo ve listo", async () => {
      const [a, b] = await lineasDe(pAva.json.id);
      const e1 = await etapaDe(pAva.json.id);
      const r = await avance(pAva.json.id, { lineas: [{ linea: a.linea, en_preparacion: 1, listas: 2 }] });
      const e2 = await etapaDe(pAva.json.id, encA);
      const mis1 = (await pedir("GET", "/api/clientes/pedidos", { sesion: cAva })).json.pedidos.find(p => p.id === pAva.json.id);
      await avance(pAva.json.id, { lineas: [{ linea: a.linea, en_preparacion: 0, listas: 3 }, { linea: b.linea, en_preparacion: 0, listas: 1 }] });
      const e3 = await etapaDe(pAva.json.id);
      const mis2 = (await pedir("GET", "/api/clientes/pedidos", { sesion: cAva })).json.pedidos.find(p => p.id === pAva.json.id);
      const sinPiezas = !JSON.stringify(mis2.items).includes("listas");
      return espera(e1 === "nuevos" && r.status === 200 && r.json.etapa === "preparacion" && e2 === "preparacion" && mis1.listo === false && e3 === "listos" && mis2.listo === true && sinPiezas,
        `${e1} ${r.status} ${e2} ${mis1.listo} ${e3} ${mis2.listo} ${sinPiezas}`);
    });
    await prueba("AVA", "editar el pedido conserva el avance con tope en la cantidad nueva", async () => {
      const r = await pedir("PUT", `/api/admin/pedidos/${pAva.json.id}/items`, { sesion: encA, body: { items: [item(playera, 2), item(carga, 2)] } });
      const l = r.json.items;
      const pl = l.find(x => x.id === playera), ca = l.find(x => x.id === carga);
      return espera(r.status === 200 && pl.listas === 2 && ca.listas === 1 && r.json.etapa === "preparacion", JSON.stringify(l));
    });
    await prueba("AVA", "solo entregados o cancelados se archivan; otra tienda no; el cliente lo sigue viendo y regresa a la lista", async () => {
      const id = pAva.json.id;
      const activo = await pedir("POST", `/api/admin/pedidos/${id}/archivar`, { sesion: encA });
      await pedir("PUT", `/api/admin/pedidos/${id}`, { sesion: encA, body: { estado: "pagado" } });
      const ajena = await pedir("POST", `/api/admin/pedidos/${id}/archivar`, { sesion: encB });
      const cli = await pedir("POST", `/api/admin/pedidos/${id}/archivar`, { sesion: cAva });
      const ok = await pedir("POST", `/api/admin/pedidos/${id}/archivar`, { sesion: encA });
      const e = await etapaDe(id, encA);
      const mis = (await pedir("GET", "/api/clientes/pedidos", { sesion: cAva })).json.pedidos.some(p => p.id === id);
      await pedir("PUT", `/api/admin/pedidos/${id}`, { sesion: encA, body: { estado: "en_proceso" } });
      const reabierto = await etapaDe(id, encA);
      return espera(activo.status === 409 && ajena.status === 403 && cli.status === 401 && ok.status === 200 && e === "archivados" && mis && reabierto !== "archivados",
        `${activo.status} ${ajena.status} ${cli.status} ${ok.status} ${e} ${mis} ${reabierto}`);
    });
    await prueba("AVA", "paquetes: cada tienda marca solo su parte; el avance por artículo y archivar no son del encargado", async () => {
      const q = await mandar(cAva, clavePaq, [itemPaq(1, { [conColor]: rojo })]);
      const id = q.json.id;
      FOLIOS.set(id, q.json.folio);
      const antes = await pedir("POST", `/api/admin/pedidos/${id}/preparando`, { sesion: encA, body: { stand_id: A.id } });
      await confirmar(id); await confirmar(id, encB, B.id);
      const ajena = await pedir("POST", `/api/admin/pedidos/${id}/preparando`, { sesion: encA, body: { stand_id: B.id } });
      const mia = await pedir("POST", `/api/admin/pedidos/${id}/preparando`, { sesion: encA, body: { stand_id: A.id } });
      const e = await etapaDe(id);
      const porArticulo = [(await avance(id, { todo: "listo" })).status, (await avance(id, { todo: "listo" }, dueno)).status];
      const arch = (await pedir("POST", `/api/admin/pedidos/${id}/archivar`, { sesion: encA })).status;
      const tienda = (await pedir("POST", `/api/admin/pedidos/${pAva.json.id}/preparando`, { sesion: encA, body: { stand_id: A.id } })).status;
      return espera(antes.status === 409 && ajena.status === 403 && mia.status === 200 && e === "preparacion" && porArticulo.join() === "403,409" && arch === 403 && tienda === 409,
        `${antes.status} ${ajena.status} ${mia.status} ${e} ${porArticulo} ${arch} ${tienda}`);
    });
    await prueba("AVA", "Por conseguir suma por producto, solo de sus tiendas, y aparta lo que falta confirmar", async () => {
      const ps = [];
      for (let n = 0; n < 3; n++) {
        const r = await mandar(cAva, `tienda-${A.id}`, [item(carga, 1)]);
        FOLIOS.set(r.json.id, r.json.folio);
        ps.push(r.json.id);
      }
      for (const id of ps.slice(0, 2)) await confirmar(id);
      const l = (await lineasDe(ps[0]))[0];
      await avance(ps[0], { lineas: [{ linea: l.linea, en_preparacion: 0, listas: 1 }] });
      const a = (await pedir("GET", "/api/admin/pedidos/por-conseguir", { sesion: encA })).json.productos;
      const b = (await pedir("GET", "/api/admin/pedidos/por-conseguir", { sesion: encB })).json.productos;
      const ajena = await pedir("GET", `/api/admin/pedidos/por-conseguir?tienda=${A.id}`, { sesion: encB });
      const sin = await pedir("GET", "/api/admin/pedidos/por-conseguir");
      const fila = a.find(x => x.producto_id === carga);
      // pAva (en proceso, 2 cargadores, 1 listo) + 2 confirmados (1 listo) + 1 por confirmar
      return espera(fila && fila.piezas === 4 && fila.listas === 2 && fila.sin_empezar === 2 && fila.por_confirmar === 1 && fila.pedidos === 3
        && !b.some(x => x.producto_id === carga) && ajena.status === 403 && sin.status === 401, `${JSON.stringify(fila)} ${ajena.status} ${sin.status}`);
    });
    await prueba("AVA", "pestañas con contador; una pestaña rara → 400; el filtro de estado de las apps viejas sigue", async () => {
      const r = await pedir("GET", "/api/admin/pedidos?etapa=nuevos", { sesion: encA });
      const mala = await pedir("GET", `/api/admin/pedidos?etapa=${encodeURIComponent("nuevos' OR '1'='1")}`, { sesion: encA });
      const viejo = await pedir("GET", "/api/admin/pedidos?estado=en_proceso", { sesion: encA });
      const e = r.json.etapas;
      return espera(r.status === 200 && e && ["nuevos", "preparacion", "listos", "entregados", "cancelados", "archivados"].every(k => Number.isInteger(e[k]))
        && r.json.pendientes === e.nuevos + e.preparacion && mala.status === 400 && viejo.status === 200 && viejo.json.pedidos.every(p => p.estado === "en_proceso"), `${r.texto.slice(0, 120)} ${mala.status}`);
    });
  }

  // ---------- Errores sin detalles ----------
  await prueba("—", "404 de la API sin detalles internos", async () => {
    const r = await pedir("GET", "/api/no-existe");
    return espera(r.status === 404 && !/at |node_modules/.test(r.texto), r.texto);
  });

  // ---------- Limpieza ----------
  const usuarios = (await pedir("GET", "/api/admin/usuarios", { sesion: dueno })).json || [];
  for (const u of usuarios.filter(x => x.usuario.endsWith(SUFIJO) && x.activo)) {
    await pedir("PUT", `/api/admin/usuarios/${u.id}`, { sesion: dueno, body: { rol: "encargado", activo: false, tiendas: [] } });
  }

  // ---------- Informe ----------
  const fallas = resultados.filter(r => !r.ok);
  for (const r of resultados) console.log(`${r.ok ? "ok   " : "FALLA"} [${r.hallazgo}] ${r.nombre}${r.ok ? "" : ` — ${r.detalle}`}`);
  console.log(`\n${resultados.length - fallas.length} de ${resultados.length} pruebas pasaron.`);
  if (fallas.length) {
    const porHallazgo = {};
    for (const f of fallas) porHallazgo[f.hallazgo] = (porHallazgo[f.hallazgo] || 0) + 1;
    console.log("Fallas por hallazgo:", porHallazgo);
  }
  process.exit(fallas.length ? 1 : 0);
}

main().catch(err => {
  console.error("No se pudieron correr las pruebas:", err.message);
  process.exit(2);
});
