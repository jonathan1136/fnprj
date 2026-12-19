import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ApiError } from '../errors.js';
import { authenticate, authorize } from '../middleware/auth.js';

export const accessRouter = Router();
accessRouter.use(authenticate, authorize('users.manage'));

const roleInput = z.object({
  name: z.string().min(2).max(50).regex(/^[A-Z][A-Z0-9_]*$/),
  description: z.string().max(500).optional().default(''),
  permissionCodes: z.array(z.string()).default([]),
});
const permissionInput = z.object({ code: z.string().min(3).max(100).regex(/^[a-z][a-z0-9._:-]+$/), description: z.string().max(500).optional().default('') });

accessRouter.get('/roles', async (_req, res, next) => {
  try {
    const roles = await prisma.role.findMany({ orderBy: { name: 'asc' }, include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } } });
    res.json({ data: roles.map((role) => ({ id: role.id, name: role.name, description: role.description, userCount: role._count.users, permissions: role.permissions.map(({ permission }) => permission.code) })) });
  } catch (error) { next(error); }
});

async function resolvePermissions(codes: string[]) {
  const unique = [...new Set(codes)];
  const permissions = await prisma.permission.findMany({ where: { code: { in: unique } } });
  if (permissions.length !== unique.length) throw new ApiError(400, 'INVALID_PERMISSION', 'One or more permissions do not exist');
  return permissions;
}

accessRouter.post('/roles', async (req, res, next) => {
  try {
    const input = roleInput.parse(req.body);
    const permissions = await resolvePermissions(input.permissionCodes);
    const role = await prisma.role.create({ data: { name: input.name, description: input.description, permissions: { create: permissions.map((permission) => ({ permissionId: permission.id })) } } });
    res.status(201).json({ data: { ...role, permissions: input.permissionCodes, userCount: 0 } });
  } catch (error: unknown) { if (typeof error === 'object' && error && 'code' in error && error.code === 'P2002') return next(new ApiError(409, 'ROLE_EXISTS', 'Role already exists')); next(error); }
});

accessRouter.put('/roles/:roleId', async (req, res, next) => {
  try {
    const { roleId } = z.object({ roleId: z.string().uuid() }).parse(req.params);
    const input = roleInput.parse(req.body);
    const existing = await prisma.role.findUnique({ where: { id: roleId } });
    if (!existing) throw new ApiError(404, 'ROLE_NOT_FOUND', 'Role does not exist');
    if (existing.name === 'SYSTEM_ADMIN' && (input.name !== 'SYSTEM_ADMIN' || !input.permissionCodes.includes('users.manage'))) throw new ApiError(400, 'ADMIN_PERMISSION_REQUIRED', 'SYSTEM_ADMIN name and users.manage permission are protected');
    const permissions = await resolvePermissions(input.permissionCodes);
    const role = await prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      await tx.rolePermission.createMany({ data: permissions.map((permission) => ({ roleId, permissionId: permission.id })) });
      return tx.role.update({ where: { id: roleId }, data: { name: input.name, description: input.description } });
    });
    res.json({ data: { ...role, permissions: input.permissionCodes } });
  } catch (error) { next(error); }
});

accessRouter.get('/permissions', async (_req, res, next) => {
  try { res.json({ data: await prisma.permission.findMany({ orderBy: { code: 'asc' } }) }); } catch (error) { next(error); }
});
accessRouter.post('/permissions', async (req, res, next) => {
  try { const input = permissionInput.parse(req.body); res.status(201).json({ data: await prisma.permission.create({ data: input }) }); }
  catch (error: unknown) { if (typeof error === 'object' && error && 'code' in error && error.code === 'P2002') return next(new ApiError(409, 'PERMISSION_EXISTS', 'Permission already exists')); next(error); }
});

const aclInput = z.object({ userId: z.string().uuid(), permissionCode: z.string(), resourceType: z.string().min(1).max(80), resourceId: z.string().min(1).max(100).default('*'), effect: z.enum(['ALLOW', 'DENY']) });
accessRouter.get('/acl', async (req, res, next) => {
  try {
    const query = z.object({ userId: z.string().uuid().optional() }).parse(req.query);
    const entries = await prisma.accessControlEntry.findMany({ where: query.userId ? { userId: query.userId } : {}, orderBy: { createdAt: 'desc' }, include: { user: { select: { displayName: true, username: true } }, permission: true } });
    res.json({ data: entries.map((entry) => ({ id: entry.id, userId: entry.userId, user: entry.user, permission: entry.permission.code, resourceType: entry.resourceType, resourceId: entry.resourceId, effect: entry.effect, createdAt: entry.createdAt })) });
  } catch (error) { next(error); }
});
accessRouter.post('/acl', async (req, res, next) => {
  try {
    const input = aclInput.parse(req.body);
    if (input.userId === req.auth!.userId && input.permissionCode === 'users.manage' && input.resourceType === '*' && input.resourceId === '*' && input.effect === 'DENY') {
      throw new ApiError(400, 'SELF_LOCKOUT', 'You cannot deny your own global users.manage permission');
    }
    const permission = await prisma.permission.findUnique({ where: { code: input.permissionCode } });
    if (!permission) throw new ApiError(400, 'INVALID_PERMISSION', 'Permission does not exist');
    const entry = await prisma.accessControlEntry.upsert({ where: { userId_permissionId_resourceType_resourceId: { userId: input.userId, permissionId: permission.id, resourceType: input.resourceType, resourceId: input.resourceId } }, update: { effect: input.effect, createdById: req.auth!.userId }, create: { userId: input.userId, permissionId: permission.id, resourceType: input.resourceType, resourceId: input.resourceId, effect: input.effect, createdById: req.auth!.userId } });
    res.status(201).json({ data: entry });
  } catch (error) { next(error); }
});
accessRouter.delete('/acl/:entryId', async (req, res, next) => {
  try { const { entryId } = z.object({ entryId: z.string().uuid() }).parse(req.params); await prisma.accessControlEntry.delete({ where: { id: entryId } }); res.status(204).send(); } catch (error) { next(error); }
});
