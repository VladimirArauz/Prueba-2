# Prompts: rediseño de la app móvil

Plan: `plans/planes/2026-12-12-rediseno-app-movil.md`. Diseño aprobado: https://claude.ai/artifact/UiaykZQyTvKGTJ6fx7CuhA.

Van en orden. Cada uno empieza igual:

> Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y `plans/planes/2026-12-12-rediseno-app-movil.md`. La app está en
> `~/AndroidStudioProjects/NecutlaMovil`. Compila con `JAVA_HOME=/opt/android-studio/jbr`. No uses el emulador: apaga la
> compu.

---

## Prompt 1: tema, barra de abajo y tarjeta de producto
Usa las skills `android-ux`, `ar-compose-ui` y `compose-ui`.
1. **Barra de abajo** (`ui/App.kt`, `PESTANAS`):
   - pestañas Inicio, Tiendas, Buscar, Carrito, Cuenta, con `alwaysShowLabel = true`;
   - quita `caben`, el medidor, `Archivo66` y `EtiquetaBarra` (`ui/tema/Tema.kt`) si nadie más los usa;
   - la ruta de Promociones sigue existiendo, pero sin pestaña.
   - Revisa a 360 dp y con letra a 1.3×: los 5 nombres caben sin cortarse.
2. **Tarjeta de producto compacta** (la que usan Inicio, Tienda y Buscar):
   - foto cuadrada;
   - etiqueta de categoría encima: la tienda fuera de una tienda y la subcategoría dentro de una tienda (como hoy, fondo
     `N.Tinta`);
   - nombre en 2 renglones y precio con `Letra.Precio` sin chip;
   - botón de icono "+" de 48 dp con `contentDescription` "Agregar <nombre> al carrito", que conserva el estado hecho
     de `rememberHechoUnRato()`;
   - con colores, el botón lleva a la ficha; agotado, deshabilitado con su nombre.
   - La tarjeta entera es un solo nodo para TalkBack.
3. **Plural:** `plural(n, "producto", "productos")` en `data/Formato.kt`, usado en todos los textos de conteo de la app.
4. Encabezados de sección con `semantics { heading() }`.
5. Compila y corre `rg` con los chequeos rápidos de `android-ux`: colores sueltos fuera de `Tema.kt` y radios sueltos.
   Anota lo que quede.

## Prompt 2: Inicio
Usa `mobile-app-ui-design` (solo lo que no choque con `plans/CLAUDE.md`) y `optimizing-lazy-layouts`.
1. **Barra `N.Tinta` arriba:**
   - "Necutla" en `N.Senal` con `wdth` 125;
   - un buscador que es un botón con forma de campo (48 dp, borde `N.Senal`), que abre Buscar y nunca toma el foco
     solo;
   - fila deslizable de tiendas.
2. **Tarjeta "Así se pide en Necutla"** con los 3 pasos numerados y cerrar (X de 48 dp con nombre). Se guarda en
   `SharedPreferences` que se cerró.
3. **Orden:**
   1. letrero de promociones vigentes (si hay; lleva a la pantalla de Promociones);
   2. Ofertas de hoy;
   3. "Lo nuevo en las tiendas" o "Lo más pedido esta semana" en rejilla de 2 columnas con la tarjeta del prompt 1;
   4. "Compra por tienda" como lista (icono o foto, nombre, conteo con plural, flecha);
   5. opiniones (si hay);
   6. Pie.
   Quita la foto grande y la rejilla de beneficios.
4. Revisa por qué Dulcería sale sin foto en "Compra por tienda" y corrígelo.
5. Llaves y `contentType` en el `LazyColumn` o la rejilla.

## Prompt 3: Tienda y Producto
Usa `android-ux` y `ar-compose-ui`.
1. **Tienda** (`ui/pantallas/Tienda.kt`):
   - encabezado `N.Tinta` con volver, compartir la tienda (`https://necutla.com/t/<slug>`), icono o portada, nombre,
     conteo con plural y descripción;
   - filtros fijos debajo al bajar (`stickyHeader`);
   - rejilla compacta con la subcategoría como etiqueta;
   - sin el recuadro gris cuando no hay portada.
2. **Producto** (`ui/pantallas/Producto.kt`):
   - la foto o el carrusel ocupa todo el ancho, con volver, compartir y guardar (corazón) encima, en botones de 48 dp
     con borde;
   - "Vendido por <tienda>" lleva a la tienda;
   - el precio grande con "Precio final. Pagas al recibir.";
   - colores como botones seleccionables;
   - "Pedir ahora" secundario;
   - la barra fija abajo (la `BarraCompra` de hoy) siempre visible en productos, con cantidad y "Agregar al carrito"
     como único amarillo;
   - la tarjeta de entrega en 2 renglones.
   - Los servicios conservan su flujo de hoy.
3. Compila.

## Prompt 4: carrito sin sesión (app y web)
Usa `ar-compose-ui`. En la web, respeta los `id` y `data-action` de `public/js/carrito.js`.
1. **App** (`ui/pantallas/CarritoP.kt`):
   - con productos y sin sesión, pide `/carrito/precios` igual, porque el servidor ya da precios sin sesión;
   - muestra los grupos con foto, cantidad, borrar y total;
   - sin sesión, la nota "Para enviar el pedido te pediremos entrar con tu correo. Lo que agregaste no se pierde." y el
     botón "Entrar y enviar a <tienda>", que lleva a Cuenta y regresa al carrito al entrar;
   - "Tu nombre" y las indicaciones solo con sesión.
   - Con la cuenta incompleta, "Completar mi cuenta y enviar".
2. **Web** (`public/js/carrito.js`, `public/carrito.html`): lo mismo. Muestra el carrito con precios sin sesión y cambia
   el botón a "Entrar y enviar a <tienda>", que lleva a `cuenta.html?volver=carrito` (o el mecanismo que ya exista) y
   regresa al carrito.
   - Nada de JS ni estilos en línea.
   - Textos y clases según `plans/CLAUDE.md`.
3. Prueba la web en Chrome sin ventana a 1280 y 360, sin sesión y con un cliente temporal: el carrito se ve, entrar
   regresa al carrito y el pedido se guarda antes de abrir WhatsApp. Sin errores de consola ni CSP. Borra el cliente
   temporal.

## Prompt 5: primer uso y permisos en contexto
1. **Bienvenida a pantalla completa `N.Tinta`**, una sola vez: "Compra a las tiendas de estudiantes", los 3 pasos,
   "Ver los productos" y "Ya tengo cuenta: entrar". Se guarda que se vio.
2. **"Ya puedes borrar Necutla.apk"** solo después de la bienvenida y solo si hoy ya se mostraría.
3. **Quita la hoja de permisos del arranque:**
   - pide el permiso de avisos después del primer pedido guardado, con una hoja corta ("¿Te avisamos cuando la tienda
     confirme tu pedido?");
   - pide el de instalar actualizaciones cuando el actualizador encuentre una versión nueva.
   Reutiliza lo que ya hace `ui/AvisosUi.kt` y el actualizador.
4. Compila.

## Prompt 6: Buscar, guardados y compartir
Usa `datastore` o `SharedPreferences` (como ya usa `Carrito`) y `ar-security-audit` para lo guardado.
1. **Buscar** (`ui/pantallas/Buscar.kt`). Sin texto:
   - "Buscaste antes": hasta 8, con "Borrar"; se guarda al buscar algo con resultados;
   - "Busca por tienda";
   - "Lo que más buscan" (de `/portada/productos`).
   Con texto, como hoy, con la tarjeta compacta.
2. **Guardados:** objeto `Guardados` en `data/Estado.kt` con un `StateFlow` de ids en el teléfono.
   - Corazón (Lucide `heart`, agrega el trazo a `TrazosLucide.kt` si falta) en la ficha.
   - Lista "Guardados" en Cuenta, con y sin sesión, con la tarjeta compacta.
   - Los que ya no existan se quitan solos.
3. **Compartir:** en producto y tienda, `Intent.ACTION_SEND` con el nombre y `https://necutla.com/p/<id>` (o
   `/t/<slug>`), con `createChooser`.
4. Compila.

## Prompt 7: Mis pedidos con seguimiento y pedir de nuevo
1. En Cuenta → Mis pedidos, cada pedido lleva:
   - la tienda, el número y la fecha;
   - una etiqueta del estado;
   - una línea de tiempo de 3 pasos: lo enviaste, la tienda lo confirmó, entregado y pagado;
   - la nota de la tienda;
   - el resumen de piezas y el total;
   - el botón verde "Escribir a <tienda> por WhatsApp", con los números que ya da la API con sesión.
   Un cancelado se ve aparte.
2. **"Pedir de nuevo"** en los entregados: llena el carrito con lo que siga disponible (mismo color), avisa con un toast
   cuántos no entraron y abre el carrito.
3. Revisa que los estados correspondan a los que usa Necutools (`app/pedidos.php`) y que los avisos sigan funcionando.
4. Compila.

## Prompt 8: rendimiento y revisión con las skills
1. **Rendimiento:**
   - `configuring-r8-for-compose`: revisa `minify` y `shrinkResources` del release;
   - `diagnosing-compose-stability`: reportes del compilador del release, y arregla lo inestable que se use en las
     listas;
   - `optimizing-lazy-layouts`: llaves y `contentType` en todas las listas;
   - `generating-baseline-profiles`: si se puede generar el perfil en el teléfono del usuario por USB sin emulador,
     prepara el módulo y déjalo para el prompt 9; si no, anótalo como pendiente.
2. **Revisiones** (guarda un resumen sin detalles explotables en
   `plans/auditorias/2026-12-12-revision-app-rediseno.md`):
   - `android-ux`: las 10 categorías, con la tabla de su plantilla;
   - `android-accessibility`;
   - `ar-compose-ui`;
   - `compose-performance-audit`;
   - `ar-security-audit`.
   Arregla lo que salga en parcial o fallido si no choca con `plans/CLAUDE.md`.
3. Compila el release.

## Prompt 9: pruebas en el teléfono del usuario
Sigue la memoria de pruebas en el celular:
- instala la debug `com.yancore.necutla.debug` con `-PsitioDebug=http://127.0.0.1:8081` y `adb reverse tcp:8081 tcp:8081`;
- al terminar, desinstala, quita el reverse y regresa la letra a 1.0;
- no toques la app normal.
Usa `mobile-mcp` si está cargado (solo el teléfono por USB). Si no, adb.

1. **Datos temporales en la base local:** un cliente y un dueño, y sus pedidos en cada estado, cambiados desde
   Necutools. Anota la hora de inicio para borrar por `creado_en`.
2. **Recorrido con letra al 100 % y 200 %:**
   - bienvenida (con `pm clear` de la debug);
   - barra de abajo con los 5 nombres;
   - Inicio (Así se pide, cerrar);
   - tienda (filtros fijos);
   - producto con color y sin color (barra fija, guardar, compartir sin mandar);
   - carrito sin sesión;
   - entrar desde el carrito y regresar;
   - enviar (el pedido se guarda; WhatsApp se abre y no se manda nada);
   - el permiso de avisos después del pedido;
   - Mis pedidos (línea de tiempo en cada estado, pedir de nuevo);
   - Buscar (recientes, borrar);
   - Guardados;
   - Necutools (los paneles abren, sin regresiones).
3. Si el perfil base quedó listo en el prompt 8, generalo aquí.
4. **Limpieza:** borra los datos temporales y `limites`, y confirma los conteos. Borra también las capturas del
   teléfono.

## Prompt 10: versión 3.0.0, subida y cierre
1. **Versión:**
   - `versionCode` 17 y `versionName` "3.0.0";
   - `assembleRelease` con la firma de siempre (compara el SHA-256 del firmante);
   - copia a `~/Escritorio/Versiones Necutla Movil/Android/Necutla-3.0.0.apk` y a `public/app/necutla-android.apk`;
   - `version.json` con tamaño, SHA-256 y fecha, y notas de una línea ("Nuevo diseño: carrito sin cuenta, seguimiento
     de pedidos, guardados y más").
2. **IONOS, con permiso del usuario:**
   1. compara por SHA-256 los archivos que vas a subir contra el último commit;
   2. respaldo `~/necutla/respaldos/2026-12-12-rediseno-app/antes.tar` (600);
   3. rsync (644).
3. **Revisión en vivo:**
   - `version.json` en 3.0.0 con el mismo SHA-256 del APK bajado;
   - el carrito sin sesión en la web a 1280 y 360;
   - las 16 páginas sin errores ni scroll horizontal.
4. Cambia el estado del plan a `aplicado` y actualiza `MEMORIA.md`: tabla, cambios hechos y pendientes (que el usuario
   actualice su app normal desde la 2.10.0 y diga si la ve bien).
5. Commit y push de la web; commit local de la app.
