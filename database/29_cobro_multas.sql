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
