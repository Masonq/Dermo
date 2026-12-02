import { IconArrowBackUp, IconHeartFilled, IconInfoCircle, IconX } from '@tabler/icons-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, rsdShort, type Card } from '../api'
import { StoreTag } from '../components/ProductCard'
import { toggleFav, useProfile } from '../state'
import { ev, getSwiped, learn, markSwiped, undoSwiped, visitor } from '../track'

type Gone = { c: Card; like: boolean }

/** One item at a time: right = save, left = next. Every swipe teaches the "Za tebe" feed. */
// the deck survives opening an item and coming back
let keptDeck: { at: number; g: string; deck: Card[] } | null = null

export default function Swipe() {
  const profile = useProfile()
  const nav = useNavigate()
  const k0 = keptDeck && Date.now() - keptDeck.at < 30 * 60 * 1000 && keptDeck.g === profile?.g ? keptDeck : null
  const [deck, setDeck] = useState<Card[]>(k0?.deck ?? [])
  const [loading, setLoading] = useState(!k0)
  const [drag, setDrag] = useState({ x: 0, y: 0, on: false })
  const [fly, setFly] = useState<0 | 1 | -1>(0)
  const [history, setHistory] = useState<Gone[]>([])
  const [count, setCount] = useState({ like: 0, all: 0 })
  const [img2, setImg2] = useState(false)
  const start = useRef({ x: 0, y: 0, t: 0 })
  const busy = useRef(false)

  const fetchMore = useCallback(
    async (have: Card[]) => {
      const r = await api.foryou({
        v: visitor,
        g: profile?.g,
        letter: profile?.letter,
        shoe: profile?.shoe,
        waist: profile?.waist,
        ex: [...getSwiped(), ...have.map((c) => c.id)].slice(0, 400),
        per: 20,
      })
      return r.items
    },
    [profile],
  )

  useEffect(() => {
    if (deck.length) keptDeck = { at: Date.now(), g: profile?.g ?? '', deck }
  }, [deck, profile])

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

  // keep the deck topped up
  useEffect(() => {
    if (!loading && deck.length > 0 && deck.length < 6 && !busy.current) {
      busy.current = true
      fetchMore(deck)
        .then((x) => setDeck((d) => [...d, ...x.filter((c) => !d.some((k) => k.id === c.id))]))
        .finally(() => (busy.current = false))
    }
  }, [deck, loading, fetchMore])

  useEffect(() => {
    deck.slice(1, 4).forEach((c) => (new Image().src = c.i))
  }, [deck])

  const top = deck[0]
  const decide = useCallback(
    (like: boolean) => {
      if (!top || fly) return
      setFly(like ? 1 : -1)
      setTimeout(() => {
        markSwiped(top.id)
        learn(top, like)
        ev(like ? 'like' : 'skip', top.id)
        if (like) toggleFav(top.id, top.p, true)
        setHistory((h) => [{ c: top, like }, ...h].slice(0, 20))
        setCount((c) => ({ like: c.like + (like ? 1 : 0), all: c.all + 1 }))
        setDeck((d) => d.slice(1))
        setDrag({ x: 0, y: 0, on: false })
        setFly(0)
        setImg2(false)
      }, 260)
    },
    [top, fly],
  )
  const undo = () => {
    const last = history[0]
    if (!last) return
    undoSwiped(last.c.id)
    learn(last.c, !last.like) // cancel most of the learned weight
    if (last.like) toggleFav(last.c.id, last.c.p, false)
    setHistory((h) => h.slice(1))
    setDeck((d) => [last.c, ...d])
    setCount((c) => ({ like: c.like - (last.like ? 1 : 0), all: c.all - 1 }))
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') decide(true)
      if (e.key === 'ArrowLeft') decide(false)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [decide])

  const w = typeof window !== 'undefined' ? Math.min(window.innerWidth, 480) : 400
  const x = fly ? fly * w * 1.4 : drag.x
  const rot = x / 18
  const likeO = Math.max(0, Math.min(1, x / 90))
  const nopeO = Math.max(0, Math.min(1, -x / 90))

  return (
    <div className="swipe">
      <div className="sw-head">
        <span className="sw-count">
          {count.all > 0 ? (
            <>
              <IconHeartFilled size={15} /> {count.like} / {count.all}
            </>
          ) : (
            'Desno — sačuvaj · levo — dalje'
          )}
        </span>
        {count.all >= 5 && (
          <Link to="/" className="zchip on sm">
            Moj „Za tebe“ →
          </Link>
        )}
      </div>

      <div className="sw-deck">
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
            return (
              <div
                key={c.id}
                className={'sw-card' + (c.fit ? ' contain' : '') + (isTop ? ' top' : '') + (isTop && !drag.on ? ' anim' : '')}
                style={
                  isTop
                    ? { transform: `translate3d(${x}px, ${fly ? drag.y : drag.y}px, 0) rotate(${rot}deg)` }
                    : { transform: `translateY(${depth * 12}px) scale(${1 - depth * 0.04})`, opacity: depth > 1 ? 0.6 : 1 }
                }
                onPointerDown={
                  isTop
                    ? (e) => {
                        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
                        start.current = { x: e.clientX, y: e.clientY, t: Date.now() }
                        setDrag({ x: 0, y: 0, on: true })
                      }
                    : undefined
                }
                onPointerMove={isTop ? (e) => drag.on && setDrag({ x: e.clientX - start.current.x, y: (e.clientY - start.current.y) * 0.4, on: true }) : undefined}
                onPointerUp={
                  isTop
                    ? (e) => {
                        const dx = e.clientX - start.current.x
                        const dy = e.clientY - start.current.y
                        setDrag((d) => ({ ...d, on: false }))
                        if (dx > 110) return decide(true)
                        if (dx < -110) return decide(false)
                        setDrag({ x: 0, y: 0, on: false })
                        if (Math.abs(dx) < 6 && Math.abs(dy) < 6 && Date.now() - start.current.t < 300) {
                          if (c.i2) setImg2((v) => !v)
                          else nav(`/p/${c.id}`)
                        }
                      }
                    : undefined
                }
                onPointerCancel={isTop ? () => setDrag({ x: 0, y: 0, on: false }) : undefined}
              >
                <img src={isTop && img2 && c.i2 ? c.i2 : c.i} alt={c.t} draggable={false} />
                {c.i2 && isTop && (
                  <div className="sw-dots">
                    <i className={img2 ? '' : 'on'} />
                    <i className={img2 ? 'on' : ''} />
                  </div>
                )}
                {c.d > 0 && <span className="badge big">−{c.d}%</span>}
                {isTop && (
                  <>
                    <span className="stamp like" style={{ opacity: likeO }}>
                      SVIĐA MI SE
                    </span>
                    <span className="stamp nope" style={{ opacity: nopeO }}>
                      DALJE
                    </span>
                  </>
                )}
                <div className="sw-info">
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
        <button className="sw-b undo" onClick={undo} disabled={!history.length} aria-label="Vrati poslednje">
          <IconArrowBackUp size={22} />
        </button>
        <button className="sw-b nope" onClick={() => decide(false)} disabled={!top} aria-label="Dalje">
          <IconX size={32} stroke={2.6} />
        </button>
        <button className="sw-b like" onClick={() => decide(true)} disabled={!top} aria-label="Sviđa mi se">
          <IconHeartFilled size={30} />
        </button>
        <button className="sw-b info" onClick={() => top && nav(`/p/${top.id}`)} disabled={!top} aria-label="Detalji">
          <IconInfoCircle size={22} />
        </button>
      </div>
    </div>
  )
}
