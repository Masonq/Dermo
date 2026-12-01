import { useEffect, useState } from 'react'
import { get, post, type Card, type Meta } from '../api'
import { rsd } from '../i18n'

type Pair = { score: number; a: Card & { id: number }; b: Card & { id: number } }
const LS = 'dermo.admin'

function tokenGet() { try { return localStorage.getItem(LS) || '' } catch { return '' } }

async function aget<T>(url: string, tok: string): Promise<T> {
  const r = await fetch(url, { headers: { 'X-Admin': tok } })
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

export default function Admin() {
  const [tok, setTok] = useState(tokenGet())
  const [ok, setOk] = useState(false)
  const [pairs, setPairs] = useState<Pair[]>([])
  const [stats, setStats] = useState<Record<string, unknown> | null>(null)
  const [meta, setMeta] = useState<Meta | null>(null)
  const [brand, setBrand] = useState('')
  const [msg, setMsg] = useState('')

  const load = () => {
    aget<{ pairs: Pair[] }>(`/api/admin/review?brand=${encodeURIComponent(brand)}`, tok)
      .then((r) => { setPairs(r.pairs); setOk(true); try { localStorage.setItem(LS, tok) } catch { /* */ } })
      .catch(() => { setOk(false); setMsg('Pogrešan token') })
    aget<Record<string, unknown>>('/api/admin/stats', tok).then(setStats).catch(() => {})
    get<Meta>('/api/meta', false).then(setMeta)
  }
  useEffect(() => { if (tok) load() }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  const merge = async (keep: number, drop: number) => {
    await post('/api/admin/merge', { keep, drop }, { 'X-Admin': tok })
    setPairs((p) => p.filter((x) => x.a.id !== drop && x.b.id !== drop))
  }
  const saveStore = async (slug: string, fee: string, free: string) => {
    await post('/api/admin/store', { slug, delivery_fee: fee === '' ? null : Number(fee), free_from: free === '' ? null : Number(free) }, { 'X-Admin': tok })
    setMsg('Sačuvano')
  }

  if (!ok) {
    return (
      <div className="admin narrow">
        <h1 className="page-title">Admin</h1>
        <form onSubmit={(e) => { e.preventDefault(); load() }} className="scanner-row">
          <input type="password" value={tok} onChange={(e) => setTok(e.target.value)} placeholder="token" />
          <button className="btn primary">OK</button>
        </form>
        {msg && <p className="muted">{msg}</p>}
      </div>
    )
  }
  return (
    <div className="admin">
      <h1 className="page-title">Admin</h1>
      {msg && <p className="muted">{msg}</p>}
      {stats && <pre className="panel small">{JSON.stringify(stats, null, 1)}</pre>}

      <section className="block">
        <h2>Dostava po apotekama</h2>
        <div className="admin-stores">
          {meta?.stores.map((s) => <StoreRow key={s.slug} s={s} onSave={saveStore} />)}
        </div>
      </section>

      <section className="block">
        <div className="block-head"><h2>Možda isti proizvod ({pairs.length})</h2>
          <form onSubmit={(e) => { e.preventDefault(); load() }} className="scanner-row">
            <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="brend" />
            <button className="btn">Filter</button>
          </form>
        </div>
        {pairs.map((p) => (
          <div key={`${p.a.id}-${p.b.id}`} className="pair panel">
            <span className="tag gold">{Math.round(p.score * 100)}%</span>
            {[p.a, p.b].map((x) => (
              <a key={x.id} href={`/p/${x.slug}`} target="_blank" rel="noopener">
                <b>{x.brand}</b> {x.name} <span className="muted">{x.size} · {x.stores} ap. · {rsd(x.min)}</span>
              </a>
            ))}
            <div className="pair-act">
              <button className="btn primary" onClick={() => merge(p.a.id, p.b.id)}>Spoji</button>
              <button className="btn" onClick={() => setPairs((all) => all.filter((y) => y !== p))}>Različito</button>
            </div>
          </div>
        ))}
      </section>
    </div>
  )
}

function StoreRow({ s, onSave }: { s: Meta['stores'][number]; onSave: (slug: string, fee: string, free: string) => void }) {
  const [fee, setFee] = useState(s.delivery == null ? '' : String(s.delivery))
  const [free, setFree] = useState(s.free_from == null ? '' : String(s.free_from))
  return (
    <form className="admin-store" onSubmit={(e) => { e.preventDefault(); onSave(s.slug, fee, free) }}>
      <b>{s.name}</b><span className="muted">{s.items}</span>
      <input inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="dostava RSD" />
      <input inputMode="numeric" value={free} onChange={(e) => setFree(e.target.value)} placeholder="besplatno od" />
      <button className="btn">OK</button>
    </form>
  )
}
