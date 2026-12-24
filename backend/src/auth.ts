import { betterAuth } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { twoFactor, username } from 'better-auth/plugins'
import { prisma } from './db.js'
import { sendVerificationEmail, sendPasswordResetEmail, sendMfaOtp } from './email.js'

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: 'sqlite' }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  trustedOrigins: [
    process.env.FRONTEND_URL!,
    process.env.FRONTEND_URL!.replace('localhost', '127.0.0.1'),
  ],
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    sendResetPassword: async (data) => {
      await sendPasswordResetEmail(data.user.email, data.url)
    },
  },
  emailVerification: {
    sendVerificationEmail: async (data) => {
      await sendVerificationEmail(data.user.email, data.url)
    },
    autoSignInAfterVerification: true,
  },
  plugins: [
    username(),
    ...(process.env.MFA_ENABLED === 'true'
      ? [
          twoFactor({
            issuer: 'Clinic Platform',
            otpOptions: {
              sendOTP: async (data) => {
                await sendMfaOtp(data.user.email, data.otp)
              },
            },
          }),
        ]
      : []),
  ],
})
