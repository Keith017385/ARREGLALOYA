BEGIN;

ALTER TABLE arreglalo.declaracion_anticipo
  ALTER COLUMN referencia DROP NOT NULL,
  ALTER COLUMN fecha_transferencia DROP NOT NULL;

ALTER TABLE arreglalo.declaracion_anticipo
  DROP CONSTRAINT IF EXISTS declaracion_anticipo_referencia_check;

CREATE TABLE IF NOT EXISTS arreglalo.historial_declaracion_anticipo (
  historial_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  declaracion_id bigint NOT NULL
    REFERENCES arreglalo.declaracion_anticipo (declaracion_id) ON DELETE RESTRICT,
  actor_id bigint NOT NULL
    REFERENCES arreglalo.usuario (usuario_id) ON DELETE RESTRICT,
  accion text NOT NULL
    CHECK (accion IN ('comprobante_recibido', 'comprobante_consultado', 'acreditada', 'rechazada')),
  referencia text,
  fecha_transferencia timestamptz,
  motivo text,
  registrada_en timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS historial_declaracion_anticipo_fecha_idx
  ON arreglalo.historial_declaracion_anticipo (registrada_en DESC, historial_id DESC);

COMMIT;
