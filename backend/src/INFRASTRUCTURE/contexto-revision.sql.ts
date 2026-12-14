/**
 * Encadenado que recupera el servicio original del que nace una revisión
 * postservicio: reserva finalizada -> cotización -> visita -> oferta ->
 * solicitud, y los servicios que se pidieron entonces.
 *
 * Es el mismo recorrido para el panel de oportunidades y para el de ofertas y
 * trabajos del trabajador, así que vive en un solo sitio. Las dos consultas que
 * lo usan parten de `arreglalo.solicitud s`, y los alias que define son `ro`,
 * `cro`, `vro`, `oro`, `so` y `original_servicios`.
 */
export const JOINS_CONTEXTO_REVISION = `
      LEFT JOIN arreglalo.reserva ro ON ro.reserva_id = s.reserva_origen_id
      LEFT JOIN arreglalo.cotizacion cro ON cro.cotizacion_id = ro.cotizacion_id
      LEFT JOIN arreglalo.visita vro ON vro.visita_id = cro.visita_id
      LEFT JOIN arreglalo.oferta oro ON oro.oferta_id = vro.oferta_id
      LEFT JOIN arreglalo.solicitud so ON so.solicitud_id = oro.solicitud_id
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('categoria', cat.nombre, 'descripcion', ss0.descripcion)
          ORDER BY ss0.numero) AS servicios
        FROM arreglalo.servicio_solicitado ss0 JOIN arreglalo.categoria cat USING (categoria_id)
        WHERE ss0.solicitud_id = so.solicitud_id
      ) original_servicios ON true`;

/** Total cobrado en el servicio original, o NULL si la reserva no tiene cotización. */
export const TOTAL_SERVICIO_ANTERIOR = `
        CASE WHEN cro.cotizacion_id IS NULL THEN NULL ELSE
          (cro.mano_obra + cro.materiales + cro.transporte)::float END`;
