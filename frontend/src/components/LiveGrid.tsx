import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { IconArrowsShuffle, IconTrophy } from '@tabler/icons-react'
import type { Card } from '../api'
import { useT } from '../i18n'
import ProductCard from './ProductCard'

const LIVE = 12 // cards on screen that take part in the show

function shuffled(n: number) {
  const a = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  // make sure the final #1 does not start in place, otherwise the drop is invisible
  if (n > 1 && a[0] === 0) [a[0], a[n - 1]] = [a[n - 1], a[0]]
  return a
}

type Phase = 'spin' | 'sort' | 'win' | 'done'

// Results arrive shuffled with spinning prices; prices lock one by one, then the cards
// physically slide into their final order and the best one gets crowned.
export default function LiveGrid({ items, play, winnerLabel }: { items: Card[]; play: boolean; winnerLabel: string }) {
  const t = useT()
  const n = Math.min(LIVE, items.length)
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const [animate] = useState(() => play && n > 2 && !reduce) // decided once, when the results land
  const [phase, setPhase] = useState<Phase>(animate ? 'spin' : 'done')
  const [order, setOrder] = useState<number[]>(() => (animate ? shuffled(n) : Array.from({ length: n }, (_, i) => i)))
  const [locked, setLocked] = useState<Set<number>>(new Set())
  const [, tick] = useState(0)
  const cells = useRef(new Map<string, HTMLDivElement>())
  const before = useRef(new Map<string, DOMRect>())

  // winner = cheapest card among the live ones (lands first when sorted by price)
  const winner = useMemo(() => {
    let best = -1
    items.slice(0, n).forEach((p, i) => { if (p.min != null && (best < 0 || p.min < (items[best].min ?? Infinity))) best = i })
    return best
  }, [items, n])

  useEffect(() => {
    if (!animate) return
    const timers: number[] = []
    const spin = window.setInterval(() => tick((x) => x + 1), 70)
    const lockOrder = shuffled(n)
    lockOrder.forEach((idx, k) => timers.push(window.setTimeout(() => setLocked((s) => new Set(s).add(idx)), 380 + k * 75)))
    const sortAt = 380 + n * 75 + 250
    timers.push(window.setTimeout(() => {
      window.clearInterval(spin)
      // FLIP: remember where every card is before the reorder
      before.current = new Map([...cells.current].map(([k, el]) => [k, el.getBoundingClientRect()]))
      setPhase('sort')
      setOrder(Array.from({ length: n }, (_, i) => i))
    }, sortAt))
    timers.push(window.setTimeout(() => setPhase('win'), sortAt + 750))
    timers.push(window.setTimeout(() => setPhase('done'), sortAt + 2600))
    return () => { window.clearInterval(spin); timers.forEach(window.clearTimeout) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useLayoutEffect(() => {
    if (phase !== 'sort' || !before.current.size) return
    for (const [k, el] of cells.current) {
      const a = before.current.get(k)
      if (!a) continue
      const b = el.getBoundingClientRect()
      const dx = a.left - b.left, dy = a.top - b.top
      if (!dx && !dy) continue
      el.animate(
        [{ transform: `translate(${dx}px, ${dy}px)`, zIndex: 2 }, { transform: 'translate(0, 0)', zIndex: 2 }],
        { duration: 620, easing: 'cubic-bezier(.3,1.25,.5,1)' },
      )
    }
    before.current.clear()
  }, [phase])

  const live = order.map((i) => items[i]).filter(Boolean)
  const rest = items.slice(n)
  const spinning = phase === 'spin'
  return (
    <>
      {animate && phase !== 'done' && (
        <div className={'lsort ph-' + phase}>
          {phase === 'win' ? <IconTrophy size={18} /> : <IconArrowsShuffle size={18} />}
          <span>{phase === 'spin' ? t('sortingLive') : phase === 'sort' ? t('sortingLive2') : t('sortedLive')}</span>
          <i className="lsort-bar" />
        </div>
      )}
      <div className={'grid lgrid' + (animate ? ' ph-' + phase : '')}>
        {live.map((p, pos) => {
          const idx = items.indexOf(p)
          const isWin = idx === winner && (phase === 'win' || phase === 'done') && animate
          return (
            <div key={p.slug} style={{ ['--p' as string]: pos }} className={'lcell' + (animate ? '' : ' fresh') + (isWin ? ' win' : '') + (spinning && locked.has(idx) ? ' locked' : '')} ref={(el) => { if (el) cells.current.set(p.slug, el); else cells.current.delete(p.slug) }}>
              <ProductCard p={p} i={idx} spin={spinning && !locked.has(idx)} />
              {isWin && (
                <>
                  <span className="crown">{winnerLabel}</span>
                  <span className="confetti" aria-hidden>{Array.from({ length: 18 }, (_, k) => <i key={k} style={{ ['--k' as string]: k }} />)}</span>
                </>
              )}
            </div>
          )
        })}
        {rest.map((p, i) => <div key={p.slug} className="lcell fresh" style={{ ['--p' as string]: i % 12 }}><ProductCard p={p} i={n + i} /></div>)}
      </div>
    </>
  )
}
