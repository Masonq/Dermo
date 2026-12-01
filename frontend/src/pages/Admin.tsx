import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  IconLock, IconLogout, IconChartBar, IconBuildingStore, IconArrowsJoin, IconSearch, IconExternalLink,
  IconCheck, IconX, IconAlertTriangle, IconClockHour4, IconRefresh,
} from '@tabler/icons-react'
import type { Card } from '../api'
import { num, rsd } from '../i18n'
import Img from '../components/Img'
import { BRAND } from '../brand'

// Admin is for the owner only, so it speaks Russian regardless of the site language.

type StoreRow = {
  slug: string; name: string; url: string; active: boolean; delivery: number | null; free_from: number | null
  offers: number; on_sale: number; last_run: string | null; ok: boolean | null; error: string | null; seconds: number | null; clicks: number
}
type Overview = {
  products: number; compared: number; on_sale: number; offers: number
  clicks_day: number; clicks_week: number; searches_week: number; scans_week: number
  stores: StoreRow[]; top_searches: { q: string; n: number }[]; missed_searches: { q: string; n: number }[]
  top_products: (Card & { clicks: number })[]; crawl: { started: string | null; finished: string | null }
}
type ACard = Card & { id: number; titles: string[] }
type Pair = { score: number; a: ACard; b: ACard }
type Tab = 'overview' | 'stores' | 'merge'

const LS = 'dermo.admin'
const tokenGet = () => { try { return localStorage.getItem(LS) || '' } catch { return '' } }
const tokenSet = (v: string) => { try { if (v) localStorage.setItem(LS, v); else localStorage.removeItem(LS) } catch { /* */ } }

async function call<T>(url: string, tok: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Admin': tok, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (r.status === 403) throw new Error('auth')
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

const when = (iso: string | null) => iso
  ? new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  : '—'

export default function Admin() {
  const [tok, setTok] = useState(tokenGet())
  const [authed, setAuthed] = useState(false)
  const [checking, setChecking] = useState(!!tokenGet())
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<Tab>('overview')
  const [ov, setOv] = useState<Overview | null>(null)
  const [pairsTotal, setPairsTotal] = useState<number | null>(null)

  const loadOverview = useCallback((t: string) => call<Overview>('/api/admin/overview', t).then(setOv), [])

  const login = async (t: string) => {
    setErr(''); setChecking(true)
    try {
      await loadOverview(t)
      tokenSet(t); setAuthed(true)
      call<{ total: number }>('/api/admin/review', t).then((r) => setPairsTotal(r.total)).catch(() => {})
    } catch (e) {
      setAuthed(false)
      setErr((e as Error).message === 'auth' ? 'Неверный пароль' : 'Сервер не отвечает, попробуйте ещё раз')
    } finally { setChecking(false) }
  }
  useEffect(() => { document.title = `Админка · ${BRAND}`; if (tok) login(tok) }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  if (!authed) {
    return (
      <div className="adm-login">
        <form className="adm-login-card" onSubmit={(e) => { e.preventDefault(); login(tok.trim()) }}>
          <div className="adm-login-ico"><IconLock size={26} stroke={1.7} /></div>
          <h1>Админка</h1>
          <p className="muted">Вставьте пароль из файла .env на сервере</p>
          <input type="password" value={tok} onChange={(e) => setTok(e.target.value)} placeholder="Пароль" autoFocus autoComplete="current-password" />
          {err && <div className="adm-err"><IconAlertTriangle size={16} /> {err}</div>}
          <button className="btn primary" disabled={!tok.trim() || checking}>{checking ? 'Проверяю…' : 'Войти'}</button>
        </form>
      </div>
    )
  }

  const tabs: { id: Tab; label: string; icon: React.ReactNode; badge?: number | null }[] = [
    { id: 'overview', label: 'Обзор', icon: <IconChartBar size={18} /> },
    { id: 'stores', label: 'Аптеки', icon: <IconBuildingStore size={18} /> },
    { id: 'merge', label: 'Склейка', icon: <IconArrowsJoin size={18} />, badge: pairsTotal },
  ]

  return (
    <div className="adm">
      <div className="adm-head">
        <h1>Админка</h1>
        <button className="btn ghost sm" onClick={() => { tokenSet(''); setTok(''); setAuthed(false) }}><IconLogout size={17} /> Выйти</button>
      </div>
      <div className="adm-tabs" role="tablist">
        {tabs.map((x) => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} className={tab === x.id ? 'on' : ''} onClick={() => setTab(x.id)}>
            {x.icon}<span>{x.label}</span>{!!x.badge && <i>{x.badge > 99 ? '99+' : x.badge}</i>}
          </button>
        ))}
      </div>
      {tab === 'overview' && ov && <OverviewTab ov={ov} onReload={() => loadOverview(tok)} />}
      {tab === 'stores' && ov && <StoresTab stores={ov.stores} tok={tok} onSaved={() => loadOverview(tok)} />}
      {tab === 'merge' && <MergeTab tok={tok} onCount={setPairsTotal} />}
    </div>
  )
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="kpi"><span>{label}</span><b>{value}</b>{sub && <small>{sub}</small>}</div>
}

function OverviewTab({ ov, onReload }: { ov: Overview; onReload: () => void }) {
  const running = ov.crawl.started && !ov.crawl.finished
  const okStores = ov.stores.filter((s) => s.offers > 0).length
  return (
    <div className="adm-body">
      <div className="adm-note">
        <IconClockHour4 size={18} />
        <span>{running ? <>Идёт сбор цен (начат {when(ov.crawl.started)})</> : <>Последний сбор цен: <b>{when(ov.crawl.finished || ov.stores.map((s) => s.last_run).filter(Boolean).sort().pop() || null)}</b></>}</span>
        <button className="icon-btn" onClick={onReload} aria-label="Обновить"><IconRefresh size={18} /></button>
      </div>
      <div className="kpis">
        <Kpi label="Товаров на сайте" value={num(ov.products)} />
        <Kpi label="Сравнено в 2+ аптеках" value={num(ov.compared)} sub={ov.products ? `${Math.round((ov.compared / ov.products) * 100)}% от всех` : undefined} />
        <Kpi label="Со скидкой" value={num(ov.on_sale)} />
        <Kpi label="Цен собрано" value={num(ov.offers)} sub={`${okStores} из ${ov.stores.length} аптек`} />
        <Kpi label="Переходов в аптеки" value={num(ov.clicks_day)} sub={`за сутки · ${num(ov.clicks_week)} за 7 дней`} />
        <Kpi label="Поисков" value={num(ov.searches_week)} sub="за 7 дней" />
        <Kpi label="Сканирований" value={num(ov.scans_week)} sub="за 7 дней" />
      </div>
      <div className="adm-cols">
        <section className="panel">
          <h3>Что ищут</h3>
          <List items={ov.top_searches} empty="Поисков пока нет" />
        </section>
        <section className="panel">
          <h3>Ищут, но не находят</h3>
          <List items={ov.missed_searches} empty="Всё находится" warn />
        </section>
        <section className="panel wide">
          <h3>Больше всего переходов</h3>
          {ov.top_products.length === 0 ? <p className="muted">Переходов пока нет</p> : (
            <div className="adm-prod-list">
              {ov.top_products.map((p) => (
                <Link key={p.slug} to={`/p/${p.slug}`} className="adm-prod">
                  <span className="adm-prod-img"><Img src={p.image} alt={p.name} /></span>
                  <span className="adm-prod-name"><b>{p.brand}</b> {p.name} <span className="muted">{p.size}</span></span>
                  <span className="adm-prod-n">{p.clicks}</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

function List({ items, empty, warn }: { items: { q: string; n: number }[]; empty: string; warn?: boolean }) {
  if (!items.length) return <p className="muted">{empty}</p>
  const max = Math.max(...items.map((i) => i.n))
  return (
    <ul className="adm-list">
      {items.map((i) => (
        <li key={i.q}>
          <span className="adm-list-bar" style={{ width: `${(i.n / max) * 100}%` }} data-warn={warn ? '1' : undefined} />
          <span className="adm-list-q">{i.q}</span><span className="adm-list-n">{i.n}</span>
        </li>
      ))}
    </ul>
  )
}

function StoresTab({ stores, tok, onSaved }: { stores: StoreRow[]; tok: string; onSaved: () => void }) {
  return (
    <div className="adm-body">
      <p className="muted adm-hint">Стоимость доставки нужна корзине, чтобы считать итог «с доставкой». Пустое поле — покупателю пишем «доставка по тарифу аптеки».</p>
      <div className="adm-stores">
        {stores.map((s) => <StoreCard key={s.slug} s={s} tok={tok} onSaved={onSaved} />)}
      </div>
    </div>
  )
}

function StoreCard({ s, tok, onSaved }: { s: StoreRow; tok: string; onSaved: () => void }) {
  const [fee, setFee] = useState(s.delivery == null ? '' : String(s.delivery))
  const [free, setFree] = useState(s.free_from == null ? '' : String(s.free_from))
  const [active, setActive] = useState(s.active)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const dirty = fee !== (s.delivery == null ? '' : String(s.delivery)) || free !== (s.free_from == null ? '' : String(s.free_from)) || active !== s.active
  const status = s.ok === false ? 'err' : s.offers > 0 ? 'ok' : s.last_run ? 'empty' : 'wait'
  const save = async () => {
    setState('saving')
    try {
      await call('/api/admin/store', tok, { slug: s.slug, delivery_fee: fee === '' ? null : Number(fee), free_from: free === '' ? null : Number(free), active })
      setState('saved'); onSaved()
      window.setTimeout(() => setState('idle'), 1800)
    } catch { setState('error') }
  }
  const clean = (v: string) => v.replace(/[^\d]/g, '').slice(0, 6)
  return (
    <div className={'adm-store' + (active ? '' : ' off')}>
      <div className="adm-store-top">
        <div className="adm-store-name">
          <b>{s.name}</b>
          <a href={s.url} target="_blank" rel="noopener" className="muted">{s.url.replace(/^https?:\/\/(www\.)?/, '')} <IconExternalLink size={13} /></a>
        </div>
        <span className={'pill-st ' + status}>
          {status === 'ok' ? 'Работает' : status === 'err' ? 'Ошибка' : status === 'empty' ? 'Нет данных' : 'Ждёт сбора'}
        </span>
      </div>
      <div className="adm-store-stats">
        <div><b>{num(s.offers)}</b><span>цен</span></div>
        <div><b>{num(s.on_sale)}</b><span>со скидкой</span></div>
        <div><b>{num(s.clicks)}</b><span>переходов / 7 дн.</span></div>
        <div><b>{when(s.last_run)}</b><span>обновлено</span></div>
      </div>
      {s.error && <div className="adm-err small"><IconAlertTriangle size={15} /> {s.error.slice(0, 140)}</div>}
      <div className="adm-store-form">
        <label className="fld">
          <span>Доставка</span>
          <div className="fld-in"><input inputMode="numeric" value={fee} onChange={(e) => setFee(clean(e.target.value))} placeholder="—" /><em>RSD</em></div>
        </label>
        <label className="fld">
          <span>Бесплатно от</span>
          <div className="fld-in"><input inputMode="numeric" value={free} onChange={(e) => setFree(clean(e.target.value))} placeholder="—" /><em>RSD</em></div>
        </label>
        <label className="switch">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <i /><span>Показывать на сайте</span>
        </label>
        <button className={'btn sm ' + (state === 'saved' ? 'done' : 'primary')} disabled={!dirty && state !== 'saved' || state === 'saving'} onClick={save}>
          {state === 'saved' ? <><IconCheck size={16} /> Сохранено</> : state === 'saving' ? 'Сохраняю…' : state === 'error' ? 'Ошибка, ещё раз' : 'Сохранить'}
        </button>
      </div>
    </div>
  )
}

function MergeTab({ tok, onCount }: { tok: string; onCount: (n: number) => void }) {
  const [q, setQ] = useState('')
  const [pairs, setPairs] = useState<Pair[] | null>(null)
  const [busy, setBusy] = useState<string>('')
  const load = useCallback((query: string) => {
    setPairs(null)
    call<{ total: number; pairs: Pair[] }>(`/api/admin/review?q=${encodeURIComponent(query)}`, tok)
      .then((r) => { setPairs(r.pairs); if (!query) onCount(r.total) })
      .catch(() => setPairs([]))
  }, [tok, onCount])
  useEffect(() => { load('') }, [load])

  const act = async (p: Pair, how: 'merge' | 'skip') => {
    const key = `${p.a.id}-${p.b.id}`
    setBusy(key)
    // keep the product sold in more shops, its name and page stay
    const [keep, drop] = p.a.stores >= p.b.stores ? [p.a, p.b] : [p.b, p.a]
    try {
      await call(`/api/admin/${how}`, tok, { keep: keep.id, drop: drop.id })
      setPairs((all) => (all || []).filter((x) => !(how === 'merge'
        ? [x.a.id, x.b.id].includes(drop.id)
        : x.a.id === p.a.id && x.b.id === p.b.id)))
    } finally { setBusy('') }
  }

  return (
    <div className="adm-body">
      <p className="muted adm-hint">Сайт сам склеивает одинаковые товары. Здесь — пары, в которых он не уверен: одинаковый бренд и объём, похожее название. Решите один раз — запомнится.</p>
      <form className="search adm-search" onSubmit={(e) => { e.preventDefault(); load(q) }}>
        <IconSearch className="search-ico" size={19} stroke={1.8} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Бренд или название" />
        <button className="btn sm primary">Найти</button>
      </form>
      {pairs === null && <div className="sk adm-sk" />}
      {pairs && pairs.length === 0 && (
        <div className="empty"><IconCheck size={34} stroke={1.5} /><h3>Спорных пар нет</h3><p className="muted">Всё, что нашлось, уже склеено или помечено как разное.</p></div>
      )}
      <div className="adm-pairs">
        {pairs?.map((p) => {
          const key = `${p.a.id}-${p.b.id}`
          return (
            <div key={key} className="adm-pair">
              <div className="adm-pair-head">
                <span className="pill-st ok">Похожи на {Math.round(p.score * 100)}%</span>
                <span className="muted">{p.a.brand} · {p.a.size}</span>
              </div>
              <div className="adm-pair-cols">
                {[p.a, p.b].map((x) => (
                  <a key={x.id} className="adm-pair-item" href={`/p/${x.slug}`} target="_blank" rel="noopener">
                    <span className="adm-pair-img"><Img src={x.image} alt={x.name} /></span>
                    <span className="adm-pair-txt">
                      <b>{x.name}</b>
                      <span className="muted">{rsd(x.min)} · {x.stores} апт.</span>
                      {x.titles.map((t) => <small key={t}>{t}</small>)}
                    </span>
                  </a>
                ))}
              </div>
              <div className="adm-pair-act">
                <button className="btn sm primary" disabled={busy === key} onClick={() => act(p, 'merge')}><IconArrowsJoin size={16} /> Один товар — склеить</button>
                <button className="btn sm" disabled={busy === key} onClick={() => act(p, 'skip')}><IconX size={16} /> Разные товары</button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
