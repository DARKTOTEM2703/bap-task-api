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

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('sube un archivo y queda íntegro en el bucket', async () => {
    const server = app.getHttpServer();
    const register = await request(server)
      .post('/auth/register')
      .send({
        email: `minio-${Date.now()}@example.com`,
        password: randomUUID(),
        name: 'Prueba',
      })
      .expect(201);
    const auth = `Bearer ${(register.body as { access_token: string }).access_token}`;

    const task = await request(server)
      .post('/tasks')
      .set('Authorization', auth)
      .send({
        title: 'Adjunto',
        description: 'Tarea para probar el adjunto',
        deliveryDate: '2027-01-15T12:00:00Z',
      })
      .expect(201);
    const { id } = task.body as { id: number };

    const content = Buffer.from(`%PDF-1.4 ${randomUUID()}`);
    const upload = await request(server)
      .post(`/tasks/${id}/upload`)
      .set('Authorization', auth)
      .attach('file', content, {
        filename: 'prueba.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    const config = app.get(ConfigService);
    const bucket = config.getOrThrow<string>('MINIO_BUCKET');
    const { url } = (upload.body as { file: { url: string } }).file;
    const s3 = new S3Client({
      region: 'us-east-1',
      endpoint: config.getOrThrow<string>('MINIO_ENDPOINT'),
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.getOrThrow<string>('MINIO_ACCESS_KEY'),
        secretAccessKey: config.getOrThrow<string>('MINIO_SECRET_KEY'),
      },
    });
    const stored = await s3.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: url.split(`/${bucket}/`)[1],
      }),
    );
    expect(await stored.Body?.transformToString()).toBe(content.toString());
    s3.destroy();

    // El bucket es privado: la URL sin firma no entrega el archivo
    expect((await fetch(url)).status).toBe(403);
  });
});
