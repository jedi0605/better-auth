import nodemailer from 'nodemailer'

const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST,
  port: Number(process.env.EMAIL_PORT),
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
})

const FROM = process.env.EMAIL_FROM ?? process.env.EMAIL_USER

export async function sendVerificationEmail(to: string, link: string) {
  await transporter.sendMail({
    from: FROM,
    to,
    subject: 'Verify your email',
    html: `<p>Click the link below to verify your account:</p><p><a href="${link}">${link}</a></p>`,
  })
}

export async function sendPasswordResetEmail(to: string, link: string) {
  console.log('[email] sendPasswordResetEmail to:', to, 'link:', link)
  await transporter.sendMail({
    from: FROM,
    to,
    subject: 'Reset your password',
    html: `<p>Click the link below to reset your password (valid for 1 hour):</p><p><a href="${link}">${link}</a></p><p>If you did not request this, you can ignore this email.</p>`,
  })
}

export async function sendClinicAdminInvitation(
  to: string,
  clinicName: string,
  inviterName: string,
  acceptLink: string,
) {
  await transporter.sendMail({
    from: FROM,
    to,
    subject: `You have been invited to administer ${clinicName}`,
    html: `<p>${inviterName} invited you to become a clinic admin for <strong>${clinicName}</strong>.</p><p><a href="${acceptLink}">Accept invitation</a></p>`,
  })
}

export async function sendDoctorInvitation(
  to: string,
  clinicName: string,
  inviterName: string,
  acceptLink: string,
) {
  await transporter.sendMail({
    from: FROM,
    to,
    subject: `${inviterName} invited you to join ${clinicName}`,
    html: `<p>${inviterName} invited you to join <strong>${clinicName}</strong>.</p><p><a href="${acceptLink}">Accept invitation</a></p>`,
  })
}

export async function sendMfaOtp(to: string, code: string) {
  await transporter.sendMail({
    from: FROM,
    to,
    subject: 'Your login verification code',
    html: `<p>Your verification code is:</p><h2>${code}</h2><p>This code expires in 10 minutes.</p>`,
  })
}
