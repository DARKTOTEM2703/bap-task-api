import * as Joi from 'joi';

// Valores de ejemplo o de fábrica que nunca deben llegar a producción
const INSECURE = /^your_|change[-_]?me|minioadmin|password|example/i;

/**
 * Secreto obligatorio. En producción exige longitud mínima y rechaza
 * valores de ejemplo.
 */
const secret = (productionMin: number) =>
  Joi.string()
    .required()
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string()
        .min(productionMin)
        .pattern(INSECURE, { invert: true, name: 'ejemplo' })
        // El mensaje por defecto de Joi incluye el valor: nunca en secretos
        .messages({
          'string.pattern.invert.name':
            '{{#label}} usa un valor de ejemplo o de fábrica',
        }),
    });

export const envSchema = Joi.object({
  // Sin valor por defecto: un despliegue mal configurado no debe arrancar
  NODE_ENV: Joi.string().valid('development', 'production', 'test').required(),
  PORT: Joi.number().port().default(3000),
  ALLOWED_ORIGINS: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.string()
      .pattern(/\*/, { invert: true, name: 'comodín' })
      .required(),
    otherwise: Joi.string().default('http://localhost:3000'),
  }),
  DB_HOST: Joi.string().required(),
  DB_PORT: Joi.number().port().default(3306),
  DB_USER: Joi.string()
    .required()
    .when('NODE_ENV', { is: 'production', then: Joi.string().invalid('root') }),
  DB_PASS: secret(12),
  DB_NAME: Joi.string().required(),
  DB_SSL: Joi.boolean().default(false),
  DB_SSL_CA: Joi.string().allow('').default(''),
  // Sin TLS permite que un intermediario suplante la llave del servidor
  DB_ALLOW_PUBLIC_KEY_RETRIEVAL: Joi.boolean()
    .default(false)
    .when('NODE_ENV', { is: 'production', then: Joi.valid(false) }),
  // Firma las sesiones: el valor de ejemplo no se admite en ningún entorno
  JWT_SECRET: Joi.string()
    .required()
    .min(32)
    .pattern(INSECURE, { invert: true, name: 'ejemplo' })
    .messages({
      'string.pattern.invert.name':
        '{{#label}} usa un valor de ejemplo o de fábrica',
    }),
  ADMIN_USER_IDS: Joi.string().allow('').default(''),
  MINIO_ENDPOINT: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),
  MINIO_ACCESS_KEY: secret(8),
  MINIO_SECRET_KEY: secret(16),
  MINIO_BUCKET: Joi.string().required(),
});
