const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value) {
  return typeof value === 'string' && UUID.test(value)
}

// Rejects malformed ids in the URL with a 400 before they reach PostgreSQL.
export function checkIds(router, ...names) {
  for (const name of names) {
    router.param(name, (_req, res, next, value) => {
      if (!isUuid(value)) return res.status(400).json({ error: 'That id is not valid.' })
      next()
    })
  }
}
