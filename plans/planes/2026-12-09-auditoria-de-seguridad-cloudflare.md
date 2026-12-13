# Auditoría de seguridad con la skill de Cloudflare (Necutla web y app, y Tlapi)

- **Fecha:** 2026-12-09
- **Estado:** aplicado
- **Prompts:** `plans/prompts/2026-12-09-auditoria-de-seguridad-cloudflare.md`
- **Alcance:** auditoría completa, dos veces, de `~/Prueba-2` y de `~/AndroidStudioProjects/NecutlaMovil` con
  `cloudflare/security-audit-skill` (commit `b76cf16`); arreglos con pruebas `CF` en `ataques.js`; app 2.10.0
  sin probar (decisión del usuario); subida a IONOS, commit y push. Tlapi va en su propio plan
  (`~/Perros/plans/planes/2026-12-09-auditoria-de-seguridad-cloudflare.md`), que ejecuta `perros-de`.

## Contexto
El reel DgtRDaWRGrj (ricardo_cabascango, "Este repo pone a un equipo de agentes de IA a buscar huecos de
seguridad en tu app") recomienda `cloudflare/security-audit-skill` (MIT, activo, probado con Claude Code y
`claude-opus-5-5`). Es una skill que:
- divide el repositorio en unidades;
- pone un revisor de solo lectura por unidad;
- hace una segunda revisión independiente de cada hallazgo;
- después corre pasadas entre unidades, de dependencias (OSV), de ciclo de vida, de puntos de entrada y de variantes;
- deja `FINAL-REPORT.md` y `baseline.json`.

La propia skill pide correrla más de una vez, porque una sola corrida encuentra cerca de la mitad.

El usuario pide:
- aplicarla a Necutla y a Tlapi;
- correr las pruebas más de una vez;
- cerrar los huecos de la mejor forma;
- llevar los arreglos a la app de Android, pero **sin probarla**: no hay teléfono y el emulador apaga la compu.

Todo lo demás sí se prueba. Al terminar se sube todo a IONOS.

Decisiones del usuario (2026-12-09):
- Node lo instala el usuario con `sudo apt install nodejs`. Esta máquina no tiene Node; con eso también corre `ataques.js`.
- Tlapi lo ejecuta `perros-de` con su propio plan y prompts, y yo reviso cada paso.
- El paso de dependencias sí se corre: solo manda a OSV.dev nombres y versiones de librerías públicas.
- Al terminar se sube todo a IONOS (Necutla, la app 2.10.0 y Tlapi), con respaldo y revisión en vivo, y se hace commit y push.

## Entregables
- **Necutla:**
  - `plans/planes/2026-12-09-auditoria-de-seguridad-cloudflare.md`, con sus prompts del mismo nombre en `plans/prompts/`.
  - Arreglos en `app/` y `public/`, pruebas nuevas en `scripts/seguridad/ataques.js`.
  - App 2.10.0 (`versionCode` 16) compilada sin pruebas.
  - `.security/threat-model.md` y `plans/MEMORIA.md` actualizada.
- **Tlapi:** `~/Perros/plans/planes/2026-12-09-auditoria-de-seguridad-cloudflare.md` con sus prompts, y el resumen de
  hallazgos en `~/Perros/plans/auditorias/2026-12-09-auditoria-cloudflare.md` (lo pide su regla 9).
- **Informes crudos de la auditoría:** fuera de git, en `~/auditorias-seguridad/<proyecto>/run-N/`. Listan
  huecos sin arreglar: no van a git ni al chat. En git solo va el resumen, una vez arreglado.

## Prompts de Necutla (en orden; cada uno pide leer `plans/CLAUDE.md`, `MEMORIA.md` y el plan)

### 0. Preparación
- El usuario corre `sudo apt install nodejs`. Compruebo que `node --version` sea 18 o más nuevo.
- Clono `https://github.com/cloudflare/security-audit-skill` en `~/src/security-audit-skill` y anoto el commit.
- Copio `skills/security-audit` con `cp -rL` a `~/.claude/skills/security-audit`.
- Corro las pruebas de la skill (`node --test` de sus `*.test.cjs`) para confirmar que funciona con esta versión de Node.

### 1. Modelo de amenazas
`.security/threat-model.md` con el formato de `THREAT-MODEL.md` de la skill. Contenido:
- **Principales:** visitante, cliente con cuenta, encargado de una tienda, dueño, y el servidor con IONOS.
- **Activos:** cuentas, sesiones, pedidos, teléfonos y correos, fotos, `config.php`, llaves FCM y VAPID.
- **Invariantes:**
  - un encargado solo toca su tienda;
  - los precios los pone el servidor;
  - todo cambio pasa por `requiere_admin()`;
  - el SQL va con parámetros;
  - la CSP sin código en línea;
  - archivos subidos validados.
- **Fuera de alcance:** `plans/`, `recursos/`, `public/vendor/`.

El dueño soy yo con el usuario. Se le muestra antes de usarlo.

### 2. Auditoría completa de la web, corrida 1
Se siguen el Quick start y "In an agent session" de `UNIT-REVIEW.md`.
1. `advise.cjs --repo ~/Prueba-2`, con `--exclude plans --exclude recursos --exclude public/vendor`.
2. `plan-units.cjs`.
3. Un subagente de solo lectura por paquete, en grupos de 10 como máximo. Antes, la prueba propia de los
   límites que pide `DELEGATION.md` para Claude Code.
4. `merge-units.cjs`, segunda revisión, pasada entre unidades y las pasadas que liste `advise` (dependencias en OSV incluida).
5. `final-report.cjs`.

Salida en `~/auditorias-seguridad/necutla/run-1`.

### 3. Corrida 2 de la web y de la app (NecutlaMovil)
- Segunda auditoría completa de la web en `run-2`, unida a la primera con `final-report.cjs --out run-1 --also run-2`.
- Auditoría de `~/AndroidStudioProjects/NecutlaMovil` en `~/auditorias-seguridad/necutla-movil/run-1` y `run-2`.
  Cubre la clase DESKTOP-MOBILE, dependencias de Gradle y almacenamiento de la sesión.
- Le muestro al usuario el resumen: cuántos hallazgos hay por severidad y cuáles son condicionales.

### 4. Arreglos de la web
Orden de los arreglos:
1. Hallazgos `confirmed`, de crítico a bajo.
2. Los `unclear` de severidad media o más, que se comprueban en el código antes de tocarlos.
3. Las "preguntas para los dueños", que se contestan con lo que sé del proyecto (IONOS, `.htaccess`, `config.php`).

Cómo se arregla:
- Cada arreglo reutiliza lo que ya existe: `requiere_admin()`, `requiere_comprador()`, `exigir_captcha`,
  `escapeHTML`, `q()` con `?`, `dato_invalido()`, límites de `limites`.
- Cada arreglo lleva una prueba nueva en `ataques.js` con prefijo `CF`, que falla antes del arreglo y pasa después.
- Si un hallazgo pide un cambio de diseño o de comportamiento que vea el estudiante, se le pregunta al usuario.
- Se respetan las reglas de `plans/CLAUDE.md`: sin `style` ni `onclick` en línea, tokens de color, PDO con parámetros.
- Cambios de base solo idempotentes en `db/mariadb/schema.sql`, y nunca se borran datos.

### 5. Pruebas de la web, más de una vez
- `ataques.js` contra http://localhost:8081, dos corridas completas. Hoy no se puede porque no hay Node.
- Al terminar se limpia lo que dejen las pruebas, por `creado_en`, como el 2026-12-04.
- Recorrido en Chrome a 1280 y 360:
  - portada, tienda, producto, carrito y pedido (sin abrir WhatsApp de verdad);
  - Mi cuenta y Necutools con dueño y encargado temporales;
  - sin errores de consola ni de CSP, sin scroll horizontal.
- **Revisión de que no quedaron huecos:**
  - Auditoría incremental (`--baseline run-1/report/baseline.json --stale-only`) de lo que cambió.
  - Revisión de diff (`DIFF-REVIEW.md`) de los arreglos contra `cf7b981`.
  - Si salen hallazgos nuevos de severidad media o más, se arreglan y se repite. Máximo 3 vueltas; lo que
    quede se anota como pendiente.

### 6. App 2.10.0 sin pruebas
- Los arreglos que toquen la API o lo que la app manda se llevan a NecutlaMovil, más los hallazgos propios de la app.
- `versionCode` 16 y `versionName` 2.10.0.
- `./gradlew assembleRelease` debe compilar sin errores, y se comprueba que la firma sea la misma de siempre.
- El APK va a `~/Escritorio/Versiones Necutla Movil/Android/Necutla-2.10.0.apk` y a `public/app/` con su
  `version.json` (tamaño y SHA-256).
- **Sin emulador ni teléfono.** Se anota como pendiente que la 2.10.0 no se probó.

### 7. Subir a IONOS, commit y push
1. Se comparan por SHA-256 los archivos del servidor contra `cf7b981`.
2. Respaldo `~/necutla/respaldos/2026-12-09-auditoria/antes.tar` (permisos 600).
3. Si hay cambios de base, se corren en IONOS con respaldo previo.
4. Se sube por rsync.
5. Revisión en vivo:
   - `curl` a las rutas y las cabeceras;
   - las pruebas `CF` que no dejan datos (rechazos sin sesión o con datos malos), nunca `ataques.js` completo;
   - Chrome a 1280 y 360.
6. Commit y push de la web; la app, commit local.
7. Se actualizan `MEMORIA.md` y el estado del plan.
8. El resumen de lo arreglado va en `plans/auditorias/2026-12-09-auditoria-cloudflare.md`.

## Tlapi (lo ejecuta `perros-de`)
Escribo su plan y sus prompts con sus reglas y nombres de archivos.

Pasos:
1. **Preparación.** Usa la misma copia de la skill y el mismo Node.
2. **Modelo de amenazas.** `.security/threat-model.md` con estos actores: dueño, paseador, admin y anónimo.
   Activos: ubicación en vivo, PIN de entrega, INE y antecedentes en `almacen/`, pagos en efectivo y propinas.
3. **Auditoría.** Dos corridas completas, unidas.
4. **Arreglos.** Con pruebas en `scripts/seguridad/`, solo contra localhost:8082.
5. **Pruebas.** Dos corridas y recorrido en Chrome a 1280 y 360 con los 3 roles; los datos temporales se borran.
6. **Comprobación.** Auditoría incremental y revisión de diff, máximo 3 vueltas.
7. **Subida.** Subir a IONOS con respaldo, revisión en vivo, commit y push, y actualizar `MEMORIA.md`.

Le mando el plan a `perros-de` por SendMessage, con estas condiciones:
- me avisa al terminar cada prompt;
- no sube ni hace commit hasta que yo le dé paso;
- me pregunta si algo choca con su `CLAUDE.md`.

Reviso cada avance con `git -C ~/Perros diff` y una pasada propia en Chrome. Las dos partes no comparten
archivos y corren en paralelo.

## Verificación
- **Skill:** sus propias pruebas pasan, y `advise.cjs` y `plan-units.cjs` corren sin error.
- **Necutla web:**
  - `FINAL-REPORT.md` unido de 2 corridas, sin unidades "Not reviewed".
  - Cada hallazgo arreglado tiene su prueba `CF` en `ataques.js`.
  - `ataques.js` pasa completo 2 veces en local.
  - La auditoría incremental y la revisión de diff no dejan hallazgos nuevos de severidad media o más.
  - Chrome sin errores a 1280 y 360. En vivo, rutas en 200 y rechazos correctos.
- **App:** compila, firma igual y `version.json` con el SHA-256 correcto. Sin pruebas, por decisión del usuario.
- **Tlapi:** lo que reporte `perros-de`, comprobado por mí con `git diff` y Chrome en http://localhost:8082/.
- **Al final:** el usuario recibe el estado de los 3 (qué se encontró, qué se arregló, qué quedó pendiente),
  sin detalles de huecos que sigan abiertos en texto público.

## Costo y tiempo (según la skill)
- Una auditoría completa de un repositorio mediano tarda de 1 a 2.5 h. Aquí son 2 corridas por cada uno de los
  3 repositorios, más las vueltas de comprobación.
- Se usan muchos subagentes: uno por unidad y por paso.
- Antes de lanzar cada corrida le muestro al usuario lo que estima `advise.cjs`.
