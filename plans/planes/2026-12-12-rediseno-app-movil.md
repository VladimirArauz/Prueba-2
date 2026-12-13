# Rediseño de la app móvil: más clara para quien nunca la ha usado

- **Fecha:** 2026-12-12
- **Estado:** aplicado
- **Prompts:** `plans/prompts/2026-12-12-rediseno-app-movil.md`
- **Alcance:** app de Android (NecutlaMovil) completa, y en la web solo el carrito sin sesión. La API no cambia.
- **Diseño aprobado:** https://claude.ai/artifact/UiaykZQyTvKGTJ6fx7CuhA (página privada con las capturas de hoy y las
  pantallas propuestas).

## Por qué
Al usuario le gusta la web, pero la app "no le termina de convencer". El 2026-12-12 se revisó la 2.10.0 en su teléfono
(Xiaomi, Android 16) con las skills nuevas: `mobile-app-ui-design`, `android-ux` (auditoría de Material 3),
`android-accessibility`, `ar-compose-ui`, `compose-performance-audit` y `ar-performance`. Se encontró:

1. **El carrito se esconde sin sesión.** Muestra "Inicia sesión para ver tu carrito" aunque tenga piezas. Es el
   tropiezo más grave. El servidor ya da los precios sin sesión (`POST /api/carrito/precios`, `calcular_carrito` en
   `app/api.php`); solo oculta los números de WhatsApp (`numeros_de`). La web hace lo mismo (`public/js/carrito.js`).
2. **La barra de abajo oculta los nombres.** `alwaysShowLabel = caben` en `ui/App.kt`: en el Xiaomi "Promociones" no
   cabe y se esconden todos, porque el eje `wdth` 66 no se aplica en HyperOS. Material 3 pide icono y nombre siempre.
   Además, Promociones está vacía.
3. **No se ven productos al abrir Inicio.** La foto grande y los beneficios llenan la primera pantalla; el primer precio
   aparece después de bajar 2 veces.
4. **Las tarjetas son altas.** Llevan etiqueta, chip de precio y un botón de 2 renglones: caben 2 productos por pantalla,
   y en Tiendas cabe 1 tienda por pantalla.
5. **El primer uso habla de otra cosa.** Abre con "Ya puedes borrar Necutla.apk" y luego una hoja de permisos. Nadie
   explica cómo se pide.
6. **Detalles:**
   - dice "1 productos";
   - Dulcería no tiene foto en "Compra por tienda";
   - los beneficios se enciman;
   - al volver a Inicio, el buscador abre el teclado solo;
   - las tiendas sin portada muestran un recuadro gris.

## Decisiones del usuario (2026-12-12)
- Entran **todos los cambios de diseño:** barra de abajo, carrito, Inicio y tarjetas, Tienda y Producto, primer uso.
- Entran **todas las funciones nuevas:**
  - seguimiento del pedido;
  - Buscar con sugerencias;
  - pedir de nuevo;
  - compartir producto;
  - guardados;
  - arranque más rápido.
- **La etiqueta de categoría sobre la foto se queda.** En Inicio dice la tienda; dentro de una tienda, la subcategoría.
- **Carrito sin sesión en la web y en la app.** La cuenta se pide solo al tocar "Enviar pedido".
- Las pruebas se hacen **en su teléfono, al final**. Después se sube todo a IONOS para que la app se actualice sola.

## Qué cambia

### Diseño (app)
- **Barra de abajo:** Inicio, Tiendas, Buscar, Carrito, Cuenta, siempre con nombre (`alwaysShowLabel = true`) y con
  `Archivo` normal. Se quita la etiqueta de ancho 66 (`Archivo66`, `EtiquetaBarra`) y la medición `caben`.
  Promociones deja de ser pestaña: si hay promociones vigentes, se ven como letrero en Inicio, y su pantalla sigue
  existiendo para el enlace del letrero.
- **Inicio:**
  - Barra `Tinta` con la marca, el buscador (un botón con forma de campo que abre Buscar, para que no tome el foco solo)
    y la fila de tiendas.
  - Tarjeta "Así se pide en Necutla" con los 3 pasos y botón para cerrarla; se guarda que se cerró.
  - Letrero de promociones (si hay), Ofertas de hoy, Lo nuevo o lo más pedido en rejilla de 2 columnas, "Compra por
    tienda" como lista compacta, y Pie.
  - Se quitan la foto grande y la rejilla de beneficios. Su texto queda en "Así se pide" y en la tarjeta de entrega del
    producto.
- **Tarjeta de producto** (`ui/Comp.kt`, o donde viva hoy):
  - foto cuadrada con la etiqueta de categoría encima (fondo `Tinta`, texto `Hoja`, icono de la tienda);
  - nombre en 2 renglones;
  - precio grande sin chip;
  - botón de icono "+" de 48 dp, con `contentDescription` "Agregar <nombre> al carrito", en lugar del botón de texto.
  - Si el producto lleva color, el botón abre el producto ("Elegir color").
  - Los agotados se quedan con el botón deshabilitado y "Agotado".
- **Tienda:** encabezado `Tinta` con el icono de la tienda (o su portada si existe), el nombre, los productos y los
  servicios, y la descripción. Filtros fijos debajo. Rejilla compacta con la subcategoría como etiqueta.
- **Producto:**
  - la foto ocupa todo el ancho, con volver y compartir encima;
  - "Vendido por <tienda>" lleva a la tienda;
  - los colores van como botones `aria-pressed`;
  - "Pedir ahora" es secundario;
  - una barra fija abajo lleva cantidad y "Agregar al carrito" (el único amarillo).
  - La tarjeta de entrega se reduce a 2 renglones.
- **Carrito:** siempre muestra los productos agrupados por tienda, con foto, cantidad, borrar y total. Sin sesión
  aparece la nota "Para enviar el pedido te pediremos entrar con tu correo. Lo que agregaste no se pierde.", y el botón
  verde dice "Entrar y enviar a <tienda>" y lleva a Cuenta. Después de entrar, se vuelve al carrito.
- **Primer uso:** pantalla de bienvenida `Tinta` con los 3 pasos, "Ver los productos" y "Ya tengo cuenta: entrar", una
  sola vez.
  - "Ya puedes borrar Necutla.apk" solo sale si la app se instaló desde un APK descargado y después de la bienvenida,
    nunca antes.
  - La hoja de permisos se quita del arranque. El permiso de avisos se pide al mandar el primer pedido ("¿Te avisamos
    cuando la tienda confirme?"). El de instalar actualizaciones, la primera vez que haya una versión nueva.
- **Detalles:**
  - "1 producto" / "N productos": una sola función de plural en `data/Formato.kt`, también para servicios y piezas;
  - foto de Dulcería en Compra por tienda (revisar de dónde sale la foto de cada tienda en la app);
  - encabezados con `semantics { heading() }`.

### Funciones nuevas (app)
- **Seguimiento del pedido** (Mis pedidos):
  - línea de tiempo con 3 pasos: lo enviaste, la tienda lo confirmó, entregado y pagado;
  - un cancelado se muestra aparte;
  - la nota de la tienda;
  - botón verde "Escribir a <tienda> por WhatsApp".
  Usa los estados y la nota que ya devuelve la API de Mis pedidos.
- **Pedir de nuevo:** en los pedidos entregados, vuelve a llenar el carrito con los mismos productos y colores que sigan
  disponibles, avisa cuántos no entraron y abre el carrito.
- **Buscar:** antes de escribir muestra búsquedas recientes (hasta 8, guardadas en el teléfono, con "Borrar"), las
  tiendas y "Lo que más buscan" (los de `GET /api/portada/productos`).
- **Compartir producto:** botón en la ficha que abre la hoja de compartir de Android con `https://necutla.com/p/<id>` y
  el nombre. La vista previa de WhatsApp ya existe.
- **Guardados:**
  - corazón en la ficha (y, si cabe sin estorbar, en la tarjeta), guardado en el teléfono;
  - lista "Guardados" en Cuenta, también sin sesión;
  - si un guardado ya no existe, se quita solo.
  Usa iconos Lucide (`heart`).
- **Arranque más rápido:**
  - revisar R8 y la reducción de recursos (`configuring-r8-for-compose`);
  - llaves y `contentType` en las listas (`optimizing-lazy-layouts`);
  - estabilidad con los reportes del compilador (`diagnosing-compose-stability`);
  - perfil base con Macrobenchmark en el teléfono del usuario (`generating-baseline-profiles`), solo si se puede generar
    sin emulador.

### Web
- `public/js/carrito.js` y `public/carrito.html`: el carrito se ve sin sesión, con precios y totales. La cuenta se pide
  solo al enviar: el botón dice "Entrar y enviar a <tienda>" y lleva a `cuenta.html`, que regresa al carrito. Se
  conservan los `id`, `data-action` y clases que usa el JS.
- "1 productos" también en la web si aparece.

## Reglas que se respetan
- `plans/CLAUDE.md`:
  - solo los tokens de color;
  - Archivo;
  - botones con borde de 2 px;
  - un amarillo por grupo;
  - sin sombras salvo el toast;
  - Lucide sin emojis;
  - sentence case;
  - 48 dp en celular;
  - movimiento solo como respuesta a una acción;
  - contraste AA;
  - 360 dp sin scroll horizontal.
- Los números de "Así se pide" son una secuencia real, así que están permitidos.
- Lo que las skills sugieren y choca con las reglas no se usa: sombras suaves, emojis, animaciones de celebración,
  brillos.
- Seguridad: la API no cambia. Los guardados y las búsquedas se quedan en el teléfono y no se mandan a ningún lado.
  Compartir solo manda el enlace público.

## Pruebas
- Cada prompt compila (`JAVA_HOME=/opt/android-studio/jbr ./gradlew compileDebugKotlin`) y sigue la revisión de la
  skill que le toca.
- **Web:** Chrome sin ventana a 1280 y 360, con y sin sesión. El carrito se ve sin sesión, no hay errores de consola ni
  de CSP, y no hay scroll horizontal. `ataques.js` completo una vez, por si acaso, aunque la API no cambia; después se
  limpian los datos que deje.
- **Teléfono del usuario, al final** (debug contra el XAMPP por `adb reverse`; se instala al empezar y se desinstala al
  terminar). Recorrido con letra al 100 % y 200 %:
  - primer uso;
  - barra de abajo;
  - Inicio;
  - tienda;
  - producto, con color y sin color;
  - guardar y compartir;
  - carrito sin sesión;
  - entrar desde el carrito y enviar (sin mandar el WhatsApp);
  - Mis pedidos con un pedido en cada estado (cambiado desde Necutools local);
  - pedir de nuevo;
  - buscar con recientes;
  - Necutools sin regresiones.
  Si `mobile-mcp` está cargado en la sesión, se usa con el teléfono por USB (nunca con el emulador). Si no, adb como
  siempre.
- **Revisiones finales con las skills:** `android-ux` (las 10 categorías), `android-accessibility`,
  `ar-compose-ui`, `compose-performance-audit` y `ar-security-audit`.

## Entrega
- **App 3.0.0** (`versionCode` 17), con la misma firma.
  - Va a `~/Escritorio/Versiones Necutla Movil/Android/Necutla-3.0.0.apk` y a `public/app/`, con `version.json`
    (tamaño y SHA-256).
  - Las notas de la versión explican en una línea qué cambió.
- **IONOS** (con permiso del usuario):
  1. comparar por SHA-256 contra el último commit;
  2. respaldo `~/necutla/respaldos/2026-12-12-rediseno-app/antes.tar`;
  3. rsync;
  4. revisión en vivo (`version.json` en 3.0.0 con el mismo SHA-256, el carrito sin sesión en la web y 16 páginas sin
     errores).
- Commit y push de la web; commit local de la app; `MEMORIA.md` al día.
