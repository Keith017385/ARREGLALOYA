/**
 * Importes iniciales para ambos participantes. Los alias c, s, d y r son
 * cotización, solicitud, decisión y reserva. Una reserva conserva incluso
 * un descuento de cero. Las variaciones posteriores se liquidan aparte.
 */
export const RESUMEN_FIDELIDAD = `
  LEFT JOIN LATERAL (
    SELECT base AS "precioBase", descuento AS "descuentoFidelidad",
      base - descuento AS precio,
      round((base - descuento) * rf.tasa_anticipo, 2) AS anticipo,
      rf.tasa_comision
    FROM arreglalo.regla_financiera rf
    CROSS JOIN LATERAL (SELECT round((c.mano_obra + c.materiales + c.transporte) *
      CASE WHEN s.urgente THEN 1 + rf.tasa_urgencia ELSE 1 END, 2) AS base) monto
    CROSS JOIN LATERAL (SELECT COALESCE(r.descuento_fidelidad,
      arreglalo.descuento_fidelidad(s.cliente_id, monto.base)) AS descuento) fidelidad
    WHERE rf.regla_id = c.regla_id AND d.decision = 'aceptada'
  ) resumen ON true`;
