# La nota del pedido es para el cliente

- **Fecha:** 2026-12-13
- **Estado:** aplicado
- **Prompts:** `plans/prompts/2026-12-13-nota-del-pedido-para-el-cliente.md`
- **Alcance:** API de Mis pedidos, Mi cuenta (web), Necutools (web y app), Mis pedidos de la app, `ataques.js`. App 3.0.1.

## Contexto
Necutools decía que la nota del pedido "solo la ven los vendedores", pero desde el plan de avisos (2026-11-22) al
cliente le llega un aviso con su texto. El usuario decidió (2026-12-13): **la nota es para el cliente** y se muestra
en Mis pedidos.

## Cambios
1. `app/clientes.php`: `GET /api/clientes/pedidos` devuelve `nota` (solo de los pedidos del propio cliente).
2. `public/js/cuenta.js` y `public/style.css`: la tarjeta de Mis pedidos muestra "Nota de la tienda: …" (texto escapado).
3. Necutools web (`public/js/necutools.js`) y app (`NtPedidos.kt`): el texto de la nota dice que el cliente la ve en
   Mis pedidos y le llega un aviso.
4. App (`CuentaP.kt`): Mis pedidos muestra la nota (también en los cancelados).
5. `scripts/seguridad/ataques.js`: la prueba `MPD` ahora exige que el cliente vea su nota y que no vea la de otro.
6. App 3.0.1 (`versionCode` 18), prueba en el teléfono, subida a IONOS con respaldo, commit y push, `MEMORIA.md`.

## Verificación
`ataques.js` completo en local; Chrome a 1280 y 360 con un cliente temporal (la nota se ve y no rompe el diseño);
la debug en el teléfono con un pedido con nota; en vivo, `version.json` 3.0.1 y páginas sin errores.
