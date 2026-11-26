import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { __rariroomPrisma?: PrismaClient };

export const prisma =
  globalForPrisma.__rariroomPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.__rariroomPrisma = prisma;
