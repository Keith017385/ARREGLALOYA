# Notificaciones en tiempo real

La campana aparece para cuentas activas. Muestra el total sin leer y hasta 30 avisos, primero los pendientes y después los leídos, del más reciente al más antiguo dentro de cada grupo. Las lecturas se conservan en PostgreSQL. No se necesita un proveedor externo.

## Preparación

En una base existente con las tablas de negocio instaladas, aplicar una vez database/21_notificaciones.sql como propietario antes de iniciar la nueva API. Para una base vacía usar database/00_esquema_completo.sql, que ya contiene la migración.

La migración otorga a `ay_titular` SELECT, INSERT y UPDATE sobre arreglalo.notificacion. Ese permiso no es opcional: `notificar_operacion` no es SECURITY DEFINER, así que el disparador escribe con los permisos del rol que ejecuta la operación de negocio. Sin el permiso no falla solo la campana, falla la operación entera: un alta de oferta, de consulta de ayuda o de comprobante aborta con SQLSTATE 42501, porque el disparador forma parte de la misma transacción.

En una base donde la primera versión de la migración ya se aplicó, la tabla existe sin el permiso. Volver a ejecutar la migración lo corrige, o aplicarlo suelto como propietario de la tabla o como superusuario:

```sql
GRANT SELECT, INSERT, UPDATE ON arreglalo.notificacion TO ay_titular;
```

Para comprobarlo con el rol de la API:

```sql
SELECT has_table_privilege('arreglalo.notificacion','SELECT')
     , has_table_privilege('arreglalo.notificacion','INSERT')
     , has_table_privilege('arreglalo.notificacion','UPDATE');
```

Si el rol de la API es distinto del propietario, comprobar también el acceso necesario a la secuencia.

La API abre una conexión adicional de PostgreSQL para LISTEN por instancia de NestJS. Usar una conexión estable de sesión. El proxy HTTP debe dejar pasar text/event-stream sin almacenar la respuesta completa en un búfer y permitir el pulso cada 20 segundos.

## Funcionamiento

| Evento | Destino |
|---|---|
| Oferta o cotización | Cliente de la solicitud |
| Decisión sobre cotización | Trabajador que presentó la oferta |
| Nueva consulta o nuevo comprobante de anticipo | Administradores activos |
| Actualización de la consulta o resolución del anticipo | Cliente que lo presentó |
| Propuesta de cambio de precio | Contraparte de la reserva |
| Decisión sobre modificación | Autor de la propuesta |
| Pago directo declarado o confirmado | Trabajador al declarar, cliente al confirmar |

Los disparadores guardan la notificación dentro de la transacción de negocio. Un ROLLBACK descarta el aviso y la señal. PostgreSQL entrega NOTIFY al confirmar. El servidor filtra por destinatario y envía únicamente la señal actualizar. Angular recupera el contenido con la sesión vigente y actualiza la vista mediante NgZone. La reconexión de EventSource vuelve a consultar la bandeja, también si se perdió un evento. La conexión se renueva a los cinco minutos. Al salir de la cuenta se cierra el canal. No hay mensajes de escritorio con el navegador cerrado.

## Contrato HTTP

Las tres operaciones requieren sesión activa. El servidor toma el usuario de la sesión y rechaza las peticiones anónimas con 401.

| Método | Ruta | Respuesta |
|---|---|---|
| GET | /api/notificaciones | 200 con usuarioId, pendientes y avisos (id, tipo, mensaje, creadaEn y leida) |
| GET | /api/notificaciones/eventos | 200 text/event-stream. Señal inicial y tras cambios. El evento pulso mantiene la conexión |
| POST | /api/notificaciones/:id/lectura | Sin cuerpo. 204 incluso al repetir, 400 para un id inválido, 404 para uno ajeno o inexistente |

## Prueba de aceptación

1. Iniciar Angular y NestJS con una base local de pruebas. Abrir cliente y administrador en perfiles de navegador separados para aislar cookies.
2. Abrir la campana de Administración. En la sesión cliente, entrar en Ayuda y quejas, seleccionar Mi cuenta y enviar una descripción de al menos diez caracteres.
3. Sin refrescar, verificar que la bandeja administrativa muestra el mismo número de consulta y que el contador aumenta.
4. Marcar el aviso como leído. En Quejas y consultas responder y cerrar el caso. Revisar en la sesión del cliente el aviso de cierre y actualizar la página para comprobar que persiste.
5. Desde backend, ejecutar npm.cmd test. Para comprobar destinatarios, idempotencia de la respuesta y reversión, configurar PGHOST local y ejecutar node scripts/verificar-notificaciones.cjs ID_CLIENTE ID_ADMIN con dos identificadores ficticios de la base elegida. La prueba revierte sus filas, aunque las secuencias avanzan.
