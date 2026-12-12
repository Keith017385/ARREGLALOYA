import { BadRequestException } from '@nestjs/common';
import { prepararFiltroDocumentacion, prepararRevisionDocumento } from '../../CORE/documentacion-trabajador/documentacion-trabajador';
import type { DocumentacionTrabajadorRepository } from '../../CORE/documentacion-trabajador/documentacion-trabajador.repository';

export class DocumentacionTrabajadorService {
  constructor(private readonly repositorio: DocumentacionTrabajadorRepository) {}

  listarDocumentos(actorId: string, estado: unknown) {
    const filtro = prepararFiltroDocumentacion(estado);
    return this.repositorio.listarDocumentos(actorId, filtro);
  }

  revisarDocumento(actorId: string, documentoId: string, resultado: unknown, motivo: unknown) {
    const revision = prepararRevisionDocumento(resultado, motivo);
    return this.repositorio.revisarDocumento(
      actorId, documentoId, revision.resultado, revision.motivo,
    );
  }

  listarPerfilesPendientes(actorId: string) {
    return this.repositorio.listarPerfilesPendientes(actorId);
  }

  resolverPerfil(actorId: string, revisionId: string, decision: unknown, motivo: unknown) {
    if (decision !== 'aprobado' && decision !== 'rechazado') {
      throw new BadRequestException('Selecciona si el perfil se aprueba o requiere correcciones.');
    }
    if (typeof motivo !== 'string' || motivo.trim().length > 1000) {
      throw new BadRequestException('El motivo de revisión no puede superar 1000 caracteres.');
    }
    const texto = motivo.trim();
    if (decision === 'rechazado' && texto.length < 10) {
      throw new BadRequestException('Escribe al menos 10 caracteres para explicar qué debe corregir el trabajador.');
    }
    return this.repositorio.resolverPerfil(actorId, revisionId, decision, texto);
  }
}
