BEGIN;
CREATE TABLE IF NOT EXISTS arreglalo.encuesta_satisfaccion (
  reserva_id bigint PRIMARY KEY REFERENCES arreglalo.reserva(reserva_id),
  volveria_a_contratar boolean NOT NULL,
  respondida_en timestamptz NOT NULL DEFAULT now()
);
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'ay_equipo') THEN
    GRANT SELECT, INSERT ON arreglalo.encuesta_satisfaccion TO ay_equipo;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'ay_titular') THEN
    GRANT SELECT, INSERT ON arreglalo.encuesta_satisfaccion TO ay_titular;
  END IF;
END $$;
COMMIT;
