# Verificación de desembolsos

La migración [09](../database/09_documento_desembolso.sql) crea la tabla de respaldos. Ejecute esta consulta con el rol de la API antes del despliegue.

```sql
SELECT has_table_privilege(to_regclass('arreglalo.documento_desembolso'), 'SELECT') AS lectura,
       has_table_privilege(to_regclass('arreglalo.documento_desembolso'), 'INSERT') AS escritura;
```

Dos valores verdaderos permiten leer e insertar. Un valor nulo indica que falta la tabla y uno falso indica que falta el permiso correspondiente. El responsable de la base debe revisar la migración y los permisos de la API. No se crean tablas desde NestJS.

| Ruta | Comportamiento |
|---|---|
| POST /api/trabajador/desembolsos/reservas/:id | Sin almacenamiento responde 503 y revierte la solicitud. |
| GET /api/administracion/desembolsos | documentosDisponibles indica presencia con true, ausencia con false y almacenamiento no verificable con null. |
| GET /api/administracion/desembolsos/:id/documento | Un administrador puede descargar el PDF. Sin archivo responde 404 y sin almacenamiento 503. |
| POST /api/administracion/desembolsos/:id/decision | Una aprobación superior al saldo actual o al importe solicitado responde 409. La decisión no transfiere dinero. |

## Prueba local de repositorios

Desde backend con las variables PG de una copia local, ejecutar npm.cmd test y después node scripts/verificar-desembolsos.cjs RESERVA TRABAJADOR ADMIN. Sustituir los argumentos por identificadores de prueba. La reserva debe pertenecer al trabajador y admitir al menos Bs 10 disponibles.

Se prueba el almacenamiento de bytes ficticios, la consulta administrativa, el control de acceso, el exceso de un centavo, la aprobación exacta y el bloqueo de una segunda decisión. La prueba usa una transacción externa con puntos de guardado y revierte las filas al terminar. Las secuencias pueden avanzar. No valida el navegador ni simula una transferencia.
