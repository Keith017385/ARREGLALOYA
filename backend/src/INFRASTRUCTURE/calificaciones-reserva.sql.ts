// Una reserva puede tener varias calificaciones. Cada una conserva sus propias
// respuestas y reportes. El texto completo se consulta en el detalle autorizado.
export function calificacionesReserva(alias: 'vc' | 'r'): string {
  return `COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', cal.calificacion_id::text, 'puntuacion', ultima.puntuacion,
      'tieneOpinion', (ultima.opinion ~ '[^[:space:]]') IS TRUE
    ) ORDER BY cal.calificacion_id DESC)
    FROM arreglalo.calificacion cal
    JOIN LATERAL (
      SELECT version.puntuacion, version.opinion
      FROM arreglalo.version_calificacion version
      WHERE version.calificacion_id = cal.calificacion_id
      ORDER BY version.version DESC LIMIT 1
    ) ultima ON true
    WHERE cal.reserva_id = ${alias}.reserva_id AND ${alias}.estado = 'finalizada'
      AND NOT EXISTS (SELECT 1 FROM arreglalo.opinion_invalidada oi
                      WHERE oi.calificacion_id = cal.calificacion_id)
  ), '[]'::jsonb) AS calificaciones`;
}
