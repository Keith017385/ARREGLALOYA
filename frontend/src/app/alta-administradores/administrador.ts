/** Un administrador tal como lo devuelve la API. Nunca trae credenciales. */
export interface Administrador {
  usuarioId: string;
  nombre: string;
  identificadorAcceso: string;
  creadoEn: string;
}
