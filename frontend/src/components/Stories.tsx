import { IconChevronLeft, IconChevronRight, IconHeart, IconHeartFilled, IconX } from '@tabler/icons-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { api, rsdShort, type Card, type Trend } from '../api'
import { toggleFav, useFavs } from '../state'
import { ev, learn } from '../track'

const SEEN = 'ulov.stories.seen'
const seenSet = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN) || '[]'))
  } catch {
    return new Set()
  }
}

/** Trend circles at the top of the feed; tap opens Instagram-style full-screen stories. */
export default function Stories({ base, onPick, active }: { base: URLSearchParams; onPick: (k: string) => void; active: string }) {
  const [list, setList] = useState<Trend[] | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [seen, setSeen] = useState(seenSet)
  const key = (() => {
    const q = new URLSearchParams()
    for (const k of ['g', 'letter', 'shoe', 'waist']) if (base.get(k)) q.set(k, base.get(k)!)
    return q.toString()
  })()

  useEffect(() => {
    api.trends(new URLSearchParams(key)).then(setList).catch(() => setList([]))
  }, [key])

  const markSeen = (k: string) => {
    const s = seenSet()
    s.add(k)
    try {
      localStorage.setItem(SEEN, JSON.stringify([...s]))
    } catch {
      /* ignore */
    }
    setSeen(s)
  }

  if (list && list.length === 0) return null
  return (
    <>
      <div className="stories">
        {(list ?? Array.from({ length: 6 }).map(() => null)).map((t, i) =>
          t ? (
            <button
              key={t.k}
              className={'story' + (seen.has(t.k) ? ' seen' : '') + (active === t.k ? ' on' : '')}
              onClick={() => setOpen(i)}
              style={{ ['--i' as string]: i }}
            >
              <span className="ring">
                <span className="face">{t.i[0] && <img src={t.i[0]} alt="" loading="lazy" />}</span>
              </span>
              <span className="st-l">{t.n}</span>
            </button>
          ) : (
            <div className="story sk" key={i}>
              <span className="ring">
                <span className="face" />
              </span>
              <span className="line w60" />
            </div>
          ),
        )}
      </div>
      {open !== null &&
        list &&
        createPortal(
          <StoryViewer
            trends={list}
            start={open}
            base={new URLSearchParams(key)}
            onSeen={markSeen}
            onAll={(k) => {
              setOpen(null)
              onPick(k)
            }}
            onClose={() => setOpen(null)}
          />,
          document.body,
        )}
    </>
  )
}

const DUR = 5000

function StoryViewer({
  trends,
  start,
  base,
  onSeen,
  onAll,
  onClose,
}: {
  trends: Trend[]
  start: number
  base: URLSearchParams
  onSeen: (k: string) => void
  onAll: (k: string) => void
  onClose: () => void
}) {
  const [ti, setTi] = useState(start)
  const [items, setItems] = useState<Card[]>([])
  const [ii, setIi] = useState(0)
  const [paused, setPaused] = useState(false)
  const [prog, setProg] = useState(0)
  const [dy, setDy] = useState(0)
  const [closing, setClosing] = useState(false)
  const favs = useFavs()
  const nav = useNavigate()
  const t0 = useRef(0)
  const acc = useRef(0)
  const touch = useRef({ x: 0, y: 0, at: 0, moved: false })
  const tr = trends[ti]

  const close = useCallback(() => {
    setClosing(true)
    setTimeout(onClose, 200)
  }, [onClose])

  useEffect(() => {
    let live = true
    setItems([])
    setIi(0)
    onSeen(tr.k)
    const q = new URLSearchParams(base)
    q.set('trend', tr.k)
    q.set('per', '15')
    api.feed(q).then((r) => live && setItems(r.items)).catch(() => {})
    return () => {
      live = false
    }
  }, [ti]) // eslint-disable-line react-hooks/exhaustive-deps

  const next = useCallback(() => {
    acc.current = 0
    setProg(0)
    if (ii < items.length - 1) setIi(ii + 1)
    else if (ti < trends.length - 1) setTi(ti + 1)
    else close()
  }, [ii, items.length, ti, trends.length, close])
  const prev = () => {
    acc.current = 0
    setProg(0)
    if (ii > 0) setIi(ii - 1)
    else if (ti > 0) setTi(ti - 1)
  }

  // progress timer
  useEffect(() => {
    if (!items.length || paused) return
    t0.current = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const p = acc.current + (now - t0.current) / DUR
      if (p >= 1) {
        next()
        return
      }
      setProg(p)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      acc.current += (performance.now() - t0.current) / DUR
    }
  }, [ii, items.length, paused, next])
  useEffect(() => {
    acc.current = 0
    setProg(0)
  }, [ii, ti])

  // preload next photo
  useEffect(() => {
    if (items[ii + 1]) new Image().src = items[ii + 1].i
  }, [ii, items])

  useEffect(() => {
    const prevO = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      if (e.key === 'ArrowRight') next()
      if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', k)
    return () => {
      document.body.style.overflow = prevO
      window.removeEventListener('keydown', k)
    }
  })

  const c = items[ii]
  const liked = c ? favs.some((f) => f.id === c.id) : false

  return (
    <div className={'sv' + (closing ? ' out' : '')} role="dialog" aria-modal="true" aria-label={tr.n}>
      <div className="sv-bg" style={{ opacity: Math.max(0.3, 1 - dy / 500) }} />
      <div className="sv-box" style={{ transform: dy ? `translateY(${dy}px) scale(${1 - dy / 2500})` : undefined }}>
        <div className="sv-bars">
          {(items.length ? items : [null]).map((_, j) => (
            <i key={j}>
              <b style={{ transform: `scaleX(${j < ii ? 1 : j === ii ? prog : 0})` }} />
            </i>
          ))}
        </div>
        <div className="sv-head">
          <span className="sv-face">{tr.i[0] && <img src={tr.i[0]} alt="" />}</span>
          <div>
            <b>{tr.n}</b>
            <small>{tr.d}</small>
          </div>
          <button className="sv-x" onClick={close} aria-label="Zatvori">
            <IconX size={26} />
          </button>
        </div>
        <div
          className="sv-stage"
          onPointerDown={(e) => {
            touch.current = { x: e.clientX, y: e.clientY, at: Date.now(), moved: false }
            setPaused(true)
          }}
          onPointerMove={(e) => {
            if (!e.buttons && e.pointerType === 'mouse') return
            const ddy = e.clientY - touch.current.y
            if (Math.abs(ddy) > 8 || Math.abs(e.clientX - touch.current.x) > 8) touch.current.moved = true
            if (ddy > 0 && touch.current.moved) setDy(ddy)
          }}
          onPointerUp={(e) => {
            setPaused(false)
            const long = Date.now() - touch.current.at > 350
            if (dy > 120) return close()
            setDy(0)
            const dx = e.clientX - touch.current.x
            if (touch.current.moved && Math.abs(dx) > 60) return dx < 0 ? next() : prev()
            if (touch.current.moved || long) return
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
            if (e.clientX - r.left < r.width * 0.33) prev()
            else next()
          }}
          onPointerCancel={() => (setPaused(false), setDy(0))}
        >
          {c ? <img key={c.id} src={c.i} alt={c.t} className={'sv-img' + (c.fit ? ' contain' : '')} draggable={false} /> : <div className="sv-load" />}
          {c && c.d > 0 && <span className="badge big">−{c.d}%</span>}
        </div>
        {c && (
          <div className="sv-foot">
            <div className="sv-info" onClick={() => (close(), nav(`/p/${c.id}`))}>
              <span className="brand-n">{c.b}</span>
              <span className="sv-t">{c.t}</span>
              <span className="prices">
                <b className="sale">{rsdShort(c.p)}</b>
                {c.o && <s>{rsdShort(c.o)}</s>}
                <span className="cur">RSD</span>
              </span>
            </div>
            <button
              className={'sv-like' + (liked ? ' on' : '')}
              aria-label="Sačuvaj"
              onClick={() => {
                if (toggleFav(c.id, c.p)) {
                  ev('fav', c.id)
                  learn(c, true)
                }
              }}
            >
              {liked ? <IconHeartFilled size={26} /> : <IconHeart size={26} />}
            </button>
          </div>
        )}
        <button className="sv-all" onClick={() => onAll(tr.k)}>
          Svi „{tr.n}“ ({tr.c})
        </button>
        <button className="sv-nav l" onClick={prev} aria-label="Prethodno">
          <IconChevronLeft size={24} />
        </button>
        <button className="sv-nav r" onClick={next} aria-label="Sledeće">
          <IconChevronRight size={24} />
        </button>
      </div>
    </div>
  )
}
