/**
 * Reglas propias de las imágenes que el cliente adjunta a una solicitud de
 * revisión postservicio.
 *
 * Lo que hace válida a una imagen cualquiera vive en `imagen-adjunta.ts` y lo
 * comparten el QR de pago y la foto de perfil. Aquí queda solo lo específico de
 * una revisión: cuántas se admiten.
 */
import {
  ArchivoAdjunto,
  ImagenAdjunta,
  LARGO_MAXIMO_NOMBRE,
  TAMANO_MAXIMO_IMAGEN,
  esImagenDeclarada,
  prepararImagen,
} from './imagen-adjunta';

export { ArchivoAdjunto, LARGO_MAXIMO_NOMBRE, esImagenDeclarada };

/** Imagen ya comprobada, lista para persistir. */
export type EvidenciaRevision = ImagenAdjunta;

export const EVIDENCIAS_MAXIMAS = 3;
export const TAMANO_MAXIMO_EVIDENCIA = TAMANO_MAXIMO_IMAGEN;

/**
 * Devuelve las evidencias listas para persistir.
 * @throws Error con el motivo concreto si alguna incumple una regla.
 */
export function prepararEvidencias(archivos: ArchivoAdjunto[]): EvidenciaRevision[] {
  if (archivos.length > EVIDENCIAS_MAXIMAS) {
    throw new Error(`Adjunta como máximo ${EVIDENCIAS_MAXIMAS} imágenes.`);
  }
  return archivos.map(prepararImagen);
}
