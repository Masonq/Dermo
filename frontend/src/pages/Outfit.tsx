import { IconArrowUpRight, IconArrowsExchange, IconChevronLeft, IconChevronRight, IconHeart, IconHeartFilled, IconLeaf, IconLock, IconPlant2, IconLockOpen, IconSnowflake, IconSparkles, IconSun } from '@tabler/icons-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { api, focus, rsdShort, type Look, type LookItem, type StyleCard } from '../api'
import { StoreTag } from '../components/ProductCard'
import { useSwipeDown } from '../components/useSwipeDown'
import { toggleFav, useFavs, useProfile } from '../state'
import { ev, visitor } from '../track'

const BUDGETS = [5000, 8000, 12000, 20000]
// one piece every STEP ms: drop (0–500), scan (450–1070), match badge, then the next piece
const STEP = 430
const PIECE = 1100
const PICK: Record<string, string> = { outer: 'jaknu', top: 'gornji deo', bottom: 'donji deo', dress: 'haljinu', shoes: 'obuću' }
// board tiles are wide: show the garment, not the face
const TILE_FOCUS: Record<string, string> = { top: '50% 62%', outer: '50% 45%', dress: '50% 45%' }
const SEASONS = [
  { k: 'zima', n: 'Zima', I: IconSnowflake },
  { k: 'prolece', n: 'Proleće', I: IconPlant2 },
  { k: 'leto', n: 'Leto', I: IconSun },
  { k: 'jesen', n: 'Jesen', I: IconLeaf },
] as const
function seasonNow() {
  const m = new Date().getMonth() + 1
  return m === 12 || m <= 2 ? 'zima' : m <= 5 ? 'prolece' : m <= 8 ? 'leto' : 'jesen'
}
const BUILD = ['Biram jaknu…', 'Biram gornji deo…', 'Tražim donji deo…', 'Biram obuću…', 'Slažem boje…']

const shownIds: number[] = []

function preload(urls: string[], ms: number) {
  const all = Promise.all(
    urls.map(
      (u) =>
        new Promise<void>((ok) => {
          const im = new Image()
          im.onload = im.onerror = () => ok()
          im.src = u
        }),
    ),
  )
  return Promise.race([all, new Promise((ok) => setTimeout(ok, ms))])
}

/** animated number (total price) */
function useCount(v: number) {
  const [n, setN] = useState(v)
  const from = useRef(v)
  useEffect(() => {
    const a = from.current
    const t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 650)
      const e = 1 - Math.pow(1 - k, 3)
      setN(Math.round(a + (v - a) * e))
      if (k < 1) raf = requestAnimationFrame(step)
      else from.current = v
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [v])
  return n
}
const KEY = 'ulov.outfit'

// the looks you flipped through survive opening a piece and coming back
let kept: { at: number; g: string; style: string; budget: number; season: string; hist: Look[]; hi: number; locked: Record<string, number>; seed: number } | null = null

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
      return JSON.parse(localStorage.getItem(KEY) || '{}') as { style?: string; budget?: number; season?: string }
    } catch {
      return {}
    }
  })()
  const [styles, setStyles] = useState<StyleCard[] | null>(null)
  const k0 = kept && Date.now() - kept.at < 30 * 60 * 1000 && kept.g === (profile?.g ?? 'w') ? kept : null
  const [style, setStyle] = useState(k0?.style ?? saved0.style ?? '')
  const [budget, setBudget] = useState(k0?.budget ?? saved0.budget ?? 8000)
  const [season, setSeason] = useState(k0?.season ?? saved0.season ?? seasonNow())
  const [fresh, setFresh] = useState(-1)
  // the "stylist is picking" reel: how many pieces have landed (99 = all, no reel running)
  const [landed, setLanded] = useState(99)
  const [scan, setScan] = useState(0)
  const [step, setStep] = useState(0)
  const [hist, setHist] = useState<Look[]>(k0?.hist ?? [])
  const [hi, setHi] = useState(k0?.hi ?? -1)
  const [dir, setDir] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [toast, setToast] = useState('')
  const [locked, setLocked] = useState<Record<string, number>>(k0?.locked ?? {})
  const [sheet, setSheet] = useState<number | null>(null)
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
      localStorage.setItem(KEY, JSON.stringify({ style, budget, season }))
    } catch {
      /* ignore */
    }
  }, [style, budget, season])

  const body = useCallback(
    (extra: object) => ({ v: visitor, g, letter: profile?.letter, shoe: profile?.shoe, waist: profile?.waist, style, budget, season, ...extra }),
    [g, profile, style, budget, season],
  )

  const histRef = useRef(hist)
  histRef.current = hist
  // "the stylist is working" captions while a new look is being put together
  useEffect(() => {
    if (!busy) return
    setStep(0)
    const t = setInterval(() => setStep((x) => (x + 1) % BUILD.length), 420)
    return () => clearInterval(t)
  }, [busy])

  const fetchLook = useCallback(
    (reset: boolean) => {
      const id = ++req.current
      setBusy(true)
      setErr('')
      return api
        .look(
          body({
            seed: seed.current++,
            locked: reset ? {} : locked,
            // pieces from the last looks step back, so the next one feels new
            // everything shown in this visit, in any style: switching style must not bring back the same pieces
            recent: shownIds.slice(-60),
          }),
        )
        .then(async (r) => {
          if (id !== req.current) return
          // the pieces drop in only once their photos are ready
          if (!('error' in r)) await preload(r.items.map((c) => c.i), 1200)
          if (id !== req.current) return
          if (!('error' in r)) r.items.forEach((c) => shownIds.push(c.id))
          if ('error' in r) {
            if (reset) setHist([]), setHi(-1)
            setErr(r.error)
            if (!reset) say(r.error)
            return
          }
          setDir(1)
          const idx = reset ? 0 : histRef.current.length
          setFresh(idx)
          // after the look has assembled, settle without starting another animation
          setTimeout(
            () =>
              setFresh((f) => {
                if (f !== idx) return f
                setDir(0)
                return -1
              }),
            5200,
          )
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
    if (style && hist.length) kept = { at: Date.now(), g, style, budget, season, hist, hi, locked, seed: seed.current }
  }, [g, style, budget, season, hist, hi, locked])

  useEffect(() => {
    if (!style) return
    if (restoredRef.current) {
      restoredRef.current = false
      return
    }
    seed.current = 0
    setLocked({})
    fetchLook(true)
  }, [style, budget, season, g]) // eslint-disable-line react-hooks/exhaustive-deps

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

  // swipe between looks: the board follows the finger (written straight to the DOM), flies out, next look builds in
  const boardEl = useRef<HTMLDivElement>(null)
  const drag = useRef({ x: 0, y: 0, t: 0, dx: 0, on: false, moved: false, axis: '', id: 0 })
  const paintBoard = (dx: number, mode: '' | 'back' | 'out') => {
    const el = boardEl.current
    if (!el) return
    el.style.animation = 'none'
    el.style.transition = mode === 'back' ? 'transform 0.45s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.3s' : mode === 'out' ? 'transform 0.26s cubic-bezier(0.4, 0, 1, 1), opacity 0.26s' : 'none'
    el.style.transform = dx ? `translate3d(${dx}px, 0, 0) rotate(${dx / 45}deg)` : ''
    el.style.opacity = mode === 'out' ? '0' : String(1 - Math.min(0.35, Math.abs(dx) / 900))
  }
  // a new look: every tile flips through candidates, then they stop one by one
  useEffect(() => {
    const l = hist[hi]
    if (fresh !== hi || !l) return
    const n = l.items.length
    setLanded(0)
    const timers: ReturnType<typeof setTimeout>[] = []
    for (let i = 0; i < n; i++)
      timers.push(
        setTimeout(() => {
          setLanded(i + 1)
          navigator.vibrate?.(7)
        }, i * STEP + PIECE),
      )
    timers.push(setTimeout(() => setLanded(99), (n - 1) * STEP + PIECE + 1500))
    // items looked through, counting up while the reel runs
    const target = l.scanned || 120
    const t0 = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ((n - 1) * STEP + PIECE))
      setScan(Math.round(target * (1 - Math.pow(1 - k, 2))))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      timers.forEach(clearTimeout)
      cancelAnimationFrame(raf)
    }
  }, [fresh, hi]) // eslint-disable-line react-hooks/exhaustive-deps
  const picking = landed !== 99 && !!look && landed < look.items.length

  // a look that could not be loaded: bring the old board back
  useEffect(() => {
    const el = boardEl.current
    if (!busy && el && el.style.opacity === '0') paintBoard(0, 'back')
  }, [busy, hi]) // eslint-disable-line react-hooks/exhaustive-deps
  const onDown = (e: React.PointerEvent) => {
    if ((e.pointerType === 'mouse' && e.button !== 0) || busy) return
    drag.current = { x: e.clientX, y: e.clientY, t: Date.now(), dx: 0, on: true, moved: false, axis: '', id: e.pointerId }
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d.on) return
    const mx = e.clientX - d.x
    const my = e.clientY - d.y
    if (!d.axis && Math.hypot(mx, my) > 7) {
      d.axis = Math.abs(mx) > Math.abs(my) * 0.8 ? 'x' : 'y'
      if (d.axis === 'x') (e.currentTarget as HTMLElement).setPointerCapture(d.id)
    }
    if (d.axis !== 'x') return
    d.moved = true
    // nothing before the first look: resist
    d.dx = mx > 0 && hi <= 0 ? mx * 0.25 : mx
    paintBoard(d.dx, '')
  }
  const onUp = () => {
    const d = drag.current
    if (!d.on) return
    d.on = false
    if (d.axis !== 'x') return
    const v = d.dx / Math.max(1, Date.now() - d.t)
    const w = boardEl.current?.offsetWidth ?? 360
    if (d.dx < -80 || (v < -0.45 && d.dx < -25)) {
      paintBoard(-w * 1.2, 'out')
      setTimeout(next, 200)
    } else if (hi > 0 && (d.dx > 80 || (v > 0.45 && d.dx > 25))) {
      paintBoard(w * 1.2, 'out')
      setTimeout(prev, 200)
    } else paintBoard(0, 'back')
    setTimeout(() => (d.moved = false), 50)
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
  const total = useCount(look?.total ?? 0)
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
          <div className="zseg season" role="radiogroup" aria-label="Godišnje doba">
            {SEASONS.map(({ k, n, I }) => (
              <button key={k} role="radio" aria-checked={k === season} aria-label={n} title={n} className={k === season ? 'on' : ''} onClick={() => setSeason(k)}>
                <I size={17} stroke={2} />
                {k === season && <span>{n}</span>}
              </button>
            ))}
          </div>
          <div className="zseg" role="radiogroup" aria-label="Budžet do">
            {BUDGETS.map((b) => (
              <button key={b} role="radio" aria-checked={b === budget} className={b === budget ? 'on' : ''} onClick={() => setBudget(b)}>
                {b / 1000}k
              </button>
            ))}
          </div>
        </div>
        <div className="ofx-title">
          {look && picking ? (
            <div className="ofx-scan" aria-live="polite">
              <h1>
                Biram {PICK[look.items[landed]?.slot] ?? 'look'}
                <i className="dots">
                  <b />
                  <b />
                  <b />
                </i>
              </h1>
              <p>
                Pregledano <b>{scan.toLocaleString('sr-RS')}</b> stvari u tvojoj veličini
              </p>
            </div>
          ) : look ? (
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
        onPointerCancel={() => ((drag.current.on = false), paintBoard(0, 'back'))}
      >
        {look ? (
          <div
            key={hi + ':' + look.items.map((c) => c.id).join(',')}
            className={
              'board n' + look.items.length + (fresh === hi ? ' fresh' : dir > 0 ? ' in-r' : dir < 0 ? ' in-l' : '') + (busy ? ' busy' : '') + (picking ? ' picking' : '')
            }
            ref={boardEl}
          >
            {look.items.map((c, i) => {
              // flat-lay + scanner: the piece drops onto the board like a cut-out photo, a lime line scans it sharp
              const fx = fresh === hi && landed !== 99
              const pos = c.fit ? undefined : { objectPosition: TILE_FOCUS[c.slot] ?? focus(c)?.objectPosition }
              return (
                <button
                  key={c.slot}
                  className={
                    'tile g' + area[i] + (c.fit ? ' contain' : '') + (c.slot === 'shoes' ? ' shoes' : '') + (locked[c.slot] === c.id ? ' locked' : '') +
                    (fx ? ' fx' : '')
                  }
                  style={{ ['--d' as string]: `${i * STEP}ms`, ['--r' as string]: `${i % 2 ? 9 : -9}deg` }}
                  onClick={() => !drag.current.moved && setSheet(i)}
                  aria-label={`${c.label}: ${c.b} ${c.t}, ${rsdShort(c.p)} RSD — zameni`}
                >
                  {fx && <img className="ghost" src={c.i} alt="" draggable={false} style={pos} aria-hidden="true" />}
                  <img src={c.i} alt="" draggable={false} style={pos} />
                  {fx && (
                    <>
                      <span className="scangrid" aria-hidden="true" />
                      <span className="scanline" aria-hidden="true" />
                      {!!c.m && <span className="match">✓ {c.m}% match</span>}
                    </>
                  )}
                  <span className="tag">
                    {c.label} · {rsdShort(c.p)}
                  </span>
                  <span className="sw">{locked[c.slot] === c.id ? <IconLock size={16} /> : <IconArrowsExchange size={17} />}</span>
                </button>
              )
            })}
          </div>
        ) : (
          <div className={'board n3 sk' + (err && !busy ? ' empty' : '')}>
            <span className="tile ga" />
            <span className="tile gb" />
            <span className="tile gs" />
          </div>
        )}
        {busy && (
          <div className="ofx-busy" key={step}>
            <IconSparkles size={16} /> {BUILD[step]}
          </div>
        )}
      </div>

      <div className="ofx-foot">
        <div className="ofx-dots" aria-hidden="true">
          {hist.slice(-8).map((_, k) => (
            <i key={k} className={k + Math.max(0, hist.length - 8) === hi ? 'on' : ''} />
          ))}
        </div>
        <p className="ofx-hint">
          {look && look.saved > 0 && <b className="saved">Ušteda {rsdShort(look.saved)} RSD · </b>}
          {nLock ? `Zadržano: ${nLock} · ` : ''}
          <span className="m-only">Prevuci za novi look</span>
          <span className="d-only">← → za novi look</span>
          {!(look && look.saved > 0) && ' · dodirni stvar da je zameniš'}
        </p>
      </div>

      <div className="ofx-bar">
        <button className="nav" onClick={prev} disabled={hi <= 0} aria-label="Prethodni look">
          <IconChevronLeft size={24} stroke={2.4} />
        </button>
        <button className={'save' + (allSaved ? ' on' : '')} onClick={save} disabled={!look}>
          {allSaved ? <IconHeartFilled size={20} /> : <IconHeart size={20} stroke={2.2} />}
          <span>{allSaved ? 'Sačuvano' : 'Sačuvaj look'}</span>
          {look && <small>{rsdShort(total)} RSD</small>}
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
  const sheetRef = useRef<HTMLDivElement>(null)
  useSwipeDown(sheetRef, onClose)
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
      <div ref={sheetRef} className="zsheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={'Zameni: ' + cur.label}>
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
