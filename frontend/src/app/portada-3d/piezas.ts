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

/**
 * Agarres. No todo en una caja de herramientas es metal, y esa mezcla de goma
 * y madera contra el acero es parte de lo que hace que se lea como real.
 */
const MANGOS = [
  { color: 0x5a2316, roughness: 0.48 },
  { color: 0x23211e, roughness: 0.64 },
  { color: 0x6b4420, roughness: 0.56 }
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

/** Una parte del modelo. `mango` la saca del metal y la pasa a goma o madera. */
interface Parte {
  geometria: BufferGeometry;
  mango?: boolean;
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
  const arandelaGeo = prisma(perforar(circulo(0.176), 0.083), 0.04, 0.0095, false);

  // Tornillo: cabeza avellanada, cuello cónico, punta y rosca.
  const tornilloGeo = new LatheGeometry([
    new Vector2(0, 0.285), new Vector2(0.075, 0.285), new Vector2(0.128, 0.277),
    new Vector2(0.144, 0.263), new Vector2(0.146, 0.247), new Vector2(0.074, 0.193),
    new Vector2(0.057, 0.174), new Vector2(0.057, -0.152), new Vector2(0.03, -0.236),
    new Vector2(0, -0.278)
  ], 32);
  const hiloTornillo = rosca(0.0615, 0.31, 13, 0.008, 0.152);

  // --- Herramientas ---------------------------------------------------------
  // Unas tuercas no dicen a que se dedica la casa. Estas tres si: la llana es
  // albanileria, el destornillador electricidad, y el codo roscado plomeria.
  // Se modelan con el mismo listan que los tornillos (chaflan, revolucion y
  // rosca) para que no canten al lado de ellos.

  // Llana de albanil: hoja que se afila hacia la punta, puente y agarre encima.
  const hojaLlana = new Shape();
  hojaLlana.moveTo(-0.46, -0.21);
  hojaLlana.quadraticCurveTo(-0.52, 0, -0.46, 0.21);
  hojaLlana.lineTo(0.16, 0.135);
  hojaLlana.quadraticCurveTo(0.5, 0.05, 0.5, 0);
  hojaLlana.quadraticCurveTo(0.5, -0.05, 0.16, -0.135);
  hojaLlana.closePath();
  const llanaHoja = prisma(hojaLlana, 0.026, 0.009, false);
  const puente = new LatheGeometry([
    new Vector2(0, 0), new Vector2(0.034, 0.012), new Vector2(0.034, 0.16), new Vector2(0, 0.172)
  ], 18);
  puente.rotateX(Math.PI / 2);
  puente.translate(-0.12, 0, 0.015);
  const agarreLlana = mangoCilindrico(0.44, 0.075, 0.18);
  agarreLlana.rotateZ(Math.PI / 2);
  agarreLlana.translate(-0.12, 0, 0.215);

  // Destornillador: agarre de goma, vastago de acero y punta plana de verdad.
  const agarreDestor = mangoCilindrico(0.54, 0.135, 0.2);
  agarreDestor.translate(0, 0.3, 0);
  const cuelloDestor = new LatheGeometry([
    new Vector2(0, 0.075), new Vector2(0.056, 0.06), new Vector2(0.042, 0.015), new Vector2(0.038, -0.02)
  ], 22);
  const vastagoDestor = new LatheGeometry([
    new Vector2(0.038, -0.02), new Vector2(0.038, -0.46), new Vector2(0.034, -0.5)
  ], 22);
  const puntaDestor = new LatheGeometry([
    new Vector2(0.034, -0.5), new Vector2(0.05, -0.57), new Vector2(0.05, -0.64), new Vector2(0, -0.645)
  ], 20);
  puntaDestor.scale(1.5, 1, 0.4);

  // Codo de tuberia: cuarto de vuelta con sus dos collarines roscados.
  const codo = new TorusGeometry(0.3, 0.092, 18, 26, Math.PI / 2);
  const perfilCollar = [
    new Vector2(0.092, 0), new Vector2(0.126, 0.008), new Vector2(0.126, 0.082), new Vector2(0.092, 0.09)
  ];
  const collarA = new LatheGeometry(perfilCollar, 26);
  collarA.rotateX(Math.PI);
  collarA.translate(0.3, 0, 0);
  const collarB = new LatheGeometry(perfilCollar, 26);
  collarB.rotateZ(Math.PI / 2);
  collarB.translate(0, 0.3, 0);
  const hiloCodo = rosca(0.1, 0.07, 3, 0.011, -0.012);
  hiloCodo.translate(0.3, 0, 0);
  for (const g of [codo, collarA, collarB, hiloCodo]) { g.translate(-0.15, -0.15, 0); }

  return {
    geometrias,
    modelos: [
      {
        partes: [metal(llanaHoja), metal(puente), agarre(agarreLlana)],
        centrado: -0.08, escala: 0.78, herramienta: true, plano: true, inclinacion: -0.42
      },
      {
        partes: [agarre(agarreDestor), metal(cuelloDestor), metal(vastagoDestor), metal(puntaDestor)],
        centrado: 0.1, escala: 0.85, herramienta: true
      },
      {
        partes: [metal(codo), metal(collarA), metal(collarB), metal(hiloCodo)],
        centrado: 0, escala: 1.05, herramienta: true
      },
      { partes: [metal(cabezaPerno), metal(vastago), metal(hiloPerno)], centrado: 0.22, escala: 1 },
      { partes: [metal(tuercaGeo)], centrado: 0, escala: 1, plano: true },
      { partes: [metal(arandelaGeo)], centrado: 0, escala: 1, plano: true },
      { partes: [metal(tornilloGeo), metal(hiloTornillo)], centrado: 0, escala: 1 }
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
function repartir(azar: () => number, anchoX: number, altoY: number): Array<{ x: number; y: number }> {
  const columnas = 4;
  const filas = 3;
  const celdas: Array<{ x: number; y: number }> = [];
  for (let f = 0; f < filas; f++) {
    for (let c = 0; c < columnas; c++) {
      const centroX = ((c + 0.5) / columnas - 0.5) * 2 * anchoX;
      const centroY = ((f + 0.5) / filas - 0.5) * 2 * altoY;
      celdas.push({
        x: centroX + entre(azar, -0.3, 0.3) * (anchoX / columnas),
        y: centroY + entre(azar, -0.32, 0.32) * (altoY / filas)
      });
    }
  }
  return celdas;
}

export function construirPiezas(cantidad = 10, semilla = 20261214, microRelieve?: Texture | null): EscenaDePiezas {
  const azar = azarEstable(semilla);
  const { modelos, geometrias } = catalogoDeModelos();
  const materiales = METALES.map(receta => new MeshStandardMaterial({
    color: receta.color,
    metalness: receta.metalness,
    roughness: receta.roughness,
    roughnessMap: microRelieve || null,
    envMapIntensity: 1.85
  }));
  const mangos = MANGOS.map(receta => new MeshStandardMaterial({
    color: receta.color,
    metalness: 0.02,
    roughness: receta.roughness,
    roughnessMap: microRelieve || null,
    envMapIntensity: 0.42
  }));

  // Las herramientas van primero y siempre: son las que explican a que se
  // dedica la casa. La tornilleria rellena lo que quede.
  const herramientas = modelos.filter(modelo => modelo.herramienta);
  const tornilleria = modelos.filter(modelo => !modelo.herramienta);

  const grupo = new Group();
  const piezas: PiezaFlotante[] = [];
  // Las celdas van en orden de fila, cuatro por fila. Las herramientas ocupan
  // tres bien separadas y fuera de la ultima columna, que es la que se corta
  // contra el borde: una herramienta a medias no explica nada.
  const celdas = repartir(azar, 1, 1.76);
  const paraHerramientas = [1, 6, 8];
  const libres: number[] = [];
  for (let c = 0; c < celdas.length; c++) {
    if (paraHerramientas.indexOf(c) < 0) { libres.push(c); }
  }
  for (let i = libres.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    const guardado = libres[i];
    libres[i] = libres[j];
    libres[j] = guardado;
  }
  const sitios = [];
  for (let i = 0; i < cantidad; i++) {
    sitios.push(i < paraHerramientas.length ? celdas[paraHerramientas[i]] : celdas[libres[i - paraHerramientas.length]]);
  }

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
    const modelo = i < herramientas.length
      ? herramientas[i]
      : tornilleria[(i - herramientas.length) % tornilleria.length];
    const material = modelo.herramienta ? materiales[1] : materiales[turnos[i]];
    const mango = mangos[turnos[i] % mangos.length];

    const interior = new Group();
    for (const parte of modelo.partes) {
      const malla = new Mesh(parte.geometria, parte.mango ? mango : material);
      malla.castShadow = true;
      malla.receiveShadow = true;
      interior.add(malla);
    }
    interior.position.y = modelo.centrado;
    interior.rotation.x = modelo.inclinacion || 0;

    const objeto = new Group();
    objeto.add(interior);

    const sitio = sitios[i];
    const alturaBase = sitio.y;
    objeto.position.set(0, alturaBase, entre(azar, -2.3, 1.6));
    // Una pieza plana muy inclinada se lee como una cuchilla, no como lo que
    // es: se le cierra el abanico para que siempre de la cara.
    const abanico = modelo.plano ? 0.4 : 0.66;
    const poseX = entre(azar, -abanico, abanico);
    const poseY = modelo.plano ? entre(azar, -abanico, abanico) : entre(azar, 0, Math.PI * 2);
    const poseZ = entre(azar, -abanico, abanico);
    objeto.rotation.set(poseX, poseY, poseZ);
    objeto.scale.setScalar(entre(azar, 1.18, 1.56) * modelo.escala);

    grupo.add(objeto);
    piezas.push({
      objeto,
      movimiento: {
        fraccionX: sitio.x,
        poseX,
        poseY,
        poseZ,
        giroY: modelo.plano ? 0 : entre(azar, -0.21, 0.21),
        balanceoY: modelo.plano ? entre(azar, 0.14, 0.34) : 0,
        balanceo: entre(azar, 0.08, modelo.plano ? 0.16 : 0.26),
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
      mangos.forEach(material => material.dispose());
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
  }
}
