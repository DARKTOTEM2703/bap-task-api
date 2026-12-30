import { randomUUID } from 'crypto';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('Permisos sobre tareas públicas ajenas (e2e)', () => {
  let app: INestApplication<App>;
  let owner: string;
  let other: string;
  let taskId: number;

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

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();

    owner = await register('duena');
    other = await register('ajeno');
    const task = await request(server())
      .post('/tasks')
      .set('Authorization', owner)
      .send({
        title: 'Pública',
        description: 'Tarea pública de otra persona',
        deliveryDate: '2027-01-15T12:00:00Z',
        isPublic: true,
      })
      .expect(201);
    taskId = (task.body as { id: number }).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('otro usuario puede leerla', async () => {
    await request(server())
      .get(`/tasks/${taskId}`)
      .set('Authorization', other)
      .expect(200);
  });

  it('otro usuario no puede editarla, adjuntar ni borrarla', async () => {
    await request(server())
      .put(`/tasks/${taskId}`)
      .set('Authorization', other)
      .send({ title: 'Secuestrada' })
      .expect(403);
    await request(server())
      .post(`/tasks/${taskId}/upload`)
      .set('Authorization', other)
      .attach('file', Buffer.from('%PDF-1.4'), {
        filename: 'x.pdf',
        contentType: 'application/pdf',
      })
      .expect(403);
    await request(server())
      .delete(`/tasks/${taskId}`)
      .set('Authorization', other)
      .expect(403);

    const res = await request(server())
      .get(`/tasks/${taskId}`)
      .set('Authorization', owner)
      .expect(200);
    expect(res.body).toMatchObject({ title: 'Pública', fileUrl: null });
  });

  it('la dueña puede editarla y borrarla', async () => {
    await request(server())
      .put(`/tasks/${taskId}`)
      .set('Authorization', owner)
      .send({ title: 'Editada' })
      .expect(200);
    await request(server())
      .delete(`/tasks/${taskId}`)
      .set('Authorization', owner)
      .expect(200);
  });
});
