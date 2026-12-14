BEGIN;

ALTER TABLE arreglalo.perfil_usuario
  ADD COLUMN IF NOT EXISTS zona_id bigint;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'perfil_usuario_zona_id_fkey'
      AND conrelid = 'arreglalo.perfil_usuario'::regclass
  ) THEN
    ALTER TABLE arreglalo.perfil_usuario
      ADD CONSTRAINT perfil_usuario_zona_id_fkey
      FOREIGN KEY (zona_id) REFERENCES arreglalo.zona(zona_id) ON DELETE RESTRICT;
  END IF;
END $$;

COMMIT;
