import { Router } from 'express'
import { auth } from '../auth.js'
import { prisma } from '../db.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { isPlatformAdmin } from '../middleware/isPlatformAdmin.js'

const router = Router()

// POST /api/users
// 平台管理員建立 username-only 帳號（無 email）
router.post('/api/users', requireAuth, isPlatformAdmin, async (req, res) => {
  const { username, name, password } = req.body as {
    username?: string
    name?: string
    password?: string
  }

  if (!username || !name || !password) {
    res.status(400).json({ error: 'username, name, password are required' })
    return
  }

  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters' })
    return
  }

  const existing = await prisma.user.findFirst({ where: { username } })
  if (existing) {
    res.status(409).json({ error: 'Username already taken' })
    return
  }

  try {
    const result = await auth.api.signUpUsername({
      body: { username, name, password },
    })

    res.status(201).json({ message: 'User created', userId: result.user.id })
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Failed to create user'
    res.status(400).json({ error: message })
  }
})

export default router
