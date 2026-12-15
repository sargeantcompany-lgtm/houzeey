import './Logo.css'

// The one Houzeey logo. Traced from src/assets/logo.jpg without its wide white margins.
// Size it with the CSS variable --logo-height; the word follows the text colour.
export default function Logo() {
  return (
    <svg className="houzeey-logo" viewBox="463 593 1547 391" role="img" aria-label="Houzeey">
      <path d="M489 813 652 650 814 813" fill="none" stroke="#16b65e" strokeWidth="51" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M731 620a27 27 0 0 1 54 0V721L731 665Z" fill="#ffa933" />
      <rect x="605" y="793" width="91" height="90" rx="24" fill="#29cdf2" />
      <path d="M504 886a25.5 25.5 0 0 1 51 0V930H747V886a25.5 25.5 0 0 1 51 0V956a27 27 0 0 1-27 27H531a27 27 0 0 1-27-27Z" fill="#e61845" />
      <g fill="currentColor">
        <path d="M889 766h40v66h66v-66h40v172h-40v-72h-66v72h-40Z" />
        <path fillRule="evenodd" d="M1147 764c51 0 85 36 85 87 0 53-34 89-86 89-51 0-84-36-84-87 0-52 34-89 85-89Zm0 30c-26 0-42 23-42 58s16 57 43 57c26 0 42-22 42-57s-16-58-43-58Z" />
        <path d="M1258 766h40v100c0 28 12 43 31 43s33-15 33-43V766h41v96c0 51-26 78-74 78s-71-27-71-78Z" />
        <path d="M1434 766h129v22l-83 118h84v32h-137v-21l84-119h-77Z" />
        <path d="M1589 766h109v32h-69v35h65v32h-65v41h73v32h-113Z" />
        <path d="M1730 766h109v32h-70v35h65v32h-65v41h73v32h-112Z" />
        <path d="M1855 766h45q24 50 32 75 9-25 32-75h45l-58 100v72h-41v-72Z" />
      </g>
    </svg>
  )
}
