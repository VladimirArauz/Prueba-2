# Jerarquía de las tarjetas y del precio (regla 60-30-10) y nombre en la barra

- **Fecha:** 2026-11-27
- **Estado:** aplicado
- **Prompts:** `plans/prompts/2026-11-27-jerarquia-precio-tienda-y-nombre-en-barra.md`
- **Alcance:** tarjeta de producto, ficha del producto, carrito, tarjeta de oferta y promociones (web y app de Android 2.6.0), y el error del nombre del cliente en la barra de la tienda.


## Contexto

- **Lo que pidió el usuario:** en la tarjeta de producto, todo el texto pesa igual. Precio, nombre y tienda van en `--tinta` con
  grosores parecidos (precio 22px/800, nombre 16px/500, tienda 14px/600 justo debajo del nombre, estrellas 14px/600 en
  tinta). "Tecnología" parece parte del nombre del producto.
- **Lo que dice el reel** (DgJMaeSODIz de @danmar.projectss, leído con `/embed/captioned/`): la regla 60-30-10.
  - 60 % un color que domina, 30 % uno que acompaña y 10 % uno que resalta. "Si todo resalta, nada resalta."
  - En Necutla eso es 60 % `--gis`/`--hoja`, 30 % `--tinta` y 10 % `--senal`.
  - Hoy la tinta llena todo el texto de la tarjeta y el amarillo cae en el botón, no en el precio.
- **Decisiones del usuario (2026-11-27):**
  1. La tienda va en un **letrero `--tinta` sobre la esquina de la foto**.
  2. El precio va en una **placa `--senal` con borde `--tinta`**. Para dejar un solo amarillo por tarjeta, **"Agregar al
     carrito" pasa a secundario** en las tarjetas. Esto cambia la decisión del 2026-11-07, que lo dejaba amarillo.
- **El usuario pidió revisar toda la parte de productos**, no solo las tarjetas:
  - En la ficha `/p/<id>`, la tienda va **encima del h1** (`#producto-tienda`), que es justo la "etiqueta encima del
    título" que prohíbe `plans/CLAUDE.md`.
  - El precio queda debajo de la descripción.
- **Error del nombre en la barra.** El nombre del cliente junto al carrito solo aparece después de abrir Mi cuenta. Causa
  probable, según el código:
  - La cookie de sesión es `SameSite=Strict` (`app/sesiones.php:128`). Cuando se llega desde otro sitio (un enlace de
    WhatsApp, Google o Instagram), el navegador no manda la cookie en esa primera carga. Así, `con_nombre_cuenta()`
    (`app/paginas.php:369`) pinta "Mi cuenta".
  - Solo `cuenta.js:187` llama a `pintarCuentaBarra()`. Ninguna otra página revisa la sesión desde el navegador.
  - Tampoco se repinta si la página sale de la caché de atrás/adelante (`pageshow` con `persisted`).

## Reglas que se respetan

- Solo los tokens que ya existen.
- El amarillo, solo como relleno con borde `--tinta` o como texto sobre `--tinta`.
- Un solo amarillo por tarjeta.
- Sin `uppercase`, sin sombras, sin estilos en línea.
- Contraste AA, 360px sin scroll horizontal y objetivos de 48px en botones a 640px o menos.
- Se conservan `.card-img-wrap[data-fotos]` (carrusel), los selectores de `ajustarFoto()` (`comun.js:531`),
  `data-action`, `data-id` y `data-wa-for`.
- La cookie se queda en `Strict`. No se debilita la sesión por esto.
- Regla vigente: cada cambio también va en la app de Android, con un APK nuevo.

## Cambios

### 1. Tarjeta de producto (web): `tarjetaProducto()` en `public/js/comun.js:693` y `.card-producto` en `public/style.css:5679`

- **Orden nuevo:**
  1. Foto, con el letrero de la tienda encima.
  2. Placa del precio.
  3. Nombre.
  4. Estrellas.
  5. Etiquetas y detalle de la oferta.
  6. Botón.
- **Letrero de la tienda (solo con `conTienda`):**
  - Un `div.card-foto` con `position: relative` envuelve el `<a class="card-img-wrap">`, que no cambia. El
    `<a class="card-tienda">` va encima, en la esquina superior izquierda, con `icon(p.icono)` y el nombre (la API ya
    manda `icono`).
  - Se pone como hermano del enlace de la foto, no dentro: un enlace no puede ir dentro de otro.
  - Estilo: fondo `--tinta`, texto `--hoja` a 14px/600, radio de 4px (letrero), recortado con elipsis a
    `calc(100% - 16px)` y alto mínimo de 32px. Se lee como letrero de tienda, aparte del producto.
  - La foto no se mueve: el letrero va encima, así que no hay CLS.
  - En la tienda (`/t/<slug>`) no se muestra, porque todos los productos son de la misma tienda.
- **Placa del precio:** en `precioProducto()` (`comun.js:487`), nueva clase `.price-placa`:
  - Fondo `--senal`, borde de 2px `--tinta`, radio de 6px, `tabular-nums` y `align-self: flex-start`.
  - Tamaño: 24px/800 en escritorio y 20px a 40em o menos.
  - Con oferta, la placa lleva el precio de oferta. El precio tachado y "Ahorras X%" van a su lado, en `--texto-2` y
    `--tinta` a 14px.
  - `precioProducto()` también lo usa la ficha, así que la placa se activa solo en las tarjetas, con una opción o con
    `.card-producto .price-placa`.
- **Lo que baja de peso:**
  - Nombre en `--tinta` a 16px/400 (antes 500).
  - El número de las estrellas, "Sin opiniones todavía", `.offer-detail` y los `status-badge` ("3 colores",
    "Agotado") en `--texto-2`. Las estrellas llenas siguen en tinta.
- **Etiqueta de oferta (`.tag-oferta`, `comun.js:480`):** dejaría dos amarillos en la tarjeta, así que en las tarjetas
  pasa a contorno (`--hoja` con borde `--tinta`). El remate sigue invertido (`.is-remate`, señal sobre tinta).
- **Botón:** en `accionProducto()` (`comun.js:494`), "Agregar al carrito" lleva `.btn secondary` cuando no es
  `enDetalle`. En la ficha sigue amarillo (ver 2). El resto de los botones de tarjeta ya es secundario o `wa`.
- **Esqueleto** (`comun.js:833`): el mismo orden y alto (letrero, placa, 2 líneas de nombre, estrellas y botón), para
  que no haya salto.
- **Riel de "Ofertas de hoy" y vitrina** (`comun.js:763`, `portada.js:197/213/318`): usan `tarjetaProducto` y heredan
  todo. Hay que revisar que la placa quepa en las columnas del riel a 360 (46 %).

### 2. Ficha del producto: `public/producto.html:118` y `public/js/producto.js`

- Se quita `#producto-tienda` de encima del h1 (arregla la etiqueta prohibida).
- **Orden nuevo:**
  1. h1.
  2. Estrellas.
  3. Precio.
  4. Etiquetas y oferta.
  5. Colores.
  6. Acción y WhatsApp.
  7. Letrero "Vendido por {tienda}" con icono, en tinta, enlazado a la tienda.
  8. Descripción.
- El precio queda arriba, cerca del botón.
- **Precio de la ficha:** `--tinta` a 28px/800 (`--letra-h2`), sin placa. Aquí "Agregar al carrito" es el botón
  principal de la página y se queda amarillo: un solo amarillo por grupo, como pide la regla. El precio tachado y el
  ahorro siguen a su lado.
- Hay que conservar el id `#producto-tienda`, o cambiarlo también en `producto.js`. También hay que revisar
  `app/paginas.php`, que pinta el h1 y la foto desde el servidor, para que no haya CLS.

### 3. Lo demás de la parte de productos

- **Carrito** (`public/js/carrito.js`, `.cart-*`):
  - El precio de cada línea en tinta con `tabular-nums`, y el nombre de la tienda de cada grupo como el mismo letrero
    tinta.
  - El total de cada tienda a 22px/800 (`--letra-h3`).
  - El botón verde de WhatsApp no cambia.
- **Tarjeta de oferta de la tienda** (`tarjetaOferta`, `tienda.js:93`) y precios del letrero de promociones
  (`.letrero-item .price-old`): la misma escala. Precio en tinta a 22px/800 y lo secundario en `--texto-2`.
- **Revisión 60-30-10 de la portada, la tienda y la ficha:** se mide en Chrome cuánto del área visible es `--senal` a
  1280 y a 360. Si pasa de ~10 %, se baja lo que no es acción ni precio (por ejemplo, filtros o chips que sigan
  amarillos), solo con clases que ya existan.
- `README.md`: una línea sobre la jerarquía de la tarjeta.

### 4. Error del nombre en la barra: `public/js/comun.js` y `public/js/cuenta.js`

1. **Primero se reproduce y se confirma la causa** con Chrome contra el XAMPP local:
   - Se entra con un cliente temporal.
   - Desde una página en `http://127.0.0.1:8081` (otro sitio para el navegador), se toca un enlace a
     `http://localhost:8081/`. Debe salir "Mi cuenta".
   - Se comprueba con `curl` y la cookie que las 9 páginas públicas sí pintan el nombre cuando la cookie llega. Esto
     descarta que la expresión de `con_nombre_cuenta` falle en alguna página.
2. **Arreglo sin pedir de más:**
   - `cuenta.js`, al entrar o en `render`, guarda una pista `localStorage.necutla_cuenta = "1"` (sin el nombre). Al
     salir, la borra.
   - Si la barra ya llega con `.barra-nombre`, `comun.js` también pone la pista.
   - En `DOMContentLoaded`, si la barra dice "Mi cuenta" y hay pista, `comun.js` llama a `sesionCompra()`
     (`comun.js:1427`, que ya existe y guarda el resultado en `compra`). Luego pinta con `pintarCuentaBarra()` o borra
     la pista si ya no hay sesión.
   - Los visitantes sin cuenta no hacen ninguna petición de más, así que no suben el límite de 300.
   - Con `pageshow` y `event.persisted`, se hace la misma revisión.
   - `carrito.js` ya pide la sesión. Debe reutilizar `compra` y no pedirla dos veces.
3. Si la causa resulta ser otra, se corrige esa y se anota en la memoria. El arreglo de la pista sirve de todos modos.

### 5. App de Android 2.6.0 (`~/AndroidStudioProjects/NecutlaMovil`)

- Lo mismo en la tarjeta y la ficha nativas:
  - En la tarjeta (`ui/Comp.kt`, `ui/pantallas/Comunes.kt` / `Inicio.kt` / `Buscar.kt` / `Tienda.kt`): letrero tinta
    de la tienda sobre la foto (solo fuera de la tienda), placa amarilla del precio, nombre en 400, lo secundario en
    `N.Texto2` y "Agregar al carrito" secundario.
  - En `Producto.kt`: precio en tinta a 28sp debajo del título, "Vendido por" abajo y la acción en amarillo.
- El nombre en la barra no aplica, porque la app es nativa.
- `versionName` 2.6.0 y `versionCode` 11, con la misma firma. El APK va en
  `~/Escritorio/Versiones Necutla Movil/Android/Necutla-2.6.0.apk`, `public/app/necutla-android.apk` y `version.json`.

## Prompts (en orden; cada uno empieza leyendo `plans/CLAUDE.md` y este plan)

0. Crear el plan y los prompts en `plans/`.
1. Tarjeta de producto en la web (sección 1) y su esqueleto.
2. Ficha del producto (sección 2).
3. Carrito, tarjeta de oferta, promociones y la medida 60-30-10 (sección 3).
4. Error del nombre en la barra (sección 4): reproducir, arreglar y probar.
5. App 2.6.0 (sección 5) y prueba en el emulador.
6. Subir a IONOS (con permiso; respaldo de los archivos del servidor y comparación con SHA-256 antes de subir), revisar en
   vivo, y actualizar `plans/MEMORIA.md` y el estado del plan.

## Verificación

- Chrome (Playwright del venv de `~/estudio/tests`) a 1280, 360 y movimiento reducido, en la portada, búsqueda, tienda,
  ficha, carrito y promociones:
  - Sin scroll horizontal, CLS menor a 0.02 con las cookies decididas, sin errores de consola ni de CSP y ningún texto
    de menos de 14px.
  - Contraste AA del letrero (hoja sobre tinta) y de la placa (tinta sobre señal).
  - Un solo elemento `--senal` por tarjeta.
  - El letrero de la tienda lleva a `/t/<slug>`, y la foto y el nombre a `/p/<id>`.
  - El carrusel de la tarjeta y "Agregar al carrito" siguen funcionando, con el contador y el evento `add_to_cart`.
- Nombre en la barra:
  - Con cliente temporal: llegada desde otro sitio, recarga, atrás/adelante, salir (vuelve a "Mi cuenta" y borra la
    pista).
  - Sin cuenta: ninguna petición a `/api/clientes/sesion` fuera de carrito y cuenta.
- `ataques.js` completo. Lo que creen las pruebas se borra por `creado_en`.
- App: emulador contra el XAMPP local (Inicio, Buscar, Tienda, Producto y Carrito a 360 dp y con letra al 200 %), y
  `apksigner verify`.
