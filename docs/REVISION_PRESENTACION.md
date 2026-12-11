# Revisión de presentación y validación

Base de la revisión: `main` en `5639036`, después de integrar el PR #27.

## Qué cambió

- **Mis solicitudes:** se retiró el panel de demostración, que ofrecía botones para simular el envío de una oferta, la aceptación de una cotización y el fin de un servicio. Esos botones solo cambiaban un mensaje en pantalla y no enviaban ni guardaban datos. No se renombraron para aparentar operaciones reales.
- **Catálogo:** el estado sin coincidencias guía hacia otra búsqueda o a todas las categorías. Se mantiene el aviso sobre trabajadores activos con documentación aprobada.
- **Alcance:** el cambio no modifica API, permisos, reglas de reserva, montos, pagos ni migraciones. Los datos ficticios y las verificaciones de desarrollo siguen separados de la interfaz de uso. Este cambio no es un despliegue a producción.

## Qué conviene comprobar en la entrega

| Área | Resultado esperado | Evidencia que conviene guardar |
| --- | --- | --- |
| Mis solicitudes sin sesión | Pide iniciar sesión; no muestra ejemplos ni acciones simuladas. | Captura sin datos personales. |
| Mis solicitudes con cuenta cliente | Muestra los registros de la cuenta; el estado vacío no inventa reservas. | Captura con datos ficticios y referencia al commit. |
| Catálogo sin coincidencias | Invita a cambiar la búsqueda o volver a todas las categorías. | Captura de la búsqueda y del retorno al catálogo. |
| Reserva y anticipo | Reportar una transferencia no equivale a acreditarla. Si faltan los datos bancarios no se permite declarar. | Recorrido Angular, API y PostgreSQL en ambiente de desarrollo. |
| Pago final | Registrar o verificar el pago no equivale a cobrarlo en línea. | Registro ficticio, resultado y estado verificado en base de datos. |

La pasarela de cobro automático no forma parte de esta revisión. Para reproducir la instalación desde cero aún se necesitan los dos SQL base indicados en el README; el instalador de base nueva y la migración 15 no están incluidos en el commit base. Una compilación o una prueba con API controlada verifica la interfaz, no reemplaza el recorrido con PostgreSQL.
