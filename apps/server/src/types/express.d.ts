declare namespace Express {
  interface Request {
    auth?: {
      userId: string;
      roles: string[];
      permissions: string[];
      acl: Array<{ permission: string; resourceType: string; resourceId: string; effect: 'ALLOW' | 'DENY' }>;
      tokenVersion: number;
    };
  }
}

