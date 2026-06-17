import type { Request, Response, NextFunction } from 'express'
import { fromNodeHeaders } from 'better-auth/node'
import { auth } from '../auth.js'

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
    const result = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) })
    if (!result) {
        res.status(401).json({ error: 'Unauthorized' })
        return
    }
    req.user = {
        id: result.user.id,
        name: result.user.name,
        email: result.user.email ?? null,
        emailVerified: result.user.emailVerified,
        image: result.user.image ?? null,
        createdAt: result.user.createdAt,
        updatedAt: result.user.updatedAt,
    }
    next()
}
