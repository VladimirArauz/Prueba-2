# Plan: ficha del producto con menos texto, menús que no se cierran y caja para subir fotos

- **Fecha:** 2026-12-04
- **Estado:** aplicado
- **Prompts:** `plans/prompts/2026-12-04-ficha-menus-y-subir-fotos.md`
- **Alcance:** ficha del producto (web y app), menú "Tiendas" de la barra lateral (web), caja para subir fotos en Necutools (web y app), app 2.8.0 y subida a IONOS.
- **Diseños aprobados:** https://claude.ai/artifact/JbgTBvwSmxC7ffqV5ckyZo (privado)

## Contexto
El usuario pasó 3 reels (Dgd08yisTCk y DggbbypsGlI de jiron.design, DgfN5xGzOUG de code.xr) y pidió ver los
diseños antes del plan. Diseños aprobados el 2026-12-04 en la página privada
https://claude.ai/artifact/JbgTBvwSmxC7ffqV5ckyZo:
1. **Ficha del producto** (reel de Mercado Libre, "todo repartido en tres scrolls"): fotos primero, el precio
   final como número principal con "Pagas al recibir", entrega/pago/horario en una sola tarjeta, botón siempre
   a la mano (barra pegada abajo en celular y tableta).
2. **Menús** (reel de menús de contexto que se cierran solos): el menú "Tiendas" ya tiene la zona segura; se
   agrega: sin hueco entre botón y panel, abrir con intención (80 ms quieto) y teclado completo.
3. **Subir fotos en Necutools** (reel "Upload Button V2", sin brillos ni degradados): caja para arrastrar o
   elegir, vista previa, avance, error claro, "Cambiar foto" y "Quitar".

Decisiones del usuario: entran los 3; la caja lleva **borde punteado** (excepción de diseño solo para este
plan); en el carrusel se pueden subir **varias fotos a la vez** (hasta las que falten para 5).

## Contenido del plan

### Parte A: ficha del producto (web)
- `public/producto.html`: miniaturas (`.producto-miniaturas`, botones con `aria-pressed` y `aria-label`) a la
  izquierda de la foto grande en escritorio, debajo en celular; reutilizar `crearCarrusel` de `comun.js`
  (las miniaturas llaman a su `ir(i)`). En celular la foto se desliza (scroll-snap) con "1 de N".
- Orden de `.producto-info`: letrero de tienda, h1, estrellas, precio (más grande, `tabular-nums`) con
  "Precio final. Pagas al recibir." debajo, colores, botones ("Pedir ahora" / "Agregar al carrito", sin
  cambiar `accionProducto`), tarjeta `.producto-entrega` (Entrega en el Metro, Pagas al recibir, horario;
  iconos `map-pin`, `banknote` y `clock` de Lucide, agregar a `iconos.js` el que falte), "Vendido por".
  Servicios: sin la tarjeta de entrega, con el botón de WhatsApp de hoy.
- Descripción debajo de la galería, recortada a 2 renglones con "Ver la descripción completa" / "Ver menos"
  (conserva `white-space: pre-wrap` y `#producto-desc`).
- Barra pegada abajo (`.barra-compra`, ≤62em, donde la caja deja de ir `sticky`): precio, "Pedir ahora" y
  botón de icono del carrito con `aria-label`; aparece con `IntersectionObserver` cuando los botones de
  `#producto-accion` salen por arriba; mismos `data-action`, `data-id`, color y estado agotado que los de la
  caja (`producto.js`, `elegirColor`). Sube en 150 ms con `--curva-entra`; sin animación con movimiento
  reducido; reserva su alto con `padding-bottom` del `main` para no tapar el pie; sin CLS.
- `app/paginas.php`: si pinta la foto y el nombre desde el servidor, mantener ese HTML con la estructura nueva.

### Parte B: menús (web)
`public/js/comun.js` (`initBarraLateral`, `abrirTiendas`, `seguirCursor`) y `public/style.css`:
- Sin hueco: el `.side-flyout` empieza en el borde de la barra (revisar `left` y bordes en ambos estados).
- Abrir con intención: al pasar el mouse por "Tiendas", abre tras 80 ms quieto encima; clic abre al instante.
- Teclado: flecha derecha en "Tiendas" abre y enfoca la primera tienda; arriba/abajo recorren; Esc o flecha
  izquierda cierran y regresan el foco a "Tiendas". Conservar el triángulo (`vaHaciaPanel`, 300/150 ms), el
  cajón del celular y los `aria-expanded`.

### Parte C: caja para subir fotos (Necutools web)
- Componente `.zona-foto` en `public/style.css` (borde 2px **punteado** `--linea`; hover `--tinta`; arrastrando:
  sólido `--tinta` y fondo `--gis`; error: `--aviso`) y función `crearZonaFoto(input, opciones)` en
  `public/js/necutools.js`. El `<input type="file">` real queda dentro (mismos `id` y `name`), visualmente
  oculto pero enfocable; `<label>` intacto.
- Estados: vacía, arrastrando, lista (vista previa cuadrada con `URL.createObjectURL`, nombre y tamaño,
  "Cambiar foto" y "Quitar"), subiendo (barra `--tinta` con % y "Cancelar") y error ("La foto pesa 1.4 MB.
  Elige una de hasta 1 MB o redúcela."; tipo no permitido). Validación en el navegador igual a `leerImagen`;
  el servidor no cambia sus revisiones.
- Se aplica a los 5 campos: `tienda-imagen`, `prod-imagen`, `color-imagen`, `foto-imagen`, `promo-imagen`.
  En tienda, producto, color y promoción la foto se sube al guardar: la caja muestra la vista previa y la
  barra de avance aparece al guardar. "Quitar" con imagen ya guardada marca el `quitar_imagen` (la casilla
  "Quitar la imagen" se oculta, el campo sigue). Al editar, la caja muestra la imagen actual.
- Avance real: `apiConAvance()` (XMLHttpRequest con `upload.onprogress`, mismas cabeceras, credenciales,
  errores y JSON que `api()` de `comun.js`), usada solo donde hay imagen.
- Carrusel (`form-foto`): `multiple`; sube las elegidas una tras otra (hasta las que falten para
  `MAX_FOTOS_EXTRA`), cada una con su avance; si sobran, aviso con cuántas no entraron. Mismo endpoint de hoy.
- Sin JS ni estilos en línea; textos sin disculpas; `prefers-reduced-motion` sin transición en la barra.

### Parte D: app 2.8.0 (`~/AndroidStudioProjects/NecutlaMovil`)
- `ui/pantallas/Producto.kt`: carrusel a todo lo ancho con "1 de N", precio grande con "Pagas al recibir",
  tarjeta de entrega, descripción recortada con "Ver la descripción completa", y barra inferior (precio,
  "Pedir ahora", carrito) cuando los botones salen de la vista (`LazyListState`), sin animación con
  "Quitar animaciones".
- `ui/necutools/` (`NtComun.kt` y donde se elige imagen): la misma caja (sin arrastrar) con vista previa,
  avance, error, "Cambiar foto" y "Quitar"; en el carrusel `PickMultipleVisualMedia` hasta las que falten.
- Los menús no aplican a la app (no hay hover).
- `versionCode` 13, `versionName` 2.8.0, misma firma, APK a `~/Escritorio/Versiones Necutla Movil/Android/` y a
  `public/app/` con `version.json`.
- **Pruebas en el teléfono conectado por USB, no en el emulador**: debug con
  `-PsitioDebug=http://127.0.0.1:8081`, `adb reverse tcp:8081 tcp:8081`, instalar
  `com.yancore.necutla.debug` al empezar; al terminar `adb uninstall com.yancore.necutla.debug`,
  `adb reverse --remove tcp:8081` y letra en 1.0. Letra al 100 % y 200 %.

### Prompts (en orden)
1. Web: ficha del producto (Parte A).
2. Web: menús (Parte B).
3. Web: caja para subir fotos en Necutools (Parte C).
4. Pruebas web en local (Playwright con Chrome a 1280, 360 y movimiento reducido; dueño y encargado
   temporales; fotos reales de 25 KB, 900 KB y más de 1 MB; varias a la vez en el carrusel) y `ataques.js`.
5. App 2.8.0 (Parte D) con pruebas en el teléfono.
6. Subir a IONOS (solo con permiso del usuario): SHA-256 contra el último commit, respaldo en
   `~/necutla/respaldos/2026-12-04-ficha-y-fotos/antes.tar`, rsync, revisión en vivo sin crear datos.

## Verificación
- Ficha: un solo amarillo por grupo; la barra pegada aparece al perder los botones y se va al volver; mismo
  color y agotado que la caja; sin scroll horizontal a 360; CLS < 0.02; ningún texto < 14px; sin errores de
  consola ni CSP; servicio sin tarjeta de entrega.
- Menús: cruzar "Tiendas" sin detenerse no abre; diagonal a la última tienda no cierra; teclado y Esc.
- Fotos: los 5 estados en los 5 campos; error con más de 1 MB y con un archivo que no es imagen; "Quitar"
  borra la imagen guardada; carrusel con 3 a la vez y con más de las que caben; encargado ajeno 403.
- App en el teléfono: carrusel, barra inferior y caja de fotos a 100 % y 200 %.
- Excepción de diseño (borde punteado) anotada en `plans/MEMORIA.md` como solo para este plan.
