import { Readable } from 'stream';
import { ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../storage/storage.service';
import { Task } from './entities/task.entity';
import { TasksService } from './tasks.service';

describe('TasksService: permisos de escritura', () => {
  const OWNER = 'owner-id';
  const OTHER = 'other-id';

  const repo = {
    findOneBy: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const audit = { logAction: jest.fn() };
  const storage = { uploadFileStream: jest.fn(), deleteFile: jest.fn() };
  const service = new TasksService(
    repo as unknown as Repository<Task>,
    audit as unknown as AuditService,
    storage as unknown as StorageService,
  );

  const upload = (userId: string) =>
    service.uploadFileStream(
      1,
      Readable.from('x'),
      'a.pdf',
      'application/pdf',
      userId,
    );

  const givenTask = (isPublic: boolean) =>
    repo.findOneBy.mockResolvedValue({ id: 1, userId: OWNER, isPublic });

  beforeEach(() => {
    jest.resetAllMocks();
    storage.uploadFileStream.mockResolvedValue({
      url: 'u',
      key: 'k',
      filename: 'a.pdf',
    });
  });

  describe.each([true, false])('tarea con isPublic=%s', (isPublic) => {
    it.each([
      ['editar', () => service.update(1, { title: 'Otro' }, OTHER)],
      ['borrar', () => service.remove(1, OTHER)],
      ['adjuntar', () => upload(OTHER)],
    ])('un usuario ajeno no puede %s', async (_name, action) => {
      givenTask(isPublic);

      await expect(action()).rejects.toThrow(ForbiddenException);
      expect(repo.update).not.toHaveBeenCalled();
      expect(repo.delete).not.toHaveBeenCalled();
      expect(storage.uploadFileStream).not.toHaveBeenCalled();
      expect(audit.logAction).not.toHaveBeenCalled();
    });

    it('el propietario puede editar, adjuntar y borrar', async () => {
      givenTask(isPublic);

      await service.update(1, { title: 'Nuevo' }, OWNER);
      await upload(OWNER);
      await service.remove(1, OWNER);

      expect(repo.update).toHaveBeenCalledTimes(2);
      expect(storage.uploadFileStream).toHaveBeenCalledTimes(1);
      expect(repo.delete).toHaveBeenCalledWith(1);
    });
  });

  it('borra el adjunto anterior al reemplazarlo y al borrar la tarea', async () => {
    repo.findOneBy.mockResolvedValue({ id: 1, userId: OWNER, fileKey: 'old' });

    await upload(OWNER);
    expect(storage.deleteFile).toHaveBeenLastCalledWith('old');

    storage.deleteFile.mockRejectedValue(new Error('sin almacenamiento'));
    await expect(service.remove(1, OWNER)).resolves.toBeDefined();
    expect(storage.deleteFile).toHaveBeenCalledTimes(2);
  });

  it('la lectura no cambia: pública para todos, privada solo para el dueño', async () => {
    givenTask(true);
    await expect(service.findOne(1, OTHER)).resolves.toMatchObject({ id: 1 });

    givenTask(false);
    await expect(service.findOne(1, OTHER)).rejects.toThrow(ForbiddenException);
    await expect(service.findOne(1, OWNER)).resolves.toMatchObject({ id: 1 });
  });
});
