# Paquetes, confirmación del WhatsApp y códigos de descuento

- **Fecha:** 2026-12-19
- **Estado:** aplicado
- **Prompts:** `plans/prompts/2026-12-19-paquetes-confirmacion-y-codigos.md`
- **Alcance:** base de datos, API, web, Necutools y app de Android (3.2.0). No reemplaza a ningún plan.

## Context

El usuario pidió tres cosas:
1. **Paquetes:** varios productos, de una o más tiendas, con un precio propio. Los crea solo un dueño y el pedido llega al WhatsApp de cada tienda incluida.
2. **Saber si el WhatsApp se mandó.** Hoy el pedido queda "En proceso" al tocar el botón, aunque nadie pulse "Enviar".
3. **Códigos de descuento** por tienda o generales, en porcentaje o en pesos, con límite de usos, vencimiento y productos elegidos.

Lo que ya existe y se aprovecha:
- "Promociones generales" ya son paquetes (`promociones` y `promocion_items`): tienen carrito, pedido, colores y stock. Les falta vivir sin fechas, tener su sección y separar los WhatsApp por tienda.
- Todos los precios salen de `calcular_carrito()` (`app/api.php`), que usan el carrito y `POST /api/pedidos`. Ahí entran los códigos.

## Decisiones del usuario (2026-12-19)

| Tema | Decisión |
|---|---|
| Verificar el envío | Cliente + vendedor: nace "Por confirmar", se le pregunta al cliente al volver y el vendedor confirma que le llegó |
| Paquetes | Sección propia, con la misma base por dentro. Promociones de temporada sigue igual |
| Pedido de paquete | Cada tienda confirma que le llegó y que su parte está lista. Solo un dueño cobra, edita o cancela |
| Códigos y ofertas | Casilla por código "Se suma a las ofertas de hoy" (apagada). Nunca aplican a paquetes ni a promociones |
| Códigos por carrito | Uno por tienda. Un general ocupa el lugar en todas las tiendas a las que aplica |
| Primera compra | De tienda: nunca le ha comprado a esa tienda. General: nunca ha pedido en Necutla. Los cancelados no cuentan |
| Extras | Compra mínima, usos por persona, color elegido por el cliente en el paquete y reporte de cada código |

**API oficial de WhatsApp: queda fuera.** Es la única que confirma sola enviado, entregado y leído, pero pide cuenta de empresa en Meta, un número dedicado, plantillas aprobadas y pago por mensaje. Lo de este plan no estorba si después se agrega.

## 1. Paquetes

- `promociones` gana `clase` (`temporada` o `paquete`). En un paquete, las fechas son opcionales; en una promoción siguen siendo obligatorias.
- **Dónde se ven:** página nueva `/paquetes.html`, bloque "Paquetes" en la portada (solo si hay), barra lateral, pie y sitemap. `GET /api/paquetes` es nuevo y `/api/promociones` sigue dando solo las de temporada.
- **Dónde se crean:** Necutools → Paquetes, solo dueños: nombre, descripción, foto, de 2 a 10 productos con cantidad, precio, fechas opcionales, destacado y activo. Muestra la suma a precio normal, el ahorro y un aviso si una tienda incluida no tiene WhatsApp.
- **Color:** si un producto tiene colores, el cliente lo elige antes de agregar. Dos combinaciones son dos renglones del mismo grupo. Sin colores (carritos viejos o app vieja), lo elige el vendedor, como hoy.
- **Stock:** el carrito revisa las piezas del paquete por la cantidad pedida y por color; hoy solo revisa que alcance para uno.
- **Envío:** el navegador no puede abrir dos chats a la vez. Sale un botón por tienda ("Enviar a Tecnología", "Enviar a Dulces"), con palomita en las ya abiertas y "Falta enviar a Dulces". Cada mensaje saluda a su tienda y marca qué productos le tocan. Si una tienda tiene más vendedores, se ofrecen como hoy.
- **Regla "nada apagado se alcanza":** con un producto o una tienda ocultos, el paquete no se ve ni se puede pedir. **Falla que ya existe y se corrige aquí:** al borrar un producto, el paquete se sigue vendiendo al mismo precio con un producto menos. Ahora el paquete se pausa solo, queda en la bitácora y Necutools lo avisa al borrar.

## 2. Confirmar que el WhatsApp llegó

Necutla no puede saber por sí sola si se pulsó "Enviar": el enlace de WhatsApp no devuelve nada. La prueba real es que el vendedor lo tenga.

**Estados:** `por_confirmar` (nuevo) → `en_proceso` → `pagado`; `cancelado` desde cualquiera. Los pedidos que ya existen no cambian.

1. El cliente toca enviar. El navegador o la app genera un **folio** de 8 caracteres, guarda el pedido "Por confirmar" y abre WhatsApp. El folio lo genera el cliente para no esperar al servidor: es lo que hacía perder pedidos en el celular (plan 2026-12-08).
2. El mensaje lleva `Pedido NK-XXXXXXXX` y `necutla.com/necutools.html?folio=…`, que pide la sesión de Necutools: el cliente no puede confirmarse solo.
3. Al volver a Necutla se pregunta **"¿Enviaste el mensaje a Tecnología?"**: "Sí, ya lo envié" o "No, abrir WhatsApp otra vez". Si se cerró la página, se pregunta en la siguiente visita. En Mis pedidos puede reabrir el chat o cancelar mientras siga "Por confirmar".
4. El vendedor abre el enlace o Necutools y toca **"Me llegó el WhatsApp"**: pasa a "En proceso" y al cliente le llega el aviso.
5. En un paquete pasa a "En proceso" cuando **todas** las tiendas confirman. Mientras, se ve quién falta. Después cada una marca "Mi parte está lista".

- La respuesta del cliente se guarda como dato ("El cliente dice que lo envió"), pero no cambia el estado.
- Necutools estrena el filtro "Por confirmar", y el contador suma los por confirmar y los en proceso.
- Un pedido de una tienda se puede marcar pagado directo desde "Por confirmar". "Cancelar los de más de 7 días" incluye los por confirmar.
- Los encargados ven los pedidos de paquete de sus tiendas y reciben su aviso, pero el servidor les niega pagar, editar o cancelar.

## 3. Códigos de descuento

**Quién los crea:** un dueño, generales y de cualquier tienda; un encargado, solo de sus tiendas. Los encargados ven los generales sin poder editarlos, porque afectan sus pedidos. "Los que tienen acceso a todas las tiendas" = rol dueño.

**Cada código lleva:**
- código de 4 a 20 letras o números, único en todo el sitio y sin distinguir mayúsculas;
- descuento de 1 a 90 % o cantidad en pesos;
- dónde aplica: todo, o subcategorías y productos elegidos (un general puede elegir de varias tiendas);
- inicio y vencimiento, límite total de usos, usos por persona (1 al inicio) y compra mínima, opcionales;
- casillas "Solo primera compra", "Se suma a las ofertas de hoy" y "Activo".

**En el carrito:** campo "Código de descuento" con botón "Aplicar código", lista de aplicados con su ahorro y "Quitar". El servidor decide y explica por qué no aplica: "CARGA10 es para cargadores de Tecnología y no tienes ninguno en tu carrito", "Este código ya venció", "Ya lo usaste", "Te faltan $30 de productos que sí aplican".

**Reglas de cálculo (solo en el servidor):**
- Cuentan los productos de la tienda del código, dentro de su selección y, si no se suma a ofertas, sin oferta hoy.
- Un descuento en pesos nunca pasa del total de los productos que cuentan.
- Los códigos se revisan en el orden en que se aplicaron y cada uno toma las tiendas libres. Si todas están ocupadas: "Ya usas DULCE5 en Dulces. Quítalo para usar este".
- **General en pesos:** se reparte entre las tiendas en proporción a sus productos. $100 en un carrito de $300 + $100 son $75 y $25.
- **Un general cuenta como un solo uso** aunque salgan varios pedidos: el primero abre el uso y, durante 24 horas, las demás tiendas se suman a él, una vez cada una y hasta agotar el monto. Dentro de ese uso no se vuelven a revisar mínimo, límites ni primera compra.
- Un uso cuenta si alguno de sus pedidos no está cancelado. Un "Por confirmar" de más de 3 días, sin el "Sí" del cliente, libera el uso. No hay contadores guardados: se calcula de los pedidos.
- Si el último uso se gana justo antes, el pedido se guarda sin descuento y se avisa al cliente; manda el total de Necutools.
- Si el vendedor edita el pedido, el descuento se recalcula sin volver a revisar fecha ni límites.
- Pide cuenta. Sin sesión se ve el descuento con "Lo revisamos al entrar a tu cuenta".
- Un código ya usado no cambia descuento, tienda ni productos, y no se borra: solo se pausa o se ajustan vencimiento, límite y descripción.

El pedido guarda código y descuento, y salen en el mensaje de WhatsApp, Necutools y Mis pedidos. El **reporte** da usos, total descontado, ventas y la lista de pedidos.

## 4. Base de datos (`db/mariadb/schema.sql`, idempotente)

| Tabla | Cambio |
|---|---|
| `promociones` | `clase`; `inicio` y `fin` aceptan NULL; CHECK: las de temporada llevan fechas |
| `pedidos` | `folio` CHAR(8) único; `codigo_uso_id`, `codigo`, `descuento` (0 al inicio); CHECK de estado nuevo con `por_confirmar` |
| `pedido_tiendas` (nueva) | `pedido_id`, `stand_id`, `cliente_envio_en`, `recibido_en`, `recibido_por`, `listo_en`, `listo_por`. Una fila por tienda; se llena para los pedidos que ya existen |
| `codigos` (nueva) | los campos de la sección 3; `stand_id` NULL = general |
| `codigo_aplica` (nueva) | `codigo_id` y un producto o una subcategoría. Si se borran todos, el código no aplica a nada (nunca pasa a "todo") |
| `codigo_usos` (nueva) | `codigo_id`, `cliente_id` (NULL si se borra la cuenta), `creado_en` |

## 5. API

| Ruta | Qué hace |
|---|---|
| `GET /api/paquetes` | Paquetes vigentes con sus productos y colores |
| `POST /api/carrito/precios` | Acepta `codigos` y `colores` del paquete. Devuelve `codigos` (aplicado, motivo, descuento) y, por grupo, `codigo`, `descuento_codigo` y `contactos` por tienda. `whatsapp` y `descuento` (ofertas) se conservan para la app vieja |
| `POST /api/pedidos` | Acepta `folio` y `codigos`. Con códigos recibe el carrito completo, para repartir igual que en pantalla |
| `POST /api/clientes/pedidos/:folio/enviado` y `/cancelar` | Del dueño del pedido y solo en "Por confirmar" |
| `GET /api/admin/pedidos?folio=` | Abre el pedido del enlace, solo con permiso |
| `POST /api/admin/pedidos/:id/recibido` y `/listo` | Por tienda, con `puede_editar_stand()` |
| `/api/admin/paquetes` | Igual que promociones, solo dueños. Cada ruta toca solo su clase |
| `/api/admin/codigos` y `/api/admin/codigos/:id/reporte` | Crear, editar, pausar, borrar y reporte |

## 6. Archivos

- **Servidor:** `app/codigos_descuento.php` (nuevo; `app/codigos.php` ya es el de los códigos por correo), `api.php`, `pedidos.php`, `admin.php`, `clientes.php`, `notificaciones.php`, `paginas.php`, `sitemap.php`, `arranque.php`, `public/.htaccess`.
- **Web:** `public/paquetes.html` y `js/paquetes.js` (nuevos), `carrito.html`, `carrito.js`, `comun.js`, `portada.js`, `cuenta.js`, `necutools.html`, `necutools.js`, `iconos.js`, `style.css`, menú y pie de las demás páginas, `privacidad.html`, `terminos.html`.
- **App** (`~/AndroidStudioProjects/NecutlaMovil`): `Estado.kt`, `Formato.kt`, `CarritoP.kt`, `CuentaP.kt`, `Buscar.kt`, `Inicio.kt`, `App.kt`, `Comp.kt`, `TrazosLucide.kt`, `Necutools.kt`, `NtPedidos.kt`, `NtGestion.kt`.
- **Se reutiliza:** `promociones_vigentes()`, `datos_promocion()`, `guardar_items()`, `mejor_precio()`, `numeros_de()`, `puede_editar_stand()`, `requiere_dueno()`, `limite_sumar_clave()`, `anotar()`, `v_publico()` (filtro de groserías), `confirmar()`, `enviarPorWhatsApp()`, `botonHecho()`, `tarjetaPromocion()` y `filaItemPaquete()`.

## 7. Seguridad (obligatoria en todas las fases)

Cada prompt cierra con su revisión de seguridad; no se pasa al siguiente con una falla abierta.

| Riesgo | Cómo se evita |
|---|---|
| Cambiar precio, descuento o total desde el navegador o la app | El servidor los calcula siempre; lo que mande el cliente se ignora |
| Encargado que crea paquetes o códigos generales, o toca otra tienda | `requiere_dueno()` y `puede_editar_stand()` en cada ruta, no solo botones ocultos |
| Encargado que cobra, edita o cancela un paquete | Lo niega el servidor con 403 |
| Confirmar o cancelar el pedido de otra persona | El folio no da acceso: hace falta la sesión del cliente dueño o la de Necutools con esa tienda. Un folio ajeno responde igual que uno inexistente |
| Cliente que se confirma solo | "Me llegó el WhatsApp" pide sesión de Necutools y es un POST: abrir el enlace no confirma nada, ni tampoco la vista previa de WhatsApp |
| Adivinar códigos | 20 fallos cada 15 minutos por cuenta o sesión y un tope más alto por IP (la escuela la comparte). Un código pausado responde como inexistente |
| Pasarse del límite con peticiones a la vez | Transacción con `SELECT … FOR UPDATE` sobre el código |
| Repetir "primera compra" con otra cuenta | No se evita del todo: crear cuenta pide correo verificado y Turnstile. Se acota con el límite total y la compra mínima |
| Inyección de SQL o de HTML | Parámetros de PDO, `escapeHTML()`, sin JavaScript ni estilos en línea (CSP) y `textoPlanoWA()` en los mensajes |
| Peticiones desde otro sitio | `exigir_mismo_origen()`, que ya cubre toda la API |
| Ver números de WhatsApp sin cuenta | `contactos` sale de `numeros_de()`, que los oculta sin sesión |
| Alcanzar algo oculto o borrado | Regla "nada apagado se alcanza", con sus casos "APA" |
| Cambios sin rastro | `anotar()` en la bitácora: paquetes, códigos, confirmaciones y estados |

## 8. Límites conocidos

- Si el vendedor no entra a Necutools, el pedido se queda "Por confirmar". El enlace del mensaje lo deja en un toque, pero depende de que lo haga.
- La app 3.1.0 sigue pidiendo, pero no pregunta si se envió y muestra el estado nuevo como "por_confirmar" hasta actualizarse.
- En un código general con compra mínima, la persona puede enviar solo el pedido de una de las tiendas.

## 9. Verificación

1. **`ataques.js` en local**, con casos nuevos: "PAQ" (solo dueños, producto oculto o borrado, color ajeno, clase cruzada), "CNF" (folio ajeno, cliente que intenta confirmar como tienda, encargado de otra tienda, encargado que intenta cobrar un paquete), "COD" (cada motivo de rechazo, reparto exacto al centavo, límite con dos peticiones a la vez, uso abierto, primera compra, encargado que intenta crear un general) y "APA". Después se borran los datos de prueba.
2. **Web en el teléfono conectado por USB:** en su Chrome, contra el XAMPP local con `adb reverse tcp:8081 tcp:8081`. Recorrido: paquete cable + dulce con color, envío a las dos tiendas, pregunta al volver, confirmación con dos encargados temporales, dueño que marca pagado y stock descontado en las dos. El ancho de computadora (1280) se revisa aparte en Chrome, porque el teléfono no lo cubre.
3. **Los ejemplos del usuario:** código de Tecnología sin nada de Tecnología no aplica; código de cargadores con solo un cable no aplica; código de toda Tecnología con un cable sí aplica.
4. **App en el mismo teléfono** con la debug (`com.yancore.necutla.debug`): se instala al empezar, se prueba lo mismo más salir a WhatsApp y volver, cerrar la app a medias y letra al 200 %, y se desinstala al terminar. La app normal no se toca. Sin emulador. Al final, `adb reverse --remove tcp:8081` y letra en 1.0.
   - En las pruebas se usan tiendas con un número que indique el usuario y **no se pulsa "Enviar"** a vendedores reales.
5. **Revisión de seguridad** del cambio completo con `/security-review`, además de `ataques.js` (solo contra localhost).
6. **En vivo**, tras subir con permiso: páginas sin errores y `version.json` en 3.2.0. El pedido real con sesión lo prueba el usuario (Turnstile).
