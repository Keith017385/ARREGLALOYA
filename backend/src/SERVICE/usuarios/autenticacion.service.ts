import { Injectable, UnauthorizedException } from '@nestjs/common';
import { compare, hashSync } from 'bcryptjs';

import { UsuariosRepository } from '../../CORE/usuarios/usuarios.repository';
import { LimiteIntentosSesion } from './limite-intentos';

const CREDENCIALES_INVALIDAS = 'Credenciales inválidas';
const ESTADOS_CON_ACCESO = ['activo', 'suspendido_voluntario'];
// Hash de referencia: si la cuenta no existe se compara igual contra él,
// para que el tiempo de respuesta no revele qué identificadores existen.
const HASH_REFERENCIA = hashSync('cuenta-inexistente', 12);

@Injectable()
export class AutenticacionService {
  // 5 fallos por cuenta o 20 por dirección IP bloquean 15 minutos.
  private readonly limiteCuenta = new LimiteIntentosSesion(5);
  private readonly limiteIp = new LimiteIntentosSesion(20);

  constructor(private readonly repository: UsuariosRepository) {}

  async iniciarSesion(
    identificador: unknown,
    password: unknown,
    ip = 'desconocida',
  ): Promise<{ usuarioId: string }> {
    if (typeof identificador !== 'string'
        || typeof password !== 'string'
        || identificador.trim() === ''
        || !password
        || Buffer.byteLength(password, 'utf8') > 72) {
      throw new UnauthorizedException(CREDENCIALES_INVALIDAS);
    }

    const identificadorNormalizado = identificador.trim().toLowerCase();
    const cuentaClave = [identificadorNormalizado];
    const ipClave = [ip];
    this.limiteCuenta.comprobar(cuentaClave);
    this.limiteIp.comprobar(ipClave);

    const cuenta = await this.repository.buscarCuenta(identificadorNormalizado);
    const esValido = await compare(password, cuenta?.hashCredencial ?? HASH_REFERENCIA);
    const usuario = cuenta && esValido ? await this.repository.buscarUsuario(cuenta.usuarioId) : null;

    if (!usuario || !ESTADOS_CON_ACCESO.includes(usuario.estado)) {
      this.limiteCuenta.registrarFallo(cuentaClave);
      this.limiteIp.registrarFallo(ipClave);
      throw new UnauthorizedException(CREDENCIALES_INVALIDAS);
    }

    this.limiteCuenta.registrarExito(cuentaClave);
    return { usuarioId: usuario.usuarioId };
  }
}
