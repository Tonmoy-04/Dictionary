import type { NextFunction, Request, Response } from 'express'

export function authorizeAdmin(secret: string | undefined, authorizationHeader: string | undefined, adminHeader: unknown) {
  if (!secret) return { allowed: false, reason: 'ADMIN_SECRET is not configured' }
  const bearer = authorizationHeader?.replace(/^Bearer\s+/i, '')
  if (adminHeader !== secret && bearer !== secret) return { allowed: false, reason: 'Unauthorized' }
  return { allowed: true, reason: '' }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const result = authorizeAdmin(process.env.ADMIN_SECRET, req.headers.authorization, req.headers['x-admin-secret'])
  if (!result.allowed) {
    return res.status(result.reason.startsWith('ADMIN_SECRET') ? 503 : 401).json({ error: result.reason })
  }
  return next()
}
