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

export async function sendEmail({ to, replyTo, subject, html, text, headers }) {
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
    replyTo,
    subject,
    html,
    text,
    ...(headers ? { headers } : {}),
  })
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

// CLIENT_URL may list several origins; the first is the public website.
export function siteUrl() {
  return String(process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim().replace(/\/$/, '')
}

// A short branded email with one button. All text is escaped here.
export async function sendAlertEmail({ to, replyTo, subject, heading, lines, buttonText, path, footer }) {
  const url = `${siteUrl()}${path}`
  await sendEmail({
    to,
    replyTo,
    subject: subject.replace(/[\r\n]+/g, ' '),
    text: `${heading}\n\n${lines.join('\n\n')}\n\n${buttonText}: ${url}\n${footer ? `\n${footer}\n` : ''}`,
    html: `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#173b49">
      <h2 style="color:#1b6570;margin:0 0 12px">${escapeHtml(heading)}</h2>
      ${lines.map(line => `<p style="margin:0 0 12px;white-space:pre-wrap">${escapeHtml(line)}</p>`).join('')}
      <p style="margin:20px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#1b6570;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:700">${escapeHtml(buttonText)}</a></p>
      ${footer ? `<p style="color:#6b7b82;font-size:13px">${escapeHtml(footer)}</p>` : ''}
    </div>`,
  })
}
