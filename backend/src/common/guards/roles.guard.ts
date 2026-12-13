
import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';

import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // Retrieve the roles declared on the route or controller.
    const requiredRoles = this.reflector.getAllAndOverride<
      ('ADMIN' | 'CUSTOMER')[]
    >(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // Routes without role restrictions can be accessed
    // by any user who passes other applicable guards.
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    // No verified identity means no protected access.
    if (!user) {
      return false;
    }

    // Role is taken from the verified JWT payload,
    // not from a client-submitted request body.
    return requiredRoles.includes(user.role);
  }
}