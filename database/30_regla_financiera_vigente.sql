-- La regla financiera vigente. Sin esta fila no se puede cotizar: el INSERT de
-- arreglalo.cotizacion toma de aqui el regla_id y, si la tabla esta vacia, no
-- inserta nada y el backend responde «No existe una regla financiera vigente.».
--
-- El esquema crea la tabla pero nunca la llenaba. La fila estaba puesta a mano
-- en la base compartida desde el 9 de noviembre, asi que el fallo solo aparecia
-- en una instalacion nueva. Las tres tasas no se eligen aqui: el propio esquema
-- las fija por restriccion (anticipo 0.25, comision 0.05, urgencia 0.10).
--
-- No reescribe nada: si ya hay una regla registrada, la deja como esta.
BEGIN;
DO $$
DECLARE
  registradas bigint;
BEGIN
  SELECT count(*) INTO registradas FROM arreglalo.regla_financiera;

  IF registradas = 0 THEN
    INSERT INTO arreglalo.regla_financiera (codigo_version, tasa_anticipo, tasa_comision, tasa_urgencia)
    VALUES ('reglas_aprobadas_v2_2', 0.25, 0.05, 0.10);
    RAISE NOTICE 'Regla financiera vigente insertada: reglas_aprobadas_v2_2 (anticipo 25%%, comision 5%%, urgencia 10%%).';
  ELSE
    RAISE NOTICE 'Ya habia % regla(s) registrada(s); no se modifica ninguna.', registradas;
  END IF;
END;
$$;
COMMIT;
