import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';

import { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { CsrfGuard } from '../common/guards/csrf.guard';
import { Throttle } from '@nestjs/throttler';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  private cookieOptions() {
    const production = this.config.get<string>('NODE_ENV') === 'production';

    const domain = this.config.get<string>('COOKIE_DOMAIN');

    return {
      httpOnly: true,
      secure: production,
      sameSite: 'strict' as const,
      path: '/',
      ...(domain ? { domain } : {}),
    };
  }

  private issueCsrfToken(response: Response) {
    const secret = this.config.get<string>('CSRF_SECRET');

    if (!secret) {
      throw new Error('CSRF_SECRET is not configured.');
    }

    const nonce = crypto.randomBytes(24).toString('hex');

    const signature = crypto
      .createHmac('sha256', secret)
      .update(nonce)
      .digest('hex');

    const token = `${nonce}.${signature}`;

    const production = this.config.get<string>('NODE_ENV') === 'production';

    // This cookie must be readable by the frontend JavaScript
    // so it can copy the value into the CSRF request header.
    // It does not contain the authentication credential.
    response.cookie('csrf_token', token, {
      httpOnly: false,
      secure: production,
      sameSite: 'strict',
      path: '/',
    });

    return token;
  }

  @Get('csrf')
  getCsrf(@Res({ passthrough: true }) response: Response) {
    this.issueCsrfToken(response);

    return {
      message: 'CSRF token initialized.',
    };
  }

  @UseGuards(CsrfGuard)
  // This allows at most five login attempts per minute per throttler tracking identity.
  @Throttle({
    default: {
      limit: 5,
      ttl: 60000,
    },
  })
  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(dto);

    // Authentication tokens are never returned in JSON.
    response.cookie('elixora_token', result.token, {
      ...this.cookieOptions(),
      maxAge: 24 * 60 * 60 * 1000,
    });

    this.issueCsrfToken(response);

    return {
      message: 'Login successful.',
      user: result.user,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getProfile(user.id);
  }

  @UseGuards(CsrfGuard)
  @Post('logout')
  logout(@Res({ passthrough: true }) response: Response) {
    response.clearCookie('elixora_token', this.cookieOptions());

    response.clearCookie('csrf_token', {
      httpOnly: false,
      secure: this.config.get('NODE_ENV') === 'production',
      sameSite: 'strict',
      path: '/',
    });

    return {
      message: 'Logged out successfully.',
    };
  }
}

/* We deliberately use @Res({ passthrough: true }).

This allows NestJS to set cookies on the underlying Express response while retaining NestJS's normal response handling.  */
