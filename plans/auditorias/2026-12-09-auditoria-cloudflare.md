# Auditoría de seguridad con la skill de Cloudflare (2026-12-09 a 2026-12-12)

Plan: `plans/planes/2026-12-09-auditoria-de-seguridad-cloudflare.md`. Herramienta: `cloudflare/security-audit-skill`
(commit `b76cf16`), con revisores de solo lectura (`claude-opus-5-5`), segunda revisión independiente de cada
hallazgo y pasadas entre unidades, de ciclo de vida, de historia y de variantes. Los informes crudos están fuera de
git (`~/auditorias-seguridad/`, permisos 700) y no se suben: aquí solo va lo arreglado y lo que queda, sin detalles
que sirvan para atacar.

## Qué se corrió

- **Web (`~/Prueba-2`):** 2 auditorías completas contra `cf7b981`, unidas (40 hallazgos únicos: 5 medios y 35 bajos;
  ninguno crítico ni alto). Después, 2 vueltas de revisión del diff y 1 auditoría incremental de las unidades que
  cambiaron.
- **App (`~/AndroidStudioProjects/NecutlaMovil`):** 2 auditorías completas (7 hallazgos en total, 1 medio, y 4 más
  sobre los propios arreglos en la segunda).
- **Dependencias:** sin avisos (la web no usa Composer ni npm en producción).
- **Pruebas:** 7 pruebas nuevas `CFA` en `scripts/seguridad/ataques.js` (357 en total), 357 de 357 en cada corrida
  final en local. Recorrido sin ventana en Chrome a 1280 y 360 (8 páginas, Necutools con sus 10 paneles, Mi cuenta,
  salir sin red) en local y las 8 páginas en vivo, sin errores ni scroll horizontal.

## Lo que se arregló (web)

- **Sesiones:** cambiar la contraseña, restablecerla o activar los 2 pasos ahora invalida de verdad las sesiones de
  Necutools, también las que estaban a medio guardar o a medio entrar (versión de sesión en `admins`, como ya tenían
  los clientes). Un permiso de restablecer abierto deja de servir si la contraseña cambió antes de usarlo.
- **Avisos push:** al cambiar o restablecer la contraseña se olvidan los destinos de avisos de la cuenta; los
  navegadores y celulares con sesión válida los vuelven a registrar solos. El permiso de avisos dado sin sesión solo
  vale 30 minutos. Quitar avisos funciona aunque la sesión haya vencido (con la dirección exacta del destino).
  Cerrar sesión sin red ya no dice "Sesión cerrada".
- **Códigos por correo:** cada navegador tiene su propio código; el intento se cuenta antes de comparar; hay topes por
  correo de envíos por hora y de intentos por día; reenviar en restablecer responde siempre igual. El correo del
  registro ya no lleva el nombre que escribió quien lo pidió.
- **Bloqueos y límites:** el bloqueo por cuenta y el límite por IP cuentan el intento antes de revisar, en una sola
  consulta; los intentos durante un bloqueo no lo alargan. Las IPv6 se agrupan por /64 (y una IPv4 que llega como
  IPv6 se cuenta por su IPv4). Un usuario inexistente ya no comparte llave de bloqueo con una cuenta real.
- **Pedidos y stock:** el tope global de pedidos ya no lo agotan unas pocas cuentas (tope por cuenta); un encargado no
  mueve el stock de un producto que pasó a otra tienda. Topes por tienda: 500 productos, 50 subcategorías y 200
  ofertas.
- **Opiniones:** una opinión que la tienda ocultó sigue oculta si se borra y se publica otra vez; si la persona cambia
  el texto, la respuesta de la tienda se quita (contestaba otra cosa).
- **Fotos:** el limpiador de metadatos ahora corta todo lo que va después del fin de la imagen y solo conserva los
  trozos que pintan la imagen (PNG, WebP y GIF). Las fotos de promociones solo son públicas mientras están vigentes.
- **Secretos y archivos:** el servidor no arranca con el `secreto` de la plantilla; los códigos de respaldo de los 2
  pasos se guardan con HMAC (los viejos siguen sirviendo); la caché del token de Firebase vive en `app/.cache/` (700,
  archivo 600, sin seguir enlaces) y `crear-vapid.php` crea su archivo temporal con permisos 600 desde el inicio.
- **Mensajes de WhatsApp:** lo que escriben las tiendas (nombres de tienda, producto, paquete y oferta) va en una línea
  y sin `*` ni `_` en los pedidos y en las solicitudes de servicio.
- **Filtro de groserías:** normaliza Unicode (acentos sueltos, caracteres invisibles, letras de otros alfabetos y de
  ancho completo) sin tocar la ñ.

## Lo que se arregló (app 2.10.0, sin probar por decisión del usuario)

- Lo mismo de WhatsApp y el re-registro de avisos al abrir Mi cuenta o Necutools, al cambiar la contraseña y al activar
  los 2 pasos.
- Cerrar sesión o desactivar los avisos sin red ya no se da por hecho; solo un 401 cuenta como "ya no había sesión".
- La descarga de la actualización se corta si pasa del tamaño de `version.json`.
- La actividad principal lleva `taskAffinity` vacío.
- La clave de los 2 pasos y los códigos de respaldo se copian marcados como sensibles y se borran al minuto; el enlace
  `otpauth://` se abre con selector.
- Las fotos solo se piden a necutla.com.

## Lo que queda (aceptado a propósito)

- El bloqueo de 15 minutos por cuenta tras 10 intentos fallidos lo puede provocar cualquiera: es el diseño (protege
  contra adivinar contraseñas).
- Los topes de intentos del código por correo se pueden gastar para retrasar el restablecimiento de otra persona; hace
  falta repartirlo entre muchas conexiones, y quitarlos permitiría adivinar sin fin.
- El registro dice si un correo ya tiene cuenta (para que la persona sepa que debe entrar); el restablecimiento no lo
  dice.
- Los topes por tienda y el tope global de pedidos se cuentan sin transacción: varias peticiones a la vez pueden pasar
  por pocas unidades.
- Una suscripción de avisos puede pasar a otra cuenta solo con su dirección secreta, que nada expone.
- El filtro de groserías es una ayuda de moderación, no una barrera: siempre habrá formas de escribir alrededor.

## Pendientes

- Probar la app 2.10.0 en un teléfono (cerrar sesión, avisos, copiar la clave de los 2 pasos y actualizar).
- Tlapi: su corrida 2 y sus arreglos los hace su propia sesión (`~/Perros/plans/auditorias/`).
