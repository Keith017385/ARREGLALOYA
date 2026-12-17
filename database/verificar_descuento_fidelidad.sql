-- Ejecutar en una base local de pruebas, tras aplicar la migración 31.
-- Usa un rol administrador de PostgreSQL para preparar registros ficticios.
BEGIN;
SET LOCAL search_path TO arreglalo, public;
DO $$
DECLARE
  cliente bigint;
  ajeno bigint;
  trabajador bigint;
  zona_ensayo bigint;
  solicitud_ensayo bigint;
  oferta_ensayo bigint;
  visita_ensayo bigint;
  cotizacion_ensayo bigint;
  reserva_ensayo bigint;
  reserva_anterior bigint;
  regla bigint;
BEGIN
  PERFORM set_config('session_replication_role','replica',true);
  INSERT INTO usuario DEFAULT VALUES RETURNING usuario_id INTO cliente;
  INSERT INTO usuario DEFAULT VALUES RETURNING usuario_id INTO ajeno;
  INSERT INTO usuario DEFAULT VALUES RETURNING usuario_id INTO trabajador;
  INSERT INTO rol(codigo,descripcion) VALUES ('cliente','Cliente'),('trabajador','Trabajador')
    ON CONFLICT(codigo) DO NOTHING;
  INSERT INTO usuario_rol(usuario_id,rol_id)
    SELECT cliente,rol_id FROM rol WHERE codigo='cliente'
    UNION ALL SELECT trabajador,rol_id FROM rol WHERE codigo='trabajador';
  INSERT INTO zona(codigo,nombre) VALUES ('fidelidad-'||cliente,'Zona de ensayo') RETURNING zona_id INTO zona_ensayo;
  INSERT INTO trabajador(usuario_id,zona_id) VALUES (trabajador,zona_ensayo);
  INSERT INTO regla_financiera(codigo_version,tasa_anticipo,tasa_comision,tasa_urgencia)
    VALUES ('fidelidad-'||cliente,.25,.05,.10) RETURNING regla_id INTO regla;
  INSERT INTO solicitud(cliente_id,descripcion,ubicacion_servicio,zona_id,estado)
    VALUES (cliente,'Fidelidad','Dirección ficticia',zona_ensayo,'seleccionada') RETURNING solicitud_id INTO solicitud_ensayo;
  INSERT INTO oferta(solicitud_id,trabajador_id,estado)
    VALUES (solicitud_ensayo,trabajador,'seleccionada') RETURNING oferta_id INTO oferta_ensayo;

  ASSERT descuento_fidelidad(cliente,100)=0, 'El cliente sin historial paga el precio completo';
  FOR i IN 1..8 LOOP
    INSERT INTO visita(oferta_id,programada_en,estado,realizada_en)
      VALUES (oferta_ensayo,now()-interval '1 day','realizada',now()) RETURNING visita_id INTO visita_ensayo;
    INSERT INTO cotizacion(visita_id,version,regla_id,mano_obra,materiales,vence_en)
      VALUES (visita_ensayo,1,regla,100,0,now()+interval '2 days') RETURNING cotizacion_id INTO cotizacion_ensayo;
    IF i <= 7 THEN
      INSERT INTO reserva(cotizacion_id,inicio_programado,estado)
        VALUES (cotizacion_ensayo,now(),CASE WHEN i=5 THEN 'cancelada' WHEN i=6 THEN 'pendiente_anticipo' ELSE 'finalizada' END)
        RETURNING reserva_id INTO reserva_anterior;
      IF i=6 THEN
        ASSERT descuento_fidelidad(cliente,100)=0, 'Cuatro finales, una cancelación y una pendiente no califican';
      END IF;
    ELSE
      INSERT INTO decision_cotizacion(cotizacion_id,actor_id,decision) VALUES (cotizacion_ensayo,cliente,'aceptada');
    END IF;
  END LOOP;

  ASSERT descuento_fidelidad(cliente,100)=10, 'Cinco servicios finalizados activan el 10 %';
  ASSERT descuento_fidelidad(cliente,99.95)=10, 'Redondeo monetario a centavos';
  ASSERT descuento_fidelidad(ajeno,100)=0, 'El historial pertenece al cliente';
  ASSERT precio_reserva(reserva_anterior)=100, 'Las reservas anteriores no cambian';
  PERFORM set_config('session_replication_role','origin',true);
  reserva_ensayo := crear_reserva(cliente,cotizacion_ensayo,now()+interval '1 day');
  ASSERT precio_reserva(reserva_ensayo)=90, 'Reserva nueva con precio neto';
  ASSERT (SELECT anticipo_objetivo FROM v_condiciones_vigentes WHERE reserva_id=reserva_ensayo)=22.50,
    'El anticipo se calcula sobre el precio neto';
  ASSERT crear_reserva(cliente,cotizacion_ensayo,now()+interval '1 day')=reserva_ensayo,
    'Reintentar conserva la reserva y el descuento';
END;
$$;
ROLLBACK;
