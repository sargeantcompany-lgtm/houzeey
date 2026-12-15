import pool from './db.js'
import { sendAlertEmail } from './email.js'

/**
 * Create an in-app notification for a user.
 * type: 'offer' | 'application' | 'inspection' | 'message' | 'review' | 'verification' | 'system'
 */
export async function notify(userId, { type = 'system', title, body, link = null }) {
  try {
    await pool.query(
      'INSERT INTO notifications (user_id, type, title, body, link) VALUES ($1, $2, $3, $4, $5)',
      [userId, type, title, body, link]
    )
  } catch (err) {
    console.error('Failed to create notification:', err.message)
  }
}

/**
 * Bell notification plus an email. Never throws, so a mail problem can't block the action.
 */
export async function notifyAndEmail(userId, { type, title, body, link, buttonText = 'Open Houzeey' }) {
  await notify(userId, { type, title, body, link })
  try {
    const user = (await pool.query('SELECT name, email FROM users WHERE id = $1', [userId])).rows[0]
    if (!user) return
    await sendAlertEmail({
      to: user.email,
      subject: `Houzeey: ${title}`,
      heading: title,
      lines: [`Hi ${user.name},`, body].filter(Boolean),
      buttonText,
      path: link,
      footer: 'You are receiving this because you have a Houzeey account.',
    })
  } catch (err) {
    console.error('Alert email failed:', err.message)
  }
}
