-- Conserva las sanciones históricas, incluso si se repitió una pareja.
BEGIN;
LOCK TABLE arreglalo.sancion IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE IF NOT EXISTS arreglalo.sancion_participante (
  incidente_id bigint NOT NULL REFERENCES arreglalo.incidente,
  usuario_id bigint NOT NULL REFERENCES arreglalo.usuario,
  registrada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (incidente_id, usuario_id)
);
INSERT INTO arreglalo.sancion_participante(incidente_id,usuario_id,registrada_en)
SELECT incidente_id,usuario_id,min(inicio) FROM arreglalo.sancion
GROUP BY incidente_id,usuario_id ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION arreglalo.duracion_sancion() RETURNS trigger
LANGUAGE plpgsql SET search_path=arreglalo,pg_temp AS $$
DECLARE anteriores integer;
BEGIN
  IF NEW.aplicada_por_id IS NULL OR arreglalo.es_administrador(NEW.aplicada_por_id) IS NOT TRUE
    OR NOT EXISTS (SELECT 1 FROM incidente i JOIN incidente_usuario u USING (incidente_id)
       WHERE i.incidente_id=NEW.incidente_id AND u.usuario_id=NEW.usuario_id AND i.confirmado_en IS NOT NULL)
  THEN RAISE EXCEPTION 'Se requiere un administrador, un incidente confirmado y un participante vinculado'; END IF;
  PERFORM 1 FROM usuario WHERE usuario_id=NEW.usuario_id FOR UPDATE;
  INSERT INTO sancion_participante(incidente_id,usuario_id) VALUES(NEW.incidente_id,NEW.usuario_id);
  SELECT count(DISTINCT s.incidente_id) INTO anteriores FROM sancion s
    JOIN sancion_participante h USING (incidente_id,usuario_id)
    WHERE s.usuario_id=NEW.usuario_id AND h.registrada_en >= clock_timestamp()-interval '365 days'
    AND NOT EXISTS (SELECT 1 FROM apelacion_sancion a WHERE a.sancion_id=s.sancion_id AND a.estado='aprobada');
  NEW.fin := NEW.inicio + make_interval(days => (ARRAY[1,2,3,5,8,13,21,30])[least(8,anteriores+1)]);
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER calcular_suspension BEFORE INSERT ON arreglalo.sancion
  FOR EACH ROW EXECUTE FUNCTION arreglalo.duracion_sancion();
DO $$
BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='ay_titular') THEN
   GRANT SELECT,INSERT ON arreglalo.sancion_participante TO ay_titular;
 END IF;
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='ay_equipo') THEN
   GRANT SELECT,INSERT ON arreglalo.sancion_participante TO ay_equipo;
 END IF;
END $$;
COMMIT;
