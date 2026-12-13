# De la cotización a la reserva

La guía del final distingue requisitos, API, interfaces, pruebas y contribuciones. En el informe V2.6 corresponden a los capítulos 17, 13, 15 y 16.7.3. Estas evidencias usan cuentas ficticias y PostgreSQL local.

## Trazabilidad

| Necesidad | Regla | Evidencia |
|---|---|---|
| Seleccionar un trabajador disponible | Una cuenta suspendida no admite decisiones. La solicitud pertenece al cliente que decide. | Prueba de repositorios con suspensión y consulta de otro usuario |
| Aceptar una sola cotización | La solicitud se bloquea durante la decisión. Una segunda aceptación encuentra la decisión anterior. | Dos aceptaciones concurrentes, una registrada |
| Evitar anticipos duplicados | La creación bloquea la cotización y devuelve la reserva existente si la encuentra. | Dos solicitudes concurrentes, un identificador y un anticipo |
| Consultar el servicio en móvil | El importe se separa del período de vigencia. Al aceptar se solicita el resumen. | [Oferta aceptada](oferta-390.png) y [seguimiento](reserva-390.png) de una reserva anterior |
| Revisar la reputación | La puntuación se expresa sobre cinco y solo considera calificaciones válidas. | [Bandeja de moderación](moderacion-390.png) y [reglas de moderación](../MODERACION_OPINIONES.md) |

## API del cliente

Todas las rutas requieren sesión de cliente. Los identificadores se transmiten como cadenas decimales.

| Método | Ruta | Entrada | Resultado |
|---|---|---|---|
| GET | /api/solicitudes/:s/ofertas | Solicitud s | Ofertas y disponibilidad |
| POST | /api/solicitudes/:s/cotizaciones/:c/decision | decision aceptada o rechazada | Decisión registrada o conflicto 409 |
| GET | /api/solicitudes/cotizaciones/:c/reserva | Cotización c aceptada | Precio, anticipo, comisión y reserva si existe |
| POST | /api/solicitudes/cotizaciones/:c/reserva | inicio en ISO 8601 | Reserva existente o nueva pendiente de anticipo |

## Diagrama de secuencia

```mermaid
sequenceDiagram
  actor C as Cliente
  participant A as SolicitudesComponent
  participant N as NestJS
  participant P as PostgreSQL
  C->>A: Aceptar cotización
  A->>N: POST decisión
  N->>P: Bloquear solicitud y comprobar oferta, cuenta y vigencia
  alt Cotización disponible
    P-->>N: Decisión registrada y selección confirmada
    N-->>A: Aceptada
    A->>N: GET ofertas
    N-->>A: Decisión confirmada
    A->>N: GET resumen de reserva
    N-->>A: Precio, anticipo y comisión
    C->>A: Elegir fecha futura y registrar
    A->>N: POST reserva
    N->>P: Bloquear cotización y consultar reserva
    opt Todavía no existe
      N->>P: Crear reserva y solicitud de anticipo en la misma transacción
    end
    N-->>A: Reserva y estado
  else Sin disponibilidad
    N-->>A: 409 Conflicto
    A-->>C: Desactivar decisión y ofrecer nueva consulta
  end
```

## Diagrama de clases y dependencias

```mermaid
classDiagram
  SolicitudesComponent ..> SolicitudesController : HTTP
  SolicitudesController --> CotizacionesService
  SolicitudesController --> ReservaInicialService
  CotizacionesService --> CotizacionesRepository
  ReservaInicialService --> ReservaInicialRepository
  CotizacionesRepository <|.. PostgresCotizacionesRepository
  ReservaInicialRepository <|.. PostgresReservaInicialRepository
  PostgresCotizacionesRepository --> DbService
  PostgresReservaInicialRepository --> DbService
```

## Reproducción y alcance

Desde backend, ejecutar npm.cmd test y luego node scripts/verificar-cotizacion-reserva.cjs 5 9 10. Sustituir los números por una cotización de referencia, cliente y trabajador ficticios de la misma zona. Se necesita una base local sin conexiones activas y permiso de crear bases. El script utiliza una copia temporal y la elimina al finalizar. Los datos iniciales de solicitud, servicio, oferta, visita y cotización se insertan en esa copia. Las decisiones y la programación ejecutan los repositorios reales. El resultado observado fue Bs 200 y un único anticipo de Bs 50.

En Chrome se comprobó el [inicio a 320 px](inicio-320.png), [390 px](inicio-390.png) y [1280 px](inicio-1280.png) sin desplazamiento horizontal. En 390 px se inició sesión como cliente y se consultó la reserva 5. En otra sesión, Administración abrió los tres filtros de opiniones con 0 pendientes, 0 en revisión y 2 resueltos. La migración 20 corrigió la consulta local de devoluciones. Esta prueba visual usa una reserva existente. La creación concurrente se verificó por separado en PostgreSQL.
