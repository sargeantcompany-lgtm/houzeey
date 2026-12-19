// Shared helpers for choosing a solicitor (sell wizard and My listings).
export const EMPTY_SOLICITOR = { choice: 'later', directory_id: '', confirmed: false, name: '', firm: '', email: '', phone: '', licence: '' }

// Problems with a solicitor choice, keyed by field name ({} when fine).
export function solicitorProblems(s) {
  const found = {}
  if (s.choice === 'list' && !s.directory_id) found.solicitor_directory_id = 'Choose a firm from the list.'
  else if (s.choice === 'list' && !s.confirmed) found.solicitor_directory_id = 'Tap Continue to confirm the firm you chose.'
  if (s.choice === 'now') {
    if (!s.name.trim()) found.solicitor_name = "Enter your solicitor or conveyancer's name."
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.email.trim())) found.solicitor_email = 'Enter their email, like name@lawfirm.com.au.'
  }
  return found
}

// The fields the server expects for a solicitor choice.
export function solicitorPayload(s) {
  if (s.choice === 'list') return { solicitor_choice: 'list', solicitor_directory_id: s.directory_id, solicitor_confirmed: s.confirmed ? 'true' : '' }
  if (s.choice === 'now') {
    return {
      solicitor_choice: 'now', solicitor_name: s.name.trim(), solicitor_firm: s.firm.trim(),
      solicitor_email: s.email.trim(), solicitor_phone: s.phone.trim(), solicitor_licence: s.licence.trim(),
    }
  }
  return { solicitor_choice: 'later' }
}

// Adam's wording: shown above the recommended list wherever it appears.
export const SOLICITOR_DISCLAIMER_TITLE = 'Recommended solicitors'
export const SOLICITOR_DISCLAIMER = 'These firms are suggestions only. You’re free to use any solicitor or conveyancer you choose. Houzeey isn’t a law firm and doesn’t give legal advice. Each firm is independent of Houzeey and is responsible for its own advice and work. Please check their fees and terms with them directly.'
export const REFERRAL_FEE_LINE = 'Houzeey may receive a referral fee from some firms on this list.'
export const confirmFirmText = firm => `You’re choosing ${firm}. They’re an independent firm, not part of Houzeey. Continue?`
