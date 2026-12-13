# Threat model: Necutla
<!-- threat-model-format: 1 -->

## System
Necutla is a student marketplace directory: visitors browse stores ("stands") and products, build a cart in the
browser, and send each store's order by WhatsApp; the server also records the order. Necutools is the admin panel
for owners (`dueno`) and store managers (`encargado`). It runs as PHP 8.5 behind Apache on IONOS shared hosting
with MariaDB; only `public/` is served, and `public/api/index.php` loads `app/arranque.php` for every request.
An Android app (separate repository) uses the same JSON API. `plans/`, `recursos/`, `scripts/` and `db/` do not
ship to the web root; `public/vendor/` is third-party code.

Deployment facts: exposed to the internet at https://necutla.com, single tenant, no reverse proxy or WAF in front
(Cloudflare is used only for Turnstile and Web Analytics). `REMOTE_ADDR` is the client IP in production;
`confiar_x_forwarded_for` is off in production (assumed). `app/config.php` holds the DB password, the `secreto`
used for HMACs and TOTP encryption, SMTP, Turnstile and VAPID keys; `app/fcm-cuenta.json` holds a Firebase
service-account key. Both live outside `public/` and are not in git.

## Principals
- P1 Anonymous visitor: anyone on the internet. Controls: every request path, query, header, cookie and JSON body,
  cart contents in `localStorage`. Trusted for: reading public stores, products, promotions, reviews.
- P2 Customer (`cliente`): registered student with an email-code login. Controls: own profile fields, orders
  (store key and items), reviews, push subscriptions. Trusted for: their own account, orders and reviews only.
- P3 Store manager (`encargado`, `admins.rol` not `dueno`): Necutools user linked to stores through `admin_stands`.
  Controls: products, colors, photos, services, offers and orders of their stores. Trusted for: their stores only.
- P4 Owner (`dueno`): full Necutools admin, may have TOTP. Trusted for: everything in the application, not for
  the server or the database outside the application.
- P5 Operator: the people with IONOS SSH, phpMyAdmin and `app/config.php`. Fully trusted.

## Assets
- A1 Accounts and sessions: admin and customer passwords (bcrypt/argon), session tokens in `sesiones`, TOTP secrets.
- A2 Personal data: customer names, emails, phone numbers, ages, order history.
- A3 Orders and stock: order records, states, totals, stock counts that drive "Agotado".
- A4 Catalog integrity: prices, product text and images shown to every visitor; WhatsApp numbers of stores.
- A5 Secrets: `app/config.php`, `app/fcm-cuenta.json`, VAPID private key.
- A6 Push channels: stored Web Push and FCM destinations that can send notifications to customers and admins.

## Wanted
- W1 A customer or anonymous visitor reads or changes another customer's account, orders, reviews or push
  subscriptions. Where: S2, S3, S5. Why: personal data of students (assumed).
- W2 A store manager acts on a store, product, photo, order or admin that is not theirs, or reaches an owner-only
  action. Where: S4, S3. Why: stores are run by different students.
- W3 Authentication bypass or weakening: login, email code, password reset, TOTP, session fixation or reuse after
  logout or account deletion. Where: S2.
- W4 Stored or reflected XSS, HTML injection or CSP bypass in pages, Necutools, OG images or WhatsApp messages.
  Where: S1, S4, S6.
- W5 Price, total or stock manipulation through the cart, orders or promotions. Where: S3.
- W6 Upload of a file that is not a clean image, or path traversal or SSRF through images and push endpoints.
  Where: S4, S5.
- W7 Exposure of A5 secrets or of files outside `public/`. Where: S6.

## Not wanted
(empty in the first version)

## Validation
- V1 A finding names the request (method, path, body fields), the principal that sends it, and the handler path in
  `app/` to the operation, with the check that is missing or wrong.
- V2 Regression tests live in `scripts/seguridad/ataques.js` and run only against http://localhost:8081
  (`node scripts/seguridad/ataques.js`); never against necutla.com.

## Surfaces
### S1 Public pages and read API
- paths: `app/paginas.php`, `app/api.php`, `app/sitemap.php`, `app/og-imagen.php`, `app/ofertas.php`, `public/*.html`, `public/js/portada.js`, `public/js/tienda.js`, `public/js/producto.js`, `public/js/promociones.js`
- reached by: P1
- input: path segments `/t/<slug>`, `/p/<id>`, search terms, query strings, image ids
- invariants:
  - I1 Server-rendered pages escape data before printing it into HTML. Enforced: `app/paginas.php` `pagina_publica`.
  - I2 Only public, active products and stores are returned. Enforced: `app/api.php` `producto_publico`.
- sinks: HTML output, JSON-LD, OG image generation, SQL reads

### S2 Authentication and accounts
- paths: `app/auth.php`, `app/clientes.php`, `app/codigos.php`, `app/sesiones.php`, `app/totp.php`, `app/contrasenas.php`, `app/intentos.php`, `app/captcha.php`, `app/correo.php`, `public/js/cuenta.js`, `public/js/codigo.js`
- reached by: P1, P2, P3, P4
- input: usernames, emails, passwords, email codes, TOTP codes, Turnstile tokens, session cookie
- invariants:
  - I3 Every admin route calls `requiere_admin()` before it reads the body. Enforced: `app/auth.php` `requiere_admin`.
  - I4 Login and code attempts are rate limited and slowed per account. Enforced: `app/auth.php` `limitar_login`, `app/intentos.php` `exigir_no_frenada`.
  - I5 Email codes are stored hashed and expire. Enforced: `app/codigos.php` `hash_codigo`, `verificar_codigo`.
  - I6 TOTP secrets are stored encrypted with a key derived from `secreto`. Enforced: `app/totp.php` `totp_cifrar`.
- sinks: session creation, password change, account deletion, outgoing email

### S3 Cart, orders and reviews
- paths: `app/pedidos.php`, `app/resenas.php`, `public/js/carrito.js`
- reached by: P1, P2, P3, P4
- input: cart items (type, id, quantity, color), store key, order state changes, notes, review text and rating
- invariants:
  - I7 Prices and totals come from the database, never from the client. Enforced: `app/api.php` `calcular_carrito`.
  - I8 Creating an order needs a customer session. Enforced: `app/clientes.php` `requiere_comprador`.
  - I9 A manager only reads or changes orders of their stores. Enforced: `app/pedidos.php` `exigir_pedido_admin`, `en_alcance`.
  - I10 Reviews only target public products and pass the profanity filter. Enforced: `app/resenas.php` `exigir_producto_publico`, `app/groserias.php`.
- sinks: order rows, stock counters, push notifications

### S4 Necutools admin API and uploads
- paths: `app/admin.php`, `app/imagenes.php`, `app/validar.php`, `app/bitacora.php`, `public/js/necutools.js`, `public/js/graficas.js`, `public/necutools.html`
- reached by: P3, P4
- input: store, product, color, photo, offer, promotion and admin fields; images as data URLs
- invariants:
  - I11 A manager only edits stores in `admin_stands`. Enforced: `app/auth.php` `puede_editar_stand`, `app/admin.php` `exigir_stand`, `exigir_producto_admin`.
  - I12 Owner-only actions call `requiere_dueno()`. Enforced: `app/auth.php` `requiere_dueno`.
  - I13 Images are size-limited, type-checked and stripped of metadata. Enforced: `app/validar.php` `leer_imagen`, `app/imagenes.php` `limpiar_metadatos`.
- sinks: catalog rows shown to all visitors, stored images, admin accounts

### S5 Push notifications
- paths: `app/notificaciones.php`, `public/sw.js`, `public/js/permisos.js`
- reached by: P2, P3, P4
- input: Web Push endpoint and keys, FCM token
- invariants:
  - I14 Push endpoints must be https on a known push host. Enforced: `app/notificaciones.php` `leer_destino`.
- sinks: outgoing HTTPS requests to push services, stored destinations

### S6 Request handling, headers and front controller
- paths: `public/api/index.php`, `public/.htaccess`, `app/arranque.php`, `app/http.php`, `app/seguridad.php`, `app/bd.php`, `public/js/comun.js`
- reached by: P1
- input: method, path, headers, body
- invariants:
  - I15 State-changing requests must be same-origin. Enforced: `app/seguridad.php` `exigir_mismo_origen`.
  - I16 The CSP forbids inline script and script attributes. Enforced: `public/.htaccess` `Content-Security-Policy`.
  - I17 Client-side HTML insertion escapes data. Enforced: `public/js/comun.js` `escapeHTML`.
- sinks: routing, error output, SQL through `q()`

## Global invariants
- G1 SQL always uses PDO placeholders. Enforced: `app/bd.php` `q`.
- G2 Request rate is limited per IP HMAC. Enforced: `app/seguridad.php` `limitar`.
- G3 Errors never print stack traces or secrets to the client. Enforced: `app/arranque.php` (display_errors off).
