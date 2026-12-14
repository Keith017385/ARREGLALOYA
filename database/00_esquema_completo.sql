-- ArreglaloYA · Esquema completo de la base de datos
--
-- Instalación desde cero: ejecutar este archivo sobre una base vacía y
-- DESPUÉS, en este orden, los cinco archivos que NO están dentro:
--
--   09_documento_desembolso.sql
--   10_historial_perfil.sql
--   12_sesion_http.sql                 <- sin esta, en producción nadie
--                                         puede iniciar sesión: el almacén
--                                         de sesiones no crea su tabla solo
--   25_cuenta_transferencia_y_foto_perfil.sql
--   30_catalogo_oficios.sql            <- sin esto el catálogo queda vacío:
--                                         el trabajador no puede declarar su
--                                         oficio ni el cliente elegir servicio
--
-- backend/scripts/migrar.cjs ejecuta los seis en ese orden.
--
-- Las demás (03 a 24) sí están aplicadas aquí; se comprobó una por una.
-- 02_datos_opcionales_solo_pruebas.sql NO se ejecuta en producción.
-- Contiene el esquema arreglalo con todas las migraciones 03 a 24 ya aplicadas.
-- Este archivo por sí solo crea 72 tablas. La instalación completa, es decir
-- este archivo más los cinco de arriba, deja 76 tablas, 8 vistas, 40 funciones
-- y disparadores, 3 dominios de dinero, 133 claves foráneas y 107 CHECK.
-- Comprobado contra una base real con database/probar-esquema.ps1.
--
-- Los archivos 03 a 21 de esta carpeta son el historial incremental del
-- proyecto. No hace falta ejecutarlos después de este archivo.
--
-- No contiene datos: ninguna cuenta, contraseña ni registro de prueba.
--
-- Uso:
--   createdb ARREGLALOYA
--   psql -d ARREGLALOYA -v ON_ERROR_STOP=1 -f database/00_esquema_completo.sql
--
-- Generado con pg_dump 18.6 (--schema-only --no-owner --no-privileges)
-- desde la base del equipo el 13/12/2026, sobre main 954d977.

--
-- PostgreSQL database dump
--


-- Dumped from database version 18.6
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: arreglalo; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA arreglalo;


--
-- Name: dinero; Type: DOMAIN; Schema: arreglalo; Owner: -
--

CREATE DOMAIN arreglalo.dinero AS numeric(16,2)
	CONSTRAINT dinero_check CHECK ((VALUE <> 'NaN'::numeric));


--
-- Name: dinero_no_negativo; Type: DOMAIN; Schema: arreglalo; Owner: -
--

CREATE DOMAIN arreglalo.dinero_no_negativo AS arreglalo.dinero
	CONSTRAINT dinero_no_negativo_check CHECK (((VALUE)::numeric >= (0)::numeric));


--
-- Name: dinero_positivo; Type: DOMAIN; Schema: arreglalo; Owner: -
--

CREATE DOMAIN arreglalo.dinero_positivo AS arreglalo.dinero
	CONSTRAINT dinero_positivo_check CHECK (((VALUE)::numeric > (0)::numeric));


--
-- Name: abrir_compromiso(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.abrir_compromiso() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
BEGIN
 IF NEW.decision='aprobada' THEN INSERT INTO compromiso_fondo(decision_financiera_id) VALUES(NEW.decision_financiera_id); END IF;
 RETURN NEW;
END; $$;


--
-- Name: asignar_plazo_respuesta_devolucion(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.asignar_plazo_respuesta_devolucion() RETURNS trigger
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


--
-- Name: auditar_solicitud(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.auditar_solicitud() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
BEGIN
  INSERT INTO historial_solicitud (solicitud_id, estado, campos)
  SELECT NEW.solicitud_id, NEW.estado, array_agg(actual.key ORDER BY actual.key)
  FROM jsonb_each(to_jsonb(NEW)) actual
  JOIN jsonb_each(to_jsonb(OLD)) anterior USING (key)
  WHERE actual.value IS DISTINCT FROM anterior.value
  HAVING count(*) > 0;
  RETURN NEW;
END;
$$;


--
-- Name: calcular_fecha_habil(timestamp with time zone, integer); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.calcular_fecha_habil(p_desde timestamp with time zone, p_dias integer) RETURNS timestamp with time zone
    LANGUAGE plpgsql STABLE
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


--
-- Name: causal_al_solicitar_cancelacion(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.causal_al_solicitar_cancelacion() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE solicitud cancelacion_en_revision;
BEGIN
  SELECT * INTO solicitud FROM cancelacion_en_revision WHERE reserva_id=NEW.reserva_id;
  IF FOUND THEN
    IF solicitud.resultado IS NULL OR solicitud.actor_id<>NEW.actor_id THEN
      RAISE EXCEPTION 'Cancelación en revisión. Actualiza la bandeja.';
    END IF;
    IF NEW.causal_declarada IN ('cliente_anticipada','cliente_tardia') THEN
      NEW.causal_declarada := CASE WHEN (SELECT inicio_programado FROM reserva WHERE reserva_id=NEW.reserva_id)
        - solicitud.solicitada_en >= interval '2 hours' THEN 'cliente_anticipada' ELSE 'cliente_tardia' END;
    END IF;
  END IF;
  RETURN NEW;
END $$;


--
-- Name: cerrar_cancelacion(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.cerrar_cancelacion() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
BEGIN
 UPDATE reserva SET estado='cancelada' WHERE reserva_id=NEW.reserva_id;
 IF EXISTS(SELECT 1 FROM v_liquidacion_cancelacion WHERE cancelacion_id=NEW.cancelacion_id AND causal IN ('trabajador_cancela','trabajador_no_asiste')) THEN
  INSERT INTO deuda_trabajador(movimiento_desembolso_id,motivo)
  SELECT m.movimiento_id,'Desembolso previo a incumplimiento del trabajador'
  FROM movimiento_financiero m JOIN solicitud_financiera sf USING(solicitud_financiera_id)
  WHERE sf.reserva_id=NEW.reserva_id AND sf.tipo='desembolso' AND m.estado='confirmado';
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: conciliar_movimiento(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.conciliar_movimiento() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE sf solicitud_financiera;
BEGIN
 SELECT * INTO STRICT sf FROM solicitud_financiera WHERE solicitud_financiera_id=NEW.solicitud_financiera_id;
 IF TG_OP='INSERT' AND sf.tipo IN ('desembolso','reembolso','compensacion_trabajador') THEN
  INSERT INTO autorizacion_movimiento(movimiento_id,decision_financiera_id)
  SELECT NEW.movimiento_id,decision_financiera_id FROM decision_financiera WHERE solicitud_financiera_id=sf.solicitud_financiera_id;
 END IF;
 IF NEW.estado='confirmado' AND (TG_OP='INSERT' OR OLD.estado<>'confirmado') THEN
  UPDATE compromiso_fondo c SET cerrado_en=clock_timestamp(),cierre='ejecutado'
  FROM decision_financiera df WHERE df.decision_financiera_id=c.decision_financiera_id
    AND df.solicitud_financiera_id=sf.solicitud_financiera_id AND c.cerrado_en IS NULL;
  IF sf.tipo IN ('anticipo','complemento_anticipo') AND EXISTS(SELECT 1 FROM v_fondo WHERE reserva_id=sf.reserva_id AND complemento_anticipo=0) THEN
   UPDATE reserva SET estado='reservada' WHERE reserva_id=sf.reserva_id AND estado='pendiente_anticipo';
  END IF;
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: confirmar_finalizacion(bigint, bigint, text); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.confirmar_finalizacion(p_codigo bigint, p_cliente bigint, p_hash text) RETURNS bigint
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE cf codigo_finalizacion; vc v_contratacion; id bigint;
BEGIN
 SELECT * INTO STRICT cf FROM codigo_finalizacion WHERE codigo_id=p_codigo;
 PERFORM 1 FROM reserva WHERE reserva_id=cf.reserva_id FOR UPDATE;
 SELECT * INTO STRICT vc FROM v_contratacion WHERE reserva_id=cf.reserva_id;
 IF p_cliente<>vc.cliente_id OR NOT tiene_rol(p_cliente,'cliente') OR p_hash<>cf.hash_codigo THEN RAISE EXCEPTION 'Cliente o código inválido'; END IF;
 IF vc.estado<>'en_ejecucion' THEN RAISE EXCEPTION 'El servicio no está en ejecución'; END IF;
 INSERT INTO finalizacion(codigo_id) VALUES(p_codigo) RETURNING finalizacion_id INTO id;
 UPDATE reserva SET estado='finalizada' WHERE reserva_id=cf.reserva_id;
 RETURN id;
END; $$;


--
-- Name: confirmar_movimiento(bigint, text); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.confirmar_movimiento(p_movimiento bigint, p_referencia text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE m movimiento_financiero; r bigint;
BEGIN
 SELECT sf.reserva_id INTO STRICT r FROM movimiento_financiero mv JOIN solicitud_financiera sf USING(solicitud_financiera_id) WHERE mv.movimiento_id=p_movimiento;
 IF r IS NOT NULL THEN PERFORM 1 FROM reserva WHERE reserva_id=r FOR UPDATE; END IF;
 SELECT * INTO STRICT m FROM movimiento_financiero WHERE movimiento_id=p_movimiento FOR UPDATE;
 IF m.estado='confirmado' THEN
  IF m.referencia_externa IS DISTINCT FROM p_referencia THEN RAISE EXCEPTION 'Confirmación repetida con otra referencia'; END IF;
  RETURN;
 END IF;
 UPDATE movimiento_financiero SET estado='confirmado',referencia_externa=p_referencia WHERE movimiento_id=p_movimiento;
END; $$;


--
-- Name: crear_reserva(bigint, bigint, timestamp with time zone); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.crear_reserva(p_cliente bigint, p_cotizacion bigint, p_inicio timestamp with time zone) RETURNS bigint
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE id bigint; cliente bigint;
BEGIN
 SELECT s.cliente_id INTO STRICT cliente FROM cotizacion c JOIN visita v USING(visita_id)
 JOIN oferta o USING(oferta_id) JOIN solicitud s USING(solicitud_id) WHERE c.cotizacion_id=p_cotizacion;
 IF p_cliente<>cliente THEN RAISE EXCEPTION 'Cliente ajeno a la cotización'; END IF;
 PERFORM 1 FROM cotizacion WHERE cotizacion_id=p_cotizacion FOR UPDATE;
 SELECT reserva_id INTO id FROM reserva WHERE cotizacion_id=p_cotizacion;
 IF FOUND THEN RETURN id; END IF;
 INSERT INTO reserva(cotizacion_id,inicio_programado) VALUES(p_cotizacion,p_inicio) RETURNING reserva_id INTO id;
 RETURN id;
END; $$;


--
-- Name: es_administrador(bigint); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.es_administrador(p_usuario bigint) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
 SELECT tiene_rol(p_usuario,'administrador') OR tiene_rol(p_usuario,'superadministrador'); $$;


--
-- Name: impedir_cambio_historico(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.impedir_cambio_historico() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
BEGIN RAISE EXCEPTION 'El registro histórico de % es inmutable',TG_TABLE_NAME; END; $$;


--
-- Name: iniciar_movimiento(bigint, text, numeric, bigint); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.iniciar_movimiento(p_solicitud bigint, p_clave text, p_importe numeric, p_cuenta bigint DEFAULT NULL::bigint) RETURNS bigint
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE m movimiento_financiero; sf solicitud_financiera;
BEGIN
 SELECT * INTO STRICT sf FROM solicitud_financiera WHERE solicitud_financiera_id=p_solicitud;
 IF sf.reserva_id IS NOT NULL THEN PERFORM 1 FROM reserva WHERE reserva_id=sf.reserva_id FOR UPDATE; END IF;
 SELECT * INTO m FROM movimiento_financiero WHERE clave_ejecucion=p_clave;
 IF FOUND THEN
  IF m.solicitud_financiera_id<>p_solicitud OR m.importe_ejecutado<>round(p_importe,2) OR m.cuenta_bancaria_id IS DISTINCT FROM p_cuenta
   THEN RAISE EXCEPTION 'Clave de ejecución reutilizada con otra operación'; END IF;
  RETURN m.movimiento_id;
 END IF;
 INSERT INTO movimiento_financiero(solicitud_financiera_id,clave_ejecucion,importe_ejecutado,cuenta_bancaria_id)
 VALUES(p_solicitud,p_clave,round(p_importe,2),p_cuenta) RETURNING * INTO m;
 RETURN m.movimiento_id;
END; $$;


--
-- Name: iniciar_servicio(bigint, bigint); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.iniciar_servicio(p_reserva bigint, p_trabajador bigint) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE vc v_contratacion;
BEGIN
 PERFORM 1 FROM reserva WHERE reserva_id=p_reserva FOR UPDATE;
 SELECT * INTO STRICT vc FROM v_contratacion WHERE reserva_id=p_reserva;
 IF vc.trabajador_id<>p_trabajador OR NOT tiene_rol(p_trabajador,'trabajador') THEN RAISE EXCEPTION 'Trabajador ajeno'; END IF;
 IF vc.estado<>'reservada' THEN RAISE EXCEPTION 'Reserva no lista para iniciar'; END IF;
 UPDATE reserva SET estado='en_ejecucion' WHERE reserva_id=p_reserva;
END; $$;


--
-- Name: limite_salida(bigint); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.limite_salida(p_solicitud bigint) RETURNS numeric
    LANGUAGE plpgsql STABLE
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE sf solicitud_financiera; cap numeric; reservado numeric; pagado numeric;
BEGIN
 SELECT * INTO STRICT sf FROM solicitud_financiera WHERE solicitud_financiera_id=p_solicitud;
 IF sf.tipo='desembolso' THEN
  IF (SELECT estado FROM reserva WHERE reserva_id=sf.reserva_id)='cancelada' THEN RETURN 0; END IF;
  SELECT disponible INTO cap FROM v_fondo WHERE reserva_id=sf.reserva_id;
  RETURN cap;
 END IF;
 SELECT CASE WHEN sf.tipo='reembolso' THEN lc.reembolso_debido ELSE lc.compensacion_trabajador END INTO cap
 FROM reembolso_cancelacion rc JOIN v_liquidacion_cancelacion lc USING(cancelacion_id)
 WHERE rc.solicitud_financiera_id=p_solicitud;
 IF cap IS NULL THEN RAISE EXCEPTION 'Reembolso o compensación sin causal de cancelación vinculada'; END IF;
 SELECT coalesce(sum(m.importe_ejecutado),0) INTO pagado FROM solicitud_financiera s
 JOIN movimiento_financiero m USING(solicitud_financiera_id)
 WHERE s.reserva_id=sf.reserva_id AND s.tipo=sf.tipo AND m.estado='confirmado';
 SELECT coalesce(sum(df.importe_autorizado),0) INTO reservado FROM compromiso_fondo c
 JOIN decision_financiera df USING(decision_financiera_id) JOIN solicitud_financiera s USING(solicitud_financiera_id)
 WHERE s.reserva_id=sf.reserva_id AND s.tipo=sf.tipo AND c.cerrado_en IS NULL;
 RETURN greatest(0,cap-pagado-reservado);
END; $$;


--
-- Name: obligaciones_abiertas(bigint); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.obligaciones_abiertas(p_usuario bigint) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT 1 FROM v_contratacion vc JOIN v_fondo f USING(reserva_id)
   LEFT JOIN v_liquidacion_cancelacion lc USING(reserva_id)
   WHERE p_usuario IN(vc.cliente_id,vc.trabajador_id) AND (
    vc.estado='en_ejecucion' OR f.comprometido>0
    OR (vc.estado<>'cancelada' AND f.recibido>0 AND (vc.estado<>'finalizada' OR f.saldo_directo>0 OR f.fondo_retenido>0))
    OR (vc.estado='cancelada' AND (f.reembolsado<coalesce(lc.reembolso_debido,0)
        OR (SELECT coalesce(sum(m.importe_ejecutado),0) FROM movimiento_financiero m JOIN solicitud_financiera sf USING(solicitud_financiera_id)
            WHERE sf.reserva_id=vc.reserva_id AND sf.tipo='compensacion_trabajador' AND m.estado='confirmado') < coalesce(lc.compensacion_trabajador,0)))
    OR EXISTS(SELECT 1 FROM movimiento_financiero m JOIN solicitud_financiera sf USING(solicitud_financiera_id)
      WHERE sf.reserva_id=vc.reserva_id AND m.estado IN ('iniciado','incierto'))))
 OR EXISTS(SELECT 1 FROM deuda_trabajador d JOIN movimiento_financiero md ON md.movimiento_id=d.movimiento_desembolso_id
  JOIN solicitud_financiera sd ON sd.solicitud_financiera_id=md.solicitud_financiera_id JOIN v_contratacion vc ON vc.reserva_id=sd.reserva_id
  WHERE vc.trabajador_id=p_usuario AND md.importe_ejecutado>
  (SELECT coalesce(sum(mr.importe_ejecutado),0) FROM recuperacion_deuda rd JOIN movimiento_financiero mr ON mr.movimiento_id=rd.movimiento_recuperacion_id
   WHERE rd.deuda_id=d.deuda_id AND mr.estado='confirmado'))
 OR EXISTS(SELECT 1 FROM multa mu JOIN sancion sa USING(sancion_id) WHERE sa.usuario_id=p_usuario AND mu.importe>
  (SELECT coalesce(sum(m.importe_ejecutado),0) FROM pago_multa pm JOIN movimiento_financiero m USING(movimiento_id)
   WHERE pm.multa_id=mu.multa_id AND m.estado='confirmado')); $$;


--
-- Name: precio_reserva(bigint, timestamp with time zone); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.precio_reserva(p_reserva bigint, p_hasta timestamp with time zone DEFAULT clock_timestamp()) RETURNS numeric
    LANGUAGE sql STABLE
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
 SELECT round((v.mano_obra+v.materiales+v.transporte) *
  (1+CASE WHEN v.urgente THEN rf.tasa_urgencia ELSE 0 END),2)
  + coalesce((SELECT sum(m.importe_variacion) FROM modificacion_precio m
      JOIN decision_modificacion dm USING(modificacion_id)
      WHERE m.reserva_id=v.reserva_id AND dm.decision='aceptada' AND dm.decidida_en<=p_hasta),0)
 FROM v_contratacion v JOIN regla_financiera rf USING(regla_id) WHERE v.reserva_id=p_reserva; $$;


--
-- Name: proteger_baja_usuario(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.proteger_baja_usuario() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Usar baja controlada; la supresión personal tiene una política separada'; END IF;
 IF NEW.estado='eliminado' AND OLD.estado<>'eliminado' AND obligaciones_abiertas(OLD.usuario_id) THEN RAISE EXCEPTION 'Baja bloqueada por trabajo u obligación abierta'; END IF;
 RETURN NEW;
END; $$;


--
-- Name: proteger_cancelacion_en_revision(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.proteger_cancelacion_en_revision() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM cancelacion_en_revision WHERE reserva_id=NEW.reserva_id) THEN
    IF EXISTS (SELECT 1 FROM cancelacion_en_revision WHERE reserva_id=NEW.reserva_id AND resultado='con_abono') THEN
      RETURN NULL;
    END IF;
    RAISE EXCEPTION 'Cancelación en revisión. Actualiza la bandeja.' USING ERRCODE='P0001';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: registrar_opinion(bigint, bigint, numeric, text, bigint); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.registrar_opinion(p_reserva bigint, p_cliente bigint, p_puntuacion numeric, p_opinion text, p_calificacion bigint DEFAULT NULL::bigint) RETURNS bigint
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE vc v_contratacion; id bigint; siguiente integer;
BEGIN
 PERFORM 1 FROM reserva WHERE reserva_id=p_reserva FOR UPDATE;
 SELECT * INTO STRICT vc FROM v_contratacion WHERE reserva_id=p_reserva;
 IF vc.cliente_id<>p_cliente OR NOT tiene_rol(p_cliente,'cliente') OR vc.estado<>'finalizada' THEN RAISE EXCEPTION 'Cliente o servicio no habilitado'; END IF;
 IF p_calificacion IS NULL THEN
  INSERT INTO calificacion(reserva_id) VALUES(p_reserva) RETURNING calificacion_id INTO id;
 ELSE
  SELECT calificacion_id INTO STRICT id FROM calificacion WHERE calificacion_id=p_calificacion AND reserva_id=p_reserva FOR UPDATE;
 END IF;
 SELECT coalesce(max(version),0)+1 INTO siguiente FROM version_calificacion WHERE calificacion_id=id;
 INSERT INTO version_calificacion(calificacion_id,version,puntuacion,opinion) VALUES(id,siguiente,p_puntuacion,p_opinion);
 RETURN id;
END; $$;


--
-- Name: solicitar_baja(bigint); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.solicitar_baja(p_usuario bigint) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE r record;
BEGIN
 PERFORM 1 FROM usuario WHERE usuario_id=p_usuario FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Usuario inexistente'; END IF;
 PERFORM 1 FROM reserva rr JOIN v_contratacion vc USING(reserva_id)
  WHERE p_usuario IN(vc.cliente_id,vc.trabajador_id) ORDER BY rr.reserva_id FOR UPDATE OF rr;
 IF obligaciones_abiertas(p_usuario) THEN RAISE EXCEPTION 'Concluir trabajos y resolver obligaciones antes de eliminar la cuenta'; END IF;
 FOR r IN SELECT vc.reserva_id FROM v_contratacion vc WHERE p_usuario IN(vc.cliente_id,vc.trabajador_id)
   AND vc.estado='pendiente_anticipo' LOOP
  INSERT INTO cancelacion(reserva_id,actor_id,causal_declarada,motivo) VALUES(r.reserva_id,p_usuario,'cliente_anticipada','Baja de cuenta sin cobro');
  INSERT INTO evento_reserva(reserva_id,actor_id,accion,motivo) VALUES(r.reserva_id,p_usuario,'notificar_cancelacion_por_baja','Cancelar cita sin cobro y avisar a la contraparte');
 END LOOP;
 UPDATE visita v SET estado='cancelada',cancelada_en=clock_timestamp() FROM oferta o JOIN solicitud s USING(solicitud_id)
 WHERE v.oferta_id=o.oferta_id AND p_usuario IN(s.cliente_id,o.trabajador_id) AND v.estado='programada';
 UPDATE solicitud SET estado='cancelada' WHERE cliente_id=p_usuario AND estado IN ('borrador','publicada','seleccionada');
 UPDATE usuario SET estado='eliminado' WHERE usuario_id=p_usuario;
 -- Login must also verify usuario.estado; existing tokens must be invalidated by NestJS.
 DELETE FROM cuenta_acceso WHERE usuario_id=p_usuario;
END; $$;


--
-- Name: tiene_rol(bigint, text); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.tiene_rol(p_usuario bigint, p_rol text) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT 1 FROM usuario_rol ur JOIN rol r USING(rol_id)
 JOIN usuario u USING(usuario_id) WHERE ur.usuario_id=p_usuario AND r.codigo=p_rol AND u.estado='activo'); $$;


--
-- Name: trabajador_habilitado(bigint); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.trabajador_habilitado(p_trabajador_id bigint) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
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


--
-- Name: validar_actor_administrativo(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.validar_actor_administrativo() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE actor bigint;
BEGIN
 IF TG_TABLE_NAME='revision_documento' THEN actor:=NEW.revisor_id; ELSE actor:=NEW.responsable_id; END IF;
 IF NOT es_administrador(actor) THEN RAISE EXCEPTION 'Se requiere administrador activo'; END IF;
 RETURN NEW;
END; $$;


--
-- Name: validar_aprobacion_financiera(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.validar_aprobacion_financiera() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE sf solicitud_financiera;
BEGIN
 SELECT * INTO STRICT sf FROM solicitud_financiera WHERE solicitud_financiera_id=NEW.solicitud_financiera_id;
 IF sf.reserva_id IS NOT NULL THEN PERFORM 1 FROM reserva WHERE reserva_id=sf.reserva_id FOR UPDATE; END IF;
 IF NOT es_administrador(NEW.responsable_id) THEN RAISE EXCEPTION 'Aprobación sin administrador activo'; END IF;
 IF sf.tipo NOT IN ('desembolso','reembolso','compensacion_trabajador') THEN RAISE EXCEPTION 'El cobro no usa este procedimiento de aprobación'; END IF;
 IF NEW.decision='aprobada' AND (NEW.importe_autorizado>sf.importe_solicitado OR NEW.importe_autorizado>limite_salida(sf.solicitud_financiera_id)) THEN RAISE EXCEPTION 'Autorización superior al importe disponible o debido'; END IF;
 RETURN NEW;
END; $$;


--
-- Name: validar_calificacion(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.validar_calificacion() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
BEGIN
 IF (SELECT estado FROM reserva WHERE reserva_id=NEW.reserva_id)<>'finalizada' THEN RAISE EXCEPTION 'Solo se califica un servicio finalizado'; END IF;
 RETURN NEW;
END; $$;


--
-- Name: validar_cancelacion(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.validar_cancelacion() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE vc v_contratacion; causal_final text; res_decision bigint;
BEGIN
 PERFORM 1 FROM reserva WHERE reserva_id=NEW.reserva_id FOR UPDATE;
 SELECT * INTO STRICT vc FROM v_contratacion WHERE reserva_id=NEW.reserva_id;
 IF vc.estado IN ('finalizada','cancelada') THEN RAISE EXCEPTION 'Contratación cerrada'; END IF;
 IF NEW.actor_id NOT IN(vc.cliente_id,vc.trabajador_id) AND NOT es_administrador(NEW.actor_id) THEN RAISE EXCEPTION 'Cancelación de un usuario ajeno'; END IF;
 IF EXISTS(SELECT 1 FROM compromiso_fondo c JOIN decision_financiera df USING(decision_financiera_id)
  JOIN solicitud_financiera sf USING(solicitud_financiera_id) WHERE sf.reserva_id=NEW.reserva_id AND c.cerrado_en IS NULL)
  OR EXISTS(SELECT 1 FROM movimiento_financiero m JOIN solicitud_financiera sf USING(solicitud_financiera_id)
   WHERE sf.reserva_id=NEW.reserva_id AND m.estado IN ('iniciado','incierto')) THEN RAISE EXCEPTION 'Conciliar compromisos y ejecuciones abiertas antes de liquidar'; END IF;
 NEW.solicitada_en:=clock_timestamp();
 IF NEW.decision_id IS NOT NULL THEN
  SELECT da.causal,r.reserva_id INTO STRICT causal_final,res_decision FROM decision_administrativa da JOIN reclamo r USING(reclamo_id) WHERE da.decision_id=NEW.decision_id;
  IF res_decision<>NEW.reserva_id OR NOT es_administrador(NEW.actor_id) OR causal_final='otro' THEN RAISE EXCEPTION 'Resolución incompatible'; END IF;
 ELSE
  IF NEW.actor_id=vc.cliente_id THEN
   NEW.causal_declarada:=CASE WHEN vc.inicio_programado-NEW.solicitada_en>=interval '2 hours' THEN 'cliente_anticipada' ELSE 'cliente_tardia' END;
  ELSIF NEW.actor_id=vc.trabajador_id THEN NEW.causal_declarada:='trabajador_cancela';
  ELSE RAISE EXCEPTION 'La causal administrativa exige resolución vinculada'; END IF;
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: validar_cotizacion(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.validar_cotizacion() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE v visita;
BEGIN
 IF TG_OP IN ('UPDATE','DELETE') THEN
  RAISE EXCEPTION 'La cotización es versionada e inmutable; emitir otra versión';
 END IF;
 SELECT * INTO STRICT v FROM visita WHERE visita_id=NEW.visita_id;
 IF v.estado='realizada' AND v.realizada_en<=NEW.emitida_en THEN RETURN NEW; END IF;
 IF v.estado='programada' AND v.programada_en>NEW.emitida_en AND EXISTS (
   SELECT 1 FROM oferta o JOIN solicitud s USING (solicitud_id)
   WHERE o.oferta_id=v.oferta_id AND s.reserva_origen_id IS NOT NULL
 ) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'La cotización requiere inspección realizada o una visita de revisión postservicio programada';
END; $$;


--
-- Name: validar_decision_cotizacion(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.validar_decision_cotizacion() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE c cotizacion; cliente bigint;
BEGIN
 SELECT * INTO STRICT c FROM cotizacion WHERE cotizacion_id=NEW.cotizacion_id FOR UPDATE;
 SELECT s.cliente_id INTO STRICT cliente FROM visita v JOIN oferta o USING(oferta_id)
 JOIN solicitud s USING(solicitud_id) WHERE v.visita_id=c.visita_id;
 IF NEW.actor_id<>cliente OR NOT tiene_rol(NEW.actor_id,'cliente') THEN RAISE EXCEPTION 'Solo el cliente puede decidir la cotización'; END IF;
 NEW.decidida_en:=clock_timestamp();
 IF NEW.decidida_en>c.vence_en THEN RAISE EXCEPTION 'Cotización vencida'; END IF;
 RETURN NEW;
END; $$;


--
-- Name: validar_modificacion(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.validar_modificacion() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE vc v_contratacion; m modificacion_precio;
BEGIN
 IF TG_TABLE_NAME='modificacion_precio' THEN
  SELECT * INTO STRICT vc FROM v_contratacion WHERE reserva_id=NEW.reserva_id;
  PERFORM 1 FROM reserva WHERE reserva_id=vc.reserva_id FOR UPDATE;
  IF NEW.proponente_id<>vc.trabajador_id OR NOT tiene_rol(NEW.proponente_id,'trabajador') THEN RAISE EXCEPTION 'Proponente ajeno a la contratación'; END IF;
 ELSE
  SELECT * INTO STRICT m FROM modificacion_precio WHERE modificacion_id=NEW.modificacion_id;
  PERFORM 1 FROM reserva WHERE reserva_id=m.reserva_id FOR UPDATE;
  SELECT * INTO STRICT vc FROM v_contratacion WHERE reserva_id=m.reserva_id;
  IF NEW.actor_id<>vc.cliente_id OR NOT tiene_rol(NEW.actor_id,'cliente') THEN RAISE EXCEPTION 'Aceptación de un cliente ajeno'; END IF;
  NEW.decidida_en:=clock_timestamp();
  IF NEW.decision='aceptada' AND precio_reserva(vc.reserva_id)+m.importe_variacion<=0 THEN RAISE EXCEPTION 'Precio final no positivo'; END IF;
 END IF;
 IF vc.estado NOT IN ('pendiente_anticipo','reservada','en_ejecucion') THEN RAISE EXCEPTION 'Reserva cerrada'; END IF;
 RETURN NEW;
END; $$;


--
-- Name: validar_movimiento(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.validar_movimiento() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE sf solicitud_financiera; df decision_financiera; c compromiso_fondo; falta numeric;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'No se borran movimientos financieros'; END IF;
 SELECT * INTO STRICT sf FROM solicitud_financiera WHERE solicitud_financiera_id=NEW.solicitud_financiera_id;
 IF sf.reserva_id IS NOT NULL THEN PERFORM 1 FROM reserva WHERE reserva_id=sf.reserva_id FOR UPDATE; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.estado IN ('confirmado','fallido') THEN RAISE EXCEPTION 'Movimiento final inmutable'; END IF;
  IF ROW(NEW.solicitud_financiera_id,NEW.clave_ejecucion,NEW.importe_ejecutado,NEW.cuenta_bancaria_id,NEW.iniciado_en)
     IS DISTINCT FROM ROW(OLD.solicitud_financiera_id,OLD.clave_ejecucion,OLD.importe_ejecutado,OLD.cuenta_bancaria_id,OLD.iniciado_en)
    THEN RAISE EXCEPTION 'No se modifica identidad, importe o destino de una ejecución'; END IF;
  IF NEW.estado NOT IN ('incierto','confirmado','fallido') THEN RAISE EXCEPTION 'Transición de movimiento inválida'; END IF;
 ELSE
  IF NEW.estado<>'iniciado' OR NEW.confirmado_en IS NOT NULL THEN RAISE EXCEPTION 'El movimiento comienza sin confirmación'; END IF;
 END IF;
 IF NEW.importe_ejecutado>sf.importe_solicitado THEN RAISE EXCEPTION 'Ejecución superior a la solicitud'; END IF;
 IF sf.tipo IN ('desembolso','reembolso','compensacion_trabajador') THEN
  SELECT * INTO STRICT df FROM decision_financiera WHERE solicitud_financiera_id=sf.solicitud_financiera_id AND decision='aprobada';
  SELECT * INTO STRICT c FROM compromiso_fondo WHERE decision_financiera_id=df.decision_financiera_id AND cerrado_en IS NULL;
  IF NEW.importe_ejecutado<>df.importe_autorizado THEN RAISE EXCEPTION 'La ejecución debe coincidir con la autorización'; END IF;
  IF EXISTS(SELECT 1 FROM reclamo r JOIN reclamo_operacion ro USING(reclamo_id) WHERE ro.solicitud_financiera_id=sf.solicitud_financiera_id AND r.estado='en_revision') THEN RAISE EXCEPTION 'Movimiento afectado por revisión: resolver el reclamo antes de ejecutar'; END IF;
 ELSIF sf.tipo IN ('anticipo','complemento_anticipo') THEN
  IF (SELECT estado FROM reserva WHERE reserva_id=sf.reserva_id) IN ('cancelada','finalizada') THEN RAISE EXCEPTION 'Cobro en reserva cerrada'; END IF;
  SELECT complemento_anticipo INTO falta FROM v_fondo WHERE reserva_id=sf.reserva_id;
  IF NEW.importe_ejecutado>falta THEN RAISE EXCEPTION 'Cobro superior al complemento de anticipo pendiente'; END IF;
 ELSE
  -- Debt and fine receipts must be linked and reconciled by the corresponding workflow.
  IF TG_OP='INSERT' THEN RAISE EXCEPTION 'Recuperaciones y multas requieren un procedimiento de cobro específico aún no habilitado'; END IF;
 END IF;
 IF NEW.estado='confirmado' THEN NEW.confirmado_en:=clock_timestamp(); ELSE NEW.confirmado_en:=NULL; END IF;
 RETURN NEW;
END; $$;


--
-- Name: validar_reclamo_operacion(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.validar_reclamo_operacion() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE reserva_reclamo bigint; reserva_operacion bigint;
BEGIN
 SELECT reserva_id INTO STRICT reserva_reclamo FROM reclamo WHERE reclamo_id=NEW.reclamo_id;
 SELECT reserva_id INTO STRICT reserva_operacion FROM solicitud_financiera WHERE solicitud_financiera_id=NEW.solicitud_financiera_id;
 PERFORM 1 FROM reserva WHERE reserva_id=reserva_reclamo FOR UPDATE;
 IF reserva_reclamo IS DISTINCT FROM reserva_operacion THEN RAISE EXCEPTION 'El reclamo y la operación deben pertenecer a la misma reserva'; END IF;
 RETURN NEW;
END; $$;


--
-- Name: validar_reserva(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.validar_reserva() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE cliente bigint; tecnico bigint;
BEGIN
 SELECT s.cliente_id,o.trabajador_id INTO STRICT cliente,tecnico
 FROM cotizacion c JOIN visita v USING(visita_id) JOIN oferta o USING(oferta_id)
 JOIN solicitud s USING(solicitud_id) WHERE c.cotizacion_id=NEW.cotizacion_id;
 -- Lock identities in a consistent order, including deletion races.
 PERFORM 1 FROM usuario WHERE usuario_id IN (cliente,tecnico) ORDER BY usuario_id FOR UPDATE;
 IF NOT tiene_rol(cliente,'cliente') OR NOT tiene_rol(tecnico,'trabajador') THEN RAISE EXCEPTION 'Participante inactivo'; END IF;
 IF NOT EXISTS(SELECT 1 FROM decision_cotizacion WHERE cotizacion_id=NEW.cotizacion_id AND decision='aceptada')
  THEN RAISE EXCEPTION 'Reserva sin cotización aceptada'; END IF;
 IF TG_OP='UPDATE' AND NEW.cotizacion_id<>OLD.cotizacion_id THEN RAISE EXCEPTION 'La reserva conserva su contratación'; END IF;
 IF TG_OP='INSERT' AND NEW.estado<>'pendiente_anticipo' THEN RAISE EXCEPTION 'Estado inicial inválido'; END IF;
 IF TG_OP='UPDATE' AND NEW.estado<>OLD.estado THEN
  IF NOT ((OLD.estado='pendiente_anticipo' AND NEW.estado IN ('reservada','cancelada'))
   OR (OLD.estado='reservada' AND NEW.estado IN ('en_ejecucion','cancelada'))
   OR (OLD.estado='en_ejecucion' AND NEW.estado IN ('finalizada','cancelada'))) THEN RAISE EXCEPTION 'Transición de reserva inválida'; END IF;
  IF NEW.estado IN ('reservada','en_ejecucion') AND EXISTS(SELECT 1 FROM v_fondo WHERE reserva_id=NEW.reserva_id AND complemento_anticipo>0)
    THEN RAISE EXCEPTION 'Anticipo insuficiente'; END IF;
  IF NEW.estado='cancelada' AND NOT EXISTS(SELECT 1 FROM cancelacion WHERE reserva_id=NEW.reserva_id)
    THEN RAISE EXCEPTION 'Debe registrarse la causal de cancelación'; END IF;
  IF NEW.estado='finalizada' AND NOT EXISTS(SELECT 1 FROM finalizacion f JOIN codigo_finalizacion cf USING(codigo_id) WHERE cf.reserva_id=NEW.reserva_id)
    THEN RAISE EXCEPTION 'Finalización sin código confirmado'; END IF;
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: validar_solicitud_financiera(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.validar_solicitud_financiera() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE vc v_contratacion;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Las solicitudes financieras son hechos inmutables'; END IF;
 IF NEW.reserva_id IS NOT NULL THEN
  SELECT * INTO STRICT vc FROM v_contratacion WHERE reserva_id=NEW.reserva_id;
  PERFORM 1 FROM usuario WHERE usuario_id IN(vc.cliente_id,vc.trabajador_id) ORDER BY usuario_id FOR UPDATE;
  PERFORM 1 FROM reserva WHERE reserva_id=NEW.reserva_id FOR UPDATE;
  IF NEW.tipo IN ('anticipo','complemento_anticipo') THEN
   IF NEW.solicitante_id<>vc.cliente_id OR NOT tiene_rol(vc.cliente_id,'cliente') OR vc.estado IN ('cancelada','finalizada')
     THEN RAISE EXCEPTION 'Cobro no permitido'; END IF;
  ELSIF NEW.tipo='desembolso' THEN
   IF NEW.solicitante_id<>vc.trabajador_id OR NOT tiene_rol(vc.trabajador_id,'trabajador') OR vc.estado NOT IN ('reservada','en_ejecucion','finalizada')
     THEN RAISE EXCEPTION 'Desembolso no permitido'; END IF;
  ELSIF NEW.tipo IN ('reembolso','compensacion_trabajador') THEN
   IF NEW.solicitante_id NOT IN(vc.cliente_id,vc.trabajador_id) AND NOT es_administrador(NEW.solicitante_id)
     THEN RAISE EXCEPTION 'Solicitud financiera de un usuario ajeno'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: validar_solicitud_y_oferta(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.validar_solicitud_y_oferta() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE s solicitud; w trabajador;
BEGIN
 IF TG_TABLE_NAME='solicitud' THEN
  PERFORM 1 FROM usuario WHERE usuario_id=NEW.cliente_id AND estado='activo' FOR UPDATE;
  IF NOT FOUND OR NOT tiene_rol(NEW.cliente_id,'cliente') THEN RAISE EXCEPTION 'Cliente no habilitado'; END IF;
  IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM oferta WHERE solicitud_id=OLD.solicitud_id)
    AND ROW(NEW.cliente_id,NEW.zona_id,NEW.urgente) IS DISTINCT FROM ROW(OLD.cliente_id,OLD.zona_id,OLD.urgente)
    THEN RAISE EXCEPTION 'Participantes, zona y urgencia de una solicitud ofertada requieren nueva solicitud'; END IF;
 ELSE
  SELECT * INTO STRICT s FROM solicitud WHERE solicitud_id=NEW.solicitud_id FOR UPDATE;
  SELECT * INTO STRICT w FROM trabajador WHERE usuario_id=NEW.trabajador_id;
  PERFORM 1 FROM usuario WHERE usuario_id=NEW.trabajador_id AND estado='activo' FOR UPDATE;
  IF NOT FOUND OR NOT tiene_rol(NEW.trabajador_id,'trabajador') THEN RAISE EXCEPTION 'Trabajador no habilitado'; END IF;
  IF s.estado NOT IN ('publicada','seleccionada') OR w.zona_id<>s.zona_id THEN RAISE EXCEPTION 'Solicitud o zona incompatible'; END IF;
  IF NOT EXISTS(SELECT 1 FROM servicio_solicitado WHERE solicitud_id=s.solicitud_id) THEN RAISE EXCEPTION 'Solicitud sin servicios'; END IF;
  IF EXISTS(SELECT 1 FROM servicio_solicitado ss WHERE ss.solicitud_id=s.solicitud_id
       AND NOT EXISTS(SELECT 1 FROM trabajador_categoria tc WHERE tc.trabajador_id=w.usuario_id AND tc.categoria_id=ss.categoria_id))
     THEN RAISE EXCEPTION 'Categoría no atendida por el trabajador'; END IF;
 END IF;
 RETURN NEW;
END; $$;


--
-- Name: validar_vinculo_reembolso(); Type: FUNCTION; Schema: arreglalo; Owner: -
--

CREATE FUNCTION arreglalo.validar_vinculo_reembolso() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
DECLARE sf solicitud_financiera; ca cancelacion;
BEGIN
 SELECT * INTO STRICT sf FROM solicitud_financiera WHERE solicitud_financiera_id=NEW.solicitud_financiera_id;
 SELECT * INTO STRICT ca FROM cancelacion WHERE cancelacion_id=NEW.cancelacion_id;
 IF sf.tipo NOT IN ('reembolso','compensacion_trabajador') OR sf.reserva_id<>ca.reserva_id THEN RAISE EXCEPTION 'Causal de reembolso incompatible'; END IF;
 RETURN NEW;
END; $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: apelacion_sancion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.apelacion_sancion (
    apelacion_id bigint NOT NULL,
    sancion_id bigint NOT NULL,
    solicitada_por_id bigint NOT NULL,
    justificacion text NOT NULL,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    solicitada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT apelacion_sancion_estado_check CHECK ((estado = ANY (ARRAY['pendiente'::text, 'aprobada'::text, 'rechazada'::text]))),
    CONSTRAINT apelacion_sancion_justificacion_check CHECK (((char_length(btrim(justificacion)) >= 20) AND (char_length(btrim(justificacion)) <= 3000)))
);


--
-- Name: apelacion_sancion_apelacion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.apelacion_sancion ALTER COLUMN apelacion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.apelacion_sancion_apelacion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: autorizacion_movimiento; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.autorizacion_movimiento (
    movimiento_id bigint NOT NULL,
    decision_financiera_id bigint NOT NULL
);


--
-- Name: calificacion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.calificacion (
    calificacion_id bigint NOT NULL,
    reserva_id bigint NOT NULL,
    registrada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: calificacion_calificacion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.calificacion ALTER COLUMN calificacion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.calificacion_calificacion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: cancelacion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.cancelacion (
    cancelacion_id bigint NOT NULL,
    reserva_id bigint NOT NULL,
    actor_id bigint NOT NULL,
    causal_declarada text NOT NULL,
    motivo text NOT NULL,
    solicitada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    decision_id bigint,
    CONSTRAINT cancelacion_causal_declarada_check CHECK ((causal_declarada = ANY (ARRAY['cliente_anticipada'::text, 'cliente_tardia'::text, 'trabajador_cancela'::text, 'trabajador_no_asiste'::text, 'cliente_no_asiste'::text, 'fuerza_mayor'::text])))
);


--
-- Name: cancelacion_cancelacion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.cancelacion ALTER COLUMN cancelacion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.cancelacion_cancelacion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: cancelacion_en_revision; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.cancelacion_en_revision (
    reserva_id bigint NOT NULL,
    declaracion_id bigint NOT NULL,
    actor_id bigint NOT NULL,
    motivo text NOT NULL,
    solicitada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    resultado text,
    resuelta_en timestamp with time zone,
    administrador_id bigint,
    CONSTRAINT cancelacion_en_revision_check CHECK ((((resultado IS NULL) AND (resuelta_en IS NULL) AND (administrador_id IS NULL)) OR ((resultado IS NOT NULL) AND (resuelta_en IS NOT NULL) AND (administrador_id IS NOT NULL)))),
    CONSTRAINT cancelacion_en_revision_motivo_check CHECK (((length(TRIM(BOTH FROM motivo)) >= 10) AND (length(TRIM(BOTH FROM motivo)) <= 1000))),
    CONSTRAINT cancelacion_en_revision_resultado_check CHECK ((resultado = ANY (ARRAY['con_abono'::text, 'sin_abono'::text])))
);


--
-- Name: categoria; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.categoria (
    categoria_id bigint NOT NULL,
    codigo text NOT NULL,
    nombre text NOT NULL
);


--
-- Name: categoria_categoria_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.categoria ALTER COLUMN categoria_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.categoria_categoria_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: codigo_finalizacion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.codigo_finalizacion (
    codigo_id bigint NOT NULL,
    reserva_id bigint NOT NULL,
    hash_codigo text NOT NULL,
    generado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: codigo_finalizacion_codigo_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.codigo_finalizacion ALTER COLUMN codigo_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.codigo_finalizacion_codigo_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: compromiso_fondo; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.compromiso_fondo (
    compromiso_id bigint NOT NULL,
    decision_financiera_id bigint NOT NULL,
    comprometido_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    cerrado_en timestamp with time zone,
    cierre text,
    CONSTRAINT compromiso_fondo_check CHECK (((cerrado_en IS NULL) = (cierre IS NULL))),
    CONSTRAINT compromiso_fondo_check1 CHECK (((cerrado_en IS NULL) OR (cerrado_en >= comprometido_en))),
    CONSTRAINT compromiso_fondo_cierre_check CHECK ((cierre = ANY (ARRAY['ejecutado'::text, 'liberado'::text])))
);


--
-- Name: compromiso_fondo_compromiso_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.compromiso_fondo ALTER COLUMN compromiso_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.compromiso_fondo_compromiso_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: cotizacion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.cotizacion (
    cotizacion_id bigint NOT NULL,
    visita_id bigint NOT NULL,
    version integer NOT NULL,
    detalle_trabajo text,
    regla_id bigint NOT NULL,
    mano_obra arreglalo.dinero_no_negativo NOT NULL,
    materiales arreglalo.dinero_no_negativo NOT NULL,
    transporte arreglalo.dinero_no_negativo DEFAULT 0 NOT NULL,
    emitida_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    vence_en timestamp with time zone NOT NULL,
    CONSTRAINT cotizacion_check CHECK ((vence_en > emitida_en)),
    CONSTRAINT cotizacion_check1 CHECK (((((mano_obra)::numeric + (materiales)::numeric) + (transporte)::numeric) > (0)::numeric)),
    CONSTRAINT cotizacion_version_check CHECK ((version > 0))
);


--
-- Name: TABLE cotizacion; Type: COMMENT; Schema: arreglalo; Owner: -
--

COMMENT ON TABLE arreglalo.cotizacion IS 'Regla financiera en la cotización; la reserva la obtiene por FK para evitar dependencia transitiva.';


--
-- Name: cotizacion_cotizacion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.cotizacion ALTER COLUMN cotizacion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.cotizacion_cotizacion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: cuenta_acceso; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.cuenta_acceso (
    usuario_id bigint NOT NULL,
    identificador_acceso text NOT NULL,
    hash_credencial text NOT NULL,
    CONSTRAINT cuenta_acceso_hash_credencial_check CHECK ((length(hash_credencial) > 0)),
    CONSTRAINT cuenta_acceso_identificador_acceso_check CHECK ((identificador_acceso = lower(btrim(identificador_acceso))))
);


--
-- Name: cuenta_bancaria; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.cuenta_bancaria (
    cuenta_bancaria_id bigint NOT NULL,
    trabajador_id bigint NOT NULL,
    entidad text NOT NULL,
    numero_o_referencia text NOT NULL,
    registrada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    retirada_en timestamp with time zone,
    CONSTRAINT cuenta_bancaria_check CHECK (((retirada_en IS NULL) OR (retirada_en >= registrada_en)))
);


--
-- Name: cuenta_bancaria_cuenta_bancaria_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.cuenta_bancaria ALTER COLUMN cuenta_bancaria_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.cuenta_bancaria_cuenta_bancaria_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: decision_administrativa; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.decision_administrativa (
    decision_id bigint NOT NULL,
    reclamo_id bigint NOT NULL,
    responsable_id bigint NOT NULL,
    causal text NOT NULL,
    resolucion text NOT NULL,
    decidida_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT decision_administrativa_causal_check CHECK ((causal = ANY (ARRAY['cliente_anticipada'::text, 'cliente_tardia'::text, 'trabajador_cancela'::text, 'trabajador_no_asiste'::text, 'cliente_no_asiste'::text, 'fuerza_mayor'::text, 'otro'::text])))
);


--
-- Name: decision_administrativa_decision_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.decision_administrativa ALTER COLUMN decision_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.decision_administrativa_decision_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: decision_cotizacion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.decision_cotizacion (
    decision_cotizacion_id bigint NOT NULL,
    cotizacion_id bigint NOT NULL,
    actor_id bigint NOT NULL,
    decision text NOT NULL,
    decidida_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT decision_cotizacion_decision_check CHECK ((decision = ANY (ARRAY['aceptada'::text, 'rechazada'::text])))
);


--
-- Name: decision_cotizacion_decision_cotizacion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.decision_cotizacion ALTER COLUMN decision_cotizacion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.decision_cotizacion_decision_cotizacion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: decision_financiera; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.decision_financiera (
    decision_financiera_id bigint NOT NULL,
    solicitud_financiera_id bigint NOT NULL,
    responsable_id bigint NOT NULL,
    decision text NOT NULL,
    importe_autorizado arreglalo.dinero_positivo,
    motivo text NOT NULL,
    decidida_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT decision_financiera_check CHECK (((decision = 'aprobada'::text) = (importe_autorizado IS NOT NULL))),
    CONSTRAINT decision_financiera_decision_check CHECK ((decision = ANY (ARRAY['aprobada'::text, 'rechazada'::text])))
);


--
-- Name: decision_financiera_decision_financiera_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.decision_financiera ALTER COLUMN decision_financiera_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.decision_financiera_decision_financiera_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: decision_modificacion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.decision_modificacion (
    decision_modificacion_id bigint NOT NULL,
    modificacion_id bigint NOT NULL,
    actor_id bigint NOT NULL,
    decision text NOT NULL,
    decidida_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT decision_modificacion_decision_check CHECK ((decision = ANY (ARRAY['aceptada'::text, 'rechazada'::text])))
);


--
-- Name: decision_modificacion_decision_modificacion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.decision_modificacion ALTER COLUMN decision_modificacion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.decision_modificacion_decision_modificacion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: declaracion_anticipo; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.declaracion_anticipo (
    declaracion_id bigint NOT NULL,
    solicitud_financiera_id bigint NOT NULL,
    movimiento_id bigint NOT NULL,
    cliente_id bigint NOT NULL,
    referencia text,
    fecha_transferencia timestamp with time zone,
    comprobante_nombre text,
    comprobante_mime text,
    comprobante bytea,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    motivo_revision text,
    revisada_por_id bigint,
    solicitada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    resuelta_en timestamp with time zone,
    CONSTRAINT declaracion_anticipo_check CHECK ((((comprobante IS NULL) AND (comprobante_nombre IS NULL) AND (comprobante_mime IS NULL)) OR ((comprobante IS NOT NULL) AND (comprobante_nombre IS NOT NULL) AND (comprobante_mime IS NOT NULL) AND (comprobante_mime = ANY (ARRAY['application/pdf'::text, 'image/png'::text, 'image/jpeg'::text])) AND ((octet_length(comprobante) >= 5) AND (octet_length(comprobante) <= 5242880))))),
    CONSTRAINT declaracion_anticipo_check1 CHECK ((((estado = 'pendiente'::text) AND (revisada_por_id IS NULL) AND (resuelta_en IS NULL) AND (motivo_revision IS NULL)) OR ((estado = 'acreditada'::text) AND (revisada_por_id IS NOT NULL) AND (resuelta_en IS NOT NULL)) OR ((estado = 'rechazada'::text) AND (revisada_por_id IS NOT NULL) AND (resuelta_en IS NOT NULL) AND (motivo_revision IS NOT NULL) AND ((char_length(btrim(motivo_revision)) >= 10) AND (char_length(btrim(motivo_revision)) <= 1000))))),
    CONSTRAINT declaracion_anticipo_estado_check CHECK ((estado = ANY (ARRAY['pendiente'::text, 'acreditada'::text, 'rechazada'::text])))
);


--
-- Name: declaracion_anticipo_declaracion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.declaracion_anticipo ALTER COLUMN declaracion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.declaracion_anticipo_declaracion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: declaracion_asistencia; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.declaracion_asistencia (
    asistencia_id bigint NOT NULL,
    reserva_id bigint NOT NULL,
    declarada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: declaracion_asistencia_asistencia_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.declaracion_asistencia ALTER COLUMN asistencia_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.declaracion_asistencia_asistencia_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: deuda_trabajador; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.deuda_trabajador (
    deuda_id bigint NOT NULL,
    movimiento_desembolso_id bigint NOT NULL,
    motivo text NOT NULL,
    registrada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: deuda_trabajador_deuda_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.deuda_trabajador ALTER COLUMN deuda_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.deuda_trabajador_deuda_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: discrepancia_pago_directo; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.discrepancia_pago_directo (
    discrepancia_id bigint NOT NULL,
    pago_directo_id bigint NOT NULL,
    solicitante_id bigint NOT NULL,
    importe_reportado numeric(18,2),
    declaracion text NOT NULL,
    solicitada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT discrepancia_pago_directo_declaracion_ck CHECK (((char_length(btrim(declaracion)) >= 1) AND (char_length(btrim(declaracion)) <= 2000))),
    CONSTRAINT discrepancia_pago_directo_importe_ck CHECK ((importe_reportado >= (0)::numeric))
);


--
-- Name: discrepancia_pago_directo_discrepancia_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.discrepancia_pago_directo ALTER COLUMN discrepancia_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.discrepancia_pago_directo_discrepancia_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: documento_verificacion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.documento_verificacion (
    documento_id bigint NOT NULL,
    trabajador_id bigint NOT NULL,
    tipo text NOT NULL,
    referencia_archivo text NOT NULL,
    presentado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: documento_verificacion_documento_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.documento_verificacion ALTER COLUMN documento_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.documento_verificacion_documento_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: evento_reserva; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.evento_reserva (
    evento_id bigint NOT NULL,
    reserva_id bigint NOT NULL,
    actor_id bigint NOT NULL,
    accion text NOT NULL,
    instante timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    motivo text NOT NULL,
    estado_anterior text,
    estado_nuevo text
);


--
-- Name: evento_reserva_evento_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.evento_reserva ALTER COLUMN evento_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.evento_reserva_evento_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: evidencia_apelacion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.evidencia_apelacion (
    evidencia_id bigint NOT NULL,
    apelacion_id bigint NOT NULL,
    nombre_archivo text NOT NULL,
    contenido bytea NOT NULL,
    cargada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT evidencia_apelacion_contenido_check CHECK (((octet_length(contenido) >= 5) AND (octet_length(contenido) <= 5242880))),
    CONSTRAINT evidencia_apelacion_nombre_archivo_check CHECK (((char_length(btrim(nombre_archivo)) >= 1) AND (char_length(btrim(nombre_archivo)) <= 180)))
);


--
-- Name: evidencia_apelacion_evidencia_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.evidencia_apelacion ALTER COLUMN evidencia_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.evidencia_apelacion_evidencia_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: evidencia_respuesta_devolucion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.evidencia_respuesta_devolucion (
    evidencia_id bigint NOT NULL,
    devolucion_id bigint NOT NULL,
    trabajador_id bigint NOT NULL,
    declaracion text NOT NULL,
    archivo_nombre text,
    archivo_mime text,
    archivo bytea,
    registrada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT evidencia_respuesta_devolucion_check CHECK ((((archivo IS NULL) AND (archivo_nombre IS NULL) AND (archivo_mime IS NULL)) OR ((archivo IS NOT NULL) AND (archivo_nombre IS NOT NULL) AND (archivo_mime IS NOT NULL) AND (archivo_mime = ANY (ARRAY['application/pdf'::text, 'image/png'::text, 'image/jpeg'::text])) AND ((octet_length(archivo) >= 5) AND (octet_length(archivo) <= 5242880))))),
    CONSTRAINT evidencia_respuesta_devolucion_declaracion_check CHECK (((char_length(btrim(declaracion)) >= 10) AND (char_length(btrim(declaracion)) <= 4000)))
);


--
-- Name: evidencia_respuesta_devolucion_evidencia_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.evidencia_respuesta_devolucion ALTER COLUMN evidencia_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.evidencia_respuesta_devolucion_evidencia_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: finalizacion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.finalizacion (
    finalizacion_id bigint NOT NULL,
    codigo_id bigint NOT NULL,
    confirmada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: finalizacion_finalizacion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.finalizacion ALTER COLUMN finalizacion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.finalizacion_finalizacion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: gestion_revision_asistencia; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.gestion_revision_asistencia (
    respuesta_asistencia_id bigint NOT NULL,
    escalada_en timestamp with time zone,
    resuelta_en timestamp with time zone,
    responsable_id bigint,
    resolucion text,
    CONSTRAINT gestion_revision_asistencia_orden_ck CHECK (((escalada_en IS NULL) OR (resuelta_en IS NULL) OR (resuelta_en >= escalada_en))),
    CONSTRAINT gestion_revision_asistencia_resolucion_ck CHECK ((((resuelta_en IS NULL) AND (responsable_id IS NULL) AND (resolucion IS NULL)) OR ((resuelta_en IS NOT NULL) AND (responsable_id IS NOT NULL) AND (resolucion IS NOT NULL) AND ((char_length(btrim(resolucion)) >= 1) AND (char_length(btrim(resolucion)) <= 2000)))))
);


--
-- Name: historial_decision_apelacion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.historial_decision_apelacion (
    decision_id bigint NOT NULL,
    apelacion_id bigint NOT NULL,
    decision text NOT NULL,
    fundamento text NOT NULL,
    decidida_por_id bigint NOT NULL,
    decidida_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT historial_decision_apelacion_decision_check CHECK ((decision = ANY (ARRAY['aprobada'::text, 'rechazada'::text]))),
    CONSTRAINT historial_decision_apelacion_fundamento_check CHECK (((char_length(btrim(fundamento)) >= 10) AND (char_length(btrim(fundamento)) <= 2000)))
);


--
-- Name: historial_decision_apelacion_decision_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.historial_decision_apelacion ALTER COLUMN decision_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.historial_decision_apelacion_decision_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: historial_declaracion_anticipo; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.historial_declaracion_anticipo (
    historial_id bigint NOT NULL,
    declaracion_id bigint NOT NULL,
    actor_id bigint NOT NULL,
    accion text NOT NULL,
    referencia text,
    fecha_transferencia timestamp with time zone,
    motivo text,
    registrada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT historial_declaracion_anticipo_accion_check CHECK ((accion = ANY (ARRAY['comprobante_recibido'::text, 'comprobante_consultado'::text, 'acreditada'::text, 'rechazada'::text])))
);


--
-- Name: historial_declaracion_anticipo_historial_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.historial_declaracion_anticipo ALTER COLUMN historial_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.historial_declaracion_anticipo_historial_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: historial_queja_cliente; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.historial_queja_cliente (
    historial_id bigint NOT NULL,
    queja_id bigint NOT NULL,
    actor_id bigint NOT NULL,
    estado text NOT NULL,
    respuesta text NOT NULL,
    registrada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT historial_queja_cliente_estado_check CHECK ((estado = ANY (ARRAY['respondida'::text, 'cerrada'::text]))),
    CONSTRAINT historial_queja_cliente_respuesta_check CHECK (((char_length(btrim(respuesta)) >= 5) AND (char_length(btrim(respuesta)) <= 3000)))
);


--
-- Name: historial_queja_cliente_historial_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.historial_queja_cliente ALTER COLUMN historial_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.historial_queja_cliente_historial_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: historial_solicitud; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.historial_solicitud (
    historial_id bigint NOT NULL,
    solicitud_id bigint NOT NULL,
    registrada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    estado text NOT NULL,
    campos text[] NOT NULL
);


--
-- Name: historial_solicitud_devolucion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.historial_solicitud_devolucion (
    historial_id bigint NOT NULL,
    devolucion_id bigint NOT NULL,
    actor_id bigint,
    accion text NOT NULL,
    detalle text NOT NULL,
    registrada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT historial_solicitud_devolucion_accion_check CHECK ((accion = ANY (ARRAY['solicitada'::text, 'respuesta_solicitada'::text, 'respuesta_trabajador'::text, 'sin_respuesta'::text, 'revision_iniciada'::text, 'decision_registrada'::text, 'escalada'::text, 'comprobante_devolucion'::text]))),
    CONSTRAINT historial_solicitud_devolucion_check CHECK (((actor_id IS NOT NULL) OR (accion = 'sin_respuesta'::text))),
    CONSTRAINT historial_solicitud_devolucion_detalle_check CHECK (((char_length(btrim(detalle)) >= 1) AND (char_length(btrim(detalle)) <= 4000)))
);


--
-- Name: historial_solicitud_devolucion_historial_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.historial_solicitud_devolucion ALTER COLUMN historial_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.historial_solicitud_devolucion_historial_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: historial_solicitud_historial_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.historial_solicitud ALTER COLUMN historial_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.historial_solicitud_historial_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: incidente; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.incidente (
    incidente_id bigint NOT NULL,
    reserva_id bigint,
    descripcion text NOT NULL,
    registrado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    confirmado_en timestamp with time zone,
    registrado_por_id bigint,
    confirmado_por_id bigint,
    CONSTRAINT incidente_confirmacion_responsable_ck CHECK (((confirmado_por_id IS NULL) OR (confirmado_en IS NOT NULL)))
);


--
-- Name: incidente_incidente_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.incidente ALTER COLUMN incidente_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.incidente_incidente_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: incidente_usuario; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.incidente_usuario (
    incidente_id bigint NOT NULL,
    usuario_id bigint NOT NULL,
    participacion text NOT NULL
);


--
-- Name: modificacion_precio; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.modificacion_precio (
    modificacion_id bigint NOT NULL,
    reserva_id bigint NOT NULL,
    importe_variacion arreglalo.dinero NOT NULL,
    motivo text NOT NULL,
    propuesta_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    proponente_id bigint NOT NULL,
    CONSTRAINT modificacion_precio_importe_variacion_check CHECK (((importe_variacion)::numeric <> (0)::numeric))
);


--
-- Name: modificacion_precio_modificacion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.modificacion_precio ALTER COLUMN modificacion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.modificacion_precio_modificacion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: movimiento_financiero; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.movimiento_financiero (
    movimiento_id bigint NOT NULL,
    solicitud_financiera_id bigint NOT NULL,
    clave_ejecucion text NOT NULL,
    importe_ejecutado arreglalo.dinero_positivo NOT NULL,
    iniciado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    estado text DEFAULT 'iniciado'::text NOT NULL,
    confirmado_en timestamp with time zone,
    referencia_externa text,
    cuenta_bancaria_id bigint,
    CONSTRAINT movimiento_financiero_check CHECK (((estado = 'confirmado'::text) = (confirmado_en IS NOT NULL))),
    CONSTRAINT movimiento_financiero_check1 CHECK (((confirmado_en IS NULL) OR (confirmado_en >= iniciado_en))),
    CONSTRAINT movimiento_financiero_clave_ejecucion_check CHECK ((length(btrim(clave_ejecucion)) > 0)),
    CONSTRAINT movimiento_financiero_estado_check CHECK ((estado = ANY (ARRAY['iniciado'::text, 'incierto'::text, 'confirmado'::text, 'fallido'::text])))
);


--
-- Name: movimiento_financiero_movimiento_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.movimiento_financiero ALTER COLUMN movimiento_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.movimiento_financiero_movimiento_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: multa; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.multa (
    multa_id bigint NOT NULL,
    sancion_id bigint NOT NULL,
    importe arreglalo.dinero_positivo NOT NULL,
    impuesta_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: multa_multa_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.multa ALTER COLUMN multa_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.multa_multa_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: oferta; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.oferta (
    oferta_id bigint NOT NULL,
    solicitud_id bigint NOT NULL,
    trabajador_id bigint NOT NULL,
    presentada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    estado text DEFAULT 'presentada'::text NOT NULL,
    CONSTRAINT oferta_estado_check CHECK ((estado = ANY (ARRAY['presentada'::text, 'retirada'::text, 'seleccionada'::text])))
);


--
-- Name: oferta_oferta_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.oferta ALTER COLUMN oferta_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.oferta_oferta_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: opinion_invalidada; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.opinion_invalidada (
    calificacion_id bigint NOT NULL,
    reporte_id bigint NOT NULL
);


--
-- Name: pago_directo; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.pago_directo (
    pago_directo_id bigint NOT NULL,
    reserva_id bigint NOT NULL,
    importe_declarado arreglalo.dinero_positivo NOT NULL,
    declarado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    confirmado_en timestamp with time zone,
    CONSTRAINT pago_directo_check CHECK (((confirmado_en IS NULL) OR (confirmado_en >= declarado_en)))
);


--
-- Name: pago_directo_pago_directo_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.pago_directo ALTER COLUMN pago_directo_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.pago_directo_pago_directo_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: pago_multa; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.pago_multa (
    pago_multa_id bigint NOT NULL,
    multa_id bigint NOT NULL,
    movimiento_id bigint NOT NULL
);


--
-- Name: pago_multa_pago_multa_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.pago_multa ALTER COLUMN pago_multa_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.pago_multa_pago_multa_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: perfil_usuario; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.perfil_usuario (
    usuario_id bigint NOT NULL,
    nombre text NOT NULL,
    telefono text,
    correo_contacto text,
    direccion text,
    zona_id bigint,
    CONSTRAINT perfil_usuario_nombre_check CHECK ((length(btrim(nombre)) > 0))
);


--
-- Name: queja_cliente; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.queja_cliente (
    queja_id bigint NOT NULL,
    cliente_id bigint NOT NULL,
    reserva_id bigint,
    categoria text NOT NULL,
    descripcion text NOT NULL,
    estado text DEFAULT 'abierta'::text NOT NULL,
    respuesta text,
    respondida_por_id bigint,
    respondida_en timestamp with time zone,
    presentada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    actualizada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT queja_cliente_categoria_check CHECK ((categoria = ANY (ARRAY['trabajador'::text, 'pago'::text, 'reserva'::text, 'cuenta'::text, 'plataforma'::text, 'otro'::text]))),
    CONSTRAINT queja_cliente_descripcion_check CHECK (((char_length(btrim(descripcion)) >= 10) AND (char_length(btrim(descripcion)) <= 3000))),
    CONSTRAINT queja_cliente_estado_check CHECK ((estado = ANY (ARRAY['abierta'::text, 'en_revision'::text, 'respondida'::text, 'cerrada'::text])))
);


--
-- Name: queja_cliente_queja_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.queja_cliente ALTER COLUMN queja_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.queja_cliente_queja_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: reclamo; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.reclamo (
    reclamo_id bigint NOT NULL,
    reserva_id bigint NOT NULL,
    reportante_id bigint NOT NULL,
    descripcion text NOT NULL,
    presentado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    estado text DEFAULT 'abierto'::text NOT NULL,
    CONSTRAINT reclamo_estado_check CHECK ((estado = ANY (ARRAY['abierto'::text, 'en_revision'::text, 'resuelto'::text])))
);


--
-- Name: reclamo_operacion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.reclamo_operacion (
    reclamo_id bigint NOT NULL,
    solicitud_financiera_id bigint NOT NULL
);


--
-- Name: reclamo_reclamo_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.reclamo ALTER COLUMN reclamo_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.reclamo_reclamo_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: recuperacion_deuda; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.recuperacion_deuda (
    recuperacion_id bigint NOT NULL,
    deuda_id bigint NOT NULL,
    movimiento_recuperacion_id bigint NOT NULL
);


--
-- Name: recuperacion_deuda_recuperacion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.recuperacion_deuda ALTER COLUMN recuperacion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.recuperacion_deuda_recuperacion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: reembolso_cancelacion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.reembolso_cancelacion (
    solicitud_financiera_id bigint NOT NULL,
    cancelacion_id bigint NOT NULL
);


--
-- Name: regla_financiera; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.regla_financiera (
    regla_id bigint NOT NULL,
    codigo_version text NOT NULL,
    tasa_anticipo numeric NOT NULL,
    tasa_comision numeric NOT NULL,
    tasa_urgencia numeric NOT NULL,
    registrada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT regla_financiera_tasa_anticipo_check CHECK ((tasa_anticipo = 0.25)),
    CONSTRAINT regla_financiera_tasa_comision_check CHECK ((tasa_comision = 0.05)),
    CONSTRAINT regla_financiera_tasa_urgencia_check CHECK ((tasa_urgencia = 0.10))
);


--
-- Name: regla_financiera_regla_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.regla_financiera ALTER COLUMN regla_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.regla_financiera_regla_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: reporte_opinion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.reporte_opinion (
    reporte_id bigint NOT NULL,
    calificacion_id bigint NOT NULL,
    reportante_id bigint NOT NULL,
    motivo text NOT NULL,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    creado_en timestamp with time zone DEFAULT now() NOT NULL,
    responsable_id bigint,
    decision text,
    fundamento text,
    resuelto_en timestamp with time zone,
    CONSTRAINT reporte_opinion_check CHECK (((estado = 'resuelto'::text) = ((decision IS NOT NULL) AND (fundamento IS NOT NULL) AND (resuelto_en IS NOT NULL)))),
    CONSTRAINT reporte_opinion_decision_check CHECK ((decision = ANY (ARRAY['conservar'::text, 'invalidar'::text]))),
    CONSTRAINT reporte_opinion_estado_check CHECK ((estado = ANY (ARRAY['pendiente'::text, 'en_revision'::text, 'resuelto'::text]))),
    CONSTRAINT reporte_opinion_motivo_check CHECK (((length(TRIM(BOTH FROM motivo)) >= 1) AND (length(TRIM(BOTH FROM motivo)) <= 2000)))
);


--
-- Name: reporte_opinion_reporte_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

CREATE SEQUENCE arreglalo.reporte_opinion_reporte_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: reporte_opinion_reporte_id_seq; Type: SEQUENCE OWNED BY; Schema: arreglalo; Owner: -
--

ALTER SEQUENCE arreglalo.reporte_opinion_reporte_id_seq OWNED BY arreglalo.reporte_opinion.reporte_id;


--
-- Name: reserva; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.reserva (
    reserva_id bigint NOT NULL,
    cotizacion_id bigint NOT NULL,
    registrada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    inicio_programado timestamp with time zone NOT NULL,
    estado text DEFAULT 'pendiente_anticipo'::text NOT NULL,
    CONSTRAINT reserva_estado_check CHECK ((estado = ANY (ARRAY['pendiente_anticipo'::text, 'reservada'::text, 'en_ejecucion'::text, 'finalizada'::text, 'cancelada'::text])))
);


--
-- Name: reserva_reserva_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.reserva ALTER COLUMN reserva_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.reserva_reserva_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: resolucion_discrepancia_pago; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.resolucion_discrepancia_pago (
    resolucion_id bigint NOT NULL,
    pago_directo_id bigint NOT NULL,
    responsable_id bigint NOT NULL,
    resultado text NOT NULL,
    motivo text NOT NULL,
    resuelta_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT resolucion_discrepancia_pago_motivo_ck CHECK (((char_length(btrim(motivo)) >= 1) AND (char_length(btrim(motivo)) <= 2000))),
    CONSTRAINT resolucion_discrepancia_pago_resultado_ck CHECK ((resultado = ANY (ARRAY['pago_acreditado'::text, 'pago_no_acreditado'::text])))
);


--
-- Name: resolucion_discrepancia_pago_resolucion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.resolucion_discrepancia_pago ALTER COLUMN resolucion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.resolucion_discrepancia_pago_resolucion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: respuesta_asistencia; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.respuesta_asistencia (
    respuesta_asistencia_id bigint NOT NULL,
    asistencia_id bigint NOT NULL,
    respuesta text NOT NULL,
    respondida_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT respuesta_asistencia_respuesta_check CHECK ((respuesta = ANY (ARRAY['confirmada'::text, 'rechazada'::text])))
);


--
-- Name: respuesta_asistencia_respuesta_asistencia_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.respuesta_asistencia ALTER COLUMN respuesta_asistencia_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.respuesta_asistencia_respuesta_asistencia_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: respuesta_opinion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.respuesta_opinion (
    respuesta_id bigint NOT NULL,
    calificacion_id bigint NOT NULL,
    texto text NOT NULL,
    registrada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: respuesta_opinion_respuesta_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.respuesta_opinion ALTER COLUMN respuesta_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.respuesta_opinion_respuesta_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: revision_documento; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.revision_documento (
    revision_id bigint NOT NULL,
    documento_id bigint NOT NULL,
    revisor_id bigint NOT NULL,
    resultado text NOT NULL,
    motivo text NOT NULL,
    revisado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT revision_documento_resultado_check CHECK ((resultado = ANY (ARRAY['aprobado'::text, 'rechazado'::text, 'requiere_informacion'::text])))
);


--
-- Name: revision_documento_revision_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.revision_documento ALTER COLUMN revision_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.revision_documento_revision_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: revision_perfil_trabajador; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.revision_perfil_trabajador (
    revision_id bigint NOT NULL,
    trabajador_id bigint NOT NULL,
    nombre text,
    telefono text,
    correo_contacto text,
    direccion text,
    zona_id bigint,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    presentado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    revisado_por_id bigint,
    revisado_en timestamp with time zone,
    motivo text,
    CONSTRAINT revision_perfil_trabajador_estado_check CHECK ((estado = ANY (ARRAY['pendiente'::text, 'aprobado'::text, 'rechazado'::text, 'reemplazado'::text])))
);


--
-- Name: revision_perfil_trabajador_revision_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.revision_perfil_trabajador ALTER COLUMN revision_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.revision_perfil_trabajador_revision_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: rol; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.rol (
    rol_id bigint NOT NULL,
    codigo text NOT NULL,
    descripcion text NOT NULL
);


--
-- Name: rol_rol_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.rol ALTER COLUMN rol_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.rol_rol_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: sancion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.sancion (
    sancion_id bigint NOT NULL,
    incidente_id bigint NOT NULL,
    usuario_id bigint NOT NULL,
    motivo text NOT NULL,
    inicio timestamp with time zone NOT NULL,
    fin timestamp with time zone NOT NULL,
    aplicada_por_id bigint,
    CONSTRAINT sancion_check CHECK ((fin > inicio))
);


--
-- Name: sancion_sancion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.sancion ALTER COLUMN sancion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.sancion_sancion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: seleccion_trabajador; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.seleccion_trabajador (
    seleccion_id bigint NOT NULL,
    solicitud_id bigint NOT NULL,
    trabajador_id bigint NOT NULL,
    seleccionada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: seleccion_trabajador_seleccion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.seleccion_trabajador ALTER COLUMN seleccion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.seleccion_trabajador_seleccion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: servicio_solicitado; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.servicio_solicitado (
    servicio_solicitado_id bigint NOT NULL,
    solicitud_id bigint NOT NULL,
    numero smallint NOT NULL,
    categoria_id bigint NOT NULL,
    descripcion text NOT NULL,
    CONSTRAINT servicio_solicitado_numero_check CHECK ((numero = ANY (ARRAY[1, 2])))
);


--
-- Name: TABLE servicio_solicitado; Type: COMMENT; Schema: arreglalo; Owner: -
--

COMMENT ON TABLE arreglalo.servicio_solicitado IS 'UNIQUE(solicitud_id,numero) y numero en 1,2 imponen el máximo de dos sin carreras concurrentes.';


--
-- Name: servicio_solicitado_servicio_solicitado_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.servicio_solicitado ALTER COLUMN servicio_solicitado_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.servicio_solicitado_servicio_solicitado_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: solicitud; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.solicitud (
    solicitud_id bigint NOT NULL,
    cliente_id bigint NOT NULL,
    descripcion text NOT NULL,
    presupuesto_aproximado arreglalo.dinero_no_negativo,
    ubicacion_servicio text NOT NULL,
    zona_id bigint NOT NULL,
    creada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    urgente boolean DEFAULT false NOT NULL,
    estado text DEFAULT 'publicada'::text NOT NULL,
    reserva_origen_id bigint,
    CONSTRAINT solicitud_estado_check CHECK ((estado = ANY (ARRAY['borrador'::text, 'publicada'::text, 'seleccionada'::text, 'cancelada'::text, 'cerrada'::text])))
);

CREATE TABLE arreglalo.evidencia_solicitud_revision (
    evidencia_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    solicitud_id bigint NOT NULL,
    nombre_archivo text NOT NULL,
    tipo_mime text NOT NULL,
    contenido bytea NOT NULL,
    cargada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT evidencia_solicitud_revision_nombre_check CHECK ((char_length(btrim(nombre_archivo)) BETWEEN 1 AND 180)),
    CONSTRAINT evidencia_solicitud_revision_tipo_check CHECK ((tipo_mime = ANY (ARRAY['image/jpeg'::text, 'image/jpg'::text, 'image/png'::text]))),
    CONSTRAINT evidencia_solicitud_revision_contenido_check CHECK (((octet_length(contenido) >= 8) AND (octet_length(contenido) <= 5242880)))
);

CREATE INDEX evidencia_solicitud_revision_solicitud_idx ON arreglalo.evidencia_solicitud_revision USING btree (solicitud_id, evidencia_id);

COMMENT ON TABLE arreglalo.evidencia_solicitud_revision IS 'Imágenes opcionales adjuntas por el cliente a una solicitud de revisión postservicio.';


--
-- Name: solicitud_devolucion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.solicitud_devolucion (
    devolucion_id bigint NOT NULL,
    reserva_id bigint NOT NULL,
    cliente_id bigint NOT NULL,
    motivo_cliente text NOT NULL,
    incidente_en timestamp with time zone,
    evidencia_cliente_nombre text,
    evidencia_cliente_mime text,
    evidencia_cliente bytea,
    estado text DEFAULT 'solicitada'::text NOT NULL,
    solicitada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    respuesta_solicitada_en timestamp with time zone,
    plazo_respuesta_hasta timestamp with time zone,
    respuesta_trabajador text,
    respuesta_registrada_en timestamp with time zone,
    sin_respuesta_registrada_en timestamp with time zone,
    causal_determinada text,
    regla_aplicada text,
    importe_autorizado numeric(12,2),
    solicitud_financiera_id bigint,
    motivo_decision text,
    responsable_id bigint,
    decidida_en timestamp with time zone,
    comprobante_devolucion_nombre text,
    comprobante_devolucion_mime text,
    comprobante_devolucion bytea,
    devuelta_en timestamp with time zone,
    CONSTRAINT solicitud_devolucion_check CHECK ((((evidencia_cliente IS NULL) AND (evidencia_cliente_nombre IS NULL) AND (evidencia_cliente_mime IS NULL)) OR ((evidencia_cliente IS NOT NULL) AND (evidencia_cliente_nombre IS NOT NULL) AND (evidencia_cliente_mime IS NOT NULL) AND (evidencia_cliente_mime = ANY (ARRAY['application/pdf'::text, 'image/png'::text, 'image/jpeg'::text])) AND ((octet_length(evidencia_cliente) >= 5) AND (octet_length(evidencia_cliente) <= 5242880))))),
    CONSTRAINT solicitud_devolucion_check1 CHECK ((((comprobante_devolucion IS NULL) AND (comprobante_devolucion_nombre IS NULL) AND (comprobante_devolucion_mime IS NULL) AND (devuelta_en IS NULL)) OR ((comprobante_devolucion IS NOT NULL) AND (comprobante_devolucion_nombre IS NOT NULL) AND (comprobante_devolucion_mime IS NOT NULL) AND (comprobante_devolucion_mime = ANY (ARRAY['application/pdf'::text, 'image/png'::text, 'image/jpeg'::text])) AND ((octet_length(comprobante_devolucion) >= 5) AND (octet_length(comprobante_devolucion) <= 5242880)) AND (devuelta_en IS NOT NULL)))),
    CONSTRAINT solicitud_devolucion_check2 CHECK (((estado <> 'devuelta'::text) OR ((importe_autorizado IS NOT NULL) AND (importe_autorizado > (0)::numeric) AND (comprobante_devolucion IS NOT NULL)))),
    CONSTRAINT solicitud_devolucion_check3 CHECK (((estado <> ALL (ARRAY['aprobada'::text, 'rechazada'::text, 'devuelta'::text])) OR ((responsable_id IS NOT NULL) AND (decidida_en IS NOT NULL) AND (causal_determinada IS NOT NULL) AND (regla_aplicada IS NOT NULL) AND (motivo_decision IS NOT NULL)))),
    CONSTRAINT solicitud_devolucion_check4 CHECK (((estado <> 'esperando_trabajador'::text) OR ((respuesta_solicitada_en IS NOT NULL) AND (plazo_respuesta_hasta IS NOT NULL)))),
    CONSTRAINT solicitud_devolucion_estado_check CHECK ((estado = ANY (ARRAY['solicitada'::text, 'esperando_trabajador'::text, 'respuesta_recibida'::text, 'sin_respuesta'::text, 'en_revision'::text, 'escalada'::text, 'aprobada'::text, 'rechazada'::text, 'devuelta'::text]))),
    CONSTRAINT solicitud_devolucion_importe_autorizado_check CHECK (((importe_autorizado IS NULL) OR (importe_autorizado >= (0)::numeric))),
    CONSTRAINT solicitud_devolucion_motivo_cliente_check CHECK (((char_length(btrim(motivo_cliente)) >= 10) AND (char_length(btrim(motivo_cliente)) <= 4000)))
);


--
-- Name: solicitud_devolucion_devolucion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.solicitud_devolucion ALTER COLUMN devolucion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.solicitud_devolucion_devolucion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: solicitud_financiera; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.solicitud_financiera (
    solicitud_financiera_id bigint NOT NULL,
    reserva_id bigint,
    tipo text NOT NULL,
    importe_solicitado arreglalo.dinero_positivo NOT NULL,
    solicitante_id bigint NOT NULL,
    solicitada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT solicitud_financiera_check CHECK (((reserva_id IS NOT NULL) OR (tipo = ANY (ARRAY['pago_multa'::text, 'recuperacion_deuda'::text])))),
    CONSTRAINT solicitud_financiera_tipo_check CHECK ((tipo = ANY (ARRAY['anticipo'::text, 'complemento_anticipo'::text, 'desembolso'::text, 'reembolso'::text, 'compensacion_trabajador'::text, 'recuperacion_deuda'::text, 'pago_multa'::text])))
);


--
-- Name: solicitud_financiera_solicitud_financiera_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.solicitud_financiera ALTER COLUMN solicitud_financiera_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.solicitud_financiera_solicitud_financiera_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: solicitud_solicitud_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.solicitud ALTER COLUMN solicitud_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.solicitud_solicitud_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: suspension_voluntaria; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.suspension_voluntaria (
    suspension_id bigint NOT NULL,
    usuario_id bigint NOT NULL,
    inicio timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    reactivada_en timestamp with time zone,
    eliminada_en timestamp with time zone,
    CONSTRAINT suspension_voluntaria_check CHECK (((reactivada_en IS NULL) OR (reactivada_en >= inicio))),
    CONSTRAINT suspension_voluntaria_check1 CHECK (((eliminada_en IS NULL) OR (eliminada_en >= inicio))),
    CONSTRAINT suspension_voluntaria_check2 CHECK (((reactivada_en IS NULL) OR (eliminada_en IS NULL)))
);


--
-- Name: suspension_voluntaria_suspension_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.suspension_voluntaria ALTER COLUMN suspension_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.suspension_voluntaria_suspension_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: trabajador; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.trabajador (
    usuario_id bigint NOT NULL,
    zona_id bigint NOT NULL
);


--
-- Name: trabajador_categoria; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.trabajador_categoria (
    trabajador_id bigint NOT NULL,
    categoria_id bigint NOT NULL
);


--
-- Name: usuario; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.usuario (
    usuario_id bigint NOT NULL,
    creado_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    estado text DEFAULT 'activo'::text NOT NULL,
    CONSTRAINT usuario_estado_check CHECK ((estado = ANY (ARRAY['activo'::text, 'suspendido_voluntario'::text, 'suspendido_sancion'::text, 'eliminado'::text])))
);


--
-- Name: usuario_rol; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.usuario_rol (
    usuario_id bigint NOT NULL,
    rol_id bigint NOT NULL
);


--
-- Name: usuario_usuario_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.usuario ALTER COLUMN usuario_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.usuario_usuario_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: version_calificacion; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.version_calificacion (
    version_calificacion_id bigint NOT NULL,
    calificacion_id bigint NOT NULL,
    version integer NOT NULL,
    puntuacion numeric NOT NULL,
    opinion text,
    registrada_en timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT version_calificacion_puntuacion_check CHECK (((puntuacion >= (1)::numeric) AND (puntuacion <= (5)::numeric) AND (puntuacion = trunc(puntuacion)) AND (puntuacion <> 'NaN'::numeric) AND (puntuacion <> 'Infinity'::numeric))),
    CONSTRAINT version_calificacion_version_check CHECK ((version > 0))
);


--
-- Name: v_calificacion_vigente; Type: VIEW; Schema: arreglalo; Owner: -
--

CREATE VIEW arreglalo.v_calificacion_vigente AS
 SELECT DISTINCT ON (c.calificacion_id) c.calificacion_id,
    c.reserva_id,
    v.puntuacion,
    v.opinion,
    v.registrada_en
   FROM (arreglalo.calificacion c
     JOIN arreglalo.version_calificacion v USING (calificacion_id))
  ORDER BY c.calificacion_id, v.version DESC;


--
-- Name: visita; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.visita (
    visita_id bigint NOT NULL,
    oferta_id bigint NOT NULL,
    programada_en timestamp with time zone NOT NULL,
    estado text DEFAULT 'programada'::text NOT NULL,
    realizada_en timestamp with time zone,
    cancelada_en timestamp with time zone,
    CONSTRAINT visita_check CHECK (((estado = 'realizada'::text) = (realizada_en IS NOT NULL))),
    CONSTRAINT visita_check1 CHECK (((estado = 'cancelada'::text) = (cancelada_en IS NOT NULL))),
    CONSTRAINT visita_estado_check CHECK ((estado = ANY (ARRAY['programada'::text, 'realizada'::text, 'cancelada'::text])))
);


--
-- Name: v_contratacion; Type: VIEW; Schema: arreglalo; Owner: -
--

CREATE VIEW arreglalo.v_contratacion AS
 SELECT r.reserva_id,
    r.cotizacion_id,
    r.registrada_en,
    r.inicio_programado,
    r.estado,
    s.cliente_id,
    o.trabajador_id,
    s.solicitud_id,
    c.regla_id,
    c.visita_id,
    s.urgente,
    c.mano_obra,
    c.materiales,
    c.transporte
   FROM ((((arreglalo.reserva r
     JOIN arreglalo.cotizacion c USING (cotizacion_id))
     JOIN arreglalo.visita v ON ((v.visita_id = c.visita_id)))
     JOIN arreglalo.oferta o ON ((o.oferta_id = v.oferta_id)))
     JOIN arreglalo.solicitud s ON ((s.solicitud_id = o.solicitud_id)));


--
-- Name: v_condiciones_vigentes; Type: VIEW; Schema: arreglalo; Owner: -
--

CREATE VIEW arreglalo.v_condiciones_vigentes AS
 SELECT v.reserva_id,
    v.cliente_id,
    v.trabajador_id,
    v.estado,
    arreglalo.precio_reserva(v.reserva_id) AS precio_final,
    round((arreglalo.precio_reserva(v.reserva_id) * rf.tasa_anticipo), 2) AS anticipo_objetivo,
    round((round((arreglalo.precio_reserva(v.reserva_id) * rf.tasa_anticipo), 2) * rf.tasa_comision), 2) AS comision_objetivo
   FROM (arreglalo.v_contratacion v
     JOIN arreglalo.regla_financiera rf USING (regla_id));


--
-- Name: v_liquidacion_cancelacion; Type: VIEW; Schema: arreglalo; Owner: -
--

CREATE VIEW arreglalo.v_liquidacion_cancelacion AS
 SELECT ca.cancelacion_id,
    ca.reserva_id,
    COALESCE(da.causal, ca.causal_declarada) AS causal,
    b.recibido,
    b.desembolsado,
        CASE
            WHEN (COALESCE(da.causal, ca.causal_declarada) = ANY (ARRAY['trabajador_cancela'::text, 'trabajador_no_asiste'::text])) THEN (0)::numeric
            WHEN (b.recibido = (0)::numeric) THEN (0)::numeric
            ELSE b.comision
        END AS comision,
    GREATEST((0)::numeric, ((b.recibido - b.desembolsado) - b.comision)) AS fondo_no_desembolsado,
        CASE COALESCE(da.causal, ca.causal_declarada)
            WHEN 'trabajador_cancela'::text THEN b.recibido
            WHEN 'trabajador_no_asiste'::text THEN b.recibido
            WHEN 'cliente_tardia'::text THEN (0)::numeric
            WHEN 'cliente_no_asiste'::text THEN round((GREATEST((0)::numeric, ((b.recibido - b.desembolsado) - b.comision)) / (2)::numeric), 2)
            ELSE GREATEST((0)::numeric, ((b.recibido - b.desembolsado) - b.comision))
        END AS reembolso_debido,
        CASE COALESCE(da.causal, ca.causal_declarada)
            WHEN 'cliente_tardia'::text THEN round((GREATEST((0)::numeric, ((b.recibido - b.desembolsado) - b.comision)) / (2)::numeric), 2)
            WHEN 'cliente_no_asiste'::text THEN (GREATEST((0)::numeric, ((b.recibido - b.desembolsado) - b.comision)) - round((GREATEST((0)::numeric, ((b.recibido - b.desembolsado) - b.comision)) / (2)::numeric), 2))
            ELSE (0)::numeric
        END AS compensacion_trabajador
   FROM ((((arreglalo.cancelacion ca
     LEFT JOIN arreglalo.decision_administrativa da USING (decision_id))
     JOIN arreglalo.v_contratacion vc ON ((vc.reserva_id = ca.reserva_id)))
     JOIN arreglalo.regla_financiera rf ON ((rf.regla_id = vc.regla_id)))
     CROSS JOIN LATERAL ( SELECT COALESCE(sum((m.importe_ejecutado)::numeric) FILTER (WHERE (sf.tipo = ANY (ARRAY['anticipo'::text, 'complemento_anticipo'::text]))), (0)::numeric) AS recibido,
            COALESCE(sum((m.importe_ejecutado)::numeric) FILTER (WHERE (sf.tipo = 'desembolso'::text)), (0)::numeric) AS desembolsado,
            round((round((arreglalo.precio_reserva(ca.reserva_id, ca.solicitada_en) * rf.tasa_anticipo), 2) * rf.tasa_comision), 2) AS comision
           FROM (arreglalo.solicitud_financiera sf
             JOIN arreglalo.movimiento_financiero m USING (solicitud_financiera_id))
          WHERE ((sf.reserva_id = ca.reserva_id) AND (m.estado = 'confirmado'::text) AND (m.confirmado_en <= ca.solicitada_en))) b);


--
-- Name: v_fondo; Type: VIEW; Schema: arreglalo; Owner: -
--

CREATE VIEW arreglalo.v_fondo AS
 SELECT cv.reserva_id,
    cv.precio_final,
    cv.anticipo_objetivo,
    COALESCE(lc.comision, cv.comision_objetivo) AS comision_vigente,
    mv.recibido,
    mv.desembolsado,
    mv.reembolsado,
    COALESCE(cf.comprometido, (0)::numeric) AS comprometido,
    GREATEST((0)::numeric, (cv.anticipo_objetivo - mv.recibido)) AS complemento_anticipo,
    (((mv.recibido - mv.desembolsado) - mv.reembolsado) - COALESCE(lc.comision, cv.comision_objetivo)) AS fondo_retenido,
    GREATEST((0)::numeric, ((((mv.recibido - mv.desembolsado) - mv.reembolsado) - COALESCE(lc.comision, cv.comision_objetivo)) - COALESCE(cf.comprometido, (0)::numeric))) AS disponible,
    ((cv.precio_final - mv.recibido) - COALESCE(pd.pagado, (0)::numeric)) AS saldo_directo
   FROM ((((arreglalo.v_condiciones_vigentes cv
     LEFT JOIN arreglalo.v_liquidacion_cancelacion lc USING (reserva_id))
     CROSS JOIN LATERAL ( SELECT COALESCE(sum((m.importe_ejecutado)::numeric) FILTER (WHERE (sf.tipo = ANY (ARRAY['anticipo'::text, 'complemento_anticipo'::text]))), (0)::numeric) AS recibido,
            COALESCE(sum((m.importe_ejecutado)::numeric) FILTER (WHERE (sf.tipo = ANY (ARRAY['desembolso'::text, 'compensacion_trabajador'::text]))), (0)::numeric) AS desembolsado,
            COALESCE(sum((m.importe_ejecutado)::numeric) FILTER (WHERE (sf.tipo = 'reembolso'::text)), (0)::numeric) AS reembolsado
           FROM (arreglalo.solicitud_financiera sf
             JOIN arreglalo.movimiento_financiero m USING (solicitud_financiera_id))
          WHERE ((sf.reserva_id = cv.reserva_id) AND (m.estado = 'confirmado'::text))) mv)
     LEFT JOIN LATERAL ( SELECT sum((df.importe_autorizado)::numeric) AS comprometido
           FROM ((arreglalo.compromiso_fondo c
             JOIN arreglalo.decision_financiera df USING (decision_financiera_id))
             JOIN arreglalo.solicitud_financiera sf USING (solicitud_financiera_id))
          WHERE ((sf.reserva_id = cv.reserva_id) AND (c.cerrado_en IS NULL))) cf ON (true))
     LEFT JOIN LATERAL ( SELECT sum((pago_directo.importe_declarado)::numeric) AS pagado
           FROM arreglalo.pago_directo
          WHERE ((pago_directo.reserva_id = cv.reserva_id) AND (pago_directo.confirmado_en IS NOT NULL))) pd ON (true));


--
-- Name: v_promedio_trabajador; Type: VIEW; Schema: arreglalo; Owner: -
--

CREATE VIEW arreglalo.v_promedio_trabajador AS
 SELECT vc.trabajador_id,
    count(*) AS opiniones,
    round(avg(cv.puntuacion), 2) AS puntuacion_promedio
   FROM (arreglalo.v_calificacion_vigente cv
     JOIN arreglalo.v_contratacion vc USING (reserva_id))
  GROUP BY vc.trabajador_id;


--
-- Name: VIEW v_promedio_trabajador; Type: COMMENT; Schema: arreglalo; Owner: -
--

COMMENT ON VIEW arreglalo.v_promedio_trabajador IS 'Cada nueva opinión aporta una nota. Editar una opinión reemplaza su nota vigente y conserva versiones anteriores.';


--
-- Name: v_reputacion_moderada; Type: VIEW; Schema: arreglalo; Owner: -
--

CREATE VIEW arreglalo.v_reputacion_moderada AS
 SELECT vc.trabajador_id,
    (count(*))::integer AS cantidad,
    round(avg(v.puntuacion), 2) AS promedio
   FROM ((arreglalo.calificacion c
     JOIN arreglalo.v_contratacion vc USING (reserva_id))
     JOIN LATERAL ( SELECT version_calificacion.puntuacion
           FROM arreglalo.version_calificacion
          WHERE (version_calificacion.calificacion_id = c.calificacion_id)
          ORDER BY version_calificacion.version DESC
         LIMIT 1) v ON (true))
  WHERE (NOT (EXISTS ( SELECT 1
           FROM arreglalo.opinion_invalidada i
          WHERE (i.calificacion_id = c.calificacion_id))))
  GROUP BY vc.trabajador_id;


--
-- Name: version_calificacion_version_calificacion_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.version_calificacion ALTER COLUMN version_calificacion_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.version_calificacion_version_calificacion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: visita_visita_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.visita ALTER COLUMN visita_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.visita_visita_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: zona; Type: TABLE; Schema: arreglalo; Owner: -
--

CREATE TABLE arreglalo.zona (
    zona_id bigint NOT NULL,
    codigo text NOT NULL,
    nombre text NOT NULL
);


--
-- Name: zona_zona_id_seq; Type: SEQUENCE; Schema: arreglalo; Owner: -
--

ALTER TABLE arreglalo.zona ALTER COLUMN zona_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME arreglalo.zona_zona_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: reporte_opinion reporte_id; Type: DEFAULT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reporte_opinion ALTER COLUMN reporte_id SET DEFAULT nextval('arreglalo.reporte_opinion_reporte_id_seq'::regclass);


--
-- Name: apelacion_sancion apelacion_sancion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.apelacion_sancion
    ADD CONSTRAINT apelacion_sancion_pkey PRIMARY KEY (apelacion_id);


--
-- Name: autorizacion_movimiento autorizacion_movimiento_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.autorizacion_movimiento
    ADD CONSTRAINT autorizacion_movimiento_pkey PRIMARY KEY (movimiento_id);


--
-- Name: calificacion calificacion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.calificacion
    ADD CONSTRAINT calificacion_pkey PRIMARY KEY (calificacion_id);


--
-- Name: cancelacion_en_revision cancelacion_en_revision_declaracion_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cancelacion_en_revision
    ADD CONSTRAINT cancelacion_en_revision_declaracion_id_key UNIQUE (declaracion_id);


--
-- Name: cancelacion_en_revision cancelacion_en_revision_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cancelacion_en_revision
    ADD CONSTRAINT cancelacion_en_revision_pkey PRIMARY KEY (reserva_id);


--
-- Name: cancelacion cancelacion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cancelacion
    ADD CONSTRAINT cancelacion_pkey PRIMARY KEY (cancelacion_id);


--
-- Name: cancelacion cancelacion_reserva_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cancelacion
    ADD CONSTRAINT cancelacion_reserva_id_key UNIQUE (reserva_id);


--
-- Name: categoria categoria_codigo_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.categoria
    ADD CONSTRAINT categoria_codigo_key UNIQUE (codigo);


--
-- Name: categoria categoria_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.categoria
    ADD CONSTRAINT categoria_pkey PRIMARY KEY (categoria_id);


--
-- Name: codigo_finalizacion codigo_finalizacion_hash_codigo_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.codigo_finalizacion
    ADD CONSTRAINT codigo_finalizacion_hash_codigo_key UNIQUE (hash_codigo);


--
-- Name: codigo_finalizacion codigo_finalizacion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.codigo_finalizacion
    ADD CONSTRAINT codigo_finalizacion_pkey PRIMARY KEY (codigo_id);


--
-- Name: compromiso_fondo compromiso_fondo_decision_financiera_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.compromiso_fondo
    ADD CONSTRAINT compromiso_fondo_decision_financiera_id_key UNIQUE (decision_financiera_id);


--
-- Name: compromiso_fondo compromiso_fondo_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.compromiso_fondo
    ADD CONSTRAINT compromiso_fondo_pkey PRIMARY KEY (compromiso_id);


--
-- Name: cotizacion cotizacion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cotizacion
    ADD CONSTRAINT cotizacion_pkey PRIMARY KEY (cotizacion_id);


--
-- Name: cotizacion cotizacion_visita_id_version_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cotizacion
    ADD CONSTRAINT cotizacion_visita_id_version_key UNIQUE (visita_id, version);


--
-- Name: cuenta_acceso cuenta_acceso_identificador_acceso_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cuenta_acceso
    ADD CONSTRAINT cuenta_acceso_identificador_acceso_key UNIQUE (identificador_acceso);


--
-- Name: cuenta_acceso cuenta_acceso_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cuenta_acceso
    ADD CONSTRAINT cuenta_acceso_pkey PRIMARY KEY (usuario_id);


--
-- Name: cuenta_bancaria cuenta_bancaria_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cuenta_bancaria
    ADD CONSTRAINT cuenta_bancaria_pkey PRIMARY KEY (cuenta_bancaria_id);


--
-- Name: decision_administrativa decision_administrativa_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_administrativa
    ADD CONSTRAINT decision_administrativa_pkey PRIMARY KEY (decision_id);


--
-- Name: decision_cotizacion decision_cotizacion_cotizacion_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_cotizacion
    ADD CONSTRAINT decision_cotizacion_cotizacion_id_key UNIQUE (cotizacion_id);


--
-- Name: decision_cotizacion decision_cotizacion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_cotizacion
    ADD CONSTRAINT decision_cotizacion_pkey PRIMARY KEY (decision_cotizacion_id);


--
-- Name: decision_financiera decision_financiera_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_financiera
    ADD CONSTRAINT decision_financiera_pkey PRIMARY KEY (decision_financiera_id);


--
-- Name: decision_financiera decision_financiera_solicitud_financiera_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_financiera
    ADD CONSTRAINT decision_financiera_solicitud_financiera_id_key UNIQUE (solicitud_financiera_id);


--
-- Name: decision_modificacion decision_modificacion_modificacion_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_modificacion
    ADD CONSTRAINT decision_modificacion_modificacion_id_key UNIQUE (modificacion_id);


--
-- Name: decision_modificacion decision_modificacion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_modificacion
    ADD CONSTRAINT decision_modificacion_pkey PRIMARY KEY (decision_modificacion_id);


--
-- Name: declaracion_anticipo declaracion_anticipo_movimiento_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.declaracion_anticipo
    ADD CONSTRAINT declaracion_anticipo_movimiento_id_key UNIQUE (movimiento_id);


--
-- Name: declaracion_anticipo declaracion_anticipo_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.declaracion_anticipo
    ADD CONSTRAINT declaracion_anticipo_pkey PRIMARY KEY (declaracion_id);


--
-- Name: declaracion_asistencia declaracion_asistencia_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.declaracion_asistencia
    ADD CONSTRAINT declaracion_asistencia_pkey PRIMARY KEY (asistencia_id);


--
-- Name: deuda_trabajador deuda_trabajador_movimiento_desembolso_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.deuda_trabajador
    ADD CONSTRAINT deuda_trabajador_movimiento_desembolso_id_key UNIQUE (movimiento_desembolso_id);


--
-- Name: deuda_trabajador deuda_trabajador_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.deuda_trabajador
    ADD CONSTRAINT deuda_trabajador_pkey PRIMARY KEY (deuda_id);


--
-- Name: discrepancia_pago_directo discrepancia_pago_directo_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.discrepancia_pago_directo
    ADD CONSTRAINT discrepancia_pago_directo_pkey PRIMARY KEY (discrepancia_id);


--
-- Name: discrepancia_pago_directo discrepancia_pago_directo_solicitante_uk; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.discrepancia_pago_directo
    ADD CONSTRAINT discrepancia_pago_directo_solicitante_uk UNIQUE (pago_directo_id, solicitante_id);


--
-- Name: documento_verificacion documento_verificacion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.documento_verificacion
    ADD CONSTRAINT documento_verificacion_pkey PRIMARY KEY (documento_id);


--
-- Name: evento_reserva evento_reserva_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.evento_reserva
    ADD CONSTRAINT evento_reserva_pkey PRIMARY KEY (evento_id);


--
-- Name: evidencia_apelacion evidencia_apelacion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.evidencia_apelacion
    ADD CONSTRAINT evidencia_apelacion_pkey PRIMARY KEY (evidencia_id);


--
-- Name: evidencia_respuesta_devolucion evidencia_respuesta_devolucion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.evidencia_respuesta_devolucion
    ADD CONSTRAINT evidencia_respuesta_devolucion_pkey PRIMARY KEY (evidencia_id);


--
-- Name: finalizacion finalizacion_codigo_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.finalizacion
    ADD CONSTRAINT finalizacion_codigo_id_key UNIQUE (codigo_id);


--
-- Name: finalizacion finalizacion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.finalizacion
    ADD CONSTRAINT finalizacion_pkey PRIMARY KEY (finalizacion_id);


--
-- Name: gestion_revision_asistencia gestion_revision_asistencia_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.gestion_revision_asistencia
    ADD CONSTRAINT gestion_revision_asistencia_pkey PRIMARY KEY (respuesta_asistencia_id);


--
-- Name: historial_decision_apelacion historial_decision_apelacion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_decision_apelacion
    ADD CONSTRAINT historial_decision_apelacion_pkey PRIMARY KEY (decision_id);


--
-- Name: historial_declaracion_anticipo historial_declaracion_anticipo_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_declaracion_anticipo
    ADD CONSTRAINT historial_declaracion_anticipo_pkey PRIMARY KEY (historial_id);


--
-- Name: historial_queja_cliente historial_queja_cliente_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_queja_cliente
    ADD CONSTRAINT historial_queja_cliente_pkey PRIMARY KEY (historial_id);


--
-- Name: historial_solicitud_devolucion historial_solicitud_devolucion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_solicitud_devolucion
    ADD CONSTRAINT historial_solicitud_devolucion_pkey PRIMARY KEY (historial_id);


--
-- Name: historial_solicitud historial_solicitud_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_solicitud
    ADD CONSTRAINT historial_solicitud_pkey PRIMARY KEY (historial_id);


--
-- Name: incidente incidente_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.incidente
    ADD CONSTRAINT incidente_pkey PRIMARY KEY (incidente_id);


--
-- Name: incidente_usuario incidente_usuario_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.incidente_usuario
    ADD CONSTRAINT incidente_usuario_pkey PRIMARY KEY (incidente_id, usuario_id);


--
-- Name: modificacion_precio modificacion_precio_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.modificacion_precio
    ADD CONSTRAINT modificacion_precio_pkey PRIMARY KEY (modificacion_id);


--
-- Name: movimiento_financiero movimiento_financiero_clave_ejecucion_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.movimiento_financiero
    ADD CONSTRAINT movimiento_financiero_clave_ejecucion_key UNIQUE (clave_ejecucion);


--
-- Name: movimiento_financiero movimiento_financiero_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.movimiento_financiero
    ADD CONSTRAINT movimiento_financiero_pkey PRIMARY KEY (movimiento_id);


--
-- Name: multa multa_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.multa
    ADD CONSTRAINT multa_pkey PRIMARY KEY (multa_id);


--
-- Name: oferta oferta_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.oferta
    ADD CONSTRAINT oferta_pkey PRIMARY KEY (oferta_id);


--
-- Name: opinion_invalidada opinion_invalidada_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.opinion_invalidada
    ADD CONSTRAINT opinion_invalidada_pkey PRIMARY KEY (calificacion_id);


--
-- Name: pago_directo pago_directo_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.pago_directo
    ADD CONSTRAINT pago_directo_pkey PRIMARY KEY (pago_directo_id);


--
-- Name: pago_multa pago_multa_movimiento_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.pago_multa
    ADD CONSTRAINT pago_multa_movimiento_id_key UNIQUE (movimiento_id);


--
-- Name: pago_multa pago_multa_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.pago_multa
    ADD CONSTRAINT pago_multa_pkey PRIMARY KEY (pago_multa_id);


--
-- Name: perfil_usuario perfil_usuario_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.perfil_usuario
    ADD CONSTRAINT perfil_usuario_pkey PRIMARY KEY (usuario_id);


--
-- Name: queja_cliente queja_cliente_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.queja_cliente
    ADD CONSTRAINT queja_cliente_pkey PRIMARY KEY (queja_id);


--
-- Name: reclamo_operacion reclamo_operacion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reclamo_operacion
    ADD CONSTRAINT reclamo_operacion_pkey PRIMARY KEY (reclamo_id, solicitud_financiera_id);


--
-- Name: reclamo reclamo_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reclamo
    ADD CONSTRAINT reclamo_pkey PRIMARY KEY (reclamo_id);


--
-- Name: recuperacion_deuda recuperacion_deuda_movimiento_recuperacion_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.recuperacion_deuda
    ADD CONSTRAINT recuperacion_deuda_movimiento_recuperacion_id_key UNIQUE (movimiento_recuperacion_id);


--
-- Name: recuperacion_deuda recuperacion_deuda_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.recuperacion_deuda
    ADD CONSTRAINT recuperacion_deuda_pkey PRIMARY KEY (recuperacion_id);


--
-- Name: reembolso_cancelacion reembolso_cancelacion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reembolso_cancelacion
    ADD CONSTRAINT reembolso_cancelacion_pkey PRIMARY KEY (solicitud_financiera_id);


--
-- Name: regla_financiera regla_financiera_codigo_version_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.regla_financiera
    ADD CONSTRAINT regla_financiera_codigo_version_key UNIQUE (codigo_version);


--
-- Name: regla_financiera regla_financiera_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.regla_financiera
    ADD CONSTRAINT regla_financiera_pkey PRIMARY KEY (regla_id);


--
-- Name: reporte_opinion reporte_opinion_calificacion_id_reportante_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reporte_opinion
    ADD CONSTRAINT reporte_opinion_calificacion_id_reportante_id_key UNIQUE (calificacion_id, reportante_id);


--
-- Name: reporte_opinion reporte_opinion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reporte_opinion
    ADD CONSTRAINT reporte_opinion_pkey PRIMARY KEY (reporte_id);


--
-- Name: reserva reserva_cotizacion_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reserva
    ADD CONSTRAINT reserva_cotizacion_id_key UNIQUE (cotizacion_id);


--
-- Name: reserva reserva_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reserva
    ADD CONSTRAINT reserva_pkey PRIMARY KEY (reserva_id);


--
-- Name: resolucion_discrepancia_pago resolucion_discrepancia_pago_pago_uk; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.resolucion_discrepancia_pago
    ADD CONSTRAINT resolucion_discrepancia_pago_pago_uk UNIQUE (pago_directo_id);


--
-- Name: resolucion_discrepancia_pago resolucion_discrepancia_pago_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.resolucion_discrepancia_pago
    ADD CONSTRAINT resolucion_discrepancia_pago_pkey PRIMARY KEY (resolucion_id);


--
-- Name: respuesta_asistencia respuesta_asistencia_asistencia_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.respuesta_asistencia
    ADD CONSTRAINT respuesta_asistencia_asistencia_id_key UNIQUE (asistencia_id);


--
-- Name: respuesta_asistencia respuesta_asistencia_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.respuesta_asistencia
    ADD CONSTRAINT respuesta_asistencia_pkey PRIMARY KEY (respuesta_asistencia_id);


--
-- Name: respuesta_opinion respuesta_opinion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.respuesta_opinion
    ADD CONSTRAINT respuesta_opinion_pkey PRIMARY KEY (respuesta_id);


--
-- Name: revision_documento revision_documento_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.revision_documento
    ADD CONSTRAINT revision_documento_pkey PRIMARY KEY (revision_id);


--
-- Name: revision_perfil_trabajador revision_perfil_trabajador_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.revision_perfil_trabajador
    ADD CONSTRAINT revision_perfil_trabajador_pkey PRIMARY KEY (revision_id);


--
-- Name: rol rol_codigo_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.rol
    ADD CONSTRAINT rol_codigo_key UNIQUE (codigo);


--
-- Name: rol rol_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.rol
    ADD CONSTRAINT rol_pkey PRIMARY KEY (rol_id);


--
-- Name: sancion sancion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.sancion
    ADD CONSTRAINT sancion_pkey PRIMARY KEY (sancion_id);


--
-- Name: seleccion_trabajador seleccion_trabajador_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.seleccion_trabajador
    ADD CONSTRAINT seleccion_trabajador_pkey PRIMARY KEY (seleccion_id);


--
-- Name: servicio_solicitado servicio_solicitado_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.servicio_solicitado
    ADD CONSTRAINT servicio_solicitado_pkey PRIMARY KEY (servicio_solicitado_id);


--
-- Name: servicio_solicitado servicio_solicitado_solicitud_id_numero_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.servicio_solicitado
    ADD CONSTRAINT servicio_solicitado_solicitud_id_numero_key UNIQUE (solicitud_id, numero);


--
-- Name: solicitud_devolucion solicitud_devolucion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.solicitud_devolucion
    ADD CONSTRAINT solicitud_devolucion_pkey PRIMARY KEY (devolucion_id);


--
-- Name: solicitud_devolucion solicitud_devolucion_solicitud_financiera_id_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.solicitud_devolucion
    ADD CONSTRAINT solicitud_devolucion_solicitud_financiera_id_key UNIQUE (solicitud_financiera_id);


--
-- Name: solicitud_financiera solicitud_financiera_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.solicitud_financiera
    ADD CONSTRAINT solicitud_financiera_pkey PRIMARY KEY (solicitud_financiera_id);


--
-- Name: solicitud solicitud_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.solicitud
    ADD CONSTRAINT solicitud_pkey PRIMARY KEY (solicitud_id);


--
-- Name: suspension_voluntaria suspension_voluntaria_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.suspension_voluntaria
    ADD CONSTRAINT suspension_voluntaria_pkey PRIMARY KEY (suspension_id);


--
-- Name: trabajador_categoria trabajador_categoria_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.trabajador_categoria
    ADD CONSTRAINT trabajador_categoria_pkey PRIMARY KEY (trabajador_id, categoria_id);


--
-- Name: trabajador trabajador_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.trabajador
    ADD CONSTRAINT trabajador_pkey PRIMARY KEY (usuario_id);


--
-- Name: usuario usuario_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.usuario
    ADD CONSTRAINT usuario_pkey PRIMARY KEY (usuario_id);


--
-- Name: usuario_rol usuario_rol_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.usuario_rol
    ADD CONSTRAINT usuario_rol_pkey PRIMARY KEY (usuario_id, rol_id);


--
-- Name: version_calificacion version_calificacion_calificacion_id_version_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.version_calificacion
    ADD CONSTRAINT version_calificacion_calificacion_id_version_key UNIQUE (calificacion_id, version);


--
-- Name: version_calificacion version_calificacion_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.version_calificacion
    ADD CONSTRAINT version_calificacion_pkey PRIMARY KEY (version_calificacion_id);


--
-- Name: visita visita_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.visita
    ADD CONSTRAINT visita_pkey PRIMARY KEY (visita_id);


--
-- Name: zona zona_codigo_key; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.zona
    ADD CONSTRAINT zona_codigo_key UNIQUE (codigo);


--
-- Name: zona zona_pkey; Type: CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.zona
    ADD CONSTRAINT zona_pkey PRIMARY KEY (zona_id);


--
-- Name: apelacion_sancion_pendiente_uk; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE UNIQUE INDEX apelacion_sancion_pendiente_uk ON arreglalo.apelacion_sancion USING btree (sancion_id) WHERE (estado = 'pendiente'::text);


--
-- Name: apelacion_sancion_pendientes_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX apelacion_sancion_pendientes_idx ON arreglalo.apelacion_sancion USING btree (solicitada_en DESC, apelacion_id DESC) WHERE (estado = 'pendiente'::text);


--
-- Name: apelacion_sancion_por_solicitante_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX apelacion_sancion_por_solicitante_idx ON arreglalo.apelacion_sancion USING btree (solicitada_por_id, solicitada_en DESC, apelacion_id DESC);


--
-- Name: cotizacion_visita_id_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX cotizacion_visita_id_idx ON arreglalo.cotizacion USING btree (visita_id);


--
-- Name: declaracion_anticipo_bandeja_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX declaracion_anticipo_bandeja_idx ON arreglalo.declaracion_anticipo USING btree (solicitada_en, declaracion_id) WHERE (estado = 'pendiente'::text);


--
-- Name: declaracion_anticipo_cliente_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX declaracion_anticipo_cliente_idx ON arreglalo.declaracion_anticipo USING btree (cliente_id, solicitada_en DESC, declaracion_id DESC);


--
-- Name: declaracion_anticipo_pendiente_uk; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE UNIQUE INDEX declaracion_anticipo_pendiente_uk ON arreglalo.declaracion_anticipo USING btree (solicitud_financiera_id) WHERE (estado = 'pendiente'::text);


--
-- Name: evidencia_apelacion_por_solicitud_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX evidencia_apelacion_por_solicitud_idx ON arreglalo.evidencia_apelacion USING btree (apelacion_id, evidencia_id);


--
-- Name: historial_decision_apelacion_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX historial_decision_apelacion_idx ON arreglalo.historial_decision_apelacion USING btree (apelacion_id, decidida_en DESC, decision_id DESC);


--
-- Name: historial_declaracion_anticipo_fecha_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX historial_declaracion_anticipo_fecha_idx ON arreglalo.historial_declaracion_anticipo USING btree (registrada_en DESC, historial_id DESC);


--
-- Name: historial_queja_cliente_fecha_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX historial_queja_cliente_fecha_idx ON arreglalo.historial_queja_cliente USING btree (queja_id, registrada_en DESC, historial_id DESC);


--
-- Name: historial_solicitud_devolucion_fecha_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX historial_solicitud_devolucion_fecha_idx ON arreglalo.historial_solicitud_devolucion USING btree (devolucion_id, registrada_en, historial_id);


--
-- Name: historial_solicitud_indice; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX historial_solicitud_indice ON arreglalo.historial_solicitud USING btree (solicitud_id, historial_id);


--
-- Name: modificacion_precio_reserva_id_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX modificacion_precio_reserva_id_idx ON arreglalo.modificacion_precio USING btree (reserva_id);


--
-- Name: movimiento_financiero_solicitud_financiera_id_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX movimiento_financiero_solicitud_financiera_id_idx ON arreglalo.movimiento_financiero USING btree (solicitud_financiera_id);


--
-- Name: oferta_solicitud_id_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX oferta_solicitud_id_idx ON arreglalo.oferta USING btree (solicitud_id);


--
-- Name: oferta_trabajador_id_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX oferta_trabajador_id_idx ON arreglalo.oferta USING btree (trabajador_id);


--
-- Name: queja_cliente_bandeja_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX queja_cliente_bandeja_idx ON arreglalo.queja_cliente USING btree (estado, presentada_en DESC, queja_id DESC);


--
-- Name: queja_cliente_usuario_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX queja_cliente_usuario_idx ON arreglalo.queja_cliente USING btree (cliente_id, presentada_en DESC, queja_id DESC);


--
-- Name: reclamo_reserva_id_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX reclamo_reserva_id_idx ON arreglalo.reclamo USING btree (reserva_id);


--
-- Name: revision_perfil_trabajador_bandeja_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX revision_perfil_trabajador_bandeja_idx ON arreglalo.revision_perfil_trabajador USING btree (presentado_en, revision_id) WHERE (estado = 'pendiente'::text);


--
-- Name: revision_perfil_trabajador_pendiente_uk; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE UNIQUE INDEX revision_perfil_trabajador_pendiente_uk ON arreglalo.revision_perfil_trabajador USING btree (trabajador_id) WHERE (estado = 'pendiente'::text);


--
-- Name: seleccion_trabajador_solicitud_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX seleccion_trabajador_solicitud_idx ON arreglalo.seleccion_trabajador USING btree (solicitud_id, seleccion_id DESC);


--
-- Name: solicitud_cliente_id_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX solicitud_cliente_id_idx ON arreglalo.solicitud USING btree (cliente_id);

CREATE INDEX solicitud_reserva_origen_idx ON arreglalo.solicitud USING btree (reserva_origen_id) WHERE (reserva_origen_id IS NOT NULL);


--
-- Name: solicitud_devolucion_abierta_reserva_uk; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE UNIQUE INDEX solicitud_devolucion_abierta_reserva_uk ON arreglalo.solicitud_devolucion USING btree (reserva_id) WHERE (estado = ANY (ARRAY['solicitada'::text, 'esperando_trabajador'::text, 'respuesta_recibida'::text, 'sin_respuesta'::text, 'en_revision'::text, 'escalada'::text, 'aprobada'::text]));


--
-- Name: solicitud_devolucion_bandeja_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX solicitud_devolucion_bandeja_idx ON arreglalo.solicitud_devolucion USING btree (estado, solicitada_en, devolucion_id);


--
-- Name: solicitud_devolucion_cliente_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX solicitud_devolucion_cliente_idx ON arreglalo.solicitud_devolucion USING btree (cliente_id, solicitada_en DESC, devolucion_id DESC);


--
-- Name: solicitud_financiera_reserva_id_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX solicitud_financiera_reserva_id_idx ON arreglalo.solicitud_financiera USING btree (reserva_id);


--
-- Name: una_ejecucion_activa_por_solicitud; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE UNIQUE INDEX una_ejecucion_activa_por_solicitud ON arreglalo.movimiento_financiero USING btree (solicitud_financiera_id) WHERE (estado = ANY (ARRAY['iniciado'::text, 'incierto'::text, 'confirmado'::text]));


--
-- Name: visita_oferta_id_idx; Type: INDEX; Schema: arreglalo; Owner: -
--

CREATE INDEX visita_oferta_id_idx ON arreglalo.visita USING btree (oferta_id);


--
-- Name: decision_financiera aprobar_finanzas; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER aprobar_finanzas BEFORE INSERT ON arreglalo.decision_financiera FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_aprobacion_financiera();


--
-- Name: solicitud auditar_solicitud; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER auditar_solicitud AFTER UPDATE ON arreglalo.solicitud FOR EACH ROW EXECUTE FUNCTION arreglalo.auditar_solicitud();


--
-- Name: usuario baja_controlada; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER baja_controlada BEFORE DELETE OR UPDATE ON arreglalo.usuario FOR EACH ROW EXECUTE FUNCTION arreglalo.proteger_baja_usuario();


--
-- Name: calificacion calificacion_elegible; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER calificacion_elegible BEFORE INSERT ON arreglalo.calificacion FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_calificacion();


--
-- Name: cancelacion cancelar_con_causal; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER cancelar_con_causal BEFORE INSERT ON arreglalo.cancelacion FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_cancelacion();


--
-- Name: reembolso_cancelacion causa_reembolso; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER causa_reembolso BEFORE INSERT ON arreglalo.reembolso_cancelacion FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_vinculo_reembolso();


--
-- Name: decision_financiera comprometer_fondo; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER comprometer_fondo AFTER INSERT ON arreglalo.decision_financiera FOR EACH ROW EXECUTE FUNCTION arreglalo.abrir_compromiso();


--
-- Name: movimiento_financiero conciliar_ejecucion; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER conciliar_ejecucion AFTER INSERT OR UPDATE ON arreglalo.movimiento_financiero FOR EACH ROW EXECUTE FUNCTION arreglalo.conciliar_movimiento();


--
-- Name: cotizacion cotizacion_versionada; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER cotizacion_versionada BEFORE INSERT OR DELETE OR UPDATE ON arreglalo.cotizacion FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_cotizacion();


--
-- Name: decision_cotizacion decidir_cotizacion; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER decidir_cotizacion BEFORE INSERT ON arreglalo.decision_cotizacion FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_decision_cotizacion();


--
-- Name: decision_modificacion decision_coherente; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER decision_coherente BEFORE INSERT ON arreglalo.decision_modificacion FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_modificacion();


--
-- Name: reclamo_operacion delimitar_reclamo; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER delimitar_reclamo BEFORE INSERT OR UPDATE ON arreglalo.reclamo_operacion FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_reclamo_operacion();


--
-- Name: autorizacion_movimiento historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.autorizacion_movimiento FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: cancelacion historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.cancelacion FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: decision_administrativa historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.decision_administrativa FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: decision_cotizacion historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.decision_cotizacion FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: decision_financiera historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.decision_financiera FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: decision_modificacion historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.decision_modificacion FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: deuda_trabajador historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.deuda_trabajador FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: evento_reserva historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.evento_reserva FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: modificacion_precio historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.modificacion_precio FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: pago_multa historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.pago_multa FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: recuperacion_deuda historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.recuperacion_deuda FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: reembolso_cancelacion historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.reembolso_cancelacion FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: regla_financiera historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.regla_financiera FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: resolucion_discrepancia_pago historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.resolucion_discrepancia_pago FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: version_calificacion historico_inmutable; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER historico_inmutable BEFORE DELETE OR UPDATE ON arreglalo.version_calificacion FOR EACH ROW EXECUTE FUNCTION arreglalo.impedir_cambio_historico();


--
-- Name: cancelacion liquidar_cancelacion; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER liquidar_cancelacion AFTER INSERT ON arreglalo.cancelacion FOR EACH ROW EXECUTE FUNCTION arreglalo.cerrar_cancelacion();


--
-- Name: movimiento_financiero movimiento_coherente; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER movimiento_coherente BEFORE INSERT OR DELETE OR UPDATE ON arreglalo.movimiento_financiero FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_movimiento();


--
-- Name: cancelacion plazo_cancelacion_en_revision; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER plazo_cancelacion_en_revision BEFORE INSERT ON arreglalo.cancelacion FOR EACH ROW EXECUTE FUNCTION arreglalo.causal_al_solicitar_cancelacion();


--
-- Name: modificacion_precio propuesta_coherente; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER propuesta_coherente BEFORE INSERT ON arreglalo.modificacion_precio FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_modificacion();


--
-- Name: reserva proteger_cancelacion_en_revision; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER proteger_cancelacion_en_revision BEFORE UPDATE OF estado ON arreglalo.reserva FOR EACH ROW WHEN (((old.estado = 'pendiente_anticipo'::text) AND (new.estado = 'reservada'::text))) EXECUTE FUNCTION arreglalo.proteger_cancelacion_en_revision();


--
-- Name: reserva reserva_coherente; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER reserva_coherente BEFORE INSERT OR UPDATE ON arreglalo.reserva FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_reserva();


--
-- Name: decision_administrativa resolver_reclamo; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER resolver_reclamo BEFORE INSERT ON arreglalo.decision_administrativa FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_actor_administrativo();


--
-- Name: revision_documento revisar_documento; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER revisar_documento BEFORE INSERT ON arreglalo.revision_documento FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_actor_administrativo();


--
-- Name: solicitud_devolucion solicitud_devolucion_plazo_respuesta_trg; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER solicitud_devolucion_plazo_respuesta_trg BEFORE INSERT OR UPDATE OF estado ON arreglalo.solicitud_devolucion FOR EACH ROW EXECUTE FUNCTION arreglalo.asignar_plazo_respuesta_devolucion();


--
-- Name: solicitud_financiera solicitud_financiera_coherente; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER solicitud_financiera_coherente BEFORE INSERT OR DELETE OR UPDATE ON arreglalo.solicitud_financiera FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_solicitud_financiera();


--
-- Name: oferta validar_oferta; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER validar_oferta BEFORE INSERT ON arreglalo.oferta FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_solicitud_y_oferta();


--
-- Name: resolucion_discrepancia_pago validar_responsable_resolucion_pago; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER validar_responsable_resolucion_pago BEFORE INSERT ON arreglalo.resolucion_discrepancia_pago FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_actor_administrativo();


--
-- Name: solicitud validar_solicitud; Type: TRIGGER; Schema: arreglalo; Owner: -
--

CREATE TRIGGER validar_solicitud BEFORE INSERT OR UPDATE ON arreglalo.solicitud FOR EACH ROW EXECUTE FUNCTION arreglalo.validar_solicitud_y_oferta();


--
-- Name: apelacion_sancion apelacion_sancion_sancion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.apelacion_sancion
    ADD CONSTRAINT apelacion_sancion_sancion_id_fkey FOREIGN KEY (sancion_id) REFERENCES arreglalo.sancion(sancion_id) ON DELETE RESTRICT;


--
-- Name: apelacion_sancion apelacion_sancion_solicitada_por_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.apelacion_sancion
    ADD CONSTRAINT apelacion_sancion_solicitada_por_id_fkey FOREIGN KEY (solicitada_por_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: autorizacion_movimiento autorizacion_movimiento_decision_financiera_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.autorizacion_movimiento
    ADD CONSTRAINT autorizacion_movimiento_decision_financiera_id_fkey FOREIGN KEY (decision_financiera_id) REFERENCES arreglalo.decision_financiera(decision_financiera_id) ON DELETE RESTRICT;


--
-- Name: autorizacion_movimiento autorizacion_movimiento_movimiento_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.autorizacion_movimiento
    ADD CONSTRAINT autorizacion_movimiento_movimiento_id_fkey FOREIGN KEY (movimiento_id) REFERENCES arreglalo.movimiento_financiero(movimiento_id) ON DELETE RESTRICT;


--
-- Name: calificacion calificacion_reserva_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.calificacion
    ADD CONSTRAINT calificacion_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;


--
-- Name: cancelacion cancelacion_actor_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cancelacion
    ADD CONSTRAINT cancelacion_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: cancelacion cancelacion_decision_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cancelacion
    ADD CONSTRAINT cancelacion_decision_id_fkey FOREIGN KEY (decision_id) REFERENCES arreglalo.decision_administrativa(decision_id) ON DELETE RESTRICT;


--
-- Name: cancelacion_en_revision cancelacion_en_revision_actor_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cancelacion_en_revision
    ADD CONSTRAINT cancelacion_en_revision_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES arreglalo.usuario(usuario_id);


--
-- Name: cancelacion_en_revision cancelacion_en_revision_administrador_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cancelacion_en_revision
    ADD CONSTRAINT cancelacion_en_revision_administrador_id_fkey FOREIGN KEY (administrador_id) REFERENCES arreglalo.usuario(usuario_id);


--
-- Name: cancelacion_en_revision cancelacion_en_revision_declaracion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cancelacion_en_revision
    ADD CONSTRAINT cancelacion_en_revision_declaracion_id_fkey FOREIGN KEY (declaracion_id) REFERENCES arreglalo.declaracion_anticipo(declaracion_id);


--
-- Name: cancelacion_en_revision cancelacion_en_revision_reserva_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cancelacion_en_revision
    ADD CONSTRAINT cancelacion_en_revision_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES arreglalo.reserva(reserva_id);


--
-- Name: cancelacion cancelacion_reserva_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cancelacion
    ADD CONSTRAINT cancelacion_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;


--
-- Name: codigo_finalizacion codigo_finalizacion_reserva_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.codigo_finalizacion
    ADD CONSTRAINT codigo_finalizacion_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;


--
-- Name: compromiso_fondo compromiso_fondo_decision_financiera_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.compromiso_fondo
    ADD CONSTRAINT compromiso_fondo_decision_financiera_id_fkey FOREIGN KEY (decision_financiera_id) REFERENCES arreglalo.decision_financiera(decision_financiera_id) ON DELETE RESTRICT;


--
-- Name: cotizacion cotizacion_regla_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cotizacion
    ADD CONSTRAINT cotizacion_regla_id_fkey FOREIGN KEY (regla_id) REFERENCES arreglalo.regla_financiera(regla_id) ON DELETE RESTRICT;


--
-- Name: cotizacion cotizacion_visita_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cotizacion
    ADD CONSTRAINT cotizacion_visita_id_fkey FOREIGN KEY (visita_id) REFERENCES arreglalo.visita(visita_id) ON DELETE RESTRICT;


--
-- Name: cuenta_acceso cuenta_acceso_usuario_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cuenta_acceso
    ADD CONSTRAINT cuenta_acceso_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: cuenta_bancaria cuenta_bancaria_trabajador_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.cuenta_bancaria
    ADD CONSTRAINT cuenta_bancaria_trabajador_id_fkey FOREIGN KEY (trabajador_id) REFERENCES arreglalo.trabajador(usuario_id) ON DELETE RESTRICT;


--
-- Name: decision_administrativa decision_administrativa_reclamo_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_administrativa
    ADD CONSTRAINT decision_administrativa_reclamo_id_fkey FOREIGN KEY (reclamo_id) REFERENCES arreglalo.reclamo(reclamo_id) ON DELETE RESTRICT;


--
-- Name: decision_administrativa decision_administrativa_responsable_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_administrativa
    ADD CONSTRAINT decision_administrativa_responsable_id_fkey FOREIGN KEY (responsable_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: decision_cotizacion decision_cotizacion_actor_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_cotizacion
    ADD CONSTRAINT decision_cotizacion_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: decision_cotizacion decision_cotizacion_cotizacion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_cotizacion
    ADD CONSTRAINT decision_cotizacion_cotizacion_id_fkey FOREIGN KEY (cotizacion_id) REFERENCES arreglalo.cotizacion(cotizacion_id) ON DELETE RESTRICT;


--
-- Name: decision_financiera decision_financiera_responsable_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_financiera
    ADD CONSTRAINT decision_financiera_responsable_id_fkey FOREIGN KEY (responsable_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: decision_financiera decision_financiera_solicitud_financiera_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_financiera
    ADD CONSTRAINT decision_financiera_solicitud_financiera_id_fkey FOREIGN KEY (solicitud_financiera_id) REFERENCES arreglalo.solicitud_financiera(solicitud_financiera_id) ON DELETE RESTRICT;


--
-- Name: decision_modificacion decision_modificacion_actor_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_modificacion
    ADD CONSTRAINT decision_modificacion_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: decision_modificacion decision_modificacion_modificacion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.decision_modificacion
    ADD CONSTRAINT decision_modificacion_modificacion_id_fkey FOREIGN KEY (modificacion_id) REFERENCES arreglalo.modificacion_precio(modificacion_id) ON DELETE RESTRICT;


--
-- Name: declaracion_anticipo declaracion_anticipo_cliente_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.declaracion_anticipo
    ADD CONSTRAINT declaracion_anticipo_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: declaracion_anticipo declaracion_anticipo_movimiento_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.declaracion_anticipo
    ADD CONSTRAINT declaracion_anticipo_movimiento_id_fkey FOREIGN KEY (movimiento_id) REFERENCES arreglalo.movimiento_financiero(movimiento_id) ON DELETE RESTRICT;


--
-- Name: declaracion_anticipo declaracion_anticipo_revisada_por_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.declaracion_anticipo
    ADD CONSTRAINT declaracion_anticipo_revisada_por_id_fkey FOREIGN KEY (revisada_por_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: declaracion_anticipo declaracion_anticipo_solicitud_financiera_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.declaracion_anticipo
    ADD CONSTRAINT declaracion_anticipo_solicitud_financiera_id_fkey FOREIGN KEY (solicitud_financiera_id) REFERENCES arreglalo.solicitud_financiera(solicitud_financiera_id) ON DELETE RESTRICT;


--
-- Name: declaracion_asistencia declaracion_asistencia_reserva_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.declaracion_asistencia
    ADD CONSTRAINT declaracion_asistencia_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;


--
-- Name: deuda_trabajador deuda_trabajador_movimiento_desembolso_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.deuda_trabajador
    ADD CONSTRAINT deuda_trabajador_movimiento_desembolso_id_fkey FOREIGN KEY (movimiento_desembolso_id) REFERENCES arreglalo.movimiento_financiero(movimiento_id) ON DELETE RESTRICT;


--
-- Name: discrepancia_pago_directo discrepancia_pago_directo_pago_directo_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.discrepancia_pago_directo
    ADD CONSTRAINT discrepancia_pago_directo_pago_directo_id_fkey FOREIGN KEY (pago_directo_id) REFERENCES arreglalo.pago_directo(pago_directo_id) ON DELETE RESTRICT;


--
-- Name: discrepancia_pago_directo discrepancia_pago_directo_solicitante_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.discrepancia_pago_directo
    ADD CONSTRAINT discrepancia_pago_directo_solicitante_id_fkey FOREIGN KEY (solicitante_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: documento_verificacion documento_verificacion_trabajador_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.documento_verificacion
    ADD CONSTRAINT documento_verificacion_trabajador_id_fkey FOREIGN KEY (trabajador_id) REFERENCES arreglalo.trabajador(usuario_id) ON DELETE RESTRICT;


--
-- Name: evento_reserva evento_reserva_actor_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.evento_reserva
    ADD CONSTRAINT evento_reserva_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: evento_reserva evento_reserva_reserva_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.evento_reserva
    ADD CONSTRAINT evento_reserva_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;


--
-- Name: evidencia_apelacion evidencia_apelacion_apelacion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.evidencia_apelacion
    ADD CONSTRAINT evidencia_apelacion_apelacion_id_fkey FOREIGN KEY (apelacion_id) REFERENCES arreglalo.apelacion_sancion(apelacion_id) ON DELETE RESTRICT;


--
-- Name: evidencia_respuesta_devolucion evidencia_respuesta_devolucion_devolucion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.evidencia_respuesta_devolucion
    ADD CONSTRAINT evidencia_respuesta_devolucion_devolucion_id_fkey FOREIGN KEY (devolucion_id) REFERENCES arreglalo.solicitud_devolucion(devolucion_id) ON DELETE RESTRICT;


--
-- Name: evidencia_respuesta_devolucion evidencia_respuesta_devolucion_trabajador_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.evidencia_respuesta_devolucion
    ADD CONSTRAINT evidencia_respuesta_devolucion_trabajador_id_fkey FOREIGN KEY (trabajador_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: finalizacion finalizacion_codigo_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.finalizacion
    ADD CONSTRAINT finalizacion_codigo_id_fkey FOREIGN KEY (codigo_id) REFERENCES arreglalo.codigo_finalizacion(codigo_id) ON DELETE RESTRICT;


--
-- Name: gestion_revision_asistencia gestion_revision_asistencia_responsable_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.gestion_revision_asistencia
    ADD CONSTRAINT gestion_revision_asistencia_responsable_id_fkey FOREIGN KEY (responsable_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: gestion_revision_asistencia gestion_revision_asistencia_respuesta_asistencia_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.gestion_revision_asistencia
    ADD CONSTRAINT gestion_revision_asistencia_respuesta_asistencia_id_fkey FOREIGN KEY (respuesta_asistencia_id) REFERENCES arreglalo.respuesta_asistencia(respuesta_asistencia_id) ON DELETE RESTRICT;


--
-- Name: historial_decision_apelacion historial_decision_apelacion_apelacion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_decision_apelacion
    ADD CONSTRAINT historial_decision_apelacion_apelacion_id_fkey FOREIGN KEY (apelacion_id) REFERENCES arreglalo.apelacion_sancion(apelacion_id) ON DELETE RESTRICT;


--
-- Name: historial_decision_apelacion historial_decision_apelacion_decidida_por_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_decision_apelacion
    ADD CONSTRAINT historial_decision_apelacion_decidida_por_id_fkey FOREIGN KEY (decidida_por_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: historial_declaracion_anticipo historial_declaracion_anticipo_actor_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_declaracion_anticipo
    ADD CONSTRAINT historial_declaracion_anticipo_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: historial_declaracion_anticipo historial_declaracion_anticipo_declaracion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_declaracion_anticipo
    ADD CONSTRAINT historial_declaracion_anticipo_declaracion_id_fkey FOREIGN KEY (declaracion_id) REFERENCES arreglalo.declaracion_anticipo(declaracion_id) ON DELETE RESTRICT;


--
-- Name: historial_queja_cliente historial_queja_cliente_actor_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_queja_cliente
    ADD CONSTRAINT historial_queja_cliente_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: historial_queja_cliente historial_queja_cliente_queja_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_queja_cliente
    ADD CONSTRAINT historial_queja_cliente_queja_id_fkey FOREIGN KEY (queja_id) REFERENCES arreglalo.queja_cliente(queja_id) ON DELETE RESTRICT;


--
-- Name: historial_solicitud_devolucion historial_solicitud_devolucion_actor_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_solicitud_devolucion
    ADD CONSTRAINT historial_solicitud_devolucion_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: historial_solicitud_devolucion historial_solicitud_devolucion_devolucion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_solicitud_devolucion
    ADD CONSTRAINT historial_solicitud_devolucion_devolucion_id_fkey FOREIGN KEY (devolucion_id) REFERENCES arreglalo.solicitud_devolucion(devolucion_id) ON DELETE RESTRICT;


--
-- Name: historial_solicitud historial_solicitud_solicitud_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.historial_solicitud
    ADD CONSTRAINT historial_solicitud_solicitud_id_fkey FOREIGN KEY (solicitud_id) REFERENCES arreglalo.solicitud(solicitud_id) ON DELETE RESTRICT;


--
-- Name: incidente incidente_confirmado_por_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.incidente
    ADD CONSTRAINT incidente_confirmado_por_id_fkey FOREIGN KEY (confirmado_por_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: incidente incidente_registrado_por_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.incidente
    ADD CONSTRAINT incidente_registrado_por_id_fkey FOREIGN KEY (registrado_por_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: incidente incidente_reserva_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.incidente
    ADD CONSTRAINT incidente_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;


--
-- Name: incidente_usuario incidente_usuario_incidente_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.incidente_usuario
    ADD CONSTRAINT incidente_usuario_incidente_id_fkey FOREIGN KEY (incidente_id) REFERENCES arreglalo.incidente(incidente_id) ON DELETE RESTRICT;


--
-- Name: incidente_usuario incidente_usuario_usuario_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.incidente_usuario
    ADD CONSTRAINT incidente_usuario_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: modificacion_precio modificacion_precio_proponente_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.modificacion_precio
    ADD CONSTRAINT modificacion_precio_proponente_id_fkey FOREIGN KEY (proponente_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: modificacion_precio modificacion_precio_reserva_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.modificacion_precio
    ADD CONSTRAINT modificacion_precio_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;


--
-- Name: movimiento_financiero movimiento_financiero_cuenta_bancaria_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.movimiento_financiero
    ADD CONSTRAINT movimiento_financiero_cuenta_bancaria_id_fkey FOREIGN KEY (cuenta_bancaria_id) REFERENCES arreglalo.cuenta_bancaria(cuenta_bancaria_id) ON DELETE RESTRICT;


--
-- Name: movimiento_financiero movimiento_financiero_solicitud_financiera_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.movimiento_financiero
    ADD CONSTRAINT movimiento_financiero_solicitud_financiera_id_fkey FOREIGN KEY (solicitud_financiera_id) REFERENCES arreglalo.solicitud_financiera(solicitud_financiera_id) ON DELETE RESTRICT;


--
-- Name: multa multa_sancion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.multa
    ADD CONSTRAINT multa_sancion_id_fkey FOREIGN KEY (sancion_id) REFERENCES arreglalo.sancion(sancion_id) ON DELETE RESTRICT;


--
-- Name: oferta oferta_solicitud_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.oferta
    ADD CONSTRAINT oferta_solicitud_id_fkey FOREIGN KEY (solicitud_id) REFERENCES arreglalo.solicitud(solicitud_id) ON DELETE RESTRICT;


--
-- Name: oferta oferta_trabajador_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.oferta
    ADD CONSTRAINT oferta_trabajador_id_fkey FOREIGN KEY (trabajador_id) REFERENCES arreglalo.trabajador(usuario_id) ON DELETE RESTRICT;


--
-- Name: opinion_invalidada opinion_invalidada_calificacion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.opinion_invalidada
    ADD CONSTRAINT opinion_invalidada_calificacion_id_fkey FOREIGN KEY (calificacion_id) REFERENCES arreglalo.calificacion(calificacion_id);


--
-- Name: opinion_invalidada opinion_invalidada_reporte_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.opinion_invalidada
    ADD CONSTRAINT opinion_invalidada_reporte_id_fkey FOREIGN KEY (reporte_id) REFERENCES arreglalo.reporte_opinion(reporte_id);


--
-- Name: pago_directo pago_directo_reserva_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.pago_directo
    ADD CONSTRAINT pago_directo_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;


--
-- Name: pago_multa pago_multa_movimiento_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.pago_multa
    ADD CONSTRAINT pago_multa_movimiento_id_fkey FOREIGN KEY (movimiento_id) REFERENCES arreglalo.movimiento_financiero(movimiento_id) ON DELETE RESTRICT;


--
-- Name: pago_multa pago_multa_multa_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.pago_multa
    ADD CONSTRAINT pago_multa_multa_id_fkey FOREIGN KEY (multa_id) REFERENCES arreglalo.multa(multa_id) ON DELETE RESTRICT;


--
-- Name: perfil_usuario perfil_usuario_usuario_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.perfil_usuario
    ADD CONSTRAINT perfil_usuario_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;

-- Name: perfil_usuario perfil_usuario_zona_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
ALTER TABLE ONLY arreglalo.perfil_usuario
    ADD CONSTRAINT perfil_usuario_zona_id_fkey FOREIGN KEY (zona_id) REFERENCES arreglalo.zona(zona_id) ON DELETE RESTRICT;


--
-- Name: queja_cliente queja_cliente_cliente_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.queja_cliente
    ADD CONSTRAINT queja_cliente_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: queja_cliente queja_cliente_reserva_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.queja_cliente
    ADD CONSTRAINT queja_cliente_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;


--
-- Name: queja_cliente queja_cliente_respondida_por_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.queja_cliente
    ADD CONSTRAINT queja_cliente_respondida_por_id_fkey FOREIGN KEY (respondida_por_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: reclamo_operacion reclamo_operacion_reclamo_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reclamo_operacion
    ADD CONSTRAINT reclamo_operacion_reclamo_id_fkey FOREIGN KEY (reclamo_id) REFERENCES arreglalo.reclamo(reclamo_id) ON DELETE RESTRICT;


--
-- Name: reclamo_operacion reclamo_operacion_solicitud_financiera_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reclamo_operacion
    ADD CONSTRAINT reclamo_operacion_solicitud_financiera_id_fkey FOREIGN KEY (solicitud_financiera_id) REFERENCES arreglalo.solicitud_financiera(solicitud_financiera_id) ON DELETE RESTRICT;


--
-- Name: reclamo reclamo_reportante_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reclamo
    ADD CONSTRAINT reclamo_reportante_id_fkey FOREIGN KEY (reportante_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: reclamo reclamo_reserva_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reclamo
    ADD CONSTRAINT reclamo_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;


--
-- Name: recuperacion_deuda recuperacion_deuda_deuda_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.recuperacion_deuda
    ADD CONSTRAINT recuperacion_deuda_deuda_id_fkey FOREIGN KEY (deuda_id) REFERENCES arreglalo.deuda_trabajador(deuda_id) ON DELETE RESTRICT;


--
-- Name: recuperacion_deuda recuperacion_deuda_movimiento_recuperacion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.recuperacion_deuda
    ADD CONSTRAINT recuperacion_deuda_movimiento_recuperacion_id_fkey FOREIGN KEY (movimiento_recuperacion_id) REFERENCES arreglalo.movimiento_financiero(movimiento_id) ON DELETE RESTRICT;


--
-- Name: reembolso_cancelacion reembolso_cancelacion_cancelacion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reembolso_cancelacion
    ADD CONSTRAINT reembolso_cancelacion_cancelacion_id_fkey FOREIGN KEY (cancelacion_id) REFERENCES arreglalo.cancelacion(cancelacion_id) ON DELETE RESTRICT;


--
-- Name: reembolso_cancelacion reembolso_cancelacion_solicitud_financiera_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reembolso_cancelacion
    ADD CONSTRAINT reembolso_cancelacion_solicitud_financiera_id_fkey FOREIGN KEY (solicitud_financiera_id) REFERENCES arreglalo.solicitud_financiera(solicitud_financiera_id) ON DELETE RESTRICT;


--
-- Name: reporte_opinion reporte_opinion_calificacion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reporte_opinion
    ADD CONSTRAINT reporte_opinion_calificacion_id_fkey FOREIGN KEY (calificacion_id) REFERENCES arreglalo.calificacion(calificacion_id);


--
-- Name: reporte_opinion reporte_opinion_reportante_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reporte_opinion
    ADD CONSTRAINT reporte_opinion_reportante_id_fkey FOREIGN KEY (reportante_id) REFERENCES arreglalo.usuario(usuario_id);


--
-- Name: reporte_opinion reporte_opinion_responsable_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reporte_opinion
    ADD CONSTRAINT reporte_opinion_responsable_id_fkey FOREIGN KEY (responsable_id) REFERENCES arreglalo.usuario(usuario_id);


--
-- Name: reserva reserva_cotizacion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.reserva
    ADD CONSTRAINT reserva_cotizacion_id_fkey FOREIGN KEY (cotizacion_id) REFERENCES arreglalo.cotizacion(cotizacion_id) ON DELETE RESTRICT;


--
-- Name: resolucion_discrepancia_pago resolucion_discrepancia_pago_pago_directo_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.resolucion_discrepancia_pago
    ADD CONSTRAINT resolucion_discrepancia_pago_pago_directo_id_fkey FOREIGN KEY (pago_directo_id) REFERENCES arreglalo.pago_directo(pago_directo_id) ON DELETE RESTRICT;


--
-- Name: resolucion_discrepancia_pago resolucion_discrepancia_pago_responsable_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.resolucion_discrepancia_pago
    ADD CONSTRAINT resolucion_discrepancia_pago_responsable_id_fkey FOREIGN KEY (responsable_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: respuesta_asistencia respuesta_asistencia_asistencia_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.respuesta_asistencia
    ADD CONSTRAINT respuesta_asistencia_asistencia_id_fkey FOREIGN KEY (asistencia_id) REFERENCES arreglalo.declaracion_asistencia(asistencia_id) ON DELETE RESTRICT;


--
-- Name: respuesta_opinion respuesta_opinion_calificacion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.respuesta_opinion
    ADD CONSTRAINT respuesta_opinion_calificacion_id_fkey FOREIGN KEY (calificacion_id) REFERENCES arreglalo.calificacion(calificacion_id) ON DELETE RESTRICT;


--
-- Name: revision_documento revision_documento_documento_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.revision_documento
    ADD CONSTRAINT revision_documento_documento_id_fkey FOREIGN KEY (documento_id) REFERENCES arreglalo.documento_verificacion(documento_id) ON DELETE RESTRICT;


--
-- Name: revision_documento revision_documento_revisor_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.revision_documento
    ADD CONSTRAINT revision_documento_revisor_id_fkey FOREIGN KEY (revisor_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: revision_perfil_trabajador revision_perfil_trabajador_revisado_por_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.revision_perfil_trabajador
    ADD CONSTRAINT revision_perfil_trabajador_revisado_por_id_fkey FOREIGN KEY (revisado_por_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: revision_perfil_trabajador revision_perfil_trabajador_trabajador_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.revision_perfil_trabajador
    ADD CONSTRAINT revision_perfil_trabajador_trabajador_id_fkey FOREIGN KEY (trabajador_id) REFERENCES arreglalo.trabajador(usuario_id) ON DELETE RESTRICT;


--
-- Name: revision_perfil_trabajador revision_perfil_trabajador_zona_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.revision_perfil_trabajador
    ADD CONSTRAINT revision_perfil_trabajador_zona_id_fkey FOREIGN KEY (zona_id) REFERENCES arreglalo.zona(zona_id) ON DELETE RESTRICT;


--
-- Name: sancion sancion_aplicada_por_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.sancion
    ADD CONSTRAINT sancion_aplicada_por_id_fkey FOREIGN KEY (aplicada_por_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: sancion sancion_incidente_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.sancion
    ADD CONSTRAINT sancion_incidente_id_fkey FOREIGN KEY (incidente_id) REFERENCES arreglalo.incidente(incidente_id) ON DELETE RESTRICT;


--
-- Name: sancion sancion_incidente_id_usuario_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.sancion
    ADD CONSTRAINT sancion_incidente_id_usuario_id_fkey FOREIGN KEY (incidente_id, usuario_id) REFERENCES arreglalo.incidente_usuario(incidente_id, usuario_id) ON DELETE RESTRICT;


--
-- Name: sancion sancion_usuario_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.sancion
    ADD CONSTRAINT sancion_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: seleccion_trabajador seleccion_trabajador_solicitud_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.seleccion_trabajador
    ADD CONSTRAINT seleccion_trabajador_solicitud_id_fkey FOREIGN KEY (solicitud_id) REFERENCES arreglalo.solicitud(solicitud_id) ON DELETE RESTRICT;


--
-- Name: seleccion_trabajador seleccion_trabajador_trabajador_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.seleccion_trabajador
    ADD CONSTRAINT seleccion_trabajador_trabajador_id_fkey FOREIGN KEY (trabajador_id) REFERENCES arreglalo.trabajador(usuario_id) ON DELETE RESTRICT;


--
-- Name: servicio_solicitado servicio_solicitado_categoria_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.servicio_solicitado
    ADD CONSTRAINT servicio_solicitado_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES arreglalo.categoria(categoria_id) ON DELETE RESTRICT;


--
-- Name: servicio_solicitado servicio_solicitado_solicitud_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.servicio_solicitado
    ADD CONSTRAINT servicio_solicitado_solicitud_id_fkey FOREIGN KEY (solicitud_id) REFERENCES arreglalo.solicitud(solicitud_id) ON DELETE RESTRICT;


--
-- Name: solicitud solicitud_cliente_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.solicitud
    ADD CONSTRAINT solicitud_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;

ALTER TABLE ONLY arreglalo.solicitud
    ADD CONSTRAINT solicitud_reserva_origen_id_fkey FOREIGN KEY (reserva_origen_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;

ALTER TABLE ONLY arreglalo.evidencia_solicitud_revision
    ADD CONSTRAINT evidencia_solicitud_revision_solicitud_id_fkey FOREIGN KEY (solicitud_id) REFERENCES arreglalo.solicitud(solicitud_id) ON DELETE RESTRICT;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ay_titular') THEN
        GRANT SELECT, INSERT ON arreglalo.evidencia_solicitud_revision TO ay_titular;
    END IF;
END $$;

COMMENT ON COLUMN arreglalo.solicitud.reserva_origen_id IS 'Reserva finalizada que origina una solicitud independiente de revisión o mantenimiento.';


--
-- Name: solicitud_devolucion solicitud_devolucion_cliente_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.solicitud_devolucion
    ADD CONSTRAINT solicitud_devolucion_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: solicitud_devolucion solicitud_devolucion_reserva_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.solicitud_devolucion
    ADD CONSTRAINT solicitud_devolucion_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;


--
-- Name: solicitud_devolucion solicitud_devolucion_responsable_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.solicitud_devolucion
    ADD CONSTRAINT solicitud_devolucion_responsable_id_fkey FOREIGN KEY (responsable_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: solicitud_devolucion solicitud_devolucion_solicitud_financiera_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.solicitud_devolucion
    ADD CONSTRAINT solicitud_devolucion_solicitud_financiera_id_fkey FOREIGN KEY (solicitud_financiera_id) REFERENCES arreglalo.solicitud_financiera(solicitud_financiera_id) ON DELETE RESTRICT;


--
-- Name: solicitud_financiera solicitud_financiera_reserva_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.solicitud_financiera
    ADD CONSTRAINT solicitud_financiera_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES arreglalo.reserva(reserva_id) ON DELETE RESTRICT;


--
-- Name: solicitud_financiera solicitud_financiera_solicitante_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.solicitud_financiera
    ADD CONSTRAINT solicitud_financiera_solicitante_id_fkey FOREIGN KEY (solicitante_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: solicitud solicitud_zona_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.solicitud
    ADD CONSTRAINT solicitud_zona_id_fkey FOREIGN KEY (zona_id) REFERENCES arreglalo.zona(zona_id) ON DELETE RESTRICT;


--
-- Name: suspension_voluntaria suspension_voluntaria_usuario_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.suspension_voluntaria
    ADD CONSTRAINT suspension_voluntaria_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: trabajador_categoria trabajador_categoria_categoria_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.trabajador_categoria
    ADD CONSTRAINT trabajador_categoria_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES arreglalo.categoria(categoria_id) ON DELETE RESTRICT;


--
-- Name: trabajador_categoria trabajador_categoria_trabajador_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.trabajador_categoria
    ADD CONSTRAINT trabajador_categoria_trabajador_id_fkey FOREIGN KEY (trabajador_id) REFERENCES arreglalo.trabajador(usuario_id) ON DELETE RESTRICT;


--
-- Name: trabajador trabajador_usuario_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.trabajador
    ADD CONSTRAINT trabajador_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: trabajador trabajador_zona_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.trabajador
    ADD CONSTRAINT trabajador_zona_id_fkey FOREIGN KEY (zona_id) REFERENCES arreglalo.zona(zona_id) ON DELETE RESTRICT;


--
-- Name: usuario_rol usuario_rol_rol_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.usuario_rol
    ADD CONSTRAINT usuario_rol_rol_id_fkey FOREIGN KEY (rol_id) REFERENCES arreglalo.rol(rol_id) ON DELETE RESTRICT;


--
-- Name: usuario_rol usuario_rol_usuario_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.usuario_rol
    ADD CONSTRAINT usuario_rol_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES arreglalo.usuario(usuario_id) ON DELETE RESTRICT;


--
-- Name: version_calificacion version_calificacion_calificacion_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.version_calificacion
    ADD CONSTRAINT version_calificacion_calificacion_id_fkey FOREIGN KEY (calificacion_id) REFERENCES arreglalo.calificacion(calificacion_id) ON DELETE RESTRICT;


--
-- Name: visita visita_oferta_id_fkey; Type: FK CONSTRAINT; Schema: arreglalo; Owner: -
--

ALTER TABLE ONLY arreglalo.visita
    ADD CONSTRAINT visita_oferta_id_fkey FOREIGN KEY (oferta_id) REFERENCES arreglalo.oferta(oferta_id) ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--

-- 21_notificaciones.sql
BEGIN;
CREATE TABLE IF NOT EXISTS arreglalo.notificacion (
  notificacion_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id bigint NOT NULL REFERENCES arreglalo.usuario ON DELETE CASCADE,
  tipo text NOT NULL,
  mensaje text NOT NULL,
  creada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  leida_en timestamptz
);
ALTER TABLE arreglalo.notificacion ADD COLUMN IF NOT EXISTS modulo text;
ALTER TABLE arreglalo.notificacion ADD COLUMN IF NOT EXISTS recurso_id bigint;
-- Compatibilidad con los avisos anteriores a los enlaces de este PR.
UPDATE arreglalo.notificacion SET
  modulo = CASE tipo
    WHEN 'queja_cliente' THEN CASE WHEN mensaje LIKE 'Nueva consulta%' THEN 'quejas-clientes' ELSE 'centro-ayuda' END
    WHEN 'declaracion_anticipo' THEN CASE WHEN mensaje LIKE 'Comprobante%' THEN 'verificar-anticipos' ELSE 'mis-anticipos' END
    WHEN 'decision_cotizacion' THEN 'solicitudes-trabajador'
    WHEN 'pago_directo' THEN 'pago'
    WHEN 'modificacion_precio' THEN 'precio'
    WHEN 'decision_modificacion' THEN 'precio'
    ELSE 'solicitud' END,
  recurso_id = CASE
    WHEN tipo='decision_cotizacion' THEN (SELECT o.solicitud_id FROM arreglalo.cotizacion c
      JOIN arreglalo.visita v USING(visita_id) JOIN arreglalo.oferta o USING(oferta_id)
      WHERE c.cotizacion_id=substring(mensaje from '#([0-9]+)')::bigint)
    WHEN tipo='declaracion_anticipo' AND mensaje NOT LIKE 'Comprobante%' THEN
      (SELECT sf.reserva_id FROM arreglalo.declaracion_anticipo d JOIN arreglalo.solicitud_financiera sf USING(solicitud_financiera_id)
       WHERE d.declaracion_id=substring(mensaje from '#([0-9]+)')::bigint)
    ELSE substring(mensaje from '#([0-9]+)')::bigint END
WHERE modulo IS NULL;

CREATE INDEX IF NOT EXISTS notificacion_bandeja ON arreglalo.notificacion(usuario_id, notificacion_id DESC);
CREATE INDEX IF NOT EXISTS notificacion_pendiente ON arreglalo.notificacion(usuario_id) WHERE leida_en IS NULL;

-- El usuario de la aplicación lee la bandeja y marca los avisos como leídos, y
-- el disparador escribe en esta tabla con SUS permisos, no con los del dueño:
-- notificar_operacion no es SECURITY DEFINER. Sin este permiso, cualquier alta
-- que genere un aviso (una oferta, una consulta de ayuda, un comprobante)
-- aborta entera con SQLSTATE 42501.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ay_titular') THEN
    GRANT SELECT, INSERT, UPDATE ON arreglalo.notificacion TO ay_titular;
  END IF;
END $$;


-- El aviso y la operación de negocio se confirman o revierten juntos.
CREATE OR REPLACE FUNCTION arreglalo.notificar_operacion() RETURNS trigger
LANGUAGE plpgsql SET search_path = arreglalo, pg_temp AS $$
DECLARE
  destino bigint;
  texto text;
  pantalla text;
  recurso bigint;
  administracion boolean := false;
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'oferta' THEN
      pantalla := 'solicitud'; recurso := NEW.solicitud_id;
      SELECT cliente_id INTO destino FROM solicitud WHERE solicitud_id=NEW.solicitud_id;
      texto := format('Recibiste una oferta para la solicitud #%s.', NEW.solicitud_id);
    WHEN 'cotizacion' THEN
      pantalla := 'solicitud';
      SELECT s.solicitud_id, s.cliente_id, format('Hay una cotización para tu solicitud #%s.', s.solicitud_id)
        INTO recurso, destino, texto FROM visita v JOIN oferta o USING(oferta_id)
        JOIN solicitud s USING(solicitud_id) WHERE v.visita_id=NEW.visita_id;
    WHEN 'decision_cotizacion' THEN
      pantalla := 'solicitudes-trabajador';
      SELECT o.solicitud_id,o.trabajador_id INTO recurso,destino FROM cotizacion c JOIN visita v USING(visita_id)
        JOIN oferta o USING(oferta_id) WHERE c.cotizacion_id=NEW.cotizacion_id;
      texto := format('Tu cotización #%s fue %s.', NEW.cotizacion_id, NEW.decision);
    WHEN 'queja_cliente' THEN
      recurso := NEW.queja_id;
      pantalla := CASE WHEN TG_OP='INSERT' THEN 'quejas-clientes' ELSE 'centro-ayuda' END;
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
        pantalla := 'verificar-anticipos'; recurso := NEW.declaracion_id;
        texto := format('Comprobante #%s pendiente de verificación.', NEW.declaracion_id);
      ELSE
        IF OLD.estado=NEW.estado THEN RETURN NULL; END IF;
        destino := NEW.cliente_id;
        pantalla := 'mis-anticipos';
        SELECT reserva_id INTO recurso FROM solicitud_financiera WHERE solicitud_financiera_id=NEW.solicitud_financiera_id;
        texto := format('Declaración de anticipo #%s %s.', NEW.declaracion_id, NEW.estado);
      END IF;
    WHEN 'modificacion_precio' THEN
      pantalla := 'precio'; recurso := NEW.reserva_id;
      SELECT CASE WHEN cliente_id=NEW.proponente_id THEN trabajador_id ELSE cliente_id END
        INTO destino FROM v_contratacion WHERE reserva_id=NEW.reserva_id;
      texto := format('Revisa el cambio de precio de la reserva #%s.', NEW.reserva_id);
    WHEN 'decision_modificacion' THEN
      pantalla := 'precio';
      SELECT reserva_id,proponente_id, format('Propuesta de precio %s para la reserva #%s.', NEW.decision,reserva_id)
        INTO recurso,destino,texto FROM modificacion_precio WHERE modificacion_id=NEW.modificacion_id;
    WHEN 'pago_directo' THEN
      pantalla := 'pago'; recurso := NEW.reserva_id;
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
    INSERT INTO notificacion(usuario_id,tipo,mensaje,modulo,recurso_id)
      SELECT ur.usuario_id,TG_TABLE_NAME,texto,pantalla,recurso FROM usuario_rol ur JOIN rol r USING(rol_id)
      JOIN usuario u USING(usuario_id) WHERE r.codigo='administrador' AND u.estado='activo';
  ELSIF destino IS NOT NULL THEN
    INSERT INTO notificacion(usuario_id,tipo,mensaje,modulo,recurso_id) VALUES(destino,TG_TABLE_NAME,texto,pantalla,recurso);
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

-- 28_sanciones.sql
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

-- 29_cobro_multas.sql
-- Cobro administrativo posterior a una sanción. Cada abono tiene un justificante único.
BEGIN;
-- Sustituye la imposición automática del borrador 28. Conserva las multas previas.
DROP TRIGGER IF EXISTS registrar_multa ON arreglalo.sancion;
CREATE UNIQUE INDEX IF NOT EXISTS multa_por_sancion ON arreglalo.multa(sancion_id);
ALTER TABLE arreglalo.multa ADD COLUMN IF NOT EXISTS fundamento text;
ALTER TABLE arreglalo.multa ADD COLUMN IF NOT EXISTS administrador_id bigint REFERENCES arreglalo.usuario;
ALTER TABLE arreglalo.multa ADD COLUMN IF NOT EXISTS queja_id bigint REFERENCES arreglalo.queja_cliente;
CREATE TABLE IF NOT EXISTS arreglalo.abono_multa (
  abono_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  multa_id bigint NOT NULL REFERENCES arreglalo.multa,
  administrador_id bigint NOT NULL REFERENCES arreglalo.usuario,
  importe arreglalo.dinero_positivo NOT NULL,
  reserva_id bigint REFERENCES arreglalo.reserva,
  referencia text NOT NULL UNIQUE CHECK (length(btrim(referencia)) BETWEEN 4 AND 100),
  registrado_en timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS abono_por_multa ON arreglalo.abono_multa(multa_id);
CREATE INDEX IF NOT EXISTS abono_por_reserva ON arreglalo.abono_multa(reserva_id);

CREATE OR REPLACE VIEW arreglalo.v_saldo_multa AS
 SELECT m.multa_id, m.sancion_id, m.importe,
   m.importe - coalesce((SELECT sum(a.importe) FROM arreglalo.abono_multa a WHERE a.multa_id=m.multa_id),0)
   - coalesce((SELECT sum(mf.importe_ejecutado) FROM arreglalo.pago_multa p
     JOIN arreglalo.movimiento_financiero mf USING(movimiento_id)
     WHERE p.multa_id=m.multa_id AND mf.estado='confirmado'),0) AS saldo
 FROM arreglalo.multa m;

-- El cobro reduce el fondo del trabajador sin alterar el anticipo recibido del cliente.
CREATE OR REPLACE VIEW arreglalo.v_fondo AS
 SELECT cv.reserva_id,
    cv.precio_final,
    cv.anticipo_objetivo,
    COALESCE(lc.comision, cv.comision_objetivo) AS comision_vigente,
    mv.recibido,
    mv.desembolsado,
    mv.reembolsado,
    COALESCE(cf.comprometido, (0)::numeric) AS comprometido,
    GREATEST((0)::numeric, (cv.anticipo_objetivo - mv.recibido)) AS complemento_anticipo,
    (((mv.recibido - mv.desembolsado - ret.total) - mv.reembolsado) - COALESCE(lc.comision, cv.comision_objetivo)) AS fondo_retenido,
    GREATEST((0)::numeric, ((((mv.recibido - mv.desembolsado - ret.total) - mv.reembolsado) - COALESCE(lc.comision, cv.comision_objetivo)) - COALESCE(cf.comprometido, (0)::numeric))) AS disponible,
    ((cv.precio_final - mv.recibido) - COALESCE(pd.pagado, (0)::numeric)) AS saldo_directo
   FROM ((((arreglalo.v_condiciones_vigentes cv
     LEFT JOIN arreglalo.v_liquidacion_cancelacion lc USING (reserva_id))
     CROSS JOIN LATERAL ( SELECT COALESCE(sum((m.importe_ejecutado)::numeric) FILTER (WHERE (sf.tipo = ANY (ARRAY['anticipo'::text, 'complemento_anticipo'::text]))), (0)::numeric) AS recibido,
            COALESCE(sum((m.importe_ejecutado)::numeric) FILTER (WHERE (sf.tipo = ANY (ARRAY['desembolso'::text, 'compensacion_trabajador'::text]))), (0)::numeric) AS desembolsado,
            COALESCE(sum((m.importe_ejecutado)::numeric) FILTER (WHERE (sf.tipo = 'reembolso'::text)), (0)::numeric) AS reembolsado
           FROM (arreglalo.solicitud_financiera sf
             JOIN arreglalo.movimiento_financiero m USING (solicitud_financiera_id))
          WHERE ((sf.reserva_id = cv.reserva_id) AND (m.estado = 'confirmado'::text))) mv)
     CROSS JOIN LATERAL (SELECT coalesce(sum(a.importe),0) AS total FROM arreglalo.abono_multa a WHERE a.reserva_id=cv.reserva_id) ret
     LEFT JOIN LATERAL ( SELECT sum((df.importe_autorizado)::numeric) AS comprometido
           FROM ((arreglalo.compromiso_fondo c
             JOIN arreglalo.decision_financiera df USING (decision_financiera_id))
             JOIN arreglalo.solicitud_financiera sf USING (solicitud_financiera_id))
          WHERE ((sf.reserva_id = cv.reserva_id) AND (c.cerrado_en IS NULL))) cf ON (true))
     LEFT JOIN LATERAL ( SELECT sum((pago_directo.importe_declarado)::numeric) AS pagado
           FROM arreglalo.pago_directo
          WHERE ((pago_directo.reserva_id = cv.reserva_id) AND (pago_directo.confirmado_en IS NOT NULL))) pd ON (true));

CREATE OR REPLACE FUNCTION arreglalo.obligaciones_abiertas(p_usuario bigint) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'arreglalo', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT 1 FROM v_contratacion vc JOIN v_fondo f USING(reserva_id)
   LEFT JOIN v_liquidacion_cancelacion lc USING(reserva_id)
   WHERE p_usuario IN(vc.cliente_id,vc.trabajador_id) AND (
    vc.estado='en_ejecucion' OR f.comprometido>0
    OR (vc.estado<>'cancelada' AND f.recibido>0 AND (vc.estado<>'finalizada' OR f.saldo_directo>0 OR f.fondo_retenido>0))
    OR (vc.estado='cancelada' AND (f.reembolsado<coalesce(lc.reembolso_debido,0)
        OR (SELECT coalesce(sum(m.importe_ejecutado),0) FROM movimiento_financiero m JOIN solicitud_financiera sf USING(solicitud_financiera_id)
            WHERE sf.reserva_id=vc.reserva_id AND sf.tipo='compensacion_trabajador' AND m.estado='confirmado') < coalesce(lc.compensacion_trabajador,0)))
    OR EXISTS(SELECT 1 FROM movimiento_financiero m JOIN solicitud_financiera sf USING(solicitud_financiera_id)
      WHERE sf.reserva_id=vc.reserva_id AND m.estado IN ('iniciado','incierto'))))
 OR EXISTS(SELECT 1 FROM deuda_trabajador d JOIN movimiento_financiero md ON md.movimiento_id=d.movimiento_desembolso_id
  JOIN solicitud_financiera sd ON sd.solicitud_financiera_id=md.solicitud_financiera_id JOIN v_contratacion vc ON vc.reserva_id=sd.reserva_id
  WHERE vc.trabajador_id=p_usuario AND md.importe_ejecutado>
  (SELECT coalesce(sum(mr.importe_ejecutado),0) FROM recuperacion_deuda rd JOIN movimiento_financiero mr ON mr.movimiento_id=rd.movimiento_recuperacion_id
   WHERE rd.deuda_id=d.deuda_id AND mr.estado='confirmado'))
 OR EXISTS(SELECT 1 FROM v_saldo_multa m JOIN sancion s USING(sancion_id)
   WHERE s.usuario_id=p_usuario AND m.saldo>0); $$;

DO $$
BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='ay_titular') THEN
   GRANT SELECT, INSERT ON arreglalo.abono_multa, arreglalo.multa TO ay_titular;
   GRANT SELECT ON arreglalo.v_saldo_multa TO ay_titular;
 END IF;
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='ay_equipo') THEN
   GRANT SELECT, INSERT ON arreglalo.abono_multa, arreglalo.multa TO ay_equipo;
   GRANT SELECT ON arreglalo.v_saldo_multa TO ay_equipo;
 END IF;
END $$;
COMMIT;
