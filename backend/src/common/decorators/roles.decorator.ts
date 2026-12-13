
import { SetMetadata } from '@nestjs/common';

// Metadata key used by RolesGuard to determine
// which roles are permitted to access an endpoint.
export const ROLES_KEY = 'required_roles';

// Example:
// @Roles('ADMIN')
// means only an authenticated administrator can access it.
export const Roles = (...roles: ('ADMIN' | 'CUSTOMER')[]) =>
  SetMetadata(ROLES_KEY, roles);