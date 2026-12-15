# Las direcciones de tiendas y productos que ya no existen no abren nada

- **Fecha:** 2026-12-14
- **Estado:** aplicado (subido a IONOS el 2026-12-15)
- **Prompts:** `plans/prompts/2026-12-14-direcciones-de-tiendas-borradas.md`
- **Alcance:** páginas `/t/<slug>` y `/p/<id>` del servidor, `404.html` y `ataques.js`. La app no cambia.

## Contexto
Al usuario le dijeron que alguien entró a la sección de "Goat Brothers", que ya no existe. Lo que se comprobó en vivo:
- La tienda (id 1) se borró el 2026-11-28 a las 02:19:56 (bitácora, hora UTC). No queda en la base, la API, las fotos ni el sitemap.
- Sus direcciones (`/t/goat-brothers`, `/t/goatbrother` y parecidas) respondían 404, pero con la plantilla de la página
  de tienda: barra, título "Tienda | Necutla" y "Cargando tienda" hasta que el JavaScript decía "Tienda no encontrada".
- Esa página cargaba la medición, así que cada visita a una dirección vieja se contaba como visita.
- Sin confirmar: qué vio exactamente la persona y cuándo. Las visitas de antes del 28 de noviembre siguen en el historial
  de Analytics. Analytics solo registra visitas: no guarda páginas ni las mantiene abiertas. No se pudo revisar Analytics
  porque la extensión de Claude tiene bloqueado ese sitio.

## Cambios
1. `app/paginas.php`: `pagina_no_existe()`. Tienda o producto borrado, oculto o inexistente recibe la página 404 con su
   mensaje ("Esta tienda no está en Necutla"), escrita desde el servidor, con estado 404 y `noindex`, sin la plantilla de
   tienda o producto, sin `og:url` y sin Web Analytics ni Tag Manager. El mensaje es igual en los tres casos.
2. `public/404.html`: la barra lateral ya no marca "Promociones" como la página actual.
3. `scripts/seguridad/ataques.js`: 6 pruebas "APA" con una tienda temporal visible, oculta y borrada (página, API, fotos,
   vista previa, listas, búsqueda, carrito, pedido y sitemap).
4. Regla permanente en `plans/MEMORIA.md`: nada apagado se alcanza, y todo plan lo comprueba.

## Verificación
`ataques.js` completo en local; Chrome a 1280 y 360. Al subir: `/t/goat-brothers` en 404 con la página nueva y sin
`cloudflareinsights` ni `etiquetas.js`; las 4 tiendas y la portada en 200 y con su medición.
