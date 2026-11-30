# Prompts: botón "Pedir ahora" e investigación de pagos en línea

Plan: `plans/planes/2026-11-29-pedir-ahora-e-investigacion-de-pagos.md`. Se corren en orden. El prompt 5
(investigación) no depende de los demás y puede correrse primero.

---

## Prompt 1: "Pedir ahora" en la ficha del producto (web)

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y `plans/planes/2026-11-29-pedir-ahora-e-investigacion-de-pagos.md`.

Aplica la Parte A, web, de la ficha:
- En `public/js/comun.js`, `accionProducto(p, { enDetalle: true })` devuelve dos botones: `.btn` "Pedir ahora"
  (`data-action="pedir-ahora"`, con los mismos `data-tipo`, `data-id`, `data-nombre`, `data-precio` y
  `data-tienda` que "Agregar al carrito") y `.btn.secondary` "Agregar al carrito". Las tarjetas no cambian.
- Icono de Lucide del sprite de `public/iconos.js`; si falta, agrega su `<symbol>` de Lucide.
- Acción `pedir-ahora` en el listener delegado: si el artículo (misma `claveItem`, con color) no está en el
  carrito, llama a `agregarAlCarrito()` y mide `add_to_cart` como hoy (`medirCompra`); después navega a
  `/carrito.html?ir=<claveItem codificada>`. Si ya está, no lo vuelve a agregar.
- En `public/js/producto.js`, lo que hoy toca solo `[data-action="agregar"]` (color elegido, nombre con color,
  "Agotado en todos los colores") debe aplicarse a los dos botones. Agotado: los dos deshabilitados.
  Servicios y paquetes sin cambios.
- `public/style.css`: los dos botones en columna a 640px o menos (48px de alto) y en fila arriba de eso.
- Conserva todos los `id`, `data-action` y clases que usa el JS. Sin estilos ni JS en línea.

No cambies la API, el envío por WhatsApp ni Necutools. Al final, actualiza `plans/MEMORIA.md`.

---

## Prompt 2: el carrito baja al grupo de la tienda (web)

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan.

En `public/js/carrito.js`:
- Si la dirección trae `?ir=<clave>`, al terminar de pintar los grupos (no sobre los esqueletos) busca el
  `.cart-group` que contiene ese artículo, bájalo a la vista (`scrollIntoView`; sin animación con
  `prefers-reduced-motion`), pon el foco en su encabezado (`tabindex="-1"`) y márcalo con `.is-destino`.
- Quita `?ir=` con `history.replaceState` para que al recargar no vuelva a saltar.
- Sin sesión: se ve la tarjeta de iniciar sesión, como hoy; revisa que `rutaACuenta()` regrese con el `?ir=`
  y que al volver baje al grupo.
- Si el artículo ya no está (se borró), no hace nada.

En `public/style.css`, `.cart-group.is-destino`: borde de 2px `--tinta`, sin colores, sombras ni animación nuevos.
El cambio no debe mover la página después de cargar (CLS menor a 0.02). Actualiza `plans/MEMORIA.md`.

---

## Prompt 3: pruebas web en local

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan.

Con el XAMPP local (http://localhost:8081/) y Chrome con Playwright, a 1280, 360 y con movimiento reducido:
- Ficha normal, con colores (elegir uno), con oferta, agotado y servicio: un solo botón amarillo; "Pedir ahora"
  lleva al carrito con el producto; tocarlo con el producto ya en el carrito no lo duplica.
- Carrito con productos de 2 tiendas: baja al grupo correcto, foco en su encabezado, borde marcado y la
  dirección sin `?ir=`. Sin sesión: entrar con un cliente temporal y regresar al grupo.
- Sin scroll horizontal, botones de 48px a 360, ningún texto de menos de 14px, CLS menor a 0.02, sin errores de
  consola ni de CSP. Con cookies aceptadas, `add_to_cart` sale una vez (Google simulado); sin aceptar, nada.
- Corre `scripts/seguridad/ataques.js` contra localhost.

Borra al final lo que creen las pruebas (clientes temporales, sesiones, `limites`). Anota los resultados en
`plans/MEMORIA.md`.

---

## Prompt 4: app 2.7.0

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan.

En `~/AndroidStudioProjects/NecutlaMovil`:
- `ui/pantallas/Producto.kt`: "Pedir ahora" como botón principal y "Agregar al carrito" secundario, con las
  mismas reglas de colores y agotado. "Pedir ahora" agrega si no está y abre el carrito con el artículo destino.
- `ui/pantallas/CarritoP.kt`: recibe el destino, baja al grupo de esa tienda (`animateScrollToItem`, o
  `scrollToItem` con "Quitar animaciones") y lo marca con borde `N.Tinta`.
- `versionCode` 12 y `versionName` "2.7.0". Compila con `JAVA_HOME=/opt/android-studio/jbr`
  (`--no-daemon -Pkotlin.compiler.execution.strategy=in-process` si falta memoria), firma con la misma llave y
  copia el APK a `~/Escritorio/Versiones Necutla Movil/Android/Necutla-2.7.0.apk` y a
  `public/app/necutla-android.apk` con `public/app/version.json` (tamaño y SHA-256).

**Las pruebas de la app se hacen en el teléfono conectado por USB, no en el emulador** (no abras el emulador):
- Al empezar: `./gradlew -PsitioDebug=http://127.0.0.1:8081 assembleDebug`, `adb reverse tcp:8081 tcp:8081` e
  instalar `com.yancore.necutla.debug`.
- Probar con letra al 100 % y al 200 %: los botones no se parten y el carrito baja al grupo correcto.
- Al terminar: `adb uninstall com.yancore.necutla.debug`, `adb reverse --remove tcp:8081` y la letra del sistema
  otra vez en 1.0. La app normal (`com.yancore.necutla`) no se toca.

Actualiza `plans/MEMORIA.md`.

---

## Prompt 5: investigación de pagos en línea (solo documento, sin código)

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan (Parte B).

Investiga con búsquedas web y leyendo las páginas oficiales (proveedores, SAT, DOF, CNBV, Banxico, Profeco,
INAI o la autoridad vigente de datos personales). No cambies código. Escribe
`plans/investigaciones/2026-11-29-pagos-en-linea.md` con:
1. Tabla de formas de cobrar en México: Mercado Pago (Checkout Pro y Marketplace), Stripe México (Connect),
   Conekta, Openpay, Clip, PayPal, SPEI con CLABE y referencia, CoDi/DiMo y pago en OXXO. Para cada una:
   comisión y costo fijo, tiempo de depósito, requisitos de alta, si acepta personas físicas sin empresa, si
   reparte el pago entre tiendas, y si se puede usar desde PHP 8.5 sin Composer (API REST con `curl`).
2. Los 3 modelos para Necutla (cada tienda cobra con su cuenta; Necutla cobra y reparte con split; Necutla
   cobra todo y paga después), con sus riesgos: dinero de terceros, devoluciones y contracargos.
3. Reglas y leyes: SAT (régimen de quien cobra, CFDI, y si Necutla sería plataforma digital de intermediación
   según LISR art. 113-A y LIVA art. 18-J, con sus retenciones e informes); Ley Fintech, CNBV y Banxico (cuándo
   cobrar y repartir es captación o transmisión de dinero); Profeco y la Ley Federal de Protección al Consumidor
   en comercio electrónico (NMX-COE-001-SCFI-2018); datos personales y lo que cambiaría en
   `public/privacidad.html` y `public/terminos.html`; PCI DSS (checkout alojado, nunca datos de tarjeta en el
   servidor) y lo que cambiaría en la CSP de `public/.htaccess`; menores de edad como compradores y vendedores.
4. Recomendación para empezar (lo más simple y legal para estudiantes), lo que el usuario tendría que hacer
   antes (RFC, cuentas, altas) y un esbozo de la futura sección "Pagos en línea" de Necutools (estados,
   webhooks, conciliación). Ese desarrollo irá en un plan nuevo.
5. Aviso: no es asesoría legal ni fiscal; confirmarlo con un contador o abogado.

Cada dato de comisiones o de leyes lleva el enlace a su fuente y la fecha en que se leyó; si una fuente no se
pudo leer, dilo. Al final, pregunta al usuario si quiere el documento también como página privada para leerlo
cómodo. Actualiza `plans/MEMORIA.md`.

---

## Prompt 6: subir a IONOS

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan.

Solo con permiso del usuario en esa sesión:
- Comprueba que los archivos del servidor sean la versión del último commit (SHA-256) y respáldalos en
  `~/necutla/respaldos/2026-11-29-pedir-ahora/antes.tar` (permisos 600).
- Sube por rsync a `~/necutla/` los archivos cambiados (web, `public/app/`) y comprueba que queden idénticos.
  Sin cambios en la base. Credenciales leídas a variables (`sshpass -e`), nunca impresas.
- En vivo: `/healthz`, la ficha de un producto, el carrito y `version.json`; con Chrome a 1280, 360 y movimiento
  reducido, un solo amarillo en la ficha, "Pedir ahora" lleva al carrito y nada se mueve al cargar (con las
  cookies decididas). No crear pedidos reales.

Actualiza el estado del plan (solo el campo estado) y `plans/MEMORIA.md`.
