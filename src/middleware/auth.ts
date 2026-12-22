import type { Request, Response, NextFunction } from 'express';

export interface LocalAuthUser {
  uid: string;
  email?: string;
}

export interface AuthRequest extends Request {
  user?: LocalAuthUser;
}

const DEFAULT_LOCAL_USER: LocalAuthUser = {
  uid: 'local-default',
  email: 'local@foundrycast.erp',
};

export const requireAuth = (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): void => {
  req.user = DEFAULT_LOCAL_USER;
  next();
};
