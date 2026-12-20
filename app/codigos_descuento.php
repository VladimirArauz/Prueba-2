<?php
/**
 * Códigos de descuento (plan 2026-12-19-paquetes-confirmacion-y-codigos).
 * Es el único lugar que decide si un código aplica y cuánto descuenta. Uno por tienda en cada carrito; nunca a paquetes.
 * (app/codigos.php es otra cosa: los códigos de 6 números que llegan por correo.)
 */

const CODIGOS_POR_CARRITO = 5;
const CODIGO_VALIDO = '/^[A-Z0-9]{4,20}$/';
const TIPOS_CODIGO = ['porcentaje', 'cantidad'];
const ALCANCES_CODIGO = ['todo', 'seleccion'];
const MAX_SELECCION_CODIGO = 60;
// Códigos que no existen: tope cada 15 minutos. Por cuenta; sin sesión, por IP (holgado: la escuela comparte la suya)
const MAX_FALLOS_CODIGO_CUENTA = 20;
const MAX_FALLOS_CODIGO_IP = 200;
// Un pedido que cuenta para los límites: no cancelado. "Por confirmar" deja de contar a los 3 días si nadie dijo que se envió.
const PEDIDO_VIVO = "(pe.estado IN ('en_proceso', 'pagado') OR (pe.estado = 'por_confirmar' AND (pe.creado_en > UTC_TIMESTAMP(6) - INTERVAL 3 DAY
  OR EXISTS (SELECT 1 FROM pedido_tiendas pv WHERE pv.pedido_id = pe.id AND (pv.cliente_envio_en IS NOT NULL OR pv.recibido_en IS NOT NULL)))))";
const USO_VIVO = 'EXISTS (SELECT 1 FROM pedidos pe WHERE pe.codigo_uso_id = u.id AND ' . PEDIDO_VIVO . ')';

function centavos(float $pesos): int
{
    return (int) round($pesos * 100);
}

function pesos_texto(int $centavos): string
{
    return '$' . number_format($centavos / 100, $centavos % 100 ? 2 : 0);
}

// Lo que mandó el carrito: hasta 5 códigos, en mayúsculas y sin espacios ni repetidos
function leer_codigos(array $cuerpo): array
{
    if (!isset($cuerpo['codigos'])) return [];
    $lista = $cuerpo['codigos'];
    if (!js_lista($lista) || count($lista) > CODIGOS_POR_CARRITO) throw dato_invalido('Puedes usar hasta ' . CODIGOS_POR_CARRITO . ' códigos a la vez.');
    $salida = [];
    foreach ($lista as $c) {
        if (!is_string($c) || strlen($c) > 60) throw dato_invalido('El código no es válido.');
        $limpio = strtoupper(preg_replace('/\s+/', '', $c));
        if ($limpio !== '' && !in_array($limpio, $salida, true)) $salida[] = $limpio;
    }
    return $salida;
}

// ¿Este artículo de la tienda cuenta para el código? (misma regla en el carrito y al editar un pedido)
function codigo_cuenta(array $c, array $item): bool
{
    if (!$c['con_ofertas'] && !empty($item['oferta'])) return false;
    return codigo_en_seleccion($c, $item);
}

function codigo_en_seleccion(array $c, array $item): bool
{
    if ($c['alcance'] === 'todo') return true;
    return in_array($item['id'], $c['productos'], true)
        || ($item['subcategoria_id'] !== null && in_array($item['subcategoria_id'], $c['subcategorias'], true));
}

function codigo_de_fila(array $f): array
{
    $f['valor'] = (float) $f['valor'];
    $f['minimo'] = a_float($f['minimo']);
    foreach (['primera_compra', 'con_ofertas', 'activo'] as $k) $f[$k] = a_bool($f[$k]);
    $aplica = filas('SELECT producto_id, subcategoria_id FROM codigo_aplica WHERE codigo_id = ? ORDER BY id', [$f['id']]);
    $f['productos'] = array_values(array_filter(array_column($aplica, 'producto_id')));
    $f['subcategorias'] = array_values(array_filter(array_column($aplica, 'subcategoria_id')));
    return $f;
}

const COLUMNAS_CODIGO = 'c.id, c.codigo, c.stand_id, c.descripcion, c.tipo, c.valor, c.alcance, c.minimo, c.limite_total, c.limite_persona,
  c.inicio, c.fin, c.primera_compra, c.con_ofertas, c.activo, s.nombre AS tienda, (s.id IS NULL OR s.visible) AS tienda_visible';

// "3 de enero"
function dia_texto(string $fecha): string
{
    $meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    [, $m, $d] = array_map('intval', explode('-', $fecha));
    return "$d de {$meses[$m - 1]}";
}

// Nombres de lo elegido, para decir a qué sí aplica: "Cargadores, Cable USB y 2 más" (solo lo visible)
function seleccion_texto(array $c): string
{
    $nombres = [];
    if ($c['subcategorias']) $nombres = array_column(filas('SELECT sc.nombre FROM subcategorias sc JOIN stands s ON s.id = sc.stand_id
        WHERE s.visible AND sc.id IN (' . marcas($c['subcategorias']) . ') ORDER BY sc.nombre', $c['subcategorias']), 'nombre');
    if ($c['productos']) $nombres = [...$nombres, ...array_column(filas('SELECT p.nombre FROM productos p JOIN stands s ON s.id = p.stand_id
        WHERE s.visible AND p.visible AND p.id IN (' . marcas($c['productos']) . ') ORDER BY p.nombre', $c['productos']), 'nombre')];
    if (!$nombres) return '';
    $primeros = array_slice($nombres, 0, 3);
    $resto = count($nombres) - count($primeros);
    return implode(', ', $primeros) . ($resto ? " y $resto más" : '');
}

// El uso general de las últimas 24 horas al que se pueden sumar las demás tiendas del mismo carrito
function uso_abierto(array $c, ?array $cliente): ?int
{
    if (!$cliente || $c['stand_id'] !== null) return null;
    $id = valor('SELECT u.id FROM codigo_usos u WHERE u.codigo_id = ? AND u.cliente_id = ? AND u.creado_en > UTC_TIMESTAMP(6) - INTERVAL 24 HOUR
                 AND ' . USO_VIVO . ' ORDER BY u.id DESC LIMIT 1', [$c['id'], $cliente['id']]);
    return $id === null ? null : (int) $id;
}

// Por qué no se puede usar (null = sí se puede), sin mirar el carrito
function codigo_rechazo(array $c, ?array $cliente, ?int $abierto): ?string
{
    $hoy = hoy()['fecha'];
    if ($c['fin'] && $c['fin'] < $hoy) return "{$c['codigo']} ya venció.";
    if ($c['inicio'] && $c['inicio'] > $hoy) return "{$c['codigo']} empieza el " . dia_texto($c['inicio']) . '.';
    if ($abierto) return null;
    if ($c['limite_total'] !== null && (int) valor('SELECT COUNT(*) FROM codigo_usos u WHERE u.codigo_id = ? AND ' . USO_VIVO, [$c['id']]) >= $c['limite_total']) {
        return "{$c['codigo']} ya se usó todas las veces que se podía.";
    }
    if (!$cliente) return null; // sin sesión no hay a quién revisarle lo demás: se revisa al entrar
    if ($c['limite_persona'] !== null
        && (int) valor('SELECT COUNT(*) FROM codigo_usos u WHERE u.codigo_id = ? AND u.cliente_id = ? AND ' . USO_VIVO, [$c['id'], $cliente['id']]) >= $c['limite_persona']) {
        return $c['limite_persona'] === 1 ? "Ya usaste {$c['codigo']}." : "Ya usaste {$c['codigo']} las {$c['limite_persona']} veces que se puede.";
    }
    if ($c['primera_compra']) {
        // Un carrito puede salir en varios pedidos: los de hoy que siguen por confirmar y no llevaron código son parte de
        // la misma compra (si no, mandar primero un paquete quitaba el descuento que ya se veía)
        $sql = 'SELECT 1 FROM pedidos pe WHERE pe.cliente_id = ? AND ' . PEDIDO_VIVO . "
            AND NOT (pe.estado = 'por_confirmar' AND pe.codigo_uso_id IS NULL AND pe.creado_en > UTC_TIMESTAMP(6) - INTERVAL 24 HOUR)";
        $params = [$cliente['id']];
        if ($c['stand_id'] !== null) {
            $sql .= ' AND EXISTS (SELECT 1 FROM pedido_tiendas t WHERE t.pedido_id = pe.id AND t.stand_id = ?)';
            $params[] = $c['stand_id'];
        }
        if (valor("$sql LIMIT 1", $params)) {
            return "{$c['codigo']} es para tu primera compra" . ($c['stand_id'] !== null ? " en {$c['tienda']}" : ' en Necutla') . ' y ya hiciste una.';
        }
    }
    return null;
}

// Reparte $descuento (que no pasa de la suma) según lo que vale cada grupo. Los centavos que sobran van al de más
// monto, y a ninguno le toca más de lo que vale.
function repartir(int $descuento, array $montos): array
{
    $suma = array_sum($montos);
    $partes = array_map(fn($m) => (int) floor($descuento * ($m / $suma)), $montos);
    $sobra = $descuento - array_sum($partes);
    arsort($montos);
    foreach ($montos as $n => $m) {
        $mas = min($sobra, $m - $partes[$n]);
        $partes[$n] += $mas;
        $sobra -= $mas;
    }
    return $partes;
}

/**
 * Aplica los códigos, en orden, a los grupos del carrito. Cada grupo acepta uno.
 * Devuelve [grupos, resultados, usos]: usos dice, por clave de grupo, el código y el uso abierto (para guardar el pedido).
 */
function aplicar_codigos(array $grupos, array $codigos, ?array $cliente): array
{
    $resultados = [];
    $usos = [];
    $clave = $cliente ? hash_hmac('sha256', "cliente:{$cliente['id']}", (string) config('secreto')) : clave_ip();
    $regla = $cliente ? 'codigo-cuenta' : 'codigo-ip';
    foreach ($codigos as $texto) {
        $no = fn(string $mensaje, bool $existe = true) => ['codigo' => mb_substr($texto, 0, 20), 'aplicado' => false, 'existe' => $existe, 'mensaje' => $mensaje, 'descuento' => 0.0, 'tiendas' => []];
        if (!cuentas_clientes()) { $resultados[] = $no('Los códigos piden una cuenta y por ahora están en pausa.'); continue; }
        // El intento se aparta antes de buscar (varias peticiones a la vez no pasan del tope) y se devuelve si sí existe
        if (limite_sumar_clave($regla, $clave, MIN_15) > ($cliente ? MAX_FALLOS_CODIGO_CUENTA : MAX_FALLOS_CODIGO_IP)) {
            limite_devolver($regla, $clave);
            $resultados[] = $no('Probaste muchos códigos seguidos. Espera 15 minutos y vuelve a intentar.');
            continue;
        }
        $f = preg_match(CODIGO_VALIDO, $texto) ? fila('SELECT ' . COLUMNAS_CODIGO . ' FROM codigos c LEFT JOIN stands s ON s.id = c.stand_id WHERE c.codigo = ?', [$texto]) : null;
        // Pausado, o de una tienda oculta: igual que si no existiera
        if (!$f || !a_bool($f['activo']) || !a_bool($f['tienda_visible'])) { $resultados[] = $no("El código $texto no existe. Revisa que esté bien escrito.", false); continue; }
        limite_devolver($regla, $clave);
        $c = codigo_de_fila($f);
        $abierto = uso_abierto($c, $cliente);
        $rechazo = codigo_rechazo($c, $cliente, $abierto);
        if ($rechazo !== null) { $resultados[] = $no($rechazo); continue; }

        $montos = [];
        $deTienda = $enSeleccion = false;
        foreach ($grupos as $n => $g) {
            if ($g['tipo'] !== 'tienda' || ($c['stand_id'] !== null && $c['stand_id'] !== $g['stand_id'])) continue;
            $deTienda = true;
            $monto = 0;
            foreach ($g['items'] as $i) {
                if (codigo_en_seleccion($c, $i)) $enSeleccion = true;
                if (codigo_cuenta($c, $i)) $monto += centavos($i['subtotal']);
            }
            if ($monto > 0) $montos[$n] = $monto;
        }
        if (!$montos) {
            $cuales = $c['alcance'] === 'seleccion' ? seleccion_texto($c) : '';
            if (!$deTienda) $resultados[] = $no($c['stand_id'] !== null ? "{$c['codigo']} es para {$c['tienda']} y no tienes nada de esa tienda en tu carrito." : "{$c['codigo']} no aplica a paquetes ni promociones.");
            elseif (!$enSeleccion) $resultados[] = $no($cuales !== '' ? "{$c['codigo']} solo es para: $cuales. No tienes nada de eso en tu carrito." : "{$c['codigo']} no aplica a lo que tienes en tu carrito.");
            else $resultados[] = $no("{$c['codigo']} no se suma a las ofertas de hoy, y lo que tienes ya está en oferta.");
            continue;
        }
        // Las tiendas que ya tienen otro código no cambian
        $libres = array_filter($montos, fn($m, $n) => empty($grupos[$n]['codigo']), ARRAY_FILTER_USE_BOTH);
        if (!$libres) {
            $g = $grupos[array_key_first($montos)];
            $resultados[] = $no("Ya usas {$g['codigo']} en {$g['nombre']}. Quítalo para usar {$c['codigo']}.");
            continue;
        }
        $usado = 0;
        $sueltas = $libres;
        if ($abierto) {
            $previos = filas('SELECT pe.stand_id, pe.descuento FROM pedidos pe WHERE pe.codigo_uso_id = ? AND ' . PEDIDO_VIVO, [$abierto]);
            $hechas = array_column($previos, 'stand_id');
            foreach ($previos as $p) $usado += centavos((float) $p['descuento']);
            $libres = array_filter($libres, fn($m, $n) => !in_array($grupos[$n]['stand_id'], $hechas, true), ARRAY_FILTER_USE_BOTH);
            // A ese uso ya no le cabe nada de este carrito: cuenta como uno nuevo, con todas sus reglas
            if (!$libres || ($c['tipo'] === 'cantidad' && $usado >= centavos($c['valor']))) {
                $abierto = null;
                $usado = 0;
                $libres = $sueltas;
                $rechazo = codigo_rechazo($c, $cliente, null);
                if ($rechazo !== null) { $resultados[] = $no($rechazo); continue; }
            }
        }
        if (!$abierto && $c['minimo'] !== null && array_sum($libres) < centavos($c['minimo'])) {
            $resultados[] = $no("Te faltan " . pesos_texto(centavos($c['minimo']) - array_sum($libres)) . " de productos que sí aplican para usar {$c['codigo']} (mínimo " . pesos_texto(centavos($c['minimo'])) . ').');
            continue;
        }
        if ($c['tipo'] === 'porcentaje') $partes = array_map(fn($m) => (int) round($m * $c['valor'] / 100), $libres);
        else {
            $descuento = min(centavos($c['valor']) - $usado, array_sum($libres));
            $partes = repartir($descuento, $libres);
        }
        $tiendas = [];
        foreach ($partes as $n => $parte) {
            if ($parte <= 0) continue;
            $grupos[$n]['codigo'] = $c['codigo'];
            $grupos[$n]['descuento_codigo'] = $parte / 100;
            $grupos[$n]['total'] = redondear($grupos[$n]['total'] - $parte / 100);
            $usos[$grupos[$n]['clave']] = ['codigo_id' => $c['id'], 'uso' => $abierto];
            $tiendas[] = $grupos[$n]['nombre'];
        }
        $resultados[] = ['codigo' => $c['codigo'], 'aplicado' => true, 'existe' => true, 'descuento' => array_sum($partes) / 100, 'tiendas' => $tiendas,
            'mensaje' => $cliente ? 'Descuento en ' . implode(', ', $tiendas) . '.' : 'Lo revisamos al entrar a tu cuenta.'];
    }
    return [$grupos, $resultados, $usos];
}

// Dentro de la transacción del pedido: nadie más usa estos códigos hasta guardar. En orden de id, para no trabarse entre dos pedidos.
function bloquear_codigos(array $codigos): void
{
    if ($codigos) q('SELECT id FROM codigos WHERE codigo IN (' . marcas($codigos) . ') ORDER BY id FOR UPDATE', $codigos)->fetchAll();
}

// El uso del que cuelga el pedido: el abierto o uno nuevo
function abrir_uso(array $uso, array $cliente): int
{
    if ($uso['uso']) return $uso['uso'];
    q('INSERT INTO codigo_usos (codigo_id, cliente_id, creado_en) VALUES (?, ?, UTC_TIMESTAMP(6))', [$uso['codigo_id'], $cliente['id']]);
    return ultimo_id();
}

// Al editar los artículos de un pedido: mismo código, sin volver a revisar fecha, mínimo ni límites.
// Uno general en pesos nunca sube: su resto pudo irse a las otras tiendas.
function descuento_al_editar(array $pedido, array $lineas): float
{
    $actual = (float) $pedido['descuento'];
    $total = centavos(array_sum(array_column($lineas, 'subtotal')));
    $f = $pedido['codigo_uso_id'] ? fila('SELECT ' . COLUMNAS_CODIGO . ' FROM codigo_usos u JOIN codigos c ON c.id = u.codigo_id LEFT JOIN stands s ON s.id = c.stand_id WHERE u.id = ?', [$pedido['codigo_uso_id']]) : null;
    if (!$f) return min(centavos($actual), $total) / 100;
    $c = codigo_de_fila($f);
    $monto = 0;
    foreach ($lineas as $l) if ($l['tipo'] === 'producto' && codigo_cuenta($c, $l)) $monto += centavos($l['subtotal']);
    if ($c['tipo'] === 'porcentaje') return (int) round($monto * $c['valor'] / 100) / 100;
    return min($c['stand_id'] === null ? centavos($actual) : centavos($c['valor']), $monto) / 100;
}

// ================= Necutools =================
// Dueños: todos. Encargados: los de sus tiendas; los generales se ven sin poder cambiarlos (afectan sus pedidos).
function exigir_codigo($idRuta, bool $bloquear = false): array
{
    $id = id_valido($idRuta);
    $f = $id ? fila('SELECT ' . COLUMNAS_CODIGO . ' FROM codigos c LEFT JOIN stands s ON s.id = c.stand_id WHERE c.id = ?' . ($bloquear ? ' FOR UPDATE' : ''), [$id]) : null;
    if (!$f) throw new ErrorHttp(404, 'Ese código no existe.');
    if ($f['stand_id'] === null ? Actual::$admin['rol'] !== 'dueno' : !puede_editar_stand($f['stand_id'])) throw new ErrorHttp(403, 'No tienes permiso para este código.');
    return codigo_de_fila($f);
}

function ids_de($lista, string $que): array
{
    if ($lista === null) return [];
    if (!js_lista($lista) || count($lista) > MAX_SELECCION_CODIGO) throw dato_invalido("Elige hasta " . MAX_SELECCION_CODIGO . " $que.");
    $ids = [];
    foreach ($lista as $v) {
        $id = id_valido($v);
        if (!$id) throw dato_invalido("Revisa $que que elegiste.");
        $ids[$id] = $id;
    }
    sort($ids);
    return $ids;
}

// $fijo: el código como está, si ya se usó. Su selección no cambia ni se revisa: uno de sus productos pudo borrarse o
// pasar a otra tienda, y aun así tiene que poder pausarse.
function datos_codigo(array $b, ?array $fijo = null): array
{
    $codigo = is_string($b['codigo'] ?? null) ? strtoupper(preg_replace('/\s+/', '', $b['codigo'])) : '';
    if (!preg_match(CODIGO_VALIDO, $codigo)) throw dato_invalido('El código lleva de 4 a 20 letras o números, sin acentos ni espacios.');
    v_publico($codigo, 'el código', 20, true);
    $standId = id_opcional($b['stand_id'] ?? null, 'La tienda');
    if ($standId === null) requiere_dueno();
    else exigir_stand($standId);

    $tipo = v_opcion($b['tipo'] ?? null, TIPOS_CODIGO, 'el tipo de descuento');
    if ($tipo === 'porcentaje') {
        $n = js_numero($b['valor'] ?? null);
        if (!js_entero($n) || $n < 1 || $n > 90) throw dato_invalido('El descuento debe ser de 1 a 90 por ciento.');
        $valor = (float) $n;
    } else {
        $valor = (float) v_precio($b['valor'] ?? null, 'la cantidad que descuenta');
        if ($valor > 100000) throw dato_invalido('La cantidad que descuenta puede ser de hasta $100,000.');
    }

    $alcance = v_opcion($b['alcance'] ?? 'todo', ALCANCES_CODIGO, 'a qué aplica');
    $productos = $alcance === 'seleccion' ? ids_de($b['productos'] ?? null, 'los productos') : [];
    $subcategorias = $alcance === 'seleccion' ? ids_de($b['subcategorias'] ?? null, 'las subcategorías') : [];
    if ($fijo) [$productos, $subcategorias] = [$fijo['productos'], $fijo['subcategorias']];
    if (!$fijo && $alcance === 'seleccion' && !$productos && !$subcategorias) throw dato_invalido('Elige al menos un producto o una subcategoría.');
    $extra = $standId !== null ? ' AND stand_id = ?' : '';
    $mas = $standId !== null ? [$standId] : [];
    if (!$fijo && $productos && (int) valor('SELECT COUNT(*) FROM productos WHERE id IN (' . marcas($productos) . ") AND tipo = 'producto'$extra", [...$productos, ...$mas]) !== count($productos)) {
        throw dato_invalido('Algún producto ya no existe o no es de la tienda del código.');
    }
    if (!$fijo && $subcategorias && (int) valor('SELECT COUNT(*) FROM subcategorias WHERE id IN (' . marcas($subcategorias) . ")$extra", [...$subcategorias, ...$mas]) !== count($subcategorias)) {
        throw dato_invalido('Alguna subcategoría ya no existe o no es de la tienda del código.');
    }
    $vacio = fn($k) => !isset($b[$k]) || $b[$k] === '';
    $inicio = $vacio('inicio') ? null : v_fecha($b['inicio'], 'la fecha de inicio');
    $fin = $vacio('fin') ? null : v_fecha($b['fin'], 'la fecha de vencimiento');
    if ($inicio && $fin && $fin < $inicio) throw dato_invalido('El vencimiento debe ser igual o posterior al inicio.');
    return [
        'codigo' => $codigo, 'stand_id' => $standId, 'descripcion' => v_publico($b['descripcion'] ?? null, 'la descripción', 160),
        'tipo' => $tipo, 'valor' => $valor, 'alcance' => $alcance, 'productos' => $productos, 'subcategorias' => $subcategorias,
        'minimo' => $vacio('minimo') ? null : (float) v_precio($b['minimo'], 'la compra mínima'),
        'limite_total' => $vacio('limite_total') ? null : v_entero($b['limite_total'], 'El límite de usos', 1, 100000, null),
        'limite_persona' => $vacio('limite_persona') ? null : v_entero($b['limite_persona'], 'Los usos por persona', 1, 1000, null),
        'inicio' => $inicio, 'fin' => $fin,
        'primera_compra' => v_booleano($b['primera_compra'] ?? null, false), 'con_ofertas' => v_booleano($b['con_ofertas'] ?? null, false),
        'activo' => v_booleano($b['activo'] ?? null, true),
    ];
}

function guardar_seleccion(int $codigoId, array $d): void
{
    q('DELETE FROM codigo_aplica WHERE codigo_id = ?', [$codigoId]);
    foreach ($d['productos'] as $p) q('INSERT INTO codigo_aplica (codigo_id, producto_id) VALUES (?, ?)', [$codigoId, $p]);
    foreach ($d['subcategorias'] as $s) q('INSERT INTO codigo_aplica (codigo_id, subcategoria_id) VALUES (?, ?)', [$codigoId, $s]);
}

function resumen_codigo(array $d): string
{
    return "{$d['codigo']}: " . ($d['tipo'] === 'porcentaje' ? "{$d['valor']} %" : pesos_texto(centavos($d['valor']))) . ($d['stand_id'] === null ? ', general' : '') . ($d['activo'] ? '' : ', en pausa');
}

function rutas_codigos_descuento(): void
{
    get('/api/admin/codigos', function () {
        requiere_admin();
        $tiendas = tiendas_de_admin();
        $donde = $tiendas === null ? '' : 'WHERE c.stand_id IS NULL' . ($tiendas ? ' OR c.stand_id IN (' . marcas($tiendas) . ')' : '');
        $lista = filas('SELECT ' . COLUMNAS_CODIGO . ", (SELECT COUNT(*) FROM codigo_usos u WHERE u.codigo_id = c.id AND " . USO_VIVO . ") AS usos,
                          EXISTS (SELECT 1 FROM codigo_usos u WHERE u.codigo_id = c.id) AS usado
                        FROM codigos c LEFT JOIN stands s ON s.id = c.stand_id $donde ORDER BY c.activo DESC, c.id DESC", $tiendas ?? []);
        return array_map(function ($f) use ($tiendas) {
            $c = codigo_de_fila($f);
            unset($c['tienda_visible']);
            return [...$c, 'usos' => (int) $f['usos'], 'usado' => a_bool($f['usado']), 'editable' => $tiendas === null || $c['stand_id'] !== null];
        }, $lista);
    });

    post('/api/admin/codigos', function () {
        $admin = requiere_admin();
        $d = datos_codigo(cuerpo());
        try {
            $id = en_transaccion(function () use ($d, $admin) {
                q('INSERT INTO codigos (codigo, stand_id, descripcion, tipo, valor, alcance, minimo, limite_total, limite_persona, inicio, fin, primera_compra, con_ofertas, activo, creado_por)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                  [$d['codigo'], $d['stand_id'], $d['descripcion'], $d['tipo'], $d['valor'], $d['alcance'], $d['minimo'], $d['limite_total'], $d['limite_persona'],
                   $d['inicio'], $d['fin'], $d['primera_compra'], $d['con_ofertas'], $d['activo'], $admin['id']]);
                $id = ultimo_id();
                guardar_seleccion($id, $d);
                return $id;
            });
        } catch (PDOException $e) {
            conflicto($e, 'Ya existe un código con ese nombre. Elige otro.');
        }
        anotar($admin, 'crear', 'codigos', $id, resumen_codigo($d));
        return json_respuesta(['id' => $id, 'codigo' => $d['codigo']], 201);
    });

    put('/api/admin/codigos/:id', function ($idRuta) {
        $admin = requiere_admin();
        $c = exigir_codigo($idRuta); // permiso antes de leer los datos
        sort($c['productos']);
        sort($c['subcategorias']);
        $d = datos_codigo(cuerpo(), valor('SELECT 1 FROM codigo_usos WHERE codigo_id = ? LIMIT 1', [$c['id']]) ? $c : null);
        try {
            $id = en_transaccion(function () use ($d, $idRuta) {
                $c = exigir_codigo($idRuta, true);
                if (valor('SELECT 1 FROM codigo_usos WHERE codigo_id = ? LIMIT 1', [$c['id']])) {
                    sort($c['productos']);
                    sort($c['subcategorias']);
                    foreach (['codigo', 'stand_id', 'tipo', 'valor', 'alcance', 'productos', 'subcategorias', 'minimo', 'primera_compra', 'con_ofertas'] as $k) {
                        if ($c[$k] !== $d[$k]) throw new ErrorHttp(409, 'Este código ya se usó: solo puedes cambiar la descripción, las fechas, los límites o pausarlo. Para otro descuento, crea un código nuevo.');
                    }
                }
                q('UPDATE codigos SET codigo = ?, stand_id = ?, descripcion = ?, tipo = ?, valor = ?, alcance = ?, minimo = ?, limite_total = ?, limite_persona = ?,
                     inicio = ?, fin = ?, primera_compra = ?, con_ofertas = ?, activo = ?, actualizado_en = UTC_TIMESTAMP(6) WHERE id = ?',
                  [$d['codigo'], $d['stand_id'], $d['descripcion'], $d['tipo'], $d['valor'], $d['alcance'], $d['minimo'], $d['limite_total'], $d['limite_persona'],
                   $d['inicio'], $d['fin'], $d['primera_compra'], $d['con_ofertas'], $d['activo'], $c['id']]);
                guardar_seleccion($c['id'], $d);
                return $c['id'];
            });
        } catch (PDOException $e) {
            conflicto($e, 'Ya existe un código con ese nombre. Elige otro.');
        }
        anotar($admin, 'editar', 'codigos', $id, resumen_codigo($d));
        return ['id' => $id, 'codigo' => $d['codigo']];
    });

    delete('/api/admin/codigos/:id', function ($idRuta) {
        $admin = requiere_admin();
        $c = en_transaccion(function () use ($idRuta) {
            $c = exigir_codigo($idRuta, true);
            if (valor('SELECT 1 FROM codigo_usos WHERE codigo_id = ? LIMIT 1', [$c['id']])) throw new ErrorHttp(409, "{$c['codigo']} ya se usó y no se puede borrar. Páusalo para que nadie más lo use.");
            q('DELETE FROM codigos WHERE id = ?', [$c['id']]);
            return $c;
        });
        anotar($admin, 'borrar', 'codigos', $c['id'], $c['codigo']);
        return vacia(204);
    });

    get('/api/admin/codigos/:id/reporte', function ($idRuta) {
        requiere_admin();
        $c = exigir_codigo($idRuta);
        $t = fila("SELECT COUNT(DISTINCT u.id) AS usos, COALESCE(SUM(pe.descuento), 0) AS descontado, COALESCE(SUM(IF(pe.estado = 'pagado', pe.total, 0)), 0) AS ventas
                   FROM codigo_usos u JOIN pedidos pe ON pe.codigo_uso_id = u.id WHERE u.codigo_id = ? AND " . PEDIDO_VIVO, [$c['id']]);
        $pedidos = filas('SELECT pe.id, pe.folio, pe.estado, pe.total, pe.descuento, pe.creado_en, s.nombre AS tienda, cl.nombre AS cliente
                          FROM codigo_usos u JOIN pedidos pe ON pe.codigo_uso_id = u.id LEFT JOIN stands s ON s.id = pe.stand_id LEFT JOIN clientes cl ON cl.id = pe.cliente_id
                          WHERE u.codigo_id = ? ORDER BY pe.id DESC LIMIT 100', [$c['id']]);
        return [
            'codigo' => $c['codigo'], 'usos' => (int) $t['usos'], 'limite_total' => $c['limite_total'], 'descontado' => (float) $t['descontado'], 'ventas' => (float) $t['ventas'],
            'pedidos' => array_map(fn($p) => ['id' => $p['id'], 'folio' => $p['folio'], 'estado' => $p['estado'], 'total' => (float) $p['total'], 'descuento' => (float) $p['descuento'],
                'tienda' => $p['tienda'], 'cliente' => $p['cliente'], 'creado_en' => fecha_iso($p['creado_en'])], $pedidos),
        ];
    });
}
