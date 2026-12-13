/*  
JWT strategy and authentication
Now we connect the authentication guards to the actual JWT implementation.

Passport provides a strategy abstraction that tells NestJS how to extract and validate authentication credentials.

Our strategy will extract the JWT directly from an HttpOnly cookie.
*/
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

export interface JwtPayload {
  sub: string;
  email: string;
  role: 'ADMIN' | 'CUSTOMER';
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    const secret = config.get<string>('JWT_SECRET');

    if (!secret || secret.length < 32) {
      throw new Error('JWT_SECRET must contain at least 32 characters.');
    }

    super({
      // The token is stored in a cookie, not localStorage.
      jwtFromRequest: ExtractJwt.fromExtractors([
        (request) => request?.cookies?.elixora_token ?? null,
      ]),

      ignoreExpiration: false,
      secretOrKey: secret,
      algorithms: ['HS256'],
    });
  }

  async validate(payload: JwtPayload) {
    if (!payload.sub || !payload.email || !payload.role) {
      throw new UnauthorizedException('Invalid authentication token.');
    }

    // Passport attaches this returned object to request.user.
    return {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
    };
  }
}