// Which homes may be published (live on Houzeey: shown, posted to social media and emailed to buyers).
// Everything else stays a private draft that only the owner can see.
//  - Only Queensland, New South Wales and Victoria for now.
//  - In NSW the contract of sale must be ready before the home is advertised, so the owner
//    must tick the contract box first.
//  - A test home for Apple App Review can never be published.

export const PUBLISH_STATES = ['QLD', 'NSW', 'VIC']
export const LIVE_STATUSES = ['active', 'under_offer']

export const NSW_CONTRACT_NOTICE = "Selling in NSW? Your contract of sale must be prepared by a solicitor or licensed conveyancer before you can advertise your home. You can save your listing as a draft until it's ready."
export const NSW_CONTRACT_TICK = 'My contract of sale is ready, with the required documents attached, and buyers can ask to see it.'
export const COMING_SOON = 'Coming soon to your state. Houzeey publishes homes in Queensland, New South Wales and Victoria for now. You can save your listing as a draft.'

const yes = v => [true, 'true', '1', 'on', 'yes'].includes(v)
// Form fields arrive as strings; undefined means "not sent".
export const parseTick = v => (v === undefined || v === null || v === '' ? null : yes(v))

// Why this home can't be live, or null if it can. listing needs state, contract_ready and review_only.
export function publishProblem(listing) {
  if (listing.review_only) return { code: 'review_only', error: 'This is a test home for Apple App Review. It can never be published.' }
  if (!PUBLISH_STATES.includes(listing.state)) return { code: 'state_not_open', error: COMING_SOON }
  if (listing.state === 'NSW' && !listing.contract_ready) {
    return { code: 'nsw_contract', error: `${NSW_CONTRACT_NOTICE} When it is, tick "${NSW_CONTRACT_TICK}"` }
  }
  return null
}
