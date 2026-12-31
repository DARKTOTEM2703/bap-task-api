import { BadRequestException } from '@nestjs/common';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

describe('TasksController: multipart incompleto', () => {
  const controller = new TasksController({} as TasksService);
  const parse = (body: string) =>
    controller['parseMultipartBuffer'](
      Buffer.from(body),
      'multipart/form-data; boundary=xx',
    );
  const part = (disposition: string, type: string) =>
    `--xx\r\nContent-Disposition: form-data; ${disposition}\r\nContent-Type: ${type}\r\n\r\nabc`;

  it.each([
    ['otro campo', part('name="x"; filename="a.pdf"', 'application/pdf')],
    ['tipo no permitido', part('name="file"; filename="a.txt"', 'text/plain')],
    [
      'extensión no permitida',
      part('name="file"; filename="a.x"', 'image/png'),
    ],
    ['válido', part('name="file"; filename="a.pdf"', 'application/pdf')],
    ['sin nombre', part('name="file"', 'application/octet-stream')],
  ])('responde 400 sin tumbar el proceso: %s', async (_name, body) => {
    await expect(parse(body)).rejects.toThrow(BadRequestException);
    // El error del stream se emite después del rechazo
    await new Promise((done) => setImmediate(done));
  });
});
