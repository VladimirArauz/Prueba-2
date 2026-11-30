# Pagos en línea para Necutla: investigación

- **Fecha:** 2026-11-29 (las fuentes se leyeron ese día).
- **Plan:** `plans/planes/2026-11-29-pedir-ahora-e-investigacion-de-pagos.md` (Parte B, prompt 5).
- **Qué es:** una investigación para decidir. No cambia código.

> **Aviso:** esto no es asesoría legal ni fiscal. Las leyes y las comisiones cambian. Antes de cobrar en línea,
> confírmalo con un contador (lo fiscal) y, si se puede, con un abogado (lo de Profeco y datos personales).

## Resumen corto

1. **La forma más simple y con menos riesgo:** que **cada tienda cobre con su propia cuenta** (por ejemplo, una
   liga de pago de Mercado Pago o su CLABE para SPEI), y que Necutla solo muestre el botón y marque el pedido.
   Necutla no toca el dinero. Pedir por WhatsApp sigue igual.
2. **Si Necutla cobra y reparte** (como un marketplace), entra de lleno al régimen de **plataformas digitales
   de intermediación** del SAT: tendría que retener ISR e IVA a cada vendedor, darles CFDI de retenciones e
   informar cada mes. Eso pide RFC, contabilidad y, en la práctica, un contador.
3. **Nunca recibir números de tarjeta en el servidor de Necutla:** siempre la página de pago del proveedor
   (redirección). Así se cumple PCI DSS con lo mínimo.
4. **Menores de edad:** quien cobra (dueño de la cuenta del proveedor) debe ser mayor de 18 años. Muchos
   estudiantes de bachillerato no lo son: esto decide qué tiendas pueden cobrar en línea.

## 1. Formas de cobrar en México

Todas se usan con su API REST, así que funcionan en PHP 8.5 con `curl`, sin Composer.

| Servicio | Tarjeta en línea | Efectivo (OXXO, tiendas) | Transferencia (SPEI) | Dinero disponible | Reparte entre tiendas | Notas |
|---|---|---|---|---|---|---|
| **Mercado Pago** (Checkout Pro o liga de pago) | 3.49 % al instante, 3.19 % a 14 días, 2.95 % a 30 días; + IVA; + $4.00 por venta | 3.79 % + IVA + $4.00 | 3.49 % + IVA + $4.00 | Al instante, 14 o 30 días (más rápido, más caro) | Sí (Split de Pagos 1:1, con OAuth por vendedor) | Cuenta gratis. La mayoría de los estudiantes ya lo conoce. Meses sin intereses con cargo extra. |
| **Stripe México** | 3.6 % + $3.00 (nacional); +0.5 % internacional | OXXO disponible (tarifa no publicada en la página de precios) | "Bancos y otros": 4 % + $3.00 | Diario, semanal o mensual | Sí (Connect) | Todo + IVA. Sin cuotas mensuales. Los pagos en OXXO no se pueden reembolsar. |
| **Conekta** | Desde 3.4 % + $3 + IVA (dato de terceros) | Depende del giro (dato de terceros) | $12.50 + IVA por pago (dato de terceros) | No confirmado | No confirmado | La página oficial de precios no se pudo confirmar. |
| **Openpay (BBVA)** | No se pudo leer la tarifa | Sí ofrece | Sí ofrece | — | — | La página de tarifas no cargó contenido. |
| **Clip** | En terminal: 2.59 % + $1 por venta | — | — | — | — | Es sobre todo terminal física; la página de precios en línea dio 404. |
| **PayPal** | No se pudo leer (403) | No | No | — | — | Poco usado por estudiantes en México. |
| **SPEI con CLABE y referencia** | — | — | Gratis o casi en la mayoría de los bancos | Segundos | No (cada tienda da su CLABE) | No confirma el pago solo: el vendedor revisa su banco y marca "pagado" en Necutools. |
| **CoDi / DiMo** (Banxico) | — | — | Sin comisión por transacción, según Banxico y notas de prensa | Segundos | No | CoDi es para comercios (QR); DiMo, de persona a persona con el número de celular. Poco adoptados. |

Comparación de lo que pagaría una tienda por un pedido de $150 con tarjeta (al instante):
- Mercado Pago: 3.49 % de 150 = $5.24, + $4.00 = $9.24, + IVA de la comisión (≈ $1.48 si el IVA también aplica a los $4) ≈ **$10.70**.
- Stripe: 3.6 % de 150 = $5.40, + $3.00 = $8.40, + IVA ≈ **$9.74**.
- SPEI/DiMo: **$0** (pero sin confirmación automática).

## 2. Tres formas de organizar el cobro

| Modelo | Cómo funciona | Quién toca el dinero | Ventajas | Riesgos y obligaciones |
|---|---|---|---|---|
| **A. Cada tienda cobra** | Cada tienda pone en Necutools su liga de pago o su CLABE. El carrito muestra "Pagar en línea a {tienda}". El vendedor marca "pagado" (o, con Mercado Pago, lo avisa un webhook). | La tienda | Necutla no recibe dinero de terceros, no es plataforma que "cobra" (el SAT dice que si el comprador paga directo al vendedor, la plataforma no retiene), menos papeleo, cada tienda maneja sus reembolsos. | Cada vendedor necesita su cuenta (18+), y él responde fiscalmente por lo que cobra. Necutla aún podría tener que presentar declaraciones informativas como plataforma (confirmar con contador). |
| **B. Necutla cobra y reparte (split)** | Mercado Pago Split 1:1 o Stripe Connect: el comprador paga en Mercado Pago, el dinero cae en la cuenta del vendedor y Necutla se queda con su comisión (`marketplace_fee`). | El proveedor reparte; Necutla cobra su comisión | Confirmación automática, una sola integración, Necutla puede cobrar comisión. | Necutla probablemente sí "efectúa el cobro" para el SAT: retener ISR e IVA, CFDI de retenciones, informes. Cada vendedor debe enlazar su cuenta por OAuth (18+). Reembolsos: si el vendedor no tiene saldo, Necutla solo puede devolver su parte. Split 1:1 solo con dinero en cuenta de Mercado Pago. |
| **C. Necutla cobra todo y paga después** | Todo entra a una cuenta de Necutla y Necutla le transfiere a cada tienda. | Necutla | Control total. | **No recomendado.** Recibir y guardar dinero de terceros para pasarlo después se parece a lo que la Ley Fintech reserva a instituciones autorizadas (fondos de pago electrónico) y a lo que la prevención de lavado de dinero vigila. Además, todo el régimen fiscal de plataformas y los contracargos caen en Necutla. |

## 3. Reglas y leyes

### SAT (impuestos)
- **Plataformas digitales de intermediación** (LISR arts. 113-A a 113-D y LIVA art. 18-J): la plataforma que
  **cobra** el precio por cuenta del vendedor debe retenerle ISR e IVA y enterarlo a más tardar el día 17 del
  mes siguiente, dar CFDI de retenciones e informar al SAT.
- Tasas de ISR para **venta de bienes**: era 1 %; para 2026, los análisis de la Ley de Ingresos reportan **2.5 %**
  (también para personas morales). **Sin RFC del vendedor: 20 % de ISR y 100 % del IVA.** El IVA se retiene en
  50 % del IVA trasladado (8 % efectivo si la venta grava 16 %). Hay fuentes que no coinciden en el detalle:
  confirmarlo con el texto vigente del DOF.
- **Si el comprador paga directo al vendedor**, el SAT ha dicho que la plataforma no efectúa el cobro y no
  retiene, aunque **sí debe presentar declaraciones informativas** (FAQ de 2020; en 2025 el SAT emitió un
  criterio nuevo para definir la intermediación: revisar con contador).
- **Cada vendedor** que cobra en línea está ganando ingresos: debería tener RFC (RESICO o el régimen de
  plataformas tecnológicas) y, si se lo piden, dar factura (CFDI). Los proveedores de pago reportan al SAT lo
  que reciben las cuentas.

### Ley Fintech, CNBV y Banxico
- Recibir dinero del público y guardarlo o moverlo por cuenta de otros es actividad regulada (instituciones de
  fondos de pago electrónico, con autorización de la CNBV). Usar un **agregador** (Mercado Pago, Stripe,
  Conekta, Openpay) evita que Necutla haga esa actividad: el agregador es quien recibe el dinero.
- Hay una iniciativa para que los agregadores sean sujetos obligados en prevención de lavado de dinero: eso
  recaería en el proveedor, no en Necutla, mientras Necutla no reciba el dinero (modelos A y B).

### Profeco (Ley Federal de Protección al Consumidor, arts. 76 Bis y 76 Bis 1, y NMX-COE-001-SCFI-2018)
Al vender en línea hay que:
- Mostrar **precio total** en pesos, con impuestos y costos extra (si el pago en línea cuesta más, decirlo antes).
- Dar los **datos del proveedor** (quién vende y cómo contactarlo): en Necutla, cada tienda.
- Explicar **cancelaciones, devoluciones y reembolsos** antes de pagar, y dar un **comprobante** del pedido.
- Tratar los datos con seguridad y no mandar publicidad sin permiso.
- La NMX-COE-001 es una norma de buenas prácticas para tiendas en línea; Profeco da un "Distintivo Digital"
  opcional a quien la cumple.
- La reforma del 12 de diciembre de 2025 al art. 76 Bis es sobre suscripciones con cobro recurrente (no aplica
  a pedidos sueltos).

### Datos personales
- Desde el 21 de marzo de 2025 rige una **nueva Ley Federal de Protección de Datos Personales en Posesión de los
  Particulares**; el INAI desapareció y la autoridad es la **Secretaría Anticorrupción y Buen Gobierno**.
- Cambios en `public/privacidad.html`: decir que el pago lo procesa el proveedor (nombrarlo), qué datos se le
  pasan (nombre, correo, monto, pedido), que Necutla no ve ni guarda la tarjeta, y para qué se guarda el
  estado del pago. Faltan además los `[COMPLETAR]` (responsable y domicilio), que la ley exige.
- En `public/terminos.html`: quién cobra (la tienda), devoluciones y cancelaciones del pago en línea.

### PCI DSS (tarjetas)
- Con **redirección** a la página del proveedor o una liga de pago, Necutla nunca ve la tarjeta y cae en el
  cuestionario más corto (SAQ A). La aclaración del PCI SSC (FAQ 1588, febrero de 2025) dice que los requisitos
  de scripts de la página de pago no aplican a quien redirige o manda una liga.
- Si se usara un formulario incrustado (iframe), habría que proteger los scripts de la página (requisitos 6.4.3 y
  11.6.1) o tener confirmación del proveedor. **Recomendación: solo redirección.**
- CSP de `public/.htaccess`: con redirección no hace falta permitir scripts del proveedor. Solo si se usa el
  "Wallet Brick" o un SDK en la página habría que agregar sus dominios a `script-src`, `frame-src` y `connect-src`.
- Los avisos de pago (webhooks) llegan a una ruta nueva de la API: hay que verificar su firma y volver a
  consultar el pago al proveedor antes de marcarlo pagado.

### Menores de edad
- En México la mayoría de edad es a los 18 años: un menor no puede obligarse solo por contrato.
- Mercado Pago y los demás exigen ser mayor de edad para tener cuenta de cobro (las bases de Mercado Pago
  México piden "persona física mayor de dieciocho años"; no se pudieron leer sus términos generales: 403).
- Consecuencia: solo las tiendas cuyo responsable sea mayor de 18 podrían cobrar en línea. Para comprar, el
  pago lo hace quien tiene la tarjeta o la cuenta (puede ser un tutor). Los términos de Necutla ya piden la
  casilla de edad; habría que agregar que el pago en línea es solo para mayores o con permiso del tutor.

## 4. Recomendación para empezar

**Fase 1 (sin integración, casi gratis): modelo A con CLABE o liga de pago.**
1. En Necutools → Tiendas, campos opcionales "Liga de pago" (Mercado Pago, Stripe Payment Link) y "CLABE para
   transferencias" (solo para mayores de 18, con casilla de confirmación).
2. En el carrito, junto a "Enviar pedido por WhatsApp", un botón secundario "Pagar en línea a {tienda}" que abre
   la liga (o muestra la CLABE y la referencia = número de pedido).
3. El vendedor marca "pagado" en Necutools como hoy. Nada de tarjetas pasa por Necutla.

**Fase 2 (confirmación automática): Mercado Pago Checkout Pro por tienda.**
- Cada tienda enlaza su cuenta de Mercado Pago (OAuth) desde Necutools. Necutla crea la preferencia con el total
  que calcula el servidor (como hoy en `/api/carrito/precios`) y redirige.
- Webhook firmado que marca el pedido como pagado. Sin `marketplace_fee` mientras Necutla no quiera cobrar
  comisión (así es más claro que el dinero es de la tienda); si después cobra comisión, hablarlo antes con un
  contador por el régimen de plataformas.

**Lo que tendría que hacer el usuario antes:**
- Hablar con un contador: RFC de Necutla (o del responsable), si debe presentar informativas como plataforma, y
  qué régimen conviene a los vendedores.
- Llenar los `[COMPLETAR]` de privacidad y términos y agregar lo del pago en línea.
- Crear la cuenta de Mercado Pago de prueba (credenciales de "sandbox") para la fase 2.

### Esbozo de la sección "Pagos en línea" de Necutools (va en un plan nuevo)
- Estados del pago por pedido: `sin_pago_en_linea`, `pendiente`, `pagado`, `rechazado`, `reembolsado`.
- Tabla `pagos` (pedido, tienda, proveedor, id del pago, monto, estado, fechas), escrita solo por el webhook o
  por el vendedor.
- Vista por tienda: pedidos pagados en línea, por confirmar entrega, y reembolsos; filtro por fecha y total del
  periodo para conciliar contra el estado de cuenta del proveedor.
- Aviso push al vendedor cuando llega un pago (ya existe `app/notificaciones.php`).
- La app de Android recibe la misma sección (regla vigente).

## Fuentes (leídas el 2026-11-29)

Oficiales:
- Mercado Pago, comisiones de checkouts: https://www.mercadopago.com.mx/herramientas-para-vender/check-out?code=homemp
- Mercado Pago, Split de Pagos 1:1: https://www.mercadopago.com.mx/developers/es/docs/split-payments/split-1-1/integration-configuration/integrate-marketplace
- Stripe México, precios: https://stripe.com/en-mx/pricing — y OXXO: https://docs.stripe.com/payments/oxxo
- Clip: https://www.clip.mx/
- SAT, plataformas de intermediación (preguntas generales y disposiciones): https://www.sat.gob.mx/minisitio/PlataformasTecnologicas/PlataformasTecnologicas_Intermediacion/documentos/PreguntasGenerales_esquema_intermediacion.pdf y https://www.sat.gob.mx/minisitio/PlataformasTecnologicas/PlataformasTecnologicas_Intermediacion/documentos/DisposicionesFiscales_intermediacion.pdf (el PDF no se pudo abrir directo; su contenido se tomó del buscador)
- Ley Fintech (CNBV): https://www.cnbv.gob.mx/Normatividad/Ley%20para%20Regular%20las%20Instituciones%20de%20Tecnolog%C3%ADa%20Financiera.pdf
- NMX-COE-001-SCFI-2018 (declaratoria en el DOF): https://dof.gob.mx/nota_detalle_popup.php?codigo=5559015
- Reforma al art. 76 Bis LFPC (DOF 12/12/2025): https://gaceta.diputados.gob.mx/PDF/66/2025/sep/DOF12DIC2025-Art76BisLeyFedProtConsumidor.pdf
- LFPDPPP vigente: https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf
- PCI SSC FAQ 1588: https://www.pcisecuritystandards.org/faqs/1588/
- Banxico, CoDi: https://www.banxico.org.mx/sistemas-de-pago/codi-cobro-digital-banco-me.html

De terceros (para cruzar datos; confirmar con la fuente oficial):
- Tasas 2026 de plataformas: https://praxiumconsultores.com/blog/retenciones-de-plataformas-digitales-2026-tabla y https://idconline.mx/fiscal-contable/2026/04/17/plataformas-digitales-2026-el-nuevo-alcance-fiscal-para-personas-morales
- Nueva ley de datos (resumen): https://www.ey.com/es_mx/technical/tax/boletines-fiscales/nueva-ley-federal-proteccion-datos-personal-posesion-particulares
- Conekta (precios de terceros): https://docs.jelou.ai/en/guides/integraciones/pagos/proveedores/conekta/cobertura-y-precios
- CoDi sin comisión: https://expansion.mx/finanzas-personales/2026/04/09/cobrar-con-tarjeta-sin-comisiones-codi-banxico

No se pudieron leer: la tabla de tarifas de Openpay (página vacía), la de PayPal y los términos generales de
Mercado Pago (403), la página de DiMo de Banxico (redirige a un sitio anterior) y el boletín de EY de 2026 (PDF
sin texto).
