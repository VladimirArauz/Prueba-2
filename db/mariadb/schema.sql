-- =========================================================
-- NECUTLA — Esquema de base de datos (MariaDB 10.4 o más nuevo)
-- Para el hosting compartido de IONOS (plan 2026-10-25-migracion-ionos-php-mariadb).
-- Equivale a db/schema.sql (PostgreSQL) con estos cambios:
--   * Fechas en DATETIME(6) guardadas en UTC (la conexión usa time_zone = '+00:00').
--   * Arreglos de PostgreSQL (whatsapp, dias, totp_respaldo) pasan a JSON.
--   * BYTEA pasa a MEDIUMBLOB (hasta 16 MB; el servidor limita a 2 MB).
--   * Correos y usuarios usan utf8mb4_nopad_bin: comparan byte por byte, sin juntar acentos
--     ("josé" ≠ "jose") ni ignorar espacios al final. El servidor siempre los guarda y los busca
--     en minúsculas, así que lower(...) de los índices únicos de PostgreSQL ya no hace falta.
--     admins.usuario no se pasa a minúsculas para que "Axel" y "axel" sigan siendo cuentas
--     distintas (pendiente 22 de plans/MEMORIA.md).
--   * Sin índices parciales ni de trigramas: la búsqueda usa LIKE.
--   * La tabla "session" de connect-pg-simple se cambia por "sesiones" y se agrega
--     "limites" (contador de peticiones por IP, que en Node vivía en memoria).
-- Es idempotente: se puede correr varias veces sin error.
-- =========================================================

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS stands (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre          VARCHAR(50) NOT NULL,
  creado_en       DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  slug            VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  descripcion     VARCHAR(300) NOT NULL DEFAULT '',
  icono           VARCHAR(40) NOT NULL DEFAULT 'store',
  whatsapp        JSON NOT NULL DEFAULT '[]',
  orden           INT NOT NULL DEFAULT 0,
  visible         BOOLEAN NOT NULL DEFAULT TRUE,
  portada         MEDIUMBLOB,
  portada_tipo    VARCHAR(30),
  imagen_ruta     VARCHAR(200),
  actualizado_en  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY stands_nombre_idx (nombre),
  UNIQUE KEY stands_slug_idx (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS subcategorias (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  stand_id  INT UNSIGNED NOT NULL,
  nombre    VARCHAR(60) NOT NULL,
  slug      VARCHAR(70) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  orden     INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY subcategorias_stand_slug_idx (stand_id, slug),
  CONSTRAINT subcategorias_stand_fk FOREIGN KEY (stand_id) REFERENCES stands (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS productos (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  stand_id         INT UNSIGNED NOT NULL,
  nombre           VARCHAR(120) NOT NULL,
  categoria        VARCHAR(60) NOT NULL DEFAULT 'General',
  precio           DECIMAL(10,2),
  disponibilidad   VARCHAR(20) NOT NULL DEFAULT 'Disponible',
  descripcion      VARCHAR(1000) NOT NULL DEFAULT '',
  imagen           MEDIUMBLOB,
  imagen_tipo      VARCHAR(30),
  creado_en        DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  actualizado_en   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  tipo             VARCHAR(10) NOT NULL DEFAULT 'producto',
  subcategoria_id  INT UNSIGNED,
  precio_modo      VARCHAR(10) NOT NULL DEFAULT 'fijo',
  visible          BOOLEAN NOT NULL DEFAULT TRUE,
  orden            INT NOT NULL DEFAULT 0,
  imagen_ruta      VARCHAR(200),
  PRIMARY KEY (id),
  KEY productos_stand_idx (stand_id),
  KEY productos_subcategoria_idx (subcategoria_id),
  KEY productos_nombre_idx (nombre),
  CONSTRAINT productos_stand_fk FOREIGN KEY (stand_id) REFERENCES stands (id) ON DELETE RESTRICT,
  CONSTRAINT productos_subcategoria_fk FOREIGN KEY (subcategoria_id) REFERENCES subcategorias (id) ON DELETE SET NULL,
  CONSTRAINT productos_disponibilidad_check CHECK (disponibilidad IN ('Disponible', 'Pocas piezas', 'Por pedido')),
  CONSTRAINT productos_precio_valido CHECK (
    (precio_modo = 'cotizar' AND precio IS NULL) OR (precio_modo IN ('fijo', 'desde') AND precio > 0)),
  CONSTRAINT productos_tipo_valido CHECK (tipo IN ('producto', 'servicio'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admins (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario        VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
  password_hash  VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  creado_en      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  rol            VARCHAR(10) NOT NULL DEFAULT 'encargado',
  activo         BOOLEAN NOT NULL DEFAULT TRUE,
  totp_secreto   VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin,
  totp_activo    BOOLEAN NOT NULL DEFAULT FALSE,
  totp_ultimo    BIGINT,
  totp_respaldo  JSON NOT NULL DEFAULT '[]',
  correo         VARCHAR(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
  PRIMARY KEY (id),
  UNIQUE KEY admins_usuario_idx (usuario),
  UNIQUE KEY admins_correo_idx (correo),
  CONSTRAINT admins_rol_valido CHECK (rol IN ('dueno', 'encargado'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_stands (
  admin_id  INT UNSIGNED NOT NULL,
  stand_id  INT UNSIGNED NOT NULL,
  PRIMARY KEY (admin_id, stand_id),
  KEY admin_stands_stand_idx (stand_id),
  CONSTRAINT admin_stands_admin_fk FOREIGN KEY (admin_id) REFERENCES admins (id) ON DELETE CASCADE,
  CONSTRAINT admin_stands_stand_fk FOREIGN KEY (stand_id) REFERENCES stands (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Migraciones de datos que deben correr una sola vez
CREATE TABLE IF NOT EXISTS migraciones (
  nombre       VARCHAR(80) NOT NULL,
  aplicada_en  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Ofertas de cada tienda: semanal (por días, 0 = domingo), temporada (por fechas) o remate
CREATE TABLE IF NOT EXISTS ofertas (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  stand_id         INT UNSIGNED NOT NULL,
  producto_id      INT UNSIGNED,
  subcategoria_id  INT UNSIGNED,
  titulo           VARCHAR(80) NOT NULL,
  descripcion      VARCHAR(300) NOT NULL DEFAULT '',
  tipo             VARCHAR(20) NOT NULL,
  valor            DECIMAL(10,2),
  dias             JSON NOT NULL DEFAULT '[0,1,2,3,4,5,6]',
  activa           BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en        DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  clase            VARCHAR(10) NOT NULL DEFAULT 'semanal',
  temporada        VARCHAR(40),
  inicio           DATE,
  fin              DATE,
  piezas           SMALLINT,
  PRIMARY KEY (id),
  KEY ofertas_stand_idx (stand_id),
  KEY ofertas_producto_idx (producto_id),
  KEY ofertas_subcategoria_idx (subcategoria_id),
  CONSTRAINT ofertas_stand_fk FOREIGN KEY (stand_id) REFERENCES stands (id) ON DELETE CASCADE,
  CONSTRAINT ofertas_producto_fk FOREIGN KEY (producto_id) REFERENCES productos (id) ON DELETE CASCADE,
  CONSTRAINT ofertas_subcategoria_fk FOREIGN KEY (subcategoria_id) REFERENCES subcategorias (id) ON DELETE CASCADE,
  CONSTRAINT ofertas_tipo_check CHECK (tipo IN ('porcentaje', 'precio_especial', 'dos_por_uno')),
  CONSTRAINT ofertas_clase_valida CHECK (
    clase = 'semanal'
    OR (clase = 'temporada' AND temporada IS NOT NULL AND inicio IS NOT NULL AND fin IS NOT NULL)
    OR clase = 'remate'),
  CONSTRAINT ofertas_fechas_validas CHECK (inicio IS NULL OR fin IS NULL OR fin >= inicio),
  CONSTRAINT ofertas_piezas_validas CHECK (piezas IS NULL OR piezas BETWEEN 1 AND 9999)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Promociones generales (paquetes de temporada)
CREATE TABLE IF NOT EXISTS promociones (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  titulo          VARCHAR(100) NOT NULL,
  descripcion     VARCHAR(600) NOT NULL DEFAULT '',
  precio          DECIMAL(10,2) NOT NULL,
  inicio          DATE NOT NULL,
  fin             DATE NOT NULL,
  destacada       BOOLEAN NOT NULL DEFAULT FALSE,
  activa          BOOLEAN NOT NULL DEFAULT TRUE,
  imagen          MEDIUMBLOB,
  imagen_tipo     VARCHAR(30),
  creado_en       DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  actualizado_en  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  CONSTRAINT promociones_check CHECK (fin >= inicio),
  CONSTRAINT promociones_precio_check CHECK (precio > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS promocion_items (
  promocion_id  INT UNSIGNED NOT NULL,
  producto_id   INT UNSIGNED NOT NULL,
  cantidad      SMALLINT NOT NULL DEFAULT 1,
  PRIMARY KEY (promocion_id, producto_id),
  KEY promocion_items_producto_idx (producto_id),
  CONSTRAINT promocion_items_promocion_fk FOREIGN KEY (promocion_id) REFERENCES promociones (id) ON DELETE CASCADE,
  CONSTRAINT promocion_items_producto_fk FOREIGN KEY (producto_id) REFERENCES productos (id) ON DELETE CASCADE,
  CONSTRAINT promocion_items_cantidad_check CHECK (cantidad BETWEEN 1 AND 99)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cuentas de cliente (para opinar). El teléfono va en E.164 y nunca sale en la API.
CREATE TABLE IF NOT EXISTS clientes (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  correo          VARCHAR(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
  nombre          VARCHAR(60) NOT NULL,
  password_hash   VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  activo          BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en       DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  usuario         VARCHAR(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
  pais            CHAR(2) CHARACTER SET ascii COLLATE ascii_bin,
  telefono        VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin,
  sesion_version  INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY clientes_correo_idx (correo),
  UNIQUE KEY clientes_usuario_idx (usuario)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Opiniones: una por cliente y producto
CREATE TABLE IF NOT EXISTS resenas (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  producto_id     INT UNSIGNED NOT NULL,
  cliente_id      INT UNSIGNED,
  calificacion    SMALLINT NOT NULL,
  comentario      VARCHAR(500) NOT NULL,
  respuesta       VARCHAR(500),
  respondida_en   DATETIME(6),
  visible         BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en       DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  actualizado_en  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY resenas_producto_cliente_idx (producto_id, cliente_id),
  KEY resenas_producto_idx (producto_id, visible),
  KEY resenas_cliente_idx (cliente_id),
  CONSTRAINT resenas_producto_fk FOREIGN KEY (producto_id) REFERENCES productos (id) ON DELETE CASCADE,
  CONSTRAINT resenas_cliente_fk2 FOREIGN KEY (cliente_id) REFERENCES clientes (id) ON DELETE SET NULL,
  CONSTRAINT resenas_calificacion_check CHECK (calificacion BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Pedidos enviados por WhatsApp: precios del servidor y sin datos del cliente
CREATE TABLE IF NOT EXISTS pedidos (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  stand_id        INT UNSIGNED,
  promocion_id    INT UNSIGNED,
  items           JSON NOT NULL,
  total           DECIMAL(10,2) NOT NULL,
  piezas          SMALLINT NOT NULL,
  estado          VARCHAR(15) NOT NULL DEFAULT 'en_proceso',
  nota            VARCHAR(200),
  creado_en       DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  actualizado_en  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  huella          CHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
  PRIMARY KEY (id),
  KEY pedidos_stand_fecha_idx (stand_id, creado_en),
  KEY pedidos_fecha_idx (creado_en),
  KEY pedidos_huella_idx (huella, creado_en),
  KEY pedidos_promocion_idx (promocion_id),
  CONSTRAINT pedidos_stand_fk FOREIGN KEY (stand_id) REFERENCES stands (id) ON DELETE SET NULL,
  CONSTRAINT pedidos_promocion_fk FOREIGN KEY (promocion_id) REFERENCES promociones (id) ON DELETE SET NULL,
  CONSTRAINT pedidos_estado_check3 CHECK (estado IN ('por_confirmar', 'en_proceso', 'pagado', 'cancelado')),
  CONSTRAINT pedidos_piezas_check CHECK (piezas > 0),
  CONSTRAINT pedidos_total_check CHECK (total >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Intentos fallidos por cuenta (login de admin y de cliente, contraseña actual, código de 2 pasos)
CREATE TABLE IF NOT EXISTS intentos_login (
  tipo             VARCHAR(12) NOT NULL,
  cuenta           VARCHAR(120) NOT NULL,
  fallos           SMALLINT NOT NULL DEFAULT 0,
  bloqueado_hasta  DATETIME(6),
  actualizado_en   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (tipo, cuenta)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Bitácora de Necutools
CREATE TABLE IF NOT EXISTS bitacora (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  creado_en    DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  admin_id     INT UNSIGNED,
  usuario      VARCHAR(50) NOT NULL,
  accion       VARCHAR(20) NOT NULL,
  tabla        VARCHAR(30) NOT NULL,
  registro_id  INT,
  resumen      VARCHAR(200) NOT NULL DEFAULT '',
  PRIMARY KEY (id),
  KEY bitacora_fecha_idx (creado_en),
  KEY bitacora_admin_idx (admin_id, creado_en),
  CONSTRAINT bitacora_admin_fk FOREIGN KEY (admin_id) REFERENCES admins (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Colores de un mismo producto: mismo precio y ofertas; cada color con su foto y disponibilidad
CREATE TABLE IF NOT EXISTS producto_colores (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  producto_id     INT UNSIGNED NOT NULL,
  nombre          VARCHAR(30) NOT NULL,
  hex             CHAR(7) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  imagen          MEDIUMBLOB,
  imagen_tipo     VARCHAR(30),
  disponible      BOOLEAN NOT NULL DEFAULT TRUE,
  orden           INT NOT NULL DEFAULT 0,
  creado_en       DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  actualizado_en  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY producto_colores_nombre_idx (producto_id, nombre),
  KEY producto_colores_producto_idx (producto_id, orden),
  CONSTRAINT producto_colores_producto_fk FOREIGN KEY (producto_id) REFERENCES productos (id) ON DELETE CASCADE,
  CONSTRAINT producto_colores_hex_check CHECK (hex REGEXP '^#[0-9a-f]{6}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- Nuevas para el servidor en PHP ----------

-- Sesiones (app/sesiones.php). Reemplaza a la tabla "session" de connect-pg-simple; las sesiones de
-- Render no se copian: todos vuelven a iniciar sesión una vez. "id" es el SHA-256 de la cookie (si
-- alguien lee la base, no puede usar las sesiones). admin_id, pendiente_admin_id y cliente_id copian lo
-- que hay en "datos" para cerrar las sesiones de una cuenta sin leerlas todas.
CREATE TABLE IF NOT EXISTS sesiones (
  id                  CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  datos               MEDIUMTEXT NOT NULL,
  expira              DATETIME(6) NOT NULL,
  admin_id            INT UNSIGNED,
  pendiente_admin_id  INT UNSIGNED,
  cliente_id          INT UNSIGNED,
  PRIMARY KEY (id),
  KEY sesiones_expira_idx (expira),
  KEY sesiones_admin_idx (admin_id),
  KEY sesiones_pendiente_idx (pendiente_admin_id),
  KEY sesiones_cliente_idx (cliente_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Caché de 1 hora de "¿este dominio recibe correos?" (en Node vivía en memoria)
CREATE TABLE IF NOT EXISTS dns_correo (
  dominio  VARCHAR(255) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  ok       BOOLEAN NOT NULL,
  hasta    DATETIME NOT NULL,
  PRIMARY KEY (dominio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Límite de peticiones por IP y por regla (en Node lo llevaba express-rate-limit en memoria).
-- La IP se guarda como HMAC, no en claro.
CREATE TABLE IF NOT EXISTS limites (
  regla      VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  clave      CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  cuenta     INT UNSIGNED NOT NULL DEFAULT 0,
  reinicia   DATETIME NOT NULL,
  PRIMARY KEY (regla, clave),
  KEY limites_reinicia_idx (reinicia)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- 2026-10-26: pedidos con estados, edición y stock (plan 2026-10-26-pedidos-estados-y-stock.md) ----------

-- Stock por producto y por color. NULL = falta capturarlo (se trata como agotado). Los servicios no llevan.
ALTER TABLE productos ADD COLUMN IF NOT EXISTS stock INT NULL AFTER disponibilidad;
ALTER TABLE productos ADD CONSTRAINT IF NOT EXISTS productos_stock_check CHECK (stock IS NULL OR stock >= 0);
ALTER TABLE producto_colores ADD COLUMN IF NOT EXISTS stock INT NULL AFTER disponible;
ALTER TABLE producto_colores ADD CONSTRAINT IF NOT EXISTS producto_colores_stock_check CHECK (stock IS NULL OR stock >= 0);

-- Estados: pendiente → en_proceso, vendido → pagado
ALTER TABLE pedidos DROP CONSTRAINT IF EXISTS pedidos_estado_check;
ALTER TABLE pedidos DROP CONSTRAINT IF EXISTS pedidos_estado_check2;
UPDATE pedidos SET estado = 'en_proceso' WHERE estado = 'pendiente';
UPDATE pedidos SET estado = 'pagado' WHERE estado = 'vendido';
ALTER TABLE pedidos MODIFY estado VARCHAR(15) NOT NULL DEFAULT 'en_proceso'; -- 12 no alcanzaba para 'por_confirmar'
-- por_confirmar (2026-12-19): se tocó enviar, pero la tienda todavía no dice que le llegó el WhatsApp
ALTER TABLE pedidos ADD CONSTRAINT IF NOT EXISTS pedidos_estado_check3 CHECK (estado IN ('por_confirmar', 'en_proceso', 'pagado', 'cancelado'));

-- Artículos de cada pedido (se editan mientras el pedido está en proceso). pedidos.items se sigue llenando.
CREATE TABLE IF NOT EXISTS pedido_items (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  pedido_id     INT UNSIGNED NOT NULL,
  tipo          VARCHAR(10) NOT NULL,
  producto_id   INT UNSIGNED,
  color_id      INT UNSIGNED,
  promocion_id  INT UNSIGNED,
  nombre        VARCHAR(160) NOT NULL,
  cantidad      SMALLINT NOT NULL,
  precio        DECIMAL(10,2),
  subtotal      DECIMAL(10,2),
  orden         SMALLINT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY pedido_items_pedido_idx (pedido_id, orden),
  KEY pedido_items_producto_idx (producto_id),
  KEY pedido_items_color_idx (color_id),
  KEY pedido_items_promocion_idx (promocion_id),
  CONSTRAINT pedido_items_pedido_fk FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE CASCADE,
  CONSTRAINT pedido_items_producto_fk FOREIGN KEY (producto_id) REFERENCES productos (id) ON DELETE SET NULL,
  CONSTRAINT pedido_items_color_fk FOREIGN KEY (color_id) REFERENCES producto_colores (id) ON DELETE SET NULL,
  CONSTRAINT pedido_items_promocion_fk FOREIGN KEY (promocion_id) REFERENCES promociones (id) ON DELETE SET NULL,
  CONSTRAINT pedido_items_tipo_check CHECK (tipo IN ('producto', 'paquete')),
  CONSTRAINT pedido_items_cantidad_check CHECK (cantidad BETWEEN 1 AND 30)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Color elegido para cada producto con colores dentro de un paquete
CREATE TABLE IF NOT EXISTS pedido_paquete_colores (
  pedido_item_id  INT UNSIGNED NOT NULL,
  producto_id     INT UNSIGNED NOT NULL,
  color_id        INT UNSIGNED NOT NULL,
  PRIMARY KEY (pedido_item_id, producto_id),
  KEY pedido_paquete_colores_color_idx (color_id),
  KEY pedido_paquete_colores_producto_idx (producto_id),
  CONSTRAINT pedido_paquete_colores_item_fk FOREIGN KEY (pedido_item_id) REFERENCES pedido_items (id) ON DELETE CASCADE,
  CONSTRAINT pedido_paquete_colores_producto_fk FOREIGN KEY (producto_id) REFERENCES productos (id) ON DELETE CASCADE,
  CONSTRAINT pedido_paquete_colores_color_fk FOREIGN KEY (color_id) REFERENCES producto_colores (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cada cambio de stock: pago de un pedido (−), reversa al regresarlo (+) o ajuste a mano en Necutools.
-- Al regresar un pedido se devuelve la suma de sus movimientos, aunque el pedido se haya editado.
CREATE TABLE IF NOT EXISTS movimientos_stock (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  producto_id  INT UNSIGNED NOT NULL,
  color_id     INT UNSIGNED,
  pedido_id    INT UNSIGNED,
  cambio       INT NOT NULL,
  motivo       VARCHAR(10) NOT NULL,
  admin_id     INT UNSIGNED,
  creado_en    DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY movimientos_stock_pedido_idx (pedido_id),
  KEY movimientos_stock_producto_idx (producto_id, creado_en),
  KEY movimientos_stock_color_idx (color_id),
  KEY movimientos_stock_admin_idx (admin_id),
  CONSTRAINT movimientos_stock_producto_fk FOREIGN KEY (producto_id) REFERENCES productos (id) ON DELETE CASCADE,
  CONSTRAINT movimientos_stock_color_fk FOREIGN KEY (color_id) REFERENCES producto_colores (id) ON DELETE SET NULL,
  CONSTRAINT movimientos_stock_pedido_fk FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE SET NULL,
  CONSTRAINT movimientos_stock_admin_fk FOREIGN KEY (admin_id) REFERENCES admins (id) ON DELETE SET NULL,
  CONSTRAINT movimientos_stock_motivo_check CHECK (motivo IN ('pago', 'reversa', 'ajuste')),
  CONSTRAINT movimientos_stock_cambio_check CHECK (cambio <> 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Una sola vez: los artículos del JSON de cada pedido pasan a pedido_items (máximo 15 por pedido).
-- Sin JSON_TABLE para que sirva también en MariaDB 10.4.
INSERT INTO pedido_items (pedido_id, tipo, producto_id, color_id, promocion_id, nombre, cantidad, precio, subtotal, orden)
SELECT pe.id, x.tipo,
       IF(x.tipo = 'producto', (SELECT p.id FROM productos p WHERE p.id = x.ref), NULL),
       IF(x.tipo = 'producto', (SELECT c.id FROM producto_colores c WHERE c.id = x.color AND c.producto_id = x.ref), NULL),
       IF(x.tipo = 'paquete', (SELECT pr.id FROM promociones pr WHERE pr.id = x.ref), NULL),
       LEFT(x.nombre, 160), LEAST(GREATEST(x.cantidad, 1), 30),
       IF(x.subtotal IS NULL, NULL, ROUND(x.subtotal / GREATEST(x.cantidad, 1), 2)), x.subtotal, x.i
FROM pedidos pe
JOIN (
  SELECT pe2.id AS pedido, n.i,
         JSON_UNQUOTE(JSON_EXTRACT(pe2.items, CONCAT('$[', n.i, '].tipo'))) AS tipo,
         CAST(JSON_EXTRACT(pe2.items, CONCAT('$[', n.i, '].id')) AS UNSIGNED) AS ref,
         CAST(NULLIF(JSON_EXTRACT(pe2.items, CONCAT('$[', n.i, '].color')), 'null') AS UNSIGNED) AS color,
         JSON_UNQUOTE(JSON_EXTRACT(pe2.items, CONCAT('$[', n.i, '].nombre'))) AS nombre,
         CAST(JSON_EXTRACT(pe2.items, CONCAT('$[', n.i, '].cantidad')) AS SIGNED) AS cantidad,
         CAST(NULLIF(JSON_EXTRACT(pe2.items, CONCAT('$[', n.i, '].subtotal')), 'null') AS DECIMAL(10,2)) AS subtotal
  FROM pedidos pe2
  JOIN (SELECT 0 AS i UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5
        UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9 UNION ALL SELECT 10
        UNION ALL SELECT 11 UNION ALL SELECT 12 UNION ALL SELECT 13 UNION ALL SELECT 14) n
    ON n.i < JSON_LENGTH(pe2.items)
) x ON x.pedido = pe.id
WHERE x.tipo IN ('producto', 'paquete')
  AND NOT EXISTS (SELECT 1 FROM migraciones WHERE nombre = 'pedido-items-2026-10-26')
  AND NOT EXISTS (SELECT 1 FROM pedido_items pi WHERE pi.pedido_id = pe.id);
INSERT IGNORE INTO migraciones (nombre) VALUES ('pedido-items-2026-10-26');

-- Códigos de verificación por correo de las cuentas de cliente (plan 2026-10-30-codigo-por-correo-y-sesion-permanente).
-- Uno vivo por correo y propósito; el código se guarda como HMAC. En un registro pendiente, `datos` lleva el nombre,
-- usuario, país, teléfono y el hash bcrypt de la contraseña (nunca la contraseña en claro).
CREATE TABLE IF NOT EXISTS codigos_correo (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  proposito    VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  correo       VARCHAR(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
  cliente_id   INT UNSIGNED,
  codigo_hash  CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  datos        MEDIUMTEXT,
  intentos     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  enviados     TINYINT UNSIGNED NOT NULL DEFAULT 1,
  enviado_en   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  expira       DATETIME(6) NOT NULL,
  usado_en     DATETIME(6),
  creado_en    DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY codigos_correo_proposito_idx (correo, proposito),
  KEY codigos_correo_creado_idx (creado_en),
  CONSTRAINT codigos_correo_proposito_check2 CHECK (proposito IN ('login', 'registro', 'restablecer', 'eliminar'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Plan 2026-10-31-seguridad-turnstile-y-cloudflare-aparte: el secreto de los 2 pasos se guarda cifrado
-- (sodium, "s1:" + base64) y ya no cabe en 64. MODIFY se puede correr las veces que sea.
-- Los secretos en claro que ya existan se cifran con scripts/cifrar-totp.php (o solos, la próxima vez que se usan).
ALTER TABLE admins MODIFY totp_secreto VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin;

-- ---------- 2026-11-04: casilla de edad, eliminar la cuenta y opiniones anónimas (plan 2026-11-04-cumplimiento-legal-cuenta-y-edad.md) ----------

-- Cuándo aceptó la cuenta "Tengo 18 años o más, o mi madre, padre o tutor me dio permiso". NULL = cuenta de antes:
-- la acepta en "Completa tu cuenta".
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS edad_aceptada_en DATETIME(6) NULL AFTER sesion_version;

-- Al eliminar una cuenta, sus opiniones se quedan sin dueño ("Cliente de Necutla") en vez de borrarse
ALTER TABLE resenas DROP FOREIGN KEY IF EXISTS resenas_cliente_fk;
ALTER TABLE resenas MODIFY cliente_id INT UNSIGNED NULL;
ALTER TABLE resenas ADD CONSTRAINT resenas_cliente_fk2 FOREIGN KEY IF NOT EXISTS (cliente_id) REFERENCES clientes (id) ON DELETE SET NULL;

-- Código por correo para eliminar la cuenta
ALTER TABLE codigos_correo DROP CONSTRAINT IF EXISTS codigos_correo_proposito_check;
ALTER TABLE codigos_correo ADD CONSTRAINT IF NOT EXISTS codigos_correo_proposito_check2 CHECK (proposito IN ('login', 'registro', 'restablecer', 'eliminar'));

-- ---------- 2026-11-05: productos por resurtir y compra con cuenta (plan 2026-11-05-resurtir-y-compra-con-cuenta.md) ----------

-- Con estas piezas o menos, el producto sale en "Por resurtir". Con colores, se compara contra cada color.
ALTER TABLE productos ADD COLUMN IF NOT EXISTS stock_minimo INT NOT NULL DEFAULT 0 AFTER stock;
ALTER TABLE productos ADD CONSTRAINT IF NOT EXISTS productos_stock_minimo_check CHECK (stock_minimo >= 0);

-- Quién hizo el pedido. NULL = pedido de antes de exigir cuenta, o cuenta eliminada.
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS cliente_id INT UNSIGNED NULL AFTER promocion_id;
ALTER TABLE pedidos ADD INDEX IF NOT EXISTS pedidos_cliente_fecha_idx (cliente_id, creado_en);
ALTER TABLE pedidos ADD CONSTRAINT pedidos_cliente_fk FOREIGN KEY IF NOT EXISTS (cliente_id) REFERENCES clientes (id) ON DELETE SET NULL;

-- ---------- 2026-11-08: varias fotos por producto (plan 2026-11-08-carrusel-fotos-producto.md) ----------

-- Fotos además de la principal, que sigue en productos.imagen. Hasta 5 por producto (lo valida app/admin.php).
CREATE TABLE IF NOT EXISTS producto_fotos (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  producto_id  INT UNSIGNED NOT NULL,
  imagen       MEDIUMBLOB NOT NULL,
  imagen_tipo  VARCHAR(30) NOT NULL,
  orden        INT NOT NULL DEFAULT 0,
  creado_en    DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY producto_fotos_producto_idx (producto_id, orden),
  CONSTRAINT producto_fotos_producto_fk FOREIGN KEY (producto_id) REFERENCES productos (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- 2026-11-09: carrusel propio por color (plan 2026-11-09-fotos-editor-carrusel-color-y-footer.md) ----------

-- Fotos además de la principal del color, que sigue en producto_colores.imagen. Hasta 5 por color (lo valida app/admin.php).
CREATE TABLE IF NOT EXISTS producto_color_fotos (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  color_id     INT UNSIGNED NOT NULL,
  imagen       MEDIUMBLOB NOT NULL,
  imagen_tipo  VARCHAR(30) NOT NULL,
  orden        INT NOT NULL DEFAULT 0,
  creado_en    DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY producto_color_fotos_color_idx (color_id, orden),
  CONSTRAINT producto_color_fotos_color_fk FOREIGN KEY (color_id) REFERENCES producto_colores (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- 2026-11-11: versión de cada foto (plan 2026-11-11-carga-progresiva-y-cache-de-fotos.md) ----------

-- Huella de la imagen, calculada por la base: solo cambia cuando cambia la foto (no al editar precio o stock).
-- Va en el ?v= de la dirección, así el navegador guarda la foto un año y baja la nueva en cuanto se cambia.
ALTER TABLE productos ADD COLUMN IF NOT EXISTS imagen_v CHAR(12) AS (LEFT(MD5(imagen), 12)) STORED;
ALTER TABLE producto_colores ADD COLUMN IF NOT EXISTS imagen_v CHAR(12) AS (LEFT(MD5(imagen), 12)) STORED;
ALTER TABLE promociones ADD COLUMN IF NOT EXISTS imagen_v CHAR(12) AS (LEFT(MD5(imagen), 12)) STORED;
ALTER TABLE stands ADD COLUMN IF NOT EXISTS portada_v CHAR(12) AS (LEFT(MD5(portada), 12)) STORED;

-- ---------- 2026-11-22: notificaciones de pedidos (plan 2026-11-22-icono-actualizador-y-notificaciones.md) ----------

-- A dónde mandar los avisos: un navegador (Web Push) o un celular con la app (token de Firebase Cloud Messaging).
-- Cada destino es de un cliente ('cliente') o de un admin de Necutools ('admin'); el mismo navegador puede tener los dos.
CREATE TABLE IF NOT EXISTS notificaciones_destinos (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  para        VARCHAR(7) NOT NULL,
  cliente_id  INT UNSIGNED,
  admin_id    INT UNSIGNED,
  tipo        VARCHAR(3) NOT NULL,
  endpoint    VARCHAR(700) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  huella      CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  p256dh      VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin,
  auth        VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin,
  creado_en   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  usado_en    DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY notificaciones_destino_unico (huella, para),
  KEY notificaciones_cliente_idx (cliente_id),
  KEY notificaciones_admin_idx (admin_id),
  CONSTRAINT notificaciones_cliente_fk FOREIGN KEY (cliente_id) REFERENCES clientes (id) ON DELETE CASCADE,
  CONSTRAINT notificaciones_admin_fk FOREIGN KEY (admin_id) REFERENCES admins (id) ON DELETE CASCADE,
  CONSTRAINT notificaciones_para_valido CHECK (para IN ('cliente', 'admin')),
  CONSTRAINT notificaciones_tipo_valido CHECK (tipo IN ('web', 'fcm')),
  CONSTRAINT notificaciones_dueno CHECK ((para = 'cliente' AND cliente_id IS NOT NULL AND admin_id IS NULL)
                                         OR (para = 'admin' AND admin_id IS NOT NULL AND cliente_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================= Auditoría de seguridad con la skill de Cloudflare (2026-12-09) =================
-- Versión de las credenciales de cada admin: sube al cambiar o restablecer la contraseña, al desactivarlo y al
-- activar los 2 pasos. Una sesión guardada con otra versión ya no vale (app/auth.php cargar_admin), igual que
-- clientes.sesion_version. Las sesiones de antes no traen versión y cuentan como 0: nadie se queda fuera al subir.
ALTER TABLE admins ADD COLUMN IF NOT EXISTS sesion_version INT UNSIGNED NOT NULL DEFAULT 0;
-- Cada sesión tiene su propio código por correo y propósito (app/codigos.php): quien pide un código para el correo
-- de otra persona ya no cambia los datos de su registro ni gasta sus intentos. Primero el índice nuevo y después se
-- quita el viejo (el nuevo empieza con las mismas columnas). Los códigos de antes quedan con sesion '' y vencen solos.
ALTER TABLE codigos_correo ADD COLUMN IF NOT EXISTS sesion CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '' AFTER correo;
ALTER TABLE codigos_correo ADD UNIQUE KEY IF NOT EXISTS codigos_correo_sesion_idx (correo, proposito, sesion);
ALTER TABLE codigos_correo DROP INDEX IF EXISTS codigos_correo_proposito_idx;
-- Opiniones que una tienda ocultó y que su autor borró: si la vuelve a publicar, nace oculta (app/resenas.php)
CREATE TABLE IF NOT EXISTS resenas_ocultas (
  producto_id  INT UNSIGNED NOT NULL,
  cliente_id   INT UNSIGNED NOT NULL,
  creado_en    DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (producto_id, cliente_id),
  KEY resenas_ocultas_cliente_idx (cliente_id),
  CONSTRAINT resenas_ocultas_producto_fk FOREIGN KEY (producto_id) REFERENCES productos (id) ON DELETE CASCADE,
  CONSTRAINT resenas_ocultas_cliente_fk FOREIGN KEY (cliente_id) REFERENCES clientes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================= Paquetes, confirmación del WhatsApp y códigos de descuento (2026-12-19) =================
-- Plan 2026-12-19-paquetes-confirmacion-y-codigos. El estado 'por_confirmar' está arriba, con los demás estados.

-- Un paquete es una promoción sin fechas obligatorias. Las de temporada siguen llevando inicio y fin.
ALTER TABLE promociones ADD COLUMN IF NOT EXISTS clase VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'temporada' AFTER id;
ALTER TABLE promociones MODIFY inicio DATE NULL;
ALTER TABLE promociones MODIFY fin DATE NULL;
ALTER TABLE promociones ADD CONSTRAINT IF NOT EXISTS promociones_clase_check CHECK (
  clase = 'paquete' OR (clase = 'temporada' AND inicio IS NOT NULL AND fin IS NOT NULL));

-- Códigos de descuento. stand_id NULL = general (solo los crean los dueños). alcance 'seleccion' = solo lo que diga
-- codigo_aplica; si se borra todo lo elegido, el código no aplica a nada (nunca pasa a ser de toda la tienda).
CREATE TABLE IF NOT EXISTS codigos (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  codigo          VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  stand_id        INT UNSIGNED,
  descripcion     VARCHAR(160) NOT NULL DEFAULT '',
  tipo            VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  valor           DECIMAL(10,2) NOT NULL,
  alcance         VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'todo',
  minimo          DECIMAL(10,2),
  limite_total    INT UNSIGNED,
  limite_persona  INT UNSIGNED DEFAULT 1,
  inicio          DATE,
  fin             DATE,
  primera_compra  BOOLEAN NOT NULL DEFAULT FALSE,
  con_ofertas     BOOLEAN NOT NULL DEFAULT FALSE,
  activo          BOOLEAN NOT NULL DEFAULT TRUE,
  creado_por      INT UNSIGNED,
  creado_en       DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  actualizado_en  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY codigos_codigo_idx (codigo),
  KEY codigos_stand_idx (stand_id),
  KEY codigos_creado_por_idx (creado_por),
  CONSTRAINT codigos_stand_fk FOREIGN KEY (stand_id) REFERENCES stands (id) ON DELETE CASCADE,
  CONSTRAINT codigos_admin_fk FOREIGN KEY (creado_por) REFERENCES admins (id) ON DELETE SET NULL,
  CONSTRAINT codigos_tipo_check CHECK (tipo IN ('porcentaje', 'cantidad')),
  CONSTRAINT codigos_valor_check CHECK (valor > 0 AND (tipo <> 'porcentaje' OR valor <= 90)),
  CONSTRAINT codigos_alcance_check CHECK (alcance IN ('todo', 'seleccion')),
  CONSTRAINT codigos_fechas_check CHECK (inicio IS NULL OR fin IS NULL OR fin >= inicio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS codigo_aplica (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  codigo_id        INT UNSIGNED NOT NULL,
  producto_id      INT UNSIGNED,
  subcategoria_id  INT UNSIGNED,
  PRIMARY KEY (id),
  UNIQUE KEY codigo_aplica_producto_idx (codigo_id, producto_id),
  UNIQUE KEY codigo_aplica_subcategoria_idx (codigo_id, subcategoria_id),
  KEY codigo_aplica_prod_idx (producto_id),
  KEY codigo_aplica_sub_idx (subcategoria_id),
  CONSTRAINT codigo_aplica_codigo_fk FOREIGN KEY (codigo_id) REFERENCES codigos (id) ON DELETE CASCADE,
  CONSTRAINT codigo_aplica_producto_fk FOREIGN KEY (producto_id) REFERENCES productos (id) ON DELETE CASCADE,
  CONSTRAINT codigo_aplica_subcategoria_fk FOREIGN KEY (subcategoria_id) REFERENCES subcategorias (id) ON DELETE CASCADE,
  CONSTRAINT codigo_aplica_uno_check CHECK ((producto_id IS NULL) <> (subcategoria_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cada vez que alguien usa un código. Uno general puede repartirse en varios pedidos (uno por tienda, en 24 horas) y
-- cuenta como un solo uso. Si cuenta o no para los límites sale del estado de sus pedidos (app/codigos_descuento.php).
CREATE TABLE IF NOT EXISTS codigo_usos (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  codigo_id   INT UNSIGNED NOT NULL,
  cliente_id  INT UNSIGNED,
  creado_en   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY codigo_usos_codigo_idx (codigo_id, cliente_id, creado_en),
  KEY codigo_usos_cliente_idx (cliente_id),
  CONSTRAINT codigo_usos_codigo_fk FOREIGN KEY (codigo_id) REFERENCES codigos (id) ON DELETE CASCADE,
  CONSTRAINT codigo_usos_cliente_fk FOREIGN KEY (cliente_id) REFERENCES clientes (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Folio que va en el mensaje de WhatsApp (NK-XXXXXXXX; NULL = pedido de antes). total ya lleva restado el descuento.
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS folio CHAR(8) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER id;
ALTER TABLE pedidos ADD UNIQUE KEY IF NOT EXISTS pedidos_folio_idx (folio);
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS codigo_uso_id INT UNSIGNED NULL;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS codigo VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NULL;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS descuento DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE pedidos ADD INDEX IF NOT EXISTS pedidos_codigo_uso_idx (codigo_uso_id);
ALTER TABLE pedidos ADD CONSTRAINT pedidos_codigo_uso_fk FOREIGN KEY IF NOT EXISTS (codigo_uso_id) REFERENCES codigo_usos (id) ON DELETE SET NULL;
ALTER TABLE pedidos ADD CONSTRAINT IF NOT EXISTS pedidos_descuento_check CHECK (descuento >= 0);

-- Las tiendas de cada pedido (una, o varias si es un paquete): quién dice que lo envió, a quién le llegó y qué está listo
CREATE TABLE IF NOT EXISTS pedido_tiendas (
  pedido_id         INT UNSIGNED NOT NULL,
  stand_id          INT UNSIGNED NOT NULL,
  cliente_envio_en  DATETIME(6),
  recibido_en       DATETIME(6),
  recibido_por      INT UNSIGNED,
  listo_en          DATETIME(6),
  listo_por         INT UNSIGNED,
  PRIMARY KEY (pedido_id, stand_id),
  KEY pedido_tiendas_stand_idx (stand_id),
  KEY pedido_tiendas_recibido_idx (recibido_por),
  KEY pedido_tiendas_listo_idx (listo_por),
  CONSTRAINT pedido_tiendas_pedido_fk FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE CASCADE,
  CONSTRAINT pedido_tiendas_stand_fk FOREIGN KEY (stand_id) REFERENCES stands (id) ON DELETE CASCADE,
  CONSTRAINT pedido_tiendas_recibido_fk FOREIGN KEY (recibido_por) REFERENCES admins (id) ON DELETE SET NULL,
  CONSTRAINT pedido_tiendas_listo_fk FOREIGN KEY (listo_por) REFERENCES admins (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Una sola vez: las tiendas de los pedidos de antes. Los que no están cancelados ya se daban por recibidos.
INSERT IGNORE INTO pedido_tiendas (pedido_id, stand_id, recibido_en)
SELECT pe.id, x.stand_id, IF(pe.estado = 'cancelado', NULL, pe.creado_en)
FROM pedidos pe
JOIN (
  SELECT id AS pedido_id, stand_id FROM pedidos WHERE stand_id IS NOT NULL
  UNION
  SELECT pe2.id, p.stand_id FROM pedidos pe2 JOIN promocion_items i ON i.promocion_id = pe2.promocion_id
  JOIN productos p ON p.id = i.producto_id WHERE pe2.stand_id IS NULL
) x ON x.pedido_id = pe.id
WHERE NOT EXISTS (SELECT 1 FROM migraciones WHERE nombre = 'pedido-tiendas-2026-12-19');
INSERT IGNORE INTO migraciones (nombre) VALUES ('pedido-tiendas-2026-12-19');

-- ================= Pedidos por etapas y archivar (2026-12-21) =================
-- Plan 2026-12-21-pedidos-por-etapas-y-entrega-acordada. El estado del pedido no cambia: la pestaña de Necutools sale
-- del avance de sus artículos (piezas en preparación y listas) o, en los paquetes, del de cada tienda.
ALTER TABLE pedido_items ADD COLUMN IF NOT EXISTS en_preparacion SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE pedido_items ADD COLUMN IF NOT EXISTS listas SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE pedido_items ADD CONSTRAINT IF NOT EXISTS pedido_items_avance_check
  CHECK (en_preparacion >= 0 AND listas >= 0 AND en_preparacion + listas <= cantidad);

ALTER TABLE pedido_tiendas ADD COLUMN IF NOT EXISTS preparando_en DATETIME(6) NULL;
ALTER TABLE pedido_tiendas ADD COLUMN IF NOT EXISTS preparando_por INT UNSIGNED NULL;
ALTER TABLE pedido_tiendas ADD INDEX IF NOT EXISTS pedido_tiendas_preparando_idx (preparando_por);
ALTER TABLE pedido_tiendas ADD CONSTRAINT pedido_tiendas_preparando_fk FOREIGN KEY IF NOT EXISTS (preparando_por) REFERENCES admins (id) ON DELETE SET NULL;

-- avance_en: último cambio de avance o de estado (para "Lleva N días sin avanzar"). archivado_en: "Quitar de mi lista";
-- solo lo deja de ver Necutools: el cliente lo sigue viendo en Mis pedidos y las ventas lo cuentan.
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS avance_en DATETIME(6) NULL;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS archivado_en DATETIME(6) NULL;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS archivado_por INT UNSIGNED NULL;
ALTER TABLE pedidos ADD INDEX IF NOT EXISTS pedidos_archivado_idx (archivado_en, estado, creado_en);
ALTER TABLE pedidos ADD INDEX IF NOT EXISTS pedidos_archivado_por_idx (archivado_por);
ALTER TABLE pedidos ADD CONSTRAINT pedidos_archivado_por_fk FOREIGN KEY IF NOT EXISTS (archivado_por) REFERENCES admins (id) ON DELETE SET NULL;
UPDATE pedidos SET avance_en = actualizado_en WHERE avance_en IS NULL;
