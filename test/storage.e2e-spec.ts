import { randomUUID } from 'crypto';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('Adjuntos en MinIO (e2e)', () => {
  let app: INestApplication<App>;
  let owner: string;
  let other: string;

  const server = () => app.getHttpServer();
  const register = async (name: string) => {
    const res = await request(server())
      .post('/auth/register')
      .send({
        email: `${name}-${randomUUID()}@example.com`,
        password: randomUUID(),
        name,
      })
      .expect(201);
    return `Bearer ${(res.body as { access_token: string }).access_token}`;
  };
  const createTask = async (isPublic = false) => {
    const res = await request(server())
      .post('/tasks')
      .set('Authorization', owner)
      .send({
        title: 'Adjunto',
        description: 'Tarea para probar el adjunto',
        deliveryDate: '2027-01-15T12:00:00Z',
        isPublic,
      })
      .expect(201);
    return (res.body as { id: number }).id;
  };
  const upload = (id: number, content: Buffer, filename: string) =>
    request(server())
      .post(`/tasks/${id}/upload`)
      .set('Authorization', owner)
      .attach('file', content, { filename, contentType: 'application/pdf' });
  const download = (id: number, auth: string) =>
    request(server())
      .get(`/tasks/${id}/file`)
      .set('Authorization', auth)
      .responseType('blob');
  const pdf = () => Buffer.from(`%PDF-1.4 ${randomUUID()}`);

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    owner = await register('duena');
    other = await register('ajeno');
  });

  afterAll(async () => {
    await app.close();
  });

  it('sube un archivo, queda íntegro y el bucket sigue privado', async () => {
    const id = await createTask();
    const content = pdf();
    const res = await upload(id, content, 'prueba.pdf').expect(201);
    expect((res.body as { file: { url: string } }).file.url).toBe(
      `/tasks/${id}/file`,
    );

    const task = await request(server())
      .get(`/tasks/${id}`)
      .set('Authorization', owner)
      .expect(200);
    const { fileKey } = task.body as { fileKey: string };

    const config = app.get(ConfigService);
    const bucket = config.getOrThrow<string>('MINIO_BUCKET');
    const endpoint = config.getOrThrow<string>('MINIO_ENDPOINT');
    const s3 = new S3Client({
      region: 'us-east-1',
      endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.getOrThrow<string>('MINIO_ACCESS_KEY'),
        secretAccessKey: config.getOrThrow<string>('MINIO_SECRET_KEY'),
      },
    });
    const stored = await s3.send(
      new GetObjectCommand({ Bucket: bucket, Key: fileKey }),
    );
    expect(await stored.Body?.transformToString()).toBe(content.toString());
    s3.destroy();

    // El bucket es privado: la URL sin firma no entrega el archivo
    expect((await fetch(`${endpoint}/${bucket}/${fileKey}`)).status).toBe(403);
  });

  it('la dueña descarga lo que subió, también con acentos en el nombre', async () => {
    const id = await createTask();
    const content = pdf();
    await upload(id, content, 'información "final".pdf').expect(201);

    const res = await download(id, owner).expect(200);
    expect(res.body).toEqual(content);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-disposition']).toMatch(/^attachment; /);
    expect(res.headers['content-disposition']).toContain(
      "filename*=UTF-8''informaci%C3%B3n",
    );
  });

  it('respeta la privacidad de la tarea al descargar', async () => {
    const privada = await createTask(false);
    const publica = await createTask(true);
    await upload(privada, pdf(), 'a.pdf').expect(201);
    await upload(publica, pdf(), 'b.pdf').expect(201);

    await download(privada, other).expect(403);
    await download(publica, other).expect(200);
    await request(server()).get(`/tasks/${publica}/file`).expect(401);
  });

  it('responde 404 sin adjunto o sin tarea, y 400 con nombres larguísimos', async () => {
    const id = await createTask();
    await download(id, owner).expect(404);
    await download(999999999, owner).expect(404);
    await upload(id, pdf(), `${'a'.repeat(200)}.pdf`).expect(400);
  });
});
