import 'dotenv/config';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const permissions = ['users.manage', 'questions.manage', 'exams.manage', 'sessions.proctor', 'grading.manage', 'reports.view', 'audit.view', 'exam.take'];
const rolePermissions: Record<string, string[]> = {
  SYSTEM_ADMIN: permissions,
  INSTRUCTOR: ['questions.manage', 'exams.manage', 'grading.manage', 'reports.view'],
  PROCTOR: ['sessions.proctor', 'audit.view'],
  STUDENT: ['exam.take'],
};

async function main() {
  const permissionRows = new Map<string, string>();
  for (const code of permissions) {
    const row = await prisma.permission.upsert({ where: { code }, update: {}, create: { code } });
    permissionRows.set(code, row.id);
  }
  for (const [name, codes] of Object.entries(rolePermissions)) {
    const role = await prisma.role.upsert({ where: { name }, update: {}, create: { name } });
    for (const code of codes) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permissionRows.get(code)! } },
        update: {}, create: { roleId: role.id, permissionId: permissionRows.get(code)! },
      });
    }
  }
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL;
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!email || !password || password.length < 12) throw new Error('BOOTSTRAP_ADMIN_EMAIL and a 12+ character BOOTSTRAP_ADMIN_PASSWORD are required');
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: 'SYSTEM_ADMIN' } });
  await prisma.user.upsert({
    where: { email: email.toLowerCase() },
    update: {},
    create: { email: email.toLowerCase(), username: 'admin', displayName: 'System Administrator', passwordHash: await argon2.hash(password, { type: argon2.argon2id }), roles: { create: { roleId: adminRole.id } } },
  });
  const demoUsers = [
    { role: 'SYSTEM_ADMIN', email: 'admin.demo@secureexam.local', username: 'admin.demo', displayName: 'Demo System Administrator' },
    { role: 'INSTRUCTOR', email: 'instructor.demo@secureexam.local', username: 'instructor.demo', displayName: 'Demo Instructor' },
    { role: 'PROCTOR', email: 'proctor.demo@secureexam.local', username: 'proctor.demo', displayName: 'Demo Proctor' },
    { role: 'STUDENT', email: 'student.demo@secureexam.local', username: 'student.demo', displayName: 'Demo Student' },
  ];
  const demoPasswordHash = await argon2.hash(password, { type: argon2.argon2id });
  for (const demo of demoUsers) {
    const role = await prisma.role.findUniqueOrThrow({ where: { name: demo.role } });
    const user = await prisma.user.upsert({
      where: { email: demo.email },
      update: { displayName: demo.displayName, status: 'ACTIVE' },
      create: { email: demo.email, username: demo.username, displayName: demo.displayName, passwordHash: demoPasswordHash, roles: { create: { roleId: role.id } } },
    });
    await prisma.userRole.deleteMany({ where: { userId: user.id } });
    await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });
  }
  console.log('Roles, permissions, bootstrap administrator, and demo users for every role are ready.');
}

main().finally(() => prisma.$disconnect());

