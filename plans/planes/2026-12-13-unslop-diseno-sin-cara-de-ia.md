# Diseño sin cara de IA con la skill unslop (web pública y app)

- **Fecha:** 2026-12-13
- **Estado:** aplicado
- **Prompts:** `plans/prompts/2026-12-13-unslop-diseno-sin-cara-de-ia.md`
- **Alcance:** web pública (portada, tienda, producto, carrito, promociones, Mi cuenta) y app de Android. Necutools queda fuera.

## Contexto
- El usuario vio el reel Dg5Tt8hOOhC (@lumiereautomata). Promete que una skill hace que una página "no se note hecha
  con IA". La skill es **unslop**: `heydamir/unslop`, commit `896748a`, unas 30 000 estrellas, licencia CC BY 4.0.
- Ya se leyeron su `SKILL.md`, `signs.md` y `tokens.md`. El método:
  1. auditoría de "señales de IA";
  2. una dirección de diseño de 5 líneas (producto, carácter, mundo, momentos, firma), que se aprueba antes de tocar nada;
  3. 9 pasadas en orden: espacios, color, iconos, textos, tipografía, acomodo, detalles, visuales y movimiento;
  4. una checklist final, que incluye la prueba de "¿si le cambio el nombre, la pantalla serviría para otro producto?".
- **Estado actual.** `plans/CLAUDE.md` ya prohíbe casi todas las señales: en `style.css` hay 0 degradados, 0 mayúsculas,
  0 `transition: all` y ningún emoji. Por eso lo esperable es el modo "poca IA" de la skill: pulir lo que encuentre la
  auditoría y respetar la marca, sin inventar una nueva.
- **Lo que ya se ve en vivo (captura del 2026-12-13):**
  - la franja de 4 tarjetas "icono + título en negrita + una línea" bajo el hero de la portada (es una señal de la lista);
  - a 360 el logo de la barra se corta en "Nec…";
  - "Permisos de Necutla" sale en la primera visita;
  - en `style.css` hay espacios fuera de la escala de 4: 6, 10, 14, 18 y 22 px se usan decenas de veces;
  - los títulos van en peso 800 y 700. La skill pide de 400 a 600, pero `plans/CLAUDE.md` exige esos pesos.
- **Decisiones del usuario (2026-12-13):**
  - instalar unslop fuera de git, en Necutla, NecutlaMovil y Tlapi;
  - cuando unslop choque con `plans/CLAUDE.md`, se le propone al usuario con antes y después, y solo entra lo que apruebe
    (si aprueba algo prohibido, se actualiza `plans/CLAUDE.md` con su permiso);
  - alcance: la web pública (portada, tienda, producto, carrito, promociones, Mi cuenta) y la app. Necutools queda fuera.

## Reglas que no cambian
- Ninguna función, dato, sección ni orden de secciones cambia: solo el diseño, sin tocar la lógica del carrito, la API,
  WhatsApp ni los `id` y `data-action`.
- Se mantienen la marca, el logo, el nombre y los 9 colores. La skill no deja inventar decoración ni seguir modas
  (vidrio, grano, neón, bento).
- Se conserva el crédito de unslop (CC BY 4.0) en la copia instalada.
- No se instala Playwright: las capturas se toman con el Chrome sin ventana que ya se usa, por CDP.
- Cada cambio de la web va también a la app, con un APK nuevo.

## Prompts (en orden)
1. **Instalar unslop.**
   - Clonar `heydamir/unslop` en `~/src/skills-terceros/unslop` y fijarlo en el commit `896748a`.
   - Releer sus 3 scripts antes de copiar. Si alguno manda datos fuera o borra archivos, parar y avisar.
   - Copiar `skills/unslop` a `.claude/skills/unslop` de `~/Prueba-2`, `~/AndroidStudioProjects/NecutlaMovil` y `~/Perros`.
   - Agregarlo a `.git/info/exclude` en los 3.
   - Comprobar que aparece en la lista de skills de una sesión nueva.
2. **Auditoría y dirección, sin tocar código.**
   - Correr la skill en local sobre las 6 páginas públicas, a 1280 y 360, con la letra normal, más la app en el teléfono.
   - Hacer la lista de señales de `signs.md` por página, con dónde vive cada una, y decidir el nivel (mucha, poca o nada de IA).
   - Escribir las 5 líneas de dirección a partir de Necutla (estudiantes, Metro, letreros de ciudad), sin palabras como
     "limpio" o "moderno".
   - Guardar todo en `plans/auditorias/2026-12-13-unslop.md`.
   - Publicar una página privada con la auditoría, la dirección y el antes y después de cada cambio que choque con
     `plans/CLAUDE.md`: pesos de los títulos, radios, espacios en múltiplos de 4, la franja de 4 tarjetas, cuándo sale
     "Permisos".
   - Preguntar con AskUserQuestion y **parar** hasta tener sus respuestas.
3. **Reglas (solo si el usuario aprobó algún choque).** Pedirle permiso explícito para editar `plans/CLAUDE.md`
   (sección 3) y anotar ahí solo lo aprobado. Lo no aprobado queda en el reporte como sugerencia.
4. **Pasadas 1, 2, 3 y 7 en la web** (espacios, color, iconos y detalles), en `public/style.css`:
   - llevar los espacios a la escala de 4 donde no rompa el alto mínimo de botones (44, 48 o 36 px);
   - el mismo relleno para tarjetas hermanas;
   - iconos de un solo tamaño y en columna;
   - radios anidados que sumen bien;
   - estados de hover y foco dentro de la paleta.
   Todo por variables nuevas de espaciado (`--e-1`…), sin valores sueltos.
5. **Pasadas 4 y 5: textos y tipografía.**
   - Revisar `public/*.html`, `app/paginas.php` (lo que pinta el servidor) y los textos de `public/js/*.js`: sin puntos
     finales en botones ni etiquetas, sin frases que servirían para otro producto, cifras con `tabular-nums` y en un
     solo formato.
   - Tipografía según lo aprobado en el prompt 2.
   - No inventar datos ni promesas.
6. **Pasadas 6, 8 y 9: acomodo, visuales y movimiento.**
   - Portada: la franja de 4 tarjetas, el hero y el tablero, según la dirección; el "momento" de la pantalla son los
     productos y sus fotos.
   - El logo a 360 sin cortarse.
   - Quitar el movimiento que se repite sin razón, menos las excepciones que el usuario ya autorizó.
   - Una sola curva de movimiento, y `prefers-reduced-motion` respetado.
   - Tienda, producto, carrito, promociones y Mi cuenta con el mismo criterio.
7. **La app.** Llevar lo aprobado a la app:
   - `ui/tema/Tema.kt` (espacios, radios, pesos), `ui/Comp.kt` y las pantallas de `ui/pantallas/`;
   - los mismos textos que la web;
   - sin cambiar funciones.
8. **Revisar.**
   - Correr la checklist de unslop y la prueba de la plantilla, y comparar con la auditoría hasta que no quede nada.
   - Web en local con Chrome sin ventana, a 1280 y 360: sin scroll horizontal ni errores, CLS menor a 0.05, contraste AA
     y foco visible.
   - App en el teléfono del usuario: la debug contra el XAMPP, letra al 100 % y 200 %; al final se desinstala, se quita
     el `adb reverse` y la letra vuelve a 1.0.
   - `ataques.js` solo si cambió algo del servidor (`app/paginas.php`), y después se borran sus datos.
9. **Publicar (pide permiso del usuario en su momento).**
   - App 3.1.0 (`versionCode` 19), con la firma de siempre, en `~/Escritorio/Versiones Necutla Movil/Android/` y en
     `public/app/` con `version.json`.
   - Subida a IONOS: comparar por SHA-256 con el último commit, respaldar en
     `~/necutla/respaldos/2026-12-13-unslop/antes.tar` (600) y subir.
   - Revisión en vivo.
   - Commit y push de la web; commit local de la app.
   - `plans/MEMORIA.md` al día y estado del plan en `aplicado`.

## Archivos principales
`public/style.css`, `public/index.html`, `public/js/portada.js`, `app/paginas.php`, las demás páginas públicas y sus JS,
y en la app `ui/tema/Tema.kt`, `ui/Comp.kt` y `ui/pantallas/*.kt`. Se reutilizan los tokens de `:root` en `style.css` y
`N`/`Letra` en `Tema.kt`.

## Verificación
- La auditoría del prompt 2 queda con cada señal marcada como arreglada o como sugerencia no aprobada.
- Chrome en local y en vivo, a 1280 y 360, sin errores ni scroll horizontal, con CLS menor a 0.05 y contraste AA.
- La app probada en el teléfono del usuario.
- En vivo, `version.json` en 3.1.0 y el SHA-256 del APK igual al compilado.
