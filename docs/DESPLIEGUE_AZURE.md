# Desplegar ArreglaloYA en Azure

Esta guía deja el sistema funcionando en Azure. Se sigue una vez de arriba
abajo; después, cada despliegue es solo el paso 6.

**Ninguna contraseña, token ni cadena de conexión se escribe en el
repositorio.** Todo lo secreto vive en dos sitios: los *App Settings* del App
Service y los *Secrets* de GitHub. Si alguna vez una credencial acaba en un
archivo del repositorio, hay que cambiarla, no solo borrarla: queda en el
historial de Git.

## 1. La forma del despliegue

Un solo App Service sirve las dos cosas:

```
   navegador
      |
      v
  App Service (Linux, Node 22)
      |
      +--  /api/...   ->  NestJS
      +--  lo demás   ->  el Angular compilado, desde web/
      |
      v
  Azure Database for PostgreSQL
```

Van juntos a propósito, no por ahorrar. El frontend llama a rutas `/api`
relativas y la cookie de sesión es `sameSite: lax`: servidos desde dominios
distintos, el navegador no mandaría la cookie y la sesión no duraría ni una
petición.

## 2. Quién puede qué

Son tres cosas distintas y conviene no mezclarlas: quién usa el sitio, quién
administra Azure y quién despliega.

### Quién usa el sitio

**Cualquiera con el enlace.** Sin cuenta se puede ver el catálogo de
trabajadores, las categorías, la reputación de un trabajador y las zonas. Para
todo lo demás hace falta iniciar sesión.

Eso no es una promesa: de **139 endpoints, 72 escriben datos y 71 exigen
sesión**. El único que escribe sin sesión es el registro, y es a propósito.

Cliente y trabajador se crean su cuenta solos. **Administrador no**: ese rol lo
da superadministración, y el registro lo rechaza aunque se lo pidan a mano. Un
trabajador recién registrado tampoco puede trabajar todavía: hasta que
administración apruebe su perfil, la base lo deja fuera. Lo comprueba
PostgreSQL con `trabajador_habilitado()`, no el navegador, así que no se salta
tocando la página.

Los endpoints de administración comprueban `es_administrador()` o
`tiene_rol(...)` contra la base. Un cliente con sesión iniciada no entra ahí.

### Quién administra Azure

**Solo el grupo.** En el portal, sobre el **grupo de recursos** (no sobre la
suscripción), *Access control (IAM) > Add role assignment*, rol
**Contributor**, y añadir ahí a las tres cuentas del grupo.

Va sobre el grupo de recursos a propósito: así el permiso alcanza al sitio y a
la base y a nada más. Nadie más necesita entrar al portal — para usar la app
basta el enlace.

| Quién | Qué tiene |
| :-- | :-- |
| El grupo (3 personas) | Contributor en el grupo de recursos |
| El docente y cualquier visitante | El enlace del sitio. Nada en el portal |

### Quién despliega

El despliegue solo se lanza desde la pestaña Actions del repositorio, y eso
**ya está limitado a quien tenga permiso de escritura** en el repositorio: el
grupo. Un visitante no puede lanzarlo aunque vea el código.

La entrada en Azure va por **identidad federada**, no por contraseña ni por
perfil de publicación: no hay ninguna credencial guardada que robar ni que
rotar. GitHub pide un testigo de corta vida en cada ejecución y Azure lo acepta
solo si viene de la rama `main` de este repositorio.

## 3. La base de datos

Crear un **Azure Database for PostgreSQL – Flexible Server**.

La red se elige **al crear el servidor y no se puede cambiar después**, así que
conviene pensarla ahora. Hay dos caminos:

**Acceso privado (VNet).** El servidor no tiene dirección pública: solo se
llega desde la red virtual. El App Service se integra en esa misma red y es el
único que lo alcanza. Es lo correcto y lo que de verdad cumple «PostgreSQL
privado». Pide un plan de App Service que permita integración con VNet — los
planes Free y Shared **no** la permiten, hace falta Basic B1 o superior.

**Acceso público con cortafuegos.** El servidor tiene dirección pública pero
solo acepta las IP que se listen. Hay que:

- dejar **apagada** la opción *Allow public access from any Azure service*, y
- añadir una regla por cada **Outbound IP address** del App Service, que salen
  en su hoja de *Networking*.

Esto no es tan fuerte como la VNet: las IP de salida del App Service son
compartidas y pueden cambiar si se cambia de plan o se escala, y entonces hay
que actualizar las reglas. Pero sirve, y funciona en los planes gratuitos.

Lo que **no** hay que hacer es dejar encendido *Allow public access from any
Azure service*. Suena a que abre el paso «a tus servicios», y lo que hace es
abrirlo a cualquier servicio alojado en Azure, de cualquier cliente de Azure.
No es acceso privado.

Luego crear la base (por ejemplo `arreglalo`) y ejecutar, **en este orden**:

| Orden | Archivo |
| :-- | :-- |
| 1 | `database/00_esquema_completo.sql` |
| 2 | `database/09_documento_desembolso.sql` |
| 3 | `database/10_historial_perfil.sql` |
| 4 | `database/12_sesion_http.sql` |
| 5 | `database/25_cuenta_transferencia_y_foto_perfil.sql` |
| 6 | `database/30_catalogo_oficios.sql` |

Los cinco últimos **no están dentro de `00`**, aunque su cabecera antigua
daba a entender que sí. Se comprobó migración por migración. El que más duele
olvidar es `12`: en producción las sesiones se guardan en
`arreglalo.sesion_http` y el almacén **no crea esa tabla solo**, así que sin
ella nadie puede iniciar sesión. El `30` carga el catálogo de oficios: sin él
`arreglalo.categoria` queda vacía, el trabajador no puede declarar su oficio y
el cliente no tiene ningún servicio que elegir, porque la aplicación solo lee
ese catálogo y no tiene pantalla para crearlo.

`backend/scripts/migrar.cjs` ejecuta los seis en este orden. La instalación
completa deja 76 tablas, 8 vistas, 40 funciones, 133 claves foráneas y 107
restricciones CHECK; `database/probar-esquema.ps1` lo comprueba sobre una base
temporal.

**`02_datos_opcionales_solo_pruebas.sql` no se ejecuta.** Son datos de
demostración y no van en producción.

El usuario de la aplicación necesita `SELECT`, `INSERT`, `UPDATE` y `DELETE`
sobre el esquema `arreglalo`. No necesita crear tablas.

## 4. El App Service

Crear un **App Service** Linux con **Node 22 LTS**.

**Apunta el nombre que le pongas.** Tiene que coincidir con lo que busca el
workflow, y el nombre se elige aquí, en este paso. Si no es exactamente
`arreglaloya`, hay que decírselo en el paso 6 — no hace falta tocar ningún
archivo.

En *Configuration > General settings*, poner como **Startup Command**:

```
node dist/main.js
```

Y en esa misma hoja, tres interruptores que importan:

| Ajuste | Valor | Por qué |
| :-- | :-- | :-- |
| HTTPS Only | **On** | Sin esto el sitio responde también por `http`, y por ahí la cookie de sesión no viaja: la sesión se perdería al recargar. |
| Minimum Inbound TLS Version | **1.2** | Las versiones viejas de TLS están rotas. |
| FTP state | **Disabled** | No se usa, y es una puerta con contraseña que nadie vigila. |

### Lo que ya trae resuelto el código

No hay que configurarlo, pero conviene saberlo para la defensa:

- **La cookie de sesión** es `httpOnly` (no la lee JavaScript, así que un XSS
  no se la lleva), `sameSite: lax` (no viaja desde otro sitio, lo que corta el
  CSRF) y `secure` en producción (solo por HTTPS). Dura 8 horas.
- **La sesión se regenera al entrar**, que es lo que evita la fijación de
  sesión: un identificador preparado de antemano por un atacante deja de valer
  en cuanto la víctima inicia sesión.
- **Las sesiones se guardan en PostgreSQL**, no en memoria. Si no fuera así,
  cada reinicio del App Service dejaría fuera a todos.
- **Las contraseñas** se guardan con bcrypt, nunca en claro.
- La API manda `X-Content-Type-Options`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer` y `Cross-Origin-Opener-Policy`, y oculta
  `x-powered-by`.

## 5. Las variables

En *Configuration > Application settings*, una por una. La columna de la
derecha dice de dónde sale el valor; aquí no se escribe ninguno.

| Variable | Valor |
| :-- | :-- |
| `NODE_ENV` | `production` |
| `PGHOST` | el host del servidor PostgreSQL |
| `PGPORT` | `5432` |
| `PGDATABASE` | el nombre de la base |
| `PGUSER` | el usuario de la aplicación |
| `PGPASSWORD` | su contraseña |
| `PGSSLMODE` | `require` |
| `SESSION_SECRET` | ver abajo |
| `FRONTEND_DIST` | `/home/site/wwwroot/web` |
| `SCM_DO_BUILD_DURING_DEPLOYMENT` | `false` |

`PORT` no se pone: lo asigna la plataforma y la API lo lee.

`SCM_DO_BUILD_DURING_DEPLOYMENT` va en `false` porque el paquete ya llega
compilado y con sus dependencias; si Azure volviera a construirlo, tardaría
más y podría instalar otra cosa.

**`SESSION_SECRET`** tiene que ser aleatorio y de 32 caracteres o más. La API
no arranca si falta o si es corto. Se genera así y se pega directo en Azure,
sin pasar por ningún archivo:

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
```

Si se cambia, todas las sesiones abiertas se cierran. No es grave, pero no
conviene hacerlo en mitad de una demostración.

## 6. La identidad de GitHub

Al principio esto era un perfil de publicación guardado como secreto. Dejó de
funcionar: Azure tiene **desactivada la publicación básica** en esta
suscripción, `scm` y `ftp` con `allow` en `false`, y sin ella el perfil
devuelve **401**. Reactivarla seria debilitar una protección, así que la
entrada pasó a identidad federada, que además no guarda ninguna credencial.

Se monta una vez, con la CLI:

```bash
# 1. Registro de aplicación y su principal de servicio
az ad app create --display-name "arreglaloya-despliegue-github" \
  --sign-in-audience AzureADMyOrg
az ad sp create --id <appId>

# 2. Credencial federada atada a la rama main de este repositorio
#    subject: repo:Keith017385/ARREGLALOYA:ref:refs/heads/main
#    issuer:  https://token.actions.githubusercontent.com
#    audience: api://AzureADTokenExchange
az ad app federated-credential create --id <appId> --parameters credencial.json

# 3. Permiso minimo: solo sobre esta aplicacion, no sobre la suscripcion
az role assignment create --assignee-object-id <objectId del sp> \
  --assignee-principal-type ServicePrincipal \
  --role "Website Contributor" \
  --scope "<id del App Service>"
```

En GitHub, *Settings > Secrets and variables > Actions*, tres secretos con los
identificadores: **`AZURE_CLIENT_ID`**, **`AZURE_TENANT_ID`** y
**`AZURE_SUBSCRIPTION_ID`**. No son secretos de verdad —salen en el portal—,
pero van ahí por convención y para no ensuciar el registro del flujo.

El flujo necesita además el permiso `id-token: write`, que es lo que le deja
pedir el testigo. Sin eso, `azure/login` falla antes de intentar nada.

Y si el App Service **no** se llama `arreglaloya`, hay que decirlo. En la
misma pantalla, pestaña **Variables > New repository variable**, con nombre
`AZURE_WEBAPP_NAME` y como valor el nombre real. El workflow la usa si está y
si no cae en `arreglaloya`.

Va como variable y no como secreto porque el nombre sale en la URL del sitio:
no hay nada que esconder. Y va ahí y no dentro del workflow para que
cambiarlo no obligue a tocar un archivo, abrir otra rama y fusionar de nuevo.

## 7. Desplegar

El workflow `.github/workflows/azure.yml` se dispara **a mano**, desde la
pestaña **Actions > Desplegar en Azure > Run workflow**.

Va a mano a propósito: mientras Azure no exista y el secreto no esté cargado,
un disparo automático solo dejaría un fallo en rojo que no dice nada. Cuando
el primer despliegue salga bien, se descomentan estas dos líneas del archivo
y a partir de ahí cada cambio en `main` sube solo:

```yaml
  # push:
  #   branches: [main]
```

Lo que hace, en orden: compila Angular optimizado con Node 14, instala y
**prueba** la API con Node 22, la compila, quita las dependencias de
desarrollo, arma el paquete con el frontend dentro y lo publica.

Si las pruebas fallan, no despliega. Mejor el sitio viejo en pie que uno
nuevo roto.

## 8. La primera cuenta administrativa

Una base recién instalada no tiene ninguna cuenta: el esquema no inserta
usuarios, a propósito, para que no viaje ninguna credencial en el repositorio.

Eso deja un círculo cerrado. El registro público solo da de alta clientes y
trabajadores, y la pantalla de alta de administradores exige ya ser un
superadministrador activo. Así que, recién desplegado, se puede entrar como
cliente y como trabajador, pero los paneles de Administración y de
Superadministración no se alcanzan: no hay nadie que pueda abrirlos.

`crear-superadministrador.cjs` rompe ese círculo una sola vez. Se ejecuta desde
el propio App Service, porque el servidor está en la red virtual y no se alcanza
desde fuera.

En el portal de Azure, en la aplicación, **Development Tools > SSH**, y ahí:

```
cd /home/site/wwwroot
node scripts/crear-superadministrador.cjs --correo tu.correo@ucb.edu.bo --nombre "Tu Nombre"
```

Pide la contraseña y la repite para confirmarla. **No se ve al teclear y no se
pasa por la línea de comandos**, para que no quede en el historial del shell ni
en la lista de procesos. Tampoco se imprime después.

El script es prudente: si ya existe algún superadministrador no crea nada y lo
dice, así que repetirlo por error no duplica cuentas.

Hecho eso, el círculo queda roto para siempre. Los administradores se crean
desde **Superadministración > Administradores**, sin volver a tocar la consola.

## 9. Comprobar que quedó bien

Con `<sitio>` la URL del App Service:

- `https://<sitio>/` muestra el inicio de ArreglaloYA.
- `https://<sitio>/api/categorias` devuelve una lista en JSON.
- Recargar con F5 estando dentro de una pantalla no da 404: cualquier ruta que
  no sea de la API devuelve el `index.html` y lo resuelve Angular.
- Iniciar sesión y recargar: si la sesión se mantiene, la cookie y la tabla
  `sesion_http` están bien.

Ese último es el que de verdad prueba el despliegue. Si la sesión se pierde al
recargar, mirar en este orden: que `12_sesion_http.sql` se ejecutó, que
`NODE_ENV` vale `production` y que se entra por `https` y no por `http`.

## 10. Si algo falla

| Lo que se ve | Lo que suele ser |
| :-- | :-- |
| El sitio no responde o da 503 | Mirar *Log stream*. Casi siempre falta una variable: la API no arranca sin `SESSION_SECRET`, y lo dice. |
| La página carga pero todo da error | La API no llega a PostgreSQL. Revisar `PGSSLMODE=require` y que el firewall deje pasar a los servicios de Azure. |
| Entra la sesión pero se pierde al recargar | Falta `arreglalo.sesion_http`, o `NODE_ENV` no es `production`. |
| 404 al recargar dentro de una pantalla | `FRONTEND_DIST` mal puesta. Tiene que ser `/home/site/wwwroot/web`. |
| El sitio tarda mucho la primera vez | Normal tras un despliegue o si el plan deja dormir la app. La segunda carga va rápido. |

## Lo que queda pendiente

El build de Angular optimizado baja de 5,17 MB a algo más de 1 MB, que es lo
que más se nota por internet. Aun así sigue siendo un solo paquete: no hay
carga diferida por pantallas. Si alguna vez molesta la primera carga, ese es
el siguiente paso, y no es urgente.
