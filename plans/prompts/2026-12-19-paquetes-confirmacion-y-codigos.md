# Prompts: paquetes, confirmación del WhatsApp y códigos de descuento

Plan: `plans/planes/2026-12-19-paquetes-confirmacion-y-codigos.md`.

Van en orden. Cada uno empieza igual:

> Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y `plans/planes/2026-12-19-paquetes-confirmacion-y-codigos.md`. Haz solo este prompt. Si algo choca con las reglas, pregúntame antes.
> **Seguridad:** al terminar, revisa lo que hiciste contra la sección 7 del plan (permisos en el servidor, validación de cada campo, PDO, escape, límites y bitácora), agrega a `scripts/seguridad/ataques.js` los casos de las rutas que tocaste y dime el resultado.
> **Pruebas:** en mi teléfono conectado por USB, nunca en el emulador. Si no aparece en `adb devices`, avísame y espera.

## Prompt 1: base de datos
1. Agrega a `db/mariadb/schema.sql` la sección 4 del plan, idempotente y con comentario de fecha y plan. Quita el CHECK `pedidos_estado_check2` y crea uno con nombre nuevo. El archivo trae más arriba sentencias que vuelven a crear `check2` y los CHECK de las tablas: ajústalas para que correrlo dos veces deje el estado nuevo permitido.
2. Llena `pedido_tiendas` para los pedidos que ya existen: los de tienda con su `stand_id` y los de paquete con las tiendas de sus productos. Marca `recibido_en` en los que no estén cancelados.
3. Respalda la base local y corre el esquema dos veces, con los mismos conteos de clientes, productos y pedidos antes y después. No toques IONOS.

## Prompt 2: servidor de los paquetes
1. `promociones_vigentes()` recibe la clase y acepta fechas NULL. `/api/promociones` da solo `temporada`; crea `GET /api/paquetes` con los colores disponibles de cada producto. La foto sigue en `/api/promociones/:id/imagen`: ajusta su condición de "pública" para paquetes sin fechas.
2. `leer_carrito()` acepta `colores` (`{producto_id: color_id}`) en los paquetes y los mete en la clave. `calcular_carrito()` junta en un grupo las combinaciones del mismo paquete, valida que cada color sea de su producto y revisa el stock por cantidad. Sin colores, se acepta como hoy.
3. Cada grupo devuelve `contactos: [{stand_id, tienda, numeros}]`. Conserva `whatsapp` para la app vieja.
4. `/api/admin/paquetes`: reutiliza `datos_promocion()` con la clase. Solo dueños, de 2 a 10 productos. Una ruta no puede editar ni borrar la otra clase.
5. Al borrar un producto, pausa los paquetes y promociones que lo incluyen, anótalo en la bitácora y devuelve cuáles fueron.

## Prompt 3: servidor de la confirmación
1. `POST /api/pedidos` guarda `por_confirmar`, `folio`, `pedido_tiendas` y los colores del paquete (`pedido_paquete_colores`). Valida el folio (8 caracteres sin letras que se confundan); si falta (app vieja), genéralo. El mismo folio de la misma cuenta no duplica. La huella de 10 minutos incluye los colores e ignora los cancelados; si el repetido sigue "Por confirmar", toma el folio nuevo.
2. Cambia `ESTADOS_PEDIDO`, `TRANSICIONES_PEDIDO`, `cancelar-viejos`, `pendientes` y el resumen. Busca `en_proceso` en todo `app/` y `public/js/`.
3. Crea `/enviado`, `/cancelar`, `/recibido`, `/listo` y la búsqueda por folio. Al confirmar la última tienda, pasa a `en_proceso` y avisa al cliente.
4. Permisos: el encargado ve los pedidos de paquete de sus tiendas (`en_alcance()` y `exigir_pedido_admin()`), pero pagar, editar, cancelar y la nota siguen siendo del dueño. Revisa cada ruta que usa esas funciones.
5. `avisar_tienda()` también avisa a los encargados de las tiendas del paquete.

## Prompt 4: servidor de los códigos
1. Crea `app/codigos_descuento.php` con la sección 3 del plan: validación, cálculo, usos, administración y reporte. Es el único lugar que calcula códigos, como `ofertas.php` con las ofertas. Regístralo en `arranque.php` (rutas y `PRIVADAS`).
2. Intégralo en `calcular_carrito()` sin cambiar lo que ve quien no manda códigos. Reparte al centavo: el sobrante va a la tienda con más monto.
3. En `POST /api/pedidos`: transacción con `FOR UPDATE` sobre el código, abrir el uso o sumarse al abierto. Si ya no alcanza, guarda sin descuento y responde `codigo_aplicado: false` con el motivo.
4. `guardar_lineas()` recalcula el descuento al editar un pedido; el total nunca baja de 0.
5. Límite de intentos fallidos y permisos de la sección 7.
6. Prueba a mano cada motivo de rechazo y los ejemplos del usuario con `curl` en localhost.

## Prompt 5: web, paquetes
1. `public/paquetes.html` y `js/paquetes.js`, con la misma estructura que Promociones. Tarjeta con foto, productos y su tienda, precio, precio normal tachado y selección de color con el componente que ya usa `/p/<id>`. No deja agregar sin elegir los colores.
2. Bloque "Paquetes" en la portada, solo si hay, sin mover la página al llegar (CLS).
3. "Paquetes" en la barra lateral, el pie, `app/paginas.php`, `.htaccess` y el sitemap. Estado vacío que invite a ver las tiendas.
4. `claveItem()`, `leerCarrito()` y `agregarAlCarrito()` manejan los colores del paquete. El separador no puede ser coma: `quitar` la usa.
5. Pruébalo en el Chrome del teléfono conectado y revisa el ancho 1280 en la computadora.

## Prompt 6: web, enviar y confirmar
1. Genera el folio con `crypto.getRandomValues`, guárdalo por pedido para que otro toque use el mismo y mándalo en el pedido y en el mensaje. Conserva el orden actual: el pedido sale con `keepalive` antes de abrir WhatsApp, sin esperar respuesta.
2. Paquetes: un botón por tienda con su estado y un mensaje propio para cada una.
3. Al volver (`visibilitychange`), pregunta con `confirmar()` si se envió. Guarda lo pendiente en `localStorage` y pregunta también al abrir el carrito o Mi cuenta. Una pregunta a la vez, sin insistir si la cierran.
4. Con "Sí", llama a `/enviado` y ofrece quitarlo del carrito. Con "No", abre WhatsApp con el mismo mensaje y folio.
5. Mis pedidos: insignia "Por confirmar", explicación corta, "Abrir WhatsApp otra vez", "Ya lo envié" y "Cancelar pedido"; en los paquetes, el avance por tienda.

## Prompt 7: web, códigos en el carrito
1. Campo con `label`, botón `.btn.secondary` "Aplicar código" y lista de aplicados con "Quitar". Agrega a `iconos.js` el icono `ticket-percent` de Lucide si falta.
2. Guarda los códigos junto al carrito y mándalos en cada cálculo. Los que dejen de aplicar se quedan visibles con su motivo.
3. Cada grupo muestra "Código CARGA10 −$20" debajo de "Ofertas de hoy". El mensaje de WhatsApp también.
4. Con códigos, `POST /api/pedidos` lleva el carrito completo. Si responde `codigo_aplicado: false`, avisa con el total correcto.
5. Mis pedidos muestra el código y el descuento.

## Prompt 8: Necutools en la web
1. **Paquetes** (solo dueños): reutiliza el formulario de promociones sin duplicar su código. Muestra precio normal, ahorro y el aviso de tienda sin WhatsApp.
2. **Códigos** (dueños y encargados): formulario y tabla con estado (vigente, programado, agotado, venció, pausado) y usos "12 de 50". Elección de productos y subcategorías con buscador. El encargado no ve la opción "General" y ve los generales sin botones. Los campos bloqueados de un código usado explican por qué.
3. **Reporte** de cada código con usos, descontado, ventas y pedidos.
4. **Pedidos:** filtro "Por confirmar", "Me llegó el WhatsApp" como botón principal mientras esté por confirmar, "El cliente dice que lo envió", folio visible, avance por tienda, "Mi parte está lista" y el código en el total.
5. `?folio=` abre ese pedido. Sin sesión, se conserva al entrar.

## Prompt 9: app, cliente
Usa las skills `android-ux`, `ar-compose-ui` y `compose-ui`. Compila con `JAVA_HOME=/opt/android-studio/jbr`. No uses el emulador.
1. Paquetes: pantalla, tarjeta con colores, bloque en Inicio y enlace `necutla.com/paquetes.html`.
2. Carrito: folio, un botón por tienda en los paquetes, pregunta al volver (`ON_RESUME`, también si la app se cerró) y códigos, con los mismos textos que la web. El servidor decide precios, descuentos y permisos; la app no guarda códigos ni folios fuera de su almacenamiento privado.
3. Mis pedidos: estado nuevo, reabrir, confirmar, cancelar y código. La línea de tiempo pasa a "Lo enviaste", "La tienda lo confirmó", "Entregado y pagado".
4. Conserva el alcance que no se cancela al salir de la pantalla (`alcancePedidos`).

## Prompt 10: app, Necutools
Lo mismo del prompt 8 en `Necutools.kt`, `NtPedidos.kt` y `NtGestion.kt`. Revisa en el manifiesto si el enlace `necutools.html?folio=` abre la app; si no, que lo haga. Versión 3.2.0, `versionCode` 20. Los enlaces que abren la app solo aceptan un folio válido de 8 caracteres. Compila y prueba las dos partes en el teléfono conectado.

## Prompt 11: pruebas y textos legales
1. Completa en `ataques.js` los casos de la sección 9 y corre todo en localhost. Borra después los datos de prueba y deja los mismos conteos de antes.
2. Haz el recorrido completo de la sección 9 en mi teléfono conectado: primero la web en su Chrome y después la app debug. Instálala al empezar y desinstálala al terminar. El ancho 1280 va en la computadora.
3. Actualiza `terminos.html` (paquetes y códigos) y `privacidad.html` (los usos de códigos se ligan a la cuenta). Enséñame el texto antes de publicarlo.
4. Corre `/security-review` y `/code-review` sobre todo el cambio. Corrige lo que encuentren y repite las pruebas afectadas. **No se publica con una falla de seguridad abierta.**

## Prompt 12: publicar
**Pídeme permiso antes de tocar IONOS y antes del commit y el push.**
1. Genera el APK firmado 3.2.0, cópialo a `~/Escritorio/Aplicaciones Móviles/Necutla/Android/` y actualiza el `README.md` de esa carpeta, `public/app/necutla-android.apk` y `version.json`.
2. IONOS: respaldo de archivos y base con permisos 600; comprueba que los archivos de allá sean iguales al último commit. **Primero el esquema y después los archivos.** Compara SHA-256.
3. Comprueba en vivo las páginas, `/api/paquetes`, un código inexistente y `version.json`.
4. Cambia el estado del plan, actualiza `plans/MEMORIA.md` con los pendientes y haz commit y push de la web. El commit de la app es solo local.
