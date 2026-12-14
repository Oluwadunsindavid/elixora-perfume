import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPhoneNumber,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { Type } from 'class-transformer';
import { PaymentMethod } from '@prisma/client';

// Each item represents a specific perfume volume variant.
export class CreateOrderItemDto {
  @IsUUID()
  variantId!: string;

  @IsInt()
  @Min(1)
  @Max(10)
  quantity!: number;
}

export class CreateOrderDto {
  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  customerName!: string;

  @IsEmail()
  @MaxLength(254)
  customerEmail!: string;

  @IsPhoneNumber('NG')
  customerPhone!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(250)
  deliveryAddress!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  deliveryCity!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  deliveryState!: string;

  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items!: CreateOrderItemDto[];
}

/* Notice that we have deliberately excluded:
- Unit price.
- Subtotal.
- Delivery fee.
- Total amount.
The client cannot submit these values because the backend must calculate them.

Also, userId will not be trusted from the request. The order service will derive it from the authenticated identity when one exists. */
