# Prompts: diseño sin cara de IA con la skill unslop

Van en orden. Cada uno empieza leyendo las reglas y el plan.

## Prompt 1: instalar unslop
Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y `plans/planes/2026-12-13-unslop-diseno-sin-cara-de-ia.md`.
1. Clona `https://github.com/heydamir/unslop` con `--depth 1` en `~/src/skills-terceros/unslop` y confirma que está en
   el commit `896748a`. Si el commit cambió, anota el nuevo y lee lo que cambió.
2. Lee `skills/unslop/scripts/snapshot.mjs`, `story.mjs` y `story-path.mjs` antes de copiar nada. Si alguno manda datos
   fuera, borra archivos o pide llaves, para y avisa al usuario.
3. Copia `skills/unslop` a `.claude/skills/unslop` en `~/Prueba-2`, `~/AndroidStudioProjects/NecutlaMovil` y `~/Perros`,
   sin quitar el crédito de la licencia CC BY 4.0.
4. Agrega `.claude/skills/unslop/` al `.git/info/exclude` de los 3 repositorios y confirma que `git status` no lo
   muestra.
5. No instales Playwright ni ffmpeg. Las capturas se toman con Chrome sin ventana por CDP, como en las pruebas de
   siempre. El video de "antes y después" queda fuera de este plan.
6. Anota en `plans/MEMORIA.md` (pendientes) dónde quedó la skill y cómo actualizarla.

## Prompt 2: auditoría y dirección (sin tocar código)
Lee `plans/CLAUDE.md`, `plans/MEMORIA.md`, el plan y `.claude/skills/unslop/SKILL.md` con sus `references/signs.md`,
`tokens.md` y `visuals.md`.
1. Con XAMPP en marcha, captura en local con Chrome sin ventana, a 1280 y 360, con las cookies ya decididas y bajando
   para que cargue todo:
   - la portada;
   - `/t/tecnologia`;
   - un producto con colores;
   - el carrito con 2 tiendas;
   - promociones;
   - Mi cuenta, con un cliente temporal.
   Mira cada captura.
2. Captura la app 3.0.1 en el teléfono del usuario: la debug contra el XAMPP, con Inicio, Tienda, Producto, Carrito y
   Mi cuenta. Al terminar, desinstala la debug, quita el `adb reverse` y regresa la letra a 1.0.
3. Recorre `signs.md` por página y escribe una línea por señal, con dónde vive (archivo y selector, o pantalla de la
   app). Revisa al menos estas, ya detectadas:
   - la franja de 4 tarjetas "icono + título + línea" de la portada;
   - el logo cortado ("Nec…") a 360;
   - "Permisos de Necutla" en la primera visita;
   - los espacios fuera de la escala de 4 en `style.css`;
   - los títulos en peso 800 y 700.
4. Decide el nivel, como dice la skill: mucha IA, poca IA o nada. Si es "poca", trabaja en modo pulido: se arregla solo
   lo que encontró la auditoría y la dirección sale de la marca actual.
5. Escribe las 5 líneas de dirección (producto, carácter, mundo, momentos, firma) a partir de Necutla: estudiantes,
   entregas en el Metro, señalética de ciudad. No uses "limpio", "moderno", "premium" ni "minimalista".
6. Guarda la auditoría y la dirección en `plans/auditorias/2026-12-13-unslop.md`.
7. Publica una página privada (artefacto) con:
   - la auditoría;
   - la dirección;
   - el antes y después de cada cambio que choque con `plans/CLAUDE.md`. Usa maquetas HTML con los tokens reales y
     capturas de hoy.
8. Pregunta al usuario con AskUserQuestion qué cambios entran, uno por choque: pesos de los títulos, radios, escala de
   espacios de 4, la franja de 4 tarjetas, cuándo sale "Permisos" y lo demás que salga. **Para aquí** hasta tener sus
   respuestas.
9. Anota sus decisiones en `plans/MEMORIA.md` y al final de `plans/auditorias/2026-12-13-unslop.md`.

## Prompt 3: reglas (solo si el usuario aprobó algún choque)
Lee `plans/CLAUDE.md`, el plan y `plans/auditorias/2026-12-13-unslop.md`.
1. Si el usuario aprobó algo que `plans/CLAUDE.md` prohíbe, pídele permiso explícito para editar ese archivo y espera su
   respuesta.
2. Con su permiso, cambia solo la sección 3 y solo lo aprobado: valores exactos, sin reescribir lo demás.
3. Lo no aprobado se queda en la auditoría como sugerencia. Si no aprobó ningún choque, salta este prompt.

## Prompt 4: espacios, color, iconos y detalles en la web (pasadas 1, 2, 3 y 7)
Lee `plans/CLAUDE.md`, el plan y la auditoría.
1. En `public/style.css`, agrega a `:root` una escala de espaciado de 4 px (`--e-1` 4 px, `--e-2` 8 px, `--e-3` 12 px…)
   y úsala en lugar de los valores sueltos.
   - No toques los altos mínimos de los botones: 44 y 36 px, o 48 y 44 a 640 px o menos.
   - Un valor impar se queda solo si centra algo exacto.
2. Tarjetas hermanas con el mismo relleno, y filas de una lista con el mismo alto y espacio. El espacio dentro de un
   grupo debe ser menor que el espacio entre grupos.
3. Iconos de un solo tamaño, en una columna, con el color del texto que acompañan. Quita los que no ayudan.
4. Radios anidados: el de adentro es el de afuera menos el relleno, nunca menos de 4. Usa los valores aprobados en el
   prompt 2.
5. Estados de hover y foco dentro de la paleta.
6. Ningún color nuevo, degradado ni sombra fuera de las excepciones ya autorizadas.
7. No cambies `id`, `data-action` ni clases que use el JS.
8. Revisa en local a 1280 y 360: sin scroll horizontal y con CLS menor a 0.05.

## Prompt 5: textos y tipografía (pasadas 4 y 5)
Lee `plans/CLAUDE.md`, el plan y la auditoría.
1. Revisa los textos de `public/*.html`, de `app/paginas.php` (lo que pinta el servidor) y de `public/js/*.js` de las
   páginas públicas.
   - Títulos que digan qué hace Necutla y para quién.
   - Sin puntos finales en botones, etiquetas ni subtítulos cortos, y sin signos de admiración.
   - Sin frases que servirían para cualquier otro producto.
   - No inventes datos, cifras ni promesas.
   - La misma acción se llama igual en todo el flujo.
2. Cifras y precios con `tabular-nums` y en un solo formato.
3. Tipografía según lo aprobado en el prompt 2: pesos, tamaños de la escala `--letra-*` y sin `letter-spacing`
   negativo en texto chico.
4. Si cambia un texto que también está en la app, anótalo para el prompt 7.

## Prompt 6: acomodo, visuales y movimiento (pasadas 6, 8 y 9)
Lee `plans/CLAUDE.md`, el plan y la auditoría.
1. **Portada** (`public/index.html`, `public/js/portada.js`, `app/paginas.php`): aplica a la franja de 4 tarjetas, al
   hero y al tablero lo que el usuario aprobó. El momento de la pantalla son los productos y sus fotos: todo lo demás
   va callado. Mismas secciones y en el mismo orden.
2. El logo de la barra completo a 360, sin "Nec…".
3. "Permisos de Necutla": aplica lo que decidió el usuario sin cambiar cómo se piden los permisos. Si cambia el momento
   en que aparece, comprueba que la suscripción sigue funcionando.
4. Quita el movimiento que se repite sin razón, menos las excepciones ya autorizadas en `plans/MEMORIA.md`: el letrero
   que gira, el carrusel, las ventanas de Mi cuenta y los esqueletos.
   - Usa una curva para lo que entra y respeta `prefers-reduced-motion`.
   - No animes ancho, alto, `top` ni `left`.
5. Aplica el mismo criterio en tienda, producto, carrito, promociones y Mi cuenta.
6. Revisa en local a 1280 y 360, con las capturas del prompt 2 al lado.

## Prompt 7: la app
Lee `plans/CLAUDE.md`, el plan y la auditoría.
1. Lleva lo aprobado a la app (`~/AndroidStudioProjects/NecutlaMovil`):
   - escala de espacios, radios y pesos en `ui/tema/Tema.kt`;
   - componentes en `ui/Comp.kt` y `ui/pantallas/Comunes.kt`;
   - las pantallas de `ui/pantallas/`.
2. Usa los mismos textos que la web, sin cambiar funciones, navegación ni datos.
3. Compila con `JAVA_HOME=/opt/android-studio/jbr ./gradlew compileDebugKotlin`.

## Prompt 8: revisar
Lee `plans/CLAUDE.md`, el plan y la auditoría.
1. Corre la checklist de `SKILL.md` y su prueba de plantilla: ¿si cambio "Necutla" por otro nombre, la pantalla sirve
   igual? Si sí, refuerza los textos y el detalle firma.
2. Marca cada señal de la auditoría como arreglada o como "sugerencia no aprobada". No debe quedar ninguna sin marcar.
3. **Web en local**, con Chrome sin ventana, a 1280 y 360, en las 6 páginas: sin scroll horizontal ni errores en la
   consola, CLS menor a 0.05, contraste AA y foco visible con el teclado.
4. **App en el teléfono del usuario:** la debug contra el XAMPP, letra al 100 % y 200 %, en Inicio, Tienda, Producto,
   Carrito y Mi cuenta. Al terminar, desinstala la debug, quita el `adb reverse` y regresa la letra a 1.0. Nunca uses el
   emulador.
5. **`ataques.js`**: córrelo solo si cambió algo del servidor, como `app/paginas.php`, y solo contra localhost. Luego
   borra sus datos por `creado_en` y confirma los conteos.
6. Borra los datos temporales de las pruebas.

## Prompt 9: publicar
Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan. Antes de subir a IONOS, pide permiso al usuario.
1. **App 3.1.0** (`versionCode` 19), con `assembleRelease`.
   - Comprueba que la firma sea `41:38:B7…7C:16:7D`.
   - Cópiala a `~/Escritorio/Versiones Necutla Movil/Android/Necutla-3.1.0.apk` y a `public/app/necutla-android.apk`.
   - Escribe `public/app/version.json` con el tamaño y el SHA-256.
2. **IONOS** (las credenciales van a variables con `sshpass -e` y nunca se imprimen):
   - compara por SHA-256 los archivos del servidor con el último commit;
   - respalda en `~/necutla/respaldos/2026-12-13-unslop/antes.tar` (600);
   - sube con rsync (644) y confirma que quedaron idénticos.
3. **En vivo:**
   - las rutas responden 200;
   - `version.json` dice 3.1.0 y el APK bajado completo tiene el mismo SHA-256;
   - Chrome a 1280 y 360 en las páginas públicas, sin errores ni scroll horizontal.
4. **Commit y push de la web**, que incluye el plan, los prompts, la auditoría y la memoria. Commit local de la app.
5. **`plans/MEMORIA.md`**: la tabla de planes, "Cambios hechos" y los pendientes, con el estado del plan en `aplicado`.
