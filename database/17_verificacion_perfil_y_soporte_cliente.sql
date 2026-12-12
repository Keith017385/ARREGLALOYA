BEGIN;

CREATE TABLE IF NOT EXISTS arreglalo.revision_perfil_trabajador (
  revision_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  trabajador_id bigint NOT NULL REFERENCES arreglalo.trabajador (usuario_id) ON DELETE RESTRICT,
  nombre text,
  telefono text,
  correo_contacto text,
  direccion text,
  zona_id bigint REFERENCES arreglalo.zona (zona_id) ON DELETE RESTRICT,
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente', 'aprobado', 'rechazado', 'reemplazado')),
  presentado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  revisado_por_id bigint REFERENCES arreglalo.usuario (usuario_id) ON DELETE RESTRICT,
  revisado_en timestamptz,
  motivo text
);

CREATE UNIQUE INDEX IF NOT EXISTS revision_perfil_trabajador_pendiente_uk
  ON arreglalo.revision_perfil_trabajador (trabajador_id) WHERE estado = 'pendiente';
CREATE INDEX IF NOT EXISTS revision_perfil_trabajador_bandeja_idx
  ON arreglalo.revision_perfil_trabajador (presentado_en, revision_id) WHERE estado = 'pendiente';

INSERT INTO arreglalo.revision_perfil_trabajador
  (trabajador_id, nombre, telefono, correo_contacto, direccion, zona_id)
SELECT t.usuario_id, p.nombre, p.telefono, p.correo_contacto, p.direccion, t.zona_id
FROM arreglalo.trabajador t
LEFT JOIN arreglalo.perfil_usuario p ON p.usuario_id = t.usuario_id
WHERE NOT EXISTS (
  SELECT 1 FROM arreglalo.revision_perfil_trabajador r WHERE r.trabajador_id = t.usuario_id
);

CREATE OR REPLACE FUNCTION arreglalo.trabajador_habilitado(p_trabajador_id bigint)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1
    FROM arreglalo.trabajador t
    JOIN arreglalo.usuario u ON u.usuario_id = t.usuario_id AND u.estado = 'activo'
    JOIN arreglalo.perfil_usuario p ON p.usuario_id = t.usuario_id
    WHERE t.usuario_id = p_trabajador_id
      AND arreglalo.tiene_rol(t.usuario_id, 'trabajador')
      AND NULLIF(BTRIM(p.nombre), '') IS NOT NULL
      AND NULLIF(BTRIM(p.telefono), '') IS NOT NULL
      AND NULLIF(BTRIM(p.correo_contacto), '') IS NOT NULL
      AND NULLIF(BTRIM(p.direccion), '') IS NOT NULL
      AND (
        SELECT rp.estado = 'aprobado'
        FROM arreglalo.revision_perfil_trabajador rp
        WHERE rp.trabajador_id = t.usuario_id
        ORDER BY rp.presentado_en DESC, rp.revision_id DESC LIMIT 1
      ) IS TRUE
      AND 2 = (
        SELECT count(*) FROM (
          SELECT DISTINCT ON (tipo) documento_id
          FROM arreglalo.documento_verificacion
          WHERE trabajador_id = t.usuario_id AND tipo IN ('carnet', 'certificado')
          ORDER BY tipo, presentado_en DESC, documento_id DESC
        ) d
        JOIN LATERAL (
          SELECT resultado FROM arreglalo.revision_documento
          WHERE documento_id = d.documento_id
          ORDER BY revisado_en DESC, revision_id DESC LIMIT 1
        ) revision ON true
        WHERE revision.resultado = 'aprobado'
      )
  );
$$;

CREATE TABLE IF NOT EXISTS arreglalo.queja_cliente (
  queja_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cliente_id bigint NOT NULL REFERENCES arreglalo.usuario (usuario_id) ON DELETE RESTRICT,
  reserva_id bigint REFERENCES arreglalo.reserva (reserva_id) ON DELETE RESTRICT,
  categoria text NOT NULL CHECK (categoria IN ('trabajador', 'pago', 'reserva', 'cuenta', 'plataforma', 'otro')),
  descripcion text NOT NULL CHECK (char_length(btrim(descripcion)) BETWEEN 10 AND 3000),
  estado text NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta', 'en_revision', 'respondida', 'cerrada')),
  respuesta text,
  respondida_por_id bigint REFERENCES arreglalo.usuario (usuario_id) ON DELETE RESTRICT,
  respondida_en timestamptz,
  presentada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  actualizada_en timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS queja_cliente_bandeja_idx
  ON arreglalo.queja_cliente (estado, presentada_en DESC, queja_id DESC);
CREATE INDEX IF NOT EXISTS queja_cliente_usuario_idx
  ON arreglalo.queja_cliente (cliente_id, presentada_en DESC, queja_id DESC);

CREATE TABLE IF NOT EXISTS arreglalo.historial_queja_cliente (
  historial_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  queja_id bigint NOT NULL REFERENCES arreglalo.queja_cliente (queja_id) ON DELETE RESTRICT,
  actor_id bigint NOT NULL REFERENCES arreglalo.usuario (usuario_id) ON DELETE RESTRICT,
  estado text NOT NULL CHECK (estado IN ('respondida', 'cerrada')),
  respuesta text NOT NULL CHECK (char_length(btrim(respuesta)) BETWEEN 5 AND 3000),
  registrada_en timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS historial_queja_cliente_fecha_idx
  ON arreglalo.historial_queja_cliente (queja_id, registrada_en DESC, historial_id DESC);

COMMIT;
