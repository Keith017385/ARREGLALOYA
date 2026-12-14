import {
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Material,
  Mesh,
  MeshStandardMaterial,
  TorusGeometry
} from 'three';

/**
 * Fabrica las piezas de ferretería que flotan en la portada.
 *
 * Es deliberadamente tonta: no sabe de Angular, ni de cámaras, ni de bucles de
 * dibujo. Recibe cuántas piezas quieres y devuelve los objetos junto con el
 * modo en que cada uno se mueve. Quien la llama decide cuándo avanzan.
 */

export interface MovimientoDePieza {
  giroX: number;
  giroY: number;
  giroZ: number;
  amplitud: number;
  velocidad: number;
  desfase: number;
  alturaBase: number;
}

export interface PiezaFlotante {
  objeto: Group;
  movimiento: MovimientoDePieza;
}

export interface EscenaDePiezas {
  grupo: Group;
  piezas: PiezaFlotante[];
  liberar(): void;
}

/**
 * Metales con recorrido de valor.
 *
 * Un metal no se reconoce por su color sino por el salto entre su reflejo
 * claro y su reflejo oscuro. Si todos quedan del mismo valor que el papel,
 * se leen como manchas pálidas. De ahí que el latón y el cobre vayan bajos
 * de tono y el acero sea gris acerado, no blanco.
 */
const METALES = [
  { color: 0x9a7640, metalness: 0.95, roughness: 0.16 },
  { color: 0x8e9095, metalness: 0.94, roughness: 0.11 },
  { color: 0x8f5134, metalness: 0.93, roughness: 0.2 },
  { color: 0x5d574f, metalness: 0.9, roughness: 0.25 }
];

/** Sucesión reproducible: la misma composición en cada visita y en la defensa. */
function azarEstable(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado * 1664525 + 1013904223) >>> 0;
    return estado / 4294967296;
  };
}

function entre(azar: () => number, minimo: number, maximo: number): number {
  return minimo + azar() * (maximo - minimo);
}

function perno(geometrias: BufferGeometry[], material: Material): Group {
  const cabeza = new CylinderGeometry(0.17, 0.17, 0.1, 6);
  const vastago = new CylinderGeometry(0.085, 0.085, 0.42, 18);
  geometrias.push(cabeza, vastago);
  const grupo = new Group();
  const arriba = new Mesh(cabeza, material);
  arriba.position.y = 0.26;
  const cuerpo = new Mesh(vastago, material);
  grupo.add(arriba, cuerpo);
  return grupo;
}

function tuerca(geometrias: BufferGeometry[], material: Material): Group {
  const anillo = new TorusGeometry(0.155, 0.095, 8, 6);
  geometrias.push(anillo);
  const grupo = new Group();
  grupo.add(new Mesh(anillo, material));
  return grupo;
}

function arandela(geometrias: BufferGeometry[], material: Material): Group {
  const aro = new TorusGeometry(0.17, 0.032, 10, 36);
  geometrias.push(aro);
  const grupo = new Group();
  const pieza = new Mesh(aro, material);
  pieza.scale.z = 0.55;
  grupo.add(pieza);
  return grupo;
}

function tornillo(geometrias: BufferGeometry[], material: Material): Group {
  const plato = new CylinderGeometry(0.14, 0.14, 0.05, 20);
  const cuerpo = new CylinderGeometry(0.07, 0.055, 0.34, 16);
  const punta = new ConeGeometry(0.055, 0.14, 16);
  geometrias.push(plato, cuerpo, punta);
  const grupo = new Group();
  const cabeza = new Mesh(plato, material);
  cabeza.position.y = 0.24;
  const tallo = new Mesh(cuerpo, material);
  const final = new Mesh(punta, material);
  final.position.y = -0.24;
  final.rotation.x = Math.PI;
  grupo.add(cabeza, tallo, final);
  return grupo;
}

const FORMAS = [perno, tuerca, arandela, tornillo];

export function construirPiezas(cantidad = 16, semilla = 20261214): EscenaDePiezas {
  const azar = azarEstable(semilla);
  const geometrias: BufferGeometry[] = [];
  const materiales = METALES.map(receta => new MeshStandardMaterial({
    color: receta.color,
    metalness: receta.metalness,
    roughness: receta.roughness,
    envMapIntensity: 1.95
  }));

  const grupo = new Group();
  const piezas: PiezaFlotante[] = [];

  for (let i = 0; i < cantidad; i++) {
    const forma = FORMAS[Math.floor(azar() * FORMAS.length)];
    const material = materiales[Math.floor(azar() * materiales.length)];
    const objeto = forma(geometrias, material);

    const alturaBase = entre(azar, -1.85, 1.85);
    objeto.position.set(entre(azar, -2.15, 2.15), alturaBase, entre(azar, -1.9, 1.9));
    objeto.rotation.set(entre(azar, 0, Math.PI * 2), entre(azar, 0, Math.PI * 2), entre(azar, 0, Math.PI * 2));
    const tamano = entre(azar, 1.3, 2.15);
    objeto.scale.setScalar(tamano);

    grupo.add(objeto);
    piezas.push({
      objeto,
      movimiento: {
        giroX: entre(azar, -0.22, 0.22),
        giroY: entre(azar, -0.3, 0.3),
        giroZ: entre(azar, -0.16, 0.16),
        amplitud: entre(azar, 0.06, 0.2),
        velocidad: entre(azar, 0.14, 0.34),
        desfase: entre(azar, 0, Math.PI * 2),
        alturaBase
      }
    });
  }

  return {
    grupo,
    piezas,
    liberar(): void {
      geometrias.forEach(geometria => geometria.dispose());
      materiales.forEach(material => material.dispose());
    }
  };
}

/** Avanza el vaivén y el giro hasta el instante `tiempo`, en segundos. */
export function moverPiezas(piezas: PiezaFlotante[], tiempo: number, avance: number): void {
  for (const pieza of piezas) {
    const m = pieza.movimiento;
    pieza.objeto.rotation.x += m.giroX * avance;
    pieza.objeto.rotation.y += m.giroY * avance;
    pieza.objeto.rotation.z += m.giroZ * avance;
    pieza.objeto.position.y = m.alturaBase + Math.sin(tiempo * m.velocidad + m.desfase) * m.amplitud;
  }
}
