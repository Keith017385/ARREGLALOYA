import { bloqueoBaja } from './bloqueo-baja';
import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { compare } from 'bcryptjs';
import { DbService } from './db.service';

const vencida = `s.reactivada_en IS NULL AND s.eliminada_en IS NULL
  AND s.inicio <= now() - interval '720 hours'`;

@Injectable()
export class BajaRepository {
  constructor(private readonly db: DbService) {}

  async vencidas(): Promise<string[]> {
    const result = await this.db.pool.query(`
      SELECT DISTINCT u.usuario_id FROM arreglalo.usuario u
      JOIN arreglalo.suspension_voluntaria s USING(usuario_id)
      WHERE u.estado='suspendido_voluntario' AND ${vencida}`);
    return result.rows.map(r => r.usuario_id);
  }

  async confirmar(id: string, password: string) {
    const { rows } = await this.db.pool.query(
      'SELECT hash_credencial FROM arreglalo.cuenta_acceso WHERE usuario_id=$1', [id]);
    if (!rows.length || !await compare(password, rows[0].hash_credencial)) {
      throw new ForbiddenException('Contraseña incorrecta.');
    }
    return this.ejecutar(id, rows[0].hash_credencial);
  }

  async revisarVencimiento(id: string) {
    return this.ejecutar(id, null);
  }

  private async ejecutar(id: string, hash: string | null) {
    const c = await this.db.pool.connect();
    try {
      await c.query('BEGIN');
      // Mismo bloqueo que la reactivación. Otra instancia puede haber llegado antes.
      const cuenta = await c.query(`
        SELECT u.estado FROM arreglalo.usuario u WHERE u.usuario_id=$1
        AND EXISTS (SELECT FROM arreglalo.usuario_rol ur JOIN arreglalo.rol r USING(rol_id)
          WHERE ur.usuario_id=u.usuario_id AND r.codigo=ANY($2::text[]))
        AND NOT EXISTS (SELECT FROM arreglalo.usuario_rol ur JOIN arreglalo.rol r USING(rol_id)
          WHERE ur.usuario_id=u.usuario_id AND r.codigo NOT IN ('cliente','trabajador'))
        FOR UPDATE`, [id, hash === null ? ['trabajador'] : ['cliente','trabajador']]);
      const estado = cuenta.rows[0]?.estado;
      if (hash === null) {
        if (estado !== 'suspendido_voluntario' || !(await c.query(`
          SELECT FROM arreglalo.suspension_voluntaria s WHERE usuario_id=$1 AND ${vencida}
          FOR UPDATE`, [id])).rowCount) {
          await c.query('ROLLBACK');
          return;
        }
      } else if (estado !== 'activo' || !(await c.query(
        'SELECT FROM arreglalo.cuenta_acceso WHERE usuario_id=$1 AND hash_credencial=$2 FOR UPDATE',
        [id, hash])).rowCount) {
        throw new ForbiddenException('Cuenta no habilitada para la baja.');
      }

      await c.query(`SELECT FROM arreglalo.reserva r JOIN arreglalo.v_contratacion vc USING(reserva_id)
        WHERE $1 IN (vc.cliente_id,vc.trabajador_id) ORDER BY r.reserva_id FOR UPDATE OF r`, [id]);
      const bloqueo = await c.query(`SELECT ${bloqueoBaja} AS pendiente`, [id]);
      if (bloqueo.rows[0].pendiente) {
        throw new ConflictException('Resuelve los trabajos, anticipos y obligaciones financieras pendientes antes de la baja.');
      }

      // Guardar las contrapartes antes de que solicitar_baja cambie los estados.
      await c.query(`INSERT INTO arreglalo.notificacion(usuario_id,tipo,mensaje,modulo,recurso_id)
        SELECT DISTINCT destinatario,'baja_cuenta','Cita cancelada sin cobro por baja de la otra cuenta.',
          CASE WHEN destinatario=cliente_id THEN 'solicitud' ELSE 'solicitudes-trabajador' END, solicitud_id
        FROM (
          SELECT CASE WHEN so.cliente_id=$1 THEN o.trabajador_id ELSE so.cliente_id END destinatario,
            so.cliente_id,so.solicitud_id
          FROM arreglalo.solicitud so JOIN arreglalo.oferta o USING(solicitud_id)
          JOIN arreglalo.visita v USING(oferta_id)
          WHERE $1 IN (so.cliente_id,o.trabajador_id) AND (v.estado='programada' OR EXISTS (
            SELECT FROM arreglalo.cotizacion ct JOIN arreglalo.reserva r USING(cotizacion_id)
            WHERE ct.visita_id=v.visita_id AND r.estado='pendiente_anticipo'))
        ) citas WHERE destinatario<>$1`, [id]);
      // Una oferta abierta permitiría volver a concertar una visita después de la baja.
      // Las ofertas ya contratadas conservan su historial de reserva.
      await c.query(`UPDATE arreglalo.oferta o SET estado='retirada'
        FROM arreglalo.solicitud s
        WHERE s.solicitud_id=o.solicitud_id AND $1 IN (s.cliente_id,o.trabajador_id)
          AND o.estado='presentada' AND s.estado IN ('publicada','seleccionada')
          AND NOT EXISTS (SELECT FROM arreglalo.visita v JOIN arreglalo.cotizacion ct USING(visita_id)
            JOIN arreglalo.reserva r USING(cotizacion_id) WHERE v.oferta_id=o.oferta_id)`, [id]);
      await c.query('SELECT arreglalo.solicitar_baja($1)', [id]);
      await c.query(`UPDATE arreglalo.suspension_voluntaria SET eliminada_en=clock_timestamp()
        WHERE usuario_id=$1 AND reactivada_en IS NULL AND eliminada_en IS NULL`, [id]);
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
  }
}
