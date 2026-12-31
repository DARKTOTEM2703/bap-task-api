# Task API (NestJS)

API REST de gestión de tareas con autenticación JWT, tareas públicas o privadas, archivos adjuntos en almacenamiento compatible con S3 y registro de auditoría.

> **Estado: proyecto técnico, no desplegado.** Nació como ejercicio de evaluación técnica y después se corrigieron autorización de la auditoría, configuración y esquema.

## Problema que aborda

Un backend pequeño donde importan las bases: quién puede ver cada recurso, qué queda registrado, qué archivos se aceptan y que un despliegue mal configurado no arranque.

## Funcionalidades

| Funcionalidad | Estado |
|---|---|
| Registro e inicio de sesión (contraseñas con bcrypt, JWT) | Implementado |
| CRUD de tareas, paginación, filtros y orden con lista permitida | Implementado |
| Adjuntos PDF/PNG/JPG de hasta 5 MB a MinIO, con descarga autenticada | Implementado |
| Auditoría de cambios, de solo lectura y solo para administradores | Implementado |
| Migraciones de esquema (sin `synchronize`) | Implementado |
| Swagger en `/api` (fuera de producción) | Implementado |
| Roles | No existen; los administradores son una lista de IDs |

## Arquitectura

```mermaid
flowchart LR
  C[Cliente] --> A[auth: JWT]
  C --> G[JwtAuthGuard] --> T[tasks]
  G --> AG[AdminGuard] --> AU[audit: solo lectura]
  T --> S[storage] --> M[(MinIO / S3)]
  T --> AU
  A --> DB[(MySQL)]
  T --> DB
  AU --> DB
```

```
src/auth, users     identidad
src/tasks           tareas y carga de archivos
src/audit           registro y consulta
src/storage         cliente S3
src/config          validación de variables de entorno
src/database        opciones y migraciones
test                pruebas e2e
```

## Stack

TypeScript, NestJS, TypeORM, MySQL 8, MinIO, Jest, Docker Compose.

## Instalación y ejecución

Requisitos: Node.js, npm y Docker.

```bash
git clone https://github.com/DARKTOTEM2703/bap-task-api.git && cd bap-task-api
npm install
cp .env.example .env      # completa los valores; agrega las variables de abajo
docker compose up -d
npm run migration:run
npm run start:dev         # http://localhost:3000
```

`./start-all.sh` hace los mismos pasos si `.env` ya existe.

## Configuración

`.env.example` cubre la aplicación. Para Docker Compose agrega además:

```env
MYSQL_ROOT_PASSWORD=
MYSQL_DATABASE=
MYSQL_USER=
MYSQL_PASSWORD=
MINIO_ROOT_USER=
MINIO_ROOT_PASSWORD=
```

Deben coincidir con `DB_*` y `MINIO_*`. MySQL 8 exige un canal cifrado para el primer inicio de sesión: en producción usa `DB_SSL=true` (y `DB_SSL_CA` si el certificado no es de una autoridad pública); `DB_ALLOW_PUBLIC_KEY_RETRIEVAL=true` es solo para el MySQL local. Con `NODE_ENV=production` la app rechaza secretos cortos o de ejemplo, el usuario `root` y `*` como origen CORS.

## Endpoints

| Método y ruta | Acceso |
|---|---|
| `POST /auth/register`, `POST /auth/login` | Público |
| `POST /tasks`, `GET /tasks`, `GET /tasks/:id` | Autenticado; privadas solo para su dueño |
| `GET /tasks/:id/file` | Descarga del adjunto; mismos permisos que leer la tarea |
| `PUT /tasks/:id`, `DELETE /tasks/:id`, `POST /tasks/:id/upload` | Solo el dueño de la tarea, también si es pública |
| `GET /audit`, `GET /audit/:id` | Solo IDs en `ADMIN_USER_IDS` |

## Pruebas

```bash
npm test              # unitarias
npm run test:e2e      # requiere MySQL y MinIO con .env configurado
```

Verificación del 30-dic-2026 (local): compilación y lint sin errores; unitarias **33/33**; e2e **17/17** con MySQL 8 y MinIO desechables.

El workflow `CI` corre lint, compilación, unitarias, migraciones, comprobación de esquema y e2e en cada PR y en `main`.

MinIO ya no publica imágenes oficiales descargables; `docker-compose.yml` usa la de Chainguard fijada por digest.

## Seguridad y decisiones técnicas

- **Límite de peticiones:** 10 por minuto por IP en registro e inicio de sesión, 20 en la carga de archivos.
- **Fallar al arrancar:** Joi valida el entorno sin incluir secretos en los mensajes de error.
- **Archivos:** límite de tamaño en `Content-Length` y durante la recepción, validación de tipo declarado y bucket privado: solo se descargan a través de la API.
- **Escritura solo del dueño:** hacer pública una tarea abre la lectura, no la edición, el borrado ni los adjuntos.
- **Auditoría sin escritura por API:** los registros solo los crea el propio sistema.
- **Migraciones explícitas** en lugar de sincronización automática.

## Limitaciones conocidas

- El tipo de archivo se valida por lo que declara el cliente, no por su contenido.
- No hay cuota de almacenamiento por usuario.
- El límite de intentos es por IP y en memoria: detrás de un proxy o con varias instancias hay que configurarlo aparte.
- El registro indica si un correo ya existe (409).
- Sin cabeceras con `helmet`.
- La auditoría se devuelve sin paginar.
- El repositorio no escanea secretos en CI; `ggshield` corre en el hook local de pre-commit.

## Uso de IA

Salvo las últimas correcciones, el historial no registra coautoría de agentes de IA.

## English summary

NestJS task API with JWT auth, owner-based access, S3-compatible attachments with authenticated download, admin-only read-only audit log, validated configuration and explicit migrations. Public tasks are readable by any authenticated user but writable only by their owner. Not deployed.
