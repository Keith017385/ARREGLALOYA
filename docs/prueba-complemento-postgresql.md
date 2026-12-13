## Complemento de anticipo después de modificar el precio

Base de ensayo 0b9d7fd. Verificación local del 12 de diciembre de 2026 con dos conexiones independientes de PostgreSQL, servicios y repositorios del backend. Ampliación en 85dc640 y 8707d04 con tres sesiones HTTP contra NestJS. Se usaron datos ficticios, sin navegador ni transferencia bancaria real.

### API del cliente

| Método | Ruta | Resultado |
|---|---|---|
| GET | /api/reservas/:reservaId/complemento-anticipo | Precio, anticipo objetivo, recibido y complemento pendiente. Una reserva ajena o no disponible devuelve 404. |
| POST | /api/reservas/:reservaId/complemento-anticipo/solicitudes | Sin importe enviado por el navegador. Devuelve solicitudId, importeSolicitado y reutilizada. Un tercero recibe 403 y un cambio pendiente o cobro en curso provoca 409. |
| POST | /api/reservas/:reservaId/complemento-anticipo/solicitudes/:solicitudId/declaraciones | Solo el titular. Campo multipart comprobante PDF, PNG o JPEG hasta 5 MB. Devuelve 201, 400 sin archivo, 401 sin sesión, 404 para otra cuenta y 409 si cambió el saldo o existe otro envío. |
| GET | /api/administracion/anticipos-pendientes | La propiedad tipo distingue anticipos de complementos. |
| POST | /api/administracion/anticipos/:declaracionId/resolucion | Administrador activo. Para acreditar requiere referencia y fecha bancaria. Un rechazo guarda el motivo. |
| POST | /api/reservas/:reservaId/finalizacion/codigos | El trabajador obtiene el código solo después de resolver el precio y cubrir el anticipo. |
| POST | /api/reservas/:reservaId/finalizacion/confirmacion | El cliente presenta el código. Se revalida el fondo bajo bloqueo antes de consumirlo. |

### Casos y evidencia

| Caso | Entrada | Resultado esperado | Resultado observado |
|---|---|---|---|
| Precio rechazado | Bs 200 a 240 | Conservar Bs 200 | Bs 200 |
| Precio aceptado | Bs 200 a 240 | Objetivo 60, recibido 50, diferencia 10 | PostgreSQL devolvió 60, 50 y 10 |
| Comisión y saldo | Sin acreditar el complemento | Comisión 3 y saldo directo 190 | 3 y 190 |
| Permisos | Trabajador intenta decidir y solicitar | Ambas operaciones denegadas | Ambas denegadas |
| Cambio sin decidir | Nueva propuesta por Bs 250 | Bloquear solicitud | Bloqueada hasta rechazar la propuesta |
| Concurrencia | Dos solicitudes simultáneas por Bs 10 | Mismo ID y fondos intactos | Mismo ID, saldo directo 190 |

### Revisión, cierre y pago directo

| Prueba | Resultado esperado | Observación |
|---|---|---|
| Envíos simultáneos | Un solo comprobante pendiente | Un envío aceptado y un conflicto |
| Rechazo y corrección | Mantener saldo y mostrar motivo | Bs 190 sin acreditar, motivo visible en consulta del titular y nuevo envío admitido |
| Acreditación por cliente o trabajador | Denegar | HTTP 403 en ambos casos |
| Administración sin referencia | Denegar | HTTP 400 |
| Dos acreditaciones simultáneas | Un asiento de acreditación | Una sola decisión, un evento de acreditación, Bs 60 recibidos, Bs 3 de comisión y saldo Bs 180 |
| Cierre con código previo al cambio | No cerrar con propuesta o complemento pendiente | Antes del ajuste se reprodujo HTTP 201 con comprobante en revisión. Después se obtuvo 409 en ambos escenarios |
| Cierre luego de acreditar | Mantener el servicio en ejecución hasta confirmar el código | Se emitió y confirmó un nuevo código con HTTP 201 |
| Pago final | El cliente registra Bs 180 y el trabajador confirma | Confirmación HTTP 200 y saldo cero verificado en la API y v_fondo |

La prueba de concurrencia usa dos conexiones independientes. La prueba HTTP usa tres sesiones y repite solicitudes de manera secuencial. Ninguna crea transferencias bancarias. Si ya se pagó por fuera, corresponde conciliar antes de repetir la transferencia.

### Reproducción

Desde backend ejecutar npm.cmd test y luego node scripts/verificar-precio-complemento.cjs RESERVA CLIENTE TRABAJADOR ADMIN con variables PG de una base local de pruebas. Se requiere PGHOST 127.0.0.1 o ::1, permiso CREATEDB y una base sin otras conexiones que el rol pueda clonar. Usar una reserva en ejecución con Bs 50 recibidos, sin propuesta pendiente ni desembolsos. El ensayo crea una copia temporal, ajusta el total a Bs 200 con una propuesta aceptada si hace falta y elimina exclusivamente esa copia al finalizar.

Se usaron reserva 5, cliente 9, trabajador 10 y administrador 11. La reserva original se mantuvo en Bs 220. La copia requiere el historial de la migración 16 y las cuentas de prueba. El script necesita Node 22.

Para la modalidad HTTP, definir PRUEBA_CORREO_CLIENTE, PRUEBA_CLAVE_CLIENTE, PRUEBA_CORREO_TRABAJADOR, PRUEBA_CLAVE_TRABAJADOR, PRUEBA_CORREO_ADMIN y PRUEBA_CLAVE_ADMIN con cuentas locales de prueba creadas desde el registro de la aplicación. Agregar --http al comando anterior. Se inicia NestJS en un puerto local temporal, con instrucciones de transferencia ficticias, y se detiene al terminar. Los adjuntos prueban la recepción y validación de cabecera, sin verificar el contenido bancario. No sustituye la prueba visual del navegador.
