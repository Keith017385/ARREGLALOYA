# ARREGLALOYA

Plataforma web de servicios para el hogar. Estructura: Angular 9 (frontend), NestJS 11 + TypeScript (backend) y PostgreSQL (base de datos).

## Clonar el proyecto

```bash
git clone https://github.com/Keith017385/ARREGLALOYA.git
cd ARREGLALOYA
```

La integración de los aportes de Keith para reserva, anticipo y cancelación ya está en `main` mediante el [PR #27](https://github.com/Keith017385/ARREGLALOYA/pull/27). Las ramas `feature/cu*` conservan el historial por caso de uso.

La migración `17_verificacion_perfil_y_soporte_cliente.sql` añade la aprobación administrativa del perfil antes de publicar trabajadores y el centro de quejas para clientes. Los datos actuales de trabajadores también quedan en revisión inicial.

## Preparar PostgreSQL

Para comprobar la migración 16, ejecuta [verificar_anticipo.sql](database/verificar_anticipo.sql)
con la conexión del backend. Las cuatro comprobaciones deben devolver `true`.
Si alguna falla, comprueba la base de destino, la migración y los permisos con su responsable.
La consulta solo lee metadatos. Para declarar un anticipo hace falta además que la
cuenta de transferencia esté completa; se carga desde la propia aplicación, en
Superadministración > Cuenta de transferencia. En pruebas utiliza datos ficticios.

### Instalación desde cero

Sobre un PostgreSQL vacío hacen falta **seis archivos, en este orden**:

```bash
createdb ARREGLALOYA
for f in 00_esquema_completo 09_documento_desembolso 10_historial_perfil \
         12_sesion_http 25_cuenta_transferencia_y_foto_perfil 30_catalogo_oficios; do
  psql -d ARREGLALOYA -v ON_ERROR_STOP=1 -f "database/$f.sql"
done
```

Con las variables `PG*` ya puestas en el entorno, `node backend/scripts/migrar.cjs`
ejecuta esos mismos seis archivos en el mismo orden.

[`00_esquema_completo.sql`](database/00_esquema_completo.sql) crea el esquema `arreglalo`
con 72 tablas e incluye las migraciones hasta la 24. Los cinco siguientes **no están
dentro de él**: `09` y `10` añaden sus tablas, `12` crea `arreglalo.sesion_http` —sin
ella nadie puede iniciar sesión—, `25` añade la cuenta de transferencia y la foto de
perfil, y `30` carga el catálogo de oficios, sin el cual el trabajador no puede declarar
su oficio ni el cliente tiene servicios que elegir.

La instalación completa deja 76 tablas, 8 vistas, 40 funciones y disparadores,
3 dominios de dinero, 133 claves foráneas y 107 restricciones CHECK. No lleva datos de
personas: ninguna cuenta, contraseña ni registro de prueba. Lo único que carga es el
catálogo de oficios, que es configuración.

[`probar-esquema.ps1`](database/probar-esquema.ps1) comprueba todo esto sobre una base
temporal que borra al terminar.

Después, otorga al usuario de la aplicación permisos de lectura y escritura sobre
las tablas y secuencias del esquema, sin permiso `CREATE`, y comprueba la conexión
con [`01_verificar_conexion.sql`](database/01_verificar_conexion.sql).

### Historial de migraciones

Los archivos numerados son el historial incremental del proyecto y **ya están
incluidos** en el esquema completo. Solo hacen falta para actualizar una base
anterior, en este orden:

- `03_discrepancia_pago_directo.sql`
- `05_resolucion_discrepancia_pago.sql`
- `06_auditoria_incidentes_sanciones.sql`
- `07_gestion_revision_asistencia.sql`
- `08_seleccion_trabajador.sql`
- `09_documento_desembolso.sql`
- `10_historial_perfil.sql`
- `11_historial_solicitud.sql`
- `12_sesion_http.sql`
- `13_apelacion_sancion.sql`
- `14_proceso_pago_anticipo.sql`
- `16_historial_anticipo_y_datos_del_comprobante.sql`
- `17_verificacion_perfil_y_soporte_cliente.sql`
- `19_cancelacion_anticipo_revision.sql` para E13. Requiere 14 y 16. La numeración reserva 18 para moderación. Revisar [instalación, permisos y prueba](docs/cancelacion-anticipo.md).
- `20_solicitudes_devolucion.sql`
- `21_notificaciones.sql` · [Notificaciones en tiempo real y prueba con dos sesiones](docs/notificaciones.md)
- `22_escala_calificacion_1_5.sql`
- `23_revision_postservicio.sql`
- `24_zona_habitual_cliente.sql`

La migración 23 permite solicitar una revisión nueva vinculada a una reserva ya
finalizada, dirigida al trabajador original. La nueva solicitud hereda ubicación
y zona, admite hasta tres fotos opcionales y muestra al trabajador el contexto del
servicio anterior y el contacto del cliente. La cotización propone el tipo de
revisión, el costo y el horario antes de la visita; al aceptarla se usa el flujo
existente de anticipo y comisión. La reserva original no cambia. Consulta el
[flujo de revisión postservicio](docs/revision-postservicio.md).

La migración 20 agrega «Mis devoluciones», la respuesta del trabajador y el historial. El plazo de respuesta es de tres días hábiles; al vencer, se registra «sin respuesta», pero Administración debe fundamentar la decisión con la evidencia disponible. Una devolución aprobada no se marca como ejecutada sin comprobante. La migración 18 queda reservada para moderación de opiniones y la 19 implementa E13.

En desarrollo local, las sesiones se guardan en memoria y se reinician al detener el backend. En producción, aplica `12_sesion_http.sql` antes de iniciar el servicio y otorga al usuario del backend permisos sobre esa tabla; configura un `SESSION_SECRET` aleatorio de al menos 32 caracteres. En una base compartida, el propietario debe aplicar solo las migraciones pendientes y otorgar los permisos de acceso correspondientes. Las zonas se cargan por entorno y deben existir para publicar solicitudes. Las cuentas nuevas reciben el rol cliente; la administración de la base debe asignar los demás roles.

Para habilitar el pago manual del anticipo, un superadministrador carga banco, titular y número de cuenta en Superadministración > Cuenta de transferencia (migración 25). Puede subir además un QR, que es opcional: sin imagen cargada la pantalla de pago queda igual que siempre, y con ella aparece como otra forma de pagar el mismo importe. Mientras falte alguno de los tres datos, la pantalla muestra el seguimiento pero bloquea el reporte de pago y advierte al cliente que no transfiera todavía. Administración debe verificar el abono real antes de acreditar el movimiento. Esta versión no procesa cobros automáticamente.

## Ejecutar el backend

Requiere Node.js 20 o superior (se recomienda Node 24.18.0) y acceso a la base PostgreSQL del equipo. Los scripts `npm run build`, `npm test`, `npm start` y `npm run clean` detectan automáticamente una instalación de Node 20 o superior en ubicaciones comunes de NVM para Windows o en `C:\Program Files\nodejs`; no hace falta cambiar el `PATH` en cada terminal. Node 24 debe estar instalado en el equipo. Para instalar dependencias (`npm ci`), usa npm 9 o superior, incluido con Node 24, porque el `package-lock.json` del backend usa formato v3.

```bash
cd backend
cp .env.example .env
# Editar .env con credenciales propias y conexión PostgreSQL válida.
npm ci
npm run build
npm test
npm start
```

API local: `http://127.0.0.1:3000/api/`.

**Nunca subir `.env` ni contraseñas al repositorio.** El acceso a una base compartida puede requerir conexión privada/VPN. Para una base nueva use `database/00_esquema_completo.sql`; los archivos numerados son migraciones incrementales que ya están incluidas en él, así que revise las dependencias antes de aplicarlos a una base existente.

## Ejecutar el frontend

Usa Node.js 14 para Angular 9, como en CI. El comando directo de abajo evita la opción de OpenSSL que el script `npm start` incluye para versiones más nuevas de Node. Mantén este entorno local separado del Node.js 22 del backend.

```bash
cd frontend
npm ci
npm run build
node ./node_modules/@angular/cli/bin/ng serve --host 127.0.0.1 --port 4200 --proxy-config proxy.conf.json
```

Abrir `http://127.0.0.1:4200/`. El proxy `frontend/proxy.conf.json` reenvía las solicitudes `/api` al backend local. Ejecutar frontend y backend en dos terminales.

## Casos de uso incorporados

- CU-01 a CU-05: cuenta y perfil, solicitud, selección directa, decisión sobre cotizaciones y registro del anticipo pendiente.
- CU-06 a CU-11: cambio de precio, inicio y finalización, pago final, calificación, reclamo y asistencia.
- CU-12 a CU-17: perfil y documentos del trabajador, ofertas y visitas, cancelación del trabajador, revisión de documentos y reclamos.
- CU-18 a CU-25: discrepancias, sanciones, escalamiento de asistencia, cancelación del cliente, solicitud y aprobación de desembolso, suspensión y respuesta a opiniones.
- Revisión administrativa de perfiles de trabajadores y atención de quejas de clientes.

El menú **Mi cuenta** muestra las opciones según los roles de la sesión. Los perfiles seleccionables en CU-03 requieren coincidencia con la zona y todas las categorías de la solicitud y aprobación vigente de carnet y certificado.

Usa el menú **Mi cuenta** para navegar en la plataforma. Los siguientes parámetros son accesos técnicos para validar casos de uso con una sesión autorizada:
- `?modificarReserva=5` (CU-06)
- `?finalizarReserva=5&rol=trabajador` o `?finalizarReserva=5&rol=cliente` (CU-07)
- `?reserva=5` (CU-08)
- `?calificarReserva=5` (CU-09)
- `?reclamoReserva=5` (CU-10)
- `?asistenciaReserva=5` (CU-11)
- `?revisionPagos=1` (CU-18)
- `?incidentes=1` (CU-19)
- `?revisionesAsistencia=1` o `?candidatosAsistencia=1` (CU-20)
- `?cancelarReserva=5` o `?avisosCancelacion=1` (CU-21)
- `?opinionCalificacion=5` (CU-25)

Los ID anteriores son **ejemplos de navegación**, no registros existentes. Los roles en parámetros solo controlan la presentación; las operaciones deben autorizarse en el servidor.

## Validación automática

GitHub Actions ejecuta `npm test` en `backend` (compilación TypeScript y pruebas Node) y `npm run build` en `frontend`. Ver pestaña *Actions* para resultados actualizados. Para comprobar la presentación de Mis solicitudes y distinguir verificación técnica de funcionalidad disponible, consulta [Revisión de presentación y validación](docs/REVISION_PRESENTACION.md).

## Limitaciones conocidas

- **Cobro del anticipo (CU-05).** Se habilita el reporte de una transferencia manual y su verificación administrativa. La acreditación concilia el movimiento y confirma la reserva en PostgreSQL; no hay una pasarela bancaria automática.
- **Casos escalados (CU-20).** La implementación cubre revisiones de asistencia. Los demás tipos de escalamiento y sus reglas administrativas quedan pendientes.
- **Documentación.** CU-13 registra una referencia al documento y CU-16 registra la decisión. Los criterios definitivos de aprobación y subsanación quedan sujetos a la definición del equipo.
- **Integración.** La suite de CI comprueba compilación y pruebas unitarias. Las operaciones con datos requieren un entorno PostgreSQL con el esquema y las migraciones anteriores.

## Próximos cambios para la entrega final

Seguimiento del 4 de diciembre de 2026 a cargo de [Keith Melani Calle Rivera (@Keith017385)](https://github.com/Keith017385).

- Integrar la cancelación de reservas con anticipo declarado y sin acreditar junto con la migración `15_cancelacion_con_anticipo_declarado.sql`. Ambos cambios se verificaron en una copia local.
- Repetir las pruebas en la rama de integración. Comprobar que la declaración salga de la bandeja de Administración, que la acreditación tardía devuelva HTTP 409 y que un movimiento bancario incierto siga sujeto a conciliación.
- Verificar los recorridos de cancelación, desembolsos y pago final desde Angular. Adjuntar evidencia y vincular cada cambio con su commit o pull request.

## Arquitectura

**¿Por qué aparecen `src` y `dist` y cómo se comparte PostgreSQL?** Consulta [Estructura sencilla para la defensa](docs/ESTRUCTURA_SENCILLA.md).

Para revisar la propuesta de refactorización SOLID sin afectar `main`, abrir la rama [refactor/solid-db-unica](https://github.com/Keith017385/ARREGLALOYA/tree/refactor/solid-db-unica) y leer [la guía para la defensa](docs/GUIA_DEFENSA_SOLID.md) en dicha rama.


Consultar [docs/architecture.md](docs/architecture.md), [docs/REQUERIMIENTO_SOLICITUDES.md](docs/REQUERIMIENTO_SOLICITUDES.md) y `specs/`.

Existe una rama de respaldo de `main` anterior a esta integración: `backup/main-pre-integracion-2026-11-23`.

### Descuento por fidelidad

Aplica `database/31_descuento_fidelidad.sql` después de instalar el esquema o sobre
una base existente del proyecto. El usuario de migraciones debe poder modificar
`arreglalo.reserva` y reemplazar `arreglalo.precio_reserva`. La instalación inicial
con `backend/scripts/migrar.cjs` incluye este archivo.

En una base local de ensayo, `database/verificar_descuento_fidelidad.sql` comprueba
el umbral, el redondeo y el precio de la reserva. Usa datos ficticios dentro de
una transacción que se revierte al terminar.
