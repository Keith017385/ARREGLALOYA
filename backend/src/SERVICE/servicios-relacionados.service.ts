import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {ServiciosRelacionadosRepository} from '../CORE/servicios-relacionados';
import { SolicitudesRepository } from '../CORE/solicitudes';

const MAXIMO_RELACIONADOS = 3; //aqui define el máximo de servicios relacionados que se pueden mostrar

function identificador(valor: unknown): string {//valida que el valor sea un string que represente un número entero positivo y que no exceda el rango de un bigint de 64 bits
    if(typeof valor !== 'string' || !/^[1-9][0-9]{0,18}$/.test(valor) || BigInt(valor) > 9223372036854775807n) {
        throw new BadRequestException('Indica una solicitud válida');
    }
    return valor;
}

function numeroDeServicio(valor: unknown): number {//valida que el valor sea un string que represente un número entero positivo y que sea 1 o 2
    if(valor !== '1' && valor !== '2') {
        throw new BadRequestException('Indica el servicio 1 o el servicio 2 de la solicitud');
    }
    return Number(valor);
}

@Injectable()
export class ServiciosRelacionadosService {
    constructor(
        private readonly solicitudes: SolicitudesRepository,
        private readonly repositorio: ServiciosRelacionadosRepository,
    ) {}

async consultar (usuarioId: string, solicitudId: unknown, numero: unknown){

    // Se reutiliza el contrato que ya existía para comprobar el rol.

    if(!await this.solicitudes.esCliente(usuarioId)){
   
        throw new ForbiddenException('Se requiere una cuenta de cliente activa');
    }
    const relacionados = await this.repositorio.relacionados(
        usuarioId,
        identificador(solicitudId),
        numeroDeServicio(numero),
        MAXIMO_RELACIONADOS,
    );

    // null distingue "no es tuyo o no existe" de "existe pero no hay ninguno".

    if(!relacionados){
        throw new NotFoundException('No encontramos ese servicio en tus solicitudes');
    }
    
    return relacionados;

}
}