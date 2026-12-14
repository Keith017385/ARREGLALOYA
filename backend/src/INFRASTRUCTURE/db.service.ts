import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';

/**
 * Una instancia de Pool compartida por toda la aplicacion.
 * max es el limite de conexiones reutilizables, NO el numero de bases de datos.
 * Se queda por debajo del limite del rol (ALTER ROLE ... CONNECTION LIMIT): el
 * panel de administracion pide una docena de endpoints a la vez, y si el pool
 * agota los huecos del rol, pgAdmin o una consola psql dejan a alguna peticion
 * sin conexion y PostgreSQL responde "demasiadas conexiones". PGPOOLMAX lo sube
 * donde el rol permita mas, como en el servidor desplegado.
 * pg obtiene PGHOST, PGPORT, PGDATABASE, PGUSER y PGPASSWORD del entorno.
 */
@Injectable()
export class DbService implements OnModuleDestroy {
  private readonly logger = new Logger(DbService.name);

  readonly pool = new Pool({
    max: Number(process.env.PGPOOLMAX) || 3,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
    statement_timeout: 5000,
  });

  constructor() {
    this.pool.on('error', (error: Error) => {
      this.logger.error('Conexion inactiva con PostgreSQL perdida.', error.stack);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
