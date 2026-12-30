import { MysqlConnectionOptions } from 'typeorm/driver/mysql/MysqlConnectionOptions';
import { AuditLog } from '../audit/entities/audit.entity';
import { Task } from '../tasks/entities/task.entity';
import { User } from '../users/entities/user.entity';
import { InitialSchema1798588800000 } from './migrations/1798588800000-InitialSchema';
import { TaskTextLengths1798650000000 } from './migrations/1798650000000-TaskTextLengths';

/**
 * Opciones compartidas por la aplicación y la CLI de migraciones.
 * El esquema solo cambia mediante migraciones: nunca con synchronize.
 */
export const databaseOptions = (
  env: (key: string) => string | undefined,
): MysqlConnectionOptions => ({
  type: 'mysql',
  host: env('DB_HOST'),
  port: Number(env('DB_PORT') ?? 3306),
  username: env('DB_USER'),
  password: env('DB_PASS'),
  database: env('DB_NAME'),
  // MySQL 8 pide un canal cifrado para el primer inicio de sesión
  ssl:
    String(env('DB_SSL')) === 'true'
      ? { rejectUnauthorized: true, ca: env('DB_SSL_CA') || undefined }
      : undefined,
  extra: {
    // Solo para el MySQL local o de CI sin TLS; prohibido en producción
    allowPublicKeyRetrieval:
      String(env('DB_ALLOW_PUBLIC_KEY_RETRIEVAL')) === 'true',
  },
  entities: [Task, AuditLog, User],
  migrations: [InitialSchema1798588800000, TaskTextLengths1798650000000],
  synchronize: false,
});
