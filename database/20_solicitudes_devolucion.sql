BEGIN;

-- Devoluciones durante trabajos en curso. El silencio del trabajador se
-- registra al vencer el plazo y nunca constituye aceptación automática.
CREATE OR REPLACE FUNCTION arreglalo.calcular_fecha_habil(p_desde timestamptz, p_dias integer)
RETURNS timestamptz
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_fecha timestamptz := p_desde;
  v_contador integer := 0;
BEGIN
  WHILE v_contador < p_dias LOOP
    v_fecha := v_fecha + interval '1 day';
    IF extract(isodow FROM v_fecha) < 6 THEN
      v_contador := v_contador + 1;
    END IF;
  END LOOP;
  RETURN v_fecha;
END;
$$;

CREATE TABLE IF NOT EXISTS arreglalo.solicitud_devolucion (
  devolucion_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reserva_id bigint NOT NULL REFERENCES arreglalo.reserva (reserva_id) ON DELETE RESTRICT,
  cliente_id bigint NOT NULL REFERENCES arreglalo.usuario (usuario_id) ON DELETE RESTRICT,
  motivo_cliente text NOT NULL CHECK (char_length(btrim(motivo_cliente)) BETWEEN 10 AND 4000),
  incidente_en timestamptz,
  evidencia_cliente_nombre text,
  evidencia_cliente_mime text,
  evidencia_cliente bytea,
  estado text NOT NULL DEFAULT 'solicitada'
    CHECK (estado IN ('solicitada', 'esperando_trabajador', 'respuesta_recibida', 'sin_respuesta', 'en_revision', 'escalada', 'aprobada', 'rechazada', 'devuelta')),
  solicitada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  respuesta_solicitada_en timestamptz,
  plazo_respuesta_hasta timestamptz,
  respuesta_trabajador text,
  respuesta_registrada_en timestamptz,
  sin_respuesta_registrada_en timestamptz,
  causal_determinada text,
  regla_aplicada text,
  importe_autorizado numeric(12,2) CHECK (importe_autorizado IS NULL OR importe_autorizado >= 0),
  solicitud_financiera_id bigint UNIQUE REFERENCES arreglalo.solicitud_financiera (solicitud_financiera_id) ON DELETE RESTRICT,
  motivo_decision text,
  responsable_id bigint REFERENCES arreglalo.usuario (usuario_id) ON DELETE RESTRICT,
  decidida_en timestamptz,
  comprobante_devolucion_nombre text,
  comprobante_devolucion_mime text,
  comprobante_devolucion bytea,
  devuelta_en timestamptz,
  CHECK ((evidencia_cliente IS NULL AND evidencia_cliente_nombre IS NULL AND evidencia_cliente_mime IS NULL)
      OR (evidencia_cliente IS NOT NULL AND evidencia_cliente_nombre IS NOT NULL
          AND evidencia_cliente_mime IS NOT NULL
          AND evidencia_cliente_mime IN ('application/pdf', 'image/png', 'image/jpeg')
          AND octet_length(evidencia_cliente) BETWEEN 5 AND 5242880)),
  CHECK ((comprobante_devolucion IS NULL AND comprobante_devolucion_nombre IS NULL AND comprobante_devolucion_mime IS NULL AND devuelta_en IS NULL)
      OR (comprobante_devolucion IS NOT NULL AND comprobante_devolucion_nombre IS NOT NULL
          AND comprobante_devolucion_mime IS NOT NULL
          AND comprobante_devolucion_mime IN ('application/pdf', 'image/png', 'image/jpeg')
          AND octet_length(comprobante_devolucion) BETWEEN 5 AND 5242880 AND devuelta_en IS NOT NULL)),
  CHECK (estado <> 'devuelta' OR (importe_autorizado IS NOT NULL AND importe_autorizado > 0 AND comprobante_devolucion IS NOT NULL)),
  CHECK (estado NOT IN ('aprobada', 'rechazada', 'devuelta') OR
      (responsable_id IS NOT NULL AND decidida_en IS NOT NULL AND causal_determinada IS NOT NULL
       AND regla_aplicada IS NOT NULL AND motivo_decision IS NOT NULL)),
  CHECK (estado <> 'esperando_trabajador' OR (respuesta_solicitada_en IS NOT NULL AND plazo_respuesta_hasta IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS solicitud_devolucion_abierta_reserva_uk
  ON arreglalo.solicitud_devolucion (reserva_id)
  WHERE estado IN ('solicitada', 'esperando_trabajador', 'respuesta_recibida', 'sin_respuesta', 'en_revision', 'escalada', 'aprobada');
CREATE INDEX IF NOT EXISTS solicitud_devolucion_bandeja_idx
  ON arreglalo.solicitud_devolucion (estado, solicitada_en, devolucion_id);
CREATE INDEX IF NOT EXISTS solicitud_devolucion_cliente_idx
  ON arreglalo.solicitud_devolucion (cliente_id, solicitada_en DESC, devolucion_id DESC);

CREATE OR REPLACE FUNCTION arreglalo.asignar_plazo_respuesta_devolucion()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.estado = 'esperando_trabajador'
     AND (TG_OP = 'INSERT' OR OLD.estado IS DISTINCT FROM NEW.estado) THEN
    NEW.respuesta_solicitada_en := clock_timestamp();
    NEW.plazo_respuesta_hasta := arreglalo.calcular_fecha_habil(NEW.respuesta_solicitada_en, 3);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS solicitud_devolucion_plazo_respuesta_trg ON arreglalo.solicitud_devolucion;
CREATE TRIGGER solicitud_devolucion_plazo_respuesta_trg
  BEFORE INSERT OR UPDATE OF estado ON arreglalo.solicitud_devolucion
  FOR EACH ROW EXECUTE FUNCTION arreglalo.asignar_plazo_respuesta_devolucion();

CREATE TABLE IF NOT EXISTS arreglalo.evidencia_respuesta_devolucion (
  evidencia_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  devolucion_id bigint NOT NULL REFERENCES arreglalo.solicitud_devolucion (devolucion_id) ON DELETE RESTRICT,
  trabajador_id bigint NOT NULL REFERENCES arreglalo.usuario (usuario_id) ON DELETE RESTRICT,
  declaracion text NOT NULL CHECK (char_length(btrim(declaracion)) BETWEEN 10 AND 4000),
  archivo_nombre text,
  archivo_mime text,
  archivo bytea,
  registrada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((archivo IS NULL AND archivo_nombre IS NULL AND archivo_mime IS NULL)
      OR (archivo IS NOT NULL AND archivo_nombre IS NOT NULL
          AND archivo_mime IS NOT NULL
          AND archivo_mime IN ('application/pdf', 'image/png', 'image/jpeg')
          AND octet_length(archivo) BETWEEN 5 AND 5242880))
);

CREATE TABLE IF NOT EXISTS arreglalo.historial_solicitud_devolucion (
  historial_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  devolucion_id bigint NOT NULL REFERENCES arreglalo.solicitud_devolucion (devolucion_id) ON DELETE RESTRICT,
  actor_id bigint REFERENCES arreglalo.usuario (usuario_id) ON DELETE RESTRICT,
  accion text NOT NULL CHECK (accion IN ('solicitada', 'respuesta_solicitada', 'respuesta_trabajador', 'sin_respuesta', 'revision_iniciada', 'decision_registrada', 'escalada', 'comprobante_devolucion')),
  detalle text NOT NULL CHECK (char_length(btrim(detalle)) BETWEEN 1 AND 4000),
  registrada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (actor_id IS NOT NULL OR accion = 'sin_respuesta')
);
CREATE INDEX IF NOT EXISTS historial_solicitud_devolucion_fecha_idx
  ON arreglalo.historial_solicitud_devolucion (devolucion_id, registrada_en, historial_id);

COMMIT;
