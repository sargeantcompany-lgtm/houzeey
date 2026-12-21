// Which homes can be published. The server enforces the same rules (server/src/publishRules.js);
// keep the wording here and there the same.
export const PUBLISH_STATES = ['QLD', 'NSW', 'VIC']

export const NSW_CONTRACT_NOTICE = "Selling in NSW? Your contract of sale must be prepared by a solicitor or licensed conveyancer before you can advertise your home. You can save your listing as a draft until it's ready."
export const NSW_CONTRACT_TICK = 'My contract of sale is ready, with the required documents attached, and buyers can ask to see it.'
export const NSW_CONTRACT_PUBLIC = 'Contract of sale available. Message the owner to ask for a copy.'
export const COMING_SOON_TITLE = 'Coming soon to your state'
export const COMING_SOON_TEXT = 'Houzeey publishes homes in Queensland, New South Wales and Victoria for now. You can save your listing as a draft.'

export const canPublish = (state, contractReady) => PUBLISH_STATES.includes(state) && (state !== 'NSW' || Boolean(contractReady))
