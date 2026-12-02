/** Snizz wordmark: one stroke weight, one slant for every cut, lime dot over the i. */
export const WORD = "M 40 0 H 122 L 108 28 H 44 C 39 28 36 30 36 32.5 C 36 35 39 36 44 36 H 80 C 105 36 120 48 120 68 C 120 88 105 100 80 100 H -2 L 12 72 H 76 C 81 72 84 70.5 84 68 C 84 65.5 81 64 76 64 H 40 C 15 64 0 52 0 32 C 0 12 15 0 40 0 Z M 134 100 V 42 C 134 15 154 0 184 0 C 214 0 234 15 234 42 V 100 H 204 V 44 C 204 33 196 28 184 28 C 172 28 164 33 164 44 V 100 Z M 248 9 L 278 0 V 100 H 248 Z M 306 0 H 404 V 10 L 344 72 H 404 L 390 100 H 292 V 90 L 352 28 H 292 Z M 428 0 H 526 V 10 L 466 72 H 526 L 512 100 H 414 V 90 L 474 28 H 414 Z"
export const ICON = "M100 8 L82 32 H50 C42 32 37 35 33 40 L25 50 C20 56 8 55 6 46 C5 41 7 37 11 32 C22 17 33 8 52 8 Z"
export const VIEW = "-4 -50 534 154"

export default function Logo({ small = false, mark = false }: { small?: boolean; mark?: boolean }) {
  if (mark)
    return (
      <svg className="logo-mark" viewBox="0 0 100 100" aria-label="Snizz">
        <path d={ICON} fill="currentColor" />
        <path d={ICON} fill="currentColor" transform="rotate(180 50 50)" />
        <circle cx="50" cy="50" r="11" fill="var(--lime)" />
      </svg>
    )
  return (
    <span className={'logo' + (small ? ' sm' : '')}>
      <svg viewBox={VIEW} role="img" aria-label="Snizz">
        <path d={WORD} fill="currentColor" />
        <circle cx="264" cy="-30" r="16.5" fill="var(--lime)" />
      </svg>
    </span>
  )
}
