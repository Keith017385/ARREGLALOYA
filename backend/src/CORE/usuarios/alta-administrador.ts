/**
 * Contrato del alta de administradores.
 *
 * El registro publico solo crea clientes y trabajadores, y eso esta bien: si
 * aceptara cualquier rol, cualquiera podria darse de alta como administrador
 * desde fuera. Lo que faltaba era la otra mitad, crear un administrador desde
 * dentro de la aplicacion.
 *
 * Hasta ahora esas cuentas se insertaban a mano con SQL, asi que una
 * instalacion nueva nacia sin ningun administrador y sin forma de crear uno: el
 * panel de administracion quedaba inalcanzable. Eso se vio al desplegar en
 * Azure, donde si se podia entrar como cliente y como trabajador pero no habia
 * ninguna cuenta administrativa.
 *
 * Solo un superadministrador activo puede dar de alta a un administrador. La
 * comprobacion vive en el repositorio, con arreglalo.tiene_rol, igual que el
 * resto de lo que toca superadministracion.
 */

/** Lo que llega del formulario. */
export interface DatosAltaAdministrador {
  nombre: string;
  identificadorAcceso: string;
  contrasena: string;
  telefono?: string;
  correoContacto?: string;
}

/** Datos ya validados y con la credencial protegida, listos para guardar. */
export interface NuevoAdministrador {
  nombre: string;
  identificadorAcceso: string;
  hashCredencial: string;
  telefono: string | null;
  correoContacto: string | null;
}

/** Lo que se devuelve. Nunca lleva la credencial, ni siquiera cifrada. */
export interface AdministradorCreado {
  usuarioId: string;
  nombre: string;
  identificadorAcceso: string;
  creadoEn: Date;
}

/**
 * Las escrituras y la lectura devuelven null cuando el actor no es un
 * superadministrador activo; el controlador lo traduce a 403.
 */
export abstract class AltaAdministradorRepository {
  abstract crear(actorId: string, datos: NuevoAdministrador): Promise<AdministradorCreado | null>;
  abstract listar(actorId: string): Promise<AdministradorCreado[] | null>;
}
