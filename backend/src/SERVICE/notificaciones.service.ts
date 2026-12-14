import { Injectable } from '@nestjs/common';
import { filter, map } from 'rxjs';

import { Bandeja, NotificacionesRepository } from '../CORE/notificaciones';

/**
 * Caso de uso de la bandeja de avisos. No conoce PostgreSQL: pide los datos al
 * contrato de CORE y traduce los cambios a las señales que viajan por SSE.
 */
@Injectable()
export class NotificacionesService {
  constructor(private readonly repositorio: NotificacionesRepository) {}

  /**
   * Señales dirigidas a un destinatario. No llevan contenido: la pestaña
   * vuelve a consultar por HTTP con la sesión vigente.
   */
  eventos(usuario: string) {
    return this.repositorio.cambios.pipe(
      filter(id => id === null || id === usuario),
      map(() => ({ data: 'actualizar' })),
    );
  }

  listar(usuario: string): Promise<Bandeja> {
    return this.repositorio.listar(usuario);
  }

  leer(usuario: string, id: string): Promise<void> {
    return this.repositorio.leer(usuario, id);
  }
}
