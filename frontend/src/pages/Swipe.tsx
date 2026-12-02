import { IconArrowBackUp, IconArrowUpRight, IconHeartFilled, IconX } from '@tabler/icons-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, focus, rsdShort, type Card } from '../api'
import { StoreTag } from '../components/ProductCard'
import { setLastOpened } from '../nav'
import { toggleFav, useProfile } from '../state'
import { ev, getSwiped, learn, markNope, markSwiped, unNope, undoSwiped, visitor } from '../track'

type Gone = { c: Card; like: boolean }

// the deck survives opening an item and coming back
let keptDeck: { at: number; g: string; deck: Card[]; count: { like: number; all: number } } | null = null

const FLY_MS = 320

/** One item at a time: right = save, left = next. Every swipe teaches the personal feed. */
export default function Swipe() {
  const profile = useProfile()
  const nav = useNavigate()
  const k0 = keptDeck && Date.now() - keptDeck.at < 30 * 60 * 1000 && keptDeck.g === profile?.g ? keptDeck : null
  const [deck, setDeck] = useState<Card[]>(k0?.deck ?? [])
  const [loading, setLoading] = useState(!k0)
  const [history, setHistory] = useState<Gone[]>([])
  const [count, setCount] = useState(k0?.count ?? { like: 0, all: 0 })
  const [photo, setPhoto] = useState(0)
  const [pulse, setPulse] = useState<'' | 'like' | 'nope'>('')
  const deckEl = useRef<HTMLDivElement>(null)
  const topEl = useRef<HTMLDivElement>(null)
  const g = useRef({ x: 0, y: 0, t: 0, dx: 0, dy: 0, on: false, moved: false, busy: false, pts: [] as [number, number][], id: -1, multi: false })
  const busy = useRef(false)

  const fetchMore = useCallback(
    async (have: Card[]) => {
      const r = await api.foryou({
        v: visitor,
        swipe: 1,
        g: profile?.g,
        letter: profile?.letter,
        shoe: profile?.shoe,
        waist: profile?.waist,
        ex: [...have.map((c) => c.id), ...getSwiped()].slice(0, 500),
        per: 20,
      })
      return r.items
    },
    [profile],
  )

  useEffect(() => {
    if (deck.length) keptDeck = { at: Date.now(), g: profile?.g ?? '', deck, count }
  }, [deck, profile, count])

  const restored = useRef(!!k0)
  useEffect(() => {
    if (restored.current) {
      restored.current = false
      return
    }
    setLoading(true)
    fetchMore([])
      .then((x) => setDeck(x))
      .finally(() => setLoading(false))
  }, [fetchMore])

  // keep the deck topped up (no repeats: ids and models already in the deck are excluded)
  useEffect(() => {
    if (!loading && deck.length > 0 && deck.length < 7 && !busy.current) {
      busy.current = true
      fetchMore(deck)
        .then((x) => setDeck((d) => [...d, ...x.filter((c) => !d.some((k) => k.id === c.id) && !getSwiped().includes(c.id))]))
        .finally(() => (busy.current = false))
    }
  }, [deck, loading, fetchMore])

  useEffect(() => {
    deck.slice(1, 4).forEach((c) => {
      new Image().src = c.i
      if (c.i2) new Image().src = c.i2
    })
  }, [deck])

  const top = deck[0]
  const photos = top ? [top.i, top.i2].filter(Boolean) as string[] : []

  // ---- motion: transforms are written straight to the DOM, so dragging stays at 60 fps
  const paint = (dx: number, dy: number, anim: '' | 'back' | 'fly') => {
    const el = topEl.current
    const d = deckEl.current
    if (!el || !d) return
    const p = Math.max(-1, Math.min(1, dx / 120))
    el.style.transition = anim === 'back' ? 'transform 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)' : anim === 'fly' ? `transform ${FLY_MS}ms cubic-bezier(0.2, 0.7, 0.3, 1)` : 'none'
    el.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(${dx * 0.055}deg)`
    el.style.setProperty('--like', String(Math.max(0, p)))
    el.style.setProperty('--nope', String(Math.max(0, -p)))
    d.style.setProperty('--p', String(anim === 'fly' ? 1 : Math.abs(p)))
    d.classList.toggle('moving', anim === '')
  }

  const decide = useCallback(
    (like: boolean, vy = 0) => {
      if (!top || g.current.busy) return
      g.current.busy = true
      const w = Math.min(window.innerWidth, 560)
      setPulse(like ? 'like' : 'nope')
      paint((like ? 1 : -1) * w * 1.3, g.current.dy + vy * 120, 'fly')
      if (like) navigator.vibrate?.(8)
      setTimeout(() => {
        markSwiped(top.id)
        learn(top, like)
        ev(like ? 'like' : 'skip', top.id)
        if (!like) markNope(top.id) // gone from the feed too
        if (like) toggleFav(top.id, top.p, true)
        setHistory((h) => [{ c: top, like }, ...h].slice(0, 30))
        setCount((c) => ({ like: c.like + (like ? 1 : 0), all: c.all + 1 }))
        setDeck((d) => d.slice(1))
        setPhoto(0)
        setPulse('')
        g.current = { ...g.current, dx: 0, dy: 0, busy: false }
      }, FLY_MS - 20)
    },
    [top],
  )

  // the new top card starts clean
  useEffect(() => {
    const el = topEl.current
    if (!el) return
    el.style.transition = 'none'
    el.style.transform = ''
    el.style.setProperty('--like', '0')
    el.style.setProperty('--nope', '0')
    deckEl.current?.style.setProperty('--p', '0')
  }, [top?.id])

  const undo = () => {
    const last = history[0]
    if (!last || g.current.busy) return
    undoSwiped(last.c.id)
    if (!last.like) {
      unNope(last.c.id)
      ev('unskip', last.c.id)
    }
    learn(last.c, !last.like)
    if (last.like) toggleFav(last.c.id, last.c.p, false)
    setHistory((h) => h.slice(1))
    setDeck((d) => [last.c, ...d])
    setCount((c) => ({ like: c.like - (last.like ? 1 : 0), all: c.all - 1 }))
    setPhoto(0)
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') decide(true)
      if (e.key === 'ArrowLeft') decide(false)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [decide])

  const open = (c: Card) => {
    setLastOpened(c.id)
    nav(`/p/${c.id}`)
  }

  useEffect(() => {
    const stop = (e: Event) => e.preventDefault()
    const multi = (e: TouchEvent) => e.touches.length > 1 && e.preventDefault()
    document.addEventListener('gesturestart', stop)
    document.addEventListener('gesturechange', stop)
    document.addEventListener('touchmove', multi, { passive: false })
    return () => {
      document.removeEventListener('gesturestart', stop)
      document.removeEventListener('gesturechange', stop)
      document.removeEventListener('touchmove', multi)
    }
  }, [])

  const onDown = (e: React.PointerEvent) => {
    // one finger drives the card: a second finger (or a pinch) is ignored instead of restarting the drag
    if (g.current.on && e.pointerId !== g.current.id) {
      // a second finger: the card goes back and this touch is no longer a tap
      g.current.multi = true
      paint(0, 0, 'back')
      return
    }
    if (g.current.busy || !e.isPrimary) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    g.current = { ...g.current, x: e.clientX, y: e.clientY, t: Date.now(), dx: 0, dy: 0, on: true, moved: false, pts: [[Date.now(), e.clientX]], id: e.pointerId, multi: false }
  }
  const onMove = (e: React.PointerEvent) => {
    const s = g.current
    if (!s.on || e.pointerId !== s.id || s.multi) return
    s.dx = e.clientX - s.x
    s.dy = Math.max(-40, Math.min(40, (e.clientY - s.y) * 0.15)) // a swipe is sideways: the card barely moves up/down
    s.pts.push([Date.now(), e.clientX])
    if (s.pts.length > 8) s.pts.shift()
    if (Math.abs(s.dx) > 6 || Math.abs(s.dy) > 6) s.moved = true
    paint(s.dx, s.dy, '')
  }
  // where the finger was going in the last ~100 ms decides a flick, not the average of the whole drag
  const release = (cancel: boolean) => {
    const s = g.current
    const now = Date.now()
    const recent = s.pts.filter(([t]) => now - t < 110)
    const [t0, x0] = recent[0] ?? s.pts[0] ?? [now, s.x + s.dx]
    const v = (s.x + s.dx - x0) / Math.max(16, now - t0) // px per ms
    const far = Math.min(window.innerWidth, 560) * 0.24
    if (s.dx > far || (v > 0.3 && s.dx > 24)) return decide(true), true
    if (s.dx < -far || (v < -0.3 && s.dx < -24)) return decide(false), true
    if (cancel) paint(0, 0, 'back')
    return false
  }
  const onUp = (e: React.PointerEvent) => {
    const s = g.current
    if (!s.on || e.pointerId !== s.id) return
    s.on = false
    if (s.multi) return paint(0, 0, 'back') // two fingers: nothing happens
    if (release(false)) return
    paint(0, 0, 'back')
    if (!s.moved && top) {
      // tap: left / right side of the photo flips photos, the text opens the item
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
      const inPhoto = e.clientY - r.top < r.height * 0.74
      if (inPhoto && photos.length > 1) setPhoto((i) => (e.clientX - r.left > r.width / 2 ? Math.min(photos.length - 1, i + 1) : Math.max(0, i - 1)))
      else open(top)
    }
  }

  return (
    <div className="swipe">
      <div className="sw-head">
        <button className="sw-undo" onClick={undo} disabled={!history.length} aria-label="Vrati poslednje">
          <IconArrowBackUp size={19} />
        </button>
        <span className="sw-count">
          {count.all > 0 ? (
            <>
              <IconHeartFilled size={14} /> {count.like} sačuvano · {count.all} pregledano
            </>
          ) : (
            'Desno — sačuvaj · levo — dalje'
          )}
        </span>
        {count.all >= 5 && (
          <Link to="/" className="sw-you">
            Za tebe →
          </Link>
        )}
      </div>

      <div className="sw-deck" ref={deckEl}>
        {loading && <div className="sw-card sk" />}
        {!loading && !top && (
          <div className="empty">
            <h3>Prošao si sve!</h3>
            <p>Nove stvari na popustu stižu dva puta dnevno.</p>
            <Link to="/" className="primary">
              Pogledaj „Za tebe“
            </Link>
          </div>
        )}
        {deck
          .slice(0, 3)
          .reverse()
          .map((c, ri, arr) => {
            const depth = arr.length - 1 - ri
            const isTop = depth === 0
            const src = isTop ? photos[photo] ?? c.i : c.i
            return (
              <div
                key={c.id}
                ref={isTop ? topEl : undefined}
                className={'sw-card' + (isTop ? ' top' : ' back d' + depth)}
                onPointerDown={isTop ? onDown : undefined}
                onPointerMove={isTop ? onMove : undefined}
                onPointerUp={isTop ? onUp : undefined}
                onPointerCancel={isTop ? (e) => { if (g.current.on && e.pointerId === g.current.id) { g.current.on = false; release(true) } } : undefined}
              >
                <div className={'sw-ph' + (c.fit ? ' contain st-' + c.s : '')}>
                  <img src={src} alt={c.t} draggable={false} style={focus(c)} />
                  {isTop && photos.length > 1 && (
                    <div className="sw-dots">
                      {photos.map((_, i) => (
                        <i key={i} className={i === photo ? 'on' : ''} />
                      ))}
                    </div>
                  )}
                  {c.d > 0 && <span className="sw-d">−{c.d}%</span>}
                  {isTop && (
                    <>
                      <span className="stamp like">SVIĐA MI SE</span>
                      <span className="stamp nope">DALJE</span>
                    </>
                  )}
                </div>
                <div className="sw-meta">
                  <div className="row1">
                    <span className="brand-n">{c.b}</span>
                    <StoreTag slug={c.s} brand={c.b} />
                  </div>
                  <div className="sw-name">{c.t}</div>
                  <div className="prices">
                    <b className="sale">{rsdShort(c.p)}</b>
                    {c.o && <s>{rsdShort(c.o)}</s>}
                    <span className="cur">RSD</span>
                  </div>
                </div>
              </div>
            )
          })}
      </div>

      <div className="sw-btns">
        <button className={'sw-b nope' + (pulse === 'nope' ? ' hit' : '')} onClick={() => decide(false)} disabled={!top} aria-label="Dalje">
          <IconX size={30} stroke={2.8} />
        </button>
        <button className={'sw-b like' + (pulse === 'like' ? ' hit' : '')} onClick={() => decide(true)} disabled={!top} aria-label="Sviđa mi se">
          <IconHeartFilled size={34} />
        </button>
        <button className="sw-b open" onClick={() => top && open(top)} disabled={!top} aria-label="Otvori">
          <IconArrowUpRight size={26} stroke={2.2} />
        </button>
      </div>
    </div>
  )
}
