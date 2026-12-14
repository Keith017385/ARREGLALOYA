import { Injectable } from '@nestjs/common';

import { EstadoFotoPerfil, FotoPerfilRepository } from '../CORE/foto-perfil';
import { ArchivoAdjunto, prepararImagen } from '../CORE/imagen-adjunta';

const SIN_PERFIL: EstadoFotoPerfil = { tieneFoto: false, obligatoria: false, cargadaEn: null };

/**
 * Caso de uso de la foto de perfil. Cada persona administra la suya.
 *
 * La regla de qué roles la exigen vive en CORE; aquí solo se aplica: a quien
 * la tiene obligatoria se le deja reemplazarla, no borrarla.
 */
@Injectable()
export class FotoPerfilService {
  constructor(private readonly repo: FotoPerfilRepository) {}

  async estado(usuarioId: string): Promise<EstadoFotoPerfil> {
    const estado = await this.repo.estado(usuarioId);
    return estado ?? SIN_PERFIL;
  }

  leer(usuarioId: string) {
    return this.repo.leer(usuarioId);
  }

  async guardar(usuarioId: string, archivo: ArchivoAdjunto): Promise<EstadoFotoPerfil | null> {
    return this.repo.guardar(usuarioId, prepararImagen(archivo));
  }

  async quitar(usuarioId: string): Promise<EstadoFotoPerfil | null> {
    const actual = await this.repo.estado(usuarioId);
    if (actual && actual.obligatoria) {
      throw new Error('Tu rol exige una foto de perfil: puedes reemplazarla, pero no dejar el perfil sin foto.');
    }
    return this.repo.quitar(usuarioId);
  }
}
