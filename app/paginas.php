<?php
/**
 * Páginas públicas con la vista previa del enlace (Open Graph) que muestran WhatsApp y las redes.
 * public/.htaccess manda aquí la portada, carrito, promociones, paquetes, cuenta, /t/<slug> y /p/<id>: se lee el HTML de
 * public/ y se cambia el bloque <!--og:inicio-->…<!--og:fin--> por las etiquetas de esa página.
 * Plan: plans/planes/2026-10-29-reels-esqueletos-botones-open-graph.md
 * Desde el plan 2026-10-31-seo-iconos-contenido-y-legal también pone el <title>, la descripción, la dirección
 * canónica, noindex donde no hace falta indexar y los datos estructurados (JSON-LD) de cada página.
 */

const PAGINAS_FIJAS = [
    '/' => 'index.html', '/index.html' => 'index.html', '/carrito.html' => 'carrito.html',
    '/promociones.html' => 'promociones.html', '/paquetes.html' => 'paquetes.html', '/cuenta.html' => 'cuenta.html',
    '/privacidad.html' => 'privacidad.html', '/terminos.html' => 'terminos.html',
];

// Se sube cuando cambian las cabeceras de las imágenes: la caché de IONOS guarda cada dirección con las de antes
const OG_VERSION = '4';

const OG_GENERAL = [
    'titulo' => 'Necutla: tiendas de estudiantes con pedidos por WhatsApp',
    'descripcion' => 'Directorio de tiendas de estudiantes con entrega en las líneas azul y naranja del Metro de la CDMX: ropa, tecnología, dulces, papelería, regalos y más. Arma tu carrito y manda tu pedido por WhatsApp directo al vendedor.',
    'imagen' => '/imagenes/og-necutla.png',
    'ancho' => 1200,
    'alto' => 630,
    'alt' => 'Necutla, la ciudad del estudiante: tablero de tiendas',
];

// Páginas que no deben salir en los buscadores (son de cada persona)
const PAGINAS_NOINDEX = ['carrito.html', 'cuenta.html'];

// Largos que recomiendan los buscadores (y el revisor de IONOS)
const LARGO_TITULO = 60;
const LARGO_DESCRIPCION = 160;

// WhatsApp no muestra SVG en la vista previa: solo se usan fotos de la base o rutas PNG/JPG/WEBP
function imagen_para_vista(?string $ruta): ?string
{
    if (!$ruta) return null;
    if (str_starts_with($ruta, '/api/')) return $ruta;
    return preg_match('#\.(png|jpe?g|webp)$#i', $ruta) ? $ruta : null;
}

function recortar(string $texto, int $largo): string
{
    $texto = trim(preg_replace('/\s+/u', ' ', $texto));
    return mb_strlen($texto) > $largo ? rtrim(mb_substr($texto, 0, $largo - 1)) . '…' : $texto;
}

function og_de_tienda(string $slug): ?array
{
    $s = fila('SELECT id, nombre, descripcion, imagen_ruta, actualizado_en, (portada IS NOT NULL) AS tiene_portada, portada_v
               FROM stands WHERE slug = ? AND visible', [mb_substr($slug, 0, 60)]);
    if (!$s) return null;
    $og = [
        'titulo' => "{$s['nombre']} en Necutla",
        'descripcion' => recortar($s['descripcion'] ?: "Catálogo de {$s['nombre']}. Arma tu pedido y mándalo por WhatsApp a la tienda.", 150),
        'pagina' => titulo_pagina($s['nombre'], "{$s['nombre']}: productos y servicios de estudiantes", "{$s['nombre']}: productos y servicios"),
        'meta' => descripcion_meta($s['descripcion'] ?: "Catálogo de {$s['nombre']} en Necutla.",
            'Arma tu carrito y manda tu pedido por WhatsApp directo a la tienda.'),
        'jsonld' => [migas([['Inicio', '/'], [$s['nombre'], '/t/' . $slug]])],
    ];
    // Con portada real se usa la portada; si es SVG o no hay, la imagen generada de la tienda (app/og-imagen.php)
    $imagen = imagen_para_vista(imagen_tienda($s));
    if ($imagen) return $og + ['imagen' => $imagen, 'alt' => "Tienda {$s['nombre']}", 'ancho' => null, 'alto' => null];
    if (!vista_tienda_disponible()) return $og;
    $v = datos_vista_tienda((int) $s['id'])['version'] ?? '';
    return $og + ['imagen' => "/api/stands/{$s['id']}/vista?v=$v", 'alt' => "Tienda {$s['nombre']} en Necutla"];
}

function og_de_producto(int $id): ?array
{
    $f = fila('SELECT ' . COLUMNAS_PRODUCTO . ', s.nombre AS tienda, s.slug FROM productos p JOIN stands s ON s.id = p.stand_id
               WHERE p.id = ? AND p.visible AND s.visible', [$id]);
    if (!$f) return null;
    $f = producto_de_fila($f);
    $p = producto_publico($f, $f['tipo'] === 'producto' ? ofertas_de_hoy([$f['stand_id']]) : []);
    $precio = '';
    if ($p['precio_modo'] === 'cotizar') {
        $precio = 'a cotizar';
    } elseif ($p['precio'] !== null) {
        $monto = $p['oferta']['precio_oferta'] ?? $p['precio'];
        $precio = ($p['precio_modo'] === 'desde' ? 'desde ' : '') . '$' . number_format((float) $monto, 2) . ' MXN';
    }
    $imagen = imagen_para_vista($p['imagen_url']);
    $nombre = $p['nombre'] . ($precio ? " — $precio" : '');
    $sin_punto = rtrim($p['nombre'], '. '); // Muchos nombres terminan en punto: en el título se ve raro
    return [
        'titulo' => $nombre . " en {$f['tienda']}",
        'descripcion' => recortar($p['descripcion'] ?: "Pídelo en Necutla y mándale tu pedido por WhatsApp a {$f['tienda']}.", 150),
        'pagina' => titulo_pagina($sin_punto, "$sin_punto en {$f['tienda']}"),
        'varias_fotos' => count($p['fotos']) > 1,
        'miniaturas' => count($p['fotos']) > 1 ? $p['fotos'] : [],
        // La foto principal y el nombre llegan pintados (plan 2026-11-22): la transición entre páginas (View
        // Transitions) llega a la foto real y no al dibujo de relleno
        'foto_principal' => $p['fotos'][0] ?? $p['imagen_url'],
        'nombre_h1' => $p['nombre'],
        'meta' => descripcion_meta($p['descripcion'] ?: "{$p['nombre']} de {$f['tienda']} en Necutla" . ($precio ? ", $precio" : '') . '.',
            "Pídelo en Necutla y manda tu pedido por WhatsApp a {$f['tienda']}."),
        'jsonld' => [
            jsonld_producto($p, $f['tienda'], $imagen),
            migas([['Inicio', '/'], [$f['tienda'], '/t/' . $f['slug']], [$p['nombre'], '/p/' . $id]]),
        ],
    ] + ($imagen ? ['imagen' => $imagen, 'alt' => $p['nombre'], 'ancho' => null, 'alto' => null] : []);
}

// "Ropa: productos y servicios de estudiantes | Necutla": usa la primera opción que quepa en 60 con la marca,
// que nunca se quita; si ninguna cabe, se recorta el nombre
function titulo_pagina(string $corto, string ...$opciones): string
{
    $marca = ' | Necutla';
    foreach ([...$opciones, $corto] as $t) if (mb_strlen($t . $marca) <= LARGO_TITULO) return $t . $marca;
    return recortar($corto, LARGO_TITULO - mb_strlen($marca)) . $marca;
}

// Descripción de 140 a 160 caracteres: la del dato y, si queda corta, frases que expliquen cómo pedir.
// Si se pasa, se corta en la última palabra completa.
function descripcion_meta(string $texto, string $relleno): string
{
    $texto = trim(preg_replace('/\s+/u', ' ', $texto));
    foreach ([$relleno, 'Necutla reúne las tiendas de la comunidad estudiantil.'] as $frase) {
        if (mb_strlen($texto) >= 140) break;
        $texto = rtrim($texto, '. ') . '. ' . $frase;
    }
    if (mb_strlen($texto) <= LARGO_DESCRIPCION) return $texto;
    $corte = mb_substr($texto, 0, LARGO_DESCRIPCION - 1);
    return rtrim(mb_substr($corte, 0, mb_strrpos($corte, ' ') ?: LARGO_DESCRIPCION - 1), ' .,;:') . '…';
}

function url_completa(string $ruta): string
{
    return rtrim((string) config('url_publica'), '/') . $ruta;
}

// Ruta de migas de pan (BreadcrumbList) de schema.org
function migas(array $pasos): array
{
    $lista = [];
    foreach ($pasos as $i => [$nombre, $ruta]) {
        $lista[] = ['@type' => 'ListItem', 'position' => $i + 1, 'name' => $nombre, 'item' => url_completa($ruta)];
    }
    return ['@context' => 'https://schema.org', '@type' => 'BreadcrumbList', 'itemListElement' => $lista];
}

// Producto (o servicio) con su precio de hoy, disponibilidad y calificación, para los resultados de búsqueda
function jsonld_producto(array $p, string $tienda, ?string $imagen): array
{
    $vendedor = ['@type' => 'Organization', 'name' => $tienda];
    $d = [
        '@context' => 'https://schema.org',
        '@type' => $p['tipo'] === 'servicio' ? 'Service' : 'Product',
        'name' => $p['nombre'],
        'url' => url_completa('/p/' . $p['id']),
    ];
    if ($p['descripcion']) $d['description'] = recortar($p['descripcion'], 500);
    if ($imagen) $d['image'] = url_completa($imagen);
    $fotos = array_values(array_filter(array_map('imagen_para_vista', $p['fotos'])));
    if (count($fotos) > 1) $d['image'] = array_map('url_completa', $fotos);
    if ($p['tipo'] === 'servicio') $d['provider'] = $vendedor;
    if ($p['precio'] !== null && $p['precio_modo'] !== 'cotizar') {
        $monto = number_format((float) ($p['oferta']['precio_oferta'] ?? $p['precio']), 2, '.', '');
        $d['offers'] = [
            '@type' => $p['precio_modo'] === 'desde' ? 'AggregateOffer' : 'Offer',
            ($p['precio_modo'] === 'desde' ? 'lowPrice' : 'price') => $monto,
            'priceCurrency' => 'MXN',
            'availability' => 'https://schema.org/' . ($p['agotado'] ? 'OutOfStock' : 'InStock'),
            'url' => url_completa('/p/' . $p['id']),
            'seller' => $vendedor,
        ];
    }
    if ($p['resenas'] > 0 && $p['calificacion']) {
        $d['aggregateRating'] = ['@type' => 'AggregateRating', 'ratingValue' => $p['calificacion'], 'reviewCount' => $p['resenas'],
            'bestRating' => 5, 'worstRating' => 1];
    }
    return $d;
}

// Portada: el sitio (con su buscador) y quién lo publica
function jsonld_portada(): array
{
    return [
        [
            '@context' => 'https://schema.org',
            '@type' => 'WebSite',
            'name' => 'Necutla',
            'alternateName' => 'Necutla, la ciudad del estudiante',
            'url' => url_completa('/'),
            'inLanguage' => 'es-MX',
            'potentialAction' => [
                '@type' => 'SearchAction',
                'target' => ['@type' => 'EntryPoint', 'urlTemplate' => url_completa('/?q={search_term_string}')],
                'query-input' => 'required name=search_term_string',
            ],
        ],
        [
            '@context' => 'https://schema.org',
            '@type' => 'Organization',
            'name' => 'Necutla',
            'url' => url_completa('/'),
            'logo' => url_completa('/imagenes/icono-512.png'),
            'email' => 'yancore@necutla.com',
        ],
    ];
}

// <script type="application/ld+json">: son datos, el navegador no los ejecuta. Sin "<" ni "&" en claro.
function bloque_jsonld(array $datos): string
{
    $json = json_encode($datos, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_THROW_ON_ERROR);
    return '<script type="application/ld+json">' . $json . '</script>';
}

function etiquetas_og(array $og, string $ruta): string
{
    $og += OG_GENERAL;
    $base = rtrim((string) config('url_publica'), '/');
    $e = fn($v) => htmlspecialchars((string) $v, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
    $lineas = [
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="Necutla">',
        '<meta property="og:locale" content="es_MX">',
        '<meta property="og:title" content="' . $e($og['titulo']) . '">',
        '<meta property="og:description" content="' . $e($og['descripcion']) . '">',
        '<meta name="twitter:card" content="summary_large_image">',
    ];
    // Las direcciones de og:url y og:image tienen que ser completas: sin url_publica no se ponen
    if ($base !== '') {
        $lineas[] = '<meta property="og:url" content="' . $e($base . $ruta) . '">';
        $imagen = $og['imagen'] . (str_contains($og['imagen'], '?') ? '&' : '?') . 'og=' . OG_VERSION;
        $lineas[] = '<meta property="og:image" content="' . $e($base . $imagen) . '">';
        if ($og['ancho']) {
            $lineas[] = '<meta property="og:image:width" content="' . $og['ancho'] . '">';
            $lineas[] = '<meta property="og:image:height" content="' . $og['alto'] . '">';
        }
        $lineas[] = '<meta property="og:image:alt" content="' . $e($og['alt']) . '">';
        if (empty($og['noindex'])) $lineas[] = '<link rel="canonical" href="' . $e($base . $ruta) . '">';
        foreach ($og['jsonld'] ?? [] as $datos) $lineas[] = bloque_jsonld($datos);
    }
    if (!empty($og['noindex'])) $lineas[] = '<meta name="robots" content="noindex">';
    return implode("\n  ", $lineas);
}

// Si la tienda o el producto no existe, sale pagina_no_existe(): 404, noindex y sin medir la visita.
// Si la base no responde, con la vista previa general y 200 (no se sabe si existe).
function og_sin_fallar(callable $fn): array
{
    try {
        return $fn() ?? ['no_existe' => true, 'noindex' => true];
    } catch (Throwable $e) {
        error_log('Necutla: vista previa sin datos: ' . $e->getMessage());
        return [];
    }
}

// Cloudflare Web Analytics (plan 2026-10-31-seguridad-turnstile-y-cloudflare-aparte): cuenta visitas sin cookies.
// Solo en las páginas públicas (Necutools no pasa por aquí) y solo si hay token en app/config.php. No es JS en
// línea: es un <script src> que la CSP permite (static.cloudflareinsights.com y cloudflareinsights.com).
function con_web_analytics(string $html): string
{
    $token = config('cloudflare_analytics');
    if (!is_string($token) || !preg_match('/^[a-f0-9]{32}$/', $token)) return $html;
    $script = '<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=\'{"token": "' . $token . '"}\'></script>';
    $fin = strrpos($html, '</body>');
    return $fin === false ? $html : substr($html, 0, $fin) . "  $script\n" . substr($html, $fin);
}

// Aviso de cookies y Google Tag Manager, solo si hay id en app/config.php. Google carga hasta que la persona acepta.
// Mi cuenta no lo lleva (contraseñas, teléfono y códigos) y Necutools tampoco (no pasa por aquí).
function con_tag_manager(string $html, string $archivo): string
{
    $id = config('google_tag_manager');
    if ($archivo === 'cuenta.html' || !is_string($id) || !preg_match('/^GTM-[A-Z0-9]{4,12}$/', $id)) return $html;
    $charset = '<meta charset="utf-8">';
    $pos = strpos($html, $charset);
    if ($pos === false) return $html;
    $pos += strlen($charset);
    return substr($html, 0, $pos) . "\n  <script defer src=\"/js/etiquetas.js\" data-gtm=\"$id\"></script>" . substr($html, $pos);
}

// Portada (plan 2026-11-08): el tablero y "Explorar las N tiendas" llegan ya pintados en el HTML, así la página
// no salta cuando hay más o menos tiendas que las 7 filas de esqueleto. portada.js los vuelve a pintar igual.
// Si la base falla, se queda el HTML de siempre (esqueletos y "Explorar las tiendas").
// Fila de tiendas de la barra de la tienda (plan 2026-11-24-rediseno-tienda-en-linea): llega pintada en todas las
// páginas para que no empuje el contenido. comun.js la llena solo si el servidor no pudo.
function con_departamentos(string $html, string $actual = ''): string
{
    try {
        $tiendas = filas('SELECT nombre, slug, icono FROM stands WHERE visible ORDER BY orden, nombre');
    } catch (Throwable $e) {
        error_log('Necutla: departamentos sin datos: ' . $e->getMessage());
        return $html;
    }
    if (!$tiendas) return $html;
    $e = fn($v) => htmlspecialchars((string) $v, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
    $icono = fn($n) => '<svg class="icon" aria-hidden="true"><use href="#i-' . $e($n) . '"></use></svg>';
    $filas = implode('', array_map(fn($t) => '<li><a href="/t/' . $e($t['slug']) . '"' . ($t['slug'] === $actual ? ' aria-current="page"' : '') . '>'
        . $icono($t['icono'] ?: 'store') . $e($t['nombre']) . '</a></li>', $tiendas));
    $filas .= '<li><a href="/promociones.html"' . ($actual === 'promociones' ? ' aria-current="page"' : '') . '>' . $icono('tag') . 'Promociones</a></li>';
    $filas .= '<li><a href="/paquetes.html"' . ($actual === 'paquetes' ? ' aria-current="page"' : '') . '>' . $icono('package') . 'Paquetes</a></li>';
    return str_replace('<ul id="departamentos-lista"></ul>', '<ul id="departamentos-lista">' . $filas . '</ul>', $html);
}

function con_tablero(string $html): string
{
    try {
        $tiendas = filas('SELECT nombre, slug, icono FROM stands WHERE visible ORDER BY orden, nombre');
    } catch (Throwable $e) {
        error_log('Necutla: tablero sin datos: ' . $e->getMessage());
        return $html;
    }
    if (!$tiendas) return $html;
    $e = fn($v) => htmlspecialchars((string) $v, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
    $icono = fn($n, $clase = '') => '<svg class="icon' . ($clase ? " $clase" : '') . '" aria-hidden="true"><use href="#i-' . $e($n) . '"></use></svg>';
    $filas = implode('', array_map(fn($t) => '<li><a class="board-row" href="/t/' . $e($t['slug']) . '">' . $icono($t['icono'] ?: 'store')
        . '<span class="board-name">' . $e($t['nombre']) . '</span>' . $icono('chevron-right', 'board-go') . '</a></li>', $tiendas));
    $html = str_replace('<ul class="board-list" id="board-list"></ul>', '<ul class="board-list" id="board-list">' . $filas . '</ul>', $html);
    if (count($tiendas) > 1) {
        $html = str_replace('id="hero-explorar">Explorar las tiendas</a>', 'id="hero-explorar">Explorar las ' . count($tiendas) . ' tiendas</a>', $html);
    }
    return $html;
}

// Tienda (plan 2026-11-11): el encabezado (nombre, descripción, aviso de WhatsApp, pestañas y subcategorías) llega
// ya pintado, para que las tarjetas no bajen de golpe cuando responde la API (era un salto de 0.13 a 1280 y 0.33 a 360).
// tienda.js lo vuelve a pintar igual, con las mismas reglas. Si la base falla, se queda el HTML de siempre.
function con_encabezado_tienda(string $html, string $slug): string
{
    try {
        $s = fila('SELECT id, nombre, descripcion, icono FROM stands WHERE slug = ? AND visible', [mb_substr($slug, 0, 60)]);
        if (!$s) return $html;
        $cuenta = fila("SELECT SUM(tipo = 'producto') AS productos, SUM(tipo = 'servicio') AS servicios FROM productos WHERE stand_id = ? AND visible", [$s['id']]);
        $ofertas = (int) valor('SELECT COUNT(*) FROM ofertas WHERE stand_id = ? AND activa AND (fin IS NULL OR fin >= ?)', [$s['id'], hoy()['fecha']]);
        $subs = filas("SELECT sc.nombre, sc.slug FROM subcategorias sc WHERE sc.stand_id = ?
                         AND EXISTS (SELECT 1 FROM productos p WHERE p.subcategoria_id = sc.id AND p.visible AND p.tipo = 'producto')
                       ORDER BY sc.orden, sc.nombre", [$s['id']]);
    } catch (Throwable $e) {
        error_log('Necutla: encabezado de tienda sin datos: ' . $e->getMessage());
        return $html;
    }
    $e = fn($v) => htmlspecialchars((string) $v, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
    $icono = '<svg class="icon" aria-hidden="true"><use href="#i-' . $e($s['icono'] ?: 'store') . '"></use></svg>';
    $html = preg_replace_callback('#<h1 id="store-title">.*?</h1>#s', fn() => '<h1 id="store-title">' . $icono . $e($s['nombre']) . '</h1>', $html, 1);
    $html = str_replace('<p id="store-desc"></p>', '<p id="store-desc">' . $e($s['descripcion']) . '</p>', $html);
    $html = str_replace('id="store-meta" hidden', 'id="store-meta"', $html);

    // Mismas reglas que pestanasDisponibles(), cambiarTab() y renderFiltros() de tienda.js
    $totales = ['productos' => (int) $cuenta['productos'], 'servicios' => (int) $cuenta['servicios'], 'ofertas' => $ofertas];
    $nombres = ['productos' => 'Productos', 'servicios' => 'Servicios', 'ofertas' => 'Ofertas'];
    $tabs = array_values(array_filter(array_keys($nombres), fn($t) => $t !== 'ofertas' || $ofertas));
    $pedida = is_string($_GET['tab'] ?? null) ? $_GET['tab'] : '';
    $activa = $pedida === 'ofertas' && in_array('ofertas', $tabs, true) ? 'ofertas' : 'productos';
    $botones = implode('', array_map(fn($t) => '<button type="button" class="btn secondary btn-sm" data-action="tab" data-tab="' . $t
        . '" aria-pressed="' . ($t === $activa ? 'true' : 'false') . '">' . $nombres[$t] . ' (' . $totales[$t] . ')</button>', $tabs));
    if (count($tabs) >= 2) {
        $html = str_replace('aria-label="Secciones de la tienda" hidden></div>', 'aria-label="Secciones de la tienda">' . $botones . '</div>', $html);
    }
    if ($activa === 'productos' && count($subs) >= 2) {
        $sub = is_string($_GET['sub'] ?? null) ? $_GET['sub'] : '';
        $boton = fn($slug, $nombre) => '<button type="button" class="btn secondary btn-sm" data-action="filtrar" data-sub="' . $e($slug)
            . '" aria-pressed="' . ($sub === $slug ? 'true' : 'false') . '">' . $e($nombre) . '</button>';
        $filtros = $boton('', 'Todo') . implode('', array_map(fn($x) => $boton($x['slug'], $x['nombre']), $subs));
        $html = str_replace('aria-label="Subcategorías" hidden></div>', 'aria-label="Subcategorías">' . $filtros . '</div>', $html);
    }
    return $html;
}

// Búsqueda que llega en la dirección (/?q=cable, desde la barra de otra página): los resultados aparecen arriba de todo.
// Si el bloque apareciera con el JS, empujaría el banner y lo demás (CLS de 0.3 a 0.7, plan
// 2026-11-27-jerarquia-precio-tienda-y-nombre-en-barra). Llega visible con esqueletos, y lo de abajo se oculta hasta que
// llegan los resultados (portada.js quita data-busqueda-url): lo que aparece debajo no mueve nada de la pantalla.
function con_busqueda_url(string $html): string
{
    $q = trim((string) ($_GET['q'] ?? ''));
    if (mb_strlen($q) < 2 || mb_strlen($q) > 60) return $html;
    $e = htmlspecialchars($q, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
    $esqueleto = '<div class="card card-producto esqueleto-card" aria-hidden="true"><span class="esqueleto esqueleto-img"></span>'
        . '<span class="esqueleto esqueleto-placa"></span><span class="esqueleto esqueleto-nombre"></span>'
        . '<span class="esqueleto esqueleto-linea is-corta"></span><span class="esqueleto esqueleto-boton"></span></div>';
    $html = str_replace('<main class="main-content container" id="contenido">', '<main class="main-content container" id="contenido" data-busqueda-url>', $html);
    $html = str_replace('<span id="search-estado-texto"></span>', '<span id="search-estado-texto">Buscando «' . $e . '» en todas las tiendas…</span>', $html);
    $html = str_replace('<section class="search-results" id="search-results" hidden>', '<section class="search-results" id="search-results">', $html);
    $html = preg_replace_callback('#<h2 class="section-title" id="search-title">Resultados</h2>#',
        fn() => '<h2 class="section-title" id="search-title">Resultados para “' . $e . '”</h2>', $html, 1);
    $html = str_replace('<div class="grid grid-productos" id="search-grid"></div>',
        '<div class="grid grid-productos" id="search-grid" aria-busy="true">' . str_repeat($esqueleto, 5) . '</div>', $html);
    return $html;
}

// Devuelve la respuesta de la página, o null si la ruta no es una página (la atiende la API)
// Con sesión de cliente, el enlace "Mi cuenta" de la barra de la tienda dice su primer nombre (plan
// 2026-11-24-cookies-metro-libros-y-nombre). Lee la sesión sin guardarla: no la renueva ni manda cookie, y si la
// base falla la página sale igual, con "Mi cuenta".
function con_nombre_cuenta(string $html): string
{
    if (leer_cookie(Sesion::nombreCookie()) === null) return $html;
    try {
        Sesion::cargar();
        $cliente = cargar_cliente();
    } catch (Throwable $e) {
        return $html;
    }
    $nombre = $cliente ? (preg_split('/\s+/u', trim((string) $cliente['nombre']))[0] ?? '') : '';
    if ($nombre === '') return $html;
    $e = htmlspecialchars($nombre, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
    return preg_replace_callback(
        '#<a class="barra-enlace" href="/cuenta.html">(\s*<svg[^>]*><use href="\#i-user"></use></svg>\s*)<span class="barra-texto">Mi cuenta</span>#',
        fn($m) => '<a class="barra-enlace barra-cuenta" href="/cuenta.html" aria-label="Mi cuenta: ' . $e . '">' . $m[1]
            . '<span class="barra-texto barra-nombre">' . $e . '</span>',
        $html, 1);
}

function pagina_publica(string $ruta): ?Respuesta
{
    if ($ruta === '/sitemap.xml') return respuesta_sitemap();
    $og = [];
    if (isset(PAGINAS_FIJAS[$ruta])) {
        $archivo = PAGINAS_FIJAS[$ruta];
        if (in_array($archivo, PAGINAS_NOINDEX, true)) $og['noindex'] = true;
        if ($archivo === 'index.html') $og['jsonld'] = jsonld_portada();
    } elseif (preg_match('#^/t/([a-z0-9-]{1,60})/?$#', $ruta, $m)) {
        $archivo = 'tienda.html';
        $og = og_sin_fallar(fn() => og_de_tienda($m[1]));
    } elseif (preg_match('#^/p/([1-9][0-9]{0,9})/?$#', $ruta, $m)) {
        $archivo = 'producto.html';
        $og = og_sin_fallar(fn() => og_de_producto((int) $m[1]));
    } else {
        return null;
    }
    if (!empty($og['no_existe'])) return pagina_no_existe($archivo === 'tienda.html' ? 'tienda' : 'producto');
    $html = file_get_contents(RAIZ . "/public/$archivo");
    // La dirección canónica de la portada es "/" (no "/index.html")
    $etiquetas = etiquetas_og($og, $archivo === 'index.html' ? '/' : (rtrim($ruta, '/') ?: '/'));
    // Con callback: un precio como "$150.00" no debe leerse como referencia ($15) del reemplazo
    $html = preg_replace_callback('#<!--og:inicio-->.*?<!--og:fin-->#s', fn() => "<!--og:inicio-->\n  $etiquetas\n  <!--og:fin-->", $html, 1);
    $e = fn($v) => htmlspecialchars((string) $v, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
    if (isset($og['pagina'])) {
        $html = preg_replace_callback('#<title>.*?</title>#s', fn() => '<title>' . $e($og['pagina']) . '</title>', $html, 1);
    }
    if (isset($og['meta'])) {
        $html = preg_replace_callback('#<meta name="description" content="[^"]*">#', fn() => '<meta name="description" content="' . $e($og['meta']) . '">', $html, 1);
    }
    // Los controles del carrusel llegan visibles: si aparecieran con el JS, en celular empujarían el texto
    if (!empty($og['varias_fotos'])) $html = str_replace('id="producto-fotos" hidden', 'id="producto-fotos"', $html);
    // Las miniaturas y el "1 de N" también llegan pintados (plan 2026-12-04-ficha-menus-y-subir-fotos)
    if (!empty($og['miniaturas'])) {
        $total = count($og['miniaturas']);
        $botones = '';
        foreach ($og['miniaturas'] as $i => $url) {
            $botones .= '<button type="button" data-action="foto-ir" data-i="' . $i . '" aria-label="Ver foto ' . ($i + 1) . " de $total\""
                . ' aria-pressed="' . ($i ? 'false' : 'true') . '"><img src="' . $e($url) . '" alt="" loading="lazy" decoding="async"></button>';
        }
        $html = str_replace('<div class="producto-miniaturas" id="producto-miniaturas" hidden></div>',
            '<div class="producto-miniaturas" id="producto-miniaturas">' . $botones . '</div>', $html);
        $html = str_replace('<p class="carrusel-cuenta" id="producto-cuenta"></p>', "<p class=\"carrusel-cuenta\" id=\"producto-cuenta\">1 de $total</p>", $html);
    }
    if (!empty($og['foto_principal'])) {
        $html = str_replace('<img id="producto-img" src="/imagenes/producto.svg" alt=""',
            '<img id="producto-img" src="' . $e($og['foto_principal']) . '" alt="' . $e($og['nombre_h1'] ?? '') . '"', $html);
    }
    if (isset($og['nombre_h1'])) {
        $html = preg_replace_callback('#<h1 id="producto-nombre">.*?</h1>#s', fn() => '<h1 id="producto-nombre">' . $e($og['nombre_h1']) . '</h1>', $html, 1);
    }
    if ($archivo === 'index.html') $html = con_busqueda_url(con_tablero($html));
    $html = con_departamentos($html, $archivo === 'tienda.html' ? $m[1] : (['promociones.html' => 'promociones', 'paquetes.html' => 'paquetes'][$archivo] ?? ''));
    if ($archivo === 'tienda.html' && !empty($og)) $html = con_encabezado_tienda($html, $m[1]);
    $html = con_nombre_cuenta($html);
    $html = con_web_analytics($html);
    $html = con_tag_manager($html, $archivo);
    // Se revalida siempre y, como puede llevar el nombre del cliente, solo se guarda en su navegador
    return binaria($html, 'text/html; charset=utf-8', ['Cache-Control' => 'private, no-cache']);
}

// Tienda o producto borrado, oculto o que nunca existió (plan 2026-12-14-direcciones-de-tiendas-borradas): sale 404.html
// con su mensaje, nunca la plantilla de tienda o de producto, y con estado 404 y noindex. No lleva Web Analytics ni Tag
// Manager: una dirección vieja no debe contarse como página visitada. El mensaje es el mismo en los tres casos, para no
// decir qué hay oculto.
function pagina_no_existe(string $que): Respuesta
{
    [$titulo, $texto] = $que === 'tienda'
        ? ['Esta tienda no está en Necutla', 'La quitaron, está oculta o la dirección está mal escrita. Las tiendas abiertas están en la portada.']
        : ['Este producto no está en Necutla', 'Lo quitaron, está oculto o la dirección está mal escrita. Los productos disponibles están en las tiendas de la portada.'];
    $html = file_get_contents(RAIZ . '/public/404.html');
    $html = str_replace(
        ['<title>Página no encontrada | Necutla</title>', '<h1>No encontramos esta página</h1>'],
        ["<title>$titulo | Necutla</title>", "<h1>$titulo</h1>"], $html);
    $html = preg_replace('#(<div class="page-head">.*?<p>).*?(</p>)#s', '${1}' . $texto . '${2}', $html, 1);
    $html = con_nombre_cuenta(con_departamentos($html));
    $respuesta = binaria($html, 'text/html; charset=utf-8', ['Cache-Control' => 'private, no-cache']);
    $respuesta->status = 404;
    return $respuesta;
}
