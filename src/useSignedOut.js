import { useEffect, useReducer } from 'react'

// Re-renders the component when the server says this sign-in has ended (see api.js).
export function useSignedOut() {
  const [, refresh] = useReducer(n => n + 1, 0)
  useEffect(() => {
    window.addEventListener('houzeey:signed-out', refresh)
    return () => window.removeEventListener('houzeey:signed-out', refresh)
  }, [])
}
