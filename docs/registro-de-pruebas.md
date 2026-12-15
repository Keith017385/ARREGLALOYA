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

> Esas cifras son las de aquel momento y se dejan tal cual como registro. Después
> entraron `25_cuenta_transferencia_y_foto_perfil.sql` y `30_catalogo_oficios.sql`,
> y la instalación completa pasó a 76 tablas, 8 vistas, 40 funciones, 133 claves
> foráneas y 107 restricciones CHECK. Recontado el 14/12/2026 contra una base real;
> `database/probar-esquema.ps1` lo reproduce.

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


## 9. Cuenta de transferencia, QR y foto de perfil

Tres añadidos pedidos después de la integración del PR #60, más el cambio de
paleta. Todo va sobre la migración `database/25_cuenta_transferencia_y_foto_perfil.sql`.

### 9.1 La cuenta de transferencia salía del archivo de entorno

Los datos para recibir anticipos se leían de `process.env` en un método
estático de `AnticipoService`. Eso tenía tres consecuencias:

- cambiarlos obligaba a editar el `.env` del servidor y reiniciar NestJS;
- un servicio de la capa de casos de uso dependía del entorno y no de un
  contrato, al revés de lo que hace el resto del proyecto;
- `ANTICIPO_QR_URL` aparecía documentado en el README, pero **el backend no lo
  leía en ningún sitio**: el QR no estaba implementado.

Ahora el dato vive en `arreglalo.cuenta_transferencia`, una fila única, y lo
edita superadministración desde la propia aplicación. El permiso se resuelve
en la consulta con `arreglalo.tiene_rol(…, 'superadministrador')`, igual que
en el resto de casos de superadministración: si no se actualiza ninguna fila,
no hubo autorización, el servicio devuelve `null` y el controlador responde 403.

`ANTICIPO_MODO_DEMO` se queda en el entorno a propósito: es la advertencia de
que los datos son ficticios y no debe poder apagarse desde la web.

### 9.2 El QR es opcional de verdad

Sin imagen cargada, la pantalla de pago queda exactamente como estaba: banco,
titular, número de cuenta e importe. Con imagen, aparece además el QR como otra
forma de pagar el mismo importe, en las dos pantallas donde el cliente
transfiere (anticipo y complemento por modificación de precio).

Los bytes del QR solo salen por una ruta propia que exige sesión. Las
instrucciones de pago únicamente dicen si existe (`tieneQr`), nunca la imagen.

### 9.3 Qué roles necesitan foto

| Rol | Foto |
| :-- | :-- |
| Cliente | Opcional |
| Trabajador | Opcional |
| Administración | Obligatoria |
| Superadministración | Obligatoria |

La regla vive en `CORE/foto-perfil.ts`, en una sola lista. El repositorio solo
trae de la base los roles que la persona tiene; quién necesita foto lo decide
CORE. Se sostiene en dos sitios: la API se niega a dejar sin foto a quien la
tiene obligatoria (reemplazarla sí puede) y la pantalla de perfil se lo avisa
mientras falte. Si la persona no pone foto, la aplicación sigue mostrando sus
iniciales y nada depende de que exista.

Cada quien administra su propia foto: el puerto no recibe un actor aparte del
usuario de la sesión, así que no hay forma de escribir en el perfil de otro.

### 9.4 Validación de imágenes, en un solo sitio

Lo que hace válida a una imagen estaba escrito para las evidencias de revisión.
Ahora vive en `CORE/imagen-adjunta.ts` y lo comparten las evidencias, el QR y
la foto de perfil. Comprueba la **firma de los bytes** (PNG y JPEG), no el tipo
que declara el navegador, así que un PDF renombrado a `.png` no pasa. Las
evidencias conservan lo suyo, que es el tope de tres por revisión.

### 9.5 Lo que encontraron las pruebas

Una prueba destapó que `guardar` y `guardarQr` no eran asíncronos. Al validar
antes de devolver la promesa, un archivo inválido se lanzaba de forma síncrona
y quien encadenara un `.catch()` sobre el resultado no se enteraba. Los métodos
que validan pasaron a ser `async`.

Las lecturas de la pantalla de pago toleran que la migración 25 todavía no esté
aplicada: la pantalla abre y dice que falta configurar, en lugar de caerse. La
lectura de la pantalla de edición **no** lo tolera, a propósito: devolver `null`
allí haría que el controlador contestara «se requiere un superadministrador»,
que mandaría a buscar el fallo donde no está.

Estado: **154 de 154 pruebas, 0 fallos** (`npm test` en `backend/`), `tsc` sin
errores y el frontend compilando. De esas, 19 son nuevas de este trabajo.

### 9.6 Paleta

El docente observó colores oscuros y chillones. El cambio fue en dos pasos.

Primero el tono: los 77 morados de la hoja de estilos y los 90 azules fríos de
los componentes se cambiaron uno a uno por su equivalente cálido **con la misma
luminosidad**, de modo que ninguna relación de contraste se moviera. Verdes
(éxito) y rojos (error) se conservan por ser semánticos.

Después la luz: barra superior, cabecera, portada, pie y modal eran superficies
oscuras con texto claro; ahora son superficies claras con tinta oscura. En ese
paso apareció una barra superior escrita a mano que fijaba el color del texto
sin fijar el del fondo: al aclarar la superficie habría quedado invisible.

La comprobación se hizo **sobre la página ya renderizada**, recorriendo el DOM y
midiendo cada texto contra su fondo real:

| Vista | Textos bajo el mínimo | Bordes de control bajo 3:1 |
| :-- | :-- | :-- |
| Portada | 0 | 1 |
| Panel de superadministración | 0 | 1 |
| Mi perfil | 0 | 0 |

El borde que queda es el de las tarjetas de categoría, que ya estaba así antes
del cambio. Los del encabezado sí eran regresión de este trabajo (tenían
contraste sobre el fondo oscuro y lo perdieron al aclararlo) y se corrigieron;
el botón de contorno se delineaba con el color de acento, demasiado claro sobre
blanco para leerse como un control, y pasó al color primario.

### 9.7 Prueba contra la base real

Aplicada la migración 25, se levantó el backend nuevo en un puerto aparte
(3199) para no interrumpir el que estaba en marcha, y se recorrió el circuito
entero contra la base de verdad, con las tres cuentas de prueba.

| # | Qué se probó | Resultado |
| :-- | :-- | :-- |
| 1 | Sesión de superadministración, cliente y administración | 200 las tres |
| 2 | Superadministración lee la cuenta | Devuelve los tres datos y `tieneQr` |
| 3 | Un cliente abre la pantalla de edición | **403** |
| 4 | Un cliente guarda con un cuerpo válido | **403**, y la cuenta no cambió |
| 5 | Superadministración guarda los tres datos | 200, quedan guardados |
| 6 | Banco de 1 carácter / sin banco / cuenta de 2 cifras | 400 con el motivo exacto |
| 7 | Subir el QR | 200, `tieneQr` pasa a `true` |
| 8 | Subir un PDF renombrado a `.png` | **400**, «debe ser una imagen PNG o JPG válida» |
| 9 | Descargar el QR | 200 `image/png`, **byte a byte idéntico** al subido |
| 10 | El QR con sesión de cliente | 200 |
| 11 | El QR sin sesión | **401** |
| 12 | Instrucciones de pago del cliente | `configurado: true`, `tieneQr: true`, **sin bytes de la imagen** |
| 13 | Foto de un cliente: estado, subir, ver, quitar | Opcional; el ciclo completo funciona |
| 14 | Foto de administración: estado | `obligatoria: true` |
| 15 | Administración intenta quedarse sin foto | **400**, «puedes reemplazarla, pero no dejar el perfil sin foto» |
| 16 | Un PDF como foto de perfil | 400 |
| 17 | Estado y foto ajena sin sesión | 401 las dos |

Punto 12, que era el que más importaba: la pantalla de pago sabe que hay un QR
pero nunca recibe la imagen. Los bytes solo salen por su ruta, y esa exige
sesión.

### 9.8 Un detalle de orden, sin consecuencia

Cuando un cliente intenta guardar la cuenta **con datos inválidos**, la
respuesta es 400 y no 403: la validación del formulario corre antes que la
comprobación de permiso, porque el permiso se resuelve dentro de la propia
consulta SQL, que es la convención del proyecto.

No deja pasar nada: con datos válidos la respuesta es 403 y la cuenta no se
toca (punto 4 de la tabla). Lo único que cambia es qué error ve alguien que no
tenía por qué llegar ahí, y ese error no revela nada: dice cuántos caracteres
admite un campo. Se deja documentado en lugar de añadir una consulta por
escritura para reordenarlo.

### 9.9 Pasada por la interfaz, con el backend reiniciado

Reiniciado el backend con el código nuevo, se recorrieron las pantallas en el
navegador, entrando con las tres cuentas.

| Pantalla | Lo que se comprobó |
| :-- | :-- |
| Superadministración → Cuenta de transferencia | Carga los tres datos desde la base. El QR muestra la etiqueta «QR activo», la imagen y el botón de quitarlo. En la barra lateral, la sección no lleva contador de pendientes, porque no tiene cola que contar |
| Pago del anticipo, **con** QR (reserva #14) | Banco, titular, cuenta e importe, y debajo «O paga escaneando el QR» con la imagen y la nota de que es por el mismo importe |
| Pago del anticipo, **sin** QR | Quitado el QR, la misma pantalla vuelve exactamente a lo de antes: ni hueco, ni encabezado suelto, ni maquetación rota |
| Mi perfil, cliente | «La foto es opcional. Si no la pones, seguimos mostrando tus iniciales». Tras subirla, la imagen aparece en el círculo y salen **«Cambiar la foto»** y **«Quitar la foto»** |
| Mi perfil, administración | «Tu rol necesita una foto de perfil: clientes y trabajadores ven quién atiende su caso». Tras subirla, el único botón es **«Guardar foto»**: no se le ofrece quitarla |

La diferencia entre las dos últimas filas es la prueba de que la regla de
obligatoriedad llega hasta la interfaz y no se queda en la API.

Estado en que quedó la base para la defensa: la cuenta con datos ficticios de
demostración, sin QR cargado (su estado por defecto), el cliente de prueba con
foto y las cuentas de administración y superadministración sin ella, para poder
demostrar en vivo el aviso de rol obligatorio y la subida.

## 10. Corrida del 15 de diciembre de 2026: recorrido por roles y primera instalación desde cero

**Fecha de la corrida:** 15 de diciembre de 2026
**Base de código:** rama `fix/regla-financiera-vigente`, cortada de `origin/main` en `fc6eac4`

Esta corrida tenía dos objetivos: recorrer los cuatro roles dejando constancia
de qué caso se probó con qué cuenta, y comprobar el despliegue en Azure. El
segundo destapó un defecto que llevaba un mes escondido y que esta sección
documenta antes que el recorrido, porque lo condiciona.

### 10.1 Entorno

| Pieza | Versión / estado |
| :-- | :-- |
| Backend | Node.js, proceso levantado a las 23:11 del 14/12; fuente más reciente de las 22:28, así que sirve el código actual |
| Frontend | Angular, `ng serve` en `127.0.0.1:4200` |
| Base de desarrollo | PostgreSQL en `100.109.15.12`, compartida por el equipo vía Tailscale |
| Base de producción | PostgreSQL de Azure, `arreglaloya-pg-mx`, alcanzable solo desde el App Service |
| Navegador | Panel integrado, 939 × 734 y 375 × 812 |

Las cuentas usadas son las de prueba del equipo. Sus contraseñas no figuran en
el repositorio ni en esta documentación.

### 10.2 Comprobaciones automáticas

| Comprobación | Orden | Resultado |
| :-- | :-- | :-- |
| Tipos del backend | `npx tsc --noEmit` | Sin errores |
| Pruebas del backend | `npm test` en `backend` | 160 de 160 |
| Compilación del frontend | `npm run build` en `frontend` | Sin errores, 33.6 s |
| Escala de calificación en Azure | `node scripts/comprobar-escala.cjs` en el App Service | Restricción 1 a 5 puesta y **validada**; 0 calificaciones fuera de escala |

Sobre la última fila: la base de Azure nació de `00_esquema_completo.sql`, así
que trae la restricción estricta ya validada. La migración 22, que en la base
compartida tuvo que entrar como `NOT VALID` para conservar dos calificaciones
antiguas de 4.5, allá no hace falta.

### 10.3 El defecto que solo aparece en una instalación desde cero

Al cotizar, el trabajador recibía en Azure «No existe una regla financiera
vigente.». El mensaje es correcto y el código también: `arreglalo.cotizacion`
toma el `regla_id` de `arreglalo.regla_financiera`, y esa tabla estaba vacía.

Ningún archivo de `database/` la llenaba. El esquema crea la tabla y nadie
inserta la fila. En la base compartida existe desde el 9 de noviembre, puesta a
mano, así que el hueco nunca se notó: las 24 cotizaciones del entorno de
desarrollo se emitieron sin que nadie reparara en que ese dato no estaba
guardado en el repositorio.

**Alcance.** La cotización es el eslabón del que cuelga el resto del flujo, y
los contadores de la base de Azure lo reflejaban con exactitud:

| Caso | Rol | Estado antes de la corrección |
| :-- | :-- | :-- |
| Registrar visita y preparar cotización | Trabajador | Bloqueado |
| Revisar y aceptar la cotización | Cliente | Inalcanzable: no se emitía ninguna |
| Reservar y pagar el anticipo | Cliente | Inalcanzable · 0 reservas |
| Calificar el servicio | Cliente | Inalcanzable · 0 calificaciones |

**Corrección.** `database/30_regla_financiera_vigente.sql`, añadida a la lista
de `migrar.cjs`. Inserta la fila solo si la tabla está vacía; si ya hay una
regla registrada, la respeta y lo dice por aviso. Las tres tasas no se eligen
en la migración: el propio esquema las fija por restricción (anticipo 0.25,
comisión 0.05, urgencia 0.10).

Probada en las dos bases. En la compartida avisó «Ya había 1 regla(s)
registrada(s); no se modifica ninguna» y no tocó nada. En Azure insertó la
fila, y la consulta que hace el repositorio al cotizar pasó a devolver
`regla_id=1`.

### 10.4 Comparación completa de las dos bases

Para descartar que faltaran más datos de configuración se contaron las filas de
las **76 tablas** en ambas bases, en vez de esperar a que cada hueco se
manifestara como un error.

| Tabla de configuración | Compartida | Azure |
| :-- | :-- | :-- |
| `rol` | 4 | 4 |
| `categoria` | 4, mismos nombres | 4 |
| `regla_financiera` | 1 | 0 → **1** tras la corrección |
| `zona` | 6 | 5, con otros códigos |

`regla_financiera` era el único hueco real. Las otras 34 tablas vacías en Azure
son actividad —reservas, cotizaciones, sanciones—, no configuración ausente.

Sobre `zona`: los códigos difieren (`CENTRAL`, `NORTE`… frente a `CBBA-C`,
`CBBA-N`…). No es un defecto. Ningún código de zona está escrito a mano en el
programa; el backend trabaja siempre con `zona_id` y une contra la tabla. Las
dos listas son válidas. La sexta de la base compartida es «Zona de prueba del
equipo».

### 10.5 Por qué no se copió el historial a Azure

Se evaluó clonar los datos de la base compartida en Azure y **se descartó por
dos razones**, dejando constancia aquí para no repetir el análisis.

La primera es técnica. De los 51 disparadores del esquema, **32 actúan al
insertar**, y ninguno de ellos es el escudo `historico_inmutable`. Son dos
familias, y ambas estropean una copia: validadores escritos para un flujo en
vivo (`validar_solicitud`, `validar_oferta`, `reserva_coherente`,
`calificacion_elegible`…), que rechazarían registros históricos insertados
fuera de secuencia; y disparadores con efectos (`notificar_operacion` en siete
tablas, `comprometer_fondo`, `conciliar_ejecucion`, `cotizacion_versionada`),
que generarían notificaciones y movimientos financieros inexistentes en el
origen. El resultado no sería una copia, sino el historial más datos
inventados encima. Evitarlo exige apagar los disparadores durante la carga,
lo que requiere ser dueño de las tablas y desactivaría también el seguro de
inmutabilidad que el equipo puso a propósito en 15 tablas.

La segunda es de contenido. El historial de desarrollo incluye solicitudes como
`uhloh`, `jdowejs` o `[EDU FINAL11] Cancelacion trabajador`. Son datos de
trabajo, no de demostración.

Las dos bases quedan separadas a propósito: la compartida para desarrollar, la
de Azure con los datos que se decidan mostrar, creados desde la aplicación y
por tanto coherentes sin tocar ningún disparador.

### 10.6 Recorrido por la interfaz, caso por caso

Cada fila se comprobó en el navegador con la cuenta indicada, sobre la base
compartida.

#### Cliente

| Qué se probó | Resultado |
| :-- | :-- |
| Zona habitual en la solicitud nueva | Arranca con «Zona Norte» ya elegida, sin tocar nada |
| Lista de solicitudes | 7 solicitudes con su estado y sus cuatro acciones |
| Revisión vinculada | #40 y #29 muestran «Nueva revisión vinculada a la reserva finalizada #15» |
| Reservas y pagos | #15 terminada con sus tres acciones; #14 con transferencia reportada, Bs 397.38 |
| Escala de calificación | «Elige de 1 a 5 estrellas»; al marcar 4 se pintan cuatro y la quinta queda gris |
| Catálogo por categoría | 4 categorías; Electricidad lista 2 trabajadores verificados |
| Escala en la tarjeta | «4.17 de 5 (3 reseñas)», con nombre accesible «4.17 de 5 estrellas» |
| Ventana «Ver perfil» | Misma escala de cinco estrellas que el catálogo, y «3 reseñas válidas» |

La calificación **no se envió**: la reserva #15 sí está finalizada, de modo que
guardarla habría dejado un registro inmutable en la base compartida.

#### Trabajador

| Qué se probó | Resultado |
| :-- | :-- |
| Panel de solicitudes y trabajos | Tres indicadores con sus cuentas reales: 1, 1 y 5 |
| Contexto del servicio anterior | La solicitud #40 trae reserva #15, solicitud original #22, fecha, total Bs 1.399,00 y categoría |
| Oferta de la revisión #29 | Listada con «Programar visita», sin exigir cotización previa |
| Cotización ya registrada | «La cotización ya está registrada. El cliente debe revisarla» |
| Servicio finalizado | «Servicio finalizado · Reserva #15» y «No hay una calificación disponible» |
| Contacto por WhatsApp | `wa.me/59145464789`: el prefijo 591 se añade a un número de ocho cifras |

#### Administración

| Qué se probó | Resultado |
| :-- | :-- |
| Panel de administración | Diez indicadores de operación diaria |
| Documentación de trabajadores | Cinco perfiles pendientes, cada uno con editar, aprobar y solicitar corrección |
| Moderación, estado «pendientes» | «No hay reportes en este estado» |
| Moderación, estado «resueltos» | Dos reportes con su decisión de invalidar y la reputación vigente |

La última fila es la que cierra la trazabilidad de la reputación: el reporte #1
invalida la calificación #4, y la ficha dice «Reputación vigente · 4.17 (3)»,
el mismo número que pinta el catálogo del cliente. Esa calificación tiene
puntuación **4.5**: es una de las dos que la migración 22 conservó al entrar
como `NOT VALID`, y aquí se la ve.

#### Superadministración

| Qué se probó | Resultado |
| :-- | :-- |
| Panel de supervisión | Tres indicadores globales más el módulo de cuenta de transferencia |
| Revisión de casos escalados | Reserva #8 · Respuesta #2, escalada el 13/12, con su formulario de decisión |
| Cancelaciones y devoluciones escaladas | Sin casos para mostrar |

#### Presentación en móvil

A 375 × 812 el panel de superadministración no desborda en horizontal: ancho de
documento y de ventana coinciden en 375 px. Los indicadores se reacomodan en
dos columnas.

### 10.7 Lo que no se comprobó

- **La cotización no se emitió en ninguna de las dos bases.** En Azure se
  verificó al nivel de la consulta: la selección que hace el repositorio
  devuelve `regla_id=1`, y la oferta #4 tiene su visita en `realizada`, que es
  la condición que el código exige. Falta darle al botón.
- **El despliegue no ejecuta migraciones.** `30_regla_financiera_vigente.sql`
  viaja dentro del paquete pero nadie la corre; en Azure se aplicó a mano. Toda
  instalación nueva la recibirá por `migrar.cjs`.
- **Los flujos que escriben.** Calificar, cotizar, aprobar un perfil o resolver
  un caso escalado se dejaron sin ejecutar para no alterar la base compartida.

## 11. Corrida del 15 de diciembre de 2026: el alta de administradores que no existía

**Fecha de la corrida:** 15 de diciembre de 2026
**Base de código:** rama `feat/alta-administradores`, cortada de `origin/main` en `d3e9ca8`; fusionada en `main` como `132247d` (PR #78)

Esta corrida nació de una pregunta: si el superadministrador podía crear cuentas
de administrador, ¿por qué no aparecía eso en el código? La respuesta resultó ser
que no aparecía porque no existía, y buscarlo destapó un segundo problema, más
serio, que la aplicación desplegada arrastraba desde el primer despliegue.

### 11.1 Lo que faltaba

El rol `superadministrador` sí está en el código, y se usa en trece archivos: la
cuenta de transferencia, las devoluciones escaladas, la revisión de asistencia y
los casos para escalar. Pero siempre como **autorizador**, nunca para crear
cuentas.

La búsqueda no encontró nada en los cuatro sitios donde tendría que estar:

| Dónde se buscó | Resultado |
| :-- | :-- |
| Código que asigne el rol `administrador` | Ninguno |
| Pantalla de alta en el frontend | Ninguna |
| Migración de `database/` que cree administradores | Ninguna |
| Mención en los documentos de requisitos | Ninguna |

El registro público, en cambio, está deliberadamente cerrado. `RolAutoregistro`
admite solo `'cliente' | 'trabajador'`, y el servicio corta cualquier otra cosa
con «Selecciona cliente o trabajador para crear la cuenta». Eso está bien: es lo
que impide que alguien se dé de alta como administrador desde fuera. Lo que
faltaba era la otra mitad, crear uno desde dentro.

De modo que las cuentas administrativas de la base compartida se insertaron a
mano con SQL. No había otra vía.

### 11.2 El círculo cerrado, y por qué esta instalación no cayó en él

`00_esquema_completo.sql` no inserta ninguna cuenta —a propósito, para que no
viaje ninguna credencial en el repositorio—, y `migrar.cjs` solo corre ese
archivo y los catálogos. Así que toda base nace sin ningún usuario.

Eso deja un círculo cerrado en una instalación nueva: el registro público solo
crea clientes y trabajadores, y la pantalla de alta de administradores exige ya
ser un superadministrador activo. Recién desplegada, se puede entrar como cliente
y como trabajador, pero los paneles de Administración y de Superadministración no
los puede abrir nadie.

**La base de Azure no está en esa situación.** Queda escrito porque durante esta
corrida se supuso lo contrario, a partir de que ninguna migración crea cuentas,
sin comprobarlo. Consultada la base desplegada, tiene seis usuarios:

| Rol | Cuentas |
| :-- | :-- |
| cliente | 4 |
| trabajador | 1 |
| administrador | 1 |
| superadministrador | 1 |

Esas cuentas no salen de ninguna migración: se insertaron a mano, igual que las
categorías. La consulta se hizo desde el contenedor de administración del App
Service, único punto desde el que se alcanza el servidor, que está inyectado en
la red virtual. De ahí que la deducción no bastara: el estado de la base no se
sigue de lo que haya en el repositorio.

`backend/scripts/crear-superadministrador.cjs` sirve para el caso en que no haya
ninguna cuenta, que es el de cualquier instalación futura. Se ejecuta una sola
vez desde el propio App Service. La contraseña no se pasa por la línea de
comandos, donde quedaría en el historial del shell y en la lista de procesos: la
pide por teclado, sin mostrarla, y la hace repetir. No se imprime ni se escribe
en ningún sitio. Si ya existe un superadministrador, como ocurre en Azure, no
crea nada y lo dice.

### 11.3 Comprobaciones automáticas

| Comprobación | Orden | Resultado |
| :-- | :-- | :-- |
| Tipos del backend | `npx tsc --noEmit` | Sin errores |
| Pruebas del backend | `npm test` en `backend` | **166 de 166**, 6 nuevas |
| Pruebas del frontend | `npm test` en `frontend` | 15 de 15 |
| Compilación del frontend | `npx ng build --configuration produccion` | Sin errores, 69.7 s |
| Integración continua | `ci.yml` sobre el PR #78 | Dos corridas en verde |
| Despliegue | `azure.yml`, corrida 49580597624 | Correcto |

Las seis pruebas nuevas cubren la normalización del nombre y el correo, que la
contraseña nunca viaja en claro al repositorio ni vuelve en la respuesta, el
permiso denegado, doce entradas inválidas, los campos opcionales, el conflicto
por correo repetido y que otros fallos de la base no se disfracen de conflicto.

### 11.4 Comprobación en vivo, tras el despliegue

| Comprobación | Resultado |
| :-- | :-- |
| Portada | 200 en 0,69 s |
| `/incidentes` (enrutador de Angular) | 200 |
| `/api/categorias` | 200, cuatro categorías |
| `/api/multas` sin sesión | 401 |
| `GET /api/superadministracion/administradores` | 401 |
| `POST /api/superadministracion/administradores` | 401 |

El 401 es el resultado correcto: la ruta existe y exige sesión. Un 404 habría
significado que no llegó a registrarse.

Las categorías siguen limpias tras el despliegue: `albanileria`, `electricidad`,
`plomeria` y `tecnicos`. Ningún código de demostración.

### 11.5 Un detalle de tiempo, sin consecuencia

La primera comprobación de la ruta nueva, hecha en cuanto el flujo terminó en
verde, devolvió **404**. No era un fallo del despliegue: el App Service todavía
servía el paquete anterior mientras reiniciaba. Un minuto después respondía 401.
Conviene saberlo para no dar por roto un despliegue que solo está arrancando.

El mismo descuido, pero local, había aparecido antes: la primera prueba de la
ruta contra el backend de casa dio 404 porque `dist/` se había compilado antes de
cambiar el prefijo del controlador a `superadministracion/`. Recompilar lo
arregló. En ambos casos el síntoma es el mismo y el motivo también: código viejo
sirviéndose todavía.

### 11.6 Lo que no se comprobó

- **La pantalla con una sesión real de superadministrador.** Las rutas se
  probaron sin sesión (401) y el permiso denegado con un repositorio falso en las
  pruebas, pero nadie ha iniciado sesión como superadministrador en la aplicación
  desplegada y creado un administrador desde la interfaz. La cuenta para hacerlo
  existe, según 11.2, así que solo falta darle al botón.
- **El 403 en vivo.** Que un usuario con sesión pero sin el rol reciba 403 está
  cubierto por las pruebas del servicio, no contra la base desplegada.
- **La creación efectiva por el script.** Contra la base local se detuvo donde
  debía, al encontrar que ya había seis superadministradores, y salió con 0; con
  un correo inválido salió con 1. La rama que de verdad inserta la cuenta no se
  ha ejecutado todavía en ningún sitio.
