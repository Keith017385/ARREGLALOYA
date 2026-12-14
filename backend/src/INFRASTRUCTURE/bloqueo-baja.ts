export const bloqueoBaja = `arreglalo.obligaciones_abiertas($1) OR EXISTS (
        SELECT FROM arreglalo.v_contratacion vc WHERE $1 IN (vc.cliente_id,vc.trabajador_id)
        AND (vc.estado='reservada' OR EXISTS (SELECT FROM arreglalo.declaracion_anticipo d
          JOIN arreglalo.solicitud_financiera f USING(solicitud_financiera_id)
          WHERE f.reserva_id=vc.reserva_id AND d.estado='pendiente')))`;
