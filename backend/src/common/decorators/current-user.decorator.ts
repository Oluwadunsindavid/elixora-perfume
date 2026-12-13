
import { createParamDecorator, ExecutionContext } from '@nestjs/common';

// This type describes the verified JWT information attached
// to the request by Passport after successful authentication.
export interface AuthenticatedUser {
  id: string;
  email: string;
  role: 'ADMIN' | 'CUSTOMER';
}

// Custom parameter decorator.
//
// Instead of repeatedly writing req.user inside controllers,
// we can simply use @CurrentUser().
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    const request = context.switchToHttp().getRequest();

    return request.user as AuthenticatedUser;
  },
);