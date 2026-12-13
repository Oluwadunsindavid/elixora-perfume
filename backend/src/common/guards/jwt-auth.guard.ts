
import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

// Passport invokes JwtStrategy to extract and verify the JWT.
//
// Invalid, expired or missing tokens result in HTTP 401.
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}