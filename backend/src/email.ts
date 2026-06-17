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
    subject: '請驗證您的 Email',
    html: `<p>請點擊以下連結驗證您的帳號：</p><p><a href="${link}">${link}</a></p>`,
  })
}

export async function sendPasswordResetEmail(to: string, link: string) {
  console.log('[email] sendPasswordResetEmail to:', to, 'link:', link)
  await transporter.sendMail({
    from: FROM,
    to,
    subject: '重設您的密碼',
    html: `<p>請點擊以下連結重設密碼（1 小時內有效）：</p><p><a href="${link}">${link}</a></p><p>若非您本人申請，請忽略此信。</p>`,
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
    subject: `您已受邀成為 ${clinicName} 的管理員`,
    html: `<p>${inviterName} 邀請您成為 <strong>${clinicName}</strong> 的診所管理員。</p><p><a href="${acceptLink}">接受邀請</a></p>`,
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
    subject: `${inviterName} 邀請您加入 ${clinicName}`,
    html: `<p>${inviterName} 邀請您加入 <strong>${clinicName}</strong>。</p><p><a href="${acceptLink}">接受邀請</a></p>`,
  })
}

export async function sendMfaOtp(to: string, code: string) {
  await transporter.sendMail({
    from: FROM,
    to,
    subject: '您的登入驗證碼',
    html: `<p>您的驗證碼為：</p><h2>${code}</h2><p>驗證碼將於 10 分鐘後失效。</p>`,
  })
}
