BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Cuenta que recibe los anticipos, editable desde superadministración.
--
-- Antes vivía en el .env del backend, así que cambiarla exigía reiniciar el
-- servicio. Es una fila única: la clave primaria está fijada a 1.
-- El QR es opcional. Sin imagen, la pantalla de pago se comporta como siempre
-- y solo muestra los datos de la transferencia.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS arreglalo.cuenta_transferencia (
  cuenta_transferencia_id smallint PRIMARY KEY DEFAULT 1
    CHECK (cuenta_transferencia_id = 1),
  banco text
    CHECK (banco IS NULL OR char_length(btrim(banco)) BETWEEN 2 AND 120),
  titular text
    CHECK (titular IS NULL OR char_length(btrim(titular)) BETWEEN 2 AND 160),
  numero_cuenta text
    CHECK (numero_cuenta IS NULL OR char_length(btrim(numero_cuenta)) BETWEEN 4 AND 60),
  qr_nombre text
    CHECK (qr_nombre IS NULL OR char_length(btrim(qr_nombre)) BETWEEN 1 AND 180),
  qr_mime text
    CHECK (qr_mime IS NULL OR qr_mime IN ('image/jpeg', 'image/jpg', 'image/png')),
  qr_imagen bytea
    CHECK (qr_imagen IS NULL OR octet_length(qr_imagen) BETWEEN 8 AND 5242880),
  actualizada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  actualizada_por_id bigint REFERENCES arreglalo.usuario ON DELETE SET NULL,
  -- Las tres columnas del QR viajan juntas o ninguna.
  CONSTRAINT cuenta_transferencia_qr_completo CHECK (
    (qr_imagen IS NULL) = (qr_mime IS NULL)
    AND (qr_imagen IS NULL) = (qr_nombre IS NULL))
);

INSERT INTO arreglalo.cuenta_transferencia (cuenta_transferencia_id)
VALUES (1)
ON CONFLICT (cuenta_transferencia_id) DO NOTHING;

COMMENT ON TABLE arreglalo.cuenta_transferencia IS
  'Fila única con la cuenta que recibe los anticipos. La edita superadministración; el QR es opcional.';
COMMENT ON COLUMN arreglalo.cuenta_transferencia.qr_imagen IS
  'QR de pago opcional. Sin imagen, la pantalla de pago no ofrece esa opción.';

-- ---------------------------------------------------------------------------
-- 2. Foto de perfil.
--
-- Opcional para cliente y trabajador; obligatoria para administración y
-- superadministración. Esa diferencia depende del rol, que vive en otra tabla,
-- así que la exige la capa de servicio. Aquí solo se garantiza que la imagen
-- guardada sea coherente: las tres columnas viajan juntas, el tipo es una
-- imagen declarada y el tamaño está acotado.
-- ---------------------------------------------------------------------------
ALTER TABLE arreglalo.perfil_usuario ADD COLUMN IF NOT EXISTS foto_nombre text;
ALTER TABLE arreglalo.perfil_usuario ADD COLUMN IF NOT EXISTS foto_mime text;
ALTER TABLE arreglalo.perfil_usuario ADD COLUMN IF NOT EXISTS foto_imagen bytea;
ALTER TABLE arreglalo.perfil_usuario ADD COLUMN IF NOT EXISTS foto_cargada_en timestamptz;

DO $$ BEGIN
  ALTER TABLE arreglalo.perfil_usuario ADD CONSTRAINT perfil_usuario_foto_completa CHECK (
    (foto_imagen IS NULL) = (foto_mime IS NULL)
    AND (foto_imagen IS NULL) = (foto_nombre IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE arreglalo.perfil_usuario ADD CONSTRAINT perfil_usuario_foto_tipo CHECK (
    foto_mime IS NULL OR foto_mime IN ('image/jpeg', 'image/jpg', 'image/png'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE arreglalo.perfil_usuario ADD CONSTRAINT perfil_usuario_foto_tamano CHECK (
    foto_imagen IS NULL OR octet_length(foto_imagen) BETWEEN 8 AND 5242880);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE arreglalo.perfil_usuario ADD CONSTRAINT perfil_usuario_foto_nombre CHECK (
    foto_nombre IS NULL OR char_length(btrim(foto_nombre)) BETWEEN 1 AND 180);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMENT ON COLUMN arreglalo.perfil_usuario.foto_imagen IS
  'Foto de perfil. Opcional para cliente y trabajador, obligatoria para administración y superadministración.';

-- ---------------------------------------------------------------------------
-- 3. Permisos del rol de la aplicación.
--
-- Sin esto, leer la cuenta falla y el anticipo queda sin datos que mostrar.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ay_titular') THEN
    GRANT SELECT, UPDATE ON arreglalo.cuenta_transferencia TO ay_titular;
  END IF;
END $$;

COMMIT;
