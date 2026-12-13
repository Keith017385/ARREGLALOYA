import { AnticipoService } from './anticipo.service';
import type {
  ConsultaComplementoAnticipoRepository,
  InicioComplementoAnticipoRepository,
} from '../CORE/complemento-anticipo.repository';

/** Coordina el caso de uso; no conoce SQL ni el paquete pg. */
export class ComplementoAnticipoService {
  constructor(
    private readonly consultaRepositorio: ConsultaComplementoAnticipoRepository,
    private readonly inicioRepositorio: InicioComplementoAnticipoRepository,
  ) {}

  async consultar(reservaId: string, clienteId: string) {
    const detalle = await this.consultaRepositorio.consultar(reservaId, clienteId);
    return detalle && { ...detalle, instrucciones: AnticipoService.leerInstrucciones() };
  }

  iniciar(reservaId: string, clienteId: string) {
    return this.inicioRepositorio.iniciar(reservaId, clienteId);
  }
}
