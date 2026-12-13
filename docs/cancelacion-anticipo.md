# E13 · Cancelación durante la revisión del anticipo

El propietario debe aplicar database/19_cancelacion_anticipo_revision.sql después de 14 y 16. Se probó dos veces en una copia local de PostgreSQL 17. Comprobar que el rol de la API tenga SELECT, INSERT y UPDATE en arreglalo.cancelacion_en_revision y que el disparador cancelar_con_causal exista. La migración conserva las reglas instaladas de liquidación y ajusta la comisión cuando no ingresó dinero. Si la definición no coincide, revisar la vista antes de continuar. No se ejecuta automáticamente al levantar la API.

| Método | Ruta | Acceso y resultado |
|---|---|---|
| GET | /api/reservas/:reservaId/cancelacion-anticipo | Participante activo. Indica si puede solicitar, si espera conciliación o si ya se canceló. Sin caso aplicable se usa el flujo habitual. |
| POST | /api/reservas/:reservaId/cancelacion-anticipo | Participante, motivo de 10 a 1000 caracteres. Solo se conserva el primer caso de cada reserva. |
| GET | /api/administracion/anticipos-pendientes | Administración ve motivo, solicitante y fecha junto al comprobante. |
| POST | /api/administracion/anticipos/:declaracionId/resolucion | Para casos E13 requiere conciliarCancelacion en true. Sin abono se rechaza con motivo. Con abono se exige referencia y fecha. Si hay incertidumbre, se deja abierto. |

La conciliación, el historial, la cancelación y la solicitud financiera se guardan en una transacción. El abono no reactiva la reserva. El plazo se mide desde la solicitud original y se registra la liquidación después de contabilizar el movimiento. Una devolución calculada no implica que el dinero ya fue transferido.

## Evidencia reproducible

Desde backend, con Node 22 y el entorno PG local de pruebas del ensayo de precio, ejecutar npm.cmd test y node scripts/verificar-precio-complemento.cjs 5 9 10 11 --cancelacion. Se necesita una base clonable sin conexiones abiertas, rol con CREATEDB, cliente 9, trabajador 10 con zona y categoría, administrador 11 y reglas financieras de prueba. El comando crea y elimina su propia copia y prepara reservas ficticias de Bs 200. No lo ejecutes contra la base compartida.

| Participante | Anticipación | Abono | Reembolso observado | Comisión |
|---|---:|---:|---:|---:|
| Cliente | 4 h | 0 | 0 | 0 |
| Trabajador | 4 h | 0 | 0 | 0 |
| Cliente | 4 h | 50 | 47,50 | 2,50 |
| Cliente | 1 h | 50 | 0 | 2,50 |
| Trabajador | 4 h | 50 | 50 | 0 |

Ensayo de repositorios con dos conexiones. Se verificó la solicitud única, la negativa a un tercero y el bloqueo de una decisión administrativa desactualizada. Al competir acreditación y cancelación solo una ganó. En una corrida ganó el cliente al cancelar y en otra ganó Administración al acreditar. El ganador depende del orden de los bloqueos.
