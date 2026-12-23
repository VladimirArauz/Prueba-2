# Prompts: pedidos por etapas en Necutools y entrega acordada con el vendedor

- **Plan:** `plans/planes/2026-12-21-pedidos-por-etapas-y-entrega-acordada.md`
- **Fecha:** 2026-12-21


Cada uno empieza igual:

> Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y `plans/planes/2026-12-21-pedidos-por-etapas-y-entrega-acordada.md`. Haz solo
> este prompt. Si algo choca con las reglas, pregúntame antes.
> **Seguridad:** al terminar, revisa lo que hiciste contra la sección 10 del plan, agrega a `scripts/seguridad/ataques.js`
> los casos de las rutas que tocaste y dime el resultado.
> **Pruebas:** en mi teléfono conectado por USB, nunca en el emulador. Si no aparece en `adb devices`, avísame y espera.

## Prompt 1: base de datos
1. Agrega la sección 7 a `db/mariadb/schema.sql`, idempotente y con comentario de fecha y plan.
2. Respalda la base local y corre la parte nueva dos veces. Los conteos de clientes, productos y pedidos deben quedar igual
   antes y después. No toques IONOS.

## Prompt 2: servidor del avance y las pestañas
1. Crea `PUT /api/admin/pedidos/:id/avance` y `POST /preparando` (sección 8). Actualiza `avance_en` en cada cambio de avance
   y de estado. Si todo queda listo, `avisar_cliente(id, 'listo')`, una sola vez.
2. Cambia `guardar_lineas()` para conservar el avance al editar (sección 1).
3. Agrega a `GET /api/admin/pedidos` el filtro `etapa`, los contadores, `atrasado_dias`, el orden por pestaña y los campos
   por artículo. Conserva `estado` para las apps viejas.
4. "Cancelar los pendientes de más de 7 días" no toca pedidos con algo empezado. El contador del menú suma Nuevos y En
   preparación. La gráfica del resumen usa las pestañas.

## Prompt 3: servidor de archivar, Por conseguir y cliente
1. Crea `archivar` y `desarchivar` con las reglas de la sección 3. Al reabrir o regresar a en proceso se quita
   `archivado_en`.
2. Crea `GET /api/admin/pedidos/por-conseguir` (sección 4).
3. Agrega `listo` a `GET /api/clientes/pedidos` y ajusta el texto del aviso 'listo' de `app/notificaciones.php` para que
   sirva a todos los pedidos.
4. Prueba cada ruta con `curl` en localhost: permisos, rangos y el alcance de un encargado.

## Prompt 4: Necutools en la web
1. Pestañas con contador en lugar de los filtros de estado (sección 2), en tarjetas que se lean a 360 px. Un solo botón
   principal por pedido. Revisa `aria-pressed`, el foco y los `data-action`.
2. Avance por artículo: "Empecé", "Ya lo tengo", "Tengo __ de N" (con `label`) y "Deshacer". Arriba del pedido, "Todo el
   pedido está listo". En los paquetes, "Empecé mi parte" y "Mi parte está lista" por tienda.
3. "Lleva N días sin avanzar". "Quitar de mi lista" y "Regresar a mi lista". "Entregado y pagado" en lugar de "Pagado".
4. "Por conseguir" con su tabla y su filtro de tienda. Estado vacío: "No te falta nada por conseguir".
5. Pruébalo en el Chrome del teléfono con el caso de Vladimir, y el ancho 1280 en la computadora.

## Prompt 5: web del cliente y entrega acordada
1. Mis pedidos: el paso "Listo para entregar" y "Entregado y pagado".
2. Cambia todos los textos de la sección 6 y sube `OG_VERSION`. Busca "Metro", "estación" y "líneas" en `public/` y
   `app/`.
3. Revisa 360 y 1280, sin scroll horizontal ni errores en la consola.

## Prompt 6: app, Necutools
Usa las skills `android-ux` y `ar-compose-ui`. Compila con `JAVA_HOME=/opt/android-studio/jbr`.
1. Lo del prompt 4 en `NtPedidos.kt`: pestañas con contador, avance por artículo, archivar, atrasados y la pantalla "Por
   conseguir".
2. Sube a 3.3.0 (`versionCode` 21).

## Prompt 7: app, cliente y entrega acordada
1. La línea de tiempo de Mis pedidos con "Listo para entregar".
2. Los textos de la sección 6 en `Comunes.kt`, `App.kt`, `Producto.kt` e `Inicio.kt`.
3. Prueba los prompts 6 y 7 en el teléfono con la debug, también con letra al 200 %. Desinstálala al terminar.

## Prompt 8: pruebas finales
1. Completa la sección "AVA" de `ataques.js` (sección 11) y corre todo contra localhost. Borra después los datos de prueba.
2. Corre `/security-review` y `/code-review`. Corrige y repite las pruebas afectadas. No se publica con una falla de
   seguridad abierta.

## Prompt 9: publicar
**Pídeme permiso antes de tocar IONOS y antes del commit y el push.**
1. Genera el APK firmado 3.3.0. Cópialo a `~/Escritorio/Aplicaciones Móviles/Necutla/Android/` y actualiza el `README.md` de
   esa carpeta, `public/app/necutla-android.apk` y `version.json`.
2. IONOS:
   - respalda archivos y base, con permisos 600;
   - comprueba que los archivos de allá sean iguales al último commit;
   - corre **solo la parte nueva** del esquema, dos veces;
   - sube los archivos y compara el SHA-256.
3. Comprueba en vivo: las páginas, el pie nuevo, la descripción sin el Metro, que las rutas nuevas den 401 sin sesión y
   `version.json`.
4. Cambia el estado del plan, actualiza `plans/MEMORIA.md` y haz commit y push de la web. El commit de la app es solo local.
