# Reserva y cancelación: cómo verificar el cambio

Ámbito: experiencia de cliente y trabajador en CU-05, CU-15 y CU-21.
No cambia las reglas, importes, permisos ni contratos de la API. En particular,
no integra la migración de cancelación con un anticipo declarado ni decide si se
reutiliza una cotización. Esas reglas se verifican aparte con PostgreSQL.

## Prueba de la interfaz

1. En «Mis solicitudes», acepta una cotización de prueba, abre «Ver reserva y
   anticipo» y comprueba que el resumen distingue precio, anticipo y comisión.
   Prueba una fecha pasada y después una futura. Al guardar, comprueba que el
   estado distingue una reserva pendiente de una confirmada.
2. Desde la reserva, abre «Revisar opciones de cancelación». Introduce un motivo
   y pulsa «Revisar cancelación»; todavía no se envía ninguna cancelación.
   «Volver sin cancelar» debe conservar el motivo y permitir editarlo. Repite y
   utiliza «Sí, cancelar reserva» solo en la reserva de prueba.
3. Repite con otra reserva y la cuenta del trabajador desde su lista de
   servicios. Contrasta cada resumen y el mensaje que confirma el registro.
4. Usa el escenario de prueba de cambio de estado entre la vista previa y el
   envío. El mensaje debe pedir una nueva consulta, sin volver a enviar con
   la vista anterior ni perder el motivo. Comprueba el recorrido con teclado
   y en una ventana estrecha. Guarda el resultado con el SHA ejecutado.

Prueba automatizada de la lógica de interfaz, tras instalar dependencias:
desde `frontend`, ejecuta `node test/reserva-usabilidad.test.cjs`. Sus dobles
de prueba no acreditan una cancelación real ni reemplazan una prueba de
integración del sistema.
