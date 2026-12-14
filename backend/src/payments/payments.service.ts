/* The Paystack API call and the PostgreSQL transaction are separate operations. That is intentional: an external HTTP request must not be held open inside a database transaction.

For production, also persist gateway event IDs and maintain a webhook-event processing table with a unique constraint. That makes webhook delivery idempotent even when Paystack retries an event. */
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

import axios from 'axios';
import * as crypto from 'crypto';

@Injectable()
export class PaymentsService {
  private readonly paystackBaseUrl = 'https://api.paystack.co';

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private get secretKey(): string {
    const key = this.config.get<string>('PAYSTACK_SECRET_KEY');

    if (!key) {
      throw new Error('PAYSTACK_SECRET_KEY is not configured.');
    }

    return key;
  }

  private async paystackRequest(
    endpoint: string,
    method: 'GET' | 'POST',
    data?: Record<string, unknown>,
  ) {
    const response = await axios({
      method,
      url: `${this.paystackBaseUrl}${endpoint}`,
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        'Content-Type': 'application/json',
      },
      data,
      timeout: 15000,
    });

    return response.data;
  }

  async initialize(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        payments: true,
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found.');
    }

    if (order.paymentMethod !== 'PAYSTACK') {
      throw new BadRequestException('This order does not use Paystack.');
    }

    if (order.status !== 'PENDING') {
      throw new ConflictException(
        'This order cannot be initialized for payment.',
      );
    }

    const payment = order.payments.find((item) => item.method === 'PAYSTACK');

    if (!payment || payment.status !== 'PENDING') {
      throw new ConflictException('Payment record is unavailable.');
    }

    const callbackUrl = this.config.get<string>('PAYSTACK_CALLBACK_URL');

    const result = await this.paystackRequest(
      '/transaction/initialize',
      'POST',
      {
        email: order.customerEmail,
        amount: payment.amountKobo,
        currency: 'NGN',
        reference: payment.reference,
        callback_url: callbackUrl,
        metadata: {
          orderReference: order.reference,
          orderId: order.id,
        },
      },
    );

    if (!result.status || !result.data?.authorization_url) {
      throw new BadRequestException(
        'Could not initialize Paystack transaction.',
      );
    }

    return {
      authorizationUrl: result.data.authorization_url,
      reference: payment.reference,
    };
  }

  async verify(reference: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { reference },
      include: {
        order: true,
      },
    });

    if (!payment) {
      throw new NotFoundException('Payment reference not found.');
    }

    if (payment.method !== 'PAYSTACK') {
      throw new BadRequestException(
        'This reference is not a Paystack payment.',
      );
    }

    // Idempotency: do not repeat successful reconciliation.
    if (payment.status === 'SUCCESSFUL') {
      return {
        message: 'Payment has already been verified.',
        status: 'SUCCESSFUL',
        orderReference: payment.order.reference,
      };
    }

    const result = await this.paystackRequest(
      `/transaction/verify/${encodeURIComponent(reference)}`,
      'GET',
    );

    const transaction = result.data;

    if (
      !result.status ||
      transaction?.status !== 'success' ||
      transaction?.reference !== reference ||
      transaction?.amount !== payment.amountKobo ||
      transaction?.currency !== 'NGN' ||
      transaction?.customer?.email?.toLowerCase() !==
        payment.order.customerEmail.toLowerCase()
    ) {
      throw new BadRequestException('Payment verification failed.');
    }

    await this.confirmPayment(reference, transaction.id);

    return {
      message: 'Payment successfully verified.',
      status: 'SUCCESSFUL',
      orderReference: payment.order.reference,
    };
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    const expected = crypto
      .createHmac('sha512', this.secretKey)
      .update(rawBody)
      .digest('hex');

    const expectedBuffer = Buffer.from(expected);
    const suppliedBuffer = Buffer.from(signature);

    if (expectedBuffer.length !== suppliedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
  }

  async handleWebhook(rawBody: Buffer, signature: string) {
    if (!signature || !Buffer.isBuffer(rawBody)) {
      throw new UnauthorizedException('Invalid webhook request.');
    }

    const signatureValid = this.verifyWebhookSignature(rawBody, signature);

    if (!signatureValid) {
      throw new UnauthorizedException('Invalid Paystack signature.');
    }

    // Parse only after the signature has been validated.
    const event = JSON.parse(rawBody.toString('utf8'));

    // We only process successful transaction events.
    if (event.event !== 'charge.success') {
      return {
        received: true,
        processed: false,
      };
    }

    const transaction = event.data;

    if (!transaction?.reference || transaction.status !== 'success') {
      throw new BadRequestException('Invalid Paystack transaction event.');
    }

    const payment = await this.prisma.payment.findUnique({
      where: {
        reference: transaction.reference,
      },
    });

    if (!payment) {
      throw new NotFoundException('Payment record not found.');
    }

    if (payment.method !== 'PAYSTACK') {
      throw new BadRequestException('Payment method mismatch.');
    }

    if (
      transaction.amount !== payment.amountKobo ||
      transaction.currency !== 'NGN'
    ) {
      throw new BadRequestException('Payment amount or currency mismatch.');
    }

    await this.confirmPayment(payment.reference, transaction.id);

    return {
      received: true,
      processed: true,
    };
  }

  private async confirmPayment(
    reference: string,
    gatewayReference: string | number,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { reference },
        include: {
          order: true,
        },
      });

      if (!payment) {
        throw new NotFoundException('Payment not found.');
      }

      // Repeated webhook deliveries are expected.
      // Successful payments must not be applied twice.
      if (payment.status === 'SUCCESSFUL') {
        return payment;
      }

      if (payment.order.status !== 'PENDING') {
        throw new ConflictException('Order is not awaiting payment.');
      }

      const updated = await tx.payment.updateMany({
        where: {
          reference,
          status: 'PENDING',
        },
        data: {
          status: 'SUCCESSFUL',
          gatewayReference: String(gatewayReference),
          paidAt: new Date(),
        },
      });

      if (updated.count !== 1) {
        throw new ConflictException('Payment was already processed.');
      }

      await tx.order.updateMany({
        where: {
          id: payment.orderId,
          status: 'PENDING',
        },
        data: {
          status: 'PAID',
        },
      });

      return tx.payment.findUnique({
        where: { reference },
      });
    });
  }
}
