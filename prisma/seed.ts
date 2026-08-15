import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Starting database seed...');

  // Delete existing data
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();

  // Create sample products
  // Prices stored in cents (e.g., 100000 = 1000.00 in currency)
  const products = await Promise.all([
    prisma.product.create({
      data: {
        name: 'Product A',
        price: BigInt(100000), // 1000.00
        stock: 10,
      },
    }),
    prisma.product.create({
      data: {
        name: 'Product B',
        price: BigInt(50000), // 500.00
        stock: 5,
      },
    }),
    prisma.product.create({
      data: {
        name: 'Product C',
        price: BigInt(200000), // 2000.00
        stock: 0, // Out of stock
      },
    }),
    prisma.product.create({
      data: {
        name: 'Premium Product',
        price: BigInt(500000), // 5000.00
        stock: 3,
      },
    }),
    prisma.product.create({
      data: {
        name: 'Budget Product',
        price: BigInt(25000), // 250.00
        stock: 20,
      },
    }),
  ]);

  console.log(`Created ${products.length} products:`);
  products.forEach((product) => {
    console.log(
      `  - ${product.name}: ${(Number(product.price) / 100).toFixed(2)} (Stock: ${product.stock})`,
    );
  });

  console.log('Database seed completed successfully!');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
