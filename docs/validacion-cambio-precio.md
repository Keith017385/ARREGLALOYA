# Validación del cambio de precio en una reserva

El trabajador contratado entra a **Mis solicitudes del trabajador → Mis trabajos** y abre **Gestionar cambio de precio** en una reserva en ejecución. Introduce el nuevo total en bolivianos y su motivo. La API conserva el contrato en centavos: envía la diferencia frente al precio vigente y verifica que la base no haya cambiado.

El cliente abre **Mis solicitudes → Cotizaciones y reserva → Ver reserva y anticipo → Ver cambios de precio**. Ve el precio vigente, el nuevo total y el motivo. Puede aceptar o rechazar la propuesta sin copiar su identificador. Solo se admite una propuesta nueva mientras no haya otra pendiente. La respuesta queda ligada a la reserva y no ejecuta una transferencia.

## Prueba con dos cuentas y PostgreSQL de ensayo

1. Preparar una reserva en ejecución con precio de Bs 200, anticipo acreditado de Bs 50 y sin otros pagos.
2. Como trabajador, proponer Bs 240 con el motivo «Cambio de pieza». Antes de decidir, verificar que el precio vigente siga en Bs 200.
3. Como cliente, abrir la reserva en una sesión independiente. Comprobar que ve 200, 240 y el motivo. Rechazar y confirmar que el precio sigue en 200.
4. Repetir, aceptar y confirmar que se muestran Bs 240 y, si el anticipo recibido sigue en Bs 50, Bs 10 de complemento. Recargar y verificar los importes en PostgreSQL. La aceptación no acredita ningún pago.
5. Validar que un tercero no puede ver la propuesta ni decidir, que el trabajador no puede aceptar y que un segundo envío no duplica la decisión.

La compilación y las pruebas controladas no sustituyen esta corrida con PostgreSQL. El cobro y acreditación de un complemento no forman parte del cambio de pantalla.
