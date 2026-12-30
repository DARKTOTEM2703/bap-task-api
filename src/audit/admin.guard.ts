import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Permite el acceso solo a los usuarios cuyo id está en ADMIN_USER_IDS
 * (lista separada por comas). Sin la variable, nadie es administrador.
 * Debe ejecutarse después de JwtAuthGuard.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const { user } = context
      .switchToHttp()
      .getRequest<{ user?: { id: string } }>();
    const admins = (this.config.get<string>('ADMIN_USER_IDS') ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);

    if (!user || !admins.includes(user.id)) {
      throw new ForbiddenException('Requiere permisos de administrador');
    }
    return true;
  }
}
