<?php
/**
 * Límite de intentos por cuenta (además del límite por IP).
 * 10 intentos sin acertar en 15 minutos frenan la cuenta 15 minutos, vengan de la IP que vengan.
 * Se cuenta igual si la cuenta no existe, para no revelar cuáles existen.
 */

const MAX_FALLOS = 10;
const VENTANA_FALLOS = 15 * 60; // segundos

function clave_cuenta($cuenta): string
{
    return mb_substr(mb_strtolower(js_trim((string) $cuenta)), 0, 120);
}

// Aparta el intento ANTES de revisar la contraseña o el código, en una sola consulta: así 20 peticiones a la vez
// no pasan todas antes de que la primera cuente su fallo. 429 si la cuenta está frenada o si este intento pasa
// del máximo (y entonces la frena 15 minutos). Si el intento sale bien, limpiar_fallos() borra la cuenta.
function exigir_no_frenada(string $tipo, $cuenta): void
{
    $clave = clave_cuenta($cuenta);
    $mensaje = 'Demasiados intentos fallidos con esta cuenta. Espera 15 minutos y vuelve a intentar.';
    // Mientras está frenada no se cuenta nada: si no, cada intento alargaría el freno
    if (valor('SELECT 1 FROM intentos_login WHERE tipo = ? AND cuenta = ? AND bloqueado_hasta > UTC_TIMESTAMP(6)', [$tipo, $clave])) {
        throw new ErrorHttp(429, $mensaje);
    }
    // Las asignaciones van de izquierda a derecha: fallos usa el bloqueado_hasta de antes. Con la ventana vencida
    // o con un freno ya terminado se empieza de cero.
    q('INSERT INTO intentos_login (tipo, cuenta, fallos) VALUES (?, ?, 1)
       ON DUPLICATE KEY UPDATE
         fallos = IF(actualizado_en < UTC_TIMESTAMP(6) - INTERVAL ? SECOND OR bloqueado_hasta <= UTC_TIMESTAMP(6), 1, fallos + 1),
         bloqueado_hasta = IF(bloqueado_hasta <= UTC_TIMESTAMP(6), NULL, bloqueado_hasta),
         actualizado_en = UTC_TIMESTAMP(6)',
      [$tipo, $clave, VENTANA_FALLOS]);
    if ((int) valor('SELECT fallos FROM intentos_login WHERE tipo = ? AND cuenta = ?', [$tipo, $clave]) > MAX_FALLOS) {
        q('UPDATE intentos_login SET bloqueado_hasta = UTC_TIMESTAMP(6) + INTERVAL ? SECOND WHERE tipo = ? AND cuenta = ?',
          [VENTANA_FALLOS, $tipo, $clave]);
        throw new ErrorHttp(429, $mensaje);
    }
}

// El intento ya se contó en exigir_no_frenada(); se deja para que cada ruta diga dónde falló
function registrar_fallo(string $tipo, $cuenta): void
{
}

function limpiar_fallos(string $tipo, $cuenta): void
{
    q('DELETE FROM intentos_login WHERE tipo = ? AND cuenta = ?', [$tipo, clave_cuenta($cuenta)]);
}
