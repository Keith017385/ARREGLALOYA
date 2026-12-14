/**
 * Qué es una imagen válida para esta aplicación.
 *
 * La regla es una sola y la comparten tres funciones distintas: las evidencias
 * de una revisión postservicio, el QR de pago y la foto de perfil. Vive en CORE
 * porque la base la vuelve a exigir en cada tabla que guarda una imagen (tipo
 * MIME, tamaño y largo del nombre). La capa API solo traduce el incumplimiento
 * a un código HTTP y la capa INFRASTRUCTURE solo persiste: ninguna de las dos
 * decide qué es una imagen aceptable.
 */

/** Imagen tal como llega del formulario, antes de comprobarla. */
export interface ArchivoAdjunto {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

/** Imagen ya comprobada, lista para persistir. */
export interface ImagenAdjunta {
  nombreArchivo: string;
  mimeType: string;
  contenido: Buffer;
}

export const TAMANO_MAXIMO_IMAGEN = 5 * 1024 * 1024;
export const LARGO_MAXIMO_NOMBRE = 180;
export const TAMANO_MINIMO_IMAGEN = 8;

const FIRMA_PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const TIPOS_JPEG = ['image/jpeg', 'image/jpg'];

/**
 * Comprueba que el contenido sea de verdad la imagen que el tipo MIME declara.
 * Quien envía el formulario elige el tipo MIME, así que se leen los primeros
 * bytes del archivo en lugar de confiar en la cabecera.
 */
export function esImagenDeclarada(archivo: ArchivoAdjunto): boolean {
  const bytes = archivo.buffer;
  if (bytes.length < FIRMA_PNG.length) return false;
  if (archivo.mimetype === 'image/png') {
    return bytes.subarray(0, FIRMA_PNG.length).equals(FIRMA_PNG);
  }
  if (TIPOS_JPEG.indexOf(archivo.mimetype) >= 0) {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  return false;
}

/**
 * Devuelve la imagen lista para persistir.
 * @throws Error con el motivo concreto si incumple una regla.
 */
export function prepararImagen(archivo: ArchivoAdjunto): ImagenAdjunta {
  const nombre = archivo.originalname?.trim() ?? '';
  if (nombre.length < 1 || nombre.length > LARGO_MAXIMO_NOMBRE) {
    throw new Error(`El nombre del archivo debe tener entre 1 y ${LARGO_MAXIMO_NOMBRE} caracteres.`);
  }
  if (archivo.buffer.length > TAMANO_MAXIMO_IMAGEN) {
    throw new Error('La imagen debe pesar como máximo 5 MB.');
  }
  if (archivo.buffer.length < TAMANO_MINIMO_IMAGEN || !esImagenDeclarada(archivo)) {
    throw new Error('El archivo debe ser una imagen PNG o JPG válida.');
  }
  return {
    nombreArchivo: archivo.originalname,
    mimeType: archivo.mimetype,
    contenido: archivo.buffer,
  };
}
