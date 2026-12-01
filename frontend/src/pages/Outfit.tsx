import { IconArrowsShuffle, IconHeart, IconHeartFilled } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, rsdShort, type Card } from '../api'
import { StoreTag } from '../components/ProductCard'
import { sizeParams, toggleFav, useFavs, useProfile } from '../state'
import { ev } from '../track'

const BUDGETS = [5000, 8000, 12000, 20000]
const SLOT: Record<string, string> = {
  jakne: 'Jakna', majice: 'Gornji deo', kosulje: 'Gornji deo', dzemperi: 'Gornji deo', duksevi: 'Gornji deo', haljine: 'Haljina',
  farmerke: 'Donji deo', pantalone: 'Donji deo', suknje: 'Donji deo', sortsevi: 'Donji deo',
  patike: 'Obuća', cipele: 'Obuća', cizme: 'Obuća', sandale: 'Obuća',
}

/** A complete look from sale items in your size, within a budget. */
export default function Outfit() {
  const profile = useProfile()
  const favs = useFavs()
  const [budget, setBudget] = useState(8000)
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6))
  const [look, setLook] = useState<{ items: Card[]; total: number; saved: number } | null>(null)
  const [spin, setSpin] = useState(0)

  useEffect(() => {
    const q = sizeParams(profile)
    q.set('g', profile?.g ?? 'w')
    q.set('budget', String(budget))
    q.set('seed', String(seed))
    setLook(null)
    api.outfit(q).then(setLook).catch(() => setLook({ items: [], total: 0, saved: 0 }))
  }, [budget, seed, profile])

  const allSaved = !!look?.items.length && look.items.every((c) => favs.some((f) => f.id === c.id))

  return (
    <div className="outfit">
      <section className="feed-head">
        <h1>Složi autfit</h1>
        <p className="sub">Ceo look sa popusta, u tvojoj veličini, u okviru budžeta.</p>
        <div className="budgets">
          {BUDGETS.map((b) => (
            <button key={b} className={'chip' + (b === budget ? ' on' : '')} onClick={() => setBudget(b)}>
              do {rsdShort(b)}
            </button>
          ))}
        </div>
      </section>

      {!look && (
        <div className="look sk-look">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={'lk lk' + i} />
          ))}
        </div>
      )}
      {look && look.items.length === 0 && (
        <div className="empty">
          <h3>Nema dovoljno stvari za look</h3>
          <p>Probaj veći budžet ili proveri veličine.</p>
        </div>
      )}
      {look && look.items.length > 0 && (
        <>
          <div className={'look n' + look.items.length} key={spin}>
            {look.items.map((c, i) => (
              <Link to={`/p/${c.id}`} key={c.id} className={'lk lk' + i + (c.fit ? ' contain' : '')} style={{ ['--i' as string]: i }}>
                <img src={c.i} alt={c.t} loading="lazy" />
                <span className="lk-slot">{SLOT[c.c] ?? 'Komad'}</span>
                <div className="lk-info">
                  <div className="row1">
                    <span className="brand-n">{c.b}</span>
                    <StoreTag slug={c.s} brand={c.b} />
                  </div>
                  <div className="prices">
                    <b className="sale">{rsdShort(c.p)}</b>
                    {c.o && <s>{rsdShort(c.o)}</s>}
                  </div>
                </div>
              </Link>
            ))}
          </div>
          <div className="look-sum">
            <div>
              <span className="muted">Ukupno</span>
              <b>{rsdShort(look.total)} RSD</b>
            </div>
            <div>
              <span className="muted">Uštedeo/la si</span>
              <b className="good">{rsdShort(look.saved)} RSD</b>
            </div>
          </div>
          <div className="look-btns">
            <button
              className="primary big"
              onClick={() => {
                setSeed((s) => s + 1)
                setSpin((x) => x + 1)
              }}
            >
              <IconArrowsShuffle size={20} /> Drugi look
            </button>
            <button
              className={'ghost-b' + (allSaved ? ' on' : '')}
              onClick={() =>
                look.items.forEach((c) => {
                  if (toggleFav(c.id, c.p, !allSaved) && !allSaved) ev('fav', c.id)
                })
              }
            >
              {allSaved ? <IconHeartFilled size={20} /> : <IconHeart size={20} />} {allSaved ? 'Sačuvano' : 'Sačuvaj look'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
