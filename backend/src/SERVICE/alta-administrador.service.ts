import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { hash } from 'bcryptjs';
import {
  AdministradorCreado,
  AltaAdministradorRepository,
  DatosAltaAdministrador,
} from '../CORE/usuarios/alta-administrador';

/**
 * Caso de uso del alta de administradores.
 *
 * Las reglas de nombre, correo y contrasena son las mismas que usa el registro
 * publico en UsuariosService, a proposito: una cuenta administrativa no deberia
 * poder nacer con datos mas flojos que una de cliente.
 *
 * Devuelve null cuando el actor no es un superadministrador activo. Quien
 * decide eso es la base, no este servicio.
 */
@Injectable()
export class AltaAdministradorService {
  constructor(private readonly repo: AltaAdministradorRepository) {}

  listar(actorId: string): Promise<AdministradorCreado[] | null> {
    return this.repo.listar(actorId);
  }

  async crear(
    actorId: string,
    datos: DatosAltaAdministrador,
  ): Promise<AdministradorCreado | null> {
    if (
      !datos ||
      typeof datos.nombre !== 'string' ||
      typeof datos.identificadorAcceso !== 'string' ||
      typeof datos.contrasena !== 'string'
    ) {
      throw new BadRequestException('Completa nombre, correo y contraseña del administrador.');
    }

    const nombre = datos.nombre.trim();
    const identificadorAcceso = datos.identificadorAcceso.trim().toLowerCase();

    if (nombre.length < 2 || nombre.length > 100) {
      throw new BadRequestException('El nombre debe tener entre 2 y 100 caracteres.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identificadorAcceso) || identificadorAcceso.length > 150) {
      throw new BadRequestException('Escribe un correo de acceso válido.');
    }
    // 72 bytes es el limite de bcrypt: mas alla, los caracteres sobrantes no
    // cuentan para nada y la contrasena seria mas corta de lo que aparenta.
    const bytes = Buffer.byteLength(datos.contrasena, 'utf8');
    if (bytes < 8 || bytes > 72) {
      throw new BadRequestException('La contraseña debe tener entre 8 y 72 bytes.');
    }

    const telefono = typeof datos.telefono === 'string' ? datos.telefono.trim() : '';
    if (telefono && !/^[0-9+\-\s()]{6,20}$/.test(telefono)) {
      throw new BadRequestException('El teléfono no tiene un formato válido.');
    }

    const correoContacto =
      typeof datos.correoContacto === 'string' ? datos.correoContacto.trim().toLowerCase() : '';
    if (correoContacto && (correoContacto.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoContacto))) {
      throw new BadRequestException('El correo de contacto no tiene un formato válido.');
    }

    const hashCredencial = await hash(datos.contrasena, 12);

    try {
      return await this.repo.crear(actorId, {
        nombre,
        identificadorAcceso,
        hashCredencial,
        telefono: telefono || null,
        correoContacto: correoContacto || null,
      });
    } catch (error) {
      // 23505 es la violacion de unicidad de identificador_acceso. Se traduce
      // aqui para no filtrar el detalle de la base al cliente.
      if (typeof error === 'object' && error !== null && 'code' in error
        && (error as { code: unknown }).code === '23505') {
        throw new ConflictException('Ya existe una cuenta con ese correo de acceso.');
      }
      throw error;
    }
  }
}
