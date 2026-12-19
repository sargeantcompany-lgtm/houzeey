import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'

// The link at the bottom of every listing email. One click unsubscribes; no sign-in needed.
export default function Unsubscribe() {
  const [params] = useSearchParams()
  const token = params.get('t') || ''
  const [state, setState] = useState({ status: token ? 'working' : 'error', message: token ? '' : 'This unsubscribe link is missing its code.' })

  useEffect(() => {
    if (!token) return undefined
    let live = true
    api.growth.unsubscribe(token)
      .then(r => live && setState({ status: 'done', kind: r.kind }))
      .catch(e => live && setState({ status: 'error', message: e.message }))
    return () => { live = false }
  }, [token])

  return (
    <section className="page-intro">
      <div className="container" style={{ maxWidth: 640 }}>
        {state.status === 'working' && <><h1>Unsubscribing…</h1><p className="muted">One moment.</p></>}
        {state.status === 'done' && (
          <>
            <h1>You&apos;re unsubscribed</h1>
            <p className="muted">
              {state.kind === 'agent'
                ? "We won't email you new listings any more."
                : "We won't email you matching homes any more. You'll still see matches in your Houzeey notifications. You can turn emails back on in Smart Match."}
            </p>
            <p><Link className="btn btn-outline" to="/">Go to Houzeey</Link></p>
          </>
        )}
        {state.status === 'error' && (
          <>
            <h1>We couldn&apos;t unsubscribe you</h1>
            <p className="muted">{state.message} Email <a href="mailto:hello@houzeey.com?subject=Unsubscribe">hello@houzeey.com</a> and we&apos;ll do it for you.</p>
          </>
        )}
      </div>
    </section>
  )
}
