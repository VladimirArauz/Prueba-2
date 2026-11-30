# Botón "Pedir ahora" e investigación de pagos en línea

- **Fecha:** 2026-11-29
- **Estado:** aplicado
- **Prompts:** `plans/prompts/2026-11-29-pedir-ahora-e-investigacion-de-pagos.md`
- **Alcance:** botón "Pedir ahora" en la ficha del producto (web y app 2.7.0) que agrega el producto y lleva al
  carrito, en el grupo de su tienda; e investigación (solo documento, sin código) de cómo cobrar en línea como
  opción extra al pedido por WhatsApp y qué reglas hay que cumplir.

## Contexto
El usuario quiere que la ficha del producto tenga, como Mercado Libre, un botón que agregue el producto y lleve
directo al carrito, pero que no diga "Comprar" ni "Pagar", porque en Necutla el pedido se sigue mandando por
WhatsApp. Además pide una **investigación** (sin código): cómo podrían pagar en línea los estudiantes como
opción extra (WhatsApp sigue), con qué servicios, y qué leyes y normas hay que cumplir para no tener problemas.
Eso daría después una sección nueva en Necutools para que los vendedores gestionen esos pedidos, pero primero
va la investigación.

Decisiones del usuario (2026-11-29):
- El texto del botón es **"Pedir ahora"**.
- "Pedir ahora" va en amarillo y "Agregar al carrito" pasa a secundario en la ficha (sigue habiendo un solo amarillo).
- En el carrito **se conserva todo** y la página baja al grupo de la tienda de ese producto, marcado.


### Parte A: botón "Pedir ahora" (web y app)
**Web**
- `public/js/comun.js` → `accionProducto(p, { enDetalle: true })`: devuelve dos botones, primero
  `.btn` "Pedir ahora" (`data-action="pedir-ahora"`, mismos `data-tipo/id/nombre/precio/tienda`, icono
  `arrow-right` o `zap` de Lucide del sprite si existe; si no, agregarlo a `iconos.js`), luego
  `.btn.secondary` "Agregar al carrito". Fuera de la ficha (tarjetas) nada cambia.
- Nueva acción en el listener delegado de `comun.js`: llama a `agregarAlCarrito()` solo si ese artículo
  (misma `claveItem`, con color) **no** está ya en el carrito, mide `add_to_cart` igual que hoy
  (`medirCompra`) y navega a `/carrito.html?ir=<claveItem>`.
- `public/js/producto.js` (`elegirColor`, cerca de la línea 122): hoy solo actualiza
  `[data-action="agregar"]`; cambiar a `querySelectorAll` para que el color y el estado "Agotado en todos
  los colores" se apliquen a los dos botones. Productos agotados: los dos deshabilitados. Servicios no
  cambian (no van al carrito).
- `public/js/carrito.js`: al pintar los grupos, si hay `?ir=`, buscar el grupo que contiene ese artículo,
  bajar a él (`scrollIntoView`, sin animación con `prefers-reduced-motion`), mover el foco a su encabezado
  (`tabindex="-1"`) y marcarlo con una clase `.is-destino` (borde `--tinta` de 2px, sin colores nuevos);
  luego quitar `?ir=` con `history.replaceState`. Sin sesión se ve la tarjeta de iniciar sesión, como hoy,
  y `rutaACuenta()` debe regresar con el `?ir=`.
- `public/style.css`: el grupo de botones de la ficha (`#producto-accion`) en columna a 640px o menos,
  en fila arriba de eso; `.cart-group.is-destino`.
- Textos: el aviso sigue "Agregado al carrito: …".

**App** (regla vigente: todo cambio va también a la app con versión nueva)
- `ui/pantallas/Producto.kt` (línea ~156): `Boton("Pedir ahora")` principal + "Agregar al carrito"
  secundario; "Pedir ahora" agrega si no está y navega al carrito con el artículo destino.
- `ui/pantallas/CarritoP.kt`: recibir el destino, hacer `animateScrollToItem` (o `scrollToItem` con
  "Quitar animaciones") al grupo y marcarlo con borde `N.Tinta`.
- App **2.7.0** (`versionCode` 12), firmada con la misma llave, copiada a
  `~/Escritorio/Versiones Necutla Movil/Android/` y a `public/app/` con `version.json`.

### Parte B: investigación de pagos en línea (solo documento, sin código)
Resultado: `plans/investigaciones/2026-11-29-pagos-en-linea.md` (y, si el usuario quiere, un artifact
privado para leerlo cómodo). Con fuentes oficiales leídas ese día y citadas con enlace. Debe responder:
1. **Formas de cobrar en México** y comparación (comisión, costo fijo, tiempo de depósito, requisitos para
   abrir cuenta, si acepta personas físicas sin empresa, si funciona en PHP sin Composer, si tiene
   "split"/marketplace para pagar a cada tienda):
   Mercado Pago (Checkout Pro y Marketplace), Stripe México (Connect), Conekta, Openpay (BBVA), Clip,
   PayPal, transferencia SPEI con CLABE y referencia, CoDi/DiMo, pago en OXXO.
2. **Modelos posibles para Necutla**: (a) cada tienda cobra con su propia cuenta (liga de pago del
   vendedor), (b) Necutla cobra y reparte (marketplace con split), (c) Necutla cobra todo y paga después.
   Riesgos de cada uno: recibir dinero de terceros, devoluciones, contracargos.
3. **Reglas y leyes**:
   - SAT: régimen de quien cobra (RESICO, plataformas tecnológicas), facturación CFDI, y si Necutla
     sería "plataforma digital de intermediación" (LISR art. 113-A y LIVA art. 18-J: retenciones de
     ISR/IVA a los vendedores e informes mensuales).
   - Ley Fintech / CNBV / Banxico: si cobrar y repartir dinero cuenta como captación o transmisión de
     dinero y por qué usar un agregador autorizado lo evita.
   - Profeco / Ley Federal de Protección al Consumidor (comercio electrónico, NMX-COE-001-SCFI-2018):
     precio total, políticas de devolución y cancelación, datos del proveedor, comprobante.
   - Datos personales (ley vigente de protección de datos en posesión de particulares) y cambios al aviso
     de privacidad y términos (`public/privacidad.html`, `public/terminos.html`).
   - PCI DSS: por qué nunca guardar ni recibir datos de tarjeta en el servidor (usar checkout alojado),
     y qué cambiaría en la CSP de `public/.htaccess`.
   - Menores de edad: si pueden pagar o vender con tarjeta y qué dicen los términos de cada proveedor.
4. **Recomendación** concreta para empezar (lo más simple y legal para estudiantes), qué tendría que hacer
   el usuario antes (darse de alta, cuentas, RFC) y un **esbozo** de lo que haría después la sección de
   Necutools de "Pagos en línea" (estados pagado/pendiente/reembolsado, webhooks, conciliación). Ese
   desarrollo va en un plan nuevo, no en este.
5. Aviso claro: no es asesoría legal ni fiscal; conviene confirmarlo con un contador o abogado.

### Prompts (en orden)
1. **Web: "Pedir ahora" en la ficha** (comun.js, producto.js, style.css, iconos.js si falta el icono).
2. **Web: carrito baja a la tienda destino** (carrito.js, style.css, regreso desde Mi cuenta).
3. **Pruebas web** en local (Chrome/Playwright a 1280, 360 y movimiento reducido) + `ataques.js`.
4. **App 2.7.0** (Producto.kt, CarritoP.kt, versión, APK, `public/app/`). **Las pruebas de la app se
   hacen en el teléfono conectado por USB, no en el emulador** (no abrir el emulador). Pasos: compilar la
   debug con `-PsitioDebug=http://127.0.0.1:8081`, `adb reverse tcp:8081 tcp:8081`, instalar
   `com.yancore.necutla.debug` al empezar; al terminar, `adb uninstall com.yancore.necutla.debug`,
   `adb reverse --remove tcp:8081` y la letra del sistema otra vez en 1.0. La app normal no se toca.
5. **Investigación de pagos** (Parte B), con búsquedas web y lectura de las páginas oficiales.
6. **Subir a IONOS** (solo con permiso del usuario), respaldo previo y revisión en vivo.

## Verificación (para los prompts 3, 4 y 6)
- Ficha de producto normal, con colores, con oferta, agotado y servicio: un solo amarillo, "Pedir ahora"
  agrega una vez (tocarlo dos veces o con el producto ya en el carrito no duplica) y abre el carrito.
- Carrito con productos de 2 tiendas: baja al grupo correcto, foco en su encabezado, borde marcado, la
  dirección queda sin `?ir=`; sin sesión, después de entrar regresa al grupo.
- Sin scroll horizontal a 360, botones de 48px, CLS < 0.02, sin errores de consola ni de CSP.
- GA: `add_to_cart` sale una sola vez con cookies aceptadas; nada sin aceptar.
- App en el teléfono conectado (no en el emulador), letra al 100 % y 200 %: botones sin partirse, el carrito baja al grupo.
- Investigación: cada afirmación legal o de comisiones con enlace a la fuente oficial y la fecha leída.
