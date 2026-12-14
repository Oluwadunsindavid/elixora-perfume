// main entry point for the backend application. This file is responsible for bootstrapping the NestJS application, configuring middleware, enabling CORS, setting up global validation pipes, and starting the server on the specified port. It also includes security measures such as helmet for HTTP headers and cookie parsing for authentication.
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

import helmet from 'helmet';
import cookieParser from 'cookie-parser';

async function bootstrap() {
  // rawBody must be enabled because Paystack webhook verification
  // requires the original, unmodified request bytes.
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
  });

  const config = app.get(ConfigService);

  const frontendUrl = config.get<string>('FRONTEND_URL');

  if (!frontendUrl) {
    throw new Error('FRONTEND_URL is not configured.');
  }

  const isProduction = config.get<string>('NODE_ENV') === 'production';

  // Security headers protect against several common browser attacks.
  app.use(
    helmet({
      crossOriginResourcePolicy: {
        policy: 'cross-origin',
      },
      contentSecurityPolicy: isProduction ? undefined : false,
    }),
  );

  // Parses cookies so Passport can retrieve the JWT.
  app.use(cookieParser());

  // Only our frontend origin is allowed to make credentialed requests.
  app.enableCors({
    origin: frontendUrl,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
  });

  // Every request body and query is validated.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
    }),
  );

  app.setGlobalPrefix('api');

  app.enableShutdownHooks();

  const port = config.get<number>('PORT', 5000);

  await app.listen(port);

  console.log(`Elixora API running at http://localhost:${port}/api`);
}

bootstrap().catch((error) => {
  // Never expose detailed stack traces through HTTP responses.
  // This output is intended for the server's private logs.
  console.error('Application startup failed:', error);
  process.exit(1);
});

/* 
A few details deserve attention.

rawBody: true

Paystack signs the original HTTP request body. If middleware parses and re-serializes the JSON first, the resulting bytes may differ. The original buffer is required for correct HMAC verification.

whitelist: true

Properties without validation decorators are stripped.

forbidNonWhitelisted: true

Rather than silently accepting unexpected properties, the API rejects them.

transform: true

Incoming query parameters can be transformed into the types expected by DTOs.

credentials: true

This allows browser requests to include cookies, provided the frontend also sends requests with credentials: 'include'.
 */
