import { api } from './api.js'

const TOKEN_KEY = 'houzeey_token'
const SESSION_KEY = 'houzeey_session'

export async function register({ name, email, password, role, email_matches = false, website = '', form_ms }) {
  const { token, user } = await api.auth.register({ name, email, password, role, email_matches, website, form_ms })
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(SESSION_KEY, JSON.stringify(user))
  return user
}

export async function login({ email, password }) {
  const { token, user } = await api.auth.login({ email, password })
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(SESSION_KEY, JSON.stringify(user))
  return user
}

export function logout() {
  // Ends the session on the server too. The page doesn't need to wait for it.
  if (localStorage.getItem(TOKEN_KEY)) api.auth.logout().catch(() => {})
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(SESSION_KEY)
}

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function isLoggedIn() {
  return !!localStorage.getItem(TOKEN_KEY) && !!getSession()
}

// Where to go after signing in. Only paths on this site are allowed, so a link like
// /login?next=https://other-site.com can't send people somewhere else.
export function safeNext(value) {
  if (!value?.startsWith('/')) return '/'
  let url
  try {
    url = new URL(value, window.location.origin)
  } catch {
    return '/'
  }
  if (url.origin !== window.location.origin || /^\/(login|register)(\/|$)/.test(url.pathname)) return '/'
  return url.pathname + url.search + url.hash
}

export function authPath(page, next = window.location.pathname + window.location.search) {
  const target = safeNext(next)
  return target === '/' ? page : `${page}?next=${encodeURIComponent(target)}`
}
export const loginPath = next => authPath('/login', next)
export const registerPath = next => authPath('/register', next)

// api.js signs the person out if the server says the session has ended. Any other
// failure, such as no connection, leaves them signed in.
export async function refreshSession() {
  try {
    const user = await api.auth.me()
    localStorage.setItem(SESSION_KEY, JSON.stringify(user))
    return user
  } catch {
    return null
  }
}
