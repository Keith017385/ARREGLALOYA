-- Ejecutar después de 14 y 16, con el propietario del esquema.
BEGIN;
CREATE TABLE IF NOT EXISTS arreglalo.cancelacion_en_revision (
  reserva_id bigint PRIMARY KEY REFERENCES arreglalo.reserva,
  declaracion_id bigint UNIQUE NOT NULL REFERENCES arreglalo.declaracion_anticipo,
  actor_id bigint NOT NULL REFERENCES arreglalo.usuario,
  motivo text NOT NULL CHECK (length(trim(motivo)) BETWEEN 10 AND 1000),
  solicitada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  resultado text CHECK (resultado IN ('con_abono','sin_abono')),
  resuelta_en timestamptz,
  administrador_id bigint REFERENCES arreglalo.usuario,
  CHECK ((resultado IS NULL AND resuelta_en IS NULL AND administrador_id IS NULL)
      OR (resultado IS NOT NULL AND resuelta_en IS NOT NULL AND administrador_id IS NOT NULL))
);

-- Una conciliación con abono contabiliza el dinero sin pasar por el estado reservada.
CREATE OR REPLACE FUNCTION arreglalo.proteger_cancelacion_en_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path = arreglalo, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM cancelacion_en_revision WHERE reserva_id=NEW.reserva_id) THEN
    IF EXISTS (SELECT 1 FROM cancelacion_en_revision WHERE reserva_id=NEW.reserva_id AND resultado='con_abono') THEN
      RETURN NULL;
    END IF;
    RAISE EXCEPTION 'Cancelación en revisión. Actualiza la bandeja.' USING ERRCODE='P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS proteger_cancelacion_en_revision ON arreglalo.reserva;
CREATE TRIGGER proteger_cancelacion_en_revision BEFORE UPDATE OF estado ON arreglalo.reserva
FOR EACH ROW WHEN (OLD.estado='pendiente_anticipo' AND NEW.estado='reservada')
EXECUTE FUNCTION arreglalo.proteger_cancelacion_en_revision();

-- La fecha de conciliación sirve para sumar movimientos. El plazo de dos horas
-- se mide cuando el participante pidió cancelar, antes de la espera administrativa.
CREATE OR REPLACE FUNCTION arreglalo.causal_al_solicitar_cancelacion() RETURNS trigger
LANGUAGE plpgsql SET search_path = arreglalo, pg_temp AS $$
DECLARE solicitud cancelacion_en_revision;
BEGIN
  SELECT * INTO solicitud FROM cancelacion_en_revision WHERE reserva_id=NEW.reserva_id;
  IF FOUND THEN
    IF solicitud.resultado IS NULL OR solicitud.actor_id<>NEW.actor_id THEN
      RAISE EXCEPTION 'Cancelación en revisión. Actualiza la bandeja.';
    END IF;
    IF NEW.causal_declarada IN ('cliente_anticipada','cliente_tardia') THEN
      NEW.causal_declarada := CASE WHEN (SELECT inicio_programado FROM reserva WHERE reserva_id=NEW.reserva_id)
        - solicitud.solicitada_en >= interval '2 hours' THEN 'cliente_anticipada' ELSE 'cliente_tardia' END;
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS plazo_cancelacion_en_revision ON arreglalo.cancelacion;
CREATE TRIGGER plazo_cancelacion_en_revision BEFORE INSERT ON arreglalo.cancelacion
FOR EACH ROW EXECUTE FUNCTION arreglalo.causal_al_solicitar_cancelacion();

-- Conservar las reglas instaladas y corregir solo la comisión sin ingreso.
DO $$
DECLARE vista text := pg_get_viewdef('arreglalo.v_liquidacion_cancelacion'::regclass, true);
BEGIN
  IF position('b.recibido = 0' in vista)>0 OR position('b.recibido = 0::numeric' in vista)>0 THEN RETURN; END IF;
  IF position('ELSE b.comision' in vista)>0 THEN
    EXECUTE 'CREATE OR REPLACE VIEW arreglalo.v_liquidacion_cancelacion AS ' ||
      replace(vista,'ELSE b.comision','WHEN b.recibido = 0 THEN 0::numeric ELSE b.comision');
  ELSE
    RAISE EXCEPTION 'Revisar definición de v_liquidacion_cancelacion antes de instalar E13';
  END IF;
END $$;
COMMIT;
