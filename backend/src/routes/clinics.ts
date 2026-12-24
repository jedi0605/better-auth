import { Router } from 'express'
import { requireAuth } from '../middleware/requireAuth.js'
import { isPlatformAdmin } from '../middleware/isPlatformAdmin.js'
import { isClinicAdmin } from '../middleware/isClinicAdmin.js'
import { prisma } from '../db.js'
import { PLATFORM_CLINIC_ID } from '../constants.js'

const router = Router()

router.post('/api/clinics', requireAuth, isPlatformAdmin, async (req, res) => {
  const { name, address, phone } = req.body as {
    name?: string
    address?: string
    phone?: string
  }
  if (!name) {
    res.status(400).json({ error: 'name is required' })
    return
  }
  const clinic = await prisma.clinics.create({
    data: {
      id: crypto.randomUUID(),
      name,
      address: address ?? null,
      phone: phone ?? null,
      created_at: new Date().toISOString(),
    },
  })
  res.status(201).json(clinic)
})

router.get('/api/clinics', requireAuth, isPlatformAdmin, async (_req, res) => {
  const clinics = await prisma.clinics.findMany({
    where: { id: { not: PLATFORM_CLINIC_ID } },
    orderBy: { created_at: 'asc' },
  })
  res.json(clinics)
})

// List active members
router.get('/api/clinics/:clinicId/members', requireAuth, isClinicAdmin, async (req, res) => {
  const clinicId = req.params['clinicId'] as string
  const members = await prisma.clinic_members.findMany({
    where: { clinic_id: clinicId, status: 'active', user_id: { not: null } },
    include: { providers: { select: { npi: true, name: true, specialty: true } } },
  })

  const userIds = members.map(m => m.user_id).filter((id): id is string => id !== null)
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true, email: true },
  })
  const userMap = new Map(users.map(u => [u.id, u]))

  res.json(
    members.map(m => ({
      id: m.id,
      role: m.role,
      specialty: m.specialty,
      license_no: m.license_no,
      joined_at: m.joined_at,
      provider: m.providers ?? null,
      user: {
        id: m.user_id,
        name: userMap.get(m.user_id ?? '')?.name ?? '',
        email: userMap.get(m.user_id ?? '')?.email ?? '',
      },
    })),
  )
})

// List pending slots (used by invite.html)
router.get('/api/clinics/:clinicId/members/pending', requireAuth, isClinicAdmin, async (req, res) => {
  const clinicId = req.params['clinicId'] as string
  const slots = await prisma.clinic_members.findMany({
    where: { clinic_id: clinicId, status: 'pending' },
    include: { providers: { select: { id: true, npi: true, name: true, specialty: true } } },
    orderBy: { joined_at: 'asc' },
  })

  res.json(
    slots.map(s => ({
      id: s.id,
      role: s.role,
      invited_email: s.invited_email,
      provider: s.providers ?? null,
    })),
  )
})

export default router
