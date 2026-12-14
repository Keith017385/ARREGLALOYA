# Registro de ajustes recientes

**Proyecto:** Arréglalo YA
**Responsable:** Keith Melani Calle Rivera (`@Keith017385`)
**Corte del registro:** 13 de diciembre de 2026

Este registro resume los cambios recientes de la aplicación y su estado de verificación. Los cambios descritos como locales todavía deben revisarse y enviarse a Git; que aparezcan en este documento no significa que ya estén en `main` ni desplegados para todo el equipo.

## Cambios realizados

### Solicitudes, zonas y perfil de cliente

- Se agregó la zona habitual al perfil del cliente, con lectura y actualización desde el flujo de perfil.
- Las solicitudes nuevas usan la zona seleccionada en el perfil como valor inicial y conservan la opción de elegir la zona al publicar.
- La búsqueda de oportunidades para trabajadores valida la coincidencia entre su zona y la de la solicitud, además de las categorías de servicio.
- Se corrigió la consulta del perfil para calificar columnas y evitar ambigüedades SQL.
- En la solicitud de prueba **#29** se cambió su zona a **Zona Norte** para que coincida con la zona del trabajador de la prueba. La reserva original **#15** se dejó sin cambios para conservar su historial.

### Revisión o mantenimiento posterior al servicio

- Se conserva la reserva original como finalizada y se inicia una solicitud nueva vinculada a ella mediante `reserva_origen_id`.
- La nueva solicitud se dirige al trabajador original habilitado y conserva la ubicación y zona de la reserva; el cliente no tiene que volver a escribirlas.
- El cliente puede describir el problema y adjuntar hasta tres imágenes JPG/PNG opcionales, de hasta 5 MB cada una.
- El trabajador recibe el contexto del servicio anterior: solicitud, trabajo, ubicación, fecha, total, servicios y contacto del cliente. Las evidencias se sirven mediante una ruta protegida.
- El trabajador propone el tipo de revisión, mano de obra, materiales, transporte y vigencia de la cotización. Al aceptar el cliente, se crea una reserva nueva que sigue el flujo existente de anticipo y comisión.
- Una visita de diagnóstico puede cotizarse solo con el costo de transporte. La revisión no modifica ni vuelve a cobrar la reserva anterior. Los desacuerdos siguen los canales existentes de reclamo.
- Se agregó el registro de estos pasos en [revision-postservicio.md](revision-postservicio.md).

### Panel y comunicación del trabajador

- Las solicitudes de revisión muestran primero el encabezado **Detalle** y separan el comentario que dejó el cliente para facilitar su lectura.
- Las tarjetas de revisión incluyen la reserva anterior, ubicación heredada, evidencia disponible y acceso a WhatsApp del cliente.
- Los trabajos contratados muestran el contexto de la reserva original y el botón de WhatsApp cuando existe un teléfono válido.
- Una cotización que ya tiene identificador se presenta como registrada y pendiente de decisión; se ocultan el formulario y la acción para volver a cotizar esa visita. Esto evita que el formulario vacío dé la impresión de que el primer envío no se guardó.
- Desde la pantalla de finalización abierta con `rol=trabajador`, el botón de regreso ahora conduce a **Solicitudes de trabajador** y limpia los parámetros de esa operación. El regreso del cliente continúa hacia sus solicitudes.

### Calificaciones

- La puntuación de una opinión se limita a valores enteros de **1 a 5**.
- El catálogo presenta el promedio sobre cinco estrellas y la cantidad de reseñas válidas para ayudar al cliente a elegir.
- La vista de calificación está integrada al cierre del servicio y, después de guardarse, vuelve a **Mis reservas y pagos**.

## Archivos principales relacionados

- API y lógica: `backend/src/API/solicitud-disponible.controller.ts`, `backend/src/API/solicitudes.controller.ts`, `backend/src/SERVICE/solicitudes.service.ts`, `backend/src/SERVICE/solicitud-disponible.service.ts` y `backend/src/INFRASTRUCTURE/postgres-solicitud-disponible.repository.ts`.
- Cotizaciones y panel del trabajador: `backend/src/INFRASTRUCTURE/postgres-ofertas-trabajador.repository.ts`, `frontend/src/app/trabajadores/solicitudes-trabajador.component.ts` y `frontend/src/app/trabajadores/solicitudes-trabajador.component.html`.
- Perfil, catálogo y calificaciones: `backend/src/INFRASTRUCTURE/postgres-usuarios.repository.ts`, `backend/src/INFRASTRUCTURE/postgres-catalogo-trabajadores.repository.ts` y `frontend/src/app/calificacion-opinion/calificacion-opinion.component.ts`.
- Navegación: `frontend/src/app/app.component.ts` y `frontend/src/app/app.component.html`.
- Esquema completo: `database/00_esquema_completo.sql`.

## Migraciones relacionadas

El esquema completo incorpora las estructuras actuales. Para una base existente, revisar el estado antes de aplicar las migraciones pendientes; no ejecutar una migración ya aplicada sin comprobar sus efectos.

1. `database/21_escala_calificacion_1_5.sql`: valida y establece el rango entero de 1 a 5. Se detiene si encuentra puntuaciones históricas fuera de ese rango.
2. `database/22_revision_postservicio.sql`: relación con la reserva finalizada, detalle de cotización y evidencias opcionales de la revisión.
3. `database/23_zona_habitual_cliente.sql`: zona habitual opcional en el perfil del cliente.

La migración **22** también se debe aplicar en las bases compartidas que aún no tengan estas tablas o columnas. El backend no ejecuta migraciones automáticamente al arrancar.

## Verificación realizada

- **Frontend:** `npm run build` completó correctamente con Node.js 14.21.3 después de los ajustes de calificación, solicitudes de revisión, formulario de cotización y navegación del trabajador.
- **Estado visible de la cotización:** la tarjeta del panel muestra el identificador y la decisión de la cotización; para la cotización **#26** de la captura, el estado indicado era pendiente de decisión.
- **Base de datos:** la captura de una interfaz no acredita que todas las migraciones estén aplicadas en cada instancia. Confirmar en PostgreSQL qué migraciones se ejecutaron antes de probar los flujos con datos compartidos.
- **Backend:** este registro no afirma que se haya repetido una suite completa de integración con PostgreSQL en este corte.

## Pendientes antes de compartir el cambio

- Revisar el diff completo para conservar los cambios previos del equipo y confirmar que no haya archivos locales sensibles.
- Comprobar las migraciones pendientes en la base de destino y aplicar solo las que falten.
- Probar de punta a punta: perfil y zona; solicitud normal y de revisión; acceso del trabajador correcto; carga protegida de fotos; cotización, decisión del cliente y anticipo; calificación y regreso por rol.
- Cuando Keith lo indique, crear/actualizar la rama de trabajo y enviar los cambios con su cuenta de Git; fusionar a `main` solo después de revisar las comprobaciones.
