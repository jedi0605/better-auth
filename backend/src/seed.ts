import 'dotenv/config'
import { auth } from './auth.js'
import { prisma } from './db.js'

const CAIPA_CLINIC_ID = '1'

async function seed() {
  const email = process.env.ADMIN_EMAIL
  const password = process.env.ADMIN_PASSWORD

  if (!email || !password) {
    console.error('ADMIN_EMAIL 和 ADMIN_PASSWORD 必須設定在 .env')
    process.exit(1)
  }

  // 1. Find or create admin user
  let adminUser = await prisma.user.findUnique({ where: { email } })
  if (!adminUser) {
    await auth.api.signUpEmail({
      body: { email, password, name: 'Platform Admin' },
    })
    adminUser = await prisma.user.findUnique({ where: { email } })
    console.log(`Admin 帳號建立成功：${email}`)
  } else {
    console.log(`Admin 帳號已存在：${email}`)
  }

  if (!adminUser) {
    console.error('無法取得 Admin 用戶，終止。')
    process.exit(1)
  }

  // 2. Ensure email is verified (requireEmailVerification blocks sign-in otherwise)
  if (!adminUser.emailVerified) {
    await prisma.user.update({
      where: { id: adminUser.id },
      data: { emailVerified: true },
    })
    console.log('Admin email 驗證已設定為 true')
  }

  // 3. Upsert CAIPA platform clinic
  await prisma.clinics.upsert({
    where: { id: CAIPA_CLINIC_ID },
    create: {
      id: CAIPA_CLINIC_ID,
      name: 'CAIPA 平台',
      created_at: new Date().toISOString(),
    },
    update: {},
  })
  console.log(`CAIPA 平台 Clinic (id='${CAIPA_CLINIC_ID}') 已確保存在`)

  // 4. Ensure admin is a caipa_admin member of the CAIPA clinic
  const existingMembership = await prisma.clinic_members.findFirst({
    where: { clinic_id: CAIPA_CLINIC_ID, user_id: adminUser.id },
  })

  if (!existingMembership) {
    await prisma.clinic_members.create({
      data: {
        id: crypto.randomUUID(),
        clinic_id: CAIPA_CLINIC_ID,
        user_id: adminUser.id,
        role: 'caipa_admin',
        joined_at: new Date().toISOString(),
      },
    })
    console.log(`Admin 已加入 CAIPA 平台 Clinic，角色：caipa_admin`)
  } else {
    console.log(`Admin 已是 CAIPA 平台 Clinic 成員，跳過。`)
  }

  process.exit(0)
}

seed().catch((err) => {
  console.error(err)
  process.exit(1)
})
