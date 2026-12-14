BEGIN;
ALTER TABLE arreglalo.solicitud
  ADD COLUMN IF NOT EXISTS reserva_origen_id bigint;

ALTER TABLE arreglalo.cotizacion
  ADD COLUMN IF NOT EXISTS detalle_trabajo text;

DO $$ BEGIN
  ALTER TABLE arreglalo.solicitud
    ADD CONSTRAINT solicitud_reserva_origen_id_fkey
    FOREIGN KEY (reserva_origen_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS solicitud_reserva_origen_idx
  ON arreglalo.solicitud (reserva_origen_id)
  WHERE reserva_origen_id IS NOT NULL;

COMMENT ON COLUMN arreglalo.solicitud.reserva_origen_id IS
  'Reserva finalizada que origina una solicitud independiente de revisión o mantenimiento.';

CREATE TABLE IF NOT EXISTS arreglalo.evidencia_solicitud_revision (
  evidencia_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  solicitud_id bigint NOT NULL REFERENCES arreglalo.solicitud(solicitud_id) ON DELETE RESTRICT,
  nombre_archivo text NOT NULL CHECK (char_length(btrim(nombre_archivo)) BETWEEN 1 AND 180),
  tipo_mime text NOT NULL CHECK (tipo_mime IN ('image/jpeg', 'image/jpg', 'image/png')),
  contenido bytea NOT NULL CHECK (octet_length(contenido) BETWEEN 8 AND 5242880),
  cargada_en timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS evidencia_solicitud_revision_solicitud_idx
  ON arreglalo.evidencia_solicitud_revision (solicitud_id, evidencia_id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ay_titular') THEN
    GRANT SELECT, INSERT ON arreglalo.evidencia_solicitud_revision TO ay_titular;
  END IF;
END $$;

COMMENT ON TABLE arreglalo.evidencia_solicitud_revision IS
  'Imágenes opcionales adjuntas por el cliente a una solicitud de revisión postservicio.';

CREATE OR REPLACE FUNCTION arreglalo.validar_cotizacion() RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'arreglalo', 'pg_temp'
AS $$
DECLARE v arreglalo.visita;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    RAISE EXCEPTION 'La cotización es versionada e inmutable; emitir otra versión';
  END IF;
  SELECT * INTO STRICT v FROM arreglalo.visita WHERE visita_id = NEW.visita_id;
  IF v.estado = 'realizada' AND v.realizada_en <= NEW.emitida_en THEN RETURN NEW; END IF;
  IF v.estado = 'programada' AND v.programada_en > NEW.emitida_en AND EXISTS (
    SELECT 1 FROM arreglalo.oferta o JOIN arreglalo.solicitud s USING (solicitud_id)
    WHERE o.oferta_id = v.oferta_id AND s.reserva_origen_id IS NOT NULL
  ) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'La cotización requiere inspección realizada o una visita de revisión postservicio programada';
END;
$$;
COMMIT;
