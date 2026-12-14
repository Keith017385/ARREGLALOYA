BEGIN;
CREATE TABLE IF NOT EXISTS arreglalo.notificacion (
  notificacion_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id bigint NOT NULL REFERENCES arreglalo.usuario ON DELETE CASCADE,
  tipo text NOT NULL,
  mensaje text NOT NULL,
  creada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  leida_en timestamptz
);
CREATE INDEX IF NOT EXISTS notificacion_bandeja ON arreglalo.notificacion(usuario_id, notificacion_id DESC);
CREATE INDEX IF NOT EXISTS notificacion_pendiente ON arreglalo.notificacion(usuario_id) WHERE leida_en IS NULL;

-- El aviso y la operación de negocio se confirman o revierten juntos.
CREATE OR REPLACE FUNCTION arreglalo.notificar_operacion() RETURNS trigger
LANGUAGE plpgsql SET search_path = arreglalo, pg_temp AS $$
DECLARE
  destino bigint;
  texto text;
  administracion boolean := false;
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'oferta' THEN
      SELECT cliente_id INTO destino FROM solicitud WHERE solicitud_id=NEW.solicitud_id;
      texto := format('Recibiste una oferta para la solicitud #%s.', NEW.solicitud_id);
    WHEN 'cotizacion' THEN
      SELECT s.cliente_id, format('Hay una cotización para tu solicitud #%s.', s.solicitud_id)
        INTO destino, texto FROM visita v JOIN oferta o USING(oferta_id)
        JOIN solicitud s USING(solicitud_id) WHERE v.visita_id=NEW.visita_id;
    WHEN 'decision_cotizacion' THEN
      SELECT o.trabajador_id INTO destino FROM cotizacion c JOIN visita v USING(visita_id)
        JOIN oferta o USING(oferta_id) WHERE c.cotizacion_id=NEW.cotizacion_id;
      texto := format('Tu cotización #%s fue %s.', NEW.cotizacion_id, NEW.decision);
    WHEN 'queja_cliente' THEN
      IF TG_OP='INSERT' THEN
        administracion := true;
        texto := format('Nueva consulta #%s en Ayuda y quejas.', NEW.queja_id);
      ELSE
        IF (OLD.estado,OLD.respuesta) IS NOT DISTINCT FROM (NEW.estado,NEW.respuesta) THEN RETURN NULL; END IF;
        destino := NEW.cliente_id;
        texto := format('Tu consulta #%s está %s.', NEW.queja_id, replace(NEW.estado,'_',' '));
      END IF;
    WHEN 'declaracion_anticipo' THEN
      IF TG_OP='INSERT' THEN
        administracion := true;
        texto := format('Comprobante #%s pendiente de verificación.', NEW.declaracion_id);
      ELSE
        IF OLD.estado=NEW.estado THEN RETURN NULL; END IF;
        destino := NEW.cliente_id;
        texto := format('Declaración de anticipo #%s %s.', NEW.declaracion_id, NEW.estado);
      END IF;
    WHEN 'modificacion_precio' THEN
      SELECT CASE WHEN cliente_id=NEW.proponente_id THEN trabajador_id ELSE cliente_id END
        INTO destino FROM v_contratacion WHERE reserva_id=NEW.reserva_id;
      texto := format('Revisa el cambio de precio de la reserva #%s.', NEW.reserva_id);
    WHEN 'decision_modificacion' THEN
      SELECT proponente_id, format('Propuesta de precio %s para la reserva #%s.', NEW.decision,reserva_id)
        INTO destino,texto FROM modificacion_precio WHERE modificacion_id=NEW.modificacion_id;
    WHEN 'pago_directo' THEN
      IF TG_OP='INSERT' THEN
        SELECT trabajador_id INTO destino FROM v_contratacion WHERE reserva_id=NEW.reserva_id;
        texto := format('El cliente declaró el pago de la reserva #%s.', NEW.reserva_id);
      ELSE
        IF OLD.confirmado_en IS NOT NULL OR NEW.confirmado_en IS NULL THEN RETURN NULL; END IF;
        SELECT cliente_id INTO destino FROM v_contratacion WHERE reserva_id=NEW.reserva_id;
        texto := format('Pago confirmado para la reserva #%s.', NEW.reserva_id);
      END IF;
  END CASE;
  IF administracion THEN
    INSERT INTO notificacion(usuario_id,tipo,mensaje)
      SELECT ur.usuario_id,TG_TABLE_NAME,texto FROM usuario_rol ur JOIN rol r USING(rol_id)
      JOIN usuario u USING(usuario_id) WHERE r.codigo='administrador' AND u.estado='activo';
  ELSIF destino IS NOT NULL THEN
    INSERT INTO notificacion(usuario_id,tipo,mensaje) VALUES(destino,TG_TABLE_NAME,texto);
  END IF;
  RETURN NULL;
END;
$$;

-- NOTIFY solo despierta la bandeja después del COMMIT. No lleva texto, importes ni credenciales.
CREATE OR REPLACE FUNCTION arreglalo.avisar_bandeja() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('arreglalo_bandeja', NEW.usuario_id::text);
  RETURN NULL;
END;
$$;
CREATE OR REPLACE TRIGGER avisar_bandeja AFTER INSERT OR UPDATE OF leida_en ON arreglalo.notificacion
  FOR EACH ROW EXECUTE FUNCTION arreglalo.avisar_bandeja();

DO $$
DECLARE tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['oferta','cotizacion','decision_cotizacion','modificacion_precio',
      'decision_modificacion','queja_cliente','declaracion_anticipo','pago_directo'] LOOP
    EXECUTE format('CREATE OR REPLACE TRIGGER notificar_operacion AFTER INSERT %s ON arreglalo.%I
      FOR EACH ROW EXECUTE FUNCTION arreglalo.notificar_operacion()',
      CASE WHEN tabla IN ('queja_cliente','declaracion_anticipo','pago_directo') THEN 'OR UPDATE' ELSE '' END,tabla);
  END LOOP;
END;
$$;
COMMIT;
