<?php
/**
 * Pedidos enviados por WhatsApp.
 * Clientes con cuenta: guardar el pedido de un grupo del carrito al tocar "Enviar pedido por WhatsApp"
 * (precios del servidor; de la cuenta solo se guarda su id y la tienda ve el nombre).
 * El pedido nace "por confirmar": WhatsApp no avisa si la persona pulsó Enviar, así que pasa a "en proceso" cuando la
 * tienda dice en Necutools que le llegó el mensaje (en un paquete, cuando lo dicen todas). Plan 2026-12-19.
 * Necutools (/api/admin): lista de pedidos, estado (en proceso, pagado, cancelado), edición de los artículos
 * mientras está en proceso, stock que se descuenta al pagar y resumen del dashboard.
 */

const ESTADOS_PEDIDO = ['por_confirmar', 'en_proceso', 'pagado', 'cancelado'];
// Pestañas de Necutools (plan 2026-12-21). No se guardan: salen del estado y del avance de los artículos (o, en los
// paquetes, del de cada tienda). Las activas van del más viejo al más nuevo, para que ninguno se quede atrás.
const ETAPAS_PEDIDO = ['nuevos', 'preparacion', 'listos', 'entregados', 'cancelados', 'archivados'];
const ETAPAS_ACTIVAS = ['nuevos', 'preparacion', 'listos'];
const DIAS_ATRASO = 3; // un pedido activo con más días sin avanzar sale marcado
// Un pedido es de paquete si sus artículos son paquetes: su avance va por tienda (pedido_tiendas)
const ES_PAQUETE_SQL = "EXISTS (SELECT 1 FROM pedido_items xp WHERE xp.pedido_id = pe.id AND xp.tipo = 'paquete')";
const ETAPA_SQL = "(CASE
  WHEN pe.archivado_en IS NOT NULL THEN 'archivados'
  WHEN pe.estado = 'pagado' THEN 'entregados'
  WHEN pe.estado = 'cancelado' THEN 'cancelados'
  WHEN pe.estado = 'por_confirmar' THEN 'nuevos'
  WHEN " . ES_PAQUETE_SQL . " THEN (CASE
    WHEN EXISTS (SELECT 1 FROM pedido_tiendas xt WHERE xt.pedido_id = pe.id)
     AND NOT EXISTS (SELECT 1 FROM pedido_tiendas xt WHERE xt.pedido_id = pe.id AND xt.listo_en IS NULL) THEN 'listos'
    WHEN EXISTS (SELECT 1 FROM pedido_tiendas xt WHERE xt.pedido_id = pe.id AND (xt.preparando_en IS NOT NULL OR xt.listo_en IS NOT NULL)) THEN 'preparacion'
    ELSE 'nuevos' END)
  WHEN EXISTS (SELECT 1 FROM pedido_items xi WHERE xi.pedido_id = pe.id)
   AND NOT EXISTS (SELECT 1 FROM pedido_items xi WHERE xi.pedido_id = pe.id AND xi.listas < xi.cantidad) THEN 'listos'
  WHEN EXISTS (SELECT 1 FROM pedido_items xi WHERE xi.pedido_id = pe.id AND xi.en_preparacion + xi.listas > 0) THEN 'preparacion'
  ELSE 'nuevos' END)";
// De qué estado a cuál se puede pasar. Al entrar a "pagado" se descuenta el stock; al salir, regresa.
const TRANSICIONES_PEDIDO = [
    'por_confirmar' => ['en_proceso', 'pagado', 'cancelado'],
    'en_proceso' => ['pagado', 'cancelado'],
    'pagado' => ['en_proceso', 'cancelado'],
    'cancelado' => ['en_proceso'],
];
// Folio del mensaje de WhatsApp (NK-XXXXXXXX): lo genera el navegador o la app, sin 0, 1, I ni O
const FOLIO_LETRAS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const FOLIO_VALIDO = '/^[2-9A-HJ-NP-Z]{8}$/D';
const PERIODOS = [7, 30, 90];
const PEDIDOS_POR_PAGINA = 20;
// Un pedido de estudiante no pasa de esto; más grande huele a pedido inventado
const MAX_PIEZAS = 30;
const MAX_PRODUCTOS = 15;
// Más pedidos que esto en una hora (todas las cuentas juntas) ya no se guardan; WhatsApp se abre igual. Es solo un
// tope de emergencia, muy arriba de lo que dejan las cuentas: unas cuantas cuentas no deben frenar a todas las tiendas.
const MAX_PEDIDOS_POR_HORA = 5000;
const MAX_PEDIDOS_SIN_CUENTA_HORA = 500; // con las cuentas en pausa, el tope de antes
const MAX_PEDIDOS_POR_CUENTA = 20;
// México no tiene horario de verano desde 2022: Ciudad de México es siempre UTC-6
const DESFASE_MX = '-06:00';

// ================= Necutools: filtros y permisos =================
// Dueños: todos los pedidos (también paquetes). Encargados: solo los de sus tiendas.
function tiendas_de_admin(): ?array
{
    return Actual::$admin['rol'] === 'dueno' ? null : Actual::$admin['tiendas'];
}

function tienda_filtro($valor): ?int
{
    if ($valor === null || $valor === '' || $valor === 'todas') return null;
    $id = id_valido($valor);
    if (!$id) throw dato_invalido('Elige una tienda.');
    if (!puede_editar_stand($id)) throw new ErrorHttp(403, 'No tienes permiso para ver esta tienda.');
    return $id;
}

// Condición sobre stand_id de la tabla con alias $alias: [sql, parámetros]
function en_alcance(string $alias, ?int $tienda, ?array $tiendas): array
{
    $sql = [];
    $params = [];
    if ($tienda !== null) {
        $sql[] = "$alias.stand_id = ?";
        $params[] = $tienda;
    }
    if ($tiendas !== null) {
        $sql[] = $tiendas ? "$alias.stand_id IN (" . marcas($tiendas) . ')' : 'FALSE';
        $params = [...$params, ...$tiendas];
    }
    return [$sql ? implode(' AND ', $sql) : 'TRUE', $params];
}

// Pedidos que se ven en la lista: los de sus tiendas y los paquetes que llevan algo de ellas (el dinero de los paquetes
// solo lo mueve un dueño: ver exigir_pedido_admin)
function alcance_pedidos(?int $tienda, ?array $tiendas): array
{
    [$sql, $params] = en_alcance('pt', $tienda, $tiendas);
    if ($sql === 'TRUE') return ['TRUE', []];
    return ["EXISTS (SELECT 1 FROM pedido_tiendas pt WHERE pt.pedido_id = pe.id AND $sql)", $params];
}

// Las tiendas de cada pedido y cómo va cada una: [pedido_id => [tienda, …]]
function tiendas_de_pedidos(array $ids): array
{
    if (!$ids) return [];
    $salida = [];
    foreach (filas('SELECT t.pedido_id, t.stand_id, s.nombre, s.slug, s.whatsapp, t.cliente_envio_en, t.recibido_en, t.preparando_en, t.listo_en
                    FROM pedido_tiendas t JOIN stands s ON s.id = t.stand_id
                    WHERE t.pedido_id IN (' . marcas($ids) . ') ORDER BY s.orden, s.nombre', $ids) as $t) $salida[$t['pedido_id']][] = $t;
    return $salida;
}

function folio_nuevo(): string
{
    $folio = '';
    for ($i = 0; $i < 8; $i++) $folio .= FOLIO_LETRAS[random_int(0, strlen(FOLIO_LETRAS) - 1)];
    return $folio;
}

const COLUMNAS_PEDIDO = '
  pe.id, pe.folio, pe.codigo, pe.descuento, pe.stand_id, s.nombre AS tienda, pe.promocion_id, pr.titulo AS paquete, cl.nombre AS cliente, pe.items, pe.total,
  pe.piezas, pe.estado, pe.nota, pe.creado_en, pe.avance_en, pe.archivado_en, ' . ETAPA_SQL . ' AS etapa';
const UNIR_PEDIDO = '
  FROM pedidos pe
  LEFT JOIN stands s ON s.id = pe.stand_id
  LEFT JOIN promociones pr ON pr.id = pe.promocion_id
  LEFT JOIN clientes cl ON cl.id = pe.cliente_id';

function pedido_admin(array $f, ?array $lineas = null, array $tiendas = []): array
{
    return [
        'folio' => $f['folio'], 'codigo' => $f['codigo'], 'descuento' => (float) $f['descuento'],
        // Cobrar, editar, cancelar y la nota de un paquete son de los dueños: el dinero es de varias tiendas
        'puede_cobrar' => $f['stand_id'] !== null || Actual::$admin['rol'] === 'dueno',
        'tiendas' => array_map(fn($t) => ['stand_id' => $t['stand_id'], 'nombre' => $t['nombre'], 'enviado_en' => fecha_iso($t['cliente_envio_en']),
            'recibido_en' => fecha_iso($t['recibido_en']), 'preparando_en' => fecha_iso($t['preparando_en'] ?? null), 'listo_en' => fecha_iso($t['listo_en']),
            'mia' => puede_editar_stand($t['stand_id'])], $tiendas),
        'id' => $f['id'], 'stand_id' => $f['stand_id'], 'tienda' => $f['tienda'], 'promocion_id' => $f['promocion_id'], 'paquete' => $f['paquete'], 'cliente' => $f['cliente'],
        'items' => $lineas ?? a_lista($f['items']), 'total' => (float) $f['total'], 'piezas' => $f['piezas'], 'estado' => $f['estado'], 'nota' => $f['nota'],
        'creado_en' => fecha_iso($f['creado_en']),
        // Pestaña, días sin avanzar (solo si pasa de DIAS_ATRASO) y si se puede quitar de la lista
        'etapa' => $f['etapa'] ?? null, 'archivado_en' => fecha_iso($f['archivado_en'] ?? null),
        'atrasado_dias' => in_array($f['etapa'] ?? null, ETAPAS_ACTIVAS, true) ? dias_sin_avanzar($f['avance_en'] ?? null, $f['creado_en']) : null,
        'puede_archivar' => in_array($f['estado'], ['pagado', 'cancelado'], true) && puede_mover_pedido($f['stand_id']),
        // El avance por artículo lo marca quien maneja la tienda del pedido (en los paquetes va por tienda)
        'puede_avanzar' => $f['estado'] === 'en_proceso' && $f['stand_id'] !== null && puede_editar_stand($f['stand_id']),
    ];
}

// Pedidos de una tienda: quien la maneja. Paquetes (y pedidos de tiendas borradas): solo un dueño.
function puede_mover_pedido(?int $standId): bool
{
    return $standId === null ? Actual::$admin['rol'] === 'dueno' : puede_editar_stand($standId);
}

function dias_sin_avanzar(?string $avanceEn, string $creadoEn): ?int
{
    $desde = strtotime(($avanceEn ?? $creadoEn) . ' UTC');
    $dias = $desde ? intdiv(time() - $desde, 86400) : 0;
    return $dias > DIAS_ATRASO ? $dias : null;
}

// ================= Artículos de los pedidos (pedido_items) =================
// Líneas de varios pedidos, con el stock de hoy para que el vendedor vea si alcanza:
// [pedido_id => [línea, …]]. En los paquetes, cada producto con colores trae sus colores y el elegido.
function lineas_de_pedidos(array $ids): array
{
    if (!$ids) return [];
    $filas = filas('SELECT pi.id, pi.pedido_id, pi.tipo, pi.producto_id, pi.color_id, pi.promocion_id, pi.nombre, pi.cantidad, pi.precio, pi.subtotal, pi.en_preparacion, pi.listas,
                           p.stock AS stock_producto, c.nombre AS color, c.stock AS stock_color,
                           EXISTS (SELECT 1 FROM producto_colores x WHERE x.producto_id = pi.producto_id) AS con_colores
                    FROM pedido_items pi
                    LEFT JOIN productos p ON p.id = pi.producto_id
                    LEFT JOIN producto_colores c ON c.id = pi.color_id
                    WHERE pi.pedido_id IN (' . marcas($ids) . ') ORDER BY pi.pedido_id, pi.orden, pi.id', $ids);
    $promos = array_values(array_unique(array_filter(array_column($filas, 'promocion_id'))));
    $contenido = $promos ? filas('SELECT i.promocion_id, i.producto_id, i.cantidad, p.nombre, p.stock, p.stand_id
                                  FROM promocion_items i JOIN productos p ON p.id = i.producto_id
                                  WHERE i.promocion_id IN (' . marcas($promos) . ') ORDER BY p.nombre', $promos) : [];
    $idsProd = array_values(array_unique(array_column($contenido, 'producto_id')));
    $colores = $idsProd ? filas('SELECT id, producto_id, nombre, stock FROM producto_colores WHERE producto_id IN (' . marcas($idsProd) . ') ORDER BY orden, id', $idsProd) : [];
    $idsLineas = array_column(array_filter($filas, fn($f) => $f['tipo'] === 'paquete'), 'id');
    $elegidos = $idsLineas ? filas('SELECT pedido_item_id, producto_id, color_id FROM pedido_paquete_colores WHERE pedido_item_id IN (' . marcas($idsLineas) . ')', $idsLineas) : [];

    $salida = [];
    foreach ($filas as $f) {
        $linea = [
            'linea' => $f['id'], 'tipo' => $f['tipo'], 'id' => $f['tipo'] === 'producto' ? $f['producto_id'] : $f['promocion_id'],
            'color' => $f['color_id'] ? ['id' => $f['color_id'], 'nombre' => $f['color']] : null,
            'nombre' => $f['nombre'], 'cantidad' => $f['cantidad'], 'precio' => a_float($f['precio']), 'subtotal' => a_float($f['subtotal']),
            // Piezas que hay hoy (null: sin capturar o el producto ya no existe)
            'stock' => $f['tipo'] === 'producto' ? ($f['color_id'] ? $f['stock_color'] : (a_bool($f['con_colores']) ? null : $f['stock_producto'])) : null,
            'falta_color' => $f['tipo'] === 'producto' && $f['producto_id'] && !$f['color_id'] && a_bool($f['con_colores']),
            // Avance en piezas: las que faltan (cantidad − las dos) están sin empezar
            'en_preparacion' => (int) $f['en_preparacion'], 'listas' => (int) $f['listas'],
        ];
        if ($f['tipo'] === 'paquete') {
            $linea['contenido'] = array_values(array_map(function ($i) use ($colores, $elegidos, $f) {
                $suyos = array_values(array_filter($colores, fn($c) => $c['producto_id'] === $i['producto_id']));
                $elegido = null;
                foreach ($elegidos as $e) if ($e['pedido_item_id'] === $f['id'] && $e['producto_id'] === $i['producto_id']) $elegido = $e['color_id'];
                return ['producto_id' => $i['producto_id'], 'stand_id' => $i['stand_id'], 'nombre' => $i['nombre'], 'cantidad' => $i['cantidad'] * $f['cantidad'],
                    'stock' => $suyos ? null : $i['stock'], 'color_id' => $elegido,
                    'colores' => array_map(fn($c) => ['id' => $c['id'], 'nombre' => $c['nombre'], 'stock' => $c['stock']], $suyos)];
            }, array_filter($contenido, fn($i) => $i['promocion_id'] === $f['promocion_id'])));
        }
        $salida[$f['pedido_id']][] = $linea;
    }
    return $salida;
}

// Guarda las líneas de un pedido (las anteriores se borran) y actualiza total, piezas y el JSON de respaldo
function guardar_lineas(int $pedidoId, array $lineas): array
{
    // El avance (piezas en preparación y listas) se conserva en los artículos que siguen, con tope en la cantidad nueva
    $avance = [];
    foreach (filas('SELECT tipo, producto_id, color_id, promocion_id, en_preparacion, listas FROM pedido_items WHERE pedido_id = ?', [$pedidoId]) as $v) {
        $k = $v['tipo'] . '-' . ($v['producto_id'] ?? $v['promocion_id']) . '-' . ($v['color_id'] ?? 0);
        $avance[$k] = ['en_preparacion' => ($avance[$k]['en_preparacion'] ?? 0) + (int) $v['en_preparacion'], 'listas' => ($avance[$k]['listas'] ?? 0) + (int) $v['listas']];
    }
    q('DELETE FROM pedido_items WHERE pedido_id = ?', [$pedidoId]);
    foreach ($lineas as $orden => $l) {
        $k = $l['tipo'] . '-' . $l['id'] . '-' . ($l['tipo'] === 'producto' ? ($l['color'] ?? 0) : 0);
        $listas = min($avance[$k]['listas'] ?? 0, $l['cantidad']);
        $prep = min($avance[$k]['en_preparacion'] ?? 0, $l['cantidad'] - $listas);
        if (isset($avance[$k])) $avance[$k] = ['listas' => $avance[$k]['listas'] - $listas, 'en_preparacion' => $avance[$k]['en_preparacion'] - $prep];
        q('INSERT INTO pedido_items (pedido_id, tipo, producto_id, color_id, promocion_id, nombre, cantidad, precio, subtotal, orden, en_preparacion, listas)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [$pedidoId, $l['tipo'], $l['tipo'] === 'producto' ? $l['id'] : null, $l['color'] ?? null, $l['tipo'] === 'paquete' ? $l['id'] : null,
           mb_substr($l['nombre'], 0, 160), $l['cantidad'], $l['precio'], $l['subtotal'], $orden, $prep, $listas]);
        $lineaId = ultimo_id();
        foreach ($l['colores_paquete'] ?? [] as $productoId => $colorId) {
            q('INSERT INTO pedido_paquete_colores (pedido_item_id, producto_id, color_id) VALUES (?, ?, ?)', [$lineaId, $productoId, $colorId]);
        }
    }
    // pedidos.items se sigue llenando (el resumen del dashboard lo lee)
    $json = array_map(function ($l) {
        $item = ['tipo' => $l['tipo'], 'id' => $l['id'], 'nombre' => $l['nombre'], 'cantidad' => $l['cantidad'], 'subtotal' => $l['subtotal']];
        if (!empty($l['color'])) $item += ['color' => $l['color'], 'producto' => $l['producto'] ?? $l['nombre']];
        return $item;
    }, $lineas);
    $pedido = fila('SELECT codigo_uso_id, descuento FROM pedidos WHERE id = ?', [$pedidoId]);
    $descuento = descuento_al_editar($pedido, $lineas);
    q('UPDATE pedidos SET items = ?, descuento = ?, total = ?, piezas = ?, actualizado_en = UTC_TIMESTAMP(6) WHERE id = ?',
      [json_encode($json, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $descuento, redondear(array_sum(array_column($lineas, 'subtotal')) - $descuento),
       array_sum(array_column($lineas, 'cantidad')), $pedidoId]);
    return sincronizar_avance($pedidoId);
}

// ================= Avance de un pedido (plan 2026-12-21) =================
// En un pedido de una tienda, el avance va por artículo; pedido_tiendas lo resume (preparando_en: algo empezado,
// listo_en: todo listo) para Mis pedidos y los avisos. Devuelve si quedó todo listo y si antes no lo estaba.
function sincronizar_avance(int $pedidoId): array
{
    $t = fila('SELECT pe.stand_id, pt.preparando_en, pt.listo_en, ' . ES_PAQUETE_SQL . ' AS paquete
               FROM pedidos pe LEFT JOIN pedido_tiendas pt ON pt.pedido_id = pe.id AND pt.stand_id = pe.stand_id WHERE pe.id = ?', [$pedidoId]);
    if (!$t || $t['stand_id'] === null || a_bool($t['paquete'])) return ['listo' => false, 'nuevo' => false];
    $s = fila('SELECT SUM(cantidad) AS piezas, SUM(listas) AS listas, SUM(en_preparacion + listas) AS empezadas FROM pedido_items WHERE pedido_id = ?', [$pedidoId]);
    $listo = (int) $s['piezas'] > 0 && (int) $s['listas'] === (int) $s['piezas'];
    $empezado = (int) $s['empezadas'] > 0;
    q('UPDATE pedido_tiendas SET preparando_en = IF(?, COALESCE(preparando_en, UTC_TIMESTAMP(6)), NULL), listo_en = IF(?, COALESCE(listo_en, UTC_TIMESTAMP(6)), NULL)
       WHERE pedido_id = ? AND stand_id = ?', [(int) $empezado, (int) $listo, $pedidoId, $t['stand_id']]);
    return ['listo' => $listo, 'nuevo' => $listo && $t['listo_en'] === null];
}

// ================= Stock al pagar y al regresar un pedido =================
// Piezas que pide el pedido, por producto y color: ['p-c' => [producto, color, piezas, nombre]]
function piezas_del_pedido(int $pedidoId): array
{
    $necesita = [];
    $sumar = function (int $producto, ?int $color, int $piezas, string $nombre) use (&$necesita) {
        $k = "$producto-" . ($color ?? 0);
        $necesita[$k] ??= ['producto' => $producto, 'color' => $color, 'piezas' => 0, 'nombre' => $nombre];
        $necesita[$k]['piezas'] += $piezas;
    };
    foreach (lineas_de_pedidos([$pedidoId])[$pedidoId] ?? [] as $l) {
        if ($l['tipo'] === 'producto') {
            if ($l['id'] === null) continue; // el producto se borró: no hay stock que mover
            if ($l['falta_color']) throw dato_invalido("Elige el color de {$l['nombre']} antes de marcarlo como pagado.");
            $sumar($l['id'], $l['color']['id'] ?? null, $l['cantidad'], $l['nombre']);
            continue;
        }
        foreach ($l['contenido'] ?? [] as $c) {
            if ($c['colores'] && !$c['color_id']) throw dato_invalido("Elige el color de {$c['nombre']} en el paquete {$l['nombre']}.");
            $nombre = $c['nombre'];
            foreach ($c['colores'] as $color) if ($color['id'] === $c['color_id']) $nombre .= " ({$color['nombre']})";
            $sumar($c['producto_id'], $c['color_id'], $c['cantidad'], $nombre);
        }
    }
    return array_values($necesita);
}

// en_proceso → pagado: revisa que alcance todo (con las filas bloqueadas) y descuenta
function descontar_stock(int $pedidoId, array $admin): void
{
    foreach (piezas_del_pedido($pedidoId) as $n) {
        $hay = $n['color']
            ? fila('SELECT c.stock, p.stand_id FROM producto_colores c JOIN productos p ON p.id = c.producto_id
                    WHERE c.id = ? AND c.producto_id = ? FOR UPDATE', [$n['color'], $n['producto']])
            : fila('SELECT stock, stand_id FROM productos WHERE id = ? FOR UPDATE', [$n['producto']]);
        if (!$hay) throw new ErrorHttp(409, "{$n['nombre']} ya no existe. Quítalo del pedido antes de marcarlo como pagado.");
        // El producto pudo cambiarse a otra tienda después del pedido: solo mueve su stock quien puede editar esa tienda
        if (!puede_editar_stand($hay['stand_id'])) {
            throw new ErrorHttp(409, "{$n['nombre']} ahora es de otra tienda. Quítalo del pedido o pídele a un dueño que lo marque.");
        }
        $stock = $hay['stock'];
        if ($stock === null) throw new ErrorHttp(409, "{$n['nombre']} no tiene stock capturado. Captúralo en Productos y vuelve a intentar.");
        if ($stock < $n['piezas']) throw new ErrorHttp(409, "Solo quedan $stock de {$n['nombre']} y el pedido pide {$n['piezas']}.");
        if ($n['color']) q('UPDATE producto_colores SET stock = stock - ? WHERE id = ?', [$n['piezas'], $n['color']]);
        else q('UPDATE productos SET stock = stock - ? WHERE id = ?', [$n['piezas'], $n['producto']]);
        q("INSERT INTO movimientos_stock (producto_id, color_id, pedido_id, cambio, motivo, admin_id) VALUES (?, ?, ?, ?, 'pago', ?)",
          [$n['producto'], $n['color'], $pedidoId, -$n['piezas'], $admin['id']]);
    }
}

// pagado → en proceso o cancelado: regresa exactamente lo que se descontó (aunque el pedido se haya editado)
function devolver_stock(int $pedidoId, array $admin): void
{
    $saldos = filas("SELECT m.producto_id, m.color_id, SUM(m.cambio) AS saldo,
                            EXISTS (SELECT 1 FROM producto_colores c WHERE c.producto_id = m.producto_id) AS con_colores
                     FROM movimientos_stock m WHERE m.pedido_id = ? AND m.motivo IN ('pago', 'reversa')
                     GROUP BY m.producto_id, m.color_id HAVING SUM(m.cambio) <> 0", [$pedidoId]);
    foreach ($saldos as $s) {
        $regresa = -(int) $s['saldo'];
        // Si el color se borró (color_id quedó en NULL), esas piezas ya no tienen a dónde volver
        if ($s['color_id'] === null && a_bool($s['con_colores'])) continue;
        // Si el producto ya es de una tienda que esta persona no maneja, no toca su stock (lo regresa un dueño)
        $tienda = valor('SELECT stand_id FROM productos WHERE id = ?', [$s['producto_id']]);
        if ($tienda !== null && !puede_editar_stand($tienda)) continue;
        if ($s['color_id']) q('UPDATE producto_colores SET stock = GREATEST(0, COALESCE(stock, 0) + ?) WHERE id = ?', [$regresa, $s['color_id']]);
        else q('UPDATE productos SET stock = GREATEST(0, COALESCE(stock, 0) + ?) WHERE id = ?', [$regresa, $s['producto_id']]);
        q("INSERT INTO movimientos_stock (producto_id, color_id, pedido_id, cambio, motivo, admin_id) VALUES (?, ?, ?, ?, 'reversa', ?)",
          [$s['producto_id'], $s['color_id'], $pedidoId, $regresa, $admin['id']]);
    }
}

// Pedido que puede ver y cambiar quien está en Necutools (paquetes: solo dueños)
function exigir_pedido_admin(array $admin, $idRuta, bool $bloquear = false): array
{
    $id = id_valido($idRuta);
    $pedido = $id ? fila('SELECT id, stand_id, promocion_id, estado, nota FROM pedidos WHERE id = ?' . ($bloquear ? ' FOR UPDATE' : ''), [$id]) : null;
    if (!$pedido) throw new ErrorHttp(404, 'Ese pedido no existe.');
    $permitido = $pedido['stand_id'] === null ? $admin['rol'] === 'dueno' : puede_editar_stand($pedido['stand_id']);
    if (!$permitido) throw new ErrorHttp(403, 'No tienes permiso para cambiar este pedido.');
    return $pedido;
}

// Una tienda de un pedido, para decir "me llegó" o "mi parte está lista": basta con manejar esa tienda
function exigir_tienda_pedido($idRuta): array
{
    $id = id_valido($idRuta);
    $pedido = $id ? fila('SELECT id, stand_id, estado FROM pedidos WHERE id = ? FOR UPDATE', [$id]) : null;
    $tienda = $pedido ? (id_valido(campo('stand_id')) ?? $pedido['stand_id']) : null;
    $t = $tienda ? fila('SELECT * FROM pedido_tiendas WHERE pedido_id = ? AND stand_id = ?', [$id, $tienda]) : null;
    if (!$t) throw new ErrorHttp(404, 'Ese pedido no existe o no es de esa tienda.');
    if (!puede_editar_stand($tienda)) throw new ErrorHttp(403, 'No tienes permiso para cambiar este pedido.');
    if ($pedido['estado'] === 'cancelado') throw new ErrorHttp(409, 'Este pedido está cancelado. Reábrelo primero.');
    return [$pedido, $t];
}

// La parte de una tienda en un pedido de paquete ("Empecé mi parte", "Mi parte está lista"). En los pedidos de una
// sola tienda el avance va por artículo (PUT /avance).
function exigir_parte_paquete($idRuta): array
{
    [$pedido, $t] = exigir_tienda_pedido($idRuta);
    if (!a_bool(valor("SELECT EXISTS (SELECT 1 FROM pedido_items WHERE pedido_id = ? AND tipo = 'paquete')", [$pedido['id']]))) {
        throw new ErrorHttp(409, 'En un pedido de una tienda, el avance se marca en cada artículo.');
    }
    if ($t['recibido_en'] === null) throw new ErrorHttp(409, 'Primero confirma que te llegó el WhatsApp.');
    if ($pedido['estado'] === 'pagado') throw new ErrorHttp(409, 'Este pedido ya está entregado y pagado.');
    return [$pedido, $t];
}

// Lista nueva de artículos de un pedido en proceso. El servidor pone precios y revisa que cada artículo sea
// de la tienda del pedido (que es de quien edita). Un pedido de paquete solo lleva paquetes.
function leer_lineas_nuevas(array $pedido, $lista): array
{
    if (!js_lista($lista)) throw dato_invalido('La lista de artículos no es válida.');
    if (!$lista) throw dato_invalido('Un pedido necesita al menos un artículo. Si ya no lo quieren, cancela el pedido.');
    if (count($lista) > MAX_PRODUCTOS) throw dato_invalido('Un pedido puede tener hasta ' . MAX_PRODUCTOS . ' artículos.');
    $deTienda = $pedido['stand_id'] !== null;
    $porClave = [];
    foreach ($lista as $item) {
        $objeto = is_array($item) && !array_is_list($item);
        $tipo = $objeto ? ($item['tipo'] ?? null) : null;
        $id = $objeto ? id_valido($item['id'] ?? null) : null;
        $cantidad = $objeto ? js_numero($item['cantidad'] ?? NAN) : NAN;
        if ($tipo !== ($deTienda ? 'producto' : 'paquete') || !$id || !js_entero($cantidad) || $cantidad < 1 || $cantidad > MAX_PIEZAS) {
            throw dato_invalido($deTienda ? 'Revisa los artículos: cada uno necesita una cantidad de 1 a ' . MAX_PIEZAS . '.'
                                          : 'Un pedido de paquete solo puede llevar paquetes.');
        }
        $color = isset($item['color']) ? id_valido($item['color']) : null;
        if (isset($item['color']) && !$color) throw dato_invalido('El color no es válido.');
        $colores = [];
        if (!$deTienda && isset($item['colores'])) {
            if (!is_array($item['colores']) || array_is_list($item['colores']) && $item['colores']) throw dato_invalido('Los colores del paquete no son válidos.');
            foreach ($item['colores'] as $prod => $col) {
                $p = id_valido($prod);
                $c = $col === null || $col === '' ? null : id_valido($col);
                if (!$p || ($col !== null && $col !== '' && !$c)) throw dato_invalido('Los colores del paquete no son válidos.');
                if ($c) $colores[$p] = $c;
            }
        }
        ksort($colores); // dos combinaciones de color del mismo paquete son dos renglones
        $clave = "$tipo-$id-" . ($color ?? 0) . ($colores ? '-k' . implode('.', $colores) : '');
        $previo = $porClave[$clave]['cantidad'] ?? 0;
        $porClave[$clave] = ['tipo' => $tipo, 'id' => $id, 'color' => $color, 'cantidad' => $previo + (int) $cantidad, 'colores' => $colores];
    }
    $items = array_values($porClave);
    if (array_sum(array_column($items, 'cantidad')) > MAX_PIEZAS) throw dato_invalido('Un pedido puede tener hasta ' . MAX_PIEZAS . ' piezas.');

    $ids = array_values(array_unique(array_column($items, 'id')));
    $lineas = [];
    if ($deTienda) {
        $productos = filas("SELECT id, stand_id, subcategoria_id, nombre, precio FROM productos
                            WHERE id IN (" . marcas($ids) . ") AND tipo = 'producto' AND precio_modo = 'fijo'", $ids);
        foreach ($productos as &$p) $p['precio'] = (float) $p['precio'];
        unset($p);
        $colores = filas('SELECT id, producto_id, nombre FROM producto_colores WHERE producto_id IN (' . marcas($ids) . ')', $ids);
        $ofertas = ofertas_de_hoy([$pedido['stand_id']]);
        foreach ($items as $i) {
            $p = null;
            foreach ($productos as $x) if ($x['id'] === $i['id']) $p = $x;
            if (!$p) throw dato_invalido('Uno de los artículos ya no existe o no se vende con precio fijo.');
            // Solo artículos de la tienda del pedido: un encargado de Ropa no agrega nada de Regalos
            if ($p['stand_id'] !== $pedido['stand_id'] || !puede_editar_stand($p['stand_id'])) {
                throw new ErrorHttp(403, "{$p['nombre']} no es de la tienda de este pedido.");
            }
            $suyos = array_values(array_filter($colores, fn($c) => $c['producto_id'] === $p['id']));
            $color = null;
            foreach ($suyos as $c) if ($c['id'] === $i['color']) $color = $c;
            if ($suyos && !$color) throw dato_invalido("Elige el color de {$p['nombre']}.");
            if (!$suyos && $i['color']) throw dato_invalido("{$p['nombre']} no tiene colores.");
            $mejor = mejor_precio($p, $ofertas, $i['cantidad']);
            $lineas[] = ['tipo' => 'producto', 'id' => $p['id'], 'color' => $color['id'] ?? null, 'producto' => $p['nombre'],
                'nombre' => $color ? "{$p['nombre']} ({$color['nombre']})" : $p['nombre'], 'cantidad' => $i['cantidad'],
                'subcategoria_id' => $p['subcategoria_id'], 'oferta' => $mejor['oferta'] !== null,
                'precio' => $p['precio'], 'subtotal' => $mejor['total']];
        }
        return $lineas;
    }
    $promos = filas('SELECT id, titulo, precio FROM promociones WHERE id IN (' . marcas($ids) . ')', $ids);
    $contenido = filas('SELECT i.promocion_id, i.producto_id FROM promocion_items i WHERE i.promocion_id IN (' . marcas($ids) . ')', $ids);
    $idsProd = array_values(array_unique(array_column($contenido, 'producto_id')));
    $colores = $idsProd ? filas('SELECT id, producto_id FROM producto_colores WHERE producto_id IN (' . marcas($idsProd) . ')', $idsProd) : [];
    foreach ($items as $i) {
        $promo = null;
        foreach ($promos as $x) if ($x['id'] === $i['id']) $promo = $x;
        if (!$promo) throw dato_invalido('Uno de los paquetes ya no existe.');
        $suyos = array_column(array_filter($contenido, fn($c) => $c['promocion_id'] === $promo['id']), 'producto_id');
        foreach ($i['colores'] as $prod => $col) {
            $valido = in_array($prod, $suyos, true) && array_filter($colores, fn($c) => $c['id'] === $col && $c['producto_id'] === $prod);
            if (!$valido) throw dato_invalido("Un color elegido no es de un producto del paquete {$promo['titulo']}.");
        }
        $precio = (float) $promo['precio'];
        $lineas[] = ['tipo' => 'paquete', 'id' => $promo['id'], 'nombre' => $promo['titulo'], 'cantidad' => $i['cantidad'],
            'precio' => $precio, 'subtotal' => redondear($precio * $i['cantidad']), 'colores_paquete' => $i['colores']];
    }
    return $lineas;
}

function cambio_porcentaje(float $actual, float $anterior): ?int
{
    if (!$anterior) return $actual ? null : 0; // null = no hay con qué comparar
    return (int) floor((($actual - $anterior) / $anterior) * 100 + 0.5);
}

// Fecha local (CDMX) de un DATETIME en UTC
function dia_local(string $utc): string
{
    return (new DateTimeImmutable($utc, new DateTimeZone('UTC')))->setTimezone(new DateTimeZone(DESFASE_MX))->format('Y-m-d');
}

function rutas_pedidos(): void
{
    // ================= Guardar un pedido (con cuenta) =================
    post('/api/pedidos', function () {
        // Holgado porque muchos estudiantes entran desde la misma IP de la escuela
        limitar('pedidos', 40, UNA_HORA, 'Enviaste muchos pedidos seguidos. Espera un rato y vuelve a intentar.');
        $clave = is_string(campo('clave')) ? campo('clave') : '';
        if (!preg_match('/^(tienda|paquete)-([1-9][0-9]{0,9})$/', $clave, $m)) throw dato_invalido('El pedido no es válido.');
        // Sin captcha: ya pide cuenta (entrar pasó por Turnstile y el código por correo) y lo frenan los límites.
        // Con captcha, el pedido se guardaba después de abrir WhatsApp y en el celular se quedaba sin guardar
        // (el navegador o la app quedan en segundo plano). El campo "captcha" de las apps viejas se ignora.
        $cliente = requiere_comprador();

        $folio = campo('folio');
        if ($folio !== null && (!is_string($folio) || !preg_match(FOLIO_VALIDO, $folio))) throw dato_invalido('El folio del pedido no es válido.');
        $carrito = leer_carrito(cuerpo());
        $codigos = $cliente ? leer_codigos(cuerpo()) : [];
        $buscar = function (array $calculo) use ($clave): array {
            foreach ($calculo['grupos'] as $g) if ($g['clave'] === $clave) return $g;
            throw dato_invalido('Ese pedido ya no está disponible. Recarga el carrito.');
        };
        $grupo = $buscar(calcular_carrito($carrito)); // sin códigos: solo para revisar; el total sale dentro de la transacción

        $respuesta = fn(array $p, array $extra = []) => ['id' => (int) $p['id'], 'folio' => $p['folio'], 'estado' => $p['estado'], 'total' => (float) $p['total'],
            'codigo' => $p['codigo'], 'descuento' => (float) $p['descuento'], ...$extra];
        // El mismo folio de la misma cuenta es el mismo pedido (reintento de la red). De otra cuenta, no se dice de quién es.
        if ($folio !== null && ($p = fila('SELECT id, folio, estado, total, codigo, descuento, cliente_id FROM pedidos WHERE folio = ?', [$folio]))) {
            if ($cliente && $p['cliente_id'] === $cliente['id']) return $respuesta($p, ['repetido' => true]);
            throw new ErrorHttp(409, 'No se pudo guardar el pedido. Recarga el carrito y vuelve a intentar.');
        }

        $piezas = array_sum(array_column($grupo['items'], 'cantidad'));
        if ($piezas > MAX_PIEZAS || count($grupo['items']) > MAX_PRODUCTOS) {
            throw dato_invalido('Un pedido puede tener hasta ' . MAX_PIEZAS . ' piezas y ' . MAX_PRODUCTOS . ' productos. Para más, escríbele a la tienda.');
        }

        // Sin folio (app vieja), el mismo pedido de la misma cuenta en 10 minutos es el mismo (se tocó dos veces el botón).
        // Con folio, el reintento ya se reconoció arriba y un folio nuevo es otro mensaje de WhatsApp: otro pedido.
        // Se guarda una huella con HMAC. La IP solo se usa con las cuentas en pausa.
        $huella = hash_hmac('sha256', json_encode([$cliente ? "cliente:{$cliente['id']}" : ip_cliente(), $clave,
            array_map(fn($i) => [$i['tipo'], $i['id'], $i['color']['id'] ?? null, $i['cantidad'], array_column($i['colores'] ?? [], 'id')], $grupo['items']), $codigos],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), config('secreto'));
        $previo = $folio !== null ? null : fila("SELECT id, folio, estado, total, codigo, descuento FROM pedidos WHERE huella = ? AND estado <> 'cancelado'
                        AND creado_en > UTC_TIMESTAMP(6) - INTERVAL 10 MINUTE ORDER BY id DESC LIMIT 1", [$huella]);
        if ($previo) return $respuesta($previo, ['repetido' => true]);

        // Por cuenta, contado antes de guardar y en una sola consulta (varias peticiones a la vez no pasan del tope)
        if ($cliente && limite_sumar_clave('pedidos-cuenta', hash_hmac('sha256', "cliente:{$cliente['id']}", (string) config('secreto')), UNA_HORA) > MAX_PEDIDOS_POR_CUENTA) {
            throw new ErrorHttp(429, 'Mandaste muchos pedidos seguidos. Espera un rato y vuelve a intentar.');
        }

        $ultimaHora = (int) valor('SELECT COUNT(*) FROM pedidos WHERE creado_en > UTC_TIMESTAMP(6) - INTERVAL 1 HOUR');
        if ($ultimaHora >= MAX_PEDIDOS_POR_HORA) throw new ErrorHttp(429, 'Hay demasiados pedidos en este momento. Tu pedido se manda igual por WhatsApp.');
        // Con las cuentas en pausa (pedidos sin cuenta) vuelve el tope de antes: no hay tope por cuenta que frene
        if (!$cliente && (int) valor('SELECT COUNT(*) FROM pedidos WHERE cliente_id IS NULL AND creado_en > UTC_TIMESTAMP(6) - INTERVAL 1 HOUR') >= MAX_PEDIDOS_SIN_CUENTA_HORA) {
            throw new ErrorHttp(429, 'Hay demasiados pedidos en este momento. Tu pedido se manda igual por WhatsApp.');
        }

        $id = (int) $m[2];
        try {
            $nuevo = en_transaccion(function () use ($m, $id, $carrito, $codigos, $buscar, $piezas, $huella, $cliente, $folio) {
                // Con los códigos apartados, el descuento se calcula aquí: dos personas no se llevan el último uso
                bloquear_codigos($codigos);
                $calculo = calcular_carrito($carrito, $codigos, $cliente);
                $grupo = $buscar($calculo);
                $uso = $calculo['usos'][$grupo['clave']] ?? null;
                $usoId = $uso ? abrir_uso($uso, $cliente) : null;
                $items = array_map(function ($i) {
                    $item = ['tipo' => $i['tipo'], 'id' => $i['id'], 'nombre' => $i['nombre'], 'cantidad' => $i['cantidad'], 'subtotal' => $i['subtotal']];
                    if (!empty($i['color'])) $item += ['color' => $i['color']['id'], 'producto' => $i['producto']];
                    return $item;
                }, $grupo['items']);
                q("INSERT INTO pedidos (folio, stand_id, promocion_id, cliente_id, items, total, piezas, huella, estado, codigo_uso_id, codigo, descuento)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'por_confirmar', ?, ?, ?)",
                  [$folio ?? folio_nuevo(), $m[1] === 'tienda' ? $id : null, $m[1] === 'paquete' ? $id : null, $cliente['id'] ?? null,
                   json_encode($items, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $grupo['total'], $piezas, $huella,
                   $usoId, $grupo['codigo'], $grupo['descuento_codigo']]);
                $pedidoId = ultimo_id();
                foreach ($grupo['items'] as $orden => $i) {
                    q('INSERT INTO pedido_items (pedido_id, tipo, producto_id, color_id, promocion_id, nombre, cantidad, precio, subtotal, orden)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                      [$pedidoId, $i['tipo'], $i['tipo'] === 'producto' ? $i['id'] : null, $i['color']['id'] ?? null, $i['tipo'] === 'paquete' ? $i['id'] : null,
                       mb_substr($i['nombre'], 0, 160), $i['cantidad'], $i['precio'], $i['subtotal'], $orden]);
                    $lineaId = ultimo_id();
                    foreach ($i['colores'] ?? [] as $c) {
                        q('INSERT INTO pedido_paquete_colores (pedido_item_id, producto_id, color_id) VALUES (?, ?, ?)', [$lineaId, $c['producto_id'], $c['id']]);
                    }
                }
                foreach ($grupo['contactos'] as $c) q('INSERT INTO pedido_tiendas (pedido_id, stand_id) VALUES (?, ?)', [$pedidoId, $c['stand_id']]);
                return ['pedido' => fila('SELECT id, folio, estado, total, codigo, descuento FROM pedidos WHERE id = ?', [$pedidoId]), 'codigos' => $calculo['codigos']];
            });
        } catch (PDOException $e) {
            // Dos envíos del mismo folio a la vez: ganó el otro, y es el mismo pedido
            $p = $folio !== null && $cliente && ($e->errorInfo[1] ?? null) === 1062
                ? fila('SELECT id, folio, estado, total, codigo, descuento FROM pedidos WHERE folio = ? AND cliente_id = ?', [$folio, $cliente['id']]) : null;
            if (!$p) throw $e;
            return $respuesta($p, ['repetido' => true]);
        }
        avisar_tienda((int) $nuevo['pedido']['id']); // a los vendedores de la tienda, después de responder (app/notificaciones.php)
        $extra = [];
        if ($codigos) {
            $extra['codigo_aplicado'] = $nuevo['pedido']['codigo'] !== null;
            $extra['codigos'] = $nuevo['codigos'];
        }
        return json_respuesta($respuesta($nuevo['pedido'], $extra), 201);
    });

    // ================= Necutools: lista de pedidos =================
    get('/api/admin/pedidos', function () {
        requiere_admin();
        $tienda = tienda_filtro(consulta('tienda'));
        $estado = consulta('estado') !== null && consulta('estado') !== '' ? v_opcion(consulta('estado'), ESTADOS_PEDIDO, 'un estado') : null;
        // etapa: las pestañas de Necutools. estado: el filtro de las apps 3.2.0 o anteriores (sigue igual)
        $etapa = consulta('etapa') !== null && consulta('etapa') !== '' ? v_opcion(consulta('etapa'), ETAPAS_PEDIDO, 'una pestaña') : null;
        $pagina = v_entero(consulta('pagina'), 'La página', 1, 9999, 1);
        [$alcance, $params] = alcance_pedidos($tienda, tiendas_de_admin());
        $filtro = "WHERE $alcance";
        $paramsFiltro = $params;
        // El enlace del mensaje de WhatsApp: ?folio=. Solo sale si es de sus tiendas; si no, la lista llega vacía.
        $folio = consulta('folio');
        if ($folio !== null && $folio !== '') {
            $filtro .= ' AND pe.folio = ?';
            $paramsFiltro[] = is_string($folio) && preg_match(FOLIO_VALIDO, $folio) ? $folio : '-';
        }
        if ($estado !== null) {
            $filtro .= ' AND pe.estado = ?';
            $paramsFiltro[] = $estado;
        }
        if ($etapa !== null) {
            $filtro .= ' AND ' . ETAPA_SQL . ' = ?';
            $paramsFiltro[] = $etapa;
        }
        // Las pestañas activas, del más viejo al más nuevo; lo terminado, del más nuevo al más viejo
        $orden = in_array($etapa, ETAPAS_ACTIVAS, true) ? 'pe.creado_en ASC, pe.id ASC' : 'pe.creado_en DESC, pe.id DESC';
        $lista = filas('SELECT ' . COLUMNAS_PEDIDO . ' ' . UNIR_PEDIDO . " $filtro ORDER BY $orden LIMIT " . PEDIDOS_POR_PAGINA . ' OFFSET ?',
            [...$paramsFiltro, ($pagina - 1) * PEDIDOS_POR_PAGINA]);
        // Contador de cada pestaña (sin el folio ni la pestaña elegida)
        $etapas = array_fill_keys(ETAPAS_PEDIDO, 0);
        foreach (filas('SELECT ' . ETAPA_SQL . " AS etapa, COUNT(*) AS n FROM pedidos pe WHERE $alcance GROUP BY etapa", $params) as $e) $etapas[$e['etapa']] = (int) $e['n'];
        // "pendientes" = nuevos y en preparación (el contador del menú de Necutools)
        $pendientes = $etapas['nuevos'] + $etapas['preparacion'];
        $total = (int) valor("SELECT COUNT(*) FROM pedidos pe $filtro", $paramsFiltro);
        $lineas = lineas_de_pedidos(array_column($lista, 'id'));
        $tiendasPedido = tiendas_de_pedidos(array_column($lista, 'id'));
        return [
            'pedidos' => array_map(fn($f) => pedido_admin($f, $lineas[$f['id']] ?? [], $tiendasPedido[$f['id']] ?? []), $lista), 'pagina' => $pagina,
            'paginas' => max(1, (int) ceil($total / PEDIDOS_POR_PAGINA)), 'total' => $total, 'pendientes' => $pendientes, 'etapas' => $etapas,
        ];
    });

    // ================= Necutools: cambiar estado o nota =================
    put('/api/admin/pedidos/:id', function ($idRuta) {
        $admin = requiere_admin();
        $estadoNuevo = existe('estado') ? v_opcion(campo('estado'), ESTADOS_PEDIDO, 'un estado') : null;
        $notaNueva = existe('nota') ? (v_texto(campo('nota'), 'la nota', 200) ?: null) : null;
        $r = en_transaccion(function () use ($admin, $idRuta, $estadoNuevo, $notaNueva) {
            $pedido = exigir_pedido_admin($admin, $idRuta, true);
            $id = $pedido['id'];
            $antes = $pedido['estado'];
            $estado = $estadoNuevo ?? $antes;
            $nota = existe('nota') ? $notaNueva : $pedido['nota'];
            if ($estado !== $antes) {
                if (!in_array($estado, TRANSICIONES_PEDIDO[$antes] ?? [], true)) {
                    throw new ErrorHttp(409, 'Un pedido cancelado primero se reabre (pasa a en proceso) y después se marca como pagado.');
                }
                if ($antes === 'pagado') devolver_stock($id, $admin);
                if ($estado === 'pagado') descontar_stock($id, $admin);
                // Si ya lo atienden o lo cobraron, el mensaje les llegó (también al reabrir uno cancelado sin confirmar)
                if ($estado !== 'cancelado') {
                    q('UPDATE pedido_tiendas SET recibido_en = UTC_TIMESTAMP(6), recibido_por = ? WHERE pedido_id = ? AND recibido_en IS NULL', [$admin['id'], $id]);
                }
            }
            // Cambiar de estado cuenta como avance; si vuelve a estar activo, regresa a la lista (sale de Archivados)
            q('UPDATE pedidos SET estado = ?, nota = ?, actualizado_en = UTC_TIMESTAMP(6), avance_en = IF(? , UTC_TIMESTAMP(6), avance_en),
                 archivado_en = IF(? , NULL, archivado_en), archivado_por = IF(?, NULL, archivado_por) WHERE id = ?',
              [$estado, $nota, (int) ($estado !== $antes), (int) ($estado === 'en_proceso'), (int) ($estado === 'en_proceso'), $id]);
            anotar($admin, 'editar', 'pedidos', $id, ($estado !== $antes ? "$antes → $estado" : $estado) . ($nota ? ", nota: $nota" : ''));
            return ['id' => $id, 'estado' => $estado, 'nota' => $nota, 'cambio_estado' => $estado !== $antes, 'confirmado' => $antes === 'por_confirmar' && $estado === 'en_proceso',
                    'nota_nueva' => $nota !== null && $nota !== $pedido['nota']];
        });
        // Al cliente, después de guardar: un aviso por el estado y otro si la nota es nueva o cambió
        if ($r['cambio_estado']) avisar_cliente($r['id'], $r['confirmado'] ? 'confirmado' : 'estado');
        if ($r['nota_nueva']) avisar_cliente($r['id'], 'nota');
        return ['id' => $r['id'], 'estado' => $r['estado'], 'nota' => $r['nota']];
    });

    // ================= Necutools: "Me llegó el WhatsApp" y "Mi parte está lista" =================
    // Solo por POST y con sesión: abrir el enlace del mensaje (o su vista previa) no confirma nada.
    post('/api/admin/pedidos/:id/recibido', function ($idRuta) {
        $admin = requiere_admin();
        $r = en_transaccion(function () use ($admin, $idRuta) {
            [$pedido, $t] = exigir_tienda_pedido($idRuta);
            if ($t['recibido_en'] === null) {
                q('UPDATE pedido_tiendas SET recibido_en = UTC_TIMESTAMP(6), recibido_por = ? WHERE pedido_id = ? AND stand_id = ?', [$admin['id'], $pedido['id'], $t['stand_id']]);
                anotar($admin, 'editar', 'pedidos', $pedido['id'], 'Confirmó que le llegó el WhatsApp');
            }
            $faltan = (int) valor('SELECT COUNT(*) FROM pedido_tiendas WHERE pedido_id = ? AND recibido_en IS NULL', [$pedido['id']]);
            $confirmado = $pedido['estado'] === 'por_confirmar' && !$faltan;
            if ($confirmado) q("UPDATE pedidos SET estado = 'en_proceso', actualizado_en = UTC_TIMESTAMP(6), avance_en = UTC_TIMESTAMP(6) WHERE id = ?", [$pedido['id']]);
            return ['id' => $pedido['id'], 'estado' => $confirmado ? 'en_proceso' : $pedido['estado'], 'faltan' => $faltan, 'confirmado' => $confirmado];
        });
        if ($r['confirmado']) avisar_cliente($r['id'], 'confirmado');
        unset($r['confirmado']);
        return $r;
    });

    post('/api/admin/pedidos/:id/listo', function ($idRuta) {
        $admin = requiere_admin();
        $r = en_transaccion(function () use ($admin, $idRuta) {
            [$pedido, $t] = exigir_parte_paquete($idRuta);
            $nueva = $t['listo_en'] === null;
            if ($nueva) {
                q('UPDATE pedido_tiendas SET listo_en = UTC_TIMESTAMP(6), listo_por = ?, preparando_en = COALESCE(preparando_en, UTC_TIMESTAMP(6)) WHERE pedido_id = ? AND stand_id = ?',
                  [$admin['id'], $pedido['id'], $t['stand_id']]);
                q('UPDATE pedidos SET avance_en = UTC_TIMESTAMP(6) WHERE id = ?', [$pedido['id']]);
                anotar($admin, 'editar', 'pedidos', $pedido['id'], 'Su parte está lista');
            }
            $faltan = (int) valor('SELECT COUNT(*) FROM pedido_tiendas WHERE pedido_id = ? AND listo_en IS NULL', [$pedido['id']]);
            return ['id' => $pedido['id'], 'estado' => $pedido['estado'], 'faltan' => $faltan, 'avisar' => $nueva && !$faltan];
        });
        if ($r['avisar']) avisar_cliente($r['id'], 'listo');
        unset($r['avisar']);
        return $r;
    });

    post('/api/admin/pedidos/:id/preparando', function ($idRuta) {
        $admin = requiere_admin();
        $deshacer = v_booleano(campo('deshacer'), false);
        return en_transaccion(function () use ($admin, $idRuta, $deshacer) {
            [$pedido, $t] = exigir_parte_paquete($idRuta);
            if ($deshacer) {
                // Regresa la parte a "sin empezar" (también si ya estaba lista)
                if ($t['preparando_en'] !== null || $t['listo_en'] !== null) {
                    q('UPDATE pedido_tiendas SET preparando_en = NULL, preparando_por = NULL, listo_en = NULL, listo_por = NULL WHERE pedido_id = ? AND stand_id = ?', [$pedido['id'], $t['stand_id']]);
                    q('UPDATE pedidos SET avance_en = UTC_TIMESTAMP(6) WHERE id = ?', [$pedido['id']]);
                    anotar($admin, 'editar', 'pedidos', $pedido['id'], 'Su parte regresó a sin empezar');
                }
            } elseif ($t['preparando_en'] === null) {
                q('UPDATE pedido_tiendas SET preparando_en = UTC_TIMESTAMP(6), preparando_por = ? WHERE pedido_id = ? AND stand_id = ?', [$admin['id'], $pedido['id'], $t['stand_id']]);
                q('UPDATE pedidos SET avance_en = UTC_TIMESTAMP(6) WHERE id = ?', [$pedido['id']]);
                anotar($admin, 'editar', 'pedidos', $pedido['id'], 'Empezó su parte');
            }
            return ['id' => $pedido['id'], 'estado' => $pedido['estado']];
        });
    });

    // ================= Necutools: avance por artículo (piezas en preparación y listas) =================
    // {lineas: [{linea, en_preparacion, listas}]} o {todo: "listo" | "sin_empezar"}. Solo en proceso y en pedidos de una
    // tienda (los paquetes van por tienda). Si todo queda listo, al cliente le llega el aviso.
    put('/api/admin/pedidos/:id/avance', function ($idRuta) {
        $admin = requiere_admin();
        $todo = existe('todo') ? v_opcion(campo('todo'), ['listo', 'sin_empezar'], 'el avance') : null;
        $lista = campo('lineas');
        if ($todo === null && (!js_lista($lista) || !$lista || count($lista) > MAX_PRODUCTOS)) throw dato_invalido('La lista de artículos no es válida.');
        $r = en_transaccion(function () use ($admin, $idRuta, $todo, $lista) {
            $pedido = exigir_pedido_admin($admin, $idRuta, true);
            if ($pedido['stand_id'] === null) {
                $paquete = a_bool(fila('SELECT ' . ES_PAQUETE_SQL . ' AS paquete FROM pedidos pe WHERE pe.id = ?', [$pedido['id']])['paquete']);
                throw new ErrorHttp(409, $paquete ? 'En los paquetes, cada tienda marca su parte.'
                    : 'La tienda de este pedido ya no existe. Márcalo como entregado y pagado, o cancélalo.');
            }
            if ($pedido['estado'] === 'por_confirmar') throw new ErrorHttp(409, 'Primero confirma que te llegó el WhatsApp.');
            if ($pedido['estado'] !== 'en_proceso') {
                throw new ErrorHttp(409, $pedido['estado'] === 'pagado' ? 'Este pedido ya está entregado y pagado. Si falta algo, regrésalo a en proceso.' : 'Este pedido está cancelado. Reábrelo primero.');
            }
            $actuales = [];
            foreach (filas('SELECT id, nombre, cantidad, en_preparacion, listas FROM pedido_items WHERE pedido_id = ? FOR UPDATE', [$pedido['id']]) as $l) $actuales[$l['id']] = $l;
            $nuevos = [];
            if ($todo !== null) {
                foreach ($actuales as $id => $l) $nuevos[$id] = $todo === 'listo' ? [0, (int) $l['cantidad']] : [0, 0];
            } else {
                foreach ($lista as $item) {
                    $objeto = is_array($item) && !array_is_list($item);
                    $id = $objeto ? id_valido($item['linea'] ?? null) : null;
                    if (!$id || !isset($actuales[$id]) || isset($nuevos[$id])) throw dato_invalido('Uno de los artículos no es de este pedido.');
                    $prep = js_numero($item['en_preparacion'] ?? NAN);
                    $listas = js_numero($item['listas'] ?? NAN);
                    $cantidad = (int) $actuales[$id]['cantidad'];
                    if (!js_entero($prep) || !js_entero($listas) || $prep < 0 || $listas < 0 || $prep + $listas > $cantidad) {
                        throw dato_invalido("Revisa {$actuales[$id]['nombre']}: las piezas en preparación y listas no pueden pasar de $cantidad.");
                    }
                    $nuevos[$id] = [(int) $prep, (int) $listas];
                }
            }
            $cambios = [];
            foreach ($nuevos as $id => [$prep, $listas]) {
                $l = $actuales[$id];
                if ((int) $l['en_preparacion'] === $prep && (int) $l['listas'] === $listas) continue;
                q('UPDATE pedido_items SET en_preparacion = ?, listas = ? WHERE id = ?', [$prep, $listas, $id]);
                $cambios[] = "{$l['nombre']}: $listas de {$l['cantidad']} listas, $prep en preparación";
            }
            $listo = ['listo' => false, 'nuevo' => false];
            if ($cambios) {
                q('UPDATE pedidos SET avance_en = UTC_TIMESTAMP(6) WHERE id = ?', [$pedido['id']]);
                $listo = sincronizar_avance($pedido['id']);
                anotar($admin, 'editar', 'pedido_items', $pedido['id'], 'Avance: ' . implode('; ', $cambios));
            }
            $f = fila('SELECT ' . COLUMNAS_PEDIDO . ' ' . UNIR_PEDIDO . ' WHERE pe.id = ?', [$pedido['id']]);
            return ['pedido' => pedido_admin($f, lineas_de_pedidos([$pedido['id']])[$pedido['id']] ?? [], tiendas_de_pedidos([$pedido['id']])[$pedido['id']] ?? []),
                    'avisar' => $listo['nuevo']];
        });
        if ($r['avisar']) avisar_cliente($r['pedido']['id'], 'listo');
        return $r['pedido'];
    });

    // ================= Necutools: "Quitar de mi lista" (archivar) =================
    // Solo entregados o cancelados. El cliente lo sigue viendo en Mis pedidos y las ventas lo siguen contando.
    post('/api/admin/pedidos/:id/archivar', function ($idRuta) {
        $admin = requiere_admin();
        return en_transaccion(function () use ($admin, $idRuta) {
            $pedido = exigir_pedido_admin($admin, $idRuta, true);
            if (!in_array($pedido['estado'], ['pagado', 'cancelado'], true)) {
                throw new ErrorHttp(409, 'Solo se quitan de la lista los pedidos entregados o cancelados.');
            }
            if (ejecutar('UPDATE pedidos SET archivado_en = UTC_TIMESTAMP(6), archivado_por = ? WHERE id = ? AND archivado_en IS NULL', [$admin['id'], $pedido['id']])) {
                anotar($admin, 'editar', 'pedidos', $pedido['id'], 'Lo quitó de la lista (archivado)');
            }
            return ['id' => $pedido['id'], 'archivado' => true];
        });
    });

    post('/api/admin/pedidos/:id/desarchivar', function ($idRuta) {
        $admin = requiere_admin();
        return en_transaccion(function () use ($admin, $idRuta) {
            $pedido = exigir_pedido_admin($admin, $idRuta, true);
            if (ejecutar('UPDATE pedidos SET archivado_en = NULL, archivado_por = NULL WHERE id = ? AND archivado_en IS NOT NULL', [$pedido['id']])) {
                anotar($admin, 'editar', 'pedidos', $pedido['id'], 'Lo regresó a la lista');
            }
            return ['id' => $pedido['id'], 'archivado' => false];
        });
    });

    // ================= Necutools: lo que falta conseguir de los pedidos activos =================
    // Por producto y color: piezas pedidas, las que ya tiene, en preparación y sin empezar, más el stock de hoy. Los
    // pedidos por confirmar se cuentan aparte (podrían no llegar). Los paquetes suman lo de las tiendas que no terminan.
    get('/api/admin/pedidos/por-conseguir', function () {
        requiere_admin();
        $tienda = tienda_filtro(consulta('tienda'));
        [$alcance, $params] = en_alcance('pe', $tienda, tiendas_de_admin());
        $deTienda = filas("SELECT pe.id AS pedido, pe.estado, pe.stand_id, s.nombre AS tienda, pi.producto_id, pi.color_id, pi.nombre,
                                  pi.cantidad, pi.en_preparacion, pi.listas, p.id AS existe, p.nombre AS producto, c.nombre AS color,
                                  COALESCE(c.stock, IF(EXISTS (SELECT 1 FROM producto_colores x WHERE x.producto_id = p.id), NULL, p.stock)) AS stock
                           FROM pedido_items pi JOIN pedidos pe ON pe.id = pi.pedido_id JOIN stands s ON s.id = pe.stand_id
                           LEFT JOIN productos p ON p.id = pi.producto_id LEFT JOIN producto_colores c ON c.id = pi.color_id
                           WHERE pi.tipo = 'producto' AND pe.estado IN ('por_confirmar', 'en_proceso') AND pe.archivado_en IS NULL AND $alcance", $params);
        [$alcanceP, $paramsP] = en_alcance('p', $tienda, tiendas_de_admin());
        $dePaquete = filas("SELECT pe.id AS pedido, pe.estado, p.stand_id, s.nombre AS tienda, p.id AS producto_id, pc.color_id, p.nombre,
                                   i.cantidad * pi.cantidad AS cantidad, IF(pt.preparando_en IS NULL, 0, i.cantidad * pi.cantidad) AS en_preparacion, 0 AS listas,
                                   p.id AS existe, p.nombre AS producto, c.nombre AS color,
                                   COALESCE(c.stock, IF(EXISTS (SELECT 1 FROM producto_colores x WHERE x.producto_id = p.id), NULL, p.stock)) AS stock
                            FROM pedido_items pi JOIN pedidos pe ON pe.id = pi.pedido_id
                            JOIN promocion_items i ON i.promocion_id = pi.promocion_id JOIN productos p ON p.id = i.producto_id JOIN stands s ON s.id = p.stand_id
                            JOIN pedido_tiendas pt ON pt.pedido_id = pe.id AND pt.stand_id = p.stand_id AND pt.listo_en IS NULL
                            LEFT JOIN pedido_paquete_colores pc ON pc.pedido_item_id = pi.id AND pc.producto_id = p.id
                            LEFT JOIN producto_colores c ON c.id = pc.color_id
                            WHERE pi.tipo = 'paquete' AND pe.estado IN ('por_confirmar', 'en_proceso') AND pe.archivado_en IS NULL AND $alcanceP", $paramsP);
        $filas = [];
        foreach ([...$deTienda, ...$dePaquete] as $f) {
            $k = ($f['producto_id'] ?? 'x' . $f['nombre']) . '-' . ($f['color_id'] ?? 0);
            $nombre = $f['existe'] ? ($f['color'] ? "{$f['producto']} ({$f['color']})" : $f['producto']) : $f['nombre'];
            $filas[$k] ??= ['producto_id' => $f['existe'] ? $f['producto_id'] : null, 'color_id' => $f['color_id'], 'nombre' => $nombre,
                'tienda' => $f['tienda'], 'existe' => (bool) $f['existe'], 'stock' => $f['stock'] === null ? null : (int) $f['stock'],
                'pedidos' => [], 'piezas' => 0, 'listas' => 0, 'en_preparacion' => 0, 'sin_empezar' => 0, 'por_confirmar' => 0];
            $cantidad = (int) $f['cantidad'];
            if ($f['estado'] === 'por_confirmar') {
                $filas[$k]['por_confirmar'] += $cantidad;
                continue;
            }
            $filas[$k]['pedidos'][$f['pedido']] = true;
            $filas[$k]['piezas'] += $cantidad;
            $filas[$k]['listas'] += (int) $f['listas'];
            $filas[$k]['en_preparacion'] += (int) $f['en_preparacion'];
            $filas[$k]['sin_empezar'] += $cantidad - (int) $f['listas'] - (int) $f['en_preparacion'];
        }
        $filas = array_values(array_map(fn($f) => [...$f, 'pedidos' => count($f['pedidos'])], $filas));
        usort($filas, fn($a, $b) => ($b['sin_empezar'] <=> $a['sin_empezar']) ?: ($b['en_preparacion'] <=> $a['en_preparacion']) ?: comparar_texto($a['nombre'], $b['nombre']));
        return ['productos' => $filas];
    });

    // ================= Necutools: cambiar los artículos de un pedido en proceso =================
    put('/api/admin/pedidos/:id/items', function ($idRuta) {
        $admin = requiere_admin();
        $lista = campo('items');
        $r = en_transaccion(function () use ($admin, $idRuta, $lista) {
            $pedido = exigir_pedido_admin($admin, $idRuta, true);
            if ($pedido['estado'] !== 'en_proceso') throw new ErrorHttp(409, $pedido['estado'] === 'por_confirmar' ? 'Primero confirma que te llegó el WhatsApp.' : 'Solo se puede editar un pedido en proceso. Si está pagado, regrésalo a en proceso.');
            $lineas = leer_lineas_nuevas($pedido, $lista);
            $antes = array_map(fn($l) => "{$l['cantidad']} × {$l['nombre']}", lineas_de_pedidos([$pedido['id']])[$pedido['id']] ?? []);
            $listo = guardar_lineas($pedido['id'], $lineas);
            $despues = array_map(fn($l) => "{$l['cantidad']} × {$l['nombre']}", $lineas);
            anotar($admin, 'editar', 'pedido_items', $pedido['id'], 'Antes: ' . implode(', ', $antes) . '. Ahora: ' . implode(', ', $despues));
            $f = fila('SELECT ' . COLUMNAS_PEDIDO . ' ' . UNIR_PEDIDO . ' WHERE pe.id = ?', [$pedido['id']]);
            return ['pedido' => pedido_admin($f, lineas_de_pedidos([$pedido['id']])[$pedido['id']] ?? [], tiendas_de_pedidos([$pedido['id']])[$pedido['id']] ?? []),
                    'avisar' => $listo['nuevo']];
        });
        $id = (int) $r['pedido']['id'];
        avisar_cliente($id, 'articulos');
        // Al quitar lo que faltaba, el pedido puede quedar listo: ese aviso también le llega al cliente
        if ($r['avisar']) avisar_cliente($id, 'listo');
        return $r['pedido'];
    });

    // ================= Necutools: artículos que se pueden agregar a un pedido de una tienda =================
    get('/api/admin/pedidos/articulos', function () {
        requiere_admin();
        $tienda = id_valido(consulta('tienda'));
        if (!$tienda) throw dato_invalido('Elige una tienda.');
        if (!puede_editar_stand($tienda)) throw new ErrorHttp(403, 'No tienes permiso para ver esta tienda.');
        $productos = filas("SELECT id, nombre, precio, stock, visible FROM productos
                            WHERE stand_id = ? AND tipo = 'producto' AND precio_modo = 'fijo' ORDER BY orden, nombre", [$tienda]);
        $ids = array_column($productos, 'id');
        $colores = $ids ? filas('SELECT id, producto_id, nombre, stock, disponible FROM producto_colores WHERE producto_id IN (' . marcas($ids) . ') ORDER BY orden, id', $ids) : [];
        return array_map(fn($p) => [
            'id' => $p['id'], 'nombre' => $p['nombre'], 'precio' => (float) $p['precio'], 'stock' => $p['stock'], 'visible' => a_bool($p['visible']),
            'colores' => array_values(array_map(fn($c) => ['id' => $c['id'], 'nombre' => $c['nombre'], 'stock' => $c['stock'], 'disponible' => a_bool($c['disponible'])],
                array_filter($colores, fn($c) => $c['producto_id'] === $p['id']))),
        ], $productos);
    });

    // ================= Necutools: cancelar pendientes viejos (solo dueños) =================
    // Los pedidos que nadie cerró en WhatsApp (o inventados) se quedan pendientes para siempre
    post('/api/admin/pedidos/cancelar-viejos', function () {
        $admin = requiere_admin();
        requiere_dueno();
        $cancelados = ejecutar("UPDATE pedidos SET estado = 'cancelado', nota = COALESCE(nota, 'Cancelado por tener más de 7 días sin cerrarse'),
                                  actualizado_en = UTC_TIMESTAMP(6)
                                WHERE estado IN ('por_confirmar', 'en_proceso') AND creado_en < UTC_TIMESTAMP(6) - INTERVAL 7 DAY
                                  AND NOT EXISTS (SELECT 1 FROM pedido_items i WHERE i.pedido_id = pedidos.id AND i.en_preparacion + i.listas > 0)
                                  AND NOT EXISTS (SELECT 1 FROM pedido_tiendas t WHERE t.pedido_id = pedidos.id AND (t.preparando_en IS NOT NULL OR t.listo_en IS NOT NULL))");
        anotar($admin, 'editar', 'pedidos', null, "Canceló $cancelados pedidos sin empezar de más de 7 días");
        return ['cancelados' => $cancelados];
    });

    // ================= Necutools: resumen del dashboard =================
    get('/api/admin/resumen', function () {
        requiere_admin();
        $dias = v_entero(consulta('dias'), 'El periodo', 1, 90, 30);
        if (!in_array($dias, PERIODOS, true)) throw dato_invalido('Elige un periodo de 7, 30 o 90 días.');
        $tienda = tienda_filtro(consulta('tienda'));
        $fecha = hoy()['fecha'];
        $hasta = new DateTimeImmutable($fecha, new DateTimeZone('UTC'));
        $desde = $hasta->modify('-' . ($dias - 1) . ' days')->format('Y-m-d');
        $desdeAnterior = $hasta->modify('-' . (2 * $dias - 1) . ' days')->format('Y-m-d');
        [$alcanceP, $paramsP] = en_alcance('pe', $tienda, tiendas_de_admin());
        [$alcanceProd, $paramsProd] = en_alcance('p', $tienda, tiendas_de_admin());
        [$alcanceO, $paramsO] = en_alcance('o', $tienda, tiendas_de_admin());
        $diaLocal = "DATE(CONVERT_TZ(pe.creado_en, '+00:00', '" . DESFASE_MX . "'))";

        // Pedidos de los dos periodos (el actual y el anterior); lo demás se cuenta aquí en PHP
        $pedidos = filas("SELECT pe.id, pe.stand_id, s.nombre AS tienda, pe.items, pe.total, pe.estado, " . ETAPA_SQL . " AS etapa, $diaLocal AS dia
                          FROM pedidos pe LEFT JOIN stands s ON s.id = pe.stand_id
                          WHERE $alcanceP AND $diaLocal BETWEEN ? AND ?", [...$paramsP, $desdeAnterior, $fecha]);

        $vacio = ['pedidos' => 0, 'vendidos' => 0, 'ventas' => 0.0];
        $ind = ['actual' => $vacio, 'anterior' => $vacio];
        $serie = [];
        for ($d = new DateTimeImmutable($desde, new DateTimeZone('UTC')); $d <= $hasta; $d = $d->modify('+1 day')) {
            $serie[$d->format('Y-m-d')] = ['fecha' => $d->format('Y-m-d'), 'pedidos' => 0, 'ventas' => 0.0];
        }
        $porTienda = [];
        $porEstado = array_fill_keys(ESTADOS_PEDIDO, 0);
        $porEtapa = array_fill_keys(ETAPAS_PEDIDO, 0);
        $top = [];
        foreach ($pedidos as $p) {
            $total = (float) $p['total'];
            $vendido = $p['estado'] === 'pagado';
            $cual = $p['dia'] >= $desde ? 'actual' : 'anterior';
            $ind[$cual]['pedidos'] += 1;
            if ($vendido) {
                $ind[$cual]['vendidos'] += 1;
                $ind[$cual]['ventas'] += $total;
            }
            if ($cual !== 'actual') continue;
            $serie[$p['dia']]['pedidos'] += 1;
            if ($vendido) $serie[$p['dia']]['ventas'] += $total;
            $clave = $p['stand_id'] ?? 'paquetes';
            $porTienda[$clave] ??= ['stand_id' => $p['stand_id'], 'nombre' => $p['tienda'] ?? 'Paquetes', 'pedidos' => 0, 'ventas' => 0.0];
            $porTienda[$clave]['pedidos'] += 1;
            if ($vendido) $porTienda[$clave]['ventas'] += $total;
            $porEstado[$p['estado']] += 1;
            $porEtapa[$p['etapa']] += 1;
            if ($p['estado'] === 'cancelado') continue;
            foreach (a_lista($p['items']) as $i) {
                $k = ($i['tipo'] ?? '') . '-' . ($i['id'] ?? '');
                $nombre = $i['producto'] ?? $i['nombre'] ?? '';
                $top[$k] ??= ['tipo' => $i['tipo'] ?? null, 'id' => isset($i['id']) ? (int) $i['id'] : null, 'nombre' => $nombre, 'piezas' => 0, 'total' => 0.0];
                if (strcmp($nombre, (string) $top[$k]['nombre']) > 0) $top[$k]['nombre'] = $nombre; // max() de SQL
                $top[$k]['piezas'] += (int) ($i['cantidad'] ?? 0);
                $top[$k]['total'] += (float) ($i['subtotal'] ?? 0);
            }
        }
        $porTienda = array_values($porTienda);
        usort($porTienda, fn($a, $b) => ($b['pedidos'] <=> $a['pedidos']) ?: comparar_texto($a['nombre'], $b['nombre']));
        $top = array_values($top);
        usort($top, fn($a, $b) => ($b['piezas'] <=> $a['piezas']) ?: ($b['total'] <=> $a['total']));

        $recientes = filas('SELECT ' . COLUMNAS_PEDIDO . ' ' . UNIR_PEDIDO . " WHERE $alcanceP ORDER BY pe.creado_en DESC, pe.id DESC LIMIT 5", $paramsP);
        $op = fila("SELECT ROUND(AVG(r.calificacion), 1) AS promedio, COUNT(*) AS total,
                           SUM(CASE WHEN r.respuesta IS NULL THEN 1 ELSE 0 END) AS sin_responder,
                           SUM(CASE WHEN DATE(CONVERT_TZ(r.creado_en, '+00:00', '" . DESFASE_MX . "')) BETWEEN ? AND ? THEN 1 ELSE 0 END) AS nuevas
                    FROM resenas r JOIN productos p ON p.id = r.producto_id
                    WHERE r.visible AND $alcanceProd", [$desde, $fecha, ...$paramsProd]);
        [$alcanceLista, $paramsLista] = alcance_pedidos($tienda, tiendas_de_admin()); // como la lista de pedidos
        $porHacer = [
            'pedidos_pendientes' => (int) valor("SELECT COUNT(*) FROM pedidos pe WHERE $alcanceLista AND pe.estado IN ('por_confirmar', 'en_proceso')", $paramsLista),
            'sin_foto' => (int) valor("SELECT COUNT(*) FROM productos p WHERE $alcanceProd
                AND p.imagen IS NULL AND (p.imagen_ruta IS NULL OR p.imagen_ruta LIKE '/imagenes/ejemplos/%')", $paramsProd),
            'texto_ejemplo' => (int) valor("SELECT COUNT(*) FROM productos p WHERE $alcanceProd
                AND (p.descripcion LIKE 'Producto de ejemplo.%' OR p.descripcion = 'Producto destacado de la tienda.')", $paramsProd),
            'ofertas_por_vencer' => (int) valor("SELECT COUNT(*) FROM ofertas o WHERE $alcanceO
                AND o.activa AND o.fin BETWEEN ? AND ? + INTERVAL 7 DAY", [...$paramsO, $fecha, $fecha]),
        ];

        $actual = $ind['actual'];
        $anterior = $ind['anterior'];
        $ticket = fn($f) => $f['vendidos'] ? redondear($f['ventas'] / $f['vendidos']) : 0;
        return [
            'dias' => $dias, 'desde' => $desde, 'hasta' => $fecha,
            'indicadores' => [
                'pedidos' => ['valor' => $actual['pedidos'], 'anterior' => $anterior['pedidos'], 'cambio' => cambio_porcentaje($actual['pedidos'], $anterior['pedidos'])],
                'ventas' => ['valor' => redondear($actual['ventas']), 'anterior' => redondear($anterior['ventas']), 'cambio' => cambio_porcentaje($actual['ventas'], $anterior['ventas'])],
                'ticket' => ['valor' => $ticket($actual), 'anterior' => $ticket($anterior), 'cambio' => cambio_porcentaje($ticket($actual), $ticket($anterior))],
                'calificacion' => ['valor' => a_float($op['promedio']), 'opiniones' => (int) $op['total'], 'nuevas' => (int) $op['nuevas']],
            ],
            'serie' => array_values($serie),
            'por_tienda' => array_slice($porTienda, 0, 10),
            'por_estado' => array_map(fn($e) => ['estado' => $e, 'pedidos' => $porEstado[$e]], ESTADOS_PEDIDO), // apps 3.2.0 o anteriores
            'por_etapa' => array_map(fn($e) => ['etapa' => $e, 'pedidos' => $porEtapa[$e]], ETAPAS_PEDIDO),
            'productos' => array_slice($top, 0, 5),
            'recientes' => array_map(fn($f) => pedido_admin($f), $recientes),
            'por_hacer' => [...$porHacer, 'opiniones_sin_responder' => (int) $op['sin_responder']],
        ];
    });
}
