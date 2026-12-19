import type { NextFunction, Request, Response } from 'express';
import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { ApiError } from '../errors.js';

type AccessClaims = JwtPayload & { sub: string; type: 'access'; ver: number };

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.header('authorization');
    if (!header?.startsWith('Bearer ')) throw new ApiError(401, 'UNAUTHENTICATED', 'Bearer token required');
    const claims = jwt.verify(header.slice(7), config.JWT_ACCESS_SECRET, { algorithms: ['HS256'] }) as AccessClaims;
    if (claims.type !== 'access' || !claims.sub) throw new ApiError(401, 'INVALID_TOKEN', 'Invalid access token');
    const user = await prisma.user.findUnique({
      where: { id: claims.sub },
      include: {
        roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
        aclEntries: { include: { permission: true } },
      },
    });
    if (!user || user.status !== 'ACTIVE' || user.tokenVersion !== claims.ver) {
      throw new ApiError(401, 'INVALID_TOKEN', 'Token is no longer valid');
    }
    req.auth = {
      userId: user.id,
      tokenVersion: user.tokenVersion,
      roles: user.roles.map(({ role }) => role.name),
      permissions: [...new Set(user.roles.flatMap(({ role }) => role.permissions.map(({ permission }) => permission.code)))],
      acl: user.aclEntries.map((entry) => ({ permission: entry.permission.code, resourceType: entry.resourceType, resourceId: entry.resourceId, effect: entry.effect })),
    };
    next();
  } catch (error) {
    if (error instanceof ApiError) return next(error);
    next(new ApiError(401, 'INVALID_TOKEN', 'Access token is invalid or expired'));
  }
}

export function authorize(...permissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(new ApiError(401, 'UNAUTHENTICATED', 'Authentication required'));
    const globalAcl = req.auth.acl.filter((entry) => entry.resourceType === '*' && entry.resourceId === '*');
    const allowed = permissions.every((permission) => {
      const entries = globalAcl.filter((entry) => entry.permission === permission);
      if (entries.some((entry) => entry.effect === 'DENY')) return false;
      return req.auth!.permissions.includes(permission) || entries.some((entry) => entry.effect === 'ALLOW');
    });
    if (!allowed) {
      return next(new ApiError(403, 'FORBIDDEN', 'Insufficient permissions'));
    }
    next();
  };
}

export function signAccessToken(userId: string, tokenVersion: number) {
  return jwt.sign({ type: 'access', ver: tokenVersion }, config.JWT_ACCESS_SECRET, {
    subject: userId,
    algorithm: 'HS256',
    expiresIn: config.ACCESS_TOKEN_TTL as SignOptions['expiresIn'],
    issuer: 'secureexam-server',
    audience: 'secureexam-apps',
  });
}

export function signRefreshToken(userId: string, tokenVersion: number) {
  return jwt.sign({ type: 'refresh', ver: tokenVersion }, config.JWT_REFRESH_SECRET, {
    subject: userId,
    algorithm: 'HS256',
    expiresIn: `${config.REFRESH_TOKEN_TTL_DAYS}d`,
    issuer: 'secureexam-server',
    audience: 'secureexam-apps',
  });
}

export function verifyRefreshToken(token: string) {
  return jwt.verify(token, config.JWT_REFRESH_SECRET, {
    algorithms: ['HS256'], issuer: 'secureexam-server', audience: 'secureexam-apps',
  }) as JwtPayload & { sub: string; type: string; ver: number };
}

