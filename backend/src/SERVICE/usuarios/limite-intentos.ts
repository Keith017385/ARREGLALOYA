// Limita los intentos fallidos de inicio de sesión por identificador y por
// dirección IP para frenar ataques de fuerza bruta. Se guarda en memoria:
// basta para una sola instancia del backend.
import { HttpException, HttpStatus } from '@nestjs/common';

interface Registro {
  fallos: number;
  desde: number;
  bloqueadoHasta: number;
}

export class LimiteIntentosSesion {
  private readonly registros = new Map<string, Registro>();

  constructor(
    private readonly maxFallos = 5,
    private readonly ventanaMs = 15 * 60 * 1000,
    private readonly bloqueoMs = 15 * 60 * 1000,
    private readonly ahora: () => number = Date.now,
  ) {}

  /** Lanza 429 si alguna de las claves está bloqueada. */
  comprobar(claves: string[]): void {
    const momento = this.ahora();
    for (const clave of claves) {
      const registro = this.registros.get(clave);
      if (registro && registro.bloqueadoHasta > momento) {
        const minutos = Math.ceil((registro.bloqueadoHasta - momento) / 60000);
        throw new HttpException(
          `Demasiados intentos fallidos. Intenta de nuevo en ${minutos} minuto${minutos === 1 ? '' : 's'}.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  registrarFallo(claves: string[]): void {
    const momento = this.ahora();
    this.limpiar(momento);
    for (const clave of claves) {
      const previo = this.registros.get(clave);
      const vigente = previo
        && momento - previo.desde <= this.ventanaMs
        && !(previo.bloqueadoHasta > 0 && previo.bloqueadoHasta <= momento);
      const registro = previo && vigente
        ? previo
        : { fallos: 0, desde: momento, bloqueadoHasta: 0 };
      registro.fallos += 1;
      if (registro.fallos >= this.maxFallos) registro.bloqueadoHasta = momento + this.bloqueoMs;
      this.registros.set(clave, registro);
    }
  }

  registrarExito(claves: string[]): void {
    for (const clave of claves) this.registros.delete(clave);
  }

  private limpiar(momento: number): void {
    if (this.registros.size < 10000) return;
    for (const [clave, registro] of this.registros) {
      if (registro.bloqueadoHasta <= momento && momento - registro.desde > this.ventanaMs) {
        this.registros.delete(clave);
      }
    }
  }
}
