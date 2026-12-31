import {
  Controller,
  Get,
  Param,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiParam,
} from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from './admin.guard';

/**
 * Controlador de Auditoría
 *
 * Solo lectura y solo para administradores. Los registros los escribe el propio
 * sistema (AuditService.logAction); la API no permite crearlos, editarlos ni borrarlos.
 * Los registros de auditoría rastrean todas las mutaciones de tareas para cumplimiento normativo.
 */
@ApiTags('audit')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminGuard)
@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  /**
   * GET /audit
   * Obtiene todos los registros de auditoría del sistema
   */
  @Get()
  @ApiResponse({ status: 403, description: 'Requiere administrador' })
  @ApiOperation({
    summary: 'Listar todos los registros de auditoría',
    description:
      'Obtiene la lista completa de eventos registrados en el sistema para análisis y cumplimiento.',
  })
  @ApiResponse({
    status: 200,
    description: 'Lista de registros de auditoría',
    schema: {
      example: [
        {
          id: 1,
          userId: 'uuid-user',
          action: 'CREATE_TASK',
          taskId: 5,
          details: { title: 'Nueva tarea' },
          timestamp: '2026-01-21T12:00:00Z',
        },
      ],
    },
  })
  @ApiResponse({
    status: 401,
    description: 'No autorizado',
  })
  findAll() {
    return this.auditService.findAll();
  }

  /**
   * GET /audit/:id
   * Obtiene un registro de auditoría específico por ID
   */
  @Get(':id')
  @ApiResponse({ status: 403, description: 'Requiere administrador' })
  @ApiOperation({
    summary: 'Obtener registro de auditoría por ID',
    description:
      'Consulta los detalles completos de un evento de auditoría específico.',
  })
  @ApiParam({
    name: 'id',
    type: Number,
    description: 'ID del registro de auditoría',
    example: 1,
  })
  @ApiResponse({
    status: 200,
    description: 'Registro de auditoría encontrado',
  })
  @ApiResponse({
    status: 404,
    description: 'Registro no encontrado',
  })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.auditService.findOne(id);
  }
}
