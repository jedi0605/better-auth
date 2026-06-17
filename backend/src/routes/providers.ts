import { Router } from 'express'
import { requireAuth } from '../middleware/requireAuth.js'
import { prisma } from '../db.js'

const router = Router()

router.get('/api/providers', requireAuth, async (_req, res) => {
  const providers = await prisma.providers.findMany({
    orderBy: { created_at: 'asc' },
    select: { id: true, npi: true, name: true, specialty: true },
  })
  res.json(providers)
})

router.post('/api/providers', requireAuth, async (req, res) => {
  const { npi, name, specialty } = req.body as {
    npi?: string
    name?: string
    specialty?: string
  }

  if (!npi || !name) {
    res.status(400).json({ error: 'npi and name are required' })
    return
  }

  const existing = await prisma.providers.findUnique({ where: { npi } })
  if (existing) {
    res.status(409).json({ error: 'NPI already exists' })
    return
  }

  const provider = await prisma.providers.create({
    data: {
      id: crypto.randomUUID(),
      npi,
      name,
      specialty: specialty ?? null,
      created_at: new Date().toISOString(),
    },
    select: { id: true, npi: true, name: true, specialty: true },
  })

  res.status(201).json(provider)
})

export default router
