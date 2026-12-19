// WebRTC for Houzeey Live, using Cloudflare Stream.
// WHIP: the owner's browser sends its camera to the secret publish link.
// WHEP: a buyer's browser plays the stream from the play link.

const ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }]

function waitForIce(pc, ms = 2500) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise(resolve => {
    const done = () => { pc.removeEventListener('icegatheringstatechange', check); clearTimeout(timer); resolve() }
    const check = () => { if (pc.iceGatheringState === 'complete') done() }
    const timer = setTimeout(done, ms)
    pc.addEventListener('icegatheringstatechange', check)
  })
}

async function negotiate(pc, url) {
  await pc.setLocalDescription(await pc.createOffer())
  await waitForIce(pc)
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/sdp' }, body: pc.localDescription.sdp })
  if (!r.ok) {
    const error = new Error(`Stream server answered ${r.status}`)
    error.status = r.status
    throw error
  }
  const location = r.headers.get('Location')
  await pc.setRemoteDescription({ type: 'answer', sdp: await r.text() })
  return location ? new URL(location, url).href : null
}

function closer(pc, resource) {
  return () => {
    pc.close()
    if (resource) fetch(resource, { method: 'DELETE' }).catch(() => {})
  }
}

// Sends the camera and microphone. Returns { pc, stop }.
export async function publish(url, stream) {
  const pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' })
  stream.getTracks().forEach(track => pc.addTransceiver(track, { direction: 'sendonly' }))
  try {
    const resource = await negotiate(pc, url)
    return { pc, stop: closer(pc, resource) }
  } catch (error) {
    pc.close()
    throw error
  }
}

// Plays the stream into a MediaStream. Returns { pc, stream, stop }.
export async function play(url) {
  const pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' })
  pc.addTransceiver('video', { direction: 'recvonly' })
  pc.addTransceiver('audio', { direction: 'recvonly' })
  const stream = new MediaStream()
  pc.addEventListener('track', e => stream.addTrack(e.track))
  try {
    const resource = await negotiate(pc, url)
    return { pc, stream, stop: closer(pc, resource) }
  } catch (error) {
    pc.close()
    throw error
  }
}

export const canStream = () => typeof window !== 'undefined' && !!window.RTCPeerConnection && !!navigator.mediaDevices?.getUserMedia
