BEGIN;

ALTER TABLE arreglalo.reserva ADD COLUMN IF NOT EXISTS descuento_fidelidad numeric(16,2)
  NOT NULL DEFAULT 0 CHECK (descuento_fidelidad >= 0);

CREATE OR REPLACE FUNCTION arreglalo.descuento_fidelidad(p_cliente bigint, p_precio numeric)
RETURNS numeric LANGUAGE sql STABLE
SET search_path TO 'arreglalo', 'pg_temp'
AS $$
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM v_contratacion
    WHERE cliente_id = p_cliente AND estado = 'finalizada'
    OFFSET 4 LIMIT 1
  ) THEN round(p_precio * 0.10, 2) ELSE 0 END;
$$;

CREATE OR REPLACE FUNCTION arreglalo.fijar_descuento_fidelidad() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'arreglalo', 'pg_temp'
AS $$
BEGIN
  SELECT descuento_fidelidad(s.cliente_id,
    round((c.mano_obra + c.materiales + c.transporte) *
      (1 + CASE WHEN s.urgente THEN rf.tasa_urgencia ELSE 0 END), 2))
  INTO STRICT NEW.descuento_fidelidad
  FROM cotizacion c JOIN visita USING (visita_id) JOIN oferta USING (oferta_id)
  JOIN solicitud s USING (solicitud_id) JOIN regla_financiera rf USING (regla_id)
  WHERE c.cotizacion_id = NEW.cotizacion_id;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER fijar_descuento_fidelidad
BEFORE INSERT ON arreglalo.reserva FOR EACH ROW EXECUTE FUNCTION arreglalo.fijar_descuento_fidelidad();

CREATE OR REPLACE FUNCTION arreglalo.precio_reserva(p_reserva bigint, p_hasta timestamp with time zone DEFAULT clock_timestamp()) RETURNS numeric
    LANGUAGE sql STABLE
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
 SELECT round((v.mano_obra+v.materiales+v.transporte) *
  (1+CASE WHEN v.urgente THEN rf.tasa_urgencia ELSE 0 END),2)
  - r.descuento_fidelidad
  + coalesce((SELECT sum(m.importe_variacion) FROM modificacion_precio m
      JOIN decision_modificacion dm USING(modificacion_id)
      WHERE m.reserva_id=v.reserva_id AND dm.decision='aceptada' AND dm.decidida_en<=p_hasta),0)
 FROM v_contratacion v JOIN reserva r USING(reserva_id) JOIN regla_financiera rf USING(regla_id) WHERE v.reserva_id=p_reserva; $$;

COMMIT;
