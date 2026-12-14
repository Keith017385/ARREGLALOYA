'use strict';

/**
 * Un corredor de pruebas minimo.
 *
 * El frontend corre sobre Node 14 por culpa de Angular 9, y `node --test` no
 * llego hasta Node 18. Antes que atar las pruebas a una version de Node que
 * aqui no hay, o arrastrar Karma y un Chrome headless para probar codigo que
 * no toca el navegador, basta con esto: cuenta, informa y sale con error si
 * algo falla, que es todo lo que un servidor de integracion necesita.
 */
const casos = [];
let fallos = 0;

function prueba(nombre, cuerpo) {
  casos.push({ nombre, cuerpo });
}

function correr() {
  for (const caso of casos) {
    try {
      caso.cuerpo();
      console.log('  \u2714 ' + caso.nombre);
    } catch (error) {
      fallos++;
      console.log('  \u2718 ' + caso.nombre);
      console.log('      ' + (error && error.message ? error.message : error));
    }
  }
  console.log('');
  console.log('  ' + (casos.length - fallos) + '/' + casos.length + ' pruebas pasan');
  if (fallos > 0) { process.exitCode = 1; }
}

module.exports = { prueba, correr };
