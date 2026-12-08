# Prompts: ficha del producto, menús y caja para subir fotos

Plan: `plans/planes/2026-12-04-ficha-menus-y-subir-fotos.md`. Diseños aprobados:
https://claude.ai/artifact/JbgTBvwSmxC7ffqV5ckyZo. Se corren en orden.

---

## Prompt 1: ficha del producto (web)

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y `plans/planes/2026-12-04-ficha-menus-y-subir-fotos.md`.

Aplica la Parte A:
- `public/producto.html`, `public/js/producto.js` y `public/style.css`: miniaturas a la izquierda de la foto
  grande en escritorio y debajo en celular, reusando `crearCarrusel` de `public/js/comun.js`. En celular la foto
  se desliza con scroll-snap y muestra "1 de N".
- Orden de la caja: letrero de la tienda, h1, estrellas, precio grande con "Precio final. Pagas al recibir.",
  colores, botones (`accionProducto` sin cambios), tarjeta `.producto-entrega` y "Vendido por". Los servicios
  no llevan la tarjeta de entrega.
- Descripción debajo de la galería, recortada a 2 renglones, con "Ver la descripción completa" / "Ver menos".
  Conserva `#producto-desc` y su `white-space: pre-wrap`.
- `.barra-compra` (62em o menos): precio, "Pedir ahora" y el botón de icono del carrito (con `aria-label`).
  Aparece con `IntersectionObserver` cuando los botones de la caja salen por arriba, y lleva el mismo color
  elegido y el mismo estado agotado. Entra en 150 ms y sin animación con movimiento reducido; no tapa el pie.
- Si `app/paginas.php` pinta la foto o el nombre desde el servidor, ajústalo a la estructura nueva.
- Iconos de Lucide del sprite (`map-pin`, `banknote`, `clock`): agrega el que falte a `public/iconos.js`.

Conserva los `id`, `data-action` y clases que usa el JS. No pongas JS ni estilos en línea. No cambies la API ni
el envío por WhatsApp. Actualiza `plans/MEMORIA.md`.

---

## Prompt 2: menú "Tiendas" (web)

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan.

Aplica la Parte B en `public/js/comun.js` (`initBarraLateral`, `abrirTiendas`, `seguirCursor`) y en
`public/style.css`:
- Sin hueco: `.side-flyout` empieza en el borde de la barra.
- Abrir con intención: con el mouse, "Tiendas" abre tras 80 ms quieto encima; con clic abre al instante.
- Teclado: flecha derecha abre y enfoca la primera tienda, arriba y abajo recorren las tiendas, y Esc o flecha
  izquierda cierran y regresan el foco a "Tiendas".

Conserva el triángulo (300 y 150 ms), el cajón del celular y los `aria-expanded`. Actualiza `plans/MEMORIA.md`.

---

## Prompt 3: caja para subir fotos en Necutools (web)

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan.

Aplica la Parte C:
- `.zona-foto` en `public/style.css`:
  - Normal: borde punteado de 2px `--linea` (excepción de diseño solo de este plan); al pasar el mouse, `--tinta`.
  - Arrastrando: borde sólido `--tinta` y fondo `--gis`.
  - Error: `--aviso`.
- `crearZonaFoto(input, opciones)` en `public/js/necutools.js`. El `input` real sigue dentro de la caja, con el
  mismo `id` y `name`, oculto a la vista pero enfocable.
- Estados de la caja:
  - Vacía y arrastrando.
  - Lista: vista previa cuadrada, nombre y tamaño, "Cambiar foto" y "Quitar".
  - Subiendo: barra con % y "Cancelar".
  - Error: dice qué pasó y cómo arreglarlo.

  Valida en el navegador lo mismo que `leerImagen`; el servidor no cambia.
- Los 5 campos (`tienda-imagen`, `prod-imagen`, `color-imagen`, `foto-imagen`, `promo-imagen`) usan la caja.
  - En tienda, producto, color y promoción, la foto se sube al guardar.
  - Al editar, la caja muestra la imagen actual.
  - "Quitar" sobre una imagen guardada marca `quitar_imagen`. La casilla se oculta, pero el campo sigue.
- `apiConAvance()`: XMLHttpRequest con `upload.onprogress`, con las mismas cabeceras, credenciales, errores y
  JSON que `api()`.
- Carrusel: el input acepta varias fotos (`multiple`). Súbelas una tras otra, solo hasta las que falten para
  `MAX_FOTOS_EXTRA`, cada una con su avance. Si sobran, avisa cuántas no entraron.

Sin JS ni estilos en línea. Respeta `prefers-reduced-motion`. Documenta en `README.md` y actualiza
`plans/MEMORIA.md` (anota la excepción del borde punteado).

---

## Prompt 4: pruebas web en local

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan.

Prueba con el XAMPP local (http://localhost:8081/) y Chrome con Playwright, a 1280 y 360 px y con movimiento
reducido:

**Ficha del producto** (normal, con colores, con oferta, agotado y servicio):
- Un solo botón amarillo por grupo.
- La barra pegada aparece y se va cuando debe, y lleva el mismo color y el mismo estado agotado que la caja.
- La descripción se abre y se cierra.

**Menú "Tiendas":**
- Cruzar "Tiendas" sin detenerse no lo abre.
- Bajar en diagonal hasta la última tienda no lo cierra.
- Funciona con el teclado y Esc lo cierra.

**Caja de fotos** (con un dueño y un encargado temporales, en los 5 campos y con fotos PNG reales):
- Fotos de 25 KB y 900 KB se guardan.
- Una de más de 1 MB y un archivo que no es imagen dan error.
- Arrastrar y soltar funciona.
- "Quitar" borra la imagen guardada.
- El carrusel acepta 3 fotos a la vez y avisa cuando eliges más de las que caben.
- Un encargado de otra tienda recibe 403.

**En todas las páginas:** sin scroll horizontal, CLS menor a 0.02, ningún texto de menos de 14px y sin errores
de consola ni de CSP.

Corre `scripts/seguridad/ataques.js` contra localhost. Al final, borra lo que crearon las pruebas y vacía
`limites`. Anota los resultados en `plans/MEMORIA.md`.

---

## Prompt 5: app 2.8.0

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan.

En `~/AndroidStudioProjects/NecutlaMovil` aplica la Parte D:

**`ui/pantallas/Producto.kt`:**
- Carrusel con "1 de N".
- Precio grande con "Pagas al recibir".
- Tarjeta de entrega.
- Descripción recortada.
- Barra inferior cuando los botones salen de la vista, sin animación si "Quitar animaciones" está activo.

**`ui/necutools/`:**
- La caja de foto con vista previa, avance, error, "Cambiar foto" y "Quitar".
- En el carrusel, `PickMultipleVisualMedia` hasta las fotos que falten.

**Versión y entrega:**
- `versionCode` 13 y `versionName` "2.8.0".
- Compila con `JAVA_HOME=/opt/android-studio/jbr` y firma con la misma llave.
- Copia el APK a `~/Escritorio/Versiones Necutla Movil/Android/Necutla-2.8.0.apk` y a
  `public/app/necutla-android.apk`, con `public/app/version.json` (tamaño y SHA-256).

**Las pruebas son en el teléfono conectado por USB, no en el emulador:**
- Al empezar:
  - Compila la debug con `./gradlew -PsitioDebug=http://127.0.0.1:8081 assembleDebug`.
  - Corre `adb reverse tcp:8081 tcp:8081`.
  - Instala `com.yancore.necutla.debug`.
- Prueba con la letra al 100 % y al 200 %.
- Al terminar:
  - `adb uninstall com.yancore.necutla.debug`.
  - `adb reverse --remove tcp:8081`.
  - La letra del sistema otra vez en 1.0.
  - La app normal no se toca.

Actualiza `plans/MEMORIA.md`.

---

## Prompt 6: subir a IONOS

Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan.

Solo con permiso del usuario en esa sesión:
- Comprueba por SHA-256 que los archivos del servidor sean la versión del último commit.
- Respáldalos en `~/necutla/respaldos/2026-12-04-ficha-y-fotos/antes.tar` (permisos 600).
- Sube por rsync a `~/necutla/` lo que cambió y comprueba que quedó idéntico. La base no cambia.
- Lee las credenciales a variables (`sshpass -e`); nunca las imprimas.
- Revisa en vivo, sin crear datos y con Chrome a 1280 y 360 px y con movimiento reducido:
  - `/healthz` y `version.json`.
  - La ficha de un producto y su barra pegada.
  - El menú "Tiendas".
  - Que nada se mueva al cargar.

Actualiza el estado del plan (solo el campo estado) y `plans/MEMORIA.md`.
