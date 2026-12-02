import { IconArrowsShuffle, IconHeart, IconHeartFilled, IconLock, IconLockOpen, IconRefresh, IconSparkles } from '@tabler/icons-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, rsdShort, type Card, type Look, type StyleCard } from '../api'
import { StoreTag } from '../components/ProductCard'
import { toggleFav, useFavs, useProfile } from '../state'
import { ev } from '../track'

const BUDGETS = [5000, 8000, 12000, 20000]
const KEY = 'ulov.outfit'

/** A complete look in one style, colours that go together, within budget — from sale items in your size. */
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
  const [style, setStyle] = useState(saved0.style ?? '')
  const [budget, setBudget] = useState(saved0.budget ?? 8000)
  const [seed, setSeed] = useState(0)
  const [look, setLook] = useState<Look | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [locked, setLocked] = useState<Record<string, number>>({})
  const [swapping, setSwapping] = useState('')
  const req = useRef(0)
  const g = profile?.g ?? 'w'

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

  // new look when style / budget / seed change
  useEffect(() => {
    if (!style) return
    const id = ++req.current
    setBusy(true)
    setErr('')
    api
      .look(body({ seed, locked }))
      .then((r) => {
        if (id !== req.current) return
        if ('error' in r) {
          setErr(r.error)
          setLook(null)
        } else setLook(r)
      })
      .catch(() => id === req.current && setErr('Greška. Pokušaj ponovo.'))
      .finally(() => id === req.current && setBusy(false))
  }, [style, budget, seed]) // eslint-disable-line react-hooks/exhaustive-deps

  const swap = (slot: string) => {
    if (!look) return
    setSwapping(slot)
    const current = Object.fromEntries(look.items.map((i) => [i.slot, i.id]))
    api
      .look(body({ swap: slot, current, seed: Math.floor(Math.random() * 1e6) }))
      .then((r) => {
        if ('error' in r) {
          setErr(r.error)
          setTimeout(() => setErr(''), 2500)
        } else setLook({ ...r, name: look.name, why: look.why, ai: look.ai })
      })
      .finally(() => setSwapping(''))
  }
  const toggleLock = (slot: string, id: number) =>
    setLocked((l) => {
      const n = { ...l }
      if (n[slot] === id) delete n[slot]
      else n[slot] = id
      return n
    })
  const changeStyle = (k: string) => {
    setLocked({})
    setSeed(0)
    setStyle(k)
  }

  const allSaved = !!look?.items.length && look.items.every((c) => favs.some((f) => f.id === c.id))
  const cur = styles?.find((s) => s.k === style)

  return (
    <div className="outfit">
      <section className="feed-head">
        <h1>Složi autfit</h1>
        <p className="sub">Izaberi stil — složićemo ceo look sa popusta, u tvojoj veličini.</p>
      </section>

      <div className="styles-row">
        {(styles ?? Array.from({ length: 6 }).map(() => null)).map((s, i) =>
          s ? (
            <button key={s.k} className={'style-c' + (s.k === style ? ' on' : '')} onClick={() => changeStyle(s.k)} style={{ ['--i' as string]: i }}>
              <span className={'sc-ph' + (s.f ? ' contain' : '')}>{s.i && <img src={s.i} alt="" loading="lazy" />}</span>
              <b>{s.n}</b>
            </button>
          ) : (
            <div key={i} className="style-c sk">
              <span className="sc-ph" />
            </div>
          ),
        )}
      </div>

      <div className="budget-seg" role="radiogroup" aria-label="Budžet">
        <span>Budžet do</span>
        <div>
          {BUDGETS.map((b) => (
            <button key={b} role="radio" aria-checked={b === budget} className={b === budget ? 'on' : ''} onClick={() => (setLocked({}), setBudget(b))}>
              {rsdShort(b)}
            </button>
          ))}
        </div>
      </div>

      {err && !look && !busy && (
        <div className="empty">
          <h3>Nema dovoljno stvari</h3>
          <p>{err} Probaj drugi stil ili veći budžet.</p>
        </div>
      )}
      {err && look && <div className="toast">{err}</div>}

      {(look || busy) && (
        <section className={'look-card' + (busy ? ' busy' : '')}>
          <div className="lc-head">
            <span className="lc-style">
              {cur?.n ?? ''}
              {look?.ai && (
                <i className="ai">
                  <IconSparkles size={13} /> AI stilista
                </i>
              )}
            </span>
            {!look ? (
              <>
                <div className="line w60 tall" />
                <div className="line w80" />
              </>
            ) : (
              <>
                <h2 key={look.name}>{look.name}</h2>
                <p>{look.why}</p>
              </>
            )}
          </div>
          <div className={'lc-grid n' + (look?.items.length ?? 3)}>
            {!look
              ? [0, 1, 2].map((i) => (
                  <div key={i} className="lc-item sk">
                    <div className="lc-ph" />
                  </div>
                ))
              : look.items.map((c, i) => (
                  <Piece
                    key={c.slot + c.id}
                    c={c}
                    i={i}
                    locked={locked[c.slot] === c.id}
                    swapping={swapping === c.slot}
                    onLock={() => toggleLock(c.slot, c.id)}
                    onSwap={() => swap(c.slot)}
                  />
                ))}
          </div>
          {busy && <div className="lc-busy">Stilista slaže look…</div>}
        </section>
      )}

      {look && (
        <>
          <div className="look-sum">
            <div>
              <span className="muted">Ukupno</span>
              <b>{rsdShort(look.total)} RSD</b>
            </div>
            <div>
              <span className="muted">Ušteda</span>
              <b className="good">{rsdShort(look.saved)} RSD</b>
            </div>
          </div>
          <div className="look-btns">
            <button className="primary big" onClick={() => setSeed((s) => s + 1)} disabled={busy}>
              <IconArrowsShuffle size={20} /> {Object.keys(locked).length ? 'Složi ostalo' : 'Drugi look'}
            </button>
            <button
              className={'ghost-b' + (allSaved ? ' on' : '')}
              onClick={() =>
                look.items.forEach((c) => {
                  const was = favs.some((f) => f.id === c.id)
                  if (toggleFav(c.id, c.p, !allSaved) && !was) ev('fav', c.id)
                })
              }
            >
              {allSaved ? <IconHeartFilled size={20} /> : <IconHeart size={20} />} {allSaved ? 'Sačuvano' : 'Sačuvaj look'}
            </button>
          </div>
          <p className="fine">Katanac zadržava stvar, a „Složi ostalo“ menja samo ostatak looka.</p>
        </>
      )}
    </div>
  )
}

function Piece({
  c,
  i,
  locked,
  swapping,
  onLock,
  onSwap,
}: {
  c: Card & { slot: string; label: string }
  i: number
  locked: boolean
  swapping: boolean
  onLock: () => void
  onSwap: () => void
}) {
  return (
    <div className={'lc-item' + (swapping ? ' swapping' : '') + (locked ? ' locked' : '')} style={{ ['--i' as string]: i }}>
      <Link to={`/p/${c.id}`} className={'lc-ph' + (c.fit ? ' contain' : '')}>
        <img src={c.i} alt={c.t} loading="lazy" />
        {c.d > 0 && <span className="badge">−{c.d}%</span>}
      </Link>
      <div className="lc-acts">
        <button onClick={onLock} className={locked ? 'on' : ''} aria-label={locked ? 'Otključaj' : 'Zadrži ovu stvar'} title={locked ? 'Otključaj' : 'Zadrži ovu stvar'}>
          {locked ? <IconLock size={17} /> : <IconLockOpen size={17} />}
        </button>
        <button onClick={onSwap} disabled={locked || swapping} aria-label="Zameni ovu stvar" title="Zameni ovu stvar">
          <IconRefresh size={17} className={swapping ? 'spin' : ''} />
        </button>
      </div>
      <div className="lc-info">
        <span className="lc-slot">{c.label}</span>
        <div className="row1">
          <span className="brand-n">{c.b}</span>
          <StoreTag slug={c.s} brand={c.b} />
        </div>
        <div className="title">{c.t}</div>
        <div className="prices">
          <b className="sale">{rsdShort(c.p)}</b>
          {c.o && <s>{rsdShort(c.o)}</s>}
        </div>
      </div>
    </div>
  )
}
