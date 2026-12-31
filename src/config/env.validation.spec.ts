import { randomBytes } from 'crypto';
import { envSchema } from './env.validation';

const random = () => randomBytes(32).toString('hex');

const production = (): Record<string, string | undefined> => ({
  NODE_ENV: 'production',
  ALLOWED_ORIGINS: 'https://app.invalid',
  DB_HOST: 'db',
  DB_USER: 'tasks_app',
  DB_PASS: random(),
  DB_NAME: 'tasks',
  JWT_SECRET: random(),
  MINIO_ENDPOINT: 'http://minio:9000',
  MINIO_ACCESS_KEY: random(),
  MINIO_SECRET_KEY: random(),
  MINIO_BUCKET: 'tasks',
});

const errorFor = (env: Record<string, string | undefined>) =>
  envSchema.validate(env).error?.details[0].context?.key;

describe('Validación de variables de entorno', () => {
  it('acepta una configuración completa de producción', () => {
    const { error, value } = envSchema.validate(production()) as {
      error?: Error;
      value: { PORT: number };
    };
    expect(error).toBeUndefined();
    expect(value.PORT).toBe(3000);
  });

  it.each([
    'NODE_ENV',
    'ALLOWED_ORIGINS',
    'DB_PASS',
    'JWT_SECRET',
    'MINIO_SECRET_KEY',
  ])('no arranca sin %s', (key) => {
    expect(errorFor({ ...production(), [key]: undefined })).toBe(key);
  });

  it.each([
    ['ALLOWED_ORIGINS', '*'],
    ['DB_USER', 'root'],
    ['DB_ALLOW_PUBLIC_KEY_RETRIEVAL', 'true'],
    ['DB_PASS', 'your_database_password'],
    ['DB_PASS', 'corta'],
    ['JWT_SECRET', 'your_jwt_secret_key_minimum_32_characters_long'],
    ['MINIO_ACCESS_KEY', 'minioadmin'],
    ['MINIO_SECRET_KEY', 'minioadmin'],
  ])('rechaza en producción %s inseguro', (key, value) => {
    expect(errorFor({ ...production(), [key]: value })).toBe(key);
  });

  it('no escribe el secreto rechazado en el mensaje de error', () => {
    const value = `change-me-${random()}`;
    const { error } = envSchema.validate({
      ...production(),
      DB_PASS: value,
    });
    expect(error?.message).toContain('DB_PASS');
    expect(error?.message).not.toContain(value);
  });

  it('rechaza el JWT_SECRET de ejemplo también en desarrollo', () => {
    expect(
      errorFor({
        ...production(),
        NODE_ENV: 'development',
        JWT_SECRET: 'your_jwt_secret_key_minimum_32_characters_long',
      }),
    ).toBe('JWT_SECRET');
  });

  it('en desarrollo usa el origen CORS local', () => {
    const { value } = envSchema.validate({
      ...production(),
      NODE_ENV: 'development',
      ALLOWED_ORIGINS: undefined,
    }) as { value: { ALLOWED_ORIGINS: string } };
    expect(value.ALLOWED_ORIGINS).toBe('http://localhost:3000');
  });
});
