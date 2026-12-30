import { randomUUID } from 'crypto';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { INestApplication, Type } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuditService } from './../src/audit/audit.service';
import { AuditLog } from './../src/audit/entities/audit.entity';
import { User } from './../src/users/entities/user.entity';

describe('Autorización de auditoría (e2e)', () => {
  let app: INestApplication<App>;
  let repo: Repository<AuditLog>;
  let user: string;
  let admin: string;
  let logId: number;

  const call = (
    method: 'get' | 'post' | 'patch' | 'delete',
    url: string,
    token?: string,
  ) => {
    const req = request(app.getHttpServer())[method](url);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  beforeAll(async () => {
    // ConfigModule lee el entorno al importarse AppModule: definir antes.
    const adminId = randomUUID();
    process.env.ADMIN_USER_IDS = adminId;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { AppModule } = require('./../src/app.module') as {
      AppModule: Type;
    };
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    repo = app.get(getRepositoryToken(AuditLog));

    const run = Date.now();
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: `user-${run}@example.com`,
        password: randomUUID(),
        name: 'Prueba',
      })
      .expect(201);
    user = (res.body as { access_token: string }).access_token;

    await app.get<Repository<User>>(getRepositoryToken(User)).save({
      id: adminId,
      email: `admin-${run}@example.com`,
      password: randomUUID(),
      name: 'Admin',
    });
    admin = app.get(JwtService, { strict: false }).sign({ sub: adminId });

    logId = (await app.get(AuditService).logAction(adminId, 'TEST', 1)).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('usuario normal recibe 403 al leer', async () => {
    await call('get', '/audit', user).expect(403);
    await call('get', `/audit/${logId}`, user).expect(403);
  });

  it('sin token recibe 401', async () => {
    await call('get', '/audit').expect(401);
  });

  it('admin puede leer', async () => {
    await call('get', '/audit', admin).expect(200);
    await call('get', `/audit/${logId}`, admin).expect(200);
  });

  it('nadie puede crear, editar ni borrar por API', async () => {
    const before = await repo.find();
    for (const token of [user, admin]) {
      await call('post', '/audit', token).send({}).expect(404);
      await call('patch', `/audit/${logId}`, token)
        .send({ action: 'X' })
        .expect(404);
      await call('delete', `/audit/${logId}`, token).expect(404);
    }
    expect(await repo.find()).toEqual(before);
  });
});
