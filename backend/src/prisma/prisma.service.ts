/* 
NestJS needs one reusable Prisma client.

We will create a service that:
1. Connects to PostgreSQL when the application starts.
2. Makes the Prisma client injectable into other services.
3. Disconnects gracefully when the application shuts down.
File 8 — backend/src/prisma/prisma.service.ts
 */
import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';

import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  // NestJS creates this service through dependency injection.
  // Extending PrismaClient exposes its models and database methods.
  async onModuleInit() {
    await this.$connect();
  }

  // Gracefully close database connections when NestJS shuts down.
  async onModuleDestroy() {
    await this.$disconnect();
  }
}