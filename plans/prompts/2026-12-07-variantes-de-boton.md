# Prompts: variantes de botón, segunda pasada

## Prompt 1: web
Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan `2026-12-07-variantes-de-boton.md`. Haz lo de la sección "Web":
- el propósito de cada variante en `style.css` y en el README;
- el presionado distinto del hover;
- el deshabilitado que gana a `aria-pressed`;
- `.is-hecho` general y `botonHechoUnRato()` en "Agregar al carrito";
- la auditoría de todos los botones, en las páginas públicas y en Necutools.

## Prompt 2: pruebas web en local
Lee `plans/CLAUDE.md` y el plan.
- Con Playwright a 1280, a 360 táctil y con movimiento reducido, revisa en cada variante estos estados:
  normal, hover, presionado, foco, deshabilitado, elegido y deshabilitado, ocupado y hecho.
- Mide el contraste AA de cada estado.
- Comprueba "Agregado al carrito": vuelve a sumar y regresa a los 2 s.
- En las 6 páginas: sin scroll horizontal, con CLS menor a 0.02 y sin errores.

## Prompt 3: app 2.9.0
Lee `plans/CLAUDE.md` y el plan. Haz lo de la sección "App 2.9.0".
- Prueba en el teléfono conectado: instala la debug contra el XAMPP con `adb reverse` y revisa con la letra al
  100 % y al 200 %.
- Al terminar: desinstala la debug, quita el reverse y regresa la letra a 1.0.
- Copia el APK firmado a `~/Escritorio/Versiones Necutla Movil/Android/` y a `public/app/`, y actualiza
  `version.json`.

## Prompt 4: subir a IONOS (solo con permiso del usuario)
1. Compara el SHA-256 de los archivos del servidor con el último commit.
2. Haz el respaldo en `~/necutla/respaldos/2026-12-07-botones/antes.tar`.
3. Sube con rsync.
4. Revisa en vivo, sin crear datos.
