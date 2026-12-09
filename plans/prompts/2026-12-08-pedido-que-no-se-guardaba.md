# Prompts: pedido que no se guardaba

## Prompt 1 (terminar y subir)
Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y `plans/planes/2026-12-08-pedido-que-no-se-guardaba.md`. El código
de la web y de la app ya está cambiado y la web ya se probó en local. Falta lo siguiente:
1. Probar la app debug en el teléfono del usuario contra el XAMPP:
   - Compilar e instalar la debug (`-PsitioDebug=http://127.0.0.1:8081`) y correr `adb reverse tcp:8081 tcp:8081`.
     Si se reinicia el servidor de adb, el `adb reverse` se pierde: hay que volver a correrlo.
   - Usar un cliente temporal y el producto 45 (con stock).
   - Tocar "Enviar pedido por WhatsApp" y revisar que el pedido quede en la base.
   - Al terminar, desinstalar la debug, quitar el reverse y dejar la letra en 1.0.
2. Compilar el release 2.9.1 con la misma firma y copiarlo a `~/Escritorio/Versiones Necutla Movil/Android/` y
   a `public/app/`, junto con `version.json`.
3. Pedir permiso para subir a IONOS. Con permiso:
   - Subir `app/pedidos.php`, `public/js/carrito.js`, `public/js/comun.js`, `public/carrito.html` y `public/app/*`.
   - Probar en vivo.
   - Hacer commit y push.
4. Preguntar si se recupera el pedido de Navy en la base.
