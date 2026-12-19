const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001'

function getToken() {
  return localStorage.getItem('houzeey_token')
}

// `status` is the HTTP code (0 = no connection). `fields` maps a field name to its problem,
// for forms that show errors beside each input.
export class ApiError extends Error {
  constructor(message, status, errors, code, field) {
    super(message)
    this.status = status
    this.code = code
    this.field = field || errors?.[0]?.field
    this.fields = Object.fromEntries((errors || (field ? [{ field, message }] : [])).map(e => [e.field, e.message]))
  }
}

async function request(path, options = {}) {
  const token = getToken()
  const headers = { ...options.headers }

  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
  }

  if (token) headers['Authorization'] = `Bearer ${token}`

  let res
  try {
    res = await fetch(`${BASE}${path}`, { ...options, headers })
  } catch {
    throw new ApiError('Could not reach Houzeey. Check your internet connection and try again.', 0)
  }
  const data = await res.json().catch(() => ({}))

  if (!res.ok) {
    // `signed_out` means this sign-in has ended, as opposed to a wrong password.
    if (data.signed_out && token && token === getToken()) {
      localStorage.removeItem('houzeey_token')
      localStorage.removeItem('houzeey_session')
      window.dispatchEvent(new Event('houzeey:signed-out'))
    }
    throw new ApiError(data.error || `Something went wrong (${res.status}). Please try again.`, res.status, data.errors, data.code, data.field)
  }
  return data
}

const get = (path) => request(path)
const post = (path, body) =>
  request(path, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body) })
const put = (path, body) =>
  request(path, { method: 'PUT', body: body instanceof FormData ? body : JSON.stringify(body) })
const del = (path) => request(path, { method: 'DELETE' })

function uploadDirectToStorage(uploadUrl, file, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', uploadUrl)
    xhr.setRequestHeader('Content-Type', contentType)
    xhr.upload.addEventListener('progress', event => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100))
    })
    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve()
      } else {
        reject(new Error(`Storage upload failed (${xhr.status}). Please retry.`))
      }
    })
    xhr.addEventListener('error', () => {
      reject(new Error('Could not reach video storage. Check bucket CORS allows this site and PUT uploads.'))
    })
    xhr.addEventListener('abort', () => reject(new Error('Video upload was cancelled.')))
    xhr.send(file)
  })
}

export const api = {
  // Auth
  auth: {
    register: (data) => post('/api/auth/register', data),
    login: (data) => post('/api/auth/login', data),
    logout: () => request('/api/auth/logout', { method: 'POST', keepalive: true }),
    me: () => get('/api/auth/me'),
    updateProfile: (data) => put('/api/auth/me', data),
    changePassword: (data) => post('/api/auth/change-password', data),
    forgotPassword: (email) => post('/api/auth/forgot-password', { email }),
    resetPassword: (token, password) => post('/api/auth/reset-password', { token, password }),
    deleteAccount: (password) => request('/api/auth/account', { method: 'DELETE', body: JSON.stringify({ password }) }),
  },

  // Listings
  listings: {
    list: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString()
      return get(`/api/listings${qs ? `?${qs}` : ''}`)
    },
    get: (id) => get(`/api/listings/${id}`),
    mine: () => get('/api/listings/my'),
    create: (formData) => post('/api/listings', formData),
    update: (id, data) => put(`/api/listings/${id}`, data),
    solicitor: (id) => get(`/api/listings/${id}/solicitor`),
    setSolicitor: (id, data) => put(`/api/listings/${id}/solicitor`, data),
    removeSolicitor: (id) => del(`/api/listings/${id}/solicitor`),
    delete: (id) => del(`/api/listings/${id}`),
  },

  growth: {
    shares: (listingId) => get(`/api/growth/listings/${listingId}/shares`),
    addShare: (listingId, post_url) => post(`/api/growth/listings/${listingId}/shares`, { post_url }),
    adminShares: (status = 'pending') => get(`/api/growth/admin/shares?status=${status}`),
    reviewShare: (id, data) => put(`/api/growth/admin/shares/${id}`, data),
    agentSignup: (data) => post('/api/growth/buyer-agents', data),
    adminAgents: (status = 'pending') => get(`/api/growth/admin/buyer-agents?status=${status}`),
    reviewAgent: (id, status) => put(`/api/growth/admin/buyer-agents/${id}`, { status }),
    importAgents: body => post('/api/growth/admin/buyer-agents/import', body),
    unsubscribe: (token) => post('/api/growth/unsubscribe', { token }),
    searches: () => get('/api/growth/searches'),
    addSearch: (data) => post('/api/growth/searches', data),
    deleteSearch: (id) => del(`/api/growth/searches/${id}`),
    setEmailMatches: (on) => put('/api/growth/email-matches', { email_matches: on }),
    network: () => get('/api/growth/network'),
    adminSocial: (status = 'todo') => get(`/api/growth/admin/social?status=${status}`),
    socialSweep: () => post('/api/growth/admin/social/sweep', {}),
    sendSocial: id => post(`/api/growth/admin/social/${id}/send`, {}),
    markSocial: (id, status) => put(`/api/growth/admin/social/${id}`, { status }),
  },
  solicitors: {
    list: (state) => get(`/api/solicitors${state ? `?state=${encodeURIComponent(state)}` : ''}`),
  },
  videos: {
    feed: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, value]) => value)).toString()
      return get(`/api/videos/feed${qs ? `?${qs}` : ''}`)
    },
    mine: () => get('/api/videos/mine'),
    status: (videoId) => get(`/api/videos/${videoId}/status`),
    playback: (videoId) => get(`/api/videos/${videoId}/playback`),
    createUploadUrl: (listingId, data) => post(`/api/videos/listings/${listingId}/upload-url`, data),
    completeUpload: (videoId) => post(`/api/videos/${videoId}/complete`, {}),
    uploadDirect: uploadDirectToStorage,
  },

  // Conversations + Messages
  conversations: {
    list: () => get('/api/conversations'),
    start: (data) => post('/api/conversations', data),
    messages: (id) => get(`/api/conversations/${id}/messages`),
    send: (id, content) => post(`/api/conversations/${id}/messages`, { content }),
  },

  // Users
  users: {
    get: (id) => get(`/api/users/${id}`),
    stats: () => get('/api/users/me/stats'),
    update: (formData) => put('/api/users/me', formData),
  },

  // Saved listings
  social: {
    feed: (params = {}) => get(`/api/social/feed?${new URLSearchParams(params)}`),
    states: () => get('/api/social/states'),
    like: (id) => post(`/api/social/listings/${id}/like`, {}),
    unlike: (id) => del(`/api/social/listings/${id}/like`),
    comments: (id) => get(`/api/social/listings/${id}/comments`),
    comment: (id, body) => post(`/api/social/listings/${id}/comments`, { body }),
    interest: (id, data) => post(`/api/social/listings/${id}/interest`, data),
    uninterest: (id) => del(`/api/social/listings/${id}/interest`),
    interested: (id) => get(`/api/social/listings/${id}/interested`),
    watched: (id) => post(`/api/social/listings/${id}/watched`, {}),
    addLive: (id, data) => post(`/api/social/listings/${id}/live`, data),
    setReplay: (id, liveId, replay_url) => put(`/api/social/listings/${id}/live/${liveId}/replay`, { replay_url }),
    removeLive: (id, liveId) => del(`/api/social/listings/${id}/live/${liveId}`),
    inviteLive: (id, liveId, userIds) => post(`/api/social/listings/${id}/live/${liveId}/invite`, { user_ids: userIds }),
  },

  // Houzeey Live rooms (owner streams from the browser, invited buyers watch and chat)
  live: {
    config: () => get('/api/live/config'),
    get: (liveId) => get(`/api/live/${liveId}`),
    start: (liveId) => post(`/api/live/${liveId}/start`, {}),
    end: (liveId) => post(`/api/live/${liveId}/end`, {}),
    chat: (liveId, after = 0) => get(`/api/live/${liveId}/chat?after=${after}`),
    send: (liveId, body) => post(`/api/live/${liveId}/chat`, { body }),
    hide: (liveId, messageId) => del(`/api/live/${liveId}/chat/${messageId}`),
    block: (liveId, userId) => post(`/api/live/${liveId}/block`, { user_id: userId }),
    unblock: (liveId, userId) => del(`/api/live/${liveId}/block/${userId}`),
    report: (liveId, reason, messageId) => post(`/api/live/${liveId}/report`, { reason, ...(messageId ? { message_id: messageId } : {}) }),
  },

  saved: {
    list: () => get('/api/saved'),
    save: (listingId) => post(`/api/saved/${listingId}`),
    unsave: (listingId) => del(`/api/saved/${listingId}`),
  },

  // Reviews
  reviews: {
    get: (userId) => userId
      ? get(`/api/reviews/${userId}`).then(d => ({ ...d, count: d.count ?? d.total ?? 0 }))
      : Promise.resolve({ reviews: [], avg_rating: 0, count: 0 }),
    submit: (data) => post('/api/reviews', data),
  },

  // Identity verification
  identity: {
    me: () => get('/api/identity/me'),
  },

  // Quick ID check through Didit
  idCheck: {
    start: () => post('/api/id-check/didit/start', {}),
    status: () => get('/api/id-check/didit/status'),
  },

  solicitorReviews: {
    get: (token) => get(`/api/solicitor-reviews/${encodeURIComponent(token)}`),
    submit: (token, data) => post(`/api/solicitor-reviews/${encodeURIComponent(token)}`, data),
  },

  // Inspections
  inspections: {
    slots: (listingId) => get(`/api/inspections/listing/${listingId}/slots`),
    forListing: (listingId) => get(`/api/inspections/listing/${listingId}`),
    mine: () => get('/api/inspections/mine'),
    received: () => get('/api/inspections/received'),
    addSlots: (listingId, slots) => post(`/api/inspections/listing/${listingId}/slots`, { slots }),
    book: (slotId, data) => post(`/api/inspections/book/${slotId}`, data),
    request: (listingId, data) => post(`/api/inspections/request/${listingId}`, data),
    confirm: (id) => post(`/api/inspections/${id}/confirm`, {}),
    decline: (id) => post(`/api/inspections/${id}/decline`, {}),
    setQuestions: (listingId, questions) => put(`/api/inspections/listing/${listingId}/questions`, { questions }),
    cancel: (id) => del(`/api/inspections/${id}`),
  },

  // Offers
  offers: {
    forListing: (listingId) => get(`/api/offers/listing/${listingId}`),
    mine: () => get('/api/offers/mine'),
    received: () => get('/api/offers/received'),
    get: (id) => get(`/api/offers/${id}`),
    submit: (data) => post('/api/offers', data),
    counter: (id, data) => post(`/api/offers/${id}/counter`, data),
    accept: (id) => post(`/api/offers/${id}/accept`, {}),
    reject: (id) => post(`/api/offers/${id}/reject`, {}),
    withdraw: (id) => post(`/api/offers/${id}/withdraw`, {}),
    pdf: (id) => `${BASE}/api/offers/${id}/pdf`,
    deal: (id) => get(`/api/offers/${id}/deal`),
    setSolicitor: (id, side, data) => put(`/api/offers/${id}/solicitors/${side}`, data),
    tick: (id, key, done) => put(`/api/offers/${id}/checklist/${key}`, { done }),
    handover: (id) => post(`/api/offers/${id}/handover`, {}),
  },

  // Settlement
  settlement: {
    get: (offerId) => get(`/api/settlement/${offerId}`),
    updateMilestone: (offerId, milestoneId, completed) =>
      put(`/api/settlement/${offerId}/milestone/${milestoneId}`, { completed }),
  },

  // Admin
  admin: {
    stats: () => get('/api/admin/stats'),
    users: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString()
      return get(`/api/admin/users${qs ? `?${qs}` : ''}`)
    },
    updateUser: (id, data) => put(`/api/admin/users/${id}`, data),
    deleteUser: (id) => del(`/api/admin/users/${id}`),
    listings: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString()
      return get(`/api/admin/listings${qs ? `?${qs}` : ''}`)
    },
    updateListing: (id, data) => put(`/api/admin/listings/${id}`, data),
    deleteListing: (id) => del(`/api/admin/listings/${id}`),
    solicitors: () => get('/api/admin/solicitors'),
    addSolicitor: (data) => post('/api/admin/solicitors', data),
    updateSolicitor: (id, data) => put(`/api/admin/solicitors/${id}`, data),
  },

  // Notifications
  notifications: {
    list: () => get('/api/notifications'),
    markRead: (id) => put(`/api/notifications/${id}/read`, {}),
    markAllRead: () => put('/api/notifications/read-all', {}),
  },

  // Support
  support: {
    mine: () => get('/api/support'),
    create: (data) => post('/api/support', data),
    adminAll: (status) => get(`/api/support/admin${status ? `?status=${status}` : ''}`),
    update: (id, data) => put(`/api/support/${id}`, data),
  },

  // Marketing
  marketing: {
    contacts: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString()
      return get(`/api/marketing/contacts${qs ? `?${qs}` : ''}`)
    },
    addContact: (data) => post('/api/marketing/contacts', data),
    importContacts: (contacts) => post('/api/marketing/contacts/import', { contacts }),
    deleteContact: (id) => del(`/api/marketing/contacts/${id}`),
    campaigns: () => get('/api/marketing/campaigns'),
    createCampaign: (data) => post('/api/marketing/campaigns', data),
    sendCampaign: (id) => post(`/api/marketing/campaigns/${id}/send`, {}),
  },
}
