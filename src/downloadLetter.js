import { api } from './api'
import { toast } from './craft/ui'

export async function downloadLetter(id) {
  try {
    const res = await fetch(api.offers.pdf(id), { headers: { Authorization: `Bearer ${localStorage.getItem('houzeey_token')}` } })
    if (!res.ok) throw new Error()
    const url = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = url; a.download = 'houzeey-letter-of-offer.pdf'; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  } catch { toast('Could not download the letter of offer') }
}
