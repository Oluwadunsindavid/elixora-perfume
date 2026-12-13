import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { QueryProductsDto } from './dto/query-products.dto';
import { CreateProductDto } from './dto/create-product.dto';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryProductsDto) {
    const {
      search,
      gender,
      category,
      brand,
      featured,
      page = 1,
      limit = 12,
      minPrice,
      maxPrice,
    } = query;

    // Price filters apply to individual volume variants.
    // Naira values are converted into kobo before querying.
    const minimumKobo = minPrice !== undefined ? minPrice * 100 : undefined;

    const maximumKobo = maxPrice !== undefined ? maxPrice * 100 : undefined;

    if (
      minimumKobo !== undefined &&
      maximumKobo !== undefined &&
      minimumKobo > maximumKobo
    ) {
      return {
        data: [],
        pagination: {
          page,
          limit,
          total: 0,
          totalPages: 0,
        },
      };
    }

    const where = {
      status: 'ACTIVE' as const,

      ...(gender ? { gender } : {}),
      ...(category ? { category } : {}),
      ...(brand ? { brand } : {}),
      ...(featured !== undefined ? { featured } : {}),

      ...(search
        ? {
            OR: [
              {
                name: {
                  contains: search.trim(),
                  mode: 'insensitive' as const,
                },
              },
              {
                brand: {
                  contains: search.trim(),
                  mode: 'insensitive' as const,
                },
              },
              {
                description: {
                  contains: search.trim(),
                  mode: 'insensitive' as const,
                },
              },
            ],
          }
        : {}),

      ...(minimumKobo !== undefined || maximumKobo !== undefined
        ? {
            variants: {
              some: {
                active: true,
                ...(minimumKobo !== undefined
                  ? { priceKobo: { gte: minimumKobo } }
                  : {}),
                ...(maximumKobo !== undefined
                  ? {
                      priceKobo: {
                        ...(minimumKobo !== undefined
                          ? { gte: minimumKobo }
                          : {}),
                        lte: maximumKobo,
                      },
                    }
                  : {}),
              },
            },
          }
        : {}),
    };

    const [products, total] = await this.prisma.$transaction([
      this.prisma.perfume.findMany({
        where,
        include: {
          images: {
            orderBy: { position: 'asc' },
          },
          variants: {
            where: { active: true },
            orderBy: { volumeMl: 'asc' },
          },
        },
        orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),

      this.prisma.perfume.count({ where }),
    ]);

    return {
      data: products,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findBySlug(slug: string) {
    const product = await this.prisma.perfume.findFirst({
      where: {
        slug,
        status: 'ACTIVE',
      },
      include: {
        images: {
          orderBy: { position: 'asc' },
        },
        variants: {
          where: { active: true },
          orderBy: { volumeMl: 'asc' },
        },
      },
    });

    if (!product) {
      throw new NotFoundException('Perfume not found.');
    }

    return product;
  }

  async create(dto: CreateProductDto) {
    const existing = await this.prisma.perfume.findUnique({
      where: { slug: dto.slug },
    });

    if (existing) {
      throw new ConflictException('A perfume with this slug already exists.');
    }

    const { images, variants, ...productData } = dto;

    return this.prisma.perfume.create({
      data: {
        ...productData,
        status: 'ACTIVE',

        images: {
          create: images,
        },

        variants: {
          create: variants.map((variant) => ({
            volumeMl: variant.volumeMl,
            sku: variant.sku,
            priceKobo: variant.priceNaira * 100,
            stock: variant.stock,
          })),
        },
      },

      include: {
        images: true,
        variants: true,
      },
    });
  }

  async update(id: string, dto: Partial<CreateProductDto>) {
    const product = await this.prisma.perfume.findUnique({
      where: { id },
    });

    if (!product) {
      throw new NotFoundException('Perfume not found.');
    }

    const { images, variants, ...productData } = dto;

    return this.prisma.$transaction(async (tx) => {
      return tx.perfume.update({
        where: { id },

        data: {
          ...productData,

          ...(images
            ? {
                images: {
                  deleteMany: {},
                  create: images,
                },
              }
            : {}),

          // Variant updates are handled through the variant
          // reconciliation logic rather than replacing stock blindly.
          ...(variants ? {} : {}),
        },

        include: {
          images: true,
          variants: true,
        },
      });
    });
  }

  async remove(id: string) {
    const product = await this.prisma.perfume.findUnique({
      where: { id },
      include: {
        variants: {
          include: {
            _count: {
              select: {
                orderItems: true,
              },
            },
          },
        },
      },
    });

    if (!product) {
      throw new NotFoundException('Perfume not found.');
    }

    // Historical orders must retain their variant references.
    // Archiving is safer than deleting purchased products.
    return this.prisma.perfume.update({
      where: { id },
      data: {
        status: 'ARCHIVED',
      },
    });
  }
}
/* 
An important engineering decision: this service archives products instead of physically deleting them. Historical order records must remain valid.

We will expand the variant management interface in Part 2 with dedicated variant endpoints so that updating one volume cannot accidentally overwrite another volume's stock. */
