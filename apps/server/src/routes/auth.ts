import argon2 from 'argon2';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ApiError } from '../errors.js';
import { authenticate, signAccessToken, signRefreshToken, verifyRefreshToken } from '../middleware/auth.js';

export const authRouter = Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, skipSuccessfulRequests: true });
const credentials = z.object({ identifier: z.string().min(3).max(320), password: z.string().min(8).max(200) });

authRouter.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const input = credentials.parse(req.body);
    const normalized = input.identifier.toLowerCase();
    const user = await prisma.user.findFirst({
      where: { OR: [{ email: normalized }, { username: normalized }] },
      include: { roles: { include: { role: true } } },
    });
    if (!user || user.status !== 'ACTIVE' || !(await argon2.verify(user.passwordHash, input.password))) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid username/email or password');
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }),
      prisma.auditLog.create({ data: { actorId: user.id, action: 'auth.login', resourceType: 'user', resourceId: user.id, ipAddress: req.ip, userAgent: req.get('user-agent'), metadata: {} } }),
    ]);
    res.json({
      data: {
        accessToken: signAccessToken(user.id, user.tokenVersion),
        refreshToken: signRefreshToken(user.id, user.tokenVersion),
        tokenType: 'Bearer',
        user: { id: user.id, email: user.email, username: user.username, displayName: user.displayName, roles: user.roles.map(({ role }) => role.name) },
      },
    });
  } catch (error) { next(error); }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = z.object({ refreshToken: z.string().min(1) }).parse(req.body);
    const claims = verifyRefreshToken(refreshToken);
    if (claims.type !== 'refresh' || !claims.sub) throw new ApiError(401, 'INVALID_TOKEN', 'Invalid refresh token');
    const user = await prisma.user.findUnique({ where: { id: claims.sub } });
    if (!user || user.status !== 'ACTIVE' || user.tokenVersion !== claims.ver) throw new ApiError(401, 'INVALID_TOKEN', 'Refresh token is no longer valid');
    res.json({ data: { accessToken: signAccessToken(user.id, user.tokenVersion), tokenType: 'Bearer' } });
  } catch (error) {
    next(error instanceof ApiError ? error : new ApiError(401, 'INVALID_TOKEN', 'Refresh token is invalid or expired'));
  }
});

authRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { id: true, email: true, username: true, displayName: true, status: true, lastLoginAt: true } });
    res.json({ data: { ...user, roles: req.auth!.roles, permissions: req.auth!.permissions } });
  } catch (error) { next(error); }
});

authRouter.post('/change-password', authenticate, async (req, res, next) => {
  try {
    const input = z.object({
      currentPassword: z.string().min(1).max(200),
      newPassword: z.string().min(12).max(200),
    }).refine((value) => value.currentPassword !== value.newPassword, { message: 'New password must be different', path: ['newPassword'] }).parse(req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId } });
    if (!(await argon2.verify(user.passwordHash, input.currentPassword))) throw new ApiError(400, 'CURRENT_PASSWORD_INVALID', 'Current password is incorrect');
    const tokenVersion = user.tokenVersion + 1;
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash: await argon2.hash(input.newPassword, { type: argon2.argon2id }), tokenVersion } }),
      prisma.auditLog.create({ data: { actorId: user.id, action: 'auth.password.change', resourceType: 'user', resourceId: user.id, ipAddress: req.ip, userAgent: req.get('user-agent'), metadata: {} } }),
    ]);
    res.json({ data: { accessToken: signAccessToken(user.id, tokenVersion), refreshToken: signRefreshToken(user.id, tokenVersion), tokenType: 'Bearer' } });
  } catch (error) { next(error); }
});

authRouter.post('/logout-all', authenticate, async (req, res, next) => {
  try {
    await prisma.user.update({ where: { id: req.auth!.userId }, data: { tokenVersion: { increment: 1 } } });
    res.status(204).send();
  } catch (error) { next(error); }
});

