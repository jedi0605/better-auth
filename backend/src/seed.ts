import 'dotenv/config'
import { auth } from './auth.js'
import { prisma } from './db.js'
import { PLATFORM_ADMIN_ROLE, PLATFORM_CLINIC_ID, PLATFORM_CLINIC_NAME } from './constants.js'

async function seed() {
  const email = process.env.ADMIN_EMAIL
  const password = process.env.ADMIN_PASSWORD

  if (!email || !password) {
    console.error('ADMIN_EMAIL and ADMIN_PASSWORD must be set in .env')
    process.exit(1)
  }

  // 1. Find or create admin user
  let adminUser = await prisma.user.findUnique({ where: { email } })
  if (!adminUser) {
    await auth.api.signUpEmail({
      body: { email, password, name: 'Platform Admin' },
    })
    adminUser = await prisma.user.findUnique({ where: { email } })
    console.log(`Admin account created: ${email}`)
  } else {
    console.log(`Admin account already exists: ${email}`)
  }

  if (!adminUser) {
    console.error('Unable to load the admin user; aborting.')
    process.exit(1)
  }

  // 2. Ensure email is verified (requireEmailVerification blocks sign-in otherwise)
  if (!adminUser.emailVerified) {
    await prisma.user.update({
      where: { id: adminUser.id },
      data: { emailVerified: true },
    })
    console.log('Admin email marked as verified')
  }

  // 3. Upsert the sentinel platform clinic
  await prisma.clinics.upsert({
    where: { id: PLATFORM_CLINIC_ID },
    create: {
      id: PLATFORM_CLINIC_ID,
      name: PLATFORM_CLINIC_NAME,
      created_at: new Date().toISOString(),
    },
    update: {},
  })
  console.log(`Platform Clinic (id='${PLATFORM_CLINIC_ID}') is present`)

  // 4. Ensure admin is a platform_admin member of the platform clinic
  const existingMembership = await prisma.clinic_members.findFirst({
    where: { clinic_id: PLATFORM_CLINIC_ID, user_id: adminUser.id },
  })

  if (!existingMembership) {
    await prisma.clinic_members.create({
      data: {
        id: crypto.randomUUID(),
        clinic_id: PLATFORM_CLINIC_ID,
        user_id: adminUser.id,
        role: PLATFORM_ADMIN_ROLE,
        joined_at: new Date().toISOString(),
      },
    })
    console.log(`Admin added to Platform Clinic as ${PLATFORM_ADMIN_ROLE}`)
  } else {
    console.log('Admin is already a Platform Clinic member; skipping.')
  }

  process.exit(0)
}

seed().catch((err) => {
  console.error(err)
  process.exit(1)
})
