# Moderación de opiniones

Adaptación del trabajo de Rebeca Martínez (2778211) a la navegación actual. La migración 18 evita repetir el número 13 reservado para apelaciones.

## Preparación
Aplicar database/18_moderacion_opiniones.sql en una base de pruebas con el esquema del proyecto antes de iniciar la versión nueva del backend. La migración agrega reportes, invalidaciones y una vista de reputación. Conserva calificaciones y versiones originales.

## Demostración
1. Iniciar sesión como cliente o trabajador participante de una reserva calificada.
2. Abrir /?opinionCalificacion=ID y enviar el motivo del reporte.
3. Iniciar sesión como administrador activo y abrir Opiniones en el panel administrativo, o /?vista=moderacion-opiniones.
4. Iniciar la revisión y registrar conservar o invalidar con su fundamento.
5. Verificar el promedio y la cantidad de calificaciones válidas en el reporte. Una opinión invalidada deja de estar disponible en la consulta ordinaria y no admite nuevas respuestas.

## Reglas adoptadas
El enunciado amplía el documento de requerimientos. Se permite reportar a participantes activos, una vez por usuario y calificación. La resolución requiere rol administrador, revisión previa y fundamento de hasta 2000 caracteres. El promedio usa la última versión de cada calificación válida. Si no hay calificaciones válidas devuelve null y cantidad cero. No se aplican sanciones automáticas.

Los reportes se consultan con su estado, autor administrativo, decisión y fechas. Las resoluciones se guardan en una transacción con bloqueo de reporte y calificación. La invalidación es definitiva dentro de este flujo. Otros reportes de la misma opinión conservan su historial y no pueden restaurarla mediante una decisión de conservar.

## API
- POST /api/calificaciones/:id/reportes con motivo.
- GET /api/administracion/reportes-opiniones devuelve hasta 200 reportes con la reputación vigente. Prioriza los abiertos y ordena cada grupo por fecha descendente.
- POST /api/administracion/reportes-opiniones/:id/revision.
- POST /api/administracion/reportes-opiniones/:id/resolucion con decision y fundamento.
- GET /api/trabajadores/:id/reputacion devuelve trabajadorId, cantidad y promedio.

## Verificación
npm test en backend. npm run build en frontend con Node compatible con Angular 9.
Las pruebas unitarias verifican validación, permisos, transiciones, conservación, invalidación y rollback.

### Prueba de integración del 12 de diciembre de 2026

Angular a 390 px, NestJS y PostgreSQL local con la migración 18. Se usaron usuarios ficticios. Los identificadores corresponden a esa copia. Para repetir el recorrido se requiere una calificación vigente sin reportes previos de los participantes.

| Acción | Resultado observado | Figura |
|---|---|---|
| El cliente reporta la calificación 3 de la reserva 8. | El sistema registra el reporte 1 y bloquea otro envío desde el formulario. | 60 |
| Administración inicia la revisión y conserva la opinión. | Una calificación válida y promedio de 4,50. | 61 |
| El trabajador reporta la misma opinión. Administración revisa e invalida. | Los dos reportes mantienen su decisión. El trabajador queda sin calificaciones válidas. | 62 |

PostgreSQL conservó una versión original, dos reportes resueltos y una invalidación. La vista de reputación dejó de devolver filas para el trabajador 10 y la API representa ese caso con cantidad cero y promedio nulo.

Antes de desplegar, comprobar con la conexión de la aplicación que existan las relaciones y que el rol pueda utilizarlas. Coordinar el permiso de escritura con el propietario de la base.

```sql
SELECT to_regclass('arreglalo.reporte_opinion'),
       to_regclass('arreglalo.opinion_invalidada'),
       to_regclass('arreglalo.v_reputacion_moderada');
```

El catálogo y el historial de trabajadores necesitan la vista desde la primera consulta. El SQL debe ejecutarse antes de activar el backend actualizado.
