<?php
/**
 * Cuentas de cliente (/api/clientes): registro, inicio y cierre de sesión.
 * Solo sirven para opinar sobre productos; el pedido sigue sin cuenta, por WhatsApp.
 * Se entra con el nombre de usuario o con el correo, en un solo campo, y después con el código que llega al correo
 * (app/codigos.php): también para crear la cuenta y para restablecer la contraseña. El teléfono es privado:
 * no sale en ninguna respuesta pública (opiniones, tiendas, pedidos).
 * La sesión es la misma cookie que la de Necutools, con clienteId en vez de adminId.
 * Al crear la cuenta se acepta la casilla de edad; la persona puede eliminar su cuenta con un código al correo
 * (sus opiniones se quedan como "Cliente de Necutla"). Plan: plans/planes/2026-11-04-cumplimiento-legal-cuenta-y-edad.md
 */

const MIN_PASSWORD_CLIENTE = 10;
const DUPLICADO_CLIENTE = 'Ese nombre de usuario o ese correo ya tienen cuenta. Inicia sesión o usa otros.';
const FALTA_EDAD = 'Marca la casilla de edad para seguir.';
// Lo que se lee de un cliente para su sesión (sin la contraseña)
const CAMPOS_CLIENTE = 'id, nombre, usuario, correo, telefono IS NOT NULL AS con_telefono, edad_aceptada_en IS NOT NULL AS con_edad, activo, sesion_version';

// Carga al cliente en cada petición: si desactivan su cuenta, se nota de inmediato
function cargar_cliente(): ?array
{
    if (!cuentas_clientes()) return null;
    $id = Sesion::get('clienteId');
    if (!$id) return null;
    $c = fila('SELECT ' . CAMPOS_CLIENTE . ' FROM clientes WHERE id = ?', [$id]);
    if (!$c || !a_bool($c['activo'])) return null;
    // Sesión iniciada antes del último cambio de contraseña: ya no vale
    if ((int) (Sesion::get('clienteVersion') ?? 0) !== (int) $c['sesion_version']) return null;
    return $c;
}

function requiere_cliente(string $mensaje = 'Inicia sesión con tu cuenta para opinar.'): array
{
    $cliente = cargar_cliente();
    if (!$cliente) throw new ErrorHttp(401, $mensaje);
    return Actual::$cliente = $cliente;
}

// Para pedir hace falta una cuenta completa. Con las cuentas en pausa nadie podría entrar: se pide como antes.
function requiere_comprador(): ?array
{
    if (!cuentas_clientes()) return null;
    $cliente = requiere_cliente('Inicia sesión con tu cuenta para mandar tu pedido.');
    if (datos_sesion_cliente($cliente)['incompleta']) throw new ErrorHttp(403, 'Completa tu cuenta en Mi cuenta para mandar tu pedido.');
    return $cliente;
}

// Los números de WhatsApp solo se entregan a quien puede pedir (se revisa una vez por petición)
function puede_pedir(): bool
{
    static $puede = null;
    if ($puede === null) {
        $cliente = cuentas_clientes() ? cargar_cliente() : null;
        $puede = !cuentas_clientes() || ($cliente && !datos_sesion_cliente($cliente)['incompleta']);
    }
    return $puede;
}

function password_cliente($valor, $confirmar, array $contiene, string $campo = 'La contraseña'): string
{
    return validar_contrasena($valor, MIN_PASSWORD_CLIENTE, $campo, $contiene, is_string($confirmar) ? $confirmar : '');
}

// La casilla "Tengo 18 años o más, o mi madre, padre o tutor me dio permiso": tiene que llegar marcada (true)
function exigir_edad(): void
{
    if (campo('edad') !== true) throw dato_invalido(FALTA_EDAD);
}

// Lo que ve el propio cliente de su sesión. incompleta: cuenta de antes del registro con usuario y teléfono,
// o de antes de la casilla de edad; falta dice qué pedirle en "Completa tu cuenta"
function datos_sesion_cliente(array $c): array
{
    $falta = ['usuario' => !$c['usuario'], 'telefono' => !a_bool($c['con_telefono']), 'edad' => !a_bool($c['con_edad'] ?? false)];
    return [
        'autenticado' => true, 'nombre' => $c['nombre'], 'usuario' => $c['usuario'] ?: null, 'correo' => $c['correo'],
        'incompleta' => in_array(true, $falta, true), 'falta' => $falta,
    ];
}

// Al cambiar o restablecer la contraseña: nadie que se quedó fuera sigue recibiendo los avisos de sus pedidos.
// Los navegadores y celulares con sesión válida vuelven a registrar su destino solos (comun.js, app).
function olvidar_avisos_cliente(int $clienteId): void
{
    q("DELETE FROM notificaciones_destinos WHERE para = 'cliente' AND cliente_id = ?", [$clienteId]);
}

// Cierra la sesión de cliente en los demás navegadores (si ahí también hay un admin, ese sigue dentro).
// Si alguno tenía una petición en curso y vuelve a guardar su sesión, sesion_version la invalida igual.
function cerrar_otras_sesiones_cliente(int $clienteId, ?string $exceptoId): void
{
    foreach (filas('SELECT id, datos FROM sesiones WHERE cliente_id = ? AND id <> ?', [$clienteId, (string) $exceptoId]) as $s) {
        $datos = json_decode($s['datos'], true) ?: [];
        unset($datos['clienteId']);
        q('UPDATE sesiones SET datos = ?, cliente_id = NULL WHERE id = ?',
          [json_encode($datos, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $s['id']]);
    }
}

// Nueva sesión al entrar (evita fijación de sesión). Si ya había un admin en este navegador, se conserva
// con sus tiempos (creada, adminUso). La de cliente no vence (app/sesiones.php).
function iniciar_sesion_cliente(array $cliente): array
{
    Sesion::regenerar(['adminId', 'adminVersion', 'usuario', 'creada', 'adminUso']);
    Sesion::set('clienteId', $cliente['id']);
    Sesion::set('clienteVersion', (int) ($cliente['sesion_version'] ?? 0));
    return datos_sesion_cliente($cliente);
}

// Cierra la sesión de cliente de este navegador. Si también hay una de Necutools, esa sigue (con otro id de sesión).
function cerrar_sesion_cliente(): void
{
    if (Sesion::get('adminId')) {
        Sesion::regenerar(['adminId', 'adminVersion', 'usuario', 'creada', 'adminUso']);
    } else {
        Sesion::destruir();
    }
}

// Borra la cuenta y lo que la identifica: códigos, frenos de login y sesiones. Las opiniones se quedan
// con cliente_id NULL (la llave foránea es ON DELETE SET NULL) y se muestran como "Cliente de Necutla".
function eliminar_cliente(array $c): void
{
    $id = (int) $c['id'];
    en_transaccion(function () use ($c, $id) {
        q('DELETE FROM codigos_correo WHERE correo = ? OR cliente_id = ?', [$c['correo'], $id]);
        q("DELETE FROM intentos_login WHERE tipo = 'cliente' AND cuenta IN (?, ?, ?, ?)",
          ["id:$id", "password:$id", $c['correo'], (string) $c['usuario']]);
        cerrar_otras_sesiones_cliente($id, Sesion::id());
        q('DELETE FROM clientes WHERE id = ?', [$id]);
    });
}

function limitar_cambios_cliente(): void
{
    limitar('cambios-cliente', 20, MIN_15, 'Demasiados cambios seguidos. Espera 15 minutos y vuelve a intentar.');
}

function rutas_clientes(): void
{
    // Cuentas en pausa ('cuentas_clientes' => false): nadie entra, se registra ni cambia datos
    if (!cuentas_clientes() && preg_match('#^/api/clientes/(?!sesion$)#i', Peticion::$ruta)) {
        throw new ErrorHttp(403, 'Las cuentas de cliente están en pausa por ahora. Para comprar no necesitas cuenta.');
    }
    get('/api/clientes/sesion', function () {
        if (!cuentas_clientes()) return ['autenticado' => false, 'pausa' => true];
        $cliente = cargar_cliente();
        $pendiente = codigo_pendiente();
        // Con sesión, el único paso de código que se retoma es el de eliminar la cuenta
        if ($cliente) return datos_sesion_cliente($cliente) + ($pendiente && $pendiente['proposito'] === 'eliminar' ? ['codigoPendiente' => $pendiente] : []);
        return ['autenticado' => false] + ($pendiente ? ['codigoPendiente' => $pendiente] : []);
    });

    // Nunca dice si el correo ya tiene cuenta: solo si está bien escrito y si su dominio recibe correos.
    // Consulta el DNS, por eso tiene su propio límite.
    post('/api/clientes/revisar-correo', function () {
        limitar('revisar-correo', 60, MIN_15, 'Espera unos minutos para revisar más correos.');
        $r = revisar_correo(campo('correo'));
        return ['valido' => true, 'correo' => $r['correo'], 'sugerencia' => $r['sugerencia']];
    });

    post('/api/clientes/registro', function () {
        // Holgado porque en la escuela muchos estudiantes salen a internet con la misma IP.
        // No cuentan los errores de captura (400), pero sí los correos que ya tienen cuenta (409): si no,
        // se podrían probar correos sin límite.
        limitar_si('registro', 30, UNA_HORA, 'Se crearon muchas cuentas desde esta conexión. Espera una hora y vuelve a intentar.',
            fn($s) => $s < 400 || $s === 409);
        $nombre = v_publico(campo('nombre'), 'tu nombre', 60, true);
        if (mb_strlen($nombre) < 2) throw dato_invalido('Escribe tu nombre con al menos 2 letras.');
        $usuario = usuario_valido(campo('usuario'));
        $tel = v_telefono(campo('pais'), campo('telefono'));
        $correo = correo_real(campo('correo'));
        $password = password_cliente(campo('password'), campo('confirmar'), [$nombre, $usuario, explode('@', $correo)[0]]);
        exigir_edad();
        // Captcha antes de revisar si el correo ya existe: un bot no puede probar correos
        exigir_captcha('registro');
        // Antes del bcrypt: un usuario o correo repetido no debe gastar CPU. No se dice cuál de los dos.
        if (valor('SELECT 1 FROM clientes WHERE correo = ? OR usuario = ?', [$correo, $usuario])) throw new ErrorHttp(409, DUPLICADO_CLIENTE);
        // La cuenta se crea hasta que llega el código del correo; mientras, el registro espera en el código
        $datos = ['nombre' => $nombre, 'usuario' => $usuario, 'pais' => $tel['pais'], 'telefono' => $tel['telefono'],
                  'hash' => cifrar_contrasena($password), 'edad' => true];
        return crear_codigo('registro', $correo, null, $datos, $nombre);
    });

    // Con el código correcto se crea la cuenta y la sesión se inicia sola
    post('/api/clientes/registro/codigo', function () {
        $f = verificar_codigo('registro', campo('codigo'));
        $d = $f['datos'];
        // Un registro pendiente de antes de la casilla no la trae: la cuenta la acepta después en "Completa tu cuenta"
        $edad = !empty($d['edad']);
        try {
            q('INSERT INTO clientes (nombre, usuario, correo, pais, telefono, password_hash, edad_aceptada_en)
               VALUES (?, ?, ?, ?, ?, ?, IF(?, UTC_TIMESTAMP(6), NULL))',
              [$d['nombre'], $d['usuario'], $f['correo'], $d['pais'], $d['telefono'], $d['hash'], (int) $edad]);
        } catch (PDOException $e) {
            if (error_bd($e) === 1062) throw new ErrorHttp(409, DUPLICADO_CLIENTE);
            throw $e;
        }
        $cliente = ['id' => ultimo_id(), 'nombre' => $d['nombre'], 'usuario' => $d['usuario'], 'correo' => $f['correo'],
                    'con_telefono' => 1, 'con_edad' => $edad, 'sesion_version' => 0];
        return iniciar_sesion_cliente($cliente);
    });

    // Un solo campo: con "@" es un correo; sin "@", un nombre de usuario. `correo` se sigue aceptando.
    post('/api/clientes/login', function () {
        limitar_si('login-cliente', 10, MIN_15, 'Demasiados intentos. Espera 15 minutos y vuelve a intentar.', fn($s) => $s >= 400);
        $crudo = existe('identificador') ? campo('identificador') : campo('correo');
        $identificador = is_string($crudo) ? mb_strtolower(js_trim($crudo)) : '';
        $password = is_string(campo('password')) ? campo('password') : '';
        if ($identificador === '' || $password === '' || mb_strlen($identificador) > 120 || mb_strlen($password) > 200) {
            throw dato_invalido('Escribe tu usuario o correo y tu contraseña.');
        }
        exigir_captcha('login');
        // correo y usuario se guardan en minúsculas y la columna compara exacto (utf8mb4_nopad_bin)
        $campos = 'SELECT ' . CAMPOS_CLIENTE . ', password_hash FROM clientes';
        $cliente = str_contains($identificador, '@')
            ? fila("$campos WHERE correo = ?", [$identificador])
            : fila("$campos WHERE usuario = ?", [$identificador]);
        // El freno por cuenta usa el id: así no se esquiva alternando el usuario y el correo. Uno que no existe
        // va con otro prefijo: escribir "id:5" o "password:5" no debe frenar la cuenta 5.
        $freno = $cliente ? "id:{$cliente['id']}" : 'texto:' . $identificador;
        exigir_no_frenada('cliente', $freno);
        $valido = password_verify($password, $cliente ? $cliente['password_hash'] : hash_falso());
        if (!$cliente || !$valido) {
            registrar_fallo('cliente', $freno);
            throw new ErrorHttp(401, 'Usuario, correo o contraseña incorrectos.');
        }
        limpiar_fallos('cliente', $freno);
        actualizar_hash_si_hace_falta('clientes', (int) $cliente['id'], $password, $cliente['password_hash']);
        if (!a_bool($cliente['activo'])) throw new ErrorHttp(403, 'Esta cuenta está desactivada.');
        // La contraseña está bien: falta el código que llega al correo
        return crear_codigo('login', $cliente['correo'], (int) $cliente['id'], null, $cliente['nombre']);
    });

    post('/api/clientes/login/codigo', function () {
        $f = verificar_codigo('login', campo('codigo'));
        $cliente = fila('SELECT ' . CAMPOS_CLIENTE . ' FROM clientes WHERE id = ?', [(int) $f['cliente_id']]);
        if (!$cliente || !a_bool($cliente['activo'])) throw new ErrorHttp(403, 'Esta cuenta está desactivada.');
        return iniciar_sesion_cliente($cliente);
    });

    post('/api/clientes/codigo/reenviar', function () {
        exigir_captcha('reenviar');
        return reenviar_codigo();
    });

    // Olvidé mi contraseña. Siempre responde lo mismo, exista o no la cuenta: no revela qué correos tienen cuenta.
    post('/api/clientes/restablecer', function () {
        limitar('restablecer', 10, MIN_15, 'Demasiados intentos. Espera 15 minutos y vuelve a intentar.');
        $crudo = campo('identificador');
        $identificador = is_string($crudo) ? mb_strtolower(js_trim($crudo)) : '';
        if ($identificador === '' || mb_strlen($identificador) > 120) throw dato_invalido('Escribe tu usuario o correo.');
        exigir_captcha('restablecer');
        $esCorreo = str_contains($identificador, '@');
        $cliente = fila('SELECT id, nombre, correo, activo FROM clientes WHERE ' . ($esCorreo ? 'correo' : 'usuario') . ' = ?', [$identificador]);
        $mostrar = $esCorreo ? $identificador : null;
        if ($cliente && a_bool($cliente['activo'])) {
            try {
                crear_codigo('restablecer', $cliente['correo'], (int) $cliente['id'], null, $cliente['nombre'], true);
                Sesion::set('codigo', Sesion::get('codigo') + ['visible' => $esCorreo]);
            } catch (ErrorHttp $e) {
                if ($e->status !== 429) throw $e;
                codigo_falso('restablecer', $mostrar); // demasiados envíos a esa cuenta: no se dice
            }
        } else {
            codigo_falso('restablecer', $mostrar);
        }
        return respuesta_codigo('restablecer', $mostrar);
    });

    // Con el código correcto, la sesión puede poner una contraseña nueva durante 10 minutos
    post('/api/clientes/restablecer/codigo', function () {
        $f = verificar_codigo('restablecer', campo('codigo'));
        // Con la versión de la cuenta: si la contraseña cambia antes de usar el permiso, el permiso ya no vale
        $version = (int) valor('SELECT sesion_version FROM clientes WHERE id = ?', [(int) $f['cliente_id']]);
        Sesion::set('restablecer', ['clienteId' => (int) $f['cliente_id'], 'hasta' => ahora_ms() + CODIGO_VIDA * 1000, 'version' => $version]);
        return ['ok' => true];
    });

    post('/api/clientes/restablecer/password', function () {
        $r = Sesion::get('restablecer');
        if (!$r || $r['hasta'] < ahora_ms()) {
            Sesion::quitar('restablecer');
            throw new ErrorHttp(410, 'Pasaron más de 10 minutos. Pide otro código para cambiar tu contraseña.');
        }
        $cliente = fila('SELECT ' . CAMPOS_CLIENTE . ' FROM clientes WHERE id = ?', [$r['clienteId']]);
        if (!$cliente || !a_bool($cliente['activo'])) throw new ErrorHttp(403, 'Esta cuenta está desactivada.');
        if ((int) ($r['version'] ?? -1) !== (int) $cliente['sesion_version']) {
            Sesion::quitar('restablecer');
            throw new ErrorHttp(410, 'La contraseña de esta cuenta cambió. Pide otro código para cambiarla.');
        }
        $contiene = [$cliente['nombre'], $cliente['usuario'], explode('@', $cliente['correo'])[0]];
        $nueva = password_cliente(campo('nueva'), campo('confirmar'), $contiene, 'La contraseña nueva');
        // Solo si la versión sigue igual (otra petición pudo cambiarla mientras tanto)
        if (ejecutar('UPDATE clientes SET password_hash = ?, sesion_version = sesion_version + 1 WHERE id = ? AND sesion_version = ?',
            [cifrar_contrasena($nueva), $cliente['id'], (int) $cliente['sesion_version']]) !== 1) {
            Sesion::quitar('restablecer');
            throw new ErrorHttp(410, 'La contraseña de esta cuenta cambió. Pide otro código para cambiarla.');
        }
        olvidar_avisos_cliente((int) $cliente['id']);
        $cliente['sesion_version'] = (int) valor('SELECT sesion_version FROM clientes WHERE id = ?', [$cliente['id']]);
        Sesion::quitar('restablecer');
        limpiar_fallos('cliente', "id:{$cliente['id']}");
        // Fuera de los demás navegadores y con sesión nueva aquí
        $datos = iniciar_sesion_cliente($cliente);
        cerrar_otras_sesiones_cliente($cliente['id'], Sesion::id());
        return $datos;
    });

    // Cambiar la contraseña: pide la actual (con freno por cuenta) y la nueva dos veces
    put('/api/clientes/password', function () {
        limitar_cambios_cliente();
        $cliente = requiere_cliente();
        $hashActual = valor('SELECT password_hash FROM clientes WHERE id = ?', [$cliente['id']]);
        $freno = "password:{$cliente['id']}";
        exigir_no_frenada('cliente', $freno);
        $actual = is_string(campo('actual')) ? campo('actual') : '';
        if ($actual === '' || mb_strlen($actual) > 200 || !password_verify($actual, $hashActual)) {
            registrar_fallo('cliente', $freno);
            throw dato_invalido('Tu contraseña actual no es correcta.');
        }
        limpiar_fallos('cliente', $freno);
        $contiene = [$cliente['nombre'], $cliente['usuario'], explode('@', $cliente['correo'])[0]];
        $nueva = password_cliente(campo('nueva'), campo('confirmar'), $contiene, 'La contraseña nueva');
        if ($nueva === $actual) throw dato_invalido('La contraseña nueva debe ser distinta a la actual.');
        q('UPDATE clientes SET password_hash = ?, sesion_version = sesion_version + 1 WHERE id = ?', [cifrar_contrasena($nueva), $cliente['id']]);
        olvidar_avisos_cliente((int) $cliente['id']);
        $version = (int) valor('SELECT sesion_version FROM clientes WHERE id = ?', [$cliente['id']]);
        // Id de sesión nuevo aquí y fuera de los demás navegadores
        Sesion::regenerar(['adminId', 'adminVersion', 'usuario', 'clienteId', 'clienteVersion', 'creada', 'adminUso']);
        Sesion::set('clienteVersion', $version);
        cerrar_otras_sesiones_cliente($cliente['id'], Sesion::id());
        return ['ok' => true];
    });

    // Cuentas de antes del registro con usuario y teléfono, o de antes de la casilla de edad: completan lo que falte
    put('/api/clientes/completar', function () {
        limitar_cambios_cliente();
        $cliente = requiere_cliente();
        $usuario = $cliente['usuario'] ?: usuario_valido(campo('usuario'));
        $tel = a_bool($cliente['con_telefono']) ? ['pais' => null, 'telefono' => null] : v_telefono(campo('pais'), campo('telefono'));
        if (!a_bool($cliente['con_edad'])) exigir_edad();
        try {
            q('UPDATE clientes SET usuario = ?, pais = COALESCE(?, pais), telefono = COALESCE(?, telefono),
                      edad_aceptada_en = COALESCE(edad_aceptada_en, UTC_TIMESTAMP(6)) WHERE id = ?',
              [$usuario, $tel['pais'], $tel['telefono'], $cliente['id']]);
        } catch (PDOException $e) {
            if (error_bd($e) === 1062) throw new ErrorHttp(409, 'Ese nombre de usuario ya está ocupado. Elige otro.');
            throw $e;
        }
        return datos_sesion_cliente(['nombre' => $cliente['nombre'], 'usuario' => $usuario, 'correo' => $cliente['correo'],
                                     'con_telefono' => 1, 'con_edad' => 1]);
    });

    // Eliminar la cuenta, paso 1: manda un código al correo de la cuenta (con sesión iniciada)
    post('/api/clientes/eliminar', function () {
        limitar_cambios_cliente();
        $cliente = requiere_cliente();
        return crear_codigo('eliminar', $cliente['correo'], (int) $cliente['id'], null, $cliente['nombre']);
    });

    // Paso 2: con el código correcto de esta misma cuenta se borra y se cierra la sesión de cliente
    post('/api/clientes/eliminar/codigo', function () {
        $cliente = requiere_cliente();
        $f = verificar_codigo('eliminar', campo('codigo'));
        if ((int) $f['cliente_id'] !== (int) $cliente['id']) throw new ErrorHttp(410, 'Pide un código nuevo para seguir.');
        eliminar_cliente($cliente);
        cerrar_sesion_cliente();
        return ['autenticado' => false, 'eliminada' => true];
    });

    post('/api/clientes/logout', function () {
        cerrar_sesion_cliente();
        return ['autenticado' => false];
    });

    // ================= Mis pedidos (plan 2026-11-22-app-nativa-mis-pedidos-y-descarga) =================
    // Solo los pedidos de esta cuenta, del más nuevo al más viejo, de 50 en 50 (?antes=<id> del último que se vio).
    // Sin la huella ni el stock: eso es de Necutools. Desde el plan 2026-12-12 lleva el slug y los números de WhatsApp
    // de la tienda (los mismos que ve con sesión en su página) y, por línea, el tipo, el id y el color para "Pedir de
    // nuevo". La nota de la tienda es para el cliente (plan 2026-12-13-nota-del-pedido-para-el-cliente).
    get('/api/clientes/pedidos', function () {
        $cliente = requiere_cliente('Inicia sesión para ver tus pedidos.');
        $antes = consulta('antes');
        if ($antes !== null && (!is_string($antes) || !preg_match('/^[1-9][0-9]{0,9}$/', $antes))) throw dato_invalido('La página de pedidos no es válida.');
        $params = [$cliente['id']];
        $sql = 'SELECT pe.id, s.nombre AS tienda, s.slug, s.whatsapp, pr.titulo AS paquete, pe.folio, pe.codigo, pe.descuento, pe.items, pe.total, pe.piezas, pe.estado, pe.nota, pe.creado_en' . UNIR_PEDIDO . ' WHERE pe.cliente_id = ?';
        if ($antes !== null) {
            $sql .= ' AND pe.id < ?';
            $params[] = (int) $antes;
        }
        $filas = filas($sql . ' ORDER BY pe.id DESC LIMIT ' . (MIS_PEDIDOS_POR_PAGINA + 1), $params);
        $hayMas = count($filas) > MIS_PEDIDOS_POR_PAGINA;
        $filas = array_slice($filas, 0, MIS_PEDIDOS_POR_PAGINA);
        $lineas = lineas_de_pedidos(array_column($filas, 'id'));
        $tiendas = tiendas_de_pedidos(array_column($filas, 'id'));
        return [
            'pedidos' => array_map(function ($f) use ($lineas, $tiendas) {
                // Los pedidos de antes de pedido_items solo tienen el JSON de respaldo
                $suyas = $lineas[$f['id']] ?? null;
                $items = $suyas !== null
                    ? array_map(fn($l) => ['nombre' => $l['nombre'], 'cantidad' => $l['cantidad'], 'subtotal' => $l['subtotal'], 'color' => $l['color']['nombre'] ?? null,
                        'tipo' => $l['tipo'], 'id' => $l['id'], 'color_id' => $l['color']['id'] ?? null, 'precio' => $l['precio']]
                        // Lo que trae el paquete, con el color que eligió (sin el stock, que es de Necutools)
                        + (isset($l['contenido']) ? ['contenido' => array_map(fn($c) => ['producto_id' => $c['producto_id'], 'stand_id' => $c['stand_id'], 'nombre' => $c['nombre'],
                            'cantidad' => $c['cantidad'], 'color_id' => $c['color_id'],
                            'color' => array_column($c['colores'], 'nombre', 'id')[$c['color_id'] ?? 0] ?? null], $l['contenido'])] : []), $suyas)
                    : array_map(fn($i) => ['nombre' => (string) ($i['nombre'] ?? ''), 'cantidad' => (int) ($i['cantidad'] ?? 0), 'subtotal' => a_float($i['subtotal'] ?? null), 'color' => null,
                        'tipo' => null, 'id' => null, 'color_id' => null], array_values(array_filter(a_lista($f['items']), 'is_array')));
                return [
                    'id' => $f['id'], 'tienda' => $f['tienda'], 'paquete' => $f['paquete'], 'estado' => $f['estado'],
                    'total' => (float) $f['total'], 'piezas' => $f['piezas'], 'creado_en' => fecha_iso($f['creado_en']), 'items' => $items,
                    'folio' => $f['folio'], 'codigo' => $f['codigo'], 'descuento' => (float) $f['descuento'],
                    // Con sus números solo mientras falta confirmar: es para "Abrir WhatsApp otra vez"
                    'tiendas' => array_map(fn($t) => ['stand_id' => $t['stand_id'], 'nombre' => $t['nombre'], 'enviado' => $t['cliente_envio_en'] !== null,
                        'recibido' => $t['recibido_en'] !== null, 'listo' => $t['listo_en'] !== null,
                        'numeros' => $f['estado'] === 'por_confirmar' ? numeros_de($t) : []], $tiendas[$f['id']] ?? []),
                    'nota' => $f['nota'], 'slug' => $f['slug'], 'whatsapp' => $f['slug'] !== null ? numeros_de($f) : [],
                    // Listo para entregar: en proceso y con todas sus tiendas listas (las piezas por artículo no se le muestran)
                    'listo' => $f['estado'] === 'en_proceso' && ($tiendas[$f['id']] ?? []) && !array_filter($tiendas[$f['id']], fn($t) => $t['listo_en'] === null),
                ];
            }, $filas),
            'hay_mas' => $hayMas,
        ];
    });

    // ================= "¿Enviaste el mensaje?" y cancelar antes de que la tienda confirme (plan 2026-12-19) =================
    // Solo el dueño del pedido. Un folio ajeno responde igual que uno que no existe.
    $miPedido = function ($folio): array {
        $cliente = requiere_cliente('Inicia sesión para ver tus pedidos.');
        limitar('mis-pedidos', 60, UNA_HORA, 'Demasiados cambios seguidos. Espera un rato y vuelve a intentar.');
        $p = is_string($folio) && preg_match(FOLIO_VALIDO, $folio)
            ? fila('SELECT id, folio, estado FROM pedidos WHERE folio = ? AND cliente_id = ? FOR UPDATE', [$folio, $cliente['id']]) : null;
        if (!$p) throw new ErrorHttp(404, 'Ese pedido no existe.');
        return $p;
    };

    // Lo que dice el cliente se guarda como dato; el estado solo lo cambia la tienda
    post('/api/clientes/pedidos/:folio/enviado', function ($folio) use ($miPedido) {
        $tienda = id_opcional(campo('stand_id'), 'La tienda');
        return en_transaccion(function () use ($folio, $tienda, $miPedido) {
            $p = $miPedido($folio);
            if ($p['estado'] === 'por_confirmar') {
                q('UPDATE pedido_tiendas SET cliente_envio_en = UTC_TIMESTAMP(6) WHERE pedido_id = ? AND cliente_envio_en IS NULL' . ($tienda ? ' AND stand_id = ?' : ''),
                  $tienda ? [$p['id'], $tienda] : [$p['id']]);
            }
            return ['folio' => $p['folio'], 'estado' => $p['estado']];
        });
    });

    post('/api/clientes/pedidos/:folio/cancelar', function ($folio) use ($miPedido) {
        return en_transaccion(function () use ($folio, $miPedido) {
            $p = $miPedido($folio);
            if ($p['estado'] === 'cancelado') return ['folio' => $p['folio'], 'estado' => 'cancelado'];
            if ($p['estado'] !== 'por_confirmar' || valor('SELECT 1 FROM pedido_tiendas WHERE pedido_id = ? AND recibido_en IS NOT NULL LIMIT 1', [$p['id']])) {
                throw new ErrorHttp(409, 'La tienda ya confirmó este pedido. Escríbele por WhatsApp para cancelarlo.');
            }
            q("UPDATE pedidos SET estado = 'cancelado', nota = COALESCE(nota, 'Lo canceló el cliente'), actualizado_en = UTC_TIMESTAMP(6) WHERE id = ?", [$p['id']]);
            return ['folio' => $p['folio'], 'estado' => 'cancelado'];
        });
    });
}

const MIS_PEDIDOS_POR_PAGINA = 50;
