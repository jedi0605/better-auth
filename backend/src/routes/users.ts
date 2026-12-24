import { Router } from 'express'
import { auth } from '../auth.js'
import { prisma } from '../db.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { isPlatformAdmin } from '../middleware/isPlatformAdmin.js'

const router = Router()

// POST /api/users
// Platform admin creates a username-only account (no email)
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
    // better-auth's username plugin signs in by username, but account creation
    // still goes through signUpEmail. Use a placeholder address, then clear it
    // so the stored account remains username-only.
    const placeholderEmail = `${username}@users.invalid`
    const result = await auth.api.signUpEmail({
      body: { email: placeholderEmail, username, name, password },
    })

    await prisma.user.update({
      where: { id: result.user.id },
      data: { email: null, emailVerified: true },
    })

    res.status(201).json({ message: 'User created', userId: result.user.id })
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Failed to create user'
    res.status(400).json({ error: message })
  }
})

export default router
