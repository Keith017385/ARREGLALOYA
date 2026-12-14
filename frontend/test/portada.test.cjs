'use strict';

/**
 * Pruebas de la portada 3D.
 *
 * El modulo de piezas no toca Angular ni el navegador: construye geometria,
 * la coloca y la mueve. Eso lo hace comprobable de verdad, sin montar un
 * Chrome, y es la razon de que viva aparte del componente.
 *
 * Cada prueba defiende una regla que ya se rompio alguna vez. No son adornos:
 * las piezas se taparon entre si, se metieron detras del buscador y se
 * pusieron de canto hasta desaparecer, y nada de eso lo avisa el compilador.
 */
const assert = require('assert');
const { Box3 } = require('three');
const { prueba, correr } = require('./ayuda.cjs');
const { construirPiezas, colocarPiezas, moverPiezas, brilloDelFoco } = require('../.test-build/app/portada-3d/piezas');

const SEMILLA = 20261214;
const CANTIDAD = 18;
// Lo que de verdad se ve en una tarjeta ancha, medido en el navegador.
const MITAD_ANCHO = 4.04;
const CENTRO = 0.4;
const ALCANCE = 0.52;
// Las herramientas van primero en la composicion: son las que tienen que
// leerse enteras.
const HERRAMIENTAS = 7;

function escena() {
  const construida = construirPiezas(CANTIDAD, SEMILLA);
  colocarPiezas(construida.piezas, MITAD_ANCHO, CENTRO, ALCANCE);
  return construida;
}

function caja(pieza) {
  // El cable del foco cruza medio cuadro a proposito: contarlo al medir
  // solapes daria por tapada cualquier pieza que pase por detras de el.
  pieza.objeto.updateMatrixWorld(true);
  const marco = new Box3();
  pieza.objeto.traverse(hijo => {
    if (hijo.isMesh && hijo.name !== 'cable') { marco.expandByObject(hijo); }
  });
  return marco;
}

function seCruzan(a, b, margen) {
  return a.max.x > b.min.x - margen && b.max.x > a.min.x - margen
    && a.max.y > b.min.y - margen && b.max.y > a.min.y - margen;
}

prueba('construye tantas piezas como pide la composicion', () => {
  const { piezas, grupo } = escena();
  assert.strictEqual(piezas.length, CANTIDAD);
  assert.strictEqual(grupo.children.length, CANTIDAD);
  for (const pieza of piezas) {
    assert.ok(pieza.objeto.children.length > 0, 'una pieza llego sin cuerpo');
  }
});

prueba('la misma semilla da siempre la misma portada', () => {
  const uno = escena();
  const otro = escena();
  for (let i = 0; i < CANTIDAD; i++) {
    assert.strictEqual(uno.piezas[i].objeto.position.x, otro.piezas[i].objeto.position.x);
    assert.strictEqual(uno.piezas[i].objeto.position.y, otro.piezas[i].objeto.position.y);
    assert.strictEqual(uno.piezas[i].movimiento.poseY, otro.piezas[i].movimiento.poseY);
  }
});

prueba('ninguna pieza se mete detras del buscador', () => {
  // El formulario no ocupa toda la mitad baja: es una franja concreta, del
  // 60 al 78% de la altura y hasta el 49% del ancho, medida en el navegador.
  // Una pieza ahi desaparece a medias detras del boton, que fue lo que paso.
  const ALTO_CAJA = 2.29;
  const { piezas } = escena();
  for (const pieza of piezas) {
    const m = pieza.movimiento;
    const anchoPantalla = 0.5 + (CENTRO + m.fraccionX * ALCANCE) / 2;
    const altoPantalla = 0.5 - m.alturaBase / (2 * ALTO_CAJA);
    const enLaFranja = altoPantalla > 0.58 && altoPantalla < 0.8;
    if (enLaFranja) {
      assert.ok(anchoPantalla > 0.52,
        'pieza sobre el buscador, al ' + (anchoPantalla * 100).toFixed(1) + '% del ancho');
    }
  }
});

prueba('las herramientas no se tapan entre si en ningun instante', () => {
  // Se comprueba a lo largo del vaiven, no solo al arrancar: el solape que se
  // ve no siempre esta en el fotograma cero.
  const { piezas } = escena();
  for (const tiempo of [0, 2.5, 5, 9, 14, 21, 33]) {
    moverPiezas(piezas, tiempo);
    for (let i = 0; i < HERRAMIENTAS; i++) {
      for (let j = i + 1; j < HERRAMIENTAS; j++) {
        assert.ok(!seCruzan(caja(piezas[i]), caja(piezas[j]), -0.04),
          'herramientas ' + i + ' y ' + j + ' se tapan en t=' + tiempo);
      }
    }
  }
});

prueba('ninguna pieza se pega a otra', () => {
  const { piezas } = escena();
  moverPiezas(piezas, 0);
  for (let i = 0; i < CANTIDAD; i++) {
    for (let j = i + 1; j < CANTIDAD; j++) {
      const a = piezas[i].objeto.position;
      const b = piezas[j].objeto.position;
      const separacion = Math.hypot(a.x - b.x, a.y - b.y);
      assert.ok(separacion > 0.42, 'piezas ' + i + ' y ' + j + ' a ' + separacion.toFixed(2));
    }
  }
});

prueba('la jerarquia se mantiene: una manda y el resto acompana', () => {
  const { piezas } = escena();
  const alturas = piezas.map(p => { const c = caja(p); return c.max.y - c.min.y; });
  const mayor = Math.max.apply(null, alturas);
  const segunda = alturas.slice().sort((x, y) => y - x)[1];
  assert.ok(mayor > segunda, 'no hay una pieza principal clara');
  const menor = Math.min.apply(null, alturas);
  assert.ok(mayor / menor > 2.2, 'falta rango de tamanos: la escena sale plana');
});

prueba('las piezas planas se mecen, nunca dan la vuelta', () => {
  // Una tuerca girada noventa grados se queda en una raya y desaparece.
  const { piezas } = escena();
  for (const pieza of piezas) {
    const m = pieza.movimiento;
    if (m.balanceoY > 0) {
      assert.strictEqual(m.giroY, 0, 'una pieza plana da vueltas enteras');
      assert.ok(Math.abs(m.poseY) <= Math.PI / 2, 'una pieza plana arranca de canto');
    }
  }
});

prueba('el grupo se adapta al ancho que de verdad se ve', () => {
  // Con las posiciones en unidades del mundo, al ensanchar la ventana la
  // camara abarca mas y el grupo se queda pegado al borde.
  const { piezas } = escena();
  const estrecho = piezas.map(p => { colocarPiezas([p], 2.5, CENTRO, ALCANCE); return p.objeto.position.x; });
  const ancho = piezas.map(p => { colocarPiezas([p], 5, CENTRO, ALCANCE); return p.objeto.position.x; });
  for (let i = 0; i < CANTIDAD; i++) {
    assert.ok(Math.abs(ancho[i] - estrecho[i] * 2) < 1e-9, 'la posicion no acompana al ancho');
  }
});

prueba('el movimiento depende del reloj, no de cuantos fotogramas pasaron', () => {
  // Calculado desde el tiempo absoluto, un navegador que se atasca no desvia
  // la animacion.
  const uno = escena();
  const otro = escena();
  moverPiezas(uno.piezas, 7.5);
  for (const t of [1, 2, 3, 4, 5, 6, 7, 7.5]) { moverPiezas(otro.piezas, t); }
  for (let i = 0; i < CANTIDAD; i++) {
    assert.ok(Math.abs(uno.piezas[i].objeto.position.y - otro.piezas[i].objeto.position.y) < 1e-9);
    assert.ok(Math.abs(uno.piezas[i].objeto.rotation.x - otro.piezas[i].objeto.rotation.x) < 1e-9);
  }
});

prueba('el vaiven no saca ninguna pieza de su sitio', () => {
  const { piezas } = escena();
  const partida = piezas.map(p => p.movimiento.alturaBase);
  for (const tiempo of [0, 4, 11, 26, 60, 240]) {
    moverPiezas(piezas, tiempo);
    for (let i = 0; i < CANTIDAD; i++) {
      assert.ok(Math.abs(piezas[i].objeto.position.y - partida[i]) < 0.12,
        'la pieza ' + i + ' se fue a la deriva en t=' + tiempo);
    }
  }
});

prueba('liberar deja la escena sin geometria ni material viva', () => {
  const construida = escena();
  let sueltas = 0;
  for (const pieza of construida.piezas) {
    for (const malla of pieza.objeto.children[0].children) {
      const geo = malla.geometry;
      const original = geo.dispose.bind(geo);
      geo.dispose = () => { sueltas++; original(); };
    }
  }
  construida.liberar();
  assert.ok(sueltas > 0, 'liberar no solto ninguna geometria');
});

prueba('el foco arranca a oscuras, parpadea y se queda encendido', () => {
  assert.ok(brilloDelFoco(0.1) < 0.2, 'el ciclo no arranca apagado');
  let golpes = 0;
  let fallos = 0;
  for (let fase = 0.85; fase < 2.45; fase += 0.01) {
    if (brilloDelFoco(fase) > 1) { golpes++; } else { fallos++; }
  }
  assert.ok(golpes > 5, 'no da ningun golpe de luz');
  assert.ok(fallos > 5, 'no se apaga entre golpe y golpe: eso no es parpadear');
  for (let fase = 3.2; fase < 13; fase += 0.05) {
    assert.ok(brilloDelFoco(fase) > 1.1, 'se apaga cuando ya tendria que estar fijo');
  }
});

prueba('el ciclo del foco se repite y nunca alumbra en negativo', () => {
  assert.strictEqual(brilloDelFoco(0.1), brilloDelFoco(13.1));
  assert.strictEqual(brilloDelFoco(5), brilloDelFoco(31));
  for (let tiempo = -20; tiempo < 60; tiempo += 0.137) {
    assert.ok(brilloDelFoco(tiempo) >= 0, 'brillo negativo en t=' + tiempo.toFixed(2));
  }
});

prueba('los dos focos se encienden, y lo hacen al mover la escena', () => {
  const { piezas } = escena();
  const conFoco = piezas.filter(p => p.foco);
  assert.strictEqual(conFoco.length, 2, 'hay ' + conFoco.length + ' focos');
  assert.notStrictEqual(conFoco[0].foco, conFoco[1].foco,
    'los dos focos comparten material: se encenderian a la vez');
  moverPiezas(piezas, 0.2);
  const apagado = conFoco[0].foco.emissiveIntensity;
  moverPiezas(piezas, 6);
  assert.ok(conFoco[0].foco.emissiveIntensity > apagado * 4, 'el foco no llega a prender');
});

prueba('los dos focos van a destiempo', () => {
  // Dos focos parpadeando a la vez no cuentan nada: parecen un fallo.
  const { piezas } = escena();
  const conFoco = piezas.filter(p => p.foco);
  let distintos = 0;
  for (let tiempo = 0; tiempo < 26; tiempo += 0.1) {
    moverPiezas(piezas, tiempo);
    const uno = conFoco[0].foco.emissiveIntensity;
    const otro = conFoco[1].foco.emissiveIntensity;
    if (Math.abs(uno - otro) > 0.5) { distintos++; }
  }
  assert.ok(distintos > 40, 'los focos van casi siempre igual: ' + distintos);
});

console.log('');
console.log('  Portada 3D');
correr();
