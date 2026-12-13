/* 
We need realistic data to test the application without manually creating products.

Our seed script will:
1. Create six Elixora perfume products.
2. Give every product top, heart and base notes.
3. Create 50ml and 100ml variants.
4. Assign individual prices and stock counts.
5. Create a default administrator.
6. Hash the administrator's password with Argon2.
7. Use upserts to avoid duplicating products when seeding repeatedly.
 */
import { PrismaClient, PerfumeGender, ProductStatus, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';

// The seed script runs independently of the NestJS application.
// Therefore, it creates its own Prisma client.
const prisma = new PrismaClient();

const perfumes = [
  {
    name: 'Noir Obsession',
    slug: 'noir-obsession',
    brand: 'Elixora',
    collection: 'Signature Collection',
    gender: PerfumeGender.UNISEX,
    category: 'Eau de Parfum',
    description:
      'A captivating fragrance combining dark woods, warm spices and refined amber. Created for individuals who appreciate depth and understated luxury.',
    topNotes: ['Bergamot', 'Black Pepper', 'Cardamom'],
    heartNotes: ['Oud', 'Rose', 'Saffron'],
    baseNotes: ['Amber', 'Sandalwood', 'Musk'],
    featured: true,
    images: [
      {
        url: 'https://placehold.co/900x1100/171717/D6A94A?text=Noir+Obsession',
        publicId: 'elixora/noir-obsession',
        alt: 'Noir Obsession luxury perfume',
        position: 0,
      },
    ],
    variants: [
      { volumeMl: 50, sku: 'ELX-NOIR-50', priceKobo: 4500000, stock: 25 },
      { volumeMl: 100, sku: 'ELX-NOIR-100', priceKobo: 7800000, stock: 18 },
    ],
  },
  {
    name: 'Velvet Bloom',
    slug: 'velvet-bloom',
    brand: 'Elixora',
    collection: 'Floral Collection',
    gender: PerfumeGender.WOMEN,
    category: 'Eau de Parfum',
    description:
      'An elegant floral fragrance with luminous citrus, delicate petals and a beautifully warm finish.',
    topNotes: ['Mandarin', 'Pear', 'Pink Pepper'],
    heartNotes: ['Jasmine', 'Peony', 'Rose'],
    baseNotes: ['Vanilla', 'White Musk', 'Cedarwood'],
    featured: true,
    images: [
      {
        url: 'https://placehold.co/900x1100/24191E/E8B6C4?text=Velvet+Bloom',
        publicId: 'elixora/velvet-bloom',
        alt: 'Velvet Bloom luxury perfume',
        position: 0,
      },
    ],
    variants: [
      { volumeMl: 50, sku: 'ELX-VELVET-50', priceKobo: 3800000, stock: 30 },
      { volumeMl: 100, sku: 'ELX-VELVET-100', priceKobo: 6500000, stock: 20 },
    ],
  },
  {
    name: 'Imperial Oud',
    slug: 'imperial-oud',
    brand: 'Elixora',
    collection: 'Royal Collection',
    gender: PerfumeGender.UNISEX,
    category: 'Extrait de Parfum',
    description:
      'A rich oriental composition built around luxurious oud, precious resins and smooth woody accords.',
    topNotes: ['Saffron', 'Nutmeg', 'Citrus'],
    heartNotes: ['Oud', 'Leather', 'Rose'],
    baseNotes: ['Patchouli', 'Amber', 'Incense'],
    featured: true,
    images: [
      {
        url: 'https://placehold.co/900x1100/1B1713/D6A94A?text=Imperial+Oud',
        publicId: 'elixora/imperial-oud',
        alt: 'Imperial Oud perfume',
        position: 0,
      },
    ],
    variants: [
      { volumeMl: 50, sku: 'ELX-IMPERIAL-50', priceKobo: 6500000, stock: 15 },
      { volumeMl: 100, sku: 'ELX-IMPERIAL-100', priceKobo: 11000000, stock: 10 },
    ],
  },
  {
    name: 'Azure Horizon',
    slug: 'azure-horizon',
    brand: 'Elixora',
    collection: 'Fresh Collection',
    gender: PerfumeGender.MEN,
    category: 'Eau de Toilette',
    description:
      'A refreshing aromatic fragrance inspired by open skies, ocean air and clean contemporary elegance.',
    topNotes: ['Lemon', 'Grapefruit', 'Mint'],
    heartNotes: ['Lavender', 'Marine Accord', 'Geranium'],
    baseNotes: ['Vetiver', 'Cedarwood', 'Amber'],
    featured: false,
    images: [
      {
        url: 'https://placehold.co/900x1100/13212A/9CC8D6?text=Azure+Horizon',
        publicId: 'elixora/azure-horizon',
        alt: 'Azure Horizon perfume',
        position: 0,
      },
    ],
    variants: [
      { volumeMl: 50, sku: 'ELX-AZURE-50', priceKobo: 3200000, stock: 35 },
      { volumeMl: 100, sku: 'ELX-AZURE-100', priceKobo: 5500000, stock: 22 },
    ],
  },
  {
    name: 'Golden Reverie',
    slug: 'golden-reverie',
    brand: 'Elixora',
    collection: 'Signature Collection',
    gender: PerfumeGender.WOMEN,
    category: 'Eau de Parfum',
    description:
      'A radiant gourmand fragrance balancing soft florals, creamy sweetness and golden woods.',
    topNotes: ['Bergamot', 'Peach', 'Neroli'],
    heartNotes: ['Orange Blossom', 'Tuberose', 'Caramel'],
    baseNotes: ['Vanilla', 'Tonka Bean', 'Sandalwood'],
    featured: true,
    images: [
      {
        url: 'https://placehold.co/900x1100/292015/E5C17A?text=Golden+Reverie',
        publicId: 'elixora/golden-reverie',
        alt: 'Golden Reverie perfume',
        position: 0,
      },
    ],
    variants: [
      { volumeMl: 50, sku: 'ELX-GOLDEN-50', priceKobo: 4200000, stock: 28 },
      { volumeMl: 100, sku: 'ELX-GOLDEN-100', priceKobo: 7200000, stock: 16 },
    ],
  },
  {
    name: 'Midnight Monarch',
    slug: 'midnight-monarch',
    brand: 'Elixora',
    collection: 'Royal Collection',
    gender: PerfumeGender.MEN,
    category: 'Eau de Parfum',
    description:
      'A commanding fragrance featuring invigorating spices, sophisticated aromatics and a powerful woody foundation.',
    topNotes: ['Grapefruit', 'Black Pepper', 'Elemi'],
    heartNotes: ['Clary Sage', 'Cypress', 'Geranium'],
    baseNotes: ['Leather', 'Vetiver', 'Patchouli'],
    featured: false,
    images: [
      {
        url: 'https://placehold.co/900x1100/171923/D6A94A?text=Midnight+Monarch',
        publicId: 'elixora/midnight-monarch',
        alt: 'Midnight Monarch perfume',
        position: 0,
      },
    ],
    variants: [
      { volumeMl: 50, sku: 'ELX-MIDNIGHT-50', priceKobo: 4000000, stock: 20 },
      { volumeMl: 100, sku: 'ELX-MIDNIGHT-100', priceKobo: 6900000, stock: 14 },
    ],
  },
];

async function main() {
  console.log('Starting Elixora database seeding...');

  // Each product and its related records are created together.
  // Upsert allows the script to be executed repeatedly.
  for (const perfume of perfumes) {
    const { images, variants, ...productData } = perfume;

    await prisma.perfume.upsert({
      where: {
        slug: perfume.slug,
      },
      update: {
        ...productData,
        images: {
          deleteMany: {},
          create: images,
        },
        variants: {
          upsert: variants.map((variant) => ({
            where: {
              sku: variant.sku,
            },
            update: {
              volumeMl: variant.volumeMl,
              priceKobo: variant.priceKobo,
              // Existing inventory is not reset on every seed.
            },
            create: variant,
          })),
        },
      },
      create: {
        ...productData,
        status: ProductStatus.ACTIVE,
        images: {
          create: images,
        },
        variants: {
          create: variants,
        },
      },
    });

    console.log(`Seeded perfume: ${perfume.name}`);
  }

  // The administrator password comes from environment variables.
  // Never hardcode a real production administrator password.
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminName = process.env.ADMIN_NAME ?? 'Elixora Administrator';

  if (!adminEmail || !adminPassword) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be configured.');
  }

  const passwordHash = await argon2.hash(adminPassword, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  await prisma.user.upsert({
    where: {
      email: adminEmail.toLowerCase(),
    },
    update: {
      name: adminName,
      role: UserRole.ADMIN,
      passwordHash,
    },
    create: {
      name: adminName,
      email: adminEmail.toLowerCase(),
      passwordHash,
      role: UserRole.ADMIN,
    },
  });

  console.log('Default administrator created or updated.');
  console.log('Elixora database seeding completed.');
}

main()
  .catch((error) => {
    console.error('Database seeding failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });