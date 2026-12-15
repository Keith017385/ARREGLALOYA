BEGIN;

-- La escala de calificacion es un entero de 1 a 5.
--
-- version_calificacion es un historial inmutable: el disparador
-- historico_inmutable impide modificar o borrar una version ya guardada, asi
-- que una fila antigua fuera de escala no se puede corregir ni retirar. Por eso
-- esta migracion no aborta cuando encuentra una: deja la restriccion marcada
-- NOT VALID, que obliga al rango en todo lo que se inserte de ahora en adelante
-- y tolera lo ya escrito.
--
-- En una base limpia no hay nada fuera de escala y la restriccion queda
-- validada, igual que en 00_esquema_completo.sql. Se puede volver a ejecutar
-- las veces que haga falta.
DO $$
DECLARE
  fuera_de_escala bigint;
BEGIN
  SELECT count(*) INTO fuera_de_escala
  FROM arreglalo.version_calificacion
  WHERE puntuacion < 1
     OR puntuacion > 5
     OR puntuacion <> trunc(puntuacion);

  ALTER TABLE arreglalo.version_calificacion
    DROP CONSTRAINT IF EXISTS version_calificacion_puntuacion_check;

  IF fuera_de_escala = 0 THEN
    ALTER TABLE arreglalo.version_calificacion
      ADD CONSTRAINT version_calificacion_puntuacion_check
      CHECK (
        puntuacion >= 1
        AND puntuacion <= 5
        AND puntuacion = trunc(puntuacion)
        AND puntuacion <> 'NaN'::numeric
        AND puntuacion <> 'Infinity'::numeric
      );
    RAISE NOTICE 'Escala 1 a 5 aplicada y validada: no habia calificaciones fuera de rango.';
  ELSE
    ALTER TABLE arreglalo.version_calificacion
      ADD CONSTRAINT version_calificacion_puntuacion_check
      CHECK (
        puntuacion >= 1
        AND puntuacion <= 5
        AND puntuacion = trunc(puntuacion)
        AND puntuacion <> 'NaN'::numeric
        AND puntuacion <> 'Infinity'::numeric
      ) NOT VALID;
    RAISE NOTICE 'Escala 1 a 5 aplicada como NOT VALID: % calificacion(es) historica(s) fuera de rango se conservan intactas. Toda insercion nueva queda obligada al rango.', fuera_de_escala;
  END IF;
END;
$$;

COMMIT;
