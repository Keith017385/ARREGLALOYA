# Registro de pruebas y revisión de código

**Proyecto:** Arréglalo YA · Sistemas de Información I · Grupo 5, Paralelo 2
**Responsable:** Keith Melani Calle Rivera (`@Keith017385`)
**Fecha de la corrida:** 14 de diciembre de 2026
**Base de código:** rama `main` con los cambios locales descritos en [registro de ajustes recientes](../README.md), más la revisión que recoge este documento.

Este documento registra qué se probó, con qué cuenta y qué resultó. Donde una
comprobación no pudo hacerse, se dice por qué en lugar de omitirla.

## 1. Entorno de la corrida

| Pieza | Versión / estado |
| :-- | :-- |
| Backend | NestJS 11 sobre Node.js 24.18.0, escuchando en `127.0.0.1:3000` |
| Frontend | Angular 9.1.13 sobre Node.js 14.21.3, `ng serve` en `127.0.0.1:4200` |
| Base de datos | PostgreSQL local, esquema `arreglalo` |
| Navegador | Chromium, 1070 × 734 y 375 × 812 |

Las cuentas usadas son de prueba, creadas para la demostración. Sus contraseñas
no figuran en el repositorio ni en esta documentación: viven en la variable de
entorno `PRUEBA_CLAVE` de la máquina donde se corren las pruebas.

## 2. Defectos encontrados y corregidos

### 2.1 Las pruebas del backend quedaron rotas por la escala 1 a 5

`npm test` fallaba en tres pruebas de `test/calificacion-opinion.test.cjs`.
Seguían afirmando el contrato anterior: decimales permitidos, cero permitido y
el mensaje «numero finito». El cambio de escala es el comportamiento deseado,
así que lo que se corrigió fueron las pruebas, no la regla.

Ahora comprueban el contrato nuevo y el conjunto rechazado incluye los casos
que antes pasaban: `0`, `6` y `4.5`.

**Antes:** 126 de 129 pruebas. **Después:** 129 de 129.

### 2.2 El perfil del trabajador mostraba una estrella y el catálogo cinco

La escala de cinco estrellas se añadió al catálogo y a la lista de candidatos,
pero la ventana «Ver perfil» conservaba el formato de una sola estrella. Dos
pantallas presentaban la misma nota de dos formas distintas. Unificado.

### 2.3 Contradicción en la documentación del esquema

La sección 4.4 del documento técnico afirmaba que el esquema base se mantenía
fuera del repositorio, lo que dejó de ser cierto al incorporar
`database/00_esquema_completo.sql`, y contradecía a la sección 13.3. Corregido
en el documento.

## 3. Mejoras de diseño y estructura

### 3.1 Reglas de dominio que vivían en la capa equivocada

La comprobación de que un archivo adjunto es de verdad un PNG o un JPG —lectura
de los primeros bytes, no del tipo MIME declarado— estaba escrita dentro del
controlador HTTP. Es una regla de negocio: la base la vuelve a exigir en
`evidencia_solicitud_revision`.

Se trasladó a `backend/src/CORE/evidencia-revision.ts`, junto con los límites de
cantidad, tamaño y largo del nombre. El controlador ahora traduce el motivo a un
código HTTP y nada más. Como efecto secundario, el cliente recibe el motivo
concreto del rechazo en lugar de un único mensaje para los cuatro casos.

### 3.2 Consulta SQL duplicada en dos repositorios

El encadenado que recupera el servicio original de una revisión —reserva
finalizada → cotización → visita → oferta → solicitud, más los servicios de
entonces— estaba copiado letra por letra en
`postgres-ofertas-trabajador.repository.ts` y en
`postgres-solicitud-disponible.repository.ts`. Doce líneas en cada uno, con el
riesgo de corregir una copia y olvidar la otra.

Vive ahora en `backend/src/INFRASTRUCTURE/contexto-revision.sql.ts`, con los
alias documentados. El script `scripts/verificar-contexto-revision.cjs`
comprueba contra la base real que las dos consultas siguen armándose completas.

### 3.3 Puerto de escritura acoplado al modelo de lectura

`editarPerfil` recibía `Omit<PerfilUsuario, 'usuarioId' | 'zonaNombre'>`: un
contrato definido por sustracción, que habría heredado cualquier campo nuevo de
`PerfilUsuario` aunque nadie pudiera escribirlo. Se definió `CambiosPerfil` como
interfaz propia, porque `zonaNombre` solo existe al leer, resuelto por un JOIN.

### 3.4 Tres copias del botón de WhatsApp y tres de la escala de estrellas

El logotipo de WhatsApp estaba incrustado tres veces —dos en el panel del
trabajador, una en el proceso de anticipo del cliente— con su normalización de
teléfono y su CSS repetidos. La escala de estrellas estaba escrita tres veces,
con dos copias idénticas de la función de redondeo.

Se creó `frontend/src/app/compartido/` con tres componentes:

| Componente | Reemplaza |
| :-- | :-- |
| `<app-estrellas>` | La escala de solo lectura del catálogo, el perfil y los candidatos |
| `<app-selector-estrellas>` | Los botones de puntuación del formulario de calificación |
| `<app-boton-whatsapp>` | Los tres enlaces de contacto |

### 3.5 Colores fuera del sistema de diseño

El código nuevo introdujo nueve valores hexadecimales escritos a mano
(`#e2a328`, `#168b57`, `#9aaab5` y otros) en lugar de usar las variables de
`styles.css`. Se añadieron `--rating-on`, `--rating-off`, `--whatsapp` y
`--whatsapp-oscuro`, y las pantallas ahora las usan.

El gris de las estrellas vacías pasó de `#9aaab5` a `#78889a`. En el formulario
de calificación esas estrellas son controles pulsables, y el contraste anterior
sobre blanco quedaba por debajo del mínimo de 3:1 que pide la pauta WCAG 1.4.11
para componentes de interfaz.

### 3.6 Detalles de interfaz

- Angular descarta los nodos de texto formados solo por espacios, así que la
  nota aparecía pegada a las estrellas: «★★★★★5.00 de 5(1 reseña)». Corregido.
- Los atajos de «Mis solicitudes» mostraban a la vez «Ver mis solicitudes» y
  «Volver al formulario» cuando la lista ya estaba abierta, de modo que el
  primer botón no hacía nada. Ahora se excluyen y la acción conserva el mismo
  nombre en todo el recorrido: «Publicar una solicitud».
- La fecha del servicio anterior se enviaba como texto (`2026-11-27 12:20:00-04`)
  en un panel y como fecha en el otro. El primero no es ISO 8601 y solo se
  interpretaba por tolerancia del navegador. Unificado en ISO.
- Cuatro ramas repetidas de traducción de errores HTTP se unificaron en
  `mensajeDeError`.

## 4. Comprobaciones automáticas

| Comprobación | Orden | Resultado |
| :-- | :-- | :-- |
| Tipos del backend | `npx tsc --noEmit` | Sin errores |
| Pruebas del backend | `npm test` en `backend` | 129 de 129 |
| Compilación del frontend | `npm run build` en `frontend` | Sin errores |
| SQL compartido | `node scripts/verificar-contexto-revision.cjs 40` | Las dos consultas completas, plan aceptado y datos devueltos |

La compilación del frontend se hace con AOT, porque `enableIvy` está activo, de
modo que también valida las plantillas.

## 5. Recorrido por la interfaz

Cada fila se comprobó en el navegador con la cuenta indicada.

### 5.1 Cliente

| Qué se probó | Resultado |
| :-- | :-- |
| Catálogo por categoría | Lista el trabajador verificado de Electricidad |
| Escala de estrellas en la tarjeta | «★★★★★ 5.00 de 5 (1 reseña)», con nombre accesible «5.00 de 5 estrellas» |
| Trabajos completados | «1 trabajo completado» |
| Ventana «Ver perfil» | Cinco estrellas, igual que el catálogo |
| Zona habitual en el perfil | La solicitud nueva arranca con «Zona Norte» ya elegida |
| Atajo de «Mis solicitudes» | Un solo botón por estado; alterna lista y formulario |
| Solicitud de revisión #29 | Aparece con el aviso «Nueva revisión vinculada a la reserva finalizada #15» |
| Reservas y pagos | Reserva #15 terminada con sus tres acciones; reserva #14 con anticipo pendiente |
| Formulario de calificación | Cinco botones de 44 px; al elegir 4, se marcan cuatro |

La calificación no se envió: la reserva usada para la prueba no está
finalizada, y guardarla habría dejado un registro inmutable en la base.

### 5.2 Trabajador

| Qué se probó | Resultado |
| :-- | :-- |
| Panel de solicitudes y trabajos | Tres indicadores con sus cuentas reales |
| Oferta de la revisión #29 | Listada con «Programar visita» |
| Cotización ya registrada | «La cotización ya está registrada. El cliente debe revisarla» |
| Contacto por WhatsApp | Enlace a `wa.me/59145464789`: el prefijo 591 se añade a un número de ocho cifras |
| Contexto del servicio anterior | La consulta devuelve la solicitud #22, la fecha, el total y la categoría |

### 5.3 Administración

| Qué se probó | Resultado |
| :-- | :-- |
| Panel de administración | Diez indicadores de operación diaria |
| Documentación de trabajadores | Cinco perfiles pendientes con sus acciones |
| Moderación de opiniones | Responde sin reportes en el estado consultado |

### 5.4 Superadministración

| Qué se probó | Resultado |
| :-- | :-- |
| Panel de supervisión | Tres indicadores globales |
| Cancelaciones y devoluciones escaladas | Responde sin casos para mostrar |

### 5.5 Presentación en móvil

A 375 × 812 el panel no desborda en horizontal y los indicadores pasan a una
sola columna.

## 6. Lo que no se comprobó

- **El backend en ejecución corre la versión anterior.** El proceso lleva
  levantado desde antes de esta revisión, así que las pantallas se probaron con
  el código anterior del servidor. El SQL nuevo sí se validó contra la base real
  con el script de la sección 4, pero conviene reiniciar el backend y repetir el
  recorrido del trabajador.
- **Instalación desde cero.** `database/probar-esquema.ps1` necesita la
  contraseña del rol `postgres` y no se ejecutó.
- **Migraciones en bases compartidas.** Que la interfaz responda aquí no
  acredita que las migraciones 22, 23 y 24 estén aplicadas en las bases de
  Edward y Rebeca.

## 7. Nota sobre el modo de demostración del anticipo

`ANTICIPO_MODO_DEMO` no es contenido de demostración dentro del producto: es la
bandera que hace aparecer el aviso «MODO DEMOSTRACIÓN: datos ficticios. No
realices transferencias reales» sobre las instrucciones bancarias. Se conserva
a propósito, porque evita que alguien transfiera dinero a una cuenta inventada
durante una prueba.

## 8. Integración del PR #60 y el defecto de permisos que destapó

El PR #60, *Notificaciones en tiempo real por usuario para reservas, pagos y
soporte*, se fusionó a `main` mientras esta rama tenía sin confirmar la zona
habitual, la revisión postservicio y la escala de 1 a 5. Los dos trabajos tocan
los mismos archivos.

### 8.1 Dos migraciones con el número 21

`21_notificaciones.sql` llegó primero a `main`. Las tres migraciones de esta
rama pasan a 22, 23 y 24, y con ellas el mensaje de error del cliente, el
README y la documentación del flujo de revisión. Las cifras del esquema
completo no eran las de ninguna de las dos ramas: se recontaron sobre el
archivo fusionado y dan 70 tablas, 7 vistas, 38 funciones, 3 dominios, 123
claves foráneas y 93 restricciones CHECK. El método de conteo se validó
reproduciendo primero las cifras que cada rama declaraba por separado.

### 8.2 El rol de la aplicación no tenía permiso sobre `notificacion`

Es el hallazgo importante de esta corrida. Comprobado contra la base compartida
con el rol de la API:

```
usuario: ay_titular
lee_notificacion: false     escribe_notificacion: false
tablas del esquema sin permiso de lectura: ['notificacion']
```

Era la única tabla del esquema sin permiso. La tabla pertenece a `ay_edu` y no
a `postgres` como el resto, así que quien aplicó la migración la probó siendo
su dueño y no pudo ver el fallo.

El efecto no se limita a la campana. `arreglalo.notificar_operacion` no es
SECURITY DEFINER (`prosecdef = false`), así que el disparador escribe el aviso
con los permisos del rol que ejecuta la operación de negocio, dentro de su
misma transacción. Con el rol de la API, en transacciones deshechas:

```
FALLA  queja_cliente (centro de ayuda) -> 42501 permiso denegado a la tabla notificacion
FALLA  oferta del trabajador           -> 42501 permiso denegado a la tabla notificacion
```

Es decir: un cliente no podía abrir una consulta de ayuda y un trabajador no
podía enviar una oferta. La migración ahora otorga SELECT, INSERT y UPDATE a
`ay_titular`, con el mismo patrón guardado por `pg_roles` que ya usaba la
migración de evidencias. En una base donde la tabla ya existía, el permiso debe
aplicarlo el dueño o un superusuario; está documentado en
[docs/notificaciones.md](notificaciones.md).

### 8.3 Revisión del código fusionado

El servicio de notificaciones dependía de `DbService` y llevaba el SQL dentro,
saltándose la regla que el propio proyecto documenta en
`casos-de-uso.providers.ts`: «Controller → Service → contrato CORE ← Repository
PostgreSQL». Se separó en `CORE/notificaciones.ts` (contrato), 
`INFRASTRUCTURE/postgres-notificaciones.repository.ts` (SQL y canal LISTEN, que
necesita una sesión propia y no una del pool) y el servicio, que ahora solo
traduce cambios a señales. Las consultas pasan por `falloDeConsulta`, así que
un fallo de base registra el SQLSTATE en el servidor y devuelve 503 sin filtrar
el error de PostgreSQL. La prueba de Edward se mantuvo, trasladada a la capa
que ahora corresponde, y se añadieron tres: que el servicio delega en el
contrato, que la bandeja no filtra el contador interno al cliente y que una
base caída no expone el error.

Se verificó que NestJS resuelve el grafo completo tras el cambio: el contrato
de CORE queda ligado al repositorio PostgreSQL, la escucha LISTEN arranca y una
señal dirigida al usuario 39 no llega al 40.

El componente Angular no repite nada de `compartido/`: cierra el `EventSource`
y las suscripciones al destruirse, entra en la zona de Angular, valida el
módulo y el identificador antes de navegar y descarta la bandeja si la
respuesta es de otro usuario. Solo se corrigió que al caducar la sesión vaciaba
la campana y además mostraba un error de actualización.

### 8.4 Prueba en vivo tras aplicar el permiso

Con el permiso ya otorgado y el backend reiniciado, se recorrió el circuito
completo en la interfaz, no en transacciones deshechas.

Como cliente, en **Ayuda y quejas**, se envió una consulta: la misma operación
que antes abortaba con 42501. Respondió «Tu queja #3 llegó a Administración» y
quedó listada como «Queja #3 · Abierta». La campana del propio cliente siguió
en «0 sin leer», que es lo correcto: el aviso no va a quien lo escribe.

Como administración, la campana mostró «1 sin leer», con el punto verde de «En
tiempo real» —la conexión SSE establecida— y el texto «Nueva consulta #3 en
Ayuda y quejas». El contador lateral de «Quejas y consultas de clientes» pasó
de 0 a 1 sin recargar la página.

Al pulsar el aviso, la dirección cambió a `?vista=quejas-clientes&aviso=3`, se
abrió la Queja #3 con su texto y el contador de la campana desapareció. En la
base, esa única consulta generó siete avisos, uno por cada administrador
activo, y solo el de la cuenta con la que se entró quedó con `leida_en`
registrado:

```
id 10..16 · usuarios 21, 28, 37, 42, 43, 44, 45 · 'Nueva consulta #3 en Ayuda y quejas.'
leida = true solo en el usuario 43
```

Queda en la base la consulta #3, con el texto «Prueba de verificacion de la
campana de avisos. Puede eliminarse.», por si conviene retirarla antes de una
demostración.

