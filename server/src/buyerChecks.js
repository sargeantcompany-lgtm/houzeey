import pool from './db.js'

// What a buyer needs before they can register interest, request an inspection or join a
// live open home: a verified ID (the Didit check) and the 3 standard buyer questions answered.
export const ANSWER_MAX = 500

export const VERIFY_ID_ERROR = {
  error: 'Verify your ID first. It takes about 2 minutes, and the owner knows every buyer is real.',
  code: 'verify_id',
}
export const BUYER_PROFILE_ERROR = {
  error: 'Answer the three buyer questions first: finance, settlement and whether you need to sell first.',
  code: 'buyer_profile',
}

export async function buyerStatus(userId) {
  const u = (await pool.query(
    'SELECT name, verified, buyer_finance, buyer_settle, buyer_sell_first FROM users WHERE id = $1',
    [userId]
  )).rows[0]
  return {
    name: u?.name,
    verified: !!u?.verified,
    profileDone: !!(u && u.buyer_finance && u.buyer_settle && u.buyer_sell_first !== null),
  }
}

// Pairs each of the owner's questions with the buyer's answer. Returns { answers } or { error }.
export function pairAnswers(questions, given) {
  const list = Array.isArray(questions) ? questions : []
  const raw = Array.isArray(given) ? given : []
  const answers = list.map((q, i) => ({ q, a: String(raw[i] ?? '').trim() }))
  if (answers.some(x => !x.a)) return { error: "Answer each of the owner's questions.", code: 'answers' }
  if (answers.some(x => x.a.length > ANSWER_MAX)) return { error: `Keep each answer under ${ANSWER_MAX} characters.`, code: 'answers' }
  return { answers }
}
