import {
  BufferGeometry,
  CatmullRomCurve3,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Material,
  Mesh,
  MeshStandardMaterial,
  Path,
  Shape,
  Texture,
  TorusGeometry,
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
  /** Vuelta entera sobre el eje vertical, en radianes por segundo. */
  giroY: number;
  /** Mecido sobre ese mismo eje, para las piezas que no pueden dar la vuelta. */
  balanceoY: number;
  /** Cuanto se inclina al mecerse, en radianes. */
  balanceo: number;
  amplitud: number;
  velocidad: number;
  desfase: number;
  alturaBase: number;
}

/**
 * Lo que tarda el foco en apagarse, parpadear y quedarse encendido.
 *
 * Un tubo viejo nunca prende a la primera: da unos golpes cortos que fallan,
 * cada vez mas seguidos, suelta un fogonazo y entonces se queda. Es lo unico
 * animado de la portada que cuenta algo, y por eso dura: trece segundos entre
 * arranque y arranque, para que se note sin llegar a cansar.
 */
export const CICLO_DEL_FOCO = 13;

/** Lo que alumbra el foco en el instante `tiempo`, en segundos. */
export function brilloDelFoco(tiempo: number): number {
  const fase = ((tiempo % CICLO_DEL_FOCO) + CICLO_DEL_FOCO) % CICLO_DEL_FOCO;
  if (fase < 0.8) { return 0.05; }
  if (fase < 2.5) {
    // Tres senos sin medida comun: los golpes no caen a compas, que es lo que
    // separa un parpadeo de verdad de un intermitente.
    const golpe = Math.sin(fase * 34) * Math.sin(fase * 11.3) * Math.sin(fase * 5.1);
    return golpe > 0.1 ? 2.1 : 0.07;
  }
  if (fase < 3.1) {
    // El fogonazo del arranque, que enseguida baja al brillo de siempre.
    return 2.8 - ((fase - 2.5) / 0.6) * 1.5;
  }
  return 1.3 + Math.sin(fase * 2.1) * 0.07;
}

export interface PiezaFlotante {
  objeto: Group;
  /** El material de la ampolla, solo en los focos: es lo que se enciende. */
  foco?: MeshStandardMaterial;
  /** Cuanto va adelantado este foco: dos a la vez no cuentan nada. */
  desfaseFoco?: number;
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
// El ultimo es acero pulido, para las cabezas de martillo: con el acero
// corriente, una cara grande vuelta a la mitad oscura del estudio se iba a
// gris plomo, y un martillo de verdad brilla.
const METALES = [
  { color: 0xb08334, metalness: 0.97, roughness: 0.24 },
  { color: 0x9ba1a9, metalness: 0.96, roughness: 0.21 },
  { color: 0xa85528, metalness: 0.95, roughness: 0.3 },
  { color: 0x8b8781, metalness: 0.92, roughness: 0.36 },
  { color: 0xc6cbd1, metalness: 0.97, roughness: 0.15 }
];

/**
 * Agarres. No todo en una caja de herramientas es metal, y esa mezcla de goma
 * y madera contra el acero es parte de lo que hace que se lea como real.
 */
const MANGOS = [
  { color: 0x4a150c, roughness: 0.44 },
  { color: 0x1c1a18, roughness: 0.66 },
  { color: 0x6f4520, roughness: 0.58 }
];

/** Vidrio esmerilado de la bombilla: opaco, que aqui no hay refraccion. */
const VIDRIO = { color: 0xf1e8d6, roughness: 0.3 };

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

/** Una parte del modelo. `mango` la saca del metal y la pasa a goma o madera. */
interface Parte {
  geometria: BufferGeometry;
  mango?: boolean;
  vidrio?: boolean;
  /** Se ve por las dos caras: el interior de un tubo es una de ellas. */
  hueco?: boolean;
  /** El cable del foco. Se marca para no contarlo al medir solapes. */
  cable?: boolean;
}

interface Modelo {
  partes: Parte[];
  centrado: number;
  /** Ajuste propio de tamano: una llana no puede medir lo que una tuerca. */
  escala: number;
  /** Las herramientas salen siempre; los tornillos rellenan. */
  herramienta?: boolean;
  /**
   * Pieza plana. No puede dar la vuelta entera sobre el eje vertical: a
   * noventa grados se queda en una raya y deja de reconocerse. Se mece.
   */
  plano?: boolean;
  /**
   * Inclinacion propia, en radianes. Una hoja plana mirando hacia abajo
   * refleja el suelo del estudio y sale negra; basta volverle la cara hacia
   * la luz para que se lea como acero.
   */
  inclinacion?: number;
  /** Agarre elegido a mano: el de una llana es de madera, no de goma negra. */
  mangoIndice?: number;
  /** Metal elegido a mano, cuando el acero no es lo que toca. */
  metalIndice?: number;
}

/**
 * Estria un cuerpo de revolucion: empuja cada vertice hacia fuera segun el
 * angulo, dejando los lobulos del agarre. Un mango liso no existe; es
 * justo lo que hacia que el destornillador pareciera un frasco.
 */
function estriar(geometria: BufferGeometry, lobulos: number, hondura: number): BufferGeometry {
  const posicion = geometria.attributes.position as any;
  for (let i = 0; i < posicion.count; i++) {
    const x = posicion.getX(i);
    const z = posicion.getZ(i);
    const radio = Math.sqrt(x * x + z * z);
    if (radio < 0.0005) { continue; }
    const factor = 1 + hondura * Math.cos(Math.atan2(z, x) * lobulos);
    posicion.setX(i, x * factor);
    posicion.setZ(i, z * factor);
  }
  posicion.needsUpdate = true;
  geometria.computeVertexNormals();
  return geometria;
}

/** Perfil de agarre: barrigudo en el centro y con los extremos redondeados. */
function mangoCilindrico(largo: number, radio: number, estrechez: number): BufferGeometry {
  const puntos: Vector2[] = [];
  const pasos = 18;
  for (let i = 0; i <= pasos; i++) {
    const t = i / pasos;
    const y = -largo / 2 + t * largo;
    // Barriga suave con un talle en el centro, como el de un destornillador.
    const perfil = Math.sin(t * Math.PI) * 0.22 - Math.sin(t * Math.PI * 2) * 0.06;
    const r = radio * (1 - estrechez + perfil + estrechez * Math.sin(t * Math.PI));
    puntos.push(new Vector2(Math.max(r, 0.004), y));
  }
  puntos.unshift(new Vector2(0, -largo / 2));
  puntos.push(new Vector2(0, largo / 2));
  return new LatheGeometry(puntos, 26);
}

function catalogoDeModelos(): { modelos: Modelo[]; geometrias: BufferGeometry[] } {
  const geometrias: BufferGeometry[] = [];
  const guardar = (g: BufferGeometry) => { geometrias.push(g); return g; };
  const metal = (g: BufferGeometry): Parte => ({ geometria: guardar(g) });
  const agarre = (g: BufferGeometry): Parte => ({ geometria: guardar(g), mango: true });
  const cristal = (g: BufferGeometry): Parte => ({ geometria: guardar(g), vidrio: true });
  const interior = (g: BufferGeometry): Parte => ({ geometria: guardar(g), hueco: true });
  const cable = (g: BufferGeometry): Parte => ({ geometria: guardar(g), cable: true });

  // Perno: cabeza hexagonal biselada, vástago con el cuello redondeado y rosca.
  const cabezaPerno = prisma(hexagono(0.168), 0.105, 0.019, true);
  const vastago = new LatheGeometry([
    new Vector2(0, -0.05), new Vector2(0.05, -0.05), new Vector2(0.071, -0.072),
    new Vector2(0.074, -0.1), new Vector2(0.074, -0.43), new Vector2(0.058, -0.462),
    new Vector2(0, -0.468)
  ], 32);
  const hiloPerno = rosca(0.0785, 0.29, 12, 0.0092, -0.123);

  // Tuerca: hexágono perforado, con los dos chaflanes de la cara.
  const tuercaGeo = prisma(perforar(hexagono(0.178), 0.094), 0.138, 0.017, false);

  // Arandela: disco perforado y fino, con el canto matado.
  const arandelaGeo = prisma(perforar(circulo(0.176), 0.083), 0.054, 0.014, false);

  // Tornillo: cabeza avellanada, cuello cónico, punta y rosca.
  const tornilloGeo = new LatheGeometry([
    new Vector2(0, 0.285), new Vector2(0.075, 0.285), new Vector2(0.128, 0.277),
    new Vector2(0.144, 0.263), new Vector2(0.146, 0.247), new Vector2(0.074, 0.193),
    new Vector2(0.057, 0.174), new Vector2(0.057, -0.152), new Vector2(0.03, -0.236),
    new Vector2(0, -0.278)
  ], 32);
  const hiloTornillo = rosca(0.0615, 0.31, 13, 0.008, 0.152);

  // --- Herramientas ---------------------------------------------------------
  // Unas tuercas no dicen a que se dedica la casa. Estas si: maceta y llana
  // son albanileria, destornillador y bombilla electricidad, y codo y llave
  // fija plomeria. Se modelan con el mismo listan que la tornilleria
  // (chaflan, revolucion y rosca) para que no canten al lado de ella.

  // Llana de albanil: hoja que se afila, puente y agarre de madera con virola.
  const hojaLlana = new Shape();
  hojaLlana.moveTo(-0.44, -0.235);
  hojaLlana.quadraticCurveTo(-0.53, 0, -0.44, 0.235);
  hojaLlana.lineTo(0.1, 0.152);
  hojaLlana.quadraticCurveTo(0.46, 0.058, 0.49, 0);
  hojaLlana.quadraticCurveTo(0.46, -0.058, 0.1, -0.152);
  hojaLlana.closePath();
  const llanaHoja = prisma(hojaLlana, 0.034, 0.013, false);
  const puenteLlana = new LatheGeometry([
    new Vector2(0, 0), new Vector2(0.036, 0.014), new Vector2(0.03, 0.1), new Vector2(0.03, 0.15)
  ], 18);
  puenteLlana.rotateX(Math.PI / 2);
  puenteLlana.translate(-0.11, 0, 0.015);
  const virolaLlana = new LatheGeometry([
    new Vector2(0.034, 0.15), new Vector2(0.056, 0.165), new Vector2(0.056, 0.2), new Vector2(0.04, 0.21)
  ], 20);
  virolaLlana.rotateX(Math.PI / 2);
  virolaLlana.translate(-0.11, 0, 0.015);
  const agarreLlana = estriar(mangoCilindrico(0.42, 0.075, 0.16), 5, 0.07);
  agarreLlana.rotateZ(Math.PI / 2);
  agarreLlana.translate(-0.11, 0, 0.245);

  // Destornillador. Las proporciones salen de medir uno real: la cana es un
  // 13% del grueso del mango y algo mas larga que el. Con una cana gruesa y
  // corta, el conjunto se lee como un juguete por bien que este el metal.
  //
  // El mango no es un huso simetrico: se ensancha en el tercio de arriba,
  // donde apoya la palma, y baja estrechandose hasta un cuello marcado. Esa
  // silueta es la que distingue un destornillador de un frasco.
  const agarreDestor = estriar(new LatheGeometry([
    new Vector2(0, 0), new Vector2(0.031, 0),
    new Vector2(0.056, 0.035), new Vector2(0.086, 0.095),
    new Vector2(0.103, 0.185), new Vector2(0.106, 0.3),
    new Vector2(0.097, 0.405), new Vector2(0.076, 0.472),
    new Vector2(0.041, 0.507), new Vector2(0, 0.514)
  ], 30), 6, 0.085);
  const virolaDestor = new LatheGeometry([
    new Vector2(0.027, 0.046), new Vector2(0.042, 0.03),
    new Vector2(0.042, -0.012), new Vector2(0.027, -0.026)
  ], 24);
  const vastagoDestor = new LatheGeometry([
    new Vector2(0, 0.04), new Vector2(0.019, 0.022),
    new Vector2(0.019, -0.6), new Vector2(0.0175, -0.632)
  ], 20);
  const puntaDestor = new LatheGeometry([
    new Vector2(0.0175, -0.632), new Vector2(0.031, -0.702),
    new Vector2(0.031, -0.748), new Vector2(0, -0.755)
  ], 18);
  puntaDestor.scale(1.62, 1, 0.33);

  // Codo de tuberia: cuarto de vuelta con sus dos collarines roscados.
  const codo = new TorusGeometry(0.3, 0.092, 18, 30, Math.PI / 2);
  // Pared interior: le da fondo a la boca. Sin ella el tubo parece macizo.
  const codoHueco = new TorusGeometry(0.3, 0.063, 14, 32, Math.PI / 2 + 0.34);
  codoHueco.rotateZ(-0.17);
  const collarA = new LatheGeometry([
    new Vector2(0.063, -0.095), new Vector2(0.128, -0.086), new Vector2(0.128, -0.01), new Vector2(0.092, 0)
  ], 28);
  collarA.translate(0.3, 0, 0);
  const collarB = new LatheGeometry([
    new Vector2(0.063, 0.095), new Vector2(0.128, 0.086), new Vector2(0.128, 0.01), new Vector2(0.092, 0)
  ], 28);
  collarB.rotateZ(Math.PI / 2);
  collarB.translate(0, 0.3, 0);
  const hiloCodo = rosca(0.102, 0.062, 2.6, 0.01, -0.018);
  hiloCodo.translate(0.3, 0, 0);
  for (const g of [codo, codoHueco, collarA, collarB, hiloCodo]) { g.translate(-0.15, -0.15, 0); }

  // Maceta de albanil. La cabeza no es una tabla: es un bloque casi cubico,
  // de seccion cuadrada, con las dos caras de golpeo apenas abombadas y los
  // cantos bien matados. El mango la atraviesa y asoma por arriba, y ese
  // trozo de madera a la vista es el ojo: sin el no se lee como martillo.
  const perfilMaceta = new Shape();
  perfilMaceta.moveTo(-0.225, -0.108);
  perfilMaceta.lineTo(0.225, -0.108);
  perfilMaceta.quadraticCurveTo(0.252, 0, 0.225, 0.108);
  perfilMaceta.lineTo(-0.225, 0.108);
  perfilMaceta.quadraticCurveTo(-0.252, 0, -0.225, -0.108);
  perfilMaceta.closePath();
  const cabezaMaceta = prisma(perfilMaceta, 0.205, 0.04, false);
  cabezaMaceta.translate(0, 0.44, 0);
  // Largo casi el doble que la cabeza y fino, como se sujeta de verdad: sale
  // estrecho del ojo, engorda despacio y se abre en el remate para que no se
  // escurra. Asoma por encima de la cabeza, y ese trozo visto es el ojo.
  const mangoMaceta = new LatheGeometry([
    new Vector2(0, 0.615), new Vector2(0.029, 0.6),
    new Vector2(0.034, 0.5), new Vector2(0.036, 0.3),
    new Vector2(0.039, 0.02), new Vector2(0.044, -0.24),
    new Vector2(0.053, -0.395), new Vector2(0.049, -0.452),
    new Vector2(0, -0.468)
  ], 24);

  // Martillo de una. La garra no se puede sacar del perfil de lado, porque su
  // hendidura va en el grueso, no en la silueta: son dos unas separadas, y asi
  // se construyen, dos veces el mismo gancho a distinta altura en z.
  // Llave combinada. Las proporciones salen de medir una real: el anillo es el
  // ocho por ciento del largo y la cana el cuatro. Corta y ancha no es una
  // llave, es una pala.
  //
  // La boca no son dos dientes pegados a una barra: es una cabeza redonda con
  // la U recortada, y la cana entra en ella por un ensanche suave. El fondo de
  // la U cae a la altura del centro de esa cabeza, y el conjunto sale girado
  // quince grados, que es como se fabrican.
  const formaLlave = new Shape();
  formaLlave.moveTo(0.63, 0.076);
  formaLlave.quadraticCurveTo(0.04, 0.062, -0.5706, 0.152);
  formaLlave.absarc(-0.703516, 0.0492124, 0.168, 0.658, 2.3491, false);
  formaLlave.lineTo(-0.6912, 0.1339);
  formaLlave.quadraticCurveTo(-0.6504, 0.035, -0.7352, -0.0303);
  formaLlave.lineTo(-0.8655, 0.0046);
  formaLlave.absarc(-0.703516, 0.0492124, 0.168, -2.8731, -1.182, false);
  formaLlave.quadraticCurveTo(0.04, -0.062, 0.63, -0.076);
  formaLlave.absarc(0.78, 0, 0.16, -2, 2, false);
  formaLlave.closePath();
  const ojoLlave = new Path();
  ojoLlave.absarc(0.78, 0, 0.1, 0, Math.PI * 2, true);
  formaLlave.holes.push(ojoLlave);
  const llaveFija = prisma(formaLlave, 0.062, 0.015, false);

  // Nervio de la cana. En las llaves de verdad el centro va rebajado a lo
  // largo, y esas dos aristas paralelas son la mitad de lo que hace que el
  // metal se lea: sin ellas la cana es una tira lisa sin nada que reflejar.
  const nervioLlave = new Shape();
  nervioLlave.moveTo(-0.3, 0.032);
  nervioLlave.lineTo(0.5, 0.032);
  nervioLlave.quadraticCurveTo(0.54, 0, 0.5, -0.032);
  nervioLlave.lineTo(-0.3, -0.032);
  nervioLlave.quadraticCurveTo(-0.34, 0, -0.3, 0.032);
  nervioLlave.closePath();
  const nervioGeo = prisma(nervioLlave, 0.015, 0.005, false);
  nervioGeo.translate(0, 0, 0.0615);

  // Bombilla: ampolla esmerilada y casquillo de laton con su rosca.
  const ampolla = new LatheGeometry([
    new Vector2(0, 0.35), new Vector2(0.085, 0.335), new Vector2(0.153, 0.255),
    new Vector2(0.176, 0.15), new Vector2(0.152, 0.048), new Vector2(0.1, -0.022),
    new Vector2(0.084, -0.062)
  ], 28);
  const casquillo = new LatheGeometry([
    new Vector2(0.084, -0.062), new Vector2(0.089, -0.1), new Vector2(0.089, -0.25),
    new Vector2(0.062, -0.295), new Vector2(0, -0.302)
  ], 24);
  const hiloBombilla = rosca(0.095, 0.14, 4.5, 0.012, -0.105);
  // El cable. Un foco colgando de nada es un icono; con cable es una escena.
  // Cae del casquillo serpenteando y se va por abajo del cuadro, un poco
  // hacia atras para que pase por detras de las piezas y no las corte.
  const cableFoco = new TubeGeometry(
    new CatmullRomCurve3([
      new Vector3(0, -0.3, 0),
      new Vector3(0.07, -0.78, -0.1),
      new Vector3(-0.11, -1.42, -0.2),
      new Vector3(0.15, -2.1, -0.29),
      new Vector3(-0.07, -2.82, -0.35),
      new Vector3(0.12, -3.6, -0.4)
    ]),
    72, 0.027, 8, false
  );

  return {
    geometrias,
    modelos: [
      {
        partes: [metal(llanaHoja), metal(puenteLlana), metal(virolaLlana), agarre(agarreLlana)],
        centrado: -0.06, escala: 0.76, herramienta: true, plano: true, inclinacion: -0.42, mangoIndice: 2
      },
      {
        partes: [agarre(agarreDestor), metal(virolaDestor), metal(vastagoDestor), metal(puntaDestor)],
        centrado: 0.12, escala: 0.94, herramienta: true, mangoIndice: 0
      },
      {
        partes: [metal(codo), interior(codoHueco), metal(collarA), metal(collarB), metal(hiloCodo)],
        centrado: 0, escala: 1.02, herramienta: true
      },
      {
        partes: [metal(cabezaMaceta), agarre(mangoMaceta)],
        centrado: -0.07, escala: 0.74, herramienta: true, plano: true, mangoIndice: 2, metalIndice: 4
      },
      {
        partes: [metal(llaveFija), metal(nervioGeo)],
        centrado: 0, escala: 0.62, herramienta: true, plano: true
      },
      {
        partes: [cristal(ampolla), metal(casquillo), metal(hiloBombilla), cable(cableFoco)],
        centrado: 0, escala: 0.86, herramienta: true, plano: true, metalIndice: 0
      },
      { partes: [metal(cabezaPerno), metal(vastago), metal(hiloPerno)], centrado: 0.22, escala: 1 },
      { partes: [metal(tuercaGeo)], centrado: 0, escala: 1, plano: true },
      { partes: [metal(arandelaGeo)], centrado: 0, escala: 1, plano: true },
      { partes: [metal(tornilloGeo), metal(hiloTornillo)], centrado: 0, escala: 1 }
    ]
  };
}

/**
 * Un sitio de la composicion.
 *
 * `x` e `y` van de -1 a 1 dentro del campo que ocupa la portada; quien pinta
 * sabe cuanto mide ese campo en cada pantalla. `peso` manda a la vez sobre el
 * tamano y sobre la distancia, porque en el mundo real lo grande esta cerca:
 * separar las dos cosas es lo que deja una escena con aspecto de pegatinas.
 */
interface Sitio {
  x: number;
  y: number;
  peso: number;
  modelo: number;
}

/**
 * La composicion, escrita a mano.
 *
 * Una rejilla con temblor reparte por igual, y por igual quiere decir confeti:
 * catorce piezas del mismo tamano, sin jerarquia y sin un sitio donde descanse
 * el ojo. Aqui hay una pieza principal, un grupo que la acompana y acentos que
 * se van haciendo pequenos hacia fuera, que es como se lee una foto de estudio.
 *
 * Las dos zonas prohibidas son el titular y el boton de buscar: ninguna pieza
 * entra por debajo de x = -0.55 en la mitad baja, que es donde esta el
 * formulario, y arriba se deja aire al lado del titulo.
 */
const COMPOSICION: Sitio[] = [
  // Principal: la que carga la escena.
  { x: 0.46, y: 0, peso: 1, modelo: 1 },
  // Acompanamiento: herramientas que sostienen sin competir, y los dos focos.
  // Las posiciones salen de medir la caja de cada pieza, no de colocarlas a
  // ojo, y la prueba de solapes las comprueba a lo largo de todo el vaiven.
  { x: -0.06, y: 0.6, peso: 0.82, modelo: 3 },
  { x: -0.3, y: -0.46, peso: 0.68, modelo: 2 },
  { x: 0.34, y: -0.92, peso: 0.64, modelo: 0 },
  { x: -0.68, y: 0.9, peso: 0.56, modelo: 4 },
  { x: 0.92, y: 0.66, peso: 0.5, modelo: 5 },
  { x: -0.56, y: 0.16, peso: 0.44, modelo: 5 },
  // Tornilleria: once piezas que llenan el aire y marcan la profundidad.
  // Variada a proposito, porque once tuercas iguales cansan tanto como un
  // reparto plano: hay tuercas, tornillos, pernos y arandelas.
  { x: -0.9, y: 0.3, peso: 0.44, modelo: 7 },
  { x: 0.16, y: -0.2, peso: 0.38, modelo: 6 },
  { x: 0.86, y: -0.3, peso: 0.36, modelo: 7 },
  { x: -0.92, y: -0.18, peso: 0.34, modelo: 9 },
  { x: 0.98, y: 0.12, peso: 0.34, modelo: 6 },
  { x: -0.6, y: -0.9, peso: 0.32, modelo: 7 },
  { x: -0.95, y: 0.95, peso: 0.3, modelo: 8 },
  { x: -0.1, y: -0.95, peso: 0.3, modelo: 9 },
  { x: 0.46, y: -0.72, peso: 0.3, modelo: 8 },
  { x: 0.6, y: 0.95, peso: 0.28, modelo: 9 },
  { x: 0.18, y: 0.98, peso: 0.28, modelo: 7 }
];

export function construirPiezas(cantidad = 18, semilla = 20261214, microRelieve?: Texture | null, madera?: Texture | null): EscenaDePiezas {
  const azar = azarEstable(semilla);
  const { modelos, geometrias } = catalogoDeModelos();
  const materiales = METALES.map(receta => new MeshStandardMaterial({
    color: receta.color,
    metalness: receta.metalness,
    roughness: receta.roughness,
    roughnessMap: microRelieve || null,
    envMapIntensity: 1.55
  }));
  const vidriosDeFoco: MeshStandardMaterial[] = [];
  const vidrio = new MeshStandardMaterial({
    color: VIDRIO.color,
    metalness: 0.0,
    roughness: VIDRIO.roughness,
    emissive: 0xffdca8,
    emissiveIntensity: 0.3,
    envMapIntensity: 1.3
  });
  const mangos = MANGOS.map((receta, indice) => new MeshStandardMaterial({
    // El ultimo es la madera: lleva su veta, y entonces el color base sube a
    // blanco para no teñirla dos veces.
    color: indice === 2 && madera ? 0xffffff : receta.color,
    map: indice === 2 ? madera || null : null,
    metalness: 0.02,
    roughness: receta.roughness,
    roughnessMap: microRelieve || null,
    envMapIntensity: 0.42
  }));
  // La goma del cable va aparte, no como un mango mas: un mango es liso y
  // brillante, y con el brillo del estudio el cable salia gris claro en vez
  // de negro. Esta es mate de verdad y apenas devuelve el entorno.
  const goma = new MeshStandardMaterial({
    color: 0x141210,
    metalness: 0,
    roughness: 0.88,
    roughnessMap: microRelieve || null,
    envMapIntensity: 0.16
  });
  const metalHueco = new MeshStandardMaterial({
    color: 0x322f2b,
    metalness: 0.55,
    roughness: 0.78,
    roughnessMap: microRelieve || null,
    envMapIntensity: 0.3,
    side: DoubleSide
  });


  const grupo = new Group();
  const piezas: PiezaFlotante[] = [];
  const sitios = COMPOSICION.slice(0, cantidad);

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
    const sitio = sitios[i];
    const modelo = modelos[sitio.modelo];
    const material = modelo.herramienta
      ? materiales[modelo.metalIndice === undefined ? 1 : modelo.metalIndice]
      : materiales[turnos[i]];
    const mango = mangos[modelo.mangoIndice === undefined ? turnos[i] % mangos.length : modelo.mangoIndice];

    const esFoco = modelo.partes.some(parte => parte.vidrio);
    const vidrioPieza = esFoco ? vidrio.clone() : null;
    if (vidrioPieza) { vidriosDeFoco.push(vidrioPieza); }

    const interior = new Group();
    for (const parte of modelo.partes) {
      const malla = new Mesh(
        parte.geometria,
        parte.cable ? goma
          : parte.hueco ? metalHueco
          : parte.vidrio ? (vidrioPieza || vidrio)
          : parte.mango ? mango : material
      );
      if (parte.cable) { malla.name = 'cable'; }
      malla.castShadow = true;
      malla.receiveShadow = true;
      interior.add(malla);
    }
    interior.position.y = modelo.centrado;
    interior.rotation.x = modelo.inclinacion || 0;

    const objeto = new Group();
    objeto.add(interior);

    const alturaBase = sitio.y * 1.74;
    // Lo grande esta cerca: el peso manda sobre el tamano y sobre la distancia
    // a la vez, que es lo que convierte un reparto plano en un espacio.
    objeto.position.set(0, alturaBase, (sitio.peso - 0.52) * 2.1);
    // Una pieza plana muy inclinada se lee como una cuchilla, no como lo que
    // es: se le cierra el abanico para que siempre de la cara.
    // A la principal se le cierra mas el abanico: tiene que leerse limpia.
    const abanico = sitio.peso > 0.9 ? 0.3 : modelo.plano ? 0.4 : 0.66;
    const poseX = entre(azar, -abanico, abanico);
    const poseY = modelo.plano ? entre(azar, -abanico, abanico) : entre(azar, 0, Math.PI * 2);
    const poseZ = entre(azar, -abanico, abanico);
    objeto.rotation.set(poseX, poseY, poseZ);
    objeto.scale.setScalar((0.54 + sitio.peso * 1.1) * modelo.escala);

    grupo.add(objeto);
    piezas.push({
      objeto,
      foco: vidrioPieza || undefined,
      desfaseFoco: vidrioPieza ? (vidriosDeFoco.length - 1) * (CICLO_DEL_FOCO / 2) : undefined,
      movimiento: {
        fraccionX: sitio.x,
        poseX,
        poseY,
        poseZ,
        giroY: modelo.plano ? 0 : entre(azar, -0.16, 0.16),
        balanceoY: modelo.plano ? entre(azar, 0.14, 0.34) : 0,
        balanceo: entre(azar, 0.08, modelo.plano ? 0.16 : 0.26),
        amplitud: entre(azar, 0.035, 0.095),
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
      mangos.forEach(material => material.dispose());
      vidrio.dispose();
      metalHueco.dispose();
      goma.dispose();
      vidriosDeFoco.forEach(material => material.dispose());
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
    pieza.objeto.rotation.y = m.poseY + m.giroY * tiempo
      + Math.sin(tiempo * m.velocidad * 0.7 + m.desfase) * m.balanceoY;
    pieza.objeto.rotation.x = m.poseX + Math.sin(tiempo * m.velocidad * 1.25 + m.desfase) * m.balanceo;
    pieza.objeto.rotation.z = m.poseZ + Math.cos(tiempo * m.velocidad * 0.85 + m.desfase) * m.balanceo * 0.62;
    pieza.objeto.position.y = m.alturaBase + Math.sin(tiempo * m.velocidad + m.desfase) * m.amplitud;
    if (pieza.foco) { pieza.foco.emissiveIntensity = brilloDelFoco(tiempo + (pieza.desfaseFoco || 0)); }
  }
}
