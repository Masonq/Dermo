/** wordmark: "snizz" with a price-tag dot */
export default function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={'logo' + (small ? ' sm' : '')}>
      <svg viewBox="0 0 28 28" aria-hidden="true">
        <path d="M3 6.5A3.5 3.5 0 0 1 6.5 3h7.3a3.5 3.5 0 0 1 2.5 1l8.2 8.2a3.5 3.5 0 0 1 0 5l-7.3 7.3a3.5 3.5 0 0 1-5 0L4 16.3a3.5 3.5 0 0 1-1-2.5Z" fill="currentColor" />
        <circle cx="9" cy="9" r="2.3" fill="var(--bg)" />
      </svg>
      <b>snizz</b>
    </span>
  )
}
