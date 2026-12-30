import { randomUUID } from 'crypto';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('Longitudes que admite la API (e2e)', () => {
  let app: INestApplication<App>;
  let auth: string;

  const server = () => app.getHttpServer();
  const base = {
    title: 'Longitudes',
    description: 'Descripción de prueba',
    deliveryDate: '2027-01-15T12:00:00Z',
  };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    // La misma validación que main.ts
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    const res = await request(server())
      .post('/auth/register')
      .send({
        email: `limites-${randomUUID()}@example.com`,
        password: randomUUID(),
        name: 'Prueba',
      })
      .expect(201);
    auth = `Bearer ${(res.body as { access_token: string }).access_token}`;
  });

  afterAll(async () => {
    await app.close();
  });

  it('guarda completos 2000 caracteres de descripción y 1000 de comentarios', async () => {
    const description = 'ñ'.repeat(2000);
    const comments = 'é'.repeat(1000);
    const created = await request(server())
      .post('/tasks')
      .set('Authorization', auth)
      .send({ ...base, description, comments })
      .expect(201);

    const { id } = created.body as { id: number };
    const read = await request(server())
      .get(`/tasks/${id}`)
      .set('Authorization', auth)
      .expect(200);
    expect(read.body).toMatchObject({ description, comments });

    await request(server())
      .put(`/tasks/${id}`)
      .set('Authorization', auth)
      .send({ description: 'x'.repeat(2000), comments: 'y'.repeat(1000) })
      .expect(200);
  });

  it('rechaza con 400 lo que pasa del límite', async () => {
    for (const extra of [
      { description: 'a'.repeat(2001) },
      { comments: 'a'.repeat(1001) },
    ]) {
      await request(server())
        .post('/tasks')
        .set('Authorization', auth)
        .send({ ...base, ...extra })
        .expect(400);
    }
  });
});
