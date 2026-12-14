import { Injectable } from '@nestjs/common';

import {
  CuentaTransferencia,
  CuentaTransferenciaRepository,
  cuentaConfigurada,
  prepararDatosCuenta,
} from '../CORE/cuenta-transferencia';
import { ArchivoAdjunto, prepararImagen } from '../CORE/imagen-adjunta';
import type { InstruccionesAnticipo } from '../CORE/anticipo.repository';

/**
 * Caso de uso de la cuenta que recibe los anticipos.
 *
 * Las escrituras devuelven null cuando el actor no es un superadministrador
 * activo; el controlador lo traduce a 403.
 */
@Injectable()
export class CuentaTransferenciaService {
  constructor(private readonly repo: CuentaTransferenciaRepository) {}

  consultar(): Promise<CuentaTransferencia> {
    return this.repo.leer();
  }

  consultarParaEdicion(actorId: string): Promise<CuentaTransferencia | null> {
    return this.repo.leerParaEdicion(actorId);
  }

  async guardar(actorId: string, entrada: unknown): Promise<CuentaTransferencia | null> {
    return this.repo.guardar(actorId, prepararDatosCuenta(entrada));
  }

  leerQr() {
    return this.repo.leerQr();
  }

  async guardarQr(actorId: string, archivo: ArchivoAdjunto): Promise<CuentaTransferencia | null> {
    return this.repo.guardarQr(actorId, prepararImagen(archivo));
  }

  quitarQr(actorId: string): Promise<CuentaTransferencia | null> {
    return this.repo.quitarQr(actorId);
  }

  /**
   * Lo que la pantalla de pago necesita saber.
   *
   * `modoDemo` sigue viniendo del entorno a propósito: es la advertencia que
   * avisa de que los datos son ficticios, y no debe poder apagarse desde la
   * web. Lo demás sí lo edita superadministración.
   */
  async instrucciones(): Promise<InstruccionesAnticipo> {
    const cuenta = await this.repo.leer();
    return {
      configurado: cuentaConfigurada(cuenta),
      banco: cuenta.banco,
      beneficiario: cuenta.titular,
      cuenta: cuenta.numeroCuenta,
      tieneQr: cuenta.tieneQr,
      modoDemo: process.env.ANTICIPO_MODO_DEMO?.trim().toLowerCase() === 'true',
    };
  }
}
