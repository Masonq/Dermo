import { IconArrowUpRight, IconArrowsExchange, IconChevronLeft, IconChevronRight, IconHeart, IconHeartFilled, IconLock, IconLockOpen, IconSparkles } from '@tabler/icons-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { api, focus, rsdShort, type Look, type LookItem, type StyleCard } from '../api'
import { StoreTag } from '../components/ProductCard'
import { toggleFav, useFavs, useProfile } from '../state'
import { ev } from '../track'

const BUDGETS = [5000, 8000, 12000, 20000]
const KEY = 'ulov.outfit'

// the looks you flipped through survive opening a piece and coming back
let kept: { at: number; g: string; style: string; budget: number; hist: Look[]; hi: number; locked: Record<string, number>; seed: number } | null = null

/** where each piece sits on the board: shoes always get their own near-square tile */
function areas(items: LookItem[]): string[] {
  const order = ['a', 'b', 'c']
  let k = 0
  return items.map((c) => (c.slot === 'shoes' ? 's' : order[k++] ?? 'c'))
}

function recount(l: Look): Look {
  return {
    ...l,
    total: l.items.reduce((a, c) => a + c.p, 0),
    saved: l.items.reduce((a, c) => a + ((c.o ?? c.p) - c.p), 0),
  }
}

/** A whole look on one screen: swipe for the next one, tap a piece to change it. */
export default function Outfit() {
  const profile = useProfile()
  const favs = useFavs()
  const saved0 = (() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || '{}') as { style?: string; budget?: number }
    } catch {
      return {}
    }
  })()
  const [styles, setStyles] = useState<StyleCard[] | null>(null)
  const k0 = kept && Date.now() - kept.at < 30 * 60 * 1000 && kept.g === (profile?.g ?? 'w') ? kept : null
  const [style, setStyle] = useState(k0?.style ?? saved0.style ?? '')
  const [budget, setBudget] = useState(k0?.budget ?? saved0.budget ?? 8000)
  const [hist, setHist] = useState<Look[]>(k0?.hist ?? [])
  const [hi, setHi] = useState(k0?.hi ?? -1)
  const [dir, setDir] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [toast, setToast] = useState('')
  const [locked, setLocked] = useState<Record<string, number>>(k0?.locked ?? {})
  const [sheet, setSheet] = useState<number | null>(null)
  const [dx, setDx] = useState(0)
  const seed = useRef(k0?.seed ?? 0)
  const restoredRef = useRef(!!k0?.hist.length)
  const req = useRef(0)
  const g = profile?.g ?? 'w'
  const look = hi >= 0 ? hist[hi] : null

  const say = (t: string) => {
    setToast(t)
    setTimeout(() => setToast(''), 1700)
  }

  useEffect(() => {
    const q = new URLSearchParams({ g })
    if (profile?.letter) q.set('letter', profile.letter)
    if (profile?.shoe) q.set('shoe', profile.shoe)
    if (profile?.waist) q.set('waist', profile.waist)
    api.styles(q).then((s) => {
      setStyles(s)
      setStyle((cur) => (s.some((x) => x.k === cur) ? cur : s[0]?.k ?? ''))
    })
  }, [g, profile])

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ style, budget }))
    } catch {
      /* ignore */
    }
  }, [style, budget])

  const body = useCallback(
    (extra: object) => ({ g, letter: profile?.letter, shoe: profile?.shoe, waist: profile?.waist, style, budget, ...extra }),
    [g, profile, style, budget],
  )

  const fetchLook = useCallback(
    (reset: boolean) => {
      const id = ++req.current
      setBusy(true)
      setErr('')
      return api
        .look(body({ seed: seed.current++, locked: reset ? {} : locked }))
        .then((r) => {
          if (id !== req.current) return
          if ('error' in r) {
            if (reset) setHist([]), setHi(-1)
            setErr(r.error)
            if (!reset) say(r.error)
            return
          }
          setDir(1)
          if (reset) {
            setHist([r])
            setHi(0)
          } else {
            setHist((h) => [...h, r])
            setHi((i) => i + 1)
          }
        })
        .catch(() => id === req.current && setErr('Greška. Pokušaj ponovo.'))
        .finally(() => id === req.current && setBusy(false))
    },
    [body, locked],
  )

  // new style / budget: start over
  useEffect(() => {
    if (style && hist.length) kept = { at: Date.now(), g, style, budget, hist, hi, locked, seed: seed.current }
  }, [g, style, budget, hist, hi, locked])

  useEffect(() => {
    if (!style) return
    if (restoredRef.current) {
      restoredRef.current = false
      return
    }
    seed.current = 0
    setLocked({})
    fetchLook(true)
  }, [style, budget, g]) // eslint-disable-line react-hooks/exhaustive-deps

  const next = () => {
    if (busy) return
    if (hi < hist.length - 1) {
      setDir(1)
      setHi(hi + 1)
    } else fetchLook(false)
  }
  const prev = () => {
    if (hi > 0) {
      setDir(-1)
      setHi(hi - 1)
    }
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (sheet !== null || (e.target as HTMLElement).closest('input, textarea')) return
      if (e.key === 'ArrowRight') next()
      if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })

  // swipe between looks
  const drag = useRef({ x: 0, y: 0, on: false, moved: false, axis: '' })
  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    drag.current = { x: e.clientX, y: e.clientY, on: true, moved: false, axis: '' }
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d.on) return
    const mx = e.clientX - d.x
    const my = e.clientY - d.y
    if (!d.axis && Math.hypot(mx, my) > 8) d.axis = Math.abs(mx) > Math.abs(my) ? 'x' : 'y'
    if (d.axis === 'x') {
      d.moved = true
      setDx(mx)
    }
  }
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d.on) return
    d.on = false
    const mx = e.clientX - d.x
    setDx(0)
    if (d.axis === 'x') {
      if (mx < -70) next()
      else if (mx > 70) prev()
    }
  }

  const allSaved = !!look?.items.length && look.items.every((c) => favs.some((f) => f.id === c.id))
  const save = () => {
    if (!look) return
    look.items.forEach((c) => {
      const was = favs.some((f) => f.id === c.id)
      if (toggleFav(c.id, c.p, !allSaved) && !was) ev('fav', c.id)
    })
    say(allSaved ? 'Uklonjeno iz omiljenih' : 'Look je u omiljenima')
  }

  const replace = (i: number, c: LookItem) => {
    if (!look) return
    const nl = recount({ ...look, items: look.items.map((x, k) => (k === i ? c : x)) })
    setHist((h) => h.map((x, k) => (k === hi ? nl : x)))
    if (locked[c.slot]) setLocked((l) => ({ ...l, [c.slot]: c.id }))
    setDir(0)
    say('Zamenjeno')
  }

  const toggleLock = (c: LookItem) =>
    setLocked((l) => {
      const n = { ...l }
      if (n[c.slot] === c.id) delete n[c.slot]
      else n[c.slot] = c.id
      return n
    })

  const cur = styles?.find((s) => s.k === style)
  const area = look ? areas(look.items) : []
  const nLock = Object.keys(locked).length

  return (
    <div className="ofx">
      <div className="ofx-top">
        <div className="ofx-styles" role="tablist" aria-label="Stil">
          {(styles ?? Array.from({ length: 5 }).map(() => null)).map((s, i) =>
            s ? (
              <button key={s.k} role="tab" aria-selected={s.k === style} className={'zchip' + (s.k === style ? ' on' : '')} onClick={() => setStyle(s.k)}>
                {s.n}
              </button>
            ) : (
              <span key={i} className="zchip sk" />
            ),
          )}
        </div>
        <div className="ofx-row">
          <div className="zseg" role="radiogroup" aria-label="Budžet do">
            {BUDGETS.map((b) => (
              <button key={b} role="radio" aria-checked={b === budget} className={b === budget ? 'on' : ''} onClick={() => setBudget(b)}>
                {rsdShort(b)}
              </button>
            ))}
          </div>
          {look && look.saved > 0 && <span className="ofx-save" title="Ušteda">−{rsdShort(look.saved)}</span>}
        </div>
        <div className="ofx-title">
          {look ? (
            <>
              <h1 key={look.name}>
                {look.name}
                {look.ai && (
                  <i className="ai">
                    <IconSparkles size={13} /> AI
                  </i>
                )}
              </h1>
              <p>{look.why}</p>
            </>
          ) : err && !busy ? (
            <>
              <h1>Nema dovoljno stvari</h1>
              <p>{err} Probaj drugi stil ili veći budžet.</p>
            </>
          ) : (
            <>
              <div className="line w80 tall" />
              <div className="line w60" />
            </>
          )}
        </div>
      </div>

      <div
        className="ofx-stage"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => ((drag.current.on = false), setDx(0))}
      >
        {look ? (
          <div
            key={hi + ':' + look.items.map((c) => c.id).join(',')}
            className={'board n' + look.items.length + (dir > 0 ? ' in-r' : dir < 0 ? ' in-l' : '') + (busy ? ' busy' : '') + (dx ? ' drag' : '')}
            style={dx ? { transform: `translateX(${dx * 0.6}px) rotate(${dx / 70}deg)` } : undefined}
          >
            {look.items.map((c, i) => (
              <button
                key={c.slot}
                className={'tile g' + area[i] + (c.fit ? ' contain' : '') + (c.slot === 'shoes' ? ' shoes' : '') + (locked[c.slot] === c.id ? ' locked' : '')}
                onClick={() => !drag.current.moved && setSheet(i)}
                aria-label={`${c.label}: ${c.b} ${c.t}, ${rsdShort(c.p)} RSD — zameni`}
              >
                <img src={c.i} alt="" draggable={false} style={focus(c)} />
                <span className="tag">
                  {c.label} · {rsdShort(c.p)}
                </span>
                <span className="sw">{locked[c.slot] === c.id ? <IconLock size={16} /> : <IconArrowsExchange size={17} />}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className={'board n3 sk' + (err && !busy ? ' empty' : '')}>
            <span className="tile ga" />
            <span className="tile gb" />
            <span className="tile gs" />
          </div>
        )}
        {busy && look && <div className="ofx-busy">Stilista slaže look…</div>}
      </div>

      <div className="ofx-foot">
        <div className="ofx-dots" aria-hidden="true">
          {hist.slice(-8).map((_, k) => (
            <i key={k} className={k + Math.max(0, hist.length - 8) === hi ? 'on' : ''} />
          ))}
        </div>
        <p className="ofx-hint">
          {nLock ? `Zadržano: ${nLock} · ` : ''}
          <span className="m-only">Prevuci za drugi look</span>
          <span className="d-only">← → za drugi look</span> · dodirni stvar da je zameniš
        </p>
      </div>

      <div className="ofx-bar">
        <button className="nav" onClick={prev} disabled={hi <= 0} aria-label="Prethodni look">
          <IconChevronLeft size={24} stroke={2.4} />
        </button>
        <button className={'save' + (allSaved ? ' on' : '')} onClick={save} disabled={!look}>
          {allSaved ? <IconHeartFilled size={20} /> : <IconHeart size={20} stroke={2.2} />}
          <span>{allSaved ? 'Sačuvano' : 'Sačuvaj look'}</span>
          {look && <small>{rsdShort(look.total)} RSD</small>}
        </button>
        <button className="nav" onClick={next} disabled={busy && !look} aria-label="Sledeći look">
          <IconChevronRight size={24} stroke={2.4} />
        </button>
      </div>

      {toast && <div className="ztoast">{toast}</div>}
      {sheet !== null &&
        look?.items[sheet] &&
        createPortal(
          <SwapSheet
            cur={look.items[sheet]}
            look={look}
            body={body}
            styleName={cur?.n ?? ''}
            locked={locked[look.items[sheet].slot] === look.items[sheet].id}
            onLock={() => toggleLock(look.items[sheet])}
            onPick={(c) => replace(sheet, c)}
            onClose={() => setSheet(null)}
          />,
          document.body,
        )}
    </div>
  )
}

function SwapSheet({
  cur,
  look,
  body,
  styleName,
  locked,
  onLock,
  onPick,
  onClose,
}: {
  cur: LookItem
  look: Look
  body: (x: object) => object
  styleName: string
  locked: boolean
  onLock: () => void
  onPick: (c: LookItem) => void
  onClose: () => void
}) {
  const [alts, setAlts] = useState<LookItem[] | null>(null)
  const [out, setOut] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    const current = Object.fromEntries(look.items.map((x) => [x.slot, x.id]))
    api
      .alts(body({ swap: cur.slot, current, seed: 1 }))
      .then((r) => ('error' in r ? (setAlts([]), setMsg(r.error)) : setAlts(r.alts)))
      .catch(() => (setAlts([]), setMsg('Greška. Pokušaj ponovo.')))
  }, [cur, look, body])
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })
  const close = () => {
    setOut(true)
    setTimeout(onClose, 200)
  }
  return (
    <div className={'zsheet-wrap' + (out ? ' out' : '')} onClick={close}>
      <div className="zsheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={'Zameni: ' + cur.label}>
        <div className="grab" />
        <div className="zs-cur">
          <Link to={`/p/${cur.id}`} className={'zs-ph' + (cur.fit ? ' contain' : '') + (cur.slot === 'shoes' ? ' shoes' : '')}>
            <img src={cur.i} alt="" style={focus(cur)} />
          </Link>
          <div className="zs-info">
            <span className="zs-slot">{cur.label}</span>
            <div className="row1">
              <span className="brand-n">{cur.b}</span>
              <StoreTag slug={cur.s} brand={cur.b} />
            </div>
            <div className="title">{cur.t}</div>
            <div className="prices">
              <b className="sale">{rsdShort(cur.p)}</b>
              {cur.o && <s>{rsdShort(cur.o)}</s>}
              <span className="cur">RSD</span>
            </div>
          </div>
        </div>
        <div className="zs-acts">
          <button className={'zbtn' + (locked ? ' on' : '')} onClick={onLock}>
            {locked ? <IconLock size={18} /> : <IconLockOpen size={18} />} {locked ? 'Zadržano' : 'Zadrži u sledećim'}
          </button>
          <Link to={`/p/${cur.id}`} className="zbtn">
            Otvori <IconArrowUpRight size={18} />
          </Link>
        </div>
        <h3>Zameni sa</h3>
        <p className="zs-sub">{styleName ? `${styleName} · ` : ''}boje koje se slažu sa ostatkom looka</p>
        <div className="zs-alts">
          {alts === null &&
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="zs-alt sk">
                <span className="zs-aph" />
              </div>
            ))}
          {alts?.length === 0 && <p className="zs-none">{msg || 'Nema drugih stvari koje se uklapaju.'}</p>}
          {alts?.map((a) => (
            <button
              key={a.id}
              className="zs-alt"
              onClick={() => {
                onPick(a)
                close()
              }}
            >
              <span className={'zs-aph' + (a.fit ? ' contain' : '') + (a.slot === 'shoes' ? ' shoes' : '')}>
                <img src={a.i} alt="" loading="lazy" style={focus(a)} />
                {a.d > 0 && <em>−{a.d}%</em>}
              </span>
              <b>{a.b}</b>
              <span>{a.t}</span>
              <strong>{rsdShort(a.p)} RSD</strong>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
