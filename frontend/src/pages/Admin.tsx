import { IconEye, IconEyeOff, IconPlayerPlay, IconRefresh, IconSearch, IconTrash } from '@tabler/icons-react'
import { useCallback, useEffect, useState } from 'react'
import { rsdShort } from '../api'
import Logo from '../components/Logo'

const KEY = 'ulov.admin'
type Tab = 'home' | 'stores' | 'products' | 'nocat' | 'health'

async function call<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const tok = localStorage.getItem(KEY) ?? ''
  const r = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', 'x-admin': tok, ...(opts.headers || {}) } })
  if (r.status === 403) throw new Error('403')
  if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.detail || String(r.status))
  return r.json()
}

type Overview = {
  stores: { slug: string; name: string; color: string; enabled: boolean; active: number; sale: number; nocat: number; last_run: string | null; ok: boolean | null; error: string; minutes: number | null }[]
  stats: Record<string, Record<string, number>>
  days: { d: string; v: number; c: number }[]
  top_stores: { n: string; c: number }[]
  top_items: { id: number; t: string; b: string; i: string; c: number }[]
  health: { disk_free_gb: number; disk_total_gb: number; next_run: string; running: boolean; errors: string[] }
}
type Row = { id: number; t: string; b: string; s: string; sn: string; i: string; p: number; o: number | null; d: number; c: string; g: string; h: string; hl: boolean; hid: boolean; lock: boolean; sale: boolean; hit: boolean; url: string }

export default function Admin() {
  const [ok, setOk] = useState(!!localStorage.getItem(KEY))
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<Tab>('home')
  const [ov, setOv] = useState<Overview | null>(null)
  const [msg, setMsg] = useState('')

  const flash = (m: string) => {
    setMsg(m)
    setTimeout(() => setMsg(''), 2500)
  }
  const load = useCallback(() => {
    call<Overview>('/api/admin/overview')
      .then(setOv)
      .catch((e) => {
        if (e.message === '403') {
          localStorage.removeItem(KEY)
          setOk(false)
          setErr('Pogrešna lozinka')
        }
      })
  }, [])
  useEffect(() => {
    if (ok) load()
  }, [ok, load])
  useEffect(() => {
    document.title = 'Ulov — admin'
  }, [])

  if (!ok)
    return (
      <div className="adm-login">
        <Logo />
        <h1>Admin</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            localStorage.setItem(KEY, pw.trim())
            setErr('')
            setOk(true)
          }}
        >
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Lozinka" autoFocus />
          <button className="primary">Uđi</button>
        </form>
        {err && <p className="warn">{err}</p>}
      </div>
    )

  return (
    <div className="adm">
      <header className="adm-h">
        <Logo small />
        <nav className="adm-tabs">
          {(
            [
              ['home', 'Statistika'],
              ['stores', 'Prodavnice'],
              ['products', 'Stvari'],
              ['nocat', 'Bez kategorije'],
              ['health', 'Sistem'],
            ] as [Tab, string][]
          ).map(([k, l]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {l}
              {k === 'nocat' && ov && ov.stores.reduce((a, s) => a + s.nocat, 0) > 0 && <span className="count">{ov.stores.reduce((a, s) => a + s.nocat, 0)}</span>}
            </button>
          ))}
        </nav>
        <button className="ghost icon" onClick={load} aria-label="Osveži">
          <IconRefresh size={20} />
        </button>
      </header>
      {msg && <div className="toast">{msg}</div>}
      {!ov && <p className="muted">Učitavanje…</p>}
      {ov && tab === 'home' && <Stats ov={ov} />}
      {ov && tab === 'stores' && <Stores ov={ov} reload={load} flash={flash} />}
      {tab === 'products' && <Products flash={flash} />}
      {tab === 'nocat' && <Products flash={flash} nocat />}
      {ov && tab === 'health' && <Health ov={ov} />}
    </div>
  )
}

function Stats({ ov }: { ov: Overview }) {
  const rows: [string, string][] = [
    ['visitors', 'Posetioci'],
    ['view', 'Pregledi stvari'],
    ['click', 'Prelazi u prodavnicu'],
    ['fav', 'Sačuvano'],
    ['share', 'Deljenja'],
  ]
  const max = Math.max(1, ...ov.days.map((d) => d.v))
  return (
    <div className="adm-body">
      <div className="adm-table">
        <div className="tr th">
          <span />
          <span>Danas</span>
          <span>7 dana</span>
          <span>30 dana</span>
        </div>
        {rows.map(([k, l]) => (
          <div className="tr" key={k}>
            <span>{l}</span>
            <b>{ov.stats[k]['1']}</b>
            <b>{ov.stats[k]['7']}</b>
            <b>{ov.stats[k]['30']}</b>
          </div>
        ))}
      </div>
      <h3>Posetioci po danima</h3>
      <div className="bars">
        {ov.days.map((d) => (
          <div key={d.d} className="bar" title={`${d.d}: ${d.v} posetilaca, ${d.c} prelaza`}>
            <i style={{ height: `${(d.v / max) * 100}%` }} />
            <small>{d.d.slice(8)}</small>
          </div>
        ))}
      </div>
      <div className="adm-2">
        <div>
          <h3>Prelazi po prodavnicama (7 dana)</h3>
          {ov.top_stores.length === 0 && <p className="muted">Još nema prelaza.</p>}
          {ov.top_stores.map((s) => (
            <div className="tr" key={s.n}>
              <span>{s.n}</span>
              <b>{s.c}</b>
            </div>
          ))}
        </div>
        <div>
          <h3>Najgledanije stvari (7 dana)</h3>
          {ov.top_items.length === 0 && <p className="muted">Još nema podataka.</p>}
          {ov.top_items.map((s) => (
            <a className="tr item" key={s.id} href={`/p/${s.id}`} target="_blank" rel="noopener">
              <img src={s.i} alt="" />
              <span>
                {s.b} · {s.t}
              </span>
              <b>{s.c}</b>
            </a>
          ))}
        </div>
      </div>
    </div>
  )
}

function Stores({ ov, reload, flash }: { ov: Overview; reload: () => void; flash: (m: string) => void }) {
  const run = (store?: string) =>
    call<{ ok: boolean; msg?: string }>('/api/admin/run', { method: 'POST', body: JSON.stringify({ store }) })
      .then((r) => flash(r.ok ? 'Sakupljanje je pokrenuto' : r.msg || 'Greška'))
      .catch(() => flash('Greška'))
  return (
    <div className="adm-body">
      <div className="adm-actions">
        <button className="primary" onClick={() => run()}>
          <IconPlayerPlay size={18} /> Sakupi sve sada
        </button>
        {ov.health.running && <span className="live"><i />Sakupljanje radi</span>}
      </div>
      <div className="adm-stores">
        {ov.stores.map((s) => (
          <div key={s.slug} className={'st-card' + (s.enabled ? '' : ' off')}>
            <div className="st-top">
              <i className="sdot" style={{ background: s.color }} />
              <b>{s.name}</b>
              <span className={'pill ' + (s.ok === false ? 'bad' : s.ok ? 'good' : '')}>{s.ok === false ? 'greška' : s.ok ? 'OK' : '—'}</span>
            </div>
            <div className="st-nums">
              <span>
                <b>{s.active.toLocaleString('sr-RS')}</b> stvari
              </span>
              <span>
                <b>{s.sale.toLocaleString('sr-RS')}</b> na popustu
              </span>
              <span>
                <b>{s.nocat}</b> bez kat.
              </span>
            </div>
            <p className="muted small">
              Poslednje: {s.last_run ? new Date(s.last_run).toLocaleString('sr-RS') : 'nikad'}
              {s.minutes != null && ` · ${s.minutes} min`}
            </p>
            {s.error && <p className="warn small">{s.error}</p>}
            <div className="st-btns">
              <button className="ghost" onClick={() => run(s.slug)}>
                <IconPlayerPlay size={16} /> Sakupi
              </button>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={s.enabled}
                  onChange={(e) =>
                    call(`/api/admin/store/${s.slug}`, { method: 'POST', body: JSON.stringify({ enabled: e.target.checked }) }).then(() => {
                      flash(e.target.checked ? 'Uključeno' : 'Isključeno — stvari su sakrivene')
                      reload()
                    })
                  }
                />
                <span />
                {s.enabled ? 'Uključena' : 'Isključena'}
              </label>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function Products({ flash, nocat = false }: { flash: (m: string) => void; nocat?: boolean }) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState(nocat ? '__none' : '')
  const [hidden, setHidden] = useState(false)
  const [page, setPage] = useState(1)
  const [data, setData] = useState<{ total: number; items: Row[]; cats: { k: string; l: string }[] } | null>(null)
  const [rules, setRules] = useState<{ id: number; p: string; c: string; g: string }[]>([])
  const [rule, setRule] = useState({ pattern: '', category: '', gender: '' })

  const load = useCallback(() => {
    const p = new URLSearchParams({ q, cat: nocat ? '__none' : cat, hidden: hidden ? '1' : '0', page: String(page) })
    call<{ total: number; items: Row[]; cats: { k: string; l: string }[] }>('/api/admin/products?' + p).then(setData).catch(() => {})
    if (nocat) call<typeof rules>('/api/admin/rules').then(setRules).catch(() => {})
  }, [q, cat, hidden, page, nocat])
  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [load])

  const patch = (id: number, body: object) =>
    call<Row>(`/api/admin/product/${id}`, { method: 'POST', body: JSON.stringify(body) }).then((r) => {
      setData((d) => (d ? { ...d, items: d.items.map((x) => (x.id === id ? r : x)) } : d))
      flash('Sačuvano')
    })
  const addRule = () =>
    call<{ applied: number }>('/api/admin/rule', { method: 'POST', body: JSON.stringify(rule) })
      .then((r) => {
        flash(`Pravilo sačuvano · primenjeno na ${r.applied}`)
        setRule({ pattern: '', category: '', gender: '' })
        load()
      })
      .catch((e) => flash(e.message))

  return (
    <div className="adm-body">
      {nocat && (
        <div className="rule-box">
          <h3>Pravilo: naziv sadrži → kategorija</h3>
          <p className="muted small">Važi i za buduće stvari. „Sakrij“ uklanja takve stvari iz feeda (parfemi, kuća…).</p>
          <div className="rule-row">
            <input value={rule.pattern} onChange={(e) => setRule({ ...rule, pattern: e.target.value })} placeholder="npr. parfum, jastuk, edp" />
            <select value={rule.category} onChange={(e) => setRule({ ...rule, category: e.target.value })}>
              <option value="">Kategorija…</option>
              <option value="hide">Sakrij</option>
              {data?.cats.map((c) => (
                <option key={c.k} value={c.k}>
                  {c.l}
                </option>
              ))}
            </select>
            <select value={rule.gender} onChange={(e) => setRule({ ...rule, gender: e.target.value })}>
              <option value="">Pol: isti</option>
              <option value="w">Žene</option>
              <option value="m">Muškarci</option>
              <option value="u">Unisex</option>
            </select>
            <button className="primary" onClick={addRule} disabled={rule.pattern.length < 3 || !rule.category}>
              Sačuvaj
            </button>
          </div>
          {rules.length > 0 && (
            <div className="chips wrap">
              {rules.map((r) => (
                <span key={r.id} className="chip">
                  „{r.p}“ → {r.c === 'hide' ? 'sakrij' : data?.cats.find((c) => c.k === r.c)?.l ?? r.c}
                  <button onClick={() => call(`/api/admin/rule/${r.id}`, { method: 'DELETE' }).then(load)} aria-label="Obriši">
                    <IconTrash size={14} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="adm-filters">
        <label className="search small">
          <IconSearch size={17} />
          <input value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} placeholder="Naziv, brend ili šifra" />
        </label>
        {!nocat && (
          <>
            <select value={cat} onChange={(e) => (setCat(e.target.value), setPage(1))}>
              <option value="">Sve kategorije</option>
              <option value="__none">Bez kategorije</option>
              {data?.cats.map((c) => (
                <option key={c.k} value={c.k}>
                  {c.l}
                </option>
              ))}
            </select>
            <label className="chk">
              <input type="checkbox" checked={hidden} onChange={(e) => (setHidden(e.target.checked), setPage(1))} /> Samo sakrivene
            </label>
          </>
        )}
        <span className="muted">{data?.total.toLocaleString('sr-RS')} stvari</span>
      </div>
      <div className="adm-list">
        {data?.items.map((r) => (
          <div key={r.id} className={'adm-row' + (r.hid ? ' hid' : '')}>
            <a href={r.url} target="_blank" rel="noopener">
              <img src={r.i} alt="" loading="lazy" />
            </a>
            <div className="ar-main">
              <div className="ar-t">
                <b>{r.b}</b> {r.t}
              </div>
              <div className="muted small">
                {r.sn} · {rsdShort(r.p)}
                {r.o ? ` (−${r.d}%)` : ''} {r.hit && '· Hit'} {r.lock && '· ručno'}
              </div>
            </div>
            <select value={r.c} onChange={(e) => patch(r.id, { category: e.target.value })} aria-label="Kategorija">
              <option value="">—</option>
              {data.cats.map((c) => (
                <option key={c.k} value={c.k}>
                  {c.l}
                </option>
              ))}
            </select>
            <select value={r.g} onChange={(e) => patch(r.id, { gender: e.target.value })} aria-label="Pol">
              <option value="">—</option>
              <option value="w">Ž</option>
              <option value="m">M</option>
              <option value="u">U</option>
            </select>
            <select value={r.hl ? r.h : 'auto'} onChange={(e) => patch(r.id, { honest: e.target.value })} aria-label="Popust">
              <option value="auto">Auto ({r.h === 'real' ? 'pravi' : r.h === 'fake' ? 'sumnjiv' : 'provera'})</option>
              <option value="real">Pravi popust</option>
              <option value="fake">Sumnjiv</option>
              <option value="new">Bez oznake</option>
            </select>
            <button className="ghost icon" onClick={() => patch(r.id, { hidden: !r.hid })} aria-label={r.hid ? 'Prikaži' : 'Sakrij'} title={r.hid ? 'Prikaži' : 'Sakrij'}>
              {r.hid ? <IconEyeOff size={19} /> : <IconEye size={19} />}
            </button>
          </div>
        ))}
      </div>
      {data && data.total > 40 && (
        <div className="pager">
          <button className="ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>
            ← Nazad
          </button>
          <span>
            {page} / {Math.ceil(data.total / 40)}
          </span>
          <button className="ghost" disabled={page * 40 >= data.total} onClick={() => setPage(page + 1)}>
            Dalje →
          </button>
        </div>
      )}
    </div>
  )
}

function Health({ ov }: { ov: Overview }) {
  const h = ov.health
  const used = 1 - h.disk_free_gb / Math.max(1, h.disk_total_gb)
  return (
    <div className="adm-body">
      <div className="adm-table">
        <div className="tr">
          <span>Sakupljanje cena</span>
          <b>{h.running ? 'radi sada' : 'čeka'}</b>
        </div>
        <div className="tr">
          <span>Sledeće sakupljanje</span>
          <b>{h.next_run || '—'}</b>
        </div>
        <div className="tr">
          <span>Disk</span>
          <b>
            slobodno {h.disk_free_gb} od {h.disk_total_gb} GB
          </b>
        </div>
      </div>
      <div className="disk">
        <i style={{ width: `${used * 100}%` }} className={used > 0.9 ? 'bad' : ''} />
      </div>
      <h3>Poslednje greške servera</h3>
      {h.errors.length === 0 ? <p className="muted">Nema grešaka.</p> : <pre className="errs">{h.errors.join('\n')}</pre>}
    </div>
  )
}
