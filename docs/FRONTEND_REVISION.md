# Revisión del frontend | 10 de diciembre de 2026

La rama parte de la [revisión de presentación](https://github.com/Keith017385/ARREGLALOYA/commit/57b58bc9cd02265bc3e2ad30a7a18570940d4fd3). No se agregan estados de negocio ni se cambian roles, contratos de la API, montos, permisos o migraciones.

## Decisiones

- **Portada:** empieza con una búsqueda conectada al catálogo y una lista de categorías de la API. La guía breve queda después de las categorías. Las referencias visuales de Keith se adaptaron con un fondo oscuro, un acento violeta y una llave vectorial original. No se reutilizan imágenes, textos ni marcas de las referencias.
- **Catálogo:** búsqueda y filtros identificables, con selección explícita, carga, error recuperable y estado sin coincidencias.
- **Accesibilidad:** salto al contenido, menú móvil con estado anunciado y retorno de foco al cerrarlo con Escape. Los controles revisados no dependen solo del color.
- **Carga inicial:** la portada no carga fotografías promocionales; la ilustración es un SVG local. No se ha medido su tiempo de carga en condiciones reales.

- **Vista móvil y coherencia:** la llave ocupa un detalle lateral para mantener el buscador y el directorio cerca del inicio. El botón Entrar queda a la vista, el menú marca la pantalla activa y los controles principales tienen objetivos táctiles de 44 px. Las pantallas internas y ventanas usan la misma barra violeta y marcas inspiradas en una cinta métrica, con fondos claros en las áreas de trabajo para conservar la legibilidad.

## Validación de la rama y siguiente paso

| Flujo | Evidencia esperada |
| --- | --- |
| Portada y catálogo | Revisar a 320, 360, 768 y 1366 px: buscador visible, filtros accionables y sin desplazamiento horizontal. Probar búsqueda con y sin resultados. |
| Ventanas y roles | Abrir acceso y registro; navegar como cliente, trabajador, administrador y superadministrador. Verificar que título, menú y acciones permanezcan visibles. |
| Menú móvil | Tab llega al control; Enter abre; Escape cierra y devuelve el foco al botón. El enlace inicial permite saltar directamente al contenido. |
| Anticipo | Declarar no significa acreditar. Ante un envío incierto, consultar el estado antes de permitir un nuevo envío; registrar las peticiones que se producen. |
| Cancelación | Volver no modifica la reserva. Confirmar cambia el estado e historial solo tras la respuesta del sistema. Verificar con teclado y datos ficticios. |

La compilación AOT de Angular y las pruebas del frontend se ejecutan antes de publicar. El recorrido de navegador usa una API local controlada que permite comprobar el envío incierto, la consulta posterior y los estados sin atribuirlos a una base real.

La revisión consultiva de Claude/frontend-design se usó para priorizar jerarquía móvil, estados y foco. Se conserva la pila actual. Separar el módulo de solicitudes y medir rendimiento con datos y usuarios concurrentes son pasos posteriores, no resultados de esta rama.

Antes de fusionar para la defensa, repetir el recorrido con Angular, NestJS y PostgreSQL sobre la misma versión y guardar el resultado en la matriz de trazabilidad. La revisión de UI no sustituye una validación integral.
