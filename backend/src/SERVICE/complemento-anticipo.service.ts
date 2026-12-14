import type { CuentaTransferenciaService } from './cuenta-transferencia.service';
import type {
  ConsultaComplementoAnticipoRepository,
  InicioComplementoAnticipoRepository,
} from '../CORE/complemento-anticipo.repository';

/** Coordina el caso de uso; no conoce SQL ni el paquete pg. */
export class ComplementoAnticipoService {
  constructor(
    private readonly consultaRepositorio: ConsultaComplementoAnticipoRepository,
    private readonly inicioRepositorio: InicioComplementoAnticipoRepository,
    private readonly cuenta: CuentaTransferenciaService,
  ) {}

  async consultar(reservaId: string, clienteId: string) {
    const detalle = await this.consultaRepositorio.consultar(reservaId, clienteId);
    return detalle && { ...detalle, instrucciones: await this.cuenta.instrucciones() };
  }

  iniciar(reservaId: string, clienteId: string) {
    return this.inicioRepositorio.iniciar(reservaId, clienteId);
  }
}
