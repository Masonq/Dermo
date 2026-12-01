import { IconAdjustmentsHorizontal, IconArrowsSort, IconRosetteDiscountCheck, IconSearch, IconX } from '@tabler/icons-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, type Card } from '../api'
import { useMeta } from '../App'
import FilterSheet from '../components/FilterSheet'
import ProductCard, { CardSkeleton } from '../components/ProductCard'
import { profileLabel, setProfile, sizeParams, useProfile } from '../state'

export const FILTER_KEYS = ['cat', 'store', 'brand', 'color', 'pmin', 'pmax', 'disc', 'honest', 'sort', 'q'] as const
const SORTS: [string, string][] = [
  ['top', 'Najveći popust'],
  ['new', 'Najnovije'],
  ['cheap', 'Najjeftinije'],
  ['exp', 'Najskuplje'],
]

export function useFeedQuery(shelf: string) {
  const [sp] = useSearchParams()
  const profile = useProfile()
  return useMemo(() => {
    const q = sizeParams(profile)
    if (profile) q.set('g', profile.g)
    for (const k of FILTER_KEYS) {
      const v = sp.get(k)
      if (v) q.set(k, v)
    }
    if (shelf) q.set('shelf', shelf)
    return q
  }, [sp, profile, shelf])
}

export default function Feed({ shelf }: { shelf: string }) {
  const meta = useMeta()
  const profile = useProfile()
  const [sp, setSp] = useSearchParams()
  const base = useFeedQuery(shelf)
  const key = base.toString()
  const [items, setItems] = useState<Card[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [done, setDone] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [q, setQ] = useState(sp.get('q') ?? '')
  const [lastShelf, setLastShelf] = useState<Card[]>([])
  const sentinel = useRef<HTMLDivElement>(null)
  const req = useRef(0)

  const upd = useCallback(
    (k: string, v: string) => {
      const n = new URLSearchParams(sp)
      if (v) n.set(k, v)
      else n.delete(k)
      setSp(n, { replace: true })
    },
    [sp, setSp],
  )

  // first page on every filter change
  useEffect(() => {
    const id = ++req.current
    setLoading(true)
    setDone(false)
    setPage(1)
    const qq = new URLSearchParams(key)
    qq.set('page', '1')
    api
      .feed(qq)
      .then((r) => {
        if (id !== req.current) return
        setItems(r.items)
        setTotal(r.total)
        setDone(r.items.length >= r.total)
      })
      .catch(() => id === req.current && (setItems([]), setTotal(0)))
      .finally(() => id === req.current && setLoading(false))
  }, [key])

  // "last sizes" strip on the main feed
  const plain = !shelf && FILTER_KEYS.every((k) => !sp.get(k))
  useEffect(() => {
    if (!plain || !profile) return setLastShelf([])
    const qq = sizeParams(profile)
    qq.set('g', profile.g)
    qq.set('shelf', 'last')
    qq.set('per', '12')
    api.feed(qq).then((r) => setLastShelf(r.items)).catch(() => {})
  }, [plain, profile])

  const more = useCallback(() => {
    if (loading || done) return
    const id = req.current
    const next = page + 1
    setLoading(true)
    const qq = new URLSearchParams(key)
    qq.set('page', String(next))
    api
      .feed(qq)
      .then((r) => {
        if (id !== req.current) return
        setItems((x) => {
          const seen = new Set(x.map((c) => c.id))
          const all = [...x, ...r.items.filter((c) => !seen.has(c.id))]
          setDone(r.items.length === 0 || all.length >= r.total)
          return all
        })
        setPage(next)
      })
      .finally(() => id === req.current && setLoading(false))
  }, [loading, done, page, key])

  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver((e) => e[0].isIntersecting && more(), { rootMargin: '900px' })
    io.observe(el)
    return () => io.disconnect()
  }, [more])

  // search: apply after a short pause
  useEffect(() => {
    const t = setTimeout(() => {
      if ((sp.get('q') ?? '') !== q.trim()) upd('q', q.trim())
    }, 400)
    return () => clearTimeout(t)
  }, [q]) // eslint-disable-line react-hooks/exhaustive-deps

  const cats = (sp.get('cat') ?? '').split(',').filter(Boolean)
  const nFilters = ['store', 'brand', 'color', 'pmin', 'pmax'].filter((k) => sp.get(k)).length
  const disc = sp.get('disc') ?? ''
  const sort = sp.get('sort') ?? 'top'
  const g = profile?.g ?? 'w'

  return (
    <div className="feed">
      <section className="feed-head">
        <div className="fh-top">
          <div>
            <h1>{shelf === 'last' ? 'Poslednje veličine' : 'Popusti u tvojoj veličini'}</h1>
            <p className="sub">
              {total === null ? (
                <span className="line w40 inline" />
              ) : (
                <>
                  <b>{total.toLocaleString('sr-RS')}</b> {plural(total)}
                  {profile && profileLabel(profile) && (
                    <>
                      {' · '}
                      <Link to="/profil" className="u">
                        {profileLabel(profile)}
                      </Link>
                    </>
                  )}
                </>
              )}
            </p>
            {shelf === 'last' && (
              <p className="hint">Na popustu, tvoja veličina je još tu — ali ostalo je samo par komada.</p>
            )}
          </div>
          <div className="seg small">
            <button className={g === 'w' ? 'on' : ''} onClick={() => profile && setProfile({ ...profile, g: 'w' })}>
              Žene
            </button>
            <button className={g === 'm' ? 'on' : ''} onClick={() => profile && setProfile({ ...profile, g: 'm' })}>
              Muškarci
            </button>
          </div>
        </div>
        <label className="search">
          <IconSearch size={19} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Traži: patike, Nike, kaput…"
            enterKeyHint="search"
            aria-label="Pretraga"
          />
          {q && (
            <button className="ghost icon" onClick={() => setQ('')} aria-label="Obriši">
              <IconX size={17} />
            </button>
          )}
        </label>
        <div className="chips scroll">
          <button className={'chip' + (cats.length === 0 ? ' on' : '')} onClick={() => upd('cat', '')}>
            Sve
          </button>
          {meta?.cats
            .filter((c) => c.n > 0)
            .map((c) => {
              const on = cats.includes(c.k)
              return (
                <button
                  key={c.k}
                  className={'chip' + (on ? ' on' : '')}
                  onClick={() => upd('cat', (on ? cats.filter((x) => x !== c.k) : [...cats, c.k]).join(','))}
                >
                  {c.l}
                </button>
              )
            })}
        </div>
        <div className="toolbar">
          <button className={'tool' + (nFilters ? ' on' : '')} onClick={() => setSheet(true)}>
            <IconAdjustmentsHorizontal size={18} /> Filteri{nFilters > 0 && <span className="count">{nFilters}</span>}
          </button>
          {['30', '50', '70'].map((d) => (
            <button key={d} className={'tool' + (disc === d ? ' on' : '')} onClick={() => upd('disc', disc === d ? '' : d)}>
              −{d}%+
            </button>
          ))}
          <button
            className={'tool' + (sp.get('honest') ? ' on' : '')}
            onClick={() => upd('honest', sp.get('honest') ? '' : '1')}
            title="Sakrij popuste za koje smo videli da cena nije zaista bila viša"
          >
            <IconRosetteDiscountCheck size={18} /> Bez lažnih
          </button>
          <label className="tool sort">
            <IconArrowsSort size={18} />
            <select value={sort} onChange={(e) => upd('sort', e.target.value === 'top' ? '' : e.target.value)} aria-label="Sortiranje">
              {SORTS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {lastShelf.length > 0 && (
        <section className="strip">
          <div className="strip-h">
            <h2>Poslednje veličine</h2>
            <Link to="/poslednje" className="u">
              Sve
            </Link>
          </div>
          <div className="strip-row">
            {lastShelf.map((c, i) => (
              <ProductCard key={c.id} c={c} i={i} />
            ))}
          </div>
        </section>
      )}

      <section className="grid">
        {items.map((c, i) => (
          <ProductCard key={c.id} c={c} i={i % 24} />
        ))}
        {loading && <CardSkeleton n={items.length ? 4 : 8} />}
      </section>
      {!loading && items.length === 0 && <Empty shelf={shelf} onReset={() => setSp(new URLSearchParams(), { replace: true })} />}
      <div ref={sentinel} className="sentinel" />
      {done && items.length > 0 && <p className="end">To je sve za sada. Nove cene stižu dva puta dnevno.</p>}

      {sheet && <FilterSheet onClose={() => setSheet(false)} base={base} />}
    </div>
  )
}

function plural(n: number) {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return 'stvar'
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'stvari'
  return 'stvari'
}

function Empty({ shelf, onReset }: { shelf: string; onReset: () => void }) {
  const meta = useMeta()
  const collecting = meta && meta.sale === 0
  return (
    <div className="empty rise">
      <h3>{collecting ? 'Skupljamo cene…' : shelf === 'last' ? 'Nema poslednjih komada' : 'Ništa ne odgovara filterima'}</h3>
      <p>
        {collecting
          ? 'Prvo prikupljanje iz svih prodavnica traje oko sat vremena. Stvari se pojavljuju postepeno — osveži stranicu malo kasnije.'
          : shelf === 'last'
            ? 'Trenutno nijedna stvar na popustu nije pri kraju u tvojoj veličini.'
            : 'Probaj da skloniš neki filter ili promeniš veličinu.'}
      </p>
      {!collecting && (
        <button className="primary" onClick={onReset}>
          Poništi filtere
        </button>
      )}
    </div>
  )
}
