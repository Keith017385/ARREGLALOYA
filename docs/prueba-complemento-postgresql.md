## Complemento de anticipo después de modificar el precio

Base de ensayo 0b9d7fd. Verificación local del 12 de diciembre de 2026 con dos conexiones independientes de PostgreSQL, servicios y repositorios del backend. No incluye navegador, sesión HTTP ni transferencia bancaria.

### API del cliente

| Método | Ruta | Resultado |
|---|---|---|
| GET | /api/reservas/:reservaId/complemento-anticipo | Precio, anticipo objetivo, recibido y complemento pendiente. Una reserva ajena o no disponible devuelve 404. |
| POST | /api/reservas/:reservaId/complemento-anticipo/solicitudes | Sin importe enviado por el navegador. Devuelve solicitudId, importeSolicitado y reutilizada. Un tercero recibe 403 y un cambio pendiente o cobro en curso provoca 409. |

### Casos y evidencia

| Caso | Entrada | Resultado esperado | Resultado observado |
|---|---|---|---|
| Precio rechazado | Bs 200 a 240 | Conservar Bs 200 | Bs 200 |
| Precio aceptado | Bs 200 a 240 | Objetivo 60, recibido 50, diferencia 10 | PostgreSQL devolvió 60, 50 y 10 |
| Comisión y saldo | Sin acreditar el complemento | Comisión 3 y saldo directo 190 | 3 y 190 |
| Permisos | Trabajador intenta decidir y solicitar | Ambas operaciones denegadas | Ambas denegadas |
| Cambio sin decidir | Nueva propuesta por Bs 250 | Bloquear solicitud | Bloqueada hasta rechazar la propuesta |
| Concurrencia | Dos solicitudes simultáneas por Bs 10 | Mismo ID y fondos intactos | Mismo ID, saldo directo 190 |

El saldo de Bs 180 corresponde a un escenario posterior con Bs 60 acreditados. La creación de una solicitud no acredita fondos. Si ya existe una transferencia externa, corresponde conciliar antes de repetirla.

### Reproducción

Desde backend ejecutar npm.cmd test y luego node scripts/verificar-precio-complemento.cjs RESERVA CLIENTE TRABAJADOR con variables PG de una base local de pruebas. Se requiere PGHOST 127.0.0.1 o ::1, permiso CREATEDB y una base sin otras conexiones que el rol pueda clonar. Usar una reserva en ejecución con Bs 50 recibidos, sin propuesta pendiente ni desembolsos. El ensayo crea una copia temporal, ajusta el total a Bs 200 con una propuesta aceptada si hace falta y elimina exclusivamente esa copia al finalizar.

En el ensayo se usaron reserva 5, cliente 9 y trabajador 10. La reserva original se mantuvo en Bs 220. El control concurrente se ejecuta con dos conexiones al mismo PostgreSQL. Las verificaciones de permisos invocan los servicios y repositorios directamente. Falta comprobar el recorrido HTTP y la acreditación del complemento.
