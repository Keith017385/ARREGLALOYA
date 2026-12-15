# Alta de administradores

Superadministración crea las cuentas que atienden el panel de Administración, desde **Superadministración > Administradores**. La pantalla muestra el formulario de alta y la lista de los administradores que ya existen, del más reciente al más antiguo. Las contraseñas se guardan cifradas con bcrypt y no se pueden volver a consultar.

El registro público, en cambio, solo da de alta clientes y trabajadores. Esa puerta está cerrada a propósito: si aceptara cualquier rol, cualquiera podría darse de alta como administrador desde fuera. El aviso del registro ya lo dice al usuario: «Las cuentas de administrador y superadministrador son habilitadas por la dirección».

## Preparación

Nada que migrar: la pantalla usa las tablas que ya existen (`arreglalo.usuario`, `cuenta_acceso`, `perfil_usuario`, `usuario_rol` y `rol`).

Lo que sí hace falta en una instalación nueva es la primera cuenta. El esquema no inserta ningún usuario, a propósito, para que no viaje ninguna credencial en el repositorio. Eso deja un círculo cerrado: el registro público solo crea clientes y trabajadores, y esta pantalla exige ya ser un superadministrador activo, así que recién instalado no hay nadie que pueda abrirla.

`backend/scripts/crear-superadministrador.cjs` rompe ese círculo una sola vez:

```
node scripts/crear-superadministrador.cjs --correo persona@dominio --nombre "Nombre Apellido"
```

La contraseña no se pasa por la línea de comandos, donde quedaría en el historial del shell y en la lista de procesos: la pide por teclado, sin mostrarla, y la hace repetir. No se imprime ni se escribe en ningún sitio. Si ya existe algún superadministrador no crea nada y lo dice, así que repetirlo por error no duplica cuentas.

En el despliegue de Azure el servidor está inyectado en la red virtual y no se alcanza desde fuera, de modo que el script se ejecuta desde el propio App Service, por SSH. La sección 8 de [Desplegar ArreglaloYA en Azure](DESPLIEGUE_AZURE.md) lo detalla.

## Funcionamiento

| Quién | Qué puede hacer |
|---|---|
| Superadministrador activo | Crear administradores y ver la lista |
| Administrador | Nada: la sección no aparece en su panel |
| Cliente o trabajador | Nada: la sección no aparece en su panel |
| Sin sesión | Nada |

El permiso se comprueba con `arreglalo.tiene_rol(actor, 'superadministrador')` **dentro de la misma transacción** que crea la cuenta, igual que el resto de lo que toca superadministración. Si el actor perdiera el rol justo en medio, la escritura no se queda a medias: sin permiso se deshace la transacción y no se escribe nada.

El alta inserta la identidad, la credencial, el perfil y el rol en una sola transacción. No pide dirección: un administrador no recibe visitas, a diferencia del trabajador. Si el código `administrador` no existiera en `arreglalo.rol`, el alta falla en lugar de dejar una cuenta sin permisos.

Las reglas de los datos son las mismas que usa el registro público. Una cuenta administrativa no debería poder nacer con datos más flojos que una de cliente.

| Dato | Regla |
|---|---|
| Nombre | Obligatorio, entre 2 y 100 caracteres, se recorta |
| Correo de acceso | Obligatorio, formato de correo, hasta 150 caracteres, se pasa a minúsculas |
| Contraseña | Obligatoria, entre 8 y 72 bytes. El límite alto es el de bcrypt: más allá, los caracteres sobrantes no cuentan y la contraseña sería más corta de lo que aparenta |
| Teléfono | Opcional. Si se escribe, de 6 a 20 dígitos, espacios, paréntesis, `+` o `-` |
| Correo de contacto | Opcional. Si se escribe, formato de correo, hasta 150 caracteres |

La contraseña se cifra con bcrypt y coste 12, el mismo del registro, y nunca vuelve en la respuesta, ni en claro ni cifrada.

## Contrato HTTP

Las dos operaciones requieren sesión activa. El servidor toma el actor de la sesión y rechaza las peticiones anónimas con 401, sin mirar el cuerpo.

| Método | Ruta | Respuesta |
|---|---|---|
| GET | /api/superadministracion/administradores | 200 con la lista (usuarioId, nombre, identificadorAcceso y creadoEn). 401 sin sesión, 403 sin el rol |
| POST | /api/superadministracion/administradores | 201 con el administrador creado. 400 con datos inválidos, 401 sin sesión, 403 sin el rol, 409 si el correo de acceso ya está en uso |

El 409 llega del propio PostgreSQL: la violación de unicidad de `identificador_acceso` se traduce a conflicto sin filtrar el detalle de la base al cliente. Cualquier otro fallo de la base no se disfraza de conflicto y sube tal cual.

## Prueba de aceptación

1. Con una base que ya tenga un superadministrador, iniciar Angular y NestJS. Entrar con esa cuenta y abrir **Superadministración > Administradores**.
2. Crear un administrador con un correo nuevo. Comprobar que aparece en la lista, con su fecha de alta, y que el formulario queda vacío.
3. Repetir el alta con el mismo correo. Debe responder que ya existe una cuenta con ese correo de acceso, sin crear nada.
4. Probar los límites: nombre de un carácter, correo sin arroba, contraseña de siete caracteres. Cada uno debe quedar rechazado con su mensaje.
5. Cerrar sesión y entrar como administrador. La sección no debe aparecer en el panel. Pedir la ruta a mano debe devolver 403.
6. Sin sesión, pedir las dos rutas. Deben devolver 401.
7. Entrar con el administrador recién creado y comprobar que alcanza el panel de Administración.
8. Desde `backend`, ejecutar `npm test`. Las pruebas de `alta-administrador.test.cjs` cubren la normalización del nombre y el correo, que la contraseña no viaja en claro al repositorio ni vuelve en la respuesta, el permiso denegado, las entradas inválidas, los campos opcionales y el conflicto por correo repetido.

La corrida del 15 de diciembre de 2026 dejó hechos los pasos 6 y 8, y el 5 solo en las pruebas del servicio. Los demás siguen pendientes; están anotados en la sección 11.6 del [registro de pruebas](registro-de-pruebas.md).
