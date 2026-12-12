# Ayuda y quejas desde el teléfono

Las figuras 55 a 57 del [informe técnico](https://docs.google.com/document/d/1n2h0J8L23Q25BaMhJPd-5ITVL294VQN3PVF4_zu29vE/edit) muestran la prueba local del 12 de diciembre de 2026. Los diagramas amplían la arquitectura y el modelo relacional de las figuras 30 y 21 para el módulo de soporte.

## Registro y consulta

```mermaid
sequenceDiagram
    actor C as Cliente
    participant A as Angular
    participant N as NestJS
    participant P as PostgreSQL
    C->>A: Abrir Ayuda y quejas
    par Consultas del cliente
        A->>N: GET /api/cliente/quejas
        N-->>A: Historial propio
    and Servicios asociados
        A->>N: GET /api/cliente/quejas/reservas
        N-->>A: Reservas del cliente
    end
    C->>A: Seleccionar motivo y describir el caso
    opt Trabajador, pago o reserva
        C->>A: Seleccionar una reserva obligatoria
    end
    A->>N: POST /api/cliente/quejas
    N->>N: Validar categoría, descripción e identificador
    N->>P: Verificar rol y pertenencia si hay reserva
    alt Cliente autorizado y datos válidos
        N->>P: Insertar queja abierta y confirmar
        N-->>A: Devolver la queja creada
        A-->>C: Mostrarla en Mis consultas
    else Rol o reserva inválidos
        N->>P: Revertir la transacción
        N-->>A: Devolver el error
        A-->>C: Conservar la descripción
    end
```

## Relaciones de la migración 17

```mermaid
erDiagram
    usuario ||--o{ queja_cliente : presenta
    usuario o|--o{ queja_cliente : responde
    reserva o|--o{ queja_cliente : vincula
    queja_cliente ||--o{ historial_queja_cliente : registra
    usuario ||--o{ historial_queja_cliente : interviene
    queja_cliente {
        bigint queja_id PK
        bigint cliente_id FK
        bigint reserva_id FK
        bigint respondida_por_id FK
        text categoria
        text estado
    }
    historial_queja_cliente {
        bigint historial_id PK
        bigint queja_id FK
        bigint actor_id FK
        text estado
        text respuesta
    }
```

El modelo muestra las claves y los campos de decisión. La [migración 17](../database/17_verificacion_perfil_y_soporte_cliente.sql) permite una reserva nula. El [servicio](../backend/src/SERVICE/soporte-cliente.service.ts) exige la reserva para trabajador, pago y reserva. Para problemas técnicos, Angular ofrece vincular un servicio reservado o en curso. Al responder, el [repositorio](../backend/src/INFRASTRUCTURE/postgres-soporte-cliente.repository.ts) actualiza la queja y registra la respuesta en una sola transacción.

## Repetir la prueba local

1. Entrar como cliente con una reserva en ejecución y otra finalizada. Abrir Mis trabajadores y comprobar que un trabajador indisponible tenga deshabilitada la acción de solicitar de nuevo.
2. En Ayuda y quejas, elegir Problema técnico y seleccionar la reserva en curso. Cambiar a Pago. Verificar que se borre la selección y que el envío siga deshabilitado aun con una descripción válida.
3. Elegir la reserva finalizada. Leer el nombre, estado y fecha debajo del selector a 320, 360 y 390 px. Comprobar que la página se pueda leer sin desplazamiento horizontal.
4. Enviar una descripción ficticia de 10 a 3000 caracteres. Comprobar que Mis consultas muestre el caso abierto con la reserva correcta. En el ensayo local se registró la queja 1 para la reserva 6.
