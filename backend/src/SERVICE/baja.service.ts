import { BadRequestException, ConflictException, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { BajaRepository } from '../INFRASTRUCTURE/baja.repository';

@Injectable()
export class BajaService implements OnModuleDestroy {
  private readonly log = new Logger(BajaService.name);
  private timer?: NodeJS.Timeout;
  private ocupado = false;

  constructor(private readonly repo: BajaRepository) {}

  solicitar(id: string, password: unknown) {
    if (typeof password !== 'string' || !password || Buffer.byteLength(password) > 72) {
      throw new BadRequestException('Introduce tu contraseña actual.');
    }
    return this.repo.confirmar(id, password);
  }

  iniciar() {
    if (this.timer) return;
    this.timer = setInterval(() => void this.revisar(), 3600000);
    this.timer.unref();
    void this.revisar();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async revisar() {
    if (this.ocupado) return;
    this.ocupado = true;
    try {
      for (const id of await this.repo.vencidas()) {
        try {
          await this.repo.revisarVencimiento(id);
        } catch (e) {
          if (!(e instanceof ConflictException)) this.log.error('Error al revisar suspensión', (e as Error).stack);
        }
      }
    } catch (e) {
      this.log.error('No se pudieron consultar las suspensiones', (e as Error).stack);
    } finally {
      this.ocupado = false;
    }
  }
}
