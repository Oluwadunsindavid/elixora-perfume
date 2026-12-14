import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { Type } from 'class-transformer';
import { PerfumeGender } from '@prisma/client';

export class ProductImageDto {
  @IsUrl({ protocols: ['https'] })
  url!: string;

  @IsString()
  @MaxLength(255)
  publicId!: string;

  @IsString()
  @MaxLength(150)
  alt!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}

export class PerfumeVariantDto {
  @IsInt()
  @Min(1)
  // @Matches(/^\d+$/)
  volumeMl!: number;

  @IsString()
  @MaxLength(60)
  @Matches(/^[A-Z0-9-]+$/)
  sku!: string;

  // Prices entered through the admin interface are in naira.
  // The service converts them into kobo.
  @IsInt()
  @Min(1)
  priceNaira!: number;

  @IsInt()
  @Min(0)
  stock!: number;
}

export class CreateProductDto {
  @IsString()
  @MaxLength(150)
  name!: string;

  @IsString()
  @MaxLength(180)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug!: string;

  @IsString()
  @MaxLength(100)
  brand!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  collection?: string;

  @IsEnum(PerfumeGender)
  gender!: PerfumeGender;

  @IsString()
  @MaxLength(80)
  category!: string;

  @IsString()
  @MaxLength(5000)
  description!: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  topNotes!: string[];

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  heartNotes!: string[];

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  baseNotes!: string[];

  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ProductImageDto)
  images!: ProductImageDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PerfumeVariantDto)
  variants!: PerfumeVariantDto[];
}
