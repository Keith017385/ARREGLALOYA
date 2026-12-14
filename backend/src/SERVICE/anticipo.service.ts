import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  AnticipoPendiente,
  AnticipoRepository,
  DatosPagoAnticipo,
} from '../CORE/anticipo.repository';
import { CuentaTransferenciaService } from './cuenta-transferencia.service';

@Injectable()
export class AnticipoService {
  constructor(
    private readonly repo: AnticipoRepository,
    private readonly cuenta: CuentaTransferenciaService,
  ) {}

  casoCancelacion(reservaId: string, actorId: string, entrada?: unknown) {
    if (entrada === undefined) return this.repo.casoCancelacion(reservaId, actorId);
    if (typeof entrada !== 'string' || entrada.trim().length < 10 || entrada.trim().length > 1000 || entrada.includes('\0')) {
      throw new BadRequestException('Escribe un motivo de 10 a 1000 caracteres.');
    }
    return this.repo.casoCancelacion(reservaId, actorId, entrada.trim());
  }

  async consultar(reservaId: string, actorId: string) {
    const proceso = await this.repo.consultar(reservaId, actorId);
    if (!proceso) throw new Error('No se encontró el anticipo de esta reserva.');
    return { ...proceso, instrucciones: await this.cuenta.instrucciones() };
  }

  async listarPropias(actorId: string) {
    const procesos = await this.repo.listarPropias(actorId);
    const instrucciones = await this.cuenta.instrucciones();
    return procesos.map((proceso) => ({ ...proceso, instrucciones }));
  }

  async declarar(reservaId: string, actorId: string, entrada: {
    comprobante?: DatosPagoAnticipo['comprobante'];
  }) {
    if (!(await this.cuenta.instrucciones()).configurado) {
      throw new Error('El administrador todavía no configuró los datos para recibir anticipos.');
    }

    return this.repo.declarar(reservaId, actorId, {
      comprobante: entrada.comprobante,
    });
  }

  async declararComplemento(reservaId: string, solicitudId: string, actorId: string,
    comprobante: NonNullable<DatosPagoAnticipo['comprobante']>) {
    if (!(await this.cuenta.instrucciones()).configurado) {
      throw new Error('El administrador todavía no configuró los datos para recibir anticipos.');
    }
    return this.repo.declararComplemento(reservaId, solicitudId, actorId, { comprobante });
  }

  listarPendientes(actorId: string): Promise<AnticipoPendiente[]> {
    return this.repo.listarPendientes(actorId);
  }

  obtenerComprobante(actorId: string, declaracionId: string) {
    return this.repo.obtenerComprobante(actorId, declaracionId);
  }

  resolver(actorId: string, declaracionId: string, decision: unknown, motivo: unknown,
    referenciaEntrada: unknown, fechaEntrada: unknown, cancelar = false) {
    if (decision !== 'acreditada' && decision !== 'rechazada') {
      throw new BadRequestException('Selecciona si el pago está acreditado o debe rechazarse.');
    }
    if (typeof motivo !== 'string' || Array.from(motivo.trim()).length > 1000 || motivo.includes('\0')) {
      throw new BadRequestException('El motivo no puede superar los 1000 caracteres.');
    }
    const texto = motivo.trim();
    if (decision === 'rechazada' && Array.from(texto).length < 10) {
      throw new BadRequestException('Escribe un motivo de al menos 10 caracteres para que el cliente pueda corregir su declaración.');
    }
    const referencia = typeof referenciaEntrada === 'string' ? referenciaEntrada.trim() : '';
    if (referencia.length > 160 || referencia.includes('\0')) {
      throw new BadRequestException('La referencia del comprobante no puede superar 160 caracteres.');
    }
    let fechaTransferencia: Date | null = null;
    if (typeof fechaEntrada === 'string' && fechaEntrada) {
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(fechaEntrada)) {
        throw new BadRequestException('La fecha leída del comprobante no es válida.');
      }
      fechaTransferencia = new Date(fechaEntrada);
      if (!Number.isFinite(fechaTransferencia.getTime()) || fechaTransferencia.getTime() > Date.now() + 5 * 60_000) {
        throw new BadRequestException('La fecha leída del comprobante no puede estar en el futuro.');
      }
    }
    if (decision === 'acreditada' && (!referencia || !fechaTransferencia)) {
      throw new BadRequestException('Lee del comprobante la referencia bancaria y la fecha de transferencia antes de acreditar.');
    }
    return this.repo.resolver(actorId, declaracionId, decision, texto, referencia || null, fechaTransferencia, cancelar);
  }

  historial(actorId: string) { return this.repo.historial(actorId); }

}
