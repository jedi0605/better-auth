import type { Request, Response, NextFunction } from 'express'
import { prisma } from '../db.js'

export async function isClinicAdmin(req: Request, res: Response, next: NextFunction) {
  const raw = req.params['clinicId']
  const clinicId = typeof raw === 'string' ? raw : undefined
  if (!clinicId) {
    res.status(400).json({ error: 'Missing clinicId param' })
    return
  }
  const membership = await prisma.clinic_members.findFirst({
    where: { user_id: req.user.id, clinic_id: clinicId, role: 'clinic_admin', status: 'active' },
  })
  if (!membership) {
    res.status(403).json({ error: 'Forbidden' })
    return
  }
  next()
}
