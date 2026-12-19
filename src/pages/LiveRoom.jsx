import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import { canStream, play, publish } from '../liveWebrtc'
import FriendlyNotFound from '../components/FriendlyNotFound'
import './LiveRoom.css'

const when = iso => new Date(iso).toLocaleString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })

function camera(facing) {
  return navigator.mediaDevices.getUserMedia({
    video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: { echoCancellation: true, noiseSuppression: true },
  })
}

// The owner's side: camera preview, go live, flip camera, mute, end.
function OwnerStage({ room, onChange }) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const pubRef = useRef(null)
  const wakeRef = useRef(null)
  const [phase, setPhase] = useState('idle')
  const [facing, setFacing] = useState('environment')
  const [muted, setMuted] = useState(false)
  const [error, setError] = useState('')

  const show = stream => {
    streamRef.current = stream
    if (videoRef.current) videoRef.current.srcObject = stream
  }

  useEffect(() => () => {
    pubRef.current?.stop()
    streamRef.current?.getTracks().forEach(t => t.stop())
    wakeRef.current?.release?.().catch(() => {})
  }, [])

  async function turnOn() {
    setError('')
    try {
      show(await camera(facing))
      setPhase('preview')
    } catch {
      setError('Houzeey couldn’t use your camera. Allow camera and microphone access for this site in your browser settings, then try again.')
    }
  }

  async function goLive() {
    setError('')
    setPhase('connecting')
    try {
      const { publish_url: url } = await api.live.start(room.id)
      const pub = await publish(url, streamRef.current)
      pubRef.current = pub
      pub.pc.addEventListener('connectionstatechange', () => {
        if (['failed', 'disconnected'].includes(pub.pc.connectionState)) setPhase('lost')
        if (pub.pc.connectionState === 'connected') setPhase('live')
      })
      setPhase('live')
      onChange()
      try { wakeRef.current = await navigator.wakeLock?.request('screen') } catch { /* not supported */ }
    } catch (err) {
      setPhase('preview')
      setError(err.message || 'Could not start the live stream. Check your internet connection and try again.')
    }
  }

  async function reconnect() {
    pubRef.current?.stop()
    await goLive()
  }

  async function flip() {
    const next = facing === 'environment' ? 'user' : 'environment'
    try {
      const fresh = await camera(next)
      const newVideo = fresh.getVideoTracks()[0]
      const sender = pubRef.current?.pc.getSenders().find(s => s.track?.kind === 'video')
      if (sender) await sender.replaceTrack(newVideo)
      const old = streamRef.current
      old.getVideoTracks().forEach(t => { t.stop(); old.removeTrack(t) })
      fresh.getAudioTracks().forEach(t => t.stop())
      old.addTrack(newVideo)
      if (videoRef.current) videoRef.current.srcObject = old
      setFacing(next)
    } catch {
      setError('Couldn’t switch camera.')
    }
  }

  function toggleMute() {
    streamRef.current?.getAudioTracks().forEach(t => { t.enabled = muted })
    setMuted(!muted)
  }

  async function end() {
    if (!window.confirm('End the live open home for everyone?')) return
    pubRef.current?.stop()
    pubRef.current = null
    streamRef.current?.getTracks().forEach(t => t.stop())
    wakeRef.current?.release?.().catch(() => {})
    try { await api.live.end(room.id) } catch (err) { setError(err.message) }
    setPhase('ended')
    onChange()
  }

  if (room.status === 'ended' || phase === 'ended') {
    return <div className="live-stage live-stage-msg"><h2>Your live open home has finished</h2><p>Thanks for showing your home. You can add another one from your inspections page.</p></div>
  }
  if (!room.enabled) {
    return <div className="live-stage live-stage-msg"><h2>Houzeey Live isn’t switched on yet</h2><p>Use a Zoom or Google Meet link for now.</p></div>
  }
  if (!canStream()) {
    return <div className="live-stage live-stage-msg"><h2>This browser can’t stream video</h2><p>Open this page in Safari on an iPhone or Chrome on Android.</p></div>
  }

  const onAir = phase === 'live' || phase === 'lost'
  return (
    <div className="live-stage">
      <video ref={videoRef} className="live-video" autoPlay playsInline muted />
      {phase === 'idle' && <div className="live-overlay"><p>Check your camera before you go live.</p><button className="btn btn-primary" onClick={turnOn}>Turn on camera</button></div>}
      {onAir && <span className={`live-badge ${phase === 'lost' ? 'lost' : ''}`}>{phase === 'lost' ? 'Connection lost' : '● LIVE'}</span>}
      <div className="live-controls">
        {phase === 'preview' && <button className="btn btn-primary" onClick={goLive}>Go live</button>}
        {phase === 'connecting' && <button className="btn btn-primary" disabled>Connecting…</button>}
        {phase === 'lost' && <button className="btn btn-primary" onClick={reconnect}>Reconnect</button>}
        {phase !== 'idle' && <button className="btn btn-outline" onClick={flip}>Switch camera</button>}
        {phase !== 'idle' && <button className="btn btn-outline" onClick={toggleMute}>{muted ? 'Unmute' : 'Mute'}</button>}
        {onAir && <button className="btn live-end" onClick={end}>End live open home</button>}
      </div>
      {onAir && <p className="live-hint">Keep this page open and your screen on while you’re live.</p>}
      {error && <p className="form-error">{error}</p>}
    </div>
  )
}

// A buyer's side: plays the stream, retrying until the owner's video arrives.
function Player({ url }) {
  const videoRef = useRef(null)
  const [state, setState] = useState('connecting')
  const [muted, setMuted] = useState(true)

  useEffect(() => {
    let current = null
    let stopped = false
    let timer = null
    async function attempt() {
      try {
        current = await play(url)
        if (stopped) return current.stop()
        if (videoRef.current) videoRef.current.srcObject = current.stream
        setState('playing')
        current.pc.addEventListener('connectionstatechange', () => {
          if (['failed', 'disconnected'].includes(current.pc.connectionState) && !stopped) {
            setState('connecting')
            current.stop()
            timer = setTimeout(attempt, 3000)
          }
        })
      } catch {
        if (!stopped) timer = setTimeout(attempt, 4000)
      }
    }
    attempt()
    return () => { stopped = true; clearTimeout(timer); current?.stop() }
  }, [url])

  return (
    <div className="live-stage">
      <video ref={videoRef} className="live-video" autoPlay playsInline muted={muted} />
      {state === 'connecting' && <div className="live-overlay"><p>Connecting to the live video…</p></div>}
      {state === 'playing' && <span className="live-badge">● LIVE</span>}
      {state === 'playing' && muted && <button className="btn btn-primary live-sound" onClick={() => setMuted(false)}>Tap for sound</button>}
    </div>
  )
}

function ViewerStage({ room }) {
  if (!room.can_watch) {
    return room.reason === 'blocked'
      ? <div className="live-stage live-stage-msg"><h2>You can’t join this live open home</h2><p>The owner has removed you from their live open homes.</p></div>
      : <div className="live-stage live-stage-msg"><h2>Verify your ID to watch</h2><p>Live open homes are only for buyers with a verified ID.</p><Link className="btn btn-primary" to="/verify-identity">Verify my ID</Link></div>
  }
  if (room.status === 'ended') return <div className="live-stage live-stage-msg"><h2>This live open home has finished</h2><p>Ask the owner if you’d like to see the home in person.</p></div>
  if (room.status !== 'live' || !room.play_url) {
    return <div className="live-stage live-stage-msg"><h2>Starting {when(room.starts_at)}</h2><p>Keep this page open. The video starts here when the owner goes live.</p></div>
  }
  return <Player url={room.play_url} />
}

function ReportBox({ liveId, messageId, onClose }) {
  const [reason, setReason] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  async function submit(e) {
    e.preventDefault()
    try { await api.live.report(liveId, reason, messageId); setSent(true) } catch (err) { setError(err.message) }
  }
  if (sent) return <div className="live-report"><p>Thanks. Houzeey will check your report.</p><button className="btn btn-outline btn-sm" onClick={onClose}>Close</button></div>
  return (
    <form className="live-report" onSubmit={submit}>
      <label>{messageId ? 'What’s wrong with this message?' : 'What’s wrong with this live stream?'}
        <textarea value={reason} maxLength={1000} rows={3} onChange={e => setReason(e.target.value)} required />
      </label>
      {error && <p className="form-error">{error}</p>}
      <div className="live-report-actions">
        <button className="btn btn-primary btn-sm" disabled={!reason.trim()}>Send report</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>Cancel</button>
      </div>
    </form>
  )
}

function Chat({ room, onChange }) {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [report, setReport] = useState(null)
  const lastId = useRef(0)
  const listRef = useRef(null)
  const ended = room.status === 'ended'

  const fetchNew = useCallback(async () => {
    try {
      const data = await api.live.chat(room.id, lastId.current)
      if (data.messages.length) {
        lastId.current = data.messages[data.messages.length - 1].id
        setMessages(m => [...m, ...data.messages].slice(-300))
        requestAnimationFrame(() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight })
      }
    } catch { /* try again next time */ }
  }, [room.id])

  useEffect(() => {
    fetchNew()
    const timer = setInterval(fetchNew, 2500)
    return () => clearInterval(timer)
  }, [fetchNew])

  async function send(e) {
    e.preventDefault()
    setError('')
    try {
      await api.live.send(room.id, text)
      setText('')
      fetchNew()
    } catch (err) { setError(err.message) }
  }

  async function hide(id) {
    try { await api.live.hide(room.id, id); setMessages(m => m.filter(x => x.id !== id)) } catch (err) { setError(err.message) }
  }

  async function block(m) {
    if (!window.confirm(`Block ${m.name}? They won’t be able to watch or chat in your live open homes.`)) return
    try {
      await api.live.block(room.id, m.user_id)
      setMessages(list => list.filter(x => x.user_id !== m.user_id))
      onChange()
    } catch (err) { setError(err.message) }
  }

  return (
    <aside className="live-chat">
      <div className="live-chat-head">
        <h2>Questions</h2>
        {!room.is_owner && <button className="live-link" onClick={() => setReport({ messageId: null })}>Report stream</button>}
      </div>
      {report && <ReportBox liveId={room.id} messageId={report.messageId} onClose={() => setReport(null)} />}
      <ol className="live-chat-list" ref={listRef}>
        {messages.length === 0 && <li className="muted">No questions yet.</li>}
        {messages.map(m => (
          <li key={m.id} className={m.is_owner ? 'from-owner' : ''}>
            <strong>{m.mine ? 'You' : m.name}</strong> {m.body}
            <span className="live-chat-actions">
              {room.is_owner && !m.is_owner && <button className="live-link" onClick={() => hide(m.id)}>Remove</button>}
              {room.is_owner && !m.is_owner && m.user_id && <button className="live-link" onClick={() => block(m)}>Block</button>}
              {!room.is_owner && !m.mine && <button className="live-link" onClick={() => setReport({ messageId: m.id })}>Report</button>}
            </span>
          </li>
        ))}
      </ol>
      {!ended && (
        <form className="live-chat-form" onSubmit={send}>
          <input value={text} maxLength={300} placeholder={room.is_owner ? 'Answer a question…' : 'Ask a question…'} onChange={e => setText(e.target.value)} aria-label="Message" />
          <button className="btn btn-primary" disabled={!text.trim()}>Send</button>
        </form>
      )}
      {error && <p className="form-error">{error}</p>}
      {room.is_owner && room.blocked_users?.length > 0 && (
        <div className="live-blocked">
          <h3>Blocked</h3>
          {room.blocked_users.map(u => (
            <div key={u.id}>{u.name} <button className="live-link" onClick={async () => { await api.live.unblock(room.id, u.id).catch(() => {}); onChange() }}>Unblock</button></div>
          ))}
        </div>
      )}
    </aside>
  )
}

export default function LiveRoom() {
  const { liveId } = useParams()
  const [room, setRoom] = useState(null)
  const [missing, setMissing] = useState(false)

  const load = useCallback(() => api.live.get(liveId)
    .then(setRoom)
    .catch(err => { if (err.status === 404) setMissing(true) }), [liveId])

  useEffect(() => {
    load()
    const timer = setInterval(load, 6000)
    return () => clearInterval(timer)
  }, [load])

  if (missing) return <FriendlyNotFound title="We couldn't find that live open home" text="It may have been removed, or you weren't invited." />
  if (!room) return <div className="container live-room"><p className="muted">Loading…</p></div>

  return (
    <div className="container live-room">
      <div className="live-room-head">
        <p className="eyebrow">Live open home</p>
        <h1>{room.is_owner && room.listing.address ? `${room.listing.address}, ${room.listing.suburb}` : `Home in ${room.listing.suburb}, ${room.listing.state}`}</h1>
        <Link to={`/listing/${room.listing.id}`}>Back to the listing</Link>
      </div>
      <div className="live-room-grid">
        {room.is_owner ? <OwnerStage room={room} onChange={load} /> : <ViewerStage room={room} />}
        {(room.is_owner || room.can_watch) && <Chat room={room} onChange={load} />}
      </div>
    </div>
  )
}
