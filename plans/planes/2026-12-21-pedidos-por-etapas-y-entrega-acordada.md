# Pedidos por etapas en Necutools y entrega acordada con el vendedor

- **Fecha:** 2026-12-21
- **Estado:** aplicado
- **Prompts:** `plans/prompts/2026-12-21-pedidos-por-etapas-y-entrega-acordada.md`
- **Alcance:** base de datos, API de pedidos, Necutools (web y app), Mis pedidos (web y app), textos de entrega en la web
  y la app. App 3.3.0. No reemplaza a ningún plan.

## Context

Vladimir (vendedor) dice que Necutools → Pedidos le revuelve todo en una lista:
- Ve los pedidos de prueba y cree que son reales.
- No distingue lo que ya empezó (playeras mandadas a DTF) de lo que no ha empezado.
- No sabe qué ya consiguió. Iba a comprar otra vez unas carcasas que ya tenía, y con 10 cargadores de 10 pedidos no sabe que
  ya compró 8 y le faltan 2.

Además pidió quitar "entrega en el Metro de la CDMX": la entrega se acuerda con el vendedor.

Hoy un pedido solo tiene `por_confirmar` → `en_proceso` → `pagado` / `cancelado`, más "Mi parte está lista" por tienda en
los paquetes (`pedido_tiendas.listo_en`).

## Decisiones del usuario (2026-12-21)

| Tema | Decisión |
|---|---|
| Etapas | **Por artículo**: cada artículo del pedido lleva su avance, por piezas |
| Quitar pedidos | **Archivar**: "Quitar de mi lista" en cancelados y entregados; el cliente lo sigue viendo y se recupera en "Archivados" |
| Extras | Lista "Por conseguir", aviso al cliente al quedar listo, pedidos atrasados marcados, los más viejos primero |
| Vista | Pestañas con contador, en la computadora, el celular y la app |
| Entrega | Se quita el Metro: "La entrega la acuerdas con el vendedor" |

## 1. Avance por artículo

Cada artículo (`pedido_items`) guarda dos números de piezas: **en preparación** y **listas**. Ejemplo: 5 playeras = 2 listas
y 3 en preparación. Las que faltan son "sin empezar".

- **Botones por artículo:**
  - "Empecé": pasa a en preparación lo que falta.
  - "Ya lo tengo": todo queda listo.
  - "Deshacer".
  - Con más de una pieza, "Tengo __ de 5" deja elegir cuántas piezas tienes.
- **Arriba del pedido:** "Todo el pedido está listo", para no tocar artículo por artículo.
- **"Empecé" vale para los dos casos de Vladimir:** mandé a hacer (DTF) y fui a comprar. "Ya lo tengo" significa que ya lo
  tiene en la mano y solo falta entregar.
- **Paquetes:** el avance va por tienda y no por artículo (cada tienda arma su parte). Se agrega
  `pedido_tiendas.preparando_en` junto al `listo_en` que ya existe; "Mi parte está lista" se queda.
- **Al editar un pedido:** el avance se conserva en los artículos que siguen (mismo producto y color), con tope en la nueva
  cantidad. Hoy `guardar_lineas()` (`app/pedidos.php`) borra y vuelve a crear las líneas.
- **Requisito:** solo se avanza un pedido en proceso. Por confirmar responde "Primero confirma que te llegó el WhatsApp".
- **El estado del pedido no cambia:** `por_confirmar`, `en_proceso`, `pagado` y `cancelado` siguen igual. Así las apps viejas
  y los filtros viejos siguen funcionando. El stock sigue bajando al marcar entregado y pagado.

## 2. Pestañas (la etapa sale del avance, no se guarda)

| Pestaña | Qué pedidos | Orden |
|---|---|---|
| Nuevos | Por confirmar, y en proceso sin ninguna pieza empezada | Más viejo primero |
| En preparación | En proceso con algo empezado y no todo listo | Más viejo primero |
| Listos para entregar | En proceso con todo listo | Más viejo primero |
| Entregados | Pagados, no archivados | Más nuevo primero |
| Cancelados | Cancelados, no archivados | Más nuevo primero |
| Archivados | Archivados | Más nuevo primero |

- **Contadores:** cada pestaña lleva su número. El contador del menú suma Nuevos y En preparación.
- **Al abrir:** abre en Nuevos, o en la primera pestaña activa que tenga pedidos. `?folio=` sigue abriendo ese pedido.
- **Atrasados:** un pedido activo con más de 3 días sin avance sale con "Lleva 4 días sin avanzar" (texto, sin color
  nuevo). Se guarda `pedidos.avance_en`, que se actualiza en cada cambio de avance o de estado.
- **Texto:** "Pagado" pasa a decir "Entregado y pagado" en Necutools, en Mis pedidos y en los botones. El valor interno
  sigue siendo `pagado`.
- **Cancelación automática:** "Cancelar los pendientes de más de 7 días" ya no toca pedidos con algo empezado (una playera
  puede tardar más). Su texto lo dice.
- **Gráfica del panel:** "Estado de los pedidos" usa las pestañas.

## 3. Archivar

- **Columnas nuevas:** `pedidos.archivado_en` y `archivado_por`.
- **Qué se archiva:** solo los entregados y los cancelados.
- **Quién archiva:** un pedido de una tienda, quien pueda editar esa tienda. Un paquete, solo un dueño.
- **Botones:** "Quitar de mi lista" y, en Archivados, "Regresar a mi lista".
- **Al reabrir:** si un pedido archivado se reabre o se regresa a en proceso, sale de Archivados.
- **Qué no cambia:** el cliente lo sigue viendo en Mis pedidos, las ventas lo siguen contando y queda en la bitácora.
- **Pedidos de prueba:** se cancelan y luego se archivan. No se borra nada.

## 4. Lista "Por conseguir"

- **Dónde:** un botón en Pedidos abre una vista con lo que falta de todos los pedidos activos, filtrable por tienda.
- **Qué se suma:** por producto y color, las piezas pedidas, las listas, las en preparación y las que faltan, más el
  stock de hoy. Los paquetes suman su contenido de las tiendas que no han terminado.
- **Ejemplo:** "Cargador USB-C negro · 10 pedidos · 10 piezas · ya tienes 8 · faltan 2 · en stock 0".
- **Pedidos por confirmar:** se cuentan aparte, porque podrían no llegar.
- **Ruta:** `GET /api/admin/pedidos/por-conseguir`, de solo lectura y con el alcance de tiendas de quien pregunta.

## 5. Cliente

- **Mis pedidos (web y app):** la línea de tiempo queda así: "Lo enviaste" → "La tienda lo confirmó" → "Listo para
  entregar" → "Entregado y pagado". La API del cliente agrega `listo` al pedido; las piezas por artículo no se le muestran.
- **Aviso:** cuando todo el pedido queda listo (artículos o partes de paquete), al cliente le llega "Tu pedido está listo.
  Acuerda la entrega con la tienda". Se reusa `avisar_cliente(…, 'listo')` de `app/notificaciones.php`, que hoy solo se
  usa en paquetes.

## 6. Entrega acordada con el vendedor

Se quita todo lo de "Metro", "líneas azul y naranja" y "estación". Texto nuevo, con el mismo icono `map-pin`:

| Dónde | Texto nuevo |
|---|---|
| Pie de todas las páginas (13 HTML) | "La entrega la acuerdas con el vendedor" |
| `index.html` `<title>` y `meta`, `app/paginas.php` | "Necutla: tiendas de estudiantes con pedidos por WhatsApp" y descripción sin el Metro |
| Preguntas frecuentes de la portada | "La entrega la acuerdas con el vendedor en el chat de WhatsApp: el lugar, el día y la hora." |
| Ficha de producto (`producto.html`) | "Entrega acordada: el lugar y la hora los acuerdas con el vendedor." |
| App: `Comunes.kt`, `App.kt`, `Producto.kt`, `Inicio.kt` | Los mismos textos |

- **Vista previa:** se sube `OG_VERSION` en `app/paginas.php` para que WhatsApp y Google tomen la descripción nueva.
- **Pago al recibir:** se queda.
- **Aviso de privacidad y términos:** solo cambia el pie.

## 7. Base de datos (`db/mariadb/schema.sql`, idempotente)

- `pedido_items`: `en_preparacion` y `listas` SMALLINT NOT NULL DEFAULT 0, con CHECK `en_preparacion + listas <= cantidad`
  y los dos ≥ 0.
- `pedido_tiendas`: `preparando_en` y `preparando_por`.
- `pedidos`: `avance_en` (se llena con `actualizado_en` en los que ya existen), `archivado_en`, `archivado_por` (FK a
  `admins`, ON DELETE SET NULL) e índice `(archivado_en, estado, creado_en)`.
- Los pedidos pagados que ya existen no necesitan avance: su pestaña es Entregados.

## 8. API

| Ruta | Cambio |
|---|---|
| `GET /api/admin/pedidos` | Acepta `etapa` (nuevos, preparacion, listos, entregados, cancelados, archivados). Sigue aceptando `estado` para las apps viejas. Devuelve `etapas` (contador por pestaña) y, por pedido, `etapa`, `atrasado_dias`, `archivado_en` y `puede_archivar`. Por artículo devuelve `en_preparacion`, `listas` y `puede_avanzar` |
| `PUT /api/admin/pedidos/:id/avance` (nueva) | `{lineas: [{linea, en_preparacion, listas}]}` o `{todo: "listo"}`. Valida cada número contra la cantidad y el permiso de la tienda de cada artículo. Si todo queda listo, avisa al cliente |
| `POST /api/admin/pedidos/:id/preparando` (nueva) | La parte de una tienda en un paquete, como `/listo` |
| `POST /api/admin/pedidos/:id/archivar` y `/desarchivar` (nuevas) | Con las reglas de la sección 3 |
| `GET /api/admin/pedidos/por-conseguir` (nueva) | Sección 4 |
| `GET /api/clientes/pedidos` | Agrega `listo` |

**Se reutiliza:** `exigir_pedido_admin()`, `exigir_tienda_pedido()`, `en_alcance()`, `alcance_pedidos()`,
`puede_editar_stand()`, `lineas_de_pedidos()`, `pedido_admin()`, `anotar()`, `avisar_cliente()` y `en_transaccion()`
(`app/pedidos.php`, `app/admin.php`, `app/notificaciones.php`). En la web: `renderPedidos()`, `accionesPedido()`,
`avancePedido()`, `botonesTienda()`, `pasoTienda()` y `confirmar()` (`public/js/necutools.js`). En la app:
`NtPedidos.kt`, con `Filtro`, `Boton` e `InsigniaEstado`.

## 9. Archivos

- **Servidor:** `app/pedidos.php`, `app/clientes.php`, `app/notificaciones.php`, `app/arranque.php` (rutas nuevas),
  `app/paginas.php` y `db/mariadb/schema.sql`.
- **Web:** `public/necutools.html` y `public/js/necutools.js` (pestañas, avance, Por conseguir, archivar),
  `public/js/pedidos.js` y `public/js/cuenta.js` (línea de tiempo), `public/style.css` (solo clases con los tokens que
  existen), `public/producto.html`, `index.html` y el pie de las demás páginas.
- **App** (`~/AndroidStudioProjects/NecutlaMovil`): `NtPedidos.kt`, `Necutools.kt`, `CuentaP.kt`, `Comunes.kt`, `App.kt`,
  `Producto.kt`, `Inicio.kt` y `build.gradle.kts` (3.3.0, `versionCode` 21).
- **Pruebas:** `scripts/seguridad/ataques.js`.

## 10. Seguridad

| Riesgo | Cómo se evita |
|---|---|
| Avanzar artículos de otra tienda | `puede_editar_stand()` por artículo (y por tienda en los paquetes), en el servidor |
| Números inventados (negativos, más que la cantidad) | Validación en PHP y CHECK en la base |
| Archivar o ver pedidos de otra tienda | `exigir_pedido_admin()` y la regla de quién archiva; un pedido ajeno responde igual que uno inexistente |
| Que el cliente pierda su pedido | Archivar no toca nada de lo que lee `/api/clientes/pedidos` |
| Inyección de SQL o de HTML | Parámetros de PDO, `escapeHTML()`, CSP sin JS ni estilos en línea |
| Sin rastro | `anotar()` en avance, archivar y desarchivar |
| Algo apagado que se alcanza | "Por conseguir" no muestra productos borrados como enlace. Si un producto ya no existe, sale su nombre guardado y "Ya no existe" (caso "APA") |

## 11. Verificación

1. **`ataques.js` en localhost**, con la sección nueva "AVA":
   - un encargado avanza un artículo de otra tienda y recibe 403;
   - cantidades fuera de rango dan 400;
   - avanzar uno por confirmar da 409;
   - archivar uno en proceso da 409;
   - un encargado no archiva un paquete;
   - el archivado sigue en Mis pedidos del cliente;
   - "Por conseguir" con alcance de tienda;
   - la cancelación de 7 días no toca los empezados.
   Al final se borran los datos de prueba y quedan los mismos conteos.
2. **Web en el Chrome del teléfono por USB** (`adb reverse tcp:8081 tcp:8081`), con el caso de Vladimir: 4 pedidos de
   playeras (2 empezados), 10 de cargadores (8 listos). Hay que ver:
   - las pestañas y sus contadores;
   - que "Por conseguir" diga "faltan 2";
   - archivar un cancelado;
   - el aviso al cliente cuando todo queda listo;
   - el atrasado (cambiando `avance_en` en la base local).
   El ancho 1280 se revisa en la computadora.
3. **App debug en el mismo teléfono:** lo mismo en Necutools y Mis pedidos, con letra al 200 %. Se instala al empezar y se
   desinstala al terminar. La app normal no se toca. Sin emulador.
4. **Ningún "Metro" queda:** `grep -rni "metro\|estaci" public app` y en la app, sin resultados (salvo comentarios de
   código viejos, que también se ajustan).
5. **Revisiones:** `/security-review` y `/code-review` sobre todo el cambio.
6. **En vivo**, tras publicar con permiso: páginas sin errores, la descripción nueva y `version.json` 3.3.0. Las pruebas con
   sesión las hace el usuario (Turnstile).
