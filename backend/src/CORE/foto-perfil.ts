import type { ImagenAdjunta } from './imagen-adjunta';

/**
 * Roles a los que la plataforma exige foto.
 *
 * Quien resuelve quejas, sanciones y devoluciones responde con nombre y cara
 * ante clientes y trabajadores; para ellos la foto no es decoración. Para el
 * resto es opcional y nada de la aplicación depende de que exista.
 */
export const ROLES_CON_FOTO_OBLIGATORIA: readonly string[] = ['administrador', 'superadministrador'];

export interface EstadoFotoPerfil {
  tieneFoto: boolean;
  /** Verdadero cuando alguno de los roles de la persona la exige. */
  obligatoria: boolean;
  cargadaEn: Date | null;
}

export function fotoObligatoria(roles: readonly string[]): boolean {
  return roles.some((rol) => ROLES_CON_FOTO_OBLIGATORIA.indexOf(rol) >= 0);
}

/**
 * Cada persona administra su propia foto, así que el puerto no recibe un
 * actor aparte: el controlador pasa el usuario de la sesión. `null` significa
 * que esa persona no tiene perfil, no que le falte permiso.
 */
export abstract class FotoPerfilRepository {
  abstract estado(usuarioId: string): Promise<EstadoFotoPerfil | null>;
  abstract leer(usuarioId: string): Promise<ImagenAdjunta | null>;
  abstract guardar(usuarioId: string, imagen: ImagenAdjunta): Promise<EstadoFotoPerfil | null>;
  abstract quitar(usuarioId: string): Promise<EstadoFotoPerfil | null>;
}
