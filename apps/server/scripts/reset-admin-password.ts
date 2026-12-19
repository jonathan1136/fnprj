import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';
import 'dotenv/config';

const password = process.env.RESET_ADMIN_PASSWORD;
if (!password || password.length < 12) throw new Error('RESET_ADMIN_PASSWORD must contain at least 12 characters');

const prisma = new PrismaClient();
try {
  const admin = await prisma.user.findFirst({
    where: { OR: [{ username: 'admin' }, { email: 'admin@secureexam.local' }] },
    select: { id: true, username: true },
  });
  if (!admin) throw new Error('Admin account was not found');
  await prisma.user.update({
    where: { id: admin.id },
    data: {
      passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
      status: 'ACTIVE',
      tokenVersion: { increment: 1 },
    },
  });
  console.log(`Password reset completed for ${admin.username}`);
} finally {
  await prisma.$disconnect();
}
