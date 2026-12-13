# Capturas de pantalla de la sección 11

Las 25 capturas de esta carpeta se tomaron de la aplicación en ejecución, no
son maquetas. Se generan con un guion, de modo que cualquiera del grupo puede
repetirlas y obtener lo mismo.

## Cómo se tomaron

Chrome en modo headless, conducido por el protocolo DevTools. Para cada rol se
abre una sesión real contra el backend, se instala la cookie `arreglalo.sid` en
el navegador y se recorre la aplicación. Antes de cada disparo el guion espera
a que la vista deje de mostrar «Procesando…».

| | |
| :- | :- |
| Ancho | 1600 px; 1920 px en los paneles de administración, que tienen más opciones de menú |
| Densidad | 2x |
| Vista móvil | 390 px, para la figura 6 |
| Cuentas | las cuatro de prueba de la sección 13.6 del documento técnico, una por rol |

## Repetirlas

Con el backend en el puerto 3000 y el frontend en el 4200. La clave de las
cuentas de prueba se pasa por el entorno y **no** está en el repositorio:

```bash
PRUEBA_CLAVE=... node docs/capturas/herramienta/sacar-capturas.cjs docs/capturas
```

## Sobre los datos que aparecen

Las cuentas y los registros son ficticios y se crearon para probar cada flujo.
Sus correos usan los dominios reservados `.test` y `.invalid`, que no pueden
corresponder a personas reales.
