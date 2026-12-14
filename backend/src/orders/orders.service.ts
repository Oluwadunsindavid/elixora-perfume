/* 
Order creation and inventory integrity
This is one of the most important parts of the entire application.

Imagine two customers trying to buy the last available 100ml bottle simultaneously.

A naive implementation would do this:
1. Read stock.
2. Check stock is available.
3. Create an order.
4. Decrease stock.
That creates a race condition.

Both requests may read the same stock before either decreases it.

We will instead use a conditional atomic database update:
await tx.perfumeVariant.updateMany({
            where: {
              id: item.variantId,
              active: true,
              stock: {
                gte: item.quantity,
              },
            },
            data: {
              stock: {
                decrement: item.quantity,
              },
            },
          });

If the affected row count is zero, sufficient stock was not available.

The operation and order creation happen inside one transaction.
 */
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

import { CreateOrderDto } from './dto/create-order.dto';
import { PaymentMethod } from '@prisma/client';
import { randomBytes } from 'crypto';

const NIGERIAN_STATES = [
  'Abia',
  'Adamawa',
  'Akwa Ibom',
  'Anambra',
  'Bauchi',
  'Bayelsa',
  'Benue',
  'Borno',
  'Cross River',
  'Delta',
  'Ebonyi',
  'Edo',
  'Ekiti',
  'Enugu',
  'FCT',
  'Gombe',
  'Imo',
  'Jigawa',
  'Kaduna',
  'Kano',
  'Katsina',
  'Kebbi',
  'Kogi',
  'Kwara',
  'Lagos',
  'Nasarawa',
  'Niger',
  'Ogun',
  'Ondo',
  'Osun',
  'Oyo',
  'Plateau',
  'Rivers',
  'Sokoto',
  'Taraba',
  'Yobe',
  'Zamfara',
];

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private getDeliveryFee(state: string): number {
    const normalizedState = state.trim().toLowerCase();

    const validState = NIGERIAN_STATES.some(
      (item) => item.toLowerCase() === normalizedState,
    );

    if (!validState) {
      throw new BadRequestException(
        'Please select a valid Nigerian delivery state.',
      );
    }

    // const amount =
    //   normalizedState === 'lagos'
    //     ? this.config.get<number>('DELIVERY_FEE_LAGOS', 150000)
    //     : this.config.get<number>('DELIVERY_FEE_OTHER', 300000);

    // if (!Number.isSafeInteger(amount) || amount < 0) {
    //   throw new Error('Invalid delivery fee configuration.');
    // }

    // return amount;

    // This prevents a configuration value such as "150000" from being mistaken for a number when validating delivery fees.
    const configuredAmount =
      normalizedState === 'lagos'
        ? this.config.get<string>('DELIVERY_FEE_LAGOS')
        : this.config.get<string>('DELIVERY_FEE_OTHER');

    const amount = Number(
      configuredAmount ?? (normalizedState === 'lagos' ? 150000 : 300000),
    );

    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new Error('Invalid delivery fee configuration.');
    }

    return amount;
  }

  private generateReference(): string {
    // Random bytes make references difficult to guess.
    return `ELX-${Date.now()}-${randomBytes(6).toString('hex').toUpperCase()}`;
  }

  async create(dto: CreateOrderDto, authenticatedUserId?: string) {
    if (dto.items.length > 20) {
      throw new BadRequestException('Too many products in one order.');
    }

    // Guest orders have no userId.
    // An authenticated customer is linked using the verified JWT identity.
    const userId = authenticatedUserId ?? undefined;

    const deliveryFeeKobo = this.getDeliveryFee(dto.deliveryState);

    // Duplicate variants are consolidated before calculating totals.
    const quantityMap = new Map<string, number>();

    for (const item of dto.items) {
      const previous = quantityMap.get(item.variantId) ?? 0;
      const next = previous + item.quantity;

      if (next > 10) {
        throw new BadRequestException('Maximum quantity per variant is 10.');
      }

      quantityMap.set(item.variantId, next);
    }

    const normalizedItems = Array.from(quantityMap.entries()).map(
      ([variantId, quantity]) => ({
        variantId,
        quantity,
      }),
    );

    return this.prisma.$transaction(
      async (tx) => {
        // Fetch the actual variant information from PostgreSQL.
        const variantIds = normalizedItems.map((item) => item.variantId);

        const variants = await tx.perfumeVariant.findMany({
          where: {
            id: { in: variantIds },
            active: true,
            perfume: {
              status: 'ACTIVE',
            },
          },
          include: {
            perfume: true,
          },
        });

        if (variants.length !== normalizedItems.length) {
          throw new NotFoundException(
            'One or more selected perfume variants are unavailable.',
          );
        }

        const variantMap = new Map(
          variants.map((variant) => [variant.id, variant]),
        );

        let subtotalKobo = 0;

        const orderItems = normalizedItems.map((item) => {
          const variant = variantMap.get(item.variantId);

          if (!variant) {
            throw new NotFoundException('Selected variant not found.');
          }

          const lineTotalKobo = variant.priceKobo * item.quantity;

          if (!Number.isSafeInteger(lineTotalKobo)) {
            throw new BadRequestException('Invalid order amount.');
          }

          subtotalKobo += lineTotalKobo;

          return {
            variantId: variant.id,
            productName: variant.perfume.name,
            productSlug: variant.perfume.slug,
            brand: variant.perfume.brand,
            volumeMl: variant.volumeMl,
            quantity: item.quantity,
            unitPriceKobo: variant.priceKobo,
            lineTotalKobo,
          };
        });

        const totalKobo = subtotalKobo + deliveryFeeKobo;

        if (
          !Number.isSafeInteger(subtotalKobo) ||
          !Number.isSafeInteger(totalKobo)
        ) {
          throw new BadRequestException('Invalid order total.');
        }

        // Reserve inventory using atomic conditional updates.
        // If another customer has already purchased the stock,
        // updateMany affects zero rows and the transaction aborts.
        for (const item of normalizedItems) {
          const result = await tx.perfumeVariant.updateMany({
            where: {
              id: item.variantId,
              active: true,
              stock: {
                gte: item.quantity,
              },
            },
            data: {
              stock: {
                decrement: item.quantity,
              },
            },
          });

          if (result.count !== 1) {
            throw new ConflictException(
              'Insufficient stock for one or more selected variants.',
            );
          }
        }

        // Verify the authenticated user still exists.
        if (userId) {
          const customer = await tx.user.findUnique({
            where: { id: userId },
            select: { id: true },
          });

          if (!customer) {
            throw new ForbiddenException(
              'Authenticated customer account no longer exists.',
            );
          }
        }

        const reference = this.generateReference();

        const order = await tx.order.create({
          data: {
            reference,
            userId,

            customerName: dto.customerName.trim(),
            customerEmail: dto.customerEmail.toLowerCase().trim(),
            customerPhone: dto.customerPhone,

            deliveryAddress: dto.deliveryAddress.trim(),
            deliveryCity: dto.deliveryCity.trim(),
            deliveryState: dto.deliveryState.trim(),
            deliveryZone:
              dto.deliveryState.trim().toLowerCase() === 'lagos'
                ? 'LAGOS'
                : 'OTHER',

            subtotalKobo,
            deliveryFeeKobo,
            totalKobo,

            paymentMethod: dto.paymentMethod,

            status:
              dto.paymentMethod === PaymentMethod.BANK_TRANSFER
                ? 'PENDING_VERIFICATION'
                : 'PENDING',

            items: {
              create: orderItems,
            },

            payments: {
              create: {
                method: dto.paymentMethod,
                status: 'PENDING',
                reference,
                amountKobo: totalKobo,
                currency: 'NGN',
              },
            },
          },

          include: {
            items: true,
            payments: true,
          },
        });

        return order;
      },
      {
        // Serializable isolation reduces concurrency anomalies.
        // The API should retry transient transaction conflicts.
        isolationLevel: 'Serializable',
        maxWait: 5000,
        timeout: 10000,
      },
    );
  }

  async trackOrder(reference: string, identifier: string) {
    const normalizedReference = reference.trim().toUpperCase();
    const normalizedIdentifier = identifier.trim().toLowerCase();

    // Customers may use either their email or their phone number.
    // The response deliberately excludes sensitive payment data.
    const order = await this.prisma.order.findUnique({
      where: {
        reference: normalizedReference,
      },
      select: {
        reference: true,
        customerName: true,
        customerEmail: true,
        customerPhone: true,
        status: true,
        paymentMethod: true,
        subtotalKobo: true,
        deliveryFeeKobo: true,
        totalKobo: true,
        deliveryCity: true,
        deliveryState: true,
        createdAt: true,
        updatedAt: true,
        items: {
          select: {
            productName: true,
            brand: true,
            volumeMl: true,
            quantity: true,
            unitPriceKobo: true,
            lineTotalKobo: true,
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found.');
    }

    const emailMatches =
      order.customerEmail.toLowerCase() === normalizedIdentifier;

    const phoneMatches =
      order.customerPhone.replace(/\D/g, '') ===
      normalizedIdentifier.replace(/\D/g, '');

    if (!emailMatches && !phoneMatches) {
      throw new NotFoundException('Order not found.');
    }

    return {
      reference: order.reference,
      customerName: order.customerName,
      status: order.status,
      paymentMethod: order.paymentMethod,
      subtotalKobo: order.subtotalKobo,
      deliveryFeeKobo: order.deliveryFeeKobo,
      totalKobo: order.totalKobo,
      deliveryCity: order.deliveryCity,
      deliveryState: order.deliveryState,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      items: order.items,
    };
  }

  async findAllForAdmin() {
    return this.prisma.order.findMany({
      include: {
        items: true,
        payments: {
          select: {
            reference: true,
            status: true,
            method: true,
            amountKobo: true,
            paidAt: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 100,
    });
  }

  async updateStatus(orderId: string, status: string) {
    const allowedTransitions: Record<string, string[]> = {
      PAID: ['PROCESSING', 'CANCELLED'],
      PROCESSING: ['SHIPPED', 'CANCELLED'],
      SHIPPED: ['DELIVERED'],
      PENDING_VERIFICATION: ['PAID', 'CANCELLED'],
      PENDING: ['CANCELLED'],
    };

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
      });

      if (!order) {
        throw new NotFoundException('Order not found.');
      }

      const allowed = allowedTransitions[order.status] ?? [];

      if (!allowed.includes(status)) {
        throw new BadRequestException(
          `Cannot transition an order from ${order.status} to ${status}.`,
        );
      }

      // An administrator must not manually mark a Paystack order
      // as paid. Payment verification is handled by PaymentsService.
      if (
        status === 'PAID' &&
        order.paymentMethod !== PaymentMethod.BANK_TRANSFER
      ) {
        throw new BadRequestException(
          'Paystack payments must be verified through the payment gateway.',
        );
      }

      if (status === 'PAID') {
        await tx.payment.updateMany({
          where: {
            orderId,
            method: PaymentMethod.BANK_TRANSFER,
            status: 'PENDING',
          },
          data: {
            status: 'SUCCESSFUL',
            paidAt: new Date(),
          },
        });
      }

      if (status === 'CANCELLED') {
        // Restore stock exactly once when the order is cancelled.
        const items = await tx.orderItem.findMany({
          where: { orderId },
        });

        for (const item of items) {
          await tx.perfumeVariant.update({
            where: { id: item.variantId },
            data: {
              stock: {
                increment: item.quantity,
              },
            },
          });
        }
      }

      return tx.order.update({
        where: { id: orderId },
        data: { status: status as any },
      });
    });
  }
}

/* Important engineering note about this starter: the cancellation logic above demonstrates the stock-restoration transaction, but a production implementation must additionally prevent repeated cancellation from restoring stock twice. We will introduce an explicit inventory-reservation ledger and idempotent transition operation before treating this as a production deployment.

Also, the current trackOrder lookup needs a strict rate limit and should be paired with monitoring and anti-enumeration protections. A reference plus email/phone is a lookup credential, not a replacement for authenticated customer access. */
