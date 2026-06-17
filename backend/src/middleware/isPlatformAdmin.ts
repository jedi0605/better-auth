import type { Request, Response, NextFunction } from 'express'
import { prisma } from '../db.js'

const CAIPA_CLINIC_ID = '1'

export async function isPlatformAdmin(req: Request, res: Response, next: NextFunction) {
  const membership = await prisma.clinic_members.findFirst({
    where: { user_id: req.user.id, clinic_id: CAIPA_CLINIC_ID, role: 'caipa_admin', status: 'active' },
  })
  if (!membership) {
    res.status(403).json({ error: 'Forbidden' })
    return
  }
  next()
}
