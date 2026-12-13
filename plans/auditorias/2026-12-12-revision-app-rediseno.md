# Revisión de la app 3.0.0 con las skills (rediseño)

- **Fecha:** 2026-12-12
- **Plan:** `plans/planes/2026-12-12-rediseno-app-movil.md` (prompt 8)
- **Alcance:** NecutlaMovil después de los prompts 1 a 7, y el cambio de `GET /api/clientes/pedidos`.

Este resumen no lleva detalles explotables. Las reglas de `plans/CLAUDE.md` ganan sobre lo que sugieren las skills.

## android-ux (las 10 categorías de la auditoría de Material 3)

| # | Categoría | Resultado | Notas |
|---|---|---|---|
| 1 | Tokens de color | Pasa | Todo usa `N` (los tokens de `style.css`), conectado a `colorScheme`. El único hex fuera de `Tema.kt` es el color de la notificación (`--tinta`), porque `NotificationCompat` no lee el tema. Color dinámico apagado a propósito: es la marca. |
| 2 | Tipografía | Pasa (con regla propia) | Todo sale de `Letra` (la escala de la web) dentro de `MaterialTheme.typography`. Los `copy(fontSize = …)` reutilizan tamaños de la misma escala. |
| 3 | Forma | Pasa (con regla propia) | Radios por jerarquía de `plans/CLAUDE.md` (`N.RBoton`, `N.RTarjeta`, `N.RPanel`). No quedan radios sueltos, salvo las píldoras (999 dp). |
| 4 | Elevación y superficie | Pasa | Sin sombras salvo el toast. Las capas se separan con bordes `--linea`, como pide el proyecto. |
| 5 | Componentes | Pasa | Solo Material 3 (sin `androidx.compose.material.`). |
| 6 | Diseño y espacios | Arreglado | En tableta las listas usaban todo el ancho. Ahora el contenido llega a 840 dp como máximo y va centrado. |
| 7 | Navegación | Arreglado | La barra de abajo ocultaba los nombres. Ahora muestra siempre icono y nombre en las 5 pestañas, con la elegida marcada. |
| 8 | Movimiento | Pasa | Solo responde a acciones (transiciones de pantalla, el aviso al agregar). Respeta "Quitar animaciones" (`LocalSinMovimiento`). |
| 9 | Accesibilidad | Arreglado | Ver la sección de abajo. |
| 10 | Tema | Pasa (parcial a propósito) | Un solo `MaterialTheme`. No hay tema oscuro: la web tampoco lo tiene. |

## android-accessibility
- **Tarjeta de producto:** es un solo nodo (`mergeDescendants`). Antes la foto repetía el nombre; ahora la foto no tiene descripción dentro de la tarjeta. El botón "+" se queda como nodo propio, con "Agregar <nombre> al carrito".
- **Objetivos táctiles:** la etiqueta de la tienda sobre la foto medía 32 dp y se podía tocar. Ahora no se puede tocar: la tienda se abre desde "Vendido por" en la ficha. Los chips de tiendas de Inicio pasaron de 44 a 48 dp.
- **Encabezados:** los títulos de sección, de la tienda, de la bienvenida, de "Así se pide", de "Buscaste antes" y de cada pedido llevan `heading()`.
- **Línea de tiempo del pedido:** se anuncia como un solo nodo ("Seguimiento: … (listo), … (en curso), … (pendiente)").
- **Preguntas frecuentes:** cada pregunta dice si está "Abierta" o "Cerrada".
- **Contraste:** las combinaciones nuevas cumplen AA: `--hoja` y `--tinta-suave` sobre `--tinta`, `--tinta` sobre `--senal`, y `--texto-2` sobre `--hoja`.

## ar-compose-ui
- El estado vive en objetos de `data/` (`Carrito`, `Guardados`, `Recientes`, `Preferencias`) con `StateFlow`, y las pantallas lo leen con `collectAsState`.
- Los efectos usan llaves correctas.
- "Pedir de nuevo" corre en el alcance de la pantalla con su estado de ocupado. El pedido se sigue guardando en un alcance que no muere con la pantalla.

## compose-performance-audit, rendimiento y R8
- **R8 en release:** `isMinifyEnabled` y `isShrinkResources` encendidos, con `proguard-android-optimize.txt` y una sola regla de conservar (la interfaz del captcha). Ya cumplía `configuring-r8-for-compose`.
- **Reportes del compilador** (release, `diagnosing-compose-stability`):
  - salto inteligente (strong skipping) encendido;
  - 320 de 472 composables se pueden saltar;
  - 2 clases inestables, `NecutlaApp` y `AvisosFcm`, que no se pasan a la interfaz.
  Los productos llegan como `JSONObject`: con el salto inteligente se comparan por instancia, y la caché `Memoria` devuelve la misma instancia mientras no se recargue.
- **Listas** (`optimizing-lazy-layouts`): todas las listas de las pantallas de compra llevan `key` y `contentType`. A las opiniones de Inicio les faltaba la llave.
- **Perfil base:** no se generó. Hace falta agregar los plugins de Baseline Profile y Macrobenchmark y la dependencia `profileinstaller`, e instalar una app de pruebas más en el teléfono del usuario. Queda como pendiente para que el usuario lo decida.

## ar-security-audit (lo nuevo)
- **Guardados, búsquedas recientes y preferencias:** solo ids, textos de búsqueda y banderas, en `SharedPreferences` privadas. No se mandan a ningún lado, y el respaldo de Android sigue apagado (`allowBackup=false` y `sin_respaldo`).
- **Compartir:** solo manda el enlace público (`https://necutla.com/p/<id>` o `/t/<slug>`).
- **`GET /api/clientes/pedidos`:** un cambio de solo lectura y solo de la cuenta del propio cliente (`requiere_cliente`). Suma:
  - el slug;
  - los números de WhatsApp de la tienda, por `numeros_de()`, que respeta `puede_pedir()` y son los mismos que ve con sesión en la tienda;
  - por línea, el tipo, el id y el color.
  No expone datos de otras cuentas ni de Necutools. La nota del pedido **no** se agregó: Necutools dice que solo la ven los
  vendedores y la prueba `MPD` de `ataques.js` lo exige (ver el pendiente en `plans/MEMORIA.md`).
- **WhatsApp desde Mis pedidos:** el mensaje se arma en el teléfono y se codifica con `Uri.encode`, como el del carrito.
