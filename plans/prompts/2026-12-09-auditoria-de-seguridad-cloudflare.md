# Prompts: auditoría de seguridad con la skill de Cloudflare

Plan: `plans/planes/2026-12-09-auditoria-de-seguridad-cloudflare.md`. En orden. Cada prompt empieza igual:
"Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan."

## Prompt 0: preparación
Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan. Comprueba que `node --version` sea 18 o más nuevo (lo instala
el usuario con `sudo apt install nodejs`). Clona `https://github.com/cloudflare/security-audit-skill` en
`~/src/security-audit-skill`, anota el commit, copia `skills/security-audit` con `cp -rL` a
`~/.claude/skills/security-audit` y corre sus pruebas (`node --test` sobre los `*.test.cjs`). Si algo falla, para y avisa.

## Prompt 1: modelo de amenazas
Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan. Escribe `.security/threat-model.md` con el formato de
`THREAT-MODEL.md` de la skill: principales (visitante, cliente, encargado de tienda, dueño, IONOS), activos
(cuentas, sesiones, pedidos, datos personales, fotos, `app/config.php`, llaves FCM y VAPID), invariantes
(encargado solo en su tienda, precios del servidor, `requiere_admin()` en todo cambio, SQL con parámetros, CSP
sin código en línea, subidas validadas) y fuera de alcance (`plans/`, `recursos/`, `public/vendor/`). Muéstralo al usuario.

## Prompt 2: auditoría completa de la web, corrida 1
Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan. Sigue "Quick start" e "In an agent session" de
`UNIT-REVIEW.md` con `OUT=~/auditorias-seguridad/necutla/run-1` y `--exclude plans --exclude recursos
--exclude public/vendor`: advise, plan, un subagente de solo lectura por paquete (grupos de 10, autoprueba de
`DELEGATION.md` antes), merge, segunda revisión, pasada entre unidades y las pasadas que liste advise (OSV
aprobado por el usuario), y `final-report.cjs`. Los informes nunca van a git ni al chat.

## Prompt 3: corrida 2 y app
Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan. Repite el prompt 2 en `run-2` y únelos con
`final-report.cjs --out run-1 --also run-2 --repo .`. Haz lo mismo (2 corridas) con
`~/AndroidStudioProjects/NecutlaMovil` en `~/auditorias-seguridad/necutla-movil/`. Dale al usuario el conteo por severidad.

## Prompt 4: arreglos de la web
Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan. Arregla de crítico a bajo los `confirmed`, luego los
`unclear` de severidad media o más que se confirmen en el código, y contesta las preguntas para los dueños.
Reutiliza `requiere_admin()`, `requiere_comprador()`, `escapeHTML`, `q()` con `?`, `dato_invalido()` y
`limites`. Cada arreglo lleva una prueba `CF…` en `scripts/seguridad/ataques.js`. Cambios de base solo
idempotentes en `db/mariadb/schema.sql`. Lo que cambie lo que ve el estudiante se pregunta antes.

## Prompt 5: pruebas, más de una vez
Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan. Corre `ataques.js` completo dos veces contra
http://localhost:8081 y limpia por `creado_en` lo que deje. Recorre en Chrome a 1280 y 360 portada, tienda,
producto, carrito, pedido (sin mandar WhatsApp), Mi cuenta y Necutools con dueño y encargado temporales: sin
errores de consola ni CSP ni scroll horizontal. Luego auditoría incremental (`--baseline … --stale-only`) y
revisión de diff contra `cf7b981`; si sale algo de severidad media o más, arréglalo y repite (3 vueltas como máximo).

## Prompt 6: app 2.10.0 sin pruebas
Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan. Lleva a NecutlaMovil los arreglos que toquen la API y los
hallazgos propios de la app. `versionCode` 16, `versionName` 2.10.0, `./gradlew assembleRelease`, firma igual,
APK en `~/Escritorio/Versiones Necutla Movil/Android/` y en `public/app/` con `version.json`. Sin emulador ni
teléfono (decisión del usuario): anótalo como pendiente.

## Prompt 7: subir, commit y push
Lee `plans/CLAUDE.md`, `plans/MEMORIA.md` y el plan. Compara por SHA-256 el servidor contra `cf7b981`, respalda
en `~/necutla/respaldos/2026-12-09-auditoria/antes.tar` (600), corre en IONOS los cambios de base si hay, sube por
rsync y revisa en vivo (`curl`, pruebas `CF` que no dejan datos, Chrome a 1280 y 360). Commit y push de la web;
commit local de la app. Escribe `plans/auditorias/2026-12-09-auditoria-cloudflare.md` (solo lo arreglado y lo
pendiente sin detalles explotables), actualiza `MEMORIA.md` y el estado del plan.
