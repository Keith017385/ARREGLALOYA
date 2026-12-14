export type RolUsuario = 'cliente' | 'trabajador' | 'administrador' | 'superadministrador';

export interface Usuario{
    usuarioId : string;
    creadoEn: Date;
    estado: string;
}

export interface PerfilUsuario{
    usuarioId: string;
    nombre: string;
    telefono: string | null;
    correoContacto: string | null;
    direccion : string| null;
    zonaId: string | null;
    zonaNombre: string | null;
}

/**
 * Campos que el titular puede cambiar de su propio perfil.
 *
 * Es un contrato propio y no un recorte de `PerfilUsuario`: la zona se guarda
 * por identificador y `zonaNombre` solo existe al leer, resuelto con un JOIN
 * sobre `arreglalo.zona`. Separarlos evita que el puerto de escritura herede
 * campos derivados que nadie puede escribir.
 */
export interface CambiosPerfil{
    nombre: string;
    telefono: string | null;
    correoContacto: string | null;
    direccion: string | null;
    zonaId: string | null;
}

export interface CuentaAcceso{
    usuarioId: string ;
    identificadorAcceso: string ;
    hashCredencial: string ;
}

// Datos que escribe una persona al registrarse.
export type RolAutoregistro = 'cliente' | 'trabajador';
export interface ZonaRegistro { id: string; nombre: string; }
export interface DatosRegistro {
  nombre: string;
  identificadorAcceso: string;
  contrasena: string;
  rol?: RolAutoregistro;
  zonaId?: string;
  telefono?: string;
  correoContacto?: string;
  direccion?: string;
}

// Datos preparados para guardar en PostgreSQL.
export interface NuevaCuenta {
  nombre: string;
  identificadorAcceso: string;
  hashCredencial: string;
  rol: RolAutoregistro;
  zonaId?: string;
  telefono?: string;
  correoContacto?: string;
  direccion?: string;
}
