import { Injectable } from '@nestjs/common';
import { NuevaCotizacion, OfertasTrabajadorRepository } from '../CORE/ofertas-trabajador';

/** Orquesta las operaciones de oferta del trabajador sin acoplar la API a PostgreSQL. */
@Injectable()
export class OfertasTrabajadorService {
  constructor(private readonly repositorio: OfertasTrabajadorRepository) {}

  listar(trabajadorId: string) {
    return this.repositorio.listar(trabajadorId);
  }

  presentar(trabajadorId: string, solicitudId: string) {
    return this.repositorio.presentar(trabajadorId, solicitudId);
  }

  programarVisita(trabajadorId: string, ofertaId: string, fecha: Date) {
    return this.repositorio.programarVisita(trabajadorId, ofertaId, fecha);
  }

  registrarVisita(trabajadorId: string, ofertaId: string) {
    return this.repositorio.registrarVisita(trabajadorId, ofertaId);
  }

  cotizar(trabajadorId: string, ofertaId: string, datos: NuevaCotizacion) {
    return this.repositorio.cotizar(trabajadorId, ofertaId, datos);
  }
}
