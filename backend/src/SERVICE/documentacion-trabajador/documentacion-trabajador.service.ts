import { BadRequestException } from '@nestjs/common';
import { prepararFiltroDocumentacion, prepararRevisionDocumento } from '../../CORE/documentacion-trabajador/documentacion-trabajador';
import type { DatosPerfil } from '../../CORE/perfil-trabajador';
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

  actualizarPerfilPendiente(actorId: string, revisionId: string, datos: DatosPerfil) {
    if (!datos.nombre || datos.nombre.trim().length < 2 || datos.nombre.trim().length > 100) {
      throw new BadRequestException('El nombre debe tener entre 2 y 100 caracteres.');
    }
    if (!datos.telefono || !/^[0-9+\-\s()]{6,20}$/.test(datos.telefono.trim())) {
      throw new BadRequestException('El teléfono no es válido.');
    }
    if (!datos.correoContacto || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.correoContacto.trim()) || datos.correoContacto.trim().length > 150) {
      throw new BadRequestException('El correo no es válido.');
    }
    if (!datos.direccion || datos.direccion.trim().length < 5 || datos.direccion.trim().length > 200) {
      throw new BadRequestException('La dirección debe tener entre 5 y 200 caracteres.');
    }
    if (!datos.zonaId || !/^[1-9][0-9]{0,18}$/.test(datos.zonaId) || BigInt(datos.zonaId) > 9223372036854775807n) {
      throw new BadRequestException('La zona seleccionada no es válida.');
    }
    return this.repositorio.actualizarPerfilPendiente(actorId, revisionId, {
      nombre: datos.nombre.trim(), telefono: datos.telefono.trim(),
      correoContacto: datos.correoContacto.trim(), direccion: datos.direccion.trim(), zonaId: datos.zonaId,
    });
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
