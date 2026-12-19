import argon2 from 'argon2';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ApiError } from '../errors.js';
import { authenticate, authorize } from '../middleware/auth.js';

export const usersRouter = Router();
usersRouter.use(authenticate, authorize('users.manage'));

const createUser = z.object({
  email: z.string().email().max(320).transform((v) => v.toLowerCase()),
  username: z.string().min(3).max(80).regex(/^[a-zA-Z0-9._-]+$/).transform((v) => v.toLowerCase()),
  displayName: z.string().min(1).max(160),
  password: z.string().min(12).max(200),
  roles: z.array(z.string().min(1).max(50)).min(1),
});

const updateAccess = z.object({
  roles: z.array(z.string().min(1).max(50)).min(1),
  status: z.enum(['ACTIVE', 'DISABLED', 'LOCKED']),
});

usersRouter.patch('/:userId/password', async (req, res, next) => {
  try {
    const { userId } = z.object({ userId: z.string().uuid() }).parse(req.params);
    const { password } = z.object({ password: z.string().min(12).max(200) }).parse(req.body);
    if (userId === req.auth!.userId) throw new ApiError(400, 'USE_CHANGE_PASSWORD', 'Use My Account to change your own password with the current password');
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User does not exist');
    await prisma.user.update({ where: { id: userId }, data: { passwordHash: await argon2.hash(password, { type: argon2.argon2id }), tokenVersion: { increment: 1 } } });
    await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'user.password.reset', resourceType: 'user', resourceId: userId, ipAddress: req.ip, metadata: {} } });
    res.status(204).send();
  } catch (error) { next(error); }
});

usersRouter.patch('/:userId/access', async (req, res, next) => {
  try {
    const { userId } = z.object({ userId: z.string().uuid() }).parse(req.params);
    const input = updateAccess.parse(req.body);
    if (userId === req.auth!.userId && (input.status !== 'ACTIVE' || !input.roles.includes('SYSTEM_ADMIN'))) {
      throw new ApiError(400, 'SELF_LOCKOUT', 'You cannot disable yourself or remove your own system administrator role');
    }
    const roles = await prisma.role.findMany({ where: { name: { in: input.roles } } });
    if (roles.length !== new Set(input.roles).size) throw new ApiError(400, 'INVALID_ROLE', 'One or more roles do not exist');
    const user = await prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId } });
      await tx.userRole.createMany({ data: roles.map((role) => ({ userId, roleId: role.id })) });
      return tx.user.update({ where: { id: userId }, data: { status: input.status, tokenVersion: { increment: 1 } }, select: { id: true, email: true, username: true, displayName: true, status: true } });
    });
    await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'user.access.update', resourceType: 'user', resourceId: userId, ipAddress: req.ip, metadata: input } });
    res.json({ data: { ...user, roles: input.roles } });
  } catch (error) { next(error); }
});

usersRouter.get('/', async (req, res, next) => {
  try {
    const query = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) }).parse(req.query);
    const [items, total] = await prisma.$transaction([
      prisma.user.findMany({ skip: (query.page - 1) * query.limit, take: query.limit, orderBy: { createdAt: 'desc' }, select: { id: true, email: true, username: true, displayName: true, status: true, createdAt: true, roles: { select: { role: { select: { name: true } } } } } }),
      prisma.user.count(),
    ]);
    res.json({ data: items.map((u) => ({ ...u, roles: u.roles.map(({ role }) => role.name) })), meta: { ...query, total } });
  } catch (error) { next(error); }
});

usersRouter.post('/', async (req, res, next) => {
  try {
    const input = createUser.parse(req.body);
    const roles = await prisma.role.findMany({ where: { name: { in: input.roles } } });
    if (roles.length !== input.roles.length) throw new ApiError(400, 'INVALID_ROLE', 'One or more roles do not exist');
    const user = await prisma.user.create({ data: { email: input.email, username: input.username, displayName: input.displayName, passwordHash: await argon2.hash(input.password, { type: argon2.argon2id }), roles: { create: roles.map((role) => ({ roleId: role.id })) } }, select: { id: true, email: true, username: true, displayName: true, status: true, createdAt: true } });
    await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'user.create', resourceType: 'user', resourceId: user.id, ipAddress: req.ip, metadata: { roles: input.roles } } });
    res.status(201).json({ data: { ...user, roles: input.roles } });
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && error.code === 'P2002') return next(new ApiError(409, 'USER_EXISTS', 'Email or username already exists'));
    next(error);
  }
});

