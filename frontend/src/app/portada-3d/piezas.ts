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
  Texture,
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
  /** Sitio horizontal, de -1 a 1. Lo traduce a mundo quien sabe cuanto se ve. */
  fraccionX: number;
  /** Pose de partida. La pieza se mece alrededor de ella, no da vueltas sueltas. */
  poseX: number;
  poseY: number;
  poseZ: number;
  /** Vuelta sobre el eje vertical, en radianes por segundo. */
  giroY: number;
  /** Cuanto se inclina al mecerse, en radianes. */
  balanceo: number;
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
  { color: 0xa87e36, metalness: 0.96, roughness: 0.34 },
  { color: 0xa6abb2, metalness: 0.95, roughness: 0.26 },
  { color: 0xa0522c, metalness: 0.94, roughness: 0.44 },
  { color: 0x817d76, metalness: 0.91, roughness: 0.5 }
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

/**
 * Prisma con las aristas matadas.
 *
 * `tumbado` lo deja atravesado por el eje Y, que es como va la cabeza de un
 * perno sobre su vastago. Las piezas sueltas se quedan mirando al frente: si se
 * tumban, la camara las ve de canto y una arandela se convierte en una raya.
 */
function prisma(forma: Shape, grosor: number, chaflan: number, tumbado: boolean): BufferGeometry {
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
  if (tumbado) { geometria.rotateX(-Math.PI / 2); }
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
  const cabezaPerno = guardar(prisma(hexagono(0.168), 0.105, 0.019, true));
  const vastago = guardar(new LatheGeometry([
    new Vector2(0, -0.05), new Vector2(0.05, -0.05), new Vector2(0.071, -0.072),
    new Vector2(0.074, -0.1), new Vector2(0.074, -0.43), new Vector2(0.058, -0.462),
    new Vector2(0, -0.468)
  ], 32));
  const hiloPerno = guardar(rosca(0.0785, 0.29, 12, 0.0092, -0.123));

  // Tuerca: hexágono perforado, con los dos chaflanes de la cara.
  const tuercaGeo = guardar(prisma(perforar(hexagono(0.178), 0.094), 0.138, 0.017, false));

  // Arandela: disco perforado y fino, con el canto matado.
  const arandelaGeo = guardar(prisma(perforar(circulo(0.176), 0.083), 0.04, 0.0095, false));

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

/**
 * Reparte `cuantas` posiciones en una rejilla con temblor.
 *
 * Al azar puro las piezas se amontonan en un rincon y dejan huecos: el ojo lo
 * lee como descuido. Una celda por pieza garantiza que el espacio se llene, y
 * el temblor dentro de cada celda evita que se note la rejilla.
 */
function repartir(azar: () => number, cuantas: number, anchoX: number, altoY: number): Array<{ x: number; y: number }> {
  const columnas = 4;
  const filas = Math.ceil(cuantas / columnas);
  const celdas: Array<{ x: number; y: number }> = [];
  for (let f = 0; f < filas; f++) {
    for (let c = 0; c < columnas; c++) {
      const centroX = ((c + 0.5) / columnas - 0.5) * 2 * anchoX;
      const centroY = ((f + 0.5) / filas - 0.5) * 2 * altoY;
      celdas.push({
        x: centroX + entre(azar, -0.42, 0.42) * (anchoX / columnas),
        y: centroY + entre(azar, -0.46, 0.46) * (altoY / filas)
      });
    }
  }
  for (let i = celdas.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    const guardado = celdas[i];
    celdas[i] = celdas[j];
    celdas[j] = guardado;
  }
  return celdas.slice(0, cuantas);
}

export function construirPiezas(cantidad = 11, semilla = 20261214, microRelieve?: Texture | null): EscenaDePiezas {
  const azar = azarEstable(semilla);
  const { modelos, geometrias } = catalogoDeModelos();
  const materiales = METALES.map(receta => new MeshStandardMaterial({
    color: receta.color,
    metalness: receta.metalness,
    roughness: receta.roughness,
    roughnessMap: microRelieve || null,
    envMapIntensity: 1.85
  }));

  const grupo = new Group();
  const piezas: PiezaFlotante[] = [];
  const sitios = repartir(azar, cantidad, 1, 1.76);

  // Los metales se reparten a turnos, no al azar: sorteandolos salian casi
  // todas cobrizas y el conjunto se quedaba en un solo tono. Barajar el turno
  // evita que se note la alternancia.
  const turnos: number[] = [];
  for (let i = 0; i < cantidad; i++) { turnos.push(i % materiales.length); }
  for (let i = turnos.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    const guardado = turnos[i];
    turnos[i] = turnos[j];
    turnos[j] = guardado;
  }

  for (let i = 0; i < cantidad; i++) {
    const modelo = modelos[Math.floor(azar() * modelos.length)];
    const material = materiales[turnos[i]];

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

    const sitio = sitios[i];
    const alturaBase = sitio.y;
    objeto.position.set(0, alturaBase, entre(azar, -2.3, 1.6));
    const poseX = entre(azar, -0.66, 0.66);
    const poseY = entre(azar, 0, Math.PI * 2);
    const poseZ = entre(azar, -0.62, 0.62);
    objeto.rotation.set(poseX, poseY, poseZ);
    objeto.scale.setScalar(entre(azar, 1.34, 1.98));

    grupo.add(objeto);
    piezas.push({
      objeto,
      movimiento: {
        fraccionX: sitio.x,
        poseX,
        poseY,
        poseZ,
        giroY: entre(azar, -0.21, 0.21),
        balanceo: entre(azar, 0.1, 0.26),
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

/**
 * Coloca el grupo dentro del ancho que de verdad se ve.
 *
 * Si las posiciones se dejan en unidades del mundo, al ensanchar la ventana la
 * camara abarca mas y el mismo grupo ocupa una franja cada vez mas estrecha,
 * hasta quedarse pegado al borde. Atandolo a `mitadAncho` el conjunto se ve
 * igual de cerca del titulo en cualquier pantalla.
 *
 * `centro` y `alcance` van en fraccion de esa mitad.
 */
export function colocarPiezas(piezas: PiezaFlotante[], mitadAncho: number, centro: number, alcance: number): void {
  for (const pieza of piezas) {
    pieza.objeto.position.x = mitadAncho * (centro + pieza.movimiento.fraccionX * alcance);
  }
}

/**
 * Lleva cada pieza al instante `tiempo`, en segundos.
 *
 * Solo el eje vertical da vueltas enteras. Los otros dos se mecen alrededor de
 * la pose de partida, porque una pieza plana girada noventa grados desaparece:
 * se queda en una raya. Al calcularlo desde el tiempo absoluto, y no sumando
 * cada fotograma, el vaiven no se desvia aunque el navegador se atasque.
 */
export function moverPiezas(piezas: PiezaFlotante[], tiempo: number): void {
  for (const pieza of piezas) {
    const m = pieza.movimiento;
    pieza.objeto.rotation.y = m.poseY + m.giroY * tiempo;
    pieza.objeto.rotation.x = m.poseX + Math.sin(tiempo * m.velocidad * 1.25 + m.desfase) * m.balanceo;
    pieza.objeto.rotation.z = m.poseZ + Math.cos(tiempo * m.velocidad * 0.85 + m.desfase) * m.balanceo * 0.62;
    pieza.objeto.position.y = m.alturaBase + Math.sin(tiempo * m.velocidad + m.desfase) * m.amplitud;
  }
}
