import {
  BufferGeometry,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Material,
  Mesh,
  MeshStandardMaterial,
  Path,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3
} from 'three';

/**
 * Fabrica las piezas de ferretería que flotan en la portada.
 *
 * No sabe de Angular, ni de cámaras, ni de bucles de dibujo: recibe cuántas
 * piezas quieres y devuelve los objetos junto con el modo en que cada uno se
 * mueve. Quien la llama decide cuándo avanzan.
 *
 * Lo que separa una pieza creíble de una de juguete no es el número de
 * polígonos, es el chaflán. Ninguna pieza mecanizada tiene aristas vivas, y
 * ese filo de luz en el bisel es lo que el ojo reconoce. Por eso los
 * hexágonos salen de ExtrudeGeometry con bisel y los cuerpos de revolución
 * de un perfil con las esquinas matadas, en vez de cilindros a secas.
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
 * se leen como manchas pálidas.
 */
const METALES = [
  { color: 0x9c7943, metalness: 0.95, roughness: 0.19 },
  { color: 0x9a9ca1, metalness: 0.94, roughness: 0.15 },
  { color: 0x97573a, metalness: 0.93, roughness: 0.24 },
  { color: 0x6a6259, metalness: 0.9, roughness: 0.3 }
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

function hexagono(radio: number): Shape {
  const forma = new Shape();
  for (let i = 0; i < 6; i++) {
    const angulo = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const x = Math.cos(angulo) * radio;
    const y = Math.sin(angulo) * radio;
    if (i === 0) { forma.moveTo(x, y); } else { forma.lineTo(x, y); }
  }
  forma.closePath();
  return forma;
}

function circulo(radio: number): Shape {
  const forma = new Shape();
  forma.absarc(0, 0, radio, 0, Math.PI * 2, false);
  return forma;
}

function perforar(forma: Shape, radio: number): Shape {
  const hueco = new Path();
  hueco.absarc(0, 0, radio, 0, Math.PI * 2, true);
  forma.holes.push(hueco);
  return forma;
}

/** Prisma con las ocho aristas matadas, tumbado sobre el eje Y. */
function prisma(forma: Shape, grosor: number, chaflan: number): BufferGeometry {
  const fondo = Math.max(grosor - chaflan * 2, 0.01);
  const geometria = new ExtrudeGeometry(forma, {
    depth: fondo,
    bevelEnabled: true,
    bevelThickness: chaflan,
    bevelSize: chaflan,
    bevelOffset: 0,
    bevelSegments: 2,
    curveSegments: 30,
    steps: 1
  } as any);
  geometria.translate(0, 0, -fondo / 2);
  geometria.rotateX(-Math.PI / 2);
  geometria.computeVertexNormals();
  return geometria;
}

/** Un helicoide de verdad: es lo que convierte un cilindro en un tornillo. */
function rosca(radio: number, alto: number, vueltas: number, grueso: number, desde: number): BufferGeometry {
  const pasos = Math.round(vueltas * 22);
  const puntos: Vector3[] = [];
  for (let i = 0; i <= pasos; i++) {
    const t = i / pasos;
    const angulo = t * vueltas * Math.PI * 2;
    puntos.push(new Vector3(Math.cos(angulo) * radio, desde - t * alto, Math.sin(angulo) * radio));
  }
  return new TubeGeometry(new CatmullRomCurve3(puntos), pasos, grueso, 7, false);
}

interface Modelo {
  partes: BufferGeometry[];
  centrado: number;
}

function catalogoDeModelos(): { modelos: Modelo[]; geometrias: BufferGeometry[] } {
  const geometrias: BufferGeometry[] = [];
  const guardar = (g: BufferGeometry) => { geometrias.push(g); return g; };

  // Perno: cabeza hexagonal biselada, vástago con el cuello redondeado y rosca.
  const cabezaPerno = guardar(prisma(hexagono(0.168), 0.105, 0.019));
  const vastago = guardar(new LatheGeometry([
    new Vector2(0, -0.05), new Vector2(0.05, -0.05), new Vector2(0.071, -0.072),
    new Vector2(0.074, -0.1), new Vector2(0.074, -0.43), new Vector2(0.058, -0.462),
    new Vector2(0, -0.468)
  ], 32));
  const hiloPerno = guardar(rosca(0.0785, 0.29, 12, 0.0092, -0.123));

  // Tuerca: hexágono perforado, con los dos chaflanes de la cara.
  const tuercaGeo = guardar(prisma(perforar(hexagono(0.178), 0.094), 0.138, 0.017));

  // Arandela: disco perforado y fino, con el canto matado.
  const arandelaGeo = guardar(prisma(perforar(circulo(0.176), 0.083), 0.04, 0.0095));

  // Tornillo: cabeza avellanada, cuello cónico, punta y rosca.
  const tornilloGeo = guardar(new LatheGeometry([
    new Vector2(0, 0.285), new Vector2(0.075, 0.285), new Vector2(0.128, 0.277),
    new Vector2(0.144, 0.263), new Vector2(0.146, 0.247), new Vector2(0.074, 0.193),
    new Vector2(0.057, 0.174), new Vector2(0.057, -0.152), new Vector2(0.03, -0.236),
    new Vector2(0, -0.278)
  ], 32));
  const hiloTornillo = guardar(rosca(0.0615, 0.31, 13, 0.008, 0.152));

  return {
    geometrias,
    modelos: [
      { partes: [cabezaPerno, vastago, hiloPerno], centrado: 0.22 },
      { partes: [tuercaGeo], centrado: 0 },
      { partes: [arandelaGeo], centrado: 0 },
      { partes: [tornilloGeo, hiloTornillo], centrado: 0 }
    ]
  };
}

export function construirPiezas(cantidad = 11, semilla = 20261214): EscenaDePiezas {
  const azar = azarEstable(semilla);
  const { modelos, geometrias } = catalogoDeModelos();
  const materiales = METALES.map(receta => new MeshStandardMaterial({
    color: receta.color,
    metalness: receta.metalness,
    roughness: receta.roughness,
    envMapIntensity: 1.9
  }));

  const grupo = new Group();
  const piezas: PiezaFlotante[] = [];

  for (let i = 0; i < cantidad; i++) {
    const modelo = modelos[Math.floor(azar() * modelos.length)];
    const material = materiales[Math.floor(azar() * materiales.length)];

    const interior = new Group();
    for (const parte of modelo.partes) {
      const malla = new Mesh(parte, material);
      malla.castShadow = true;
      malla.receiveShadow = true;
      interior.add(malla);
    }
    interior.position.y = modelo.centrado;

    const objeto = new Group();
    objeto.add(interior);

    const alturaBase = entre(azar, -1.72, 1.72);
    objeto.position.set(entre(azar, -1.4, 1.4), alturaBase, entre(azar, -1.55, 1.55));
    objeto.rotation.set(entre(azar, 0, Math.PI * 2), entre(azar, 0, Math.PI * 2), entre(azar, 0, Math.PI * 2));
    objeto.scale.setScalar(entre(azar, 1.08, 1.62));

    grupo.add(objeto);
    piezas.push({
      objeto,
      movimiento: {
        giroX: entre(azar, -0.2, 0.2),
        giroY: entre(azar, -0.27, 0.27),
        giroZ: entre(azar, -0.14, 0.14),
        amplitud: entre(azar, 0.06, 0.2),
        velocidad: entre(azar, 0.14, 0.32),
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
