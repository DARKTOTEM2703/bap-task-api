import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  Logger,
  InternalServerErrorException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Brackets } from 'typeorm';
import { Readable } from 'stream';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { Task } from './entities/task.entity';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../storage/storage.service';

/** Con hora se envía como Date para que MySQL compare en su misma zona */
const toQueryDate = (value: string): string | Date =>
  value.length === 10 ? value : new Date(value);

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);
  constructor(
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    private readonly auditService: AuditService,
    private readonly storageService: StorageService,
  ) {}

  async create(createTaskDto: CreateTaskDto, userId: string) {
    try {
      const task = this.tasksRepository.create({
        ...createTaskDto,
        userId,
      });

      const savedTask = await this.tasksRepository.save(task);
      this.logger.log(
        `Tarea creada exitosamente: ${savedTask.id} por usuario ${userId}`,
      );

      // Registra el evento de creación de tarea con los datos proporcionados para cumplimiento de auditoría
      await this.auditService.logAction(
        userId,
        'CREATE_TASK',
        savedTask.id,
        createTaskDto as unknown as Record<string, unknown>,
      );

      return savedTask;
    } catch (error) {
      this.logger.error(
        `Error al crear tarea para usuario ${userId}: ${error instanceof Error ? error.message : 'Error desconocido'}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }
  }

  async findAll(
    userId: string,
    page = 1,
    limit = 10,
    status?: string,
    startDate?: string,
    endDate?: string,
    responsible?: string,
    tags?: string,
    orderBy = 'createdAt',
    orderDirection: 'ASC' | 'DESC' = 'DESC',
  ) {
    const skip = (page - 1) * limit;

    const queryBuilder = this.tasksRepository.createQueryBuilder('task').where(
      new Brackets((qb) => {
        qb.where('task.userId = :userId', { userId }).orWhere(
          'task.isPublic = :isPublic',
          { isPublic: true },
        );
      }),
    );

    // Aplicar filtros
    if (status) {
      queryBuilder.andWhere('task.status = :status', { status });
    }

    // Cada extremo filtra por sí solo; una fecha sin hora incluye todo el día
    if (startDate) {
      queryBuilder.andWhere('task.deliveryDate >= :startDate', {
        startDate: toQueryDate(startDate),
      });
    }
    if (endDate) {
      queryBuilder.andWhere(
        endDate.length === 10
          ? 'task.deliveryDate < DATE_ADD(:endDate, INTERVAL 1 DAY)'
          : 'task.deliveryDate <= :endDate',
        { endDate: toQueryDate(endDate) },
      );
    }

    if (responsible) {
      queryBuilder.andWhere('task.responsible = :responsible', { responsible });
    }

    if (tags) {
      // Coincide con cualquiera de las etiquetas pedidas
      const wanted = String(tags)
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean);
      if (wanted.length) {
        queryBuilder.andWhere(
          new Brackets((qb) => {
            wanted.forEach((tag, index) =>
              qb.orWhere(`FIND_IN_SET(:tag${index}, task.tags)`, {
                [`tag${index}`]: tag,
              }),
            );
          }),
        );
      }
    }

    // Aplicar ordenamiento
    const validOrderFields = [
      'createdAt',
      'deliveryDate',
      'status',
      'title',
      'updatedAt',
    ];
    const safeOrderBy = validOrderFields.includes(orderBy)
      ? orderBy
      : 'createdAt';
    queryBuilder.orderBy(`task.${safeOrderBy}`, orderDirection);

    const [data, total] = await queryBuilder
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      filters: { status, startDate, endDate, responsible, tags },
      sorting: { orderBy: safeOrderBy, orderDirection },
    };
  }

  async findOne(id: number, userId?: string) {
    const task = await this.tasksRepository.findOneBy({ id });
    if (!task) throw new NotFoundException(`Task #${id} not found`);

    // Validar acceso
    if (!task.isPublic && userId && task.userId !== userId) {
      throw new ForbiddenException('No tienes permiso para ver esta tarea');
    }

    return task;
  }

  /**
   * Adjunto de una tarea, con los mismos permisos que leerla: el dueño o,
   * si es pública, cualquier usuario autenticado.
   */
  async getFile(id: number, userId: string) {
    const task = await this.findOne(id, userId);
    if (!task.fileKey) {
      throw new NotFoundException(`Task #${id} has no attachment`);
    }
    const file = await this.storageService.downloadFile(task.fileKey);
    return { ...file, filename: task.fileName ?? 'adjunto' };
  }

  /**
   * Escritura (editar, borrar, adjuntar): solo el propietario, también en
   * tareas públicas. `isPublic` abre únicamente la lectura.
   */
  private async findOwned(id: number, userId: string) {
    const task = await this.findOne(id);
    if (task.userId !== userId) {
      throw new ForbiddenException('Solo puedes modificar tus propias tareas');
    }
    return task;
  }

  async assertOwner(id: number, userId: string): Promise<void> {
    await this.findOwned(id, userId);
  }

  /**
   * Borra un adjunto que ya no usa ninguna tarea. Un fallo del almacenamiento
   * no revierte la operación principal: StorageService lo registra.
   */
  private async discardFile(fileKey?: string | null): Promise<void> {
    if (!fileKey) return;
    try {
      await this.storageService.deleteFile(fileKey);
    } catch {
      this.logger.warn(`Objeto huérfano en el almacenamiento: ${fileKey}`);
    }
  }

  async update(id: number, updateTaskDto: UpdateTaskDto, userId: string) {
    await this.findOwned(id, userId);

    await this.tasksRepository.update(id, updateTaskDto);

    // Registra la operación de actualización en el registro de auditoría
    await this.auditService.logAction(
      userId,
      'UPDATE_TASK',
      id,
      updateTaskDto as unknown as Record<string, unknown>,
    );

    return await this.findOne(id);
  }

  async remove(id: number, userId: string) {
    const task = await this.findOwned(id, userId);

    await this.tasksRepository.delete(id);
    await this.discardFile(task.fileKey);

    // Registra el evento de eliminación con metadatos relevantes de la tarea
    await this.auditService.logAction(userId, 'DELETE_TASK', id, {
      title: task.title,
    });

    return { message: 'Tarea eliminada exitosamente' };
  }

  /**
   * Carga un archivo adjunto a una tarea
   * @deprecated Use uploadFileStream() instead
   * @param id - ID de la tarea
   * @param file - Archivo a cargar
   * @param userId - ID del usuario que carga el archivo
   * @returns Objeto con URL del archivo y metadatos
   */
  async uploadFile(
    id: number,
    file: Buffer,
    userId: string,
  ): Promise<{
    success: boolean;
    message: string;
    file: { url: string; filename: string; size: number; mimetype: string };
  }> {
    await this.findOwned(id, userId);

    // Este método no se usa directamente. Usar uploadFileStream() en su lugar
    throw new BadRequestException(
      'Use POST /tasks/:id/upload endpoint with multipart/form-data instead',
    );
  }

  /**
   * Carga un archivo desde un stream directo a MinIO
   * Más eficiente que uploadFile - sin buffer intermedio
   * @param id - ID de la tarea
   * @param stream - Stream del archivo
   * @param filename - Nombre original del archivo
   * @param mimetype - Tipo MIME del archivo
   * @param userId - ID del usuario que carga el archivo
   */
  async uploadFileStream(
    id: number,
    stream: Readable,
    filename: string,
    mimetype: string,
    userId: string,
  ): Promise<{
    url: string;
    filename: string;
  }> {
    const task = await this.findOwned(id, userId);

    try {
      // Subir stream directamente a MinIO
      const fileData = await this.storageService.uploadFileStream(
        stream,
        filename,
        mimetype,
        id,
      );

      // El bucket es privado: se publica la ruta autenticada de descarga
      const url = `/tasks/${id}/file`;

      // Actualizar tarea con datos del archivo
      await this.tasksRepository.update(id, {
        fileUrl: url,
        fileName: filename,
        fileKey: fileData.key,
      });

      if (task.fileKey !== fileData.key) {
        await this.discardFile(task.fileKey);
      }

      // Registrar en auditoría
      await this.auditService.logAction(userId, 'UPLOAD_FILE', id, {
        filename,
        url,
      });

      return { url, filename };
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(
        `Error al cargar archivo stream para task ${id} por usuario ${userId}: ${msg}`,
        error instanceof Error ? error.stack : undefined,
      );

      if (error instanceof BadRequestException) {
        throw error;
      }
      if (error instanceof InternalServerErrorException) {
        throw error;
      }

      throw new InternalServerErrorException(`Error al cargar archivo: ${msg}`);
    }
  }
}
