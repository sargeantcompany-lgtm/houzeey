// Shared helpers for choosing a solicitor (sell wizard and My listings).
export const EMPTY_SOLICITOR = { choice: 'later', directory_id: '', name: '', firm: '', email: '', phone: '', licence: '' }

// Problems with a solicitor choice, keyed by field name ({} when fine).
export function solicitorProblems(s) {
  const found = {}
  if (s.choice === 'list' && !s.directory_id) found.solicitor_directory_id = 'Choose a firm from the list.'
  if (s.choice === 'now') {
    if (!s.name.trim()) found.solicitor_name = "Enter your solicitor or conveyancer's name."
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.email.trim())) found.solicitor_email = 'Enter their email, like name@lawfirm.com.au.'
  }
  return found
}

// The fields the server expects for a solicitor choice.
export function solicitorPayload(s) {
  if (s.choice === 'list') return { solicitor_choice: 'list', solicitor_directory_id: s.directory_id }
  if (s.choice === 'now') {
    return {
      solicitor_choice: 'now', solicitor_name: s.name.trim(), solicitor_firm: s.firm.trim(),
      solicitor_email: s.email.trim(), solicitor_phone: s.phone.trim(), solicitor_licence: s.licence.trim(),
    }
  }
  return { solicitor_choice: 'later' }
}
