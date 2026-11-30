# Prompts: jerarquía de las tarjetas y del precio (60-30-10) y nombre en la barra

Plan: `plans/planes/2026-11-27-jerarquia-precio-tienda-y-nombre-en-barra.md`. Se corren en orden, uno por sesión o seguidos.
El prompt 0 ya se hizo al crear el plan (2026-11-27).

---

## Prompt 1: tarjeta de producto en la web

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y `plans/planes/2026-11-27-jerarquia-precio-tienda-y-nombre-en-barra.md` (sección 1).

1. En `public/js/comun.js`, `tarjetaProducto()`, pon este orden: foto, placa del precio, nombre, estrellas, etiquetas y oferta, botón y `data-wa-for`.
   - Envuelve el `<a class="card-img-wrap">` en un `div.card-foto` y no cambies el enlace.
   - Con `conTienda`, agrega como hermano el `<a class="card-tienda" href="/t/<slug>">` con `icon(p.icono)` y el nombre de la tienda, todo con `escapeHTML`. Si `p.icono` no está en `iconos.js`, usa `store`.
   - Quita la `card-sub` de debajo del nombre.
   - Antes de quitarla, busca con grep quién usa `.card-sub` y `.card-img-wrap`: `ajustarFoto()`, el carrusel de tarjeta, `producto.js` y la portada.
2. Placa del precio en `precioProducto()`, con una opción `{ placa: true }` que solo usan las tarjetas:
   - Clase `.price-placa`, con fondo `--senal`, borde de 2px `--tinta`, radio de 6px, `tabular-nums` y `align-self: flex-start`.
   - Tamaño: 24px/800 en escritorio y 20px a 40em o menos.
   - Con oferta, la placa lleva el precio de oferta. El precio tachado y "Ahorras X%" van fuera de la placa.
3. En `public/style.css`, `.card-producto`:
   - Nombre a 16px/400.
   - El número de las estrellas, `.rating-none`, `.offer-detail` y los `status-badge` en `--texto-2`.
   - `.tag-oferta` dentro de `.card-producto` en contorno (`--hoja` con borde `--tinta`). `.is-remate` no cambia.
   - `.card-tienda`: posición absoluta arriba a la izquierda (8px), fondo `--tinta`, texto `--hoja` a 14px/600, radio de 4px, alto mínimo de 32px, `max-width: calc(100% - 16px)` con elipsis, y foco visible.
   - Sin sombras ni colores nuevos.
4. En `accionProducto()`, "Agregar al carrito" lleva `.btn secondary` cuando no es `enDetalle`. En la ficha sigue amarillo.
5. Esqueleto de la tarjeta (`ESQUELETOS.tarjeta`): el mismo orden y los mismos altos, para que no haya salto.
6. Prueba en local con Chrome (Playwright del venv de `~/estudio/tests`) a 1280, 360 y movimiento reducido. Páginas: portada (riel de "Ofertas de hoy", "Lo más pedido" o "Lo nuevo", búsqueda) y `/t/tecnologia`.
   - Un solo elemento `--senal` por tarjeta.
   - Letrero solo fuera de la tienda: lleva a `/t/<slug>`, y la foto y el nombre a `/p/<id>`.
   - El carrusel de la tarjeta funciona con el mouse.
   - "Agregar al carrito" sube el contador y manda `add_to_cart`.
   - Contraste AA de la placa y del letrero.
   - Sin scroll horizontal, CLS menor a 0.02, sin errores y ningún texto de menos de 14px.
7. Actualiza `plans/MEMORIA.md` (plan "en curso").

---

## Prompt 2: ficha del producto

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan (sección 2).

1. En `public/producto.html`, quita el enlace de la tienda de encima del h1. El nuevo orden es: h1, estrellas, precio, etiquetas y oferta, colores, acción, WhatsApp, letrero "Vendido por {tienda}" y descripción.
   - Conserva los ids. Si `#producto-tienda` cambia de lugar o de clase, ajusta `public/js/producto.js`.
2. "Vendido por {tienda}" lleva el icono de la tienda y enlaza a `/t/<slug>`. Usa el mismo estilo de letrero tinta que `.card-tienda`, en flujo normal (no encima de la foto).
3. Precio de la ficha: `--tinta` a 28px/800 (`--letra-h2`), sin placa, con el tachado y el ahorro a su lado. "Agregar al carrito" sigue amarillo.
4. Revisa `app/paginas.php`, que pinta la foto y el h1 desde el servidor. No debe haber salto al llegar el precio: reserva su alto si hace falta.
5. Prueba `/p/<id>` con y sin oferta, con colores, con servicio y agotado, a 1280, 360 y movimiento reducido.
   - CLS menor a 0.02 con las cookies decididas.
   - Sin etiqueta encima del h1.
   - El carrusel y los colores funcionan.
   - Sin errores ni scroll horizontal.
6. Actualiza `plans/MEMORIA.md`.

---

## Prompt 3: carrito, ofertas, promociones y la medida 60-30-10

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan (sección 3).

1. `public/js/carrito.js` y `.cart-*` de `style.css`:
   - Nombre de la tienda de cada grupo como letrero tinta, con su icono.
   - Precio de cada línea en tinta con `tabular-nums`.
   - Total de cada tienda a 22px/800.
   - El botón de WhatsApp y la lógica del carrito no cambian.
2. `tarjetaOferta()` en `public/js/tienda.js` y el letrero de promociones: precio en tinta a 22px/800 y lo secundario en `--texto-2`.
3. Mide en Chrome qué parte del área visible es `--senal` en la portada, `/t/tecnologia`, `/p/<id>`, el carrito y promociones, a 1280 y a 360.
   - Cuenta los elementos cuyo fondo calculado sea el de `--senal`.
   - Si pasa de ~10 %, propón al usuario qué bajar antes de cambiarlo. Solo con clases que ya existan.
4. `README.md`: una línea sobre la jerarquía de la tarjeta (placa de precio, letrero de tienda y botón secundario).
5. Prueba las mismas páginas a 1280, 360 y movimiento reducido. Actualiza `plans/MEMORIA.md`.

---

## Prompt 4: nombre del cliente en la barra

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan (sección 4).

1. **Reproduce antes de arreglar**, con un cliente temporal en el XAMPP local:
   - Entra en `http://localhost:8081/cuenta.html`.
   - Abre una página en `http://127.0.0.1:8081` (otro sitio) con un enlace a `http://localhost:8081/` y tócalo. Anota si la barra dice "Mi cuenta".
   - Con `curl` y la cookie de la sesión, pide las 9 páginas públicas y comprueba que todas traen `barra-nombre`. Esto descarta que la expresión de `con_nombre_cuenta()` falle en alguna.
   - Si la causa no es `SameSite=Strict`, anota cuál es y corrígela.
2. Arreglo, sin tocar la cookie (sigue `Strict`):
   - `cuenta.js`: con sesión de cliente, guarda `localStorage.necutla_cuenta = "1"` (sin el nombre). Al salir o si no hay sesión, la borra.
   - `comun.js`: si la barra llega con `.barra-nombre`, pone la pista.
   - En `DOMContentLoaded`, si la barra dice "Mi cuenta" y hay pista, llama a `sesionCompra()` y pinta con `pintarCuentaBarra()`, o borra la pista si ya no hay cliente.
   - Haz lo mismo en `pageshow` con `event.persisted`.
   - Que `carrito.js` reutilice el resultado y no pida `/api/clientes/sesion` dos veces.
3. Prueba a 1280 y 360:
   - Llegada desde otro sitio, recarga, Atrás y Adelante, y entrar y salir en otra pestaña: al volver, el nombre se corrige.
   - Sin cuenta: ninguna petición a `/api/clientes/sesion` fuera del carrito y de Mi cuenta.
   - Nombre con `<script>`: sale escapado.
4. Corre `ataques.js` completo. Borra lo que creen las pruebas por `creado_en`, y también el cliente temporal y la tabla `limites` local.
5. Actualiza `plans/MEMORIA.md` (también el pendiente (a2) del 2026-11-24: el nombre en la barra).

---

## Prompt 5: app de Android 2.6.0

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan (sección 5).

1. En `~/AndroidStudioProjects/NecutlaMovil`, cambia la tarjeta de producto (`ui/Comp.kt` y las pantallas que la usan):
   - Letrero `N.Tinta` de la tienda sobre la foto (solo fuera de la tienda) y placa `N.Senal` del precio con borde `N.Tinta`.
   - Nombre en peso 400 y lo secundario en el color de `--texto-2`.
   - "Agregar al carrito" secundario.
2. En `Producto.kt`: precio en tinta a 28sp debajo del título, la acción en amarillo y "Vendido por {tienda}" abajo.
3. En el carrito: letrero de la tienda por grupo y el total en 22sp/800.
4. Sube a `versionName` 2.6.0 y `versionCode` 11. Compila con `JAVA_HOME=/opt/android-studio/jbr` y la misma firma, y revisa con `apksigner verify`.
5. Copia el APK a `~/Escritorio/Versiones Necutla Movil/Android/Necutla-2.6.0.apk` y a `public/app/necutla-android.apk`, y actualiza `public/app/version.json` (tamaño y SHA-256).
6. Prueba en el emulador (debug contra el XAMPP local; antes, `./gradlew --stop`): Inicio, Buscar, Tienda, Producto y Carrito a 360 dp y con letra al 200 %. Actualiza `plans/MEMORIA.md`.

---

## Prompt 6: subir a IONOS y cerrar

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan.

1. **Pide permiso al usuario antes de subir.**
2. Arma la lista de archivos que cambiaron desde el último commit subido.
   - Compara con SHA-256 que los del servidor sean esa versión.
   - Respalda en `~/necutla/respaldos/2026-11-27-jerarquia/antes.tar` (permisos 600) y sube por rsync a `~/necutla/`.
   - Lee las credenciales a variables, sin imprimirlas.
3. En vivo:
   - Con `curl`: `/healthz`, `version.json` y el SHA-256 del APK.
   - En Chrome, a 1280, 360 y movimiento reducido: portada, tienda, ficha, carrito y promociones, sin errores ni scroll horizontal y con CLS menor a 0.02.
   - Un amarillo por tarjeta.
   - El nombre en la barra con sesión lo prueba el usuario (Turnstile).
4. Cambia el estado del plan a `aplicado`, actualiza `plans/MEMORIA.md` y haz commit si el usuario lo pide.
