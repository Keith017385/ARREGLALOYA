import { Injectable, ConflictException, ForbiddenException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { DbService } from './db.service';

const casos = `
 SELECT s.sancion_id::text AS id, s.usuario_id::text AS trabajador,
   i.reserva_id::text AS reserva, s.motivo, m.importe, v.saldo, m.fundamento,
   EXISTS(SELECT FROM arreglalo.apelacion_sancion a WHERE a.sancion_id=s.sancion_id
          AND a.estado IN ('pendiente','aprobada')) AS bloqueada,
   coalesce((SELECT json_agg(json_build_object('id',q.queja_id::text,'texto',q.descripcion))
     FROM arreglalo.queja_cliente q WHERE q.reserva_id=i.reserva_id AND q.cliente_id=c.cliente_id),'[]') AS quejas,
   coalesce((SELECT json_agg(json_build_object('importe',b.importe,'reserva',b.reserva_id::text,
     'fecha',b.registrado_en,'referencia',b.referencia) ORDER BY b.abono_id DESC)
     FROM arreglalo.abono_multa b WHERE b.multa_id=m.multa_id),'[]') AS abonos
 FROM arreglalo.sancion s JOIN arreglalo.incidente i USING(incidente_id)
 JOIN arreglalo.v_contratacion c ON c.reserva_id=i.reserva_id AND c.trabajador_id=s.usuario_id
 LEFT JOIN arreglalo.multa m ON m.sancion_id=s.sancion_id
 LEFT JOIN arreglalo.v_saldo_multa v ON v.multa_id=m.multa_id
 WHERE i.confirmado_en IS NOT NULL`;

const fondos = `
 SELECT c.reserva_id::text AS reserva, c.trabajador_id::text AS trabajador, f.disponible
 FROM arreglalo.v_contratacion c JOIN arreglalo.v_fondo f USING(reserva_id)
 WHERE c.estado='finalizada' AND f.disponible>0 AND NOT EXISTS (
 SELECT FROM arreglalo.solicitud_financiera p WHERE p.reserva_id=c.reserva_id
 AND p.tipo IN ('desembolso','reembolso') AND NOT EXISTS (
 SELECT FROM arreglalo.decision_financiera d WHERE d.solicitud_financiera_id=p.solicitud_financiera_id))`;

@Injectable()
export class MultasRepository {
  constructor(private readonly db: DbService) {}

  private async administrar(actor: string, operacion: (c: PoolClient) => Promise<unknown>) {
    const c = await this.db.pool.connect();
    try {
      await c.query('BEGIN');
      const permiso = await c.query('SELECT 1 WHERE arreglalo.es_administrador($1)', [actor]);
      if (!permiso.rowCount) throw new ForbiddenException('Se requiere Administración.');
      const resultado = await operacion(c);
      await c.query('COMMIT');
      return resultado;
    } catch (error) {
      await c.query('ROLLBACK');
      if ((error as {code?: string}).code === '23505') {
        throw new ConflictException('Ya existe esa multa o referencia. Actualiza la lista.');
      }
      throw error;
    } finally {
      c.release();
    }
  }

  listar(actor: string, personal: boolean) {
    if (personal) {
      return this.db.pool.query(casos + ' AND s.usuario_id=$1 AND m.multa_id IS NOT NULL ORDER BY s.sancion_id DESC', [actor])
        .then(r => ({ casos: r.rows.map(({quejas, ...resto}) => resto), fondos: [] }));
    }
    return this.administrar(actor, async c => ({
      casos: (await c.query(casos + ' ORDER BY s.sancion_id DESC')).rows,
      fondos: (await c.query(fondos)).rows,
    }));
  }

  guardar(actor: string, id: string, importe: string, detalle: string, reserva: string | null, queja: string | null) {
    return this.administrar(actor, async c => {
      const sancion = await c.query('SELECT usuario_id FROM arreglalo.sancion WHERE sancion_id=$1 FOR UPDATE',[id]);
      if (!sancion.rowCount) throw new ConflictException('Sanción inexistente.');
      const {rows:[caso]} = await c.query(casos + ' AND s.sancion_id=$1',[id]);
      if (!caso || caso.bloqueada || caso.trabajador === actor) {
        throw new ConflictException('Verifica el trabajador, la confirmación y las apelaciones.');
      }
      if (queja) {
        const alta = await c.query(`INSERT INTO arreglalo.multa(sancion_id,importe,administrador_id,fundamento,queja_id)
          SELECT $1,$2,$3,$4,q.queja_id FROM arreglalo.queja_cliente q
          JOIN arreglalo.v_contratacion vc USING(reserva_id)
          WHERE q.queja_id=$5 AND q.reserva_id=$6 AND q.cliente_id=vc.cliente_id`,
          [id,importe,actor,detalle,queja,caso.reserva]);
        if (!alta.rowCount) throw new ConflictException('La queja debe corresponder al cliente y a la reserva.');
      } else {
        if (reserva) {
          await c.query('SELECT 1 FROM arreglalo.reserva WHERE reserva_id=$1 FOR UPDATE',[reserva]);
          const disponible = await c.query(fondos + ' AND c.reserva_id=$1 AND c.trabajador_id=$2 AND f.disponible >= $3::numeric',
            [reserva,caso.trabajador,importe]);
          if (!disponible.rowCount) throw new ConflictException('Fondo insuficiente, comprometido o de otro trabajador.');
        }
        const abono = await c.query(`INSERT INTO arreglalo.abono_multa(multa_id,administrador_id,importe,reserva_id,referencia)
          SELECT multa_id,$2,$3::numeric,$4,upper($5) FROM arreglalo.v_saldo_multa
          WHERE sancion_id=$1 AND saldo >= $3::numeric`,[id,actor,importe,reserva,detalle]);
        if (!abono.rowCount) throw new ConflictException('Verifica el saldo pendiente de la multa.');
      }
      return (await c.query('SELECT saldo FROM arreglalo.v_saldo_multa WHERE sancion_id=$1',[id])).rows[0];
    });
  }
}
