import { Router } from 'express'
import { requireAuth } from '../middleware/requireAuth.js'
import { prisma } from '../db.js'
import { PLATFORM_ADMIN_ROLE, PLATFORM_CLINIC_ID } from '../constants.js'

const router = Router()

router.get('/api/me', requireAuth, async (req, res) => {
  const memberships = await prisma.clinic_members.findMany({
    where: { user_id: req.user.id, status: 'active' },
    include: { clinics: true },
  })

  const isPlatformAdmin = memberships.some(
    m => m.clinic_id === PLATFORM_CLINIC_ID && m.role === PLATFORM_ADMIN_ROLE,
  )

  const clinics = memberships
    .filter(m => m.clinic_id !== PLATFORM_CLINIC_ID)
    .map(m => ({ id: m.clinics.id, name: m.clinics.name, role: m.role }))

  res.json({
    id: req.user.id,
    name: req.user.name,
    email: req.user.email,
    isPlatformAdmin,
    clinics,
  })
})

export default router
