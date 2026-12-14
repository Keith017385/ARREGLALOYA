/** Estrellas de la escala de calificación, de 1 a 5. */
export const ESCALA_ESTRELLAS: ReadonlyArray<number> = [1, 2, 3, 4, 5];

/**
 * Convierte el promedio que devuelve la API, que llega como texto con
 * decimales (p. ej. "4.33"), en el número de estrellas que se pintan llenas.
 * Un valor ausente o no numérico se dibuja como cero estrellas.
 */
export function estrellasRedondeadas(puntuacion: string | number | null | undefined): number {
  const valor = Number(puntuacion);
  return Number.isFinite(valor) ? Math.max(0, Math.min(5, Math.round(valor))) : 0;
}
