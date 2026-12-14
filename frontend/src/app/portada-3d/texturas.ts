/**
 * Las texturas que cuece la portada, aparte del componente.
 *
 * Son tres hornos independientes: dibujan en un lienzo y devuelven una
 * textura, sin saber nada de Angular, del bucle de dibujo ni de la escena.
 * Mientras vivian dentro del componente eran 142 de sus 370 lineas y le daban
 * un segundo oficio: dibujar la escena y, ademas, fabricar los materiales con
 * que se dibuja. Separadas, el componente solo orquesta, y cada horno se
 * puede probar y cambiar por su cuenta.
 */
import {
  CanvasTexture,
  EquirectangularReflectionMapping,
  PMREMGenerator,
  RepeatWrapping,
  sRGBEncoding,
  Texture,
  WebGLRenderer
} from 'three';

/**
 * El cielo que refleja el metal, y lo que de verdad lo convierte en metal.
 *
 * Mitad superior clara y mitad inferior oscura: ese salto es el que dibuja el
 * borde brillante y el flanco en sombra de cada pieza. Un cielo todo claro
 * las dejaria planas sobre el papel.
 */
export function cocinarEntorno(renderizador: WebGLRenderer): Texture | null {
  const lienzo = document.createElement('canvas');
  lienzo.width = 1024;
  lienzo.height = 512;
  const pincel = lienzo.getContext('2d');
  if (!pincel) { return null; }

  // Un metal no tiene color propio: devuelve lo que tiene delante. Si el
  // mundo que refleja es liso, cada cara plana sale de un color plano y la
  // pieza parece de plastico. Por eso el estudio lleva paneles, huecos
  // oscuros entre ellos y un horizonte duro: estructura a la que agarrarse.
  const cielo = pincel.createLinearGradient(0, 0, 0, 512);
  cielo.addColorStop(0, '#ffffff');
  cielo.addColorStop(0.13, '#f4f1ea');
  cielo.addColorStop(0.21, '#716a5e');
  cielo.addColorStop(0.3, '#fcf9f2');
  cielo.addColorStop(0.42, '#8d8579');
  cielo.addColorStop(0.49, '#4a443d');
  cielo.addColorStop(0.5, '#3b342c');
  cielo.addColorStop(0.63, '#4e463c');
  cielo.addColorStop(0.73, '#6f6457');
  cielo.addColorStop(0.85, '#443c33');
  cielo.addColorStop(1, '#554b42');
  pincel.fillStyle = cielo;
  pincel.fillRect(0, 0, 1024, 512);

  const difuminado = pincel as any;
  const antes = difuminado.filter;
  try { difuminado.filter = 'blur(4px)'; } catch (sinFiltro) { /* sin desenfoque sigue valiendo */ }

  // Paneles de luz, con sus huecos. El filo entre uno y otro es lo que deja
  // la raya de brillo que uno reconoce como metal pulido.
  pincel.fillStyle = '#ffffff';
  pincel.fillRect(60, 10, 230, 86);
  pincel.fillRect(430, 4, 200, 74);
  pincel.fillStyle = '#fff2dc';
  pincel.fillRect(760, 18, 180, 66);
  pincel.fillStyle = '#ffffff';
  pincel.fillRect(0, 150, 1024, 16);
  pincel.fillRect(0, 196, 1024, 7);

  // Banderas: lo oscuro de arriba es tan necesario como la luz. Sin ello
  // el reflejo no tiene contraste y la pieza se queda lavada.
  pincel.fillStyle = '#4e4840';
  pincel.fillRect(300, 0, 58, 128);
  pincel.fillRect(650, 6, 44, 110);
  pincel.fillStyle = '#39342d';
  pincel.fillRect(960, 0, 40, 120);

  // Rebote del suelo, en franjas: un ciclorama real no devuelve luz plana.
  pincel.fillStyle = '#8c8072';
  pincel.fillRect(0, 366, 1024, 20);
  pincel.fillStyle = '#6a5f53';
  pincel.fillRect(0, 404, 1024, 11);
  try { difuminado.filter = antes || 'none'; } catch (sinFiltro) { /* nada que restaurar */ }

  const textura = new CanvasTexture(lienzo);
  textura.encoding = sRGBEncoding;
  textura.mapping = EquirectangularReflectionMapping;
  const generador = new PMREMGenerator(renderizador);
  const destino = generador.fromEquirectangular(textura);
  textura.dispose();
  generador.dispose();
  return destino.texture;
}

/**
 * Pulido desigual.
 *
 * Un metal con la misma rugosidad en toda su superficie se lee como plastico,
 * porque en el mundo real no existe. Estas manchas suaves hacen que el reflejo
 * se afile en unas zonas y se abra en otras, que es lo que da el aspecto de
 * pieza usada en vez de maqueta.
 */
export function cocinarMicroRelieve(): Texture | null {
  const lienzo = document.createElement('canvas');
  lienzo.width = 256;
  lienzo.height = 256;
  const pincel = lienzo.getContext('2d');
  if (!pincel) { return null; }
  pincel.fillStyle = '#808080';
  pincel.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 460; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const radio = 5 + Math.random() * 32;
    const tono = Math.random() > 0.5 ? '255,255,255' : '0,0,0';
    const mancha = pincel.createRadialGradient(x, y, 0, x, y, radio);
    mancha.addColorStop(0, 'rgba(' + tono + ',0.15)');
    mancha.addColorStop(1, 'rgba(' + tono + ',0)');
    pincel.fillStyle = mancha;
    pincel.fillRect(x - radio, y - radio, radio * 2, radio * 2);
  }
  const textura = new CanvasTexture(lienzo);
  textura.wrapS = RepeatWrapping;
  textura.wrapT = RepeatWrapping;
  textura.repeat.set(3, 3);
  return textura;
}

/**
 * Veta de la madera.
 *
 * Un marron plano se lee como plastico pintado. La madera se reconoce por
 * las lineas, y por que no son regulares: unas se juntan, otras se abren,
 * y de vez en cuando aparece una mas oscura. En un cuerpo de revolucion la
 * coordenada vertical de la textura corre a lo largo de la pieza, asi que
 * las lineas van verticales para que la veta siga el mango.
 */
export function cocinarMadera(): Texture | null {
  const lienzo = document.createElement('canvas');
  lienzo.width = 256;
  lienzo.height = 256;
  const pincel = lienzo.getContext('2d');
  if (!pincel) { return null; }
  pincel.fillStyle = '#b2834f';
  pincel.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 1) {
    const onda = Math.sin(x * 0.19) * 0.5 + Math.sin(x * 0.047 + 1.3) * 0.5;
    const tono = 0.5 + onda * 0.28 + (Math.random() - 0.5) * 0.14;
    // Fresno, que es la madera de los mangos: miel claro, no nogal.
    const claro = Math.round(150 + tono * 62);
    const medio = Math.round(112 + tono * 48);
    const oscuro = Math.round(68 + tono * 36);
    pincel.fillStyle = 'rgb(' + claro + ',' + medio + ',' + oscuro + ')';
    pincel.fillRect(x, 0, 1, 256);
  }
  // Vetas marcadas, las que de verdad delatan que es madera.
  for (let i = 0; i < 16; i++) {
    const x = Math.random() * 256;
    const ancho = 0.8 + Math.random() * 2.4;
    pincel.fillStyle = 'rgba(92,58,24,' + (0.1 + Math.random() * 0.15).toFixed(2) + ')';
    pincel.fillRect(x, 0, ancho, 256);
  }
  const textura = new CanvasTexture(lienzo);
  textura.encoding = sRGBEncoding;
  textura.wrapS = RepeatWrapping;
  textura.wrapT = RepeatWrapping;
  textura.repeat.set(2, 1);
  return textura;
}

/**
 * El halo del foco.
 *
 * Una luz puntual no basta: en este modelo de materiales un metal casi no
 * responde a la luz directa, solo a lo que refleja, asi que el foco podia
 * encenderse sin que se notara en el resto del cuadro. El halo es lo que de
 * verdad se ve: un degradado caliente que se suma a lo que hay debajo, crece
 * con el fogonazo y se apaga con el.
 */
export function cocinarHalo(): Texture | null {
  const lienzo = document.createElement('canvas');
  lienzo.width = 256;
  lienzo.height = 256;
  const pincel = lienzo.getContext('2d');
  if (!pincel) { return null; }
  const luz = pincel.createRadialGradient(128, 128, 0, 128, 128, 128);
  luz.addColorStop(0, 'rgba(255,246,228,1)');
  luz.addColorStop(0.16, 'rgba(255,226,170,0.76)');
  luz.addColorStop(0.38, 'rgba(255,201,126,0.3)');
  luz.addColorStop(0.68, 'rgba(255,186,110,0.07)');
  luz.addColorStop(1, 'rgba(255,180,105,0)');
  pincel.fillStyle = luz;
  pincel.fillRect(0, 0, 256, 256);
  const textura = new CanvasTexture(lienzo);
  textura.encoding = sRGBEncoding;
  return textura;
}
