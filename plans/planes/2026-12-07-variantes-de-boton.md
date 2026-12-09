# Plan: variantes de botón, segunda pasada (reel DfDuWCKsfqm) y plan de Tlapi

- **Fecha:** 2026-12-07
- **Estado:** aplicado
- **Prompts:** `plans/prompts/2026-12-07-variantes-de-boton.md`
- **Alcance:**
  - Web: `public/style.css`, `public/js/comun.js`, `public/js/producto.js` y `README.md`.
  - App: 2.9.0 (`ui/Comp.kt`, `ui/tema/Tema.kt`, `pantallas/Producto.kt`, `Comunes.kt`, `Buscar.kt` y `CarritoP.kt`).
  - Sin cambios en la API ni en la base.
  - Además, el plan de Tlapi: `~/Perros/plans/planes/2026-12-07-tecnicas-de-reels-de-necutla.md`. Lo
    ejecuta la sesión abierta en `~/Perros`, coordinada con esta.

## Contexto
El usuario pasó el reel DfDuWCKsfqm (@jiron.design: "las variantes de un botón y cómo usarlas. Cada variante
tiene un propósito"). Solo se leyó el texto, no el video.

Ese reel ya se había aplicado el 2026-10-29 (plan `2026-10-29-reels-esqueletos-botones-open-graph.md`). Esta es
una segunda pasada. La revisión encontró:
- `.danger` y `.wa` se veían igual en hover y al presionar, y `.ghost` no tenía presionado.
- `.secondary[aria-pressed="true"]:hover` le ganaba al deshabilitado.
- `.is-hecho` existía solo para WhatsApp.
- La app no coincidía con la web en varios puntos:
  - deshabilitado con borde `--linea` en lugar de `--texto-2`;
  - `BotonIcono` deshabilitado sin fondo gris;
  - sin color de presionado;
  - "Pedido abierto en WhatsApp" gris en lugar de blanco con verde.

El usuario también pidió un plan para Tlapi con todas las técnicas de los reels de Necutla.

## Web
- Propósito de cada variante:
  - en un comentario sobre `.btn` y en la tabla "Qué botón usar" del README;
  - `<a>` sirve para navegar y `<button>` para hacer algo.
- Presionado distinto del hover en todas las variantes, sin colores nuevos:
  - `.danger:active` y `.wa:active` llevan borde `--tinta`;
  - `.ghost:active` lleva fondo `--gis` y borde `--tinta`.
- El hover de "elegido" usa `:where()` para que el deshabilitado le gane siempre.
- `.is-hecho` general (fondo `--hoja`, borde y texto `--tinta`; en WhatsApp, verde):
  - `botonHechoUnRato()` pone "Agregado al carrito" durante 2 s sin deshabilitar el botón;
  - la barra pegada no copia el estado.
- Auditoría con un script:
  - las 6 páginas públicas a 1280 y 360;
  - los 10 paneles de Necutools con un dueño temporal;
  - resultado: ningún grupo con 2 amarillos, ningún botón de icono sin nombre y ningún destructivo sin
    `.danger` (solo hubo un falso positivo: los dos formularios de Mi cuenta).
- Se quedan como están el escalón al pasar el mouse (excepción del 2026-10-20) y el ocupado sin spinner.
- "Guardado" momentáneo en Necutools: no se hizo. Los formularios ya avisan con un toast y vuelven a su estado.

## App 2.9.0
- `Boton` y `BotonIcono`:
  - un color de presionado por variante (`collectIsPressedAsState`), con `--senal-active` y `--wa-oscuro`
    (derivados que ya existen en `style.css`);
  - deshabilitado como en la web;
  - parámetro `hecho`.
- `rememberHechoUnRato()` en los 4 botones de agregar.
- "Pedido abierto en WhatsApp" en estado hecho.
- `versionCode` 14.
- Pruebas en el teléfono conectado, con la debug, y desinstalación al terminar.

## Tlapi
- Plan y prompts (del 1 al 10) en `~/Perros/plans/`.
- Se trae todo lo de los reels de Necutla que Tlapi aún no tenía.
- No se traen:
  - el aviso de cookies (Tlapi no tiene analítica);
  - las excepciones de movimiento de un solo plan;
  - la app (no está programada).
- `perros-19` reporta cada prompt y `prueba-2-76` lo revisa con `git diff`.
