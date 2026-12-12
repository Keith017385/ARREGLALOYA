# Asistencia · revisión del 12 de diciembre de 2026

Base revisada: `716ee8a`. La copia PostgreSQL de desarrollo contiene dos declaraciones y ninguna gestión de revisión. El resultado describe esa instalación.

| Paso | Implementación observada | Pendiente de integración |
|---|---|---|
| Declaración | Angular abre `?asistenciaReserva=ID`. NestJS consulta `GET /api/reservas/:reservaId/asistencias`. | Identificar quién crea la declaración inicial. El controlador de este módulo solo permite consultarla y responderla. |
| Respuesta | El cliente responde en `POST /api/reservas/:reservaId/asistencias/:asistenciaId/respuesta`. PostgreSQL evita una segunda respuesta para el mismo identificador. | Probar dos envíos simultáneos y verificar una sola fila. |
| Rechazo | Administración consulta `GET /api/administracion/asistencias/rechazadas`. | Verificar que una respuesta rechazada llegue a gestión. El repositorio de declaración inserta en respuesta_asistencia. La migración 07 crea gestion_revision_asistencia y la copia local carece de disparadores sobre las tablas de asistencia. |
| Escalamiento | Superadministración consulta candidatos y revisiones. El repositorio bloquea una gestión existente y la actualiza para escalar o resolver. | Confirmar el alta de la gestión antes de intentar el escalamiento y comprobar el registro de responsable, fecha y resolución. |

## Prueba para el equipo

En una base de pruebas, elegir una declaración sin respuesta. Registrar el rechazo desde la cuenta del cliente. Consultar ambas bandejas con sus roles y ejecutar la consulta siguiente. Una fila rechazada sin gestión requiere rastrear el proceso de alta antes de confirmar el recorrido.

```sql
SELECT r.respuesta_asistencia_id, r.respuesta,
       g.respuesta_asistencia_id IS NOT NULL AS tiene_gestion,
       g.escalada_en, g.resuelta_en, g.responsable_id
FROM arreglalo.respuesta_asistencia AS r
LEFT JOIN arreglalo.gestion_revision_asistencia AS g USING (respuesta_asistencia_id)
ORDER BY r.respuesta_asistencia_id DESC;
```

Fuentes: [respuesta](../backend/src/INFRASTRUCTURE/declaracion-asistencia/postgres-declaracion-asistencia.repository.ts), [gestión](../backend/src/INFRASTRUCTURE/casos-escalados/postgres-gestion-revision-asistencia.repository.ts) y [migración 07](../database/07_gestion_revision_asistencia.sql).
