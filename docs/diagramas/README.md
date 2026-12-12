# Soporte al cliente

## Arquitectura de registro y respuesta

![Capas de soporte](arquitectura-soporte.png)

[Abrir el archivo editable en draw.io](arquitectura-soporte.drawio)

Angular envía la queja a `POST /api/cliente/quejas`. La sesión identifica al cliente. El servicio valida la categoría, la descripción y la reserva cuando corresponde. El repositorio comprueba el rol y verifica que la reserva pertenezca al cliente antes de insertar el caso.

## Relaciones de la migración 17

![Claves de la queja y su historial](relaciones-soporte.png)

[Descargar el modelo editable](relaciones-soporte.drawio)

Las flechas van de la clave foránea a la clave primaria. El actor es otra referencia a la misma tabla de usuarios. Una queja tiene un cliente, puede vincularse a una reserva y admite varias respuestas. La referencia al último responsable queda vacía hasta que Administración responde.

Al recibir `POST /api/administracion/quejas-clientes/:quejaId/respuesta`, el repositorio actualiza el caso y guarda su historial en la misma transacción. Un caso cerrado ya no admite respuestas.

Fuentes del modelo: [migración 17](../../database/17_verificacion_perfil_y_soporte_cliente.sql), [servicio](../../backend/src/SERVICE/soporte-cliente.service.ts) y [repositorio PostgreSQL](../../backend/src/INFRASTRUCTURE/postgres-soporte-cliente.repository.ts).
