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

## 2. La base de datos

Crear un **Azure Database for PostgreSQL – Flexible Server**. En *Networking*,
permitir el acceso de los servicios de Azure, o el App Service no podrá
conectarse.

Luego crear la base (por ejemplo `arreglalo`) y ejecutar, **en este orden**:

| Orden | Archivo |
| :-- | :-- |
| 1 | `database/00_esquema_completo.sql` |
| 2 | `database/09_documento_desembolso.sql` |
| 3 | `database/10_historial_perfil.sql` |
| 4 | `database/12_sesion_http.sql` |
| 5 | `database/25_cuenta_transferencia_y_foto_perfil.sql` |

Los cuatro últimos **no están dentro de `00`**, aunque su cabecera antigua
daba a entender que sí. Se comprobó migración por migración. El que más duele
olvidar es `12`: en producción las sesiones se guardan en
`arreglalo.sesion_http` y el almacén **no crea esa tabla solo**, así que sin
ella nadie puede iniciar sesión.

**`02_datos_opcionales_solo_pruebas.sql` no se ejecuta.** Son datos de
demostración y no van en producción.

El usuario de la aplicación necesita `SELECT`, `INSERT`, `UPDATE` y `DELETE`
sobre el esquema `arreglalo`. No necesita crear tablas.

## 3. El App Service

Crear un **App Service** Linux con **Node 22 LTS**.

**Apunta el nombre que le pongas.** Tiene que coincidir con lo que busca el
workflow, y el nombre se elige aquí, en este paso. Si no es exactamente
`arreglaloya`, hay que decírselo en el paso 5 — no hace falta tocar ningún
archivo.

En *Configuration > General settings*, poner como **Startup Command**:

```
node dist/main.js
```

## 4. Las variables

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

## 5. El secreto de GitHub

En el portal, en el App Service: *Overview > Download publish profile*. Se
descarga un `.PublishSettings`.

En GitHub: *Settings > Secrets and variables > Actions > New repository
secret*, con nombre **`AZURE_WEBAPP_PUBLISH_PROFILE`**, y como valor el
contenido completo del archivo.

Ese archivo lleva credenciales: **no se guarda en el repositorio**. Una vez
pegado en GitHub, se borra del disco.

Y si el App Service **no** se llama `arreglaloya`, hay que decirlo. En la
misma pantalla, pestaña **Variables > New repository variable**, con nombre
`AZURE_WEBAPP_NAME` y como valor el nombre real. El workflow la usa si está y
si no cae en `arreglaloya`.

Va como variable y no como secreto porque el nombre sale en la URL del sitio:
no hay nada que esconder. Y va ahí y no dentro del workflow para que
cambiarlo no obligue a tocar un archivo, abrir otra rama y fusionar de nuevo.

## 6. Desplegar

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

## 7. Comprobar que quedó bien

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

## 8. Si algo falla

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
