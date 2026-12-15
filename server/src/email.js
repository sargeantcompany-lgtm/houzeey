import nodemailer from 'nodemailer'

export const EMAIL_FROM = process.env.SMTP_FROM || '"Houzeey" <hello@houzeey.com>'

export function isEmailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
}

export function getTransport() {
  if (!isEmailConfigured()) {
    throw new Error('Email delivery is unavailable because SMTP is not configured.')
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || '587'),
    secure: process.env.SMTP_SECURE === 'true',
    // Fail quickly if the host blocks mail ports, instead of hanging for two minutes.
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  })
}

// Logged at startup so a bad password or a blocked port shows up straight away.
export async function checkEmailConnection() {
  if (!isEmailConfigured()) {
    console.warn('[email] NOT CONFIGURED: set SMTP_HOST, SMTP_USER and SMTP_PASS.')
    return
  }
  try {
    await getTransport().verify()
    console.log(`[email] Ready: sending as ${process.env.SMTP_USER}`)
  } catch (err) {
    const hint = err.code === 'EAUTH'
      ? 'The login was refused. Check SMTP_USER and the Google app password in SMTP_PASS.'
      : 'Could not reach the mail server. Railway only allows SMTP on the Pro plan and above.'
    console.error(`[email] NOT WORKING (${err.code || err.message}). ${hint}`)
  }
}

export async function sendEmail({ to, subject, html, text }) {
  // Local development without SMTP: log the email (including any links) instead of failing.
  // Production still fails so nothing is silently skipped.
  if (!isEmailConfigured() && process.env.NODE_ENV !== 'production') {
    console.log(`[email not sent — SMTP not configured]\nTo: ${to}\nSubject: ${subject}\n${text || html}\n`)
    return
  }

  const transport = getTransport()

  await transport.sendMail({
    from: EMAIL_FROM,
    to,
    subject,
    html,
    text,
  })
}

export async function sendNotificationEmail(user, title, body, link) {
  if (!user?.email) return
  await sendEmail({
    to: user.email,
    subject: `Houzeey: ${title}`,
    html: `
      <div style="font-family: Inter, sans-serif; max-width: 500px; margin: 0 auto;">
        <h2 style="color: #1a5c28;">${title}</h2>
        <p>${body}</p>
        ${link ? `<a href="${process.env.CLIENT_URL || 'http://localhost:5173'}${link}" style="display:inline-block;padding:12px 24px;background:#3bb54a;color:#fff;border-radius:8px;text-decoration:none;font-weight:700;margin:16px 0;">View Details</a>` : ''}
        <p style="color:#9ca3af;font-size:0.85rem;margin-top:24px;">You're receiving this because you have an account at Houzeey. <a href="${process.env.CLIENT_URL || 'http://localhost:5173'}/profile" style="color:#3bb54a;">Manage notifications</a></p>
      </div>
    `,
  })
}
