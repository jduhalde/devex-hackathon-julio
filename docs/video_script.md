# Guion del video — Fair Launch (~2:45)

Pantalla grabada **sin sonido** (Xbox Game Bar: Win+Alt+R graba la ventana activa) y **voz en off** agregada después en Clipchamp. Tres clips: Chrome (intro, README y la dApp), VS Code (tests) y Chrome (README, "Run it"). **Nunca mostrar la clave de Blockfrost, la frase de recuperación ni la contraseña de Lace, ni `frontend/.env.local`.** La clave se carga y Lace se desbloquea antes de grabar. Las esperas se cortan.

Grabado el 10/12/2026: el token `TOKEN_LANZAMIENTO` se lanzó en vivo a las 15:52 (tx `fb9c6970…`, fila 10 de la tabla del ciclo en el README).

## Clip 1 — Chrome

| # | Pantalla | Tiempo | Voz en off |
|---|---|---|---|
| 1 | La dApp arriba: encabezado "Fair Launch" (intro) | 30 s | "Cuando alguien crea una criptomoneda nueva, el equipo que la creó suele guardarse una parte grande, por ejemplo el 20 %. Los compradores tienen que confiar en que el equipo no va a vender todo apenas empieza, porque si lo hace, el precio se desploma y los compradores pierden su plata. Hoy esa promesa depende de la palabra del equipo. Fair Launch la reemplaza por una regla que nadie puede romper: la parte del equipo queda bloqueada en la propia blockchain y se libera de a poco. Y cualquiera puede comprobarlo sin confiar en nadie." |
| 2 | GitHub: nombre del repositorio y título del README | 10 s | "Este es el repositorio del proyecto." |
| 3 | README: Architecture | 15 s | "Son dos validadores en Aiken: una política de acuñación de un solo uso y un validador de vesting que compone vesting linear de contracts-library. El protocolo se puede pausar con el Settings de contracts-library y cobra una comisión por lanzamiento, exigida on-chain." |
| 4 | dApp: pasos 1 y 2 | 10 s | "Esta es la dApp, en preprod. Cada usuario usa su propia clave de Blockfrost, que queda solo en el navegador, y su billetera Lace; la página comprueba que la billetera esté en la misma red." |
| 5 | dApp: paso 3 | 15 s | "El protocolo oficial de este repositorio: está activo, cobra 5 tADA por lanzamiento y exige un vesting mínimo de 20 minutos. Si el administrador lo pausa, no se aceptan lanzamientos nuevos." |
| 6 | dApp: paso 4, "Lanzar", firma en Lace | — | "Lanzo un token: nombre, suministro, porción del equipo y duración. Con una sola firma se acuña todo el suministro, 200.000 van al contrato de vesting y se paga la comisión." |
| 7 | (espera cortada) | — | — |
| 8 | dApp: paso 5, TOKEN_LANZAMIENTO y DEMO verificados | 20 s | "Se confirmó. La página lo verifica solo con la cadena: recalcula la política desde la transacción de acuñación, comprueba el calendario y muestra el porcentaje del equipo. El vesting empieza diez minutos después del lanzamiento, así que todavía no hay nada para cobrar. DEMO es un lanzamiento de 14 días que dejamos corriendo para la revisión." |
| 9 | README: tabla del ciclo completo → explorador | 20 s | "Corrimos el ciclo completo en preprod: cobros parciales que coinciden con la fórmula token por token, un lanzamiento rechazado mientras el protocolo estaba en pausa y un cobro que funcionó igual durante la pausa." |

## Clip 4 — Chrome, cobro final (va después de la fila 8 del clip 1; ~25 s)

Paso 5: "Cobrar lo liberado" de TOKEN_LANZAMIENTO (vesting terminado, 100 % liberado) → firma en Lace → (espera cortada) → el lanzamiento desaparece de la lista → explorador con la tx `fd911817…` (200.000 del contrato a la billetera del equipo, 1 entrada → 1 salida). DEMO no se toca.

"Cuando termina el vesting, el equipo cobra lo liberado. Como se liberó todo, el contrato se vacía y el lanzamiento queda cerrado: en el explorador se ven los 200.000 tokens saliendo del contrato hacia el equipo."

Con el clip 4, la fila 9 del clip 1 se acorta a 10 s (solo la tabla del ciclo, sin el explorador).

## Clip 2 — VS Code (20 s)

Terminal maximizada con el final de `just build && just test` (`All tests passed`).

"Cada regla tiene un test de rechazo que cambia una sola variable respecto de un control aceptado. Esta es la batería completa, con la prueba de punta a punta en un devnet local: lanza, rechaza mientras está en pausa y libera en forma lineal. Dos auditores de IA externos revisaron cuatro puntos de control; sus hallazgos se convirtieron en tests o en arreglos."

## Clip 3 — Chrome, README "Run it" (15 s)

"Los límites: la porción pública no está protegida, y 'verificado' certifica el mecanismo, no la economía del token. Todo corre con just build, just test y just frontend. Gracias."
