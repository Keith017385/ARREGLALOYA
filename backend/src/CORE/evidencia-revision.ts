/**
 * Reglas de dominio de las imágenes que el cliente adjunta a una solicitud de
 * revisión postservicio.
 *
 * Viven en CORE porque la base vuelve a exigirlas en
 * `arreglalo.evidencia_solicitud_revision` (tipo MIME, tamaño y largo del
 * nombre). La capa API solo traduce el incumplimiento a un código HTTP y la
 * capa INFRASTRUCTURE solo las persiste: ninguna de las dos decide qué es una
 * evidencia válida.
 */

/** Imagen ya comprobada, lista para persistir. */
export interface EvidenciaRevision {
  nombreArchivo: string;
  mimeType: string;
  contenido: Buffer;
}

/** Imagen tal como llega del formulario, antes de comprobarla. */
export interface ArchivoAdjunto {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

export const EVIDENCIAS_MAXIMAS = 3;
export const TAMANO_MAXIMO_EVIDENCIA = 5 * 1024 * 1024;
export const LARGO_MAXIMO_NOMBRE = 180;

const FIRMA_PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const TIPOS_JPEG = ['image/jpeg', 'image/jpg'];

/**
 * Comprueba que el contenido sea de verdad la imagen que el tipo MIME declara.
 * Un cliente puede enviar cualquier tipo MIME, así que se leen los primeros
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

function nombreValido(nombre: string): boolean {
  const limpio = nombre.trim();
  return limpio.length >= 1 && limpio.length <= LARGO_MAXIMO_NOMBRE;
}

/**
 * Devuelve las evidencias listas para persistir.
 * @throws Error con el motivo concreto si alguna incumple una regla.
 */
export function prepararEvidencias(archivos: ArchivoAdjunto[]): EvidenciaRevision[] {
  if (archivos.length > EVIDENCIAS_MAXIMAS) {
    throw new Error(`Adjunta como máximo ${EVIDENCIAS_MAXIMAS} imágenes.`);
  }
  for (const archivo of archivos) {
    if (!nombreValido(archivo.originalname)) {
      throw new Error(`El nombre de cada archivo debe tener entre 1 y ${LARGO_MAXIMO_NOMBRE} caracteres.`);
    }
    if (archivo.buffer.length > TAMANO_MAXIMO_EVIDENCIA) {
      throw new Error('Cada imagen debe pesar como máximo 5 MB.');
    }
    if (!esImagenDeclarada(archivo)) {
      throw new Error('Cada archivo debe ser una imagen PNG o JPG válida.');
    }
  }
  return archivos.map(archivo => ({
    nombreArchivo: archivo.originalname,
    mimeType: archivo.mimetype,
    contenido: archivo.buffer,
  }));
}
