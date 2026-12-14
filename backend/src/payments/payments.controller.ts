// Critical ownership note: The current initialize() service accepts an order ID and does not yet establish that the authenticated customer owns that order. A production implementation must enforce order ownership (or an unguessable, separately verified guest-order capability) before returning a Paystack authorization URL. Do not deploy that endpoint in its current form as a customer-facing production endpoint.
import {
  Controller,
  Post,
  Param,
  Headers,
  Req,
  BadRequestException,
  UseGuards,
} from '@nestjs/common';

import { Request } from 'express';
import { PaymentsService } from './payments.service';

import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  // This endpoint requires an authenticated customer.
  // The order ownership check is added in the production
  // ownership-aware payment initialization implementation.
  @UseGuards(JwtAuthGuard)
  @Post('initialize/:orderId')
  initialize(@Param('orderId') orderId: string) {
    return this.paymentsService.initialize(orderId);
  }

  // Public callback verification endpoint.
  // Paystack is queried independently by the backend.
  @Post('verify/:reference')
  verify(@Param('reference') reference: string) {
    return this.paymentsService.verify(reference);
  }

  // Webhook requests are authenticated by HMAC-SHA512.
  // They do not use browser CSRF protection.
  @Post('webhook')
  webhook(
    @Req() request: Request,
    @Headers('x-paystack-signature') signature: string,
  ) {
    const rawBody = (request as any).rawBody as Buffer;

    if (!rawBody) {
      throw new BadRequestException('Raw webhook payload is unavailable.');
    }

    return this.paymentsService.handleWebhook(rawBody, signature);
  }
}
