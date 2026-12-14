import { Injectable, NotFoundException } from '@nestjs/common';
import { SolicitudDisponible, SolicitudDisponibleRepository } from '../CORE/solicitud-disponible';

@Injectable()
export class SolicitudDisponibleService {
  constructor(private readonly repositorio: SolicitudDisponibleRepository) {}

  async listar(trabajadorId: string): Promise<SolicitudDisponible[]> {
    if (!/^\d+$/.test(trabajadorId)) {
      throw new NotFoundException('Trabajador no encontrado.');
    }
    return this.repositorio.listarDisponibles(trabajadorId);
  }

  async descargarEvidencia(trabajadorId: string, solicitudId: string, evidenciaId: string) {
    const archivo = await this.repositorio.descargarEvidencia(trabajadorId, solicitudId, evidenciaId);
    if (!archivo) throw new NotFoundException('Evidencia no encontrada o no tienes acceso.');
    return archivo;
  }
}
