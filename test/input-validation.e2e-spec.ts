import { randomUUID } from 'crypto';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('Entradas que antes daban 500 o se guardaban alteradas (e2e)', () => {
  let app: INestApplication<App>;
  let auth: string;
  let id: number;

  const server = () => app.getHttpServer();
  const base = {
    title: 'Validación',
    description: 'Descripción de prueba',
    deliveryDate: '2027-03-10T15:00:00Z',
  };
  const user = () => ({
    email: `entradas-${randomUUID()}@example.com`,
    password: randomUUID(),
    name: 'Prueba',
  });
  const create = (extra: object = {}) =>
    request(server())
      .post('/tasks')
      .set('Authorization', auth)
      .send({ ...base, ...extra });
  const list = async (query: string) => {
    const res = await request(server())
      .get(`/tasks?${query}`)
      .set('Authorization', auth)
      .expect(200);
    return (res.body as { data: { id: number }[] }).data.map((t) => t.id);
  };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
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
      .send(user())
      .expect(201);
    auth = `Bearer ${(res.body as { access_token: string }).access_token}`;
    id = ((await create({ tags: ['uno'] }).expect(201)).body as { id: number })
      .id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('registro: nombre largo 400 y correo repetido a la vez 409', async () => {
    await request(server())
      .post('/auth/register')
      .send({ ...user(), name: 'x'.repeat(256) })
      .expect(400);

    const same = user();
    const results = await Promise.all(
      [1, 2, 3].map(() => request(server()).post('/auth/register').send(same)),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it('rechaza fechas imposibles, etiquetas con coma y nulos', async () => {
    for (const extra of [
      { deliveryDate: '2027-02-30' },
      { deliveryDate: '2027-W03' },
      { tags: ['a,b'] },
      { tags: ['x'.repeat(51)] },
    ]) {
      await create(extra).expect(400);
    }
    for (const field of ['title', 'description', 'status', 'isPublic']) {
      await request(server())
        .put(`/tasks/${id}`)
        .set('Authorization', auth)
        .send({ [field]: null })
        .expect(400);
    }
  });

  it('parámetros mal formados responden 400', async () => {
    for (const path of [
      '/tasks/abc',
      '/tasks?page=0',
      '/tasks?limit=-5',
      '/tasks?limit=abc',
      '/tasks?orderDirection=up',
      '/tasks?startDate=ayer',
    ]) {
      await request(server()).get(path).set('Authorization', auth).expect(400);
    }
  });

  it('los filtros de fecha y etiquetas incluyen lo que se pide', async () => {
    expect(await list('startDate=2027-03-10&endDate=2027-03-10')).toContain(id);
    expect(await list('startDate=2027-03-11')).not.toContain(id);
    expect(await list('endDate=2027-03-09')).not.toContain(id);
    expect(await list('endDate=2027-03-10T15:00:00Z')).toContain(id);
    expect(await list('tags=otra,uno&orderDirection=asc')).toContain(id);
  });

  it('adjuntos: admite 5 MB con nombre largo y rechaza el vacío', async () => {
    const upload = (size: number, filename: string) =>
      request(server())
        .post(`/tasks/${id}/upload`)
        .set('Authorization', auth)
        .attach('file', Buffer.alloc(size, 'a'), {
          filename,
          contentType: 'application/pdf',
        });

    await upload(5 * 1024 * 1024, `${'ñ'.repeat(146)}.pdf`).expect(201);
    await upload(0, 'vacio.pdf').expect(400);
  });
});
