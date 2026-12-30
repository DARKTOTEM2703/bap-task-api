import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './entities/audit.entity';

/**
 * Servicio de Auditoría
 *
 * Gestiona operaciones de registro de auditoría para cumplimiento normativo y propósitos forenses.
 * Solo permite consultar registros y añadir nuevos desde el propio sistema (logAction).
 */
@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepository: Repository<AuditLog>,
  ) {}

  async findAll() {
    return this.auditRepository.find();
  }

  async findOne(id: number) {
    return this.auditRepository.findOneBy({ id });
  }

  /**
   * logAction - Registra una acción en el registro de auditoría
   *
   * Centraliza el registro de auditoría para todas las mutaciones de tareas (CREAR, ACTUALIZAR, ELIMINAR) para mantener
   * un registro inmutable de eventos del sistema para cumplimiento normativo, depuración y análisis forense.
   *
   * @param userId - Identificador del usuario que realiza la acción (extraído del encabezado x-user-id)
   * @param action - Tipo de acción realizada (CREATE_TASK, UPDATE_TASK, DELETE_TASK, etc.)
   * @param taskId - ID de la tarea afectada por esta acción
   * @param details - Objeto opcional que contiene información contextual sobre la carga útil de la acción
   *                  (serializado automáticamente a JSON por la tabla audit_logs)
   */
  async logAction(
    userId: string,
    action: string,
    taskId: number,
    details?: Record<string, unknown>,
  ) {
    const log = this.auditRepository.create({
      userId,
      action,
      taskId,
      details: details ?? undefined,
    });

    return await this.auditRepository.save(log);
  }
}
