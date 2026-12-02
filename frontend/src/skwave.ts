/** Every skeleton on the page shimmers as one wave: each block's animation is set to the phase that
 *  matches its position on screen, so the light sweeps across the layout left to right, top to bottom. */
const PERIOD = 1600
let queued = false

function align() {
  queued = false
  const anims = document.getAnimations?.() ?? []
  const vw = window.innerWidth || 1
  const vh = window.innerHeight || 1
  for (const a of anims) {
    if ((a as CSSAnimation).animationName !== 'skwave') continue
    const el = (a.effect as KeyframeEffect | null)?.target as Element | null
    if (!el) continue
    const r = el.getBoundingClientRect()
    // left part of the screen lights up first, rows a little later than the row above
    const lag = (Math.max(0, r.left) / vw) * 0.45 + (Math.max(0, Math.min(vh, r.top)) / vh) * 0.25
    const want = lag * PERIOD
    if (a.startTime === null || Math.abs((a.startTime as number) - want) > 1) a.startTime = want
  }
}

export function startSkeletonWave() {
  if (typeof document.getAnimations !== 'function') return
  const q = () => {
    if (!queued) {
      queued = true
      requestAnimationFrame(align)
    }
  }
  new MutationObserver(q).observe(document.body, { childList: true, subtree: true })
  window.addEventListener('resize', q)
  q()
}
