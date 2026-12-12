export interface PerfilTrabajador {
  usuarioId: string; nombre: string | null; telefono: string | null;
  correoContacto: string | null; direccion: string | null; zonaId: string;
  zona: string; verificacionEstado: string | null; motivoRevision: string | null; habilitado: boolean;
}
export interface DatosPerfil {
  nombre: string; telefono: string | null; correoContacto: string | null; direccion: string | null; zonaId: string;
}
export interface ServicioTrabajador { id: string; codigo: string; nombre: string; }
