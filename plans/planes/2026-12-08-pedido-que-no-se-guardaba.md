# Pedido que no se guardaba en Necutools

- **Fecha:** 2026-12-08
- **Estado:** aplicado
- **Prompts:** `plans/prompts/2026-12-08-pedido-que-no-se-guardaba.md`
- **Alcance:** guardar el pedido (POST /api/pedidos) en la web y en la app de Android; app 2.9.1.

## Qué pasó
El 8 de diciembre a las 10:45 p.m., Navy (cliente 7 de IONOS) mandó por WhatsApp un pedido a Tecnología
(cubos de carga y carcasas, $180), pero no llegó a la tabla `pedidos` ni a Necutools. Su sesión sí se usó a esa
hora (04:45 UTC), pero `POST /api/pedidos` nunca llegó a PHP: no hay fila `pedidos` en `limites`.

## Causa
La web y la app abrían WhatsApp primero y después, en segundo plano, pedían el token de Turnstile antes de
guardar el pedido. En el celular, al abrir WhatsApp el navegador o la app quedan en segundo plano: Turnstile se
queda esperando (o muestra la casilla donde nadie la ve) y el pedido nunca se manda. Los errores que no eran
401 o 403 se callaban.

## Arreglo
1. Servidor (`app/pedidos.php`): el pedido ya no pide captcha. Sigue pidiendo cuenta (entrar pasa por
   Turnstile y por el código por correo) y conserva los límites (40 por hora por IP, por cuenta y en total).
   El campo `captcha` que mandan las apps viejas se ignora.
2. Web (`public/js/carrito.js`, `public/js/comun.js`, `public/carrito.html`): el pedido se manda antes de abrir
   WhatsApp y con `fetch` `keepalive`. Si falla, sale el error ("Tu mensaje de WhatsApp está listo, pero el
   pedido no se guardó en Necutla: …"). Se quitaron el recuadro del captcha y `captcha.js` del carrito.
3. App 2.9.1, `versionCode` 15 (`CarritoP.kt`): igual que la web, sin captcha y en un alcance que no se cancela
   al salir de la pantalla. Se avisa de cualquier error.
4. `scripts/seguridad/ataques.js`: `/api/pedidos` sale de las rutas con captcha.

## Qué falta
- Probar la app en el teléfono, con el pedido guardado antes de abrir WhatsApp.
- APK firmado 2.9.1, subir a IONOS (con permiso), probar en vivo, hacer commit y push.
- Recuperar el pedido de Navy: capturarlo a mano en la base, si el usuario lo pide.
