import type { Request, Response, NextFunction } from 'express'
import { prisma } from '../db.js'
import { PLATFORM_ADMIN_ROLE, PLATFORM_CLINIC_ID } from '../constants.js'

export async function isPlatformAdmin(req: Request, res: Response, next: NextFunction) {
  const membership = await prisma.clinic_members.findFirst({
    where: {
      user_id: req.user.id,
      clinic_id: PLATFORM_CLINIC_ID,
      role: PLATFORM_ADMIN_ROLE,
      status: 'active',
    },
  })
  if (!membership) {
    res.status(403).json({ error: 'Forbidden' })
    return
  }
  next()
}
