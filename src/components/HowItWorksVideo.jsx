import './HowItWorksVideo.css'

// Houzeey's 1-minute "How it works" video. Nothing downloads until the visitor taps play.
export default function HowItWorksVideo({ className = '' }) {
  return (
    <figure className={`hiw-video ${className}`}>
      <video
        controls
        playsInline
        preload="none"
        poster="/videos/how-it-works.jpg"
        src="/videos/how-it-works.mp4"
        aria-label="How Houzeey works, a 1-minute video"
      />
      <figcaption className="muted">How Houzeey works · 1 min</figcaption>
    </figure>
  )
}
