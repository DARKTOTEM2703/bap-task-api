import { existsSync } from 'fs';
import { DataSource } from 'typeorm';
import { databaseOptions } from './database.options';

// Usado por la CLI de TypeORM; las variables ya definidas tienen prioridad
if (existsSync('.env')) process.loadEnvFile('.env');

export default new DataSource(databaseOptions((key) => process.env[key]));
