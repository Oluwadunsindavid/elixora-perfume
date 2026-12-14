// A later improvement will give the order-status endpoint a dedicated DTO with an enum rather than accepting an unrestricted string.
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Patch,
  Query,
  UseGuards,
  ParseUUIDPipe,
  Req,
  BadRequestException,
} from '@nestjs/common';

import { Request } from 'express';

import { OrdersService } from './orders.service';
import { CreateOrderDto } from './dto/create-order.dto';

import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CurrentUser,
  AuthenticatedUser,
} from '../common/decorators/current-user.decorator';
import { CsrfGuard } from '../common/guards/csrf.guard';
import { Throttle } from '@nestjs/throttler';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  // Guest checkout is supported.
  // Authenticated customers are linked to their account automatically.
  @UseGuards(CsrfGuard)
  // For order creation:
  @Throttle({
    default: {
      limit: 5,
      ttl: 60000,
    },
  })
  @Post()
  async create(@Body() dto: CreateOrderDto, @Req() request: Request) {
    const user = (request as any).user;

    return this.ordersService.create(dto, user?.id);
  }

  // Public tracking endpoint.
  // The throttler configured in AppModule limits repeated lookups.
  @Get('track')
  // For order tracking:
  @Throttle({
    default: {
      limit: 5,
      ttl: 60000,
    },
  })
  track(
    @Query('reference') reference: string,
    @Query('identifier') identifier: string,
  ) {
    if (!reference || !identifier) {
      throw new BadRequestException(
        'Order reference and email or phone are required.',
      );
    }

    return this.ordersService.trackOrder(reference, identifier);
  }

  // Administrative order listing.
  @UseGuards(JwtAuthGuard, RolesGuard, CsrfGuard)
  @Roles('ADMIN')
  @Get('admin/all')
  findAll() {
    return this.ordersService.findAllForAdmin();
  }

  // Administrative order status management.
  @UseGuards(JwtAuthGuard, RolesGuard, CsrfGuard)
  @Roles('ADMIN')
  @Patch('admin/:id/status')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('status') status: string,
  ) {
    return this.ordersService.updateStatus(id, status);
  }
}
// For production, configure a shared Redis-backed throttling storage provider. The default in-memory throttler does not coordinate limits across multiple NestJS instances. Also configure trusted proxy handling correctly so client IP identification cannot be spoofed.