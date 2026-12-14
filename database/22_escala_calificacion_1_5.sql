BEGIN;

-- No transforma silenciosamente puntuaciones históricas inválidas.
-- Si ya existen, deben revisarse antes de aplicar el nuevo rango.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM arreglalo.version_calificacion
    WHERE puntuacion < 1
       OR puntuacion > 5
       OR puntuacion <> trunc(puntuacion)
  ) THEN
    RAISE EXCEPTION 'Hay calificaciones previas fuera de 1 a 5 o con decimales. Revísalas antes de aplicar esta migración.';
  END IF;
END;
$$;

ALTER TABLE arreglalo.version_calificacion
  DROP CONSTRAINT IF EXISTS version_calificacion_puntuacion_check;

ALTER TABLE arreglalo.version_calificacion
  ADD CONSTRAINT version_calificacion_puntuacion_check
  CHECK (
    puntuacion >= 1
    AND puntuacion <= 5
    AND puntuacion = trunc(puntuacion)
    AND puntuacion <> 'NaN'::numeric
    AND puntuacion <> 'Infinity'::numeric
  );

COMMIT;
