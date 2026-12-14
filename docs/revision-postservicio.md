# Revisión después de finalizar un servicio

La reserva original conserva el estado `finalizada` y todo su historial. El cliente puede iniciar una nueva solicitud desde «Mis reservas y pagos» y describir el problema, con hasta tres fotos opcionales (PNG/JPG, 5 MB cada una). La ubicación y zona se copian de la reserva original; el cliente no vuelve a escribirlas. La solicitud guarda `reserva_origen_id`, reutiliza la categoría y queda asignada al mismo trabajador habilitado.

En la solicitud, el trabajador ve el número de la reserva y solicitud original, descripción previa, ubicación, fecha programada, total y servicios originales, además del nombre y teléfono del cliente. El teléfono se expone solo para la solicitud de revisión asignada y para los trabajos contratados por ese trabajador. El botón de WhatsApp abre un enlace al número registrado. Las fotos se consultan con una ruta protegida que valida la asignación del trabajador.

El trabajador acuerda una fecha de visita y presenta una cotización previa con el tipo de revisión o trabajo propuesto, mano de obra, materiales y transporte. El cliente revisa y acepta o rechaza. Al aceptar, el sistema registra una nueva reserva en el horario acordado y calcula el anticipo y la comisión con la regla financiera vigente. La visita se puede registrar como realizada cuando el anticipo haya habilitado la nueva reserva. Para trabajos adicionales se utiliza el flujo vigente de cambio de precio, con aceptación del cliente.

Una visita únicamente diagnóstica puede cotizarse usando transporte como único importe positivo. El anticipo y la comisión se calculan sobre ese total bajo la regla vigente. No se cobra otra vez sobre la reserva original. Una discrepancia, negativa o falta de respuesta se gestiona por los canales de reclamo existentes; la nueva solicitud no reabre ni modifica el servicio anterior.

## Instalación en una base existente

Aplicar `database/22_revision_postservicio.sql` después de las migraciones previas necesarias. En una base nueva, los campos, la tabla de fotos y la relación ya están en `database/00_esquema_completo.sql`. La migración es manual y no se ejecuta al iniciar NestJS; se puede volver a ejecutar para crear la tabla de evidencias si la primera versión de la migración 22 ya se aplicó.
