## Discrepancias de pago y panel administrativo

| Método y ruta | Permisos | Respuesta |
|---|---|---|
| GET /api/administracion/discrepancias-pago/pendientes | Administrador activo | Total de pagos pendientes, sin declaraciones ni límite de 50 |
| GET /api/administracion/discrepancias-pago | Administrador activo | Hasta 50 casos antiguos, con puedeAcreditarse por pago |
| POST /api/administracion/discrepancias-pago/:pagoId/resolucion | Administrador activo | Resolución o conflicto 409 si el pago cambió |

Las consultas distinguen falta de sesión (401), acceso denegado (403) y bandeja vacía (200). La interfaz usa la elegibilidad devuelta por PostgreSQL. Al guardar se vuelve a comprobar con la reserva bloqueada. Solo procede acreditar si la reserva finalizó, el saldo coincide exactamente y no hay una propuesta de precio sin decidir. Rechazar Bs 120 frente a Bs 150 deja Bs 150 pendientes.

### Verificación local

Desde backend, con las variables PG de una base local, ejecutar npm.cmd test y luego node scripts/verificar-discrepancias.cjs ID_ADMIN sustituyendo ID_ADMIN por el identificador de un administrador activo de prueba.

El script contrasta el total y la lista reales en una misma transacción de solo lectura. Después ejecuta consultas con datos ficticios temporales. De 55 pagos excluye uno confirmado y uno resuelto. Dos declaraciones sobre el mismo pago cuentan una vez. La lista devuelve 50 de 53. Se comprueban propuesta decidida y pendiente, cancelación, diferencia de Bs 30 y saldo ausente. Esta prueba no recorre la pantalla de cambio de precio ni registra pagos.
