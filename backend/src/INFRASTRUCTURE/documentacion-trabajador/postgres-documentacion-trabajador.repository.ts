import type { Pool, PoolClient } from 'pg';
import type { EstadoDocumento, ResultadoDocumento } from '../../CORE/documentacion-trabajador/documentacion-trabajador';
import type { RevisionPerfilPendiente } from '../../CORE/perfil-trabajador';
import type { DatosPerfil } from '../../CORE/perfil-trabajador';
import type { DocumentoTrabajador, DocumentacionTrabajadorRepository, RevisionDocumentoRegistrada } from '../../CORE/documentacion-trabajador/documentacion-trabajador.repository';

async function comprobarAdministrador(cliente: Pool | PoolClient, actorId: string): Promise<void> {
  const { rows: [fila] } = await cliente.query<{ autorizado: boolean }>('SELECT arreglalo.es_administrador($1::bigint) IS TRUE AS autorizado', [actorId]);
  if (!fila?.autorizado) throw new Error('Se requiere un administrador activo.');
}
async function revertir(cliente: PoolClient): Promise<boolean> { try { await cliente.query('ROLLBACK'); return false; } catch { return true; } }

export class PostgresDocumentacionTrabajadorRepository implements DocumentacionTrabajadorRepository {
  constructor(private readonly pool: Pool) {}

  async listarDocumentos(actorId: string, estado: EstadoDocumento): Promise<DocumentoTrabajador[]> {
    await comprobarAdministrador(this.pool, actorId);
    const { rows } = await this.pool.query<DocumentoTrabajador>(
      `
      SELECT dv.documento_id::text AS "documentoId",
             dv.trabajador_id::text AS "trabajadorId",
             COALESCE(pt.nombre, 'Trabajador #' || dv.trabajador_id::text) AS "trabajadorNombre",
             dv.tipo,
             dv.referencia_archivo AS "referenciaArchivo",
             dv.presentado_en AS "presentadoEn",
             ultima.resultado,
             ultima.motivo AS "motivoRevision",
             ultima.revisado_en AS "revisadoEn",
             pr.nombre AS "revisorNombre"
      FROM arreglalo.documento_verificacion dv
      JOIN arreglalo.trabajador t ON t.usuario_id = dv.trabajador_id
      LEFT JOIN arreglalo.perfil_usuario pt ON pt.usuario_id = dv.trabajador_id
      LEFT JOIN LATERAL (
        SELECT rd.resultado, rd.motivo, rd.revisado_en, rd.revisor_id
        FROM arreglalo.revision_documento rd
        WHERE rd.documento_id = dv.documento_id
        ORDER BY rd.revisado_en DESC, rd.revision_id DESC
        LIMIT 1
      ) ultima ON true
      LEFT JOIN arreglalo.perfil_usuario pr ON pr.usuario_id = ultima.revisor_id
      WHERE ($1::text = 'todos'
        OR ($1::text = 'pendiente' AND ultima.resultado IS NULL)
        OR ($1::text <> 'todos' AND $1::text <> 'pendiente' AND ultima.resultado = $1::text))
      ORDER BY (ultima.resultado IS NOT NULL), dv.presentado_en ASC, dv.documento_id ASC
      `,
      [estado],
    );
    return rows;
  }

  async listarPerfilesPendientes(actorId: string): Promise<RevisionPerfilPendiente[]> {
    await comprobarAdministrador(this.pool, actorId);
    const { rows } = await this.pool.query<RevisionPerfilPendiente>(
      `SELECT r.revision_id::text AS "revisionId",
              r.trabajador_id::text AS "trabajadorId", r.nombre, r.telefono,
              r.correo_contacto AS "correoContacto", r.direccion, r.zona_id::text AS "zonaId", z.nombre AS zona,
              r.presentado_en AS "presentadoEn"
       FROM arreglalo.revision_perfil_trabajador r
       LEFT JOIN arreglalo.zona z ON z.zona_id = r.zona_id
       WHERE r.estado = 'pendiente'
       ORDER BY r.presentado_en ASC, r.revision_id ASC`,
    );
    return rows;
  }

  async actualizarPerfilPendiente(actorId: string, revisionId: string, datos: DatosPerfil): Promise<RevisionPerfilPendiente> {
    const cliente = await this.pool.connect();
    let descartar = false;
    try {
      await cliente.query('BEGIN');
      await comprobarAdministrador(cliente, actorId);
      const { rows: [revision] } = await cliente.query<{ revisionId: string }>(
        `SELECT revision_id::text AS "revisionId" FROM arreglalo.revision_perfil_trabajador
         WHERE revision_id=$1::bigint AND estado='pendiente' FOR UPDATE`, [revisionId],
      );
      if (!revision) throw new Error('No se encontró el perfil pendiente para editar.');
      const { rowCount: zonaValida } = await cliente.query(
        `SELECT zona_id FROM arreglalo.zona WHERE zona_id=$1::bigint
         AND LOWER(BTRIM(nombre)) <> 'zona de prueba del equipo'`, [datos.zonaId],
      );
      if (!zonaValida) throw new Error('La zona seleccionada no es válida o ya no está disponible.');
      await cliente.query(
        `UPDATE arreglalo.revision_perfil_trabajador
         SET nombre=$2, telefono=$3, correo_contacto=$4, direccion=$5, zona_id=$6::bigint
         WHERE revision_id=$1::bigint AND estado='pendiente'`,
        [revisionId, datos.nombre, datos.telefono, datos.correoContacto, datos.direccion, datos.zonaId],
      );
      const { rows: [actualizado] } = await cliente.query<RevisionPerfilPendiente>(
        `SELECT r.revision_id::text AS "revisionId", r.trabajador_id::text AS "trabajadorId",
                r.nombre, r.telefono, r.correo_contacto AS "correoContacto", r.direccion,
                r.zona_id::text AS "zonaId", z.nombre AS zona, r.presentado_en AS "presentadoEn"
         FROM arreglalo.revision_perfil_trabajador r LEFT JOIN arreglalo.zona z ON z.zona_id=r.zona_id
         WHERE r.revision_id=$1::bigint`, [revisionId],
      );
      await cliente.query('COMMIT');
      return actualizado;
    } catch (error) {
      descartar = await revertir(cliente);
      throw error;
    } finally {
      cliente.release(descartar);
    }
  }

  async resolverPerfil(
    actorId: string,
    revisionId: string,
    decision: 'aprobado' | 'rechazado',
    motivo: string,
  ): Promise<void> {
    const cliente = await this.pool.connect();
    let descartar = false;
    try {
      await cliente.query('BEGIN');
      await comprobarAdministrador(cliente, actorId);
      const { rows: [revision] } = await cliente.query<RevisionPerfilPendiente>(
        `SELECT revision_id::text AS "revisionId", trabajador_id::text AS "trabajadorId",
                nombre, telefono, correo_contacto AS "correoContacto", direccion, zona_id::text AS "zonaId"
         FROM arreglalo.revision_perfil_trabajador
         WHERE revision_id = $1::bigint AND estado = 'pendiente' FOR UPDATE`,
        [revisionId],
      );
      if (!revision) throw new Error('No se encontró la revisión pendiente del perfil.');
      if (decision === 'aprobado') {
        if (!revision.nombre?.trim() || !revision.telefono?.trim() || !revision.correoContacto?.trim()
            || !revision.direccion?.trim() || !revision.zonaId) {
          throw new Error('El trabajador debe completar nombre, teléfono, correo, dirección y zona antes de aprobar.');
        }
        const { rowCount: zonaValida } = await cliente.query(
          `SELECT zona_id FROM arreglalo.zona WHERE zona_id=$1::bigint
           AND LOWER(BTRIM(nombre)) <> 'zona de prueba del equipo'`, [revision.zonaId],
        );
        if (!zonaValida) throw new Error('La zona seleccionada no es válida o ya no está disponible.');
        await cliente.query(
          `UPDATE arreglalo.perfil_usuario SET nombre = $2, telefono = $3,
             correo_contacto = $4, direccion = $5 WHERE usuario_id = $1::bigint`,
          [revision.trabajadorId, revision.nombre.trim(), revision.telefono.trim(),
            revision.correoContacto.trim(), revision.direccion.trim()],
        );
        await cliente.query(
          'UPDATE arreglalo.trabajador SET zona_id = $2::bigint WHERE usuario_id = $1::bigint',
          [revision.trabajadorId, revision.zonaId],
        );
      }
      await cliente.query(
        `UPDATE arreglalo.revision_perfil_trabajador
         SET estado = $2, revisado_por_id = $3::bigint, revisado_en = clock_timestamp(),
             motivo = NULLIF($4, '')
         WHERE revision_id = $1::bigint`,
        [revisionId, decision, actorId, motivo],
      );
      await cliente.query('COMMIT');
    } catch (error) {
      descartar = await revertir(cliente);
      throw error;
    } finally {
      cliente.release(descartar);
    }
  }

  async revisarDocumento(
    actorId: string,
    documentoId: string,
    resultado: ResultadoDocumento,
    motivo: string,
  ): Promise<RevisionDocumentoRegistrada> {
    const cliente = await this.pool.connect();
    let descartar = false;
    try {
      await cliente.query('BEGIN');
      await comprobarAdministrador(cliente, actorId);
      const { rows: [documento] } = await cliente.query<{ documentoId: string }>(
        `SELECT documento_id::text AS "documentoId"
         FROM arreglalo.documento_verificacion
         WHERE documento_id = $1::bigint
         FOR UPDATE`,
        [documentoId],
      );
      if (!documento) throw new Error('No se encontró el documento del trabajador.');

      const { rows: [fila] } = await cliente.query<RevisionDocumentoRegistrada>(
        `INSERT INTO arreglalo.revision_documento
           (documento_id, revisor_id, resultado, motivo)
         VALUES ($1::bigint, $2::bigint, $3, $4)
         RETURNING revision_id::text AS "revisionId",
                   documento_id::text AS "documentoId",
                   resultado, motivo, revisado_en AS "revisadoEn"`,
        [documentoId, actorId, resultado, motivo],
      );
      if (!fila) throw new Error('PostgreSQL no devolvió la revisión documental.');
      await cliente.query('COMMIT');
      return fila;
    } catch (error) {
      descartar = await revertir(cliente);
      throw error;
    } finally {
      cliente.release(descartar);
    }
  }
}
