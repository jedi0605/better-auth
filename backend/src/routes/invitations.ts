import { randomBytes } from 'crypto'
import { Router } from 'express'
import { auth } from '../auth.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { prisma } from '../db.js'
import { sendClinicAdminInvitation, sendDoctorInvitation } from '../email.js'
import { PLATFORM_ADMIN_ROLE, PLATFORM_CLINIC_ID } from '../constants.js'

const router = Router()

// POST /api/invitations
// Scenario A (slot already exists): { clinicMemberId, email }
// Scenario B (new invitation):      { clinicId, providerId, email, role }
router.post('/api/invitations', requireAuth, async (req, res) => {
  const body = req.body as {
    clinicMemberId?: string
    email?: string
    clinicId?: string
    providerId?: string
    role?: string
  }

  if (!body.email) {
    res.status(400).json({ error: 'email is required' })
    return
  }

  let clinicMemberId: string

  if (body.clinicMemberId) {
    // Scenario A: slot already exists
    const slot = await prisma.clinic_members.findUnique({
      where: { id: body.clinicMemberId },
      include: { clinics: true },
    })

    if (!slot || slot.status !== 'pending' || slot.user_id !== null) {
      res.status(400).json({ error: 'Invalid or already-active slot' })
      return
    }

    // Confirm the admin can manage this clinic
    const isAdmin =
      slot.clinic_id === PLATFORM_CLINIC_ID
        ? await prisma.clinic_members.findFirst({
            where: { user_id: req.user.id, clinic_id: PLATFORM_CLINIC_ID, role: PLATFORM_ADMIN_ROLE, status: 'active' },
          })
        : await prisma.clinic_members.findFirst({
            where: { user_id: req.user.id, clinic_id: slot.clinic_id, role: 'clinic_admin', status: 'active' },
          })

    if (!isAdmin) {
      res.status(403).json({ error: 'Forbidden' })
      return
    }

    await prisma.clinic_members.update({
      where: { id: slot.id },
      data: { invited_email: body.email },
    })

    clinicMemberId = slot.id

    const token = randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString()

    await prisma.invitations.create({
      data: {
        id: crypto.randomUUID(),
        token,
        clinic_member_id: clinicMemberId,
        invited_by: req.user.id,
        status: 'pending',
        expires_at: expiresAt,
        created_at: new Date().toISOString(),
      },
    })

    const acceptLink = `${process.env.FRONTEND_URL}/accept-invite.html?token=${token}`

    if (slot.role === 'clinic_admin') {
      await sendClinicAdminInvitation(body.email, slot.clinics.name, req.user.name, acceptLink)
    } else {
      await sendDoctorInvitation(body.email, slot.clinics.name, req.user.name, acceptLink)
    }
  } else {
    // Scenario B: new invitation; create the slot at the same time
    const { clinicId, providerId, role } = body

    if (!clinicId || !role) {
      res.status(400).json({ error: 'clinicId and role are required' })
      return
    }
    if (role !== 'clinic_admin' && role !== 'provider') {
      res.status(400).json({ error: 'role must be clinic_admin or provider' })
      return
    }

    // Confirm the caller is a platform admin or clinic admin
    const isPlatformAdmin = await prisma.clinic_members.findFirst({
      where: { user_id: req.user.id, clinic_id: PLATFORM_CLINIC_ID, role: PLATFORM_ADMIN_ROLE, status: 'active' },
    })
    const isClinicAdmin = await prisma.clinic_members.findFirst({
      where: { user_id: req.user.id, clinic_id: clinicId, role: 'clinic_admin', status: 'active' },
    })

    if (!isPlatformAdmin && !isClinicAdmin) {
      res.status(403).json({ error: 'Forbidden' })
      return
    }

    // Inviting a clinic_admin requires platform-admin permission
    if (role === 'clinic_admin' && !isPlatformAdmin) {
      res.status(403).json({ error: 'Only platform admins can invite clinic admins' })
      return
    }

    if (role === 'provider' && !providerId) {
      res.status(400).json({ error: 'providerId is required for provider role' })
      return
    }

    const clinic = await prisma.clinics.findUnique({ where: { id: clinicId } })
    if (!clinic) {
      res.status(400).json({ error: 'Clinic not found' })
      return
    }

    const newMember = await prisma.clinic_members.create({
      data: {
        id: crypto.randomUUID(),
        clinic_id: clinicId,
        user_id: null,
        invited_email: body.email,
        status: 'pending',
        role,
        provider_id: providerId ?? null,
        joined_at: new Date().toISOString(),
      },
    })

    clinicMemberId = newMember.id

    const token = randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString()

    await prisma.invitations.create({
      data: {
        id: crypto.randomUUID(),
        token,
        clinic_member_id: clinicMemberId,
        invited_by: req.user.id,
        status: 'pending',
        expires_at: expiresAt,
        created_at: new Date().toISOString(),
      },
    })

    const acceptLink = `${process.env.FRONTEND_URL}/accept-invite.html?token=${token}`

    if (role === 'clinic_admin') {
      await sendClinicAdminInvitation(body.email, clinic.name, req.user.name, acceptLink)
    } else {
      await sendDoctorInvitation(body.email, clinic.name, req.user.name, acceptLink)
    }
  }

  res.status(201).json({ message: 'Invitation sent' })
})

router.get('/api/invitations/:token', async (req, res) => {
  const raw = req.params['token']
  const token = typeof raw === 'string' ? raw : undefined
  if (!token) {
    res.status(400).json({ error: 'Invalid token' })
    return
  }

  const invitation = await prisma.invitations.findUnique({
    where: { token },
    include: {
      clinic_members: {
        include: {
          clinics: true,
          providers: true,
        },
      },
    },
  })

  if (!invitation) {
    res.status(400).json({ error: 'Invalid token' })
    return
  }
  if (invitation.status !== 'pending') {
    res.status(400).json({ error: 'Invitation already used' })
    return
  }
  if (new Date(invitation.expires_at) < new Date()) {
    res.status(400).json({ error: 'Invitation expired' })
    return
  }

  const member = invitation.clinic_members

  res.json({
    email: member.invited_email,
    role: member.role,
    clinicName: member.clinics.name,
    provider: member.providers
      ? {
          npi: member.providers.npi,
          name: member.providers.name,
          specialty: member.providers.specialty,
        }
      : null,
  })
})

router.post('/api/invitations/:token/accept', async (req, res) => {
  const raw = req.params['token']
  const token = typeof raw === 'string' ? raw : undefined
  if (!token) {
    res.status(400).json({ error: 'Invalid token' })
    return
  }

  const invitation = await prisma.invitations.findUnique({
    where: { token },
    include: { clinic_members: true },
  })

  if (
    !invitation ||
    invitation.status !== 'pending' ||
    new Date(invitation.expires_at) < new Date()
  ) {
    res.status(400).json({ error: 'Invalid or expired invitation' })
    return
  }

  const member = invitation.clinic_members
  const invitedEmail = member.invited_email

  if (!invitedEmail) {
    res.status(400).json({ error: 'Invitation has no associated email' })
    return
  }

  const { name, password } = req.body as { name?: string; password?: string }

  let user = await prisma.user.findUnique({ where: { email: invitedEmail } })

  if (!user) {
    if (!name || !password) {
      res.status(400).json({ error: 'name and password are required for new users' })
      return
    }
    await auth.api.signUpEmail({ body: { email: invitedEmail, password, name } })
    await prisma.user.update({
      where: { email: invitedEmail },
      data: { emailVerified: true },
    })
    user = await prisma.user.findUnique({ where: { email: invitedEmail } })
  }

  if (!user) {
    res.status(500).json({ error: 'Failed to create user' })
    return
  }

  // Require the signed-in or newly created user email to match the invitation
  if (user.email !== invitedEmail) {
    res.status(403).json({ error: 'Email does not match invitation' })
    return
  }

  await prisma.clinic_members.update({
    where: { id: member.id },
    data: { user_id: user.id, status: 'active' },
  })

  await prisma.invitations.update({
    where: { id: invitation.id },
    data: { status: 'accepted' },
  })

  res.json({ message: 'Invitation accepted' })
})

export default router
