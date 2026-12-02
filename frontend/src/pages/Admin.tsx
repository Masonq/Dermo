import { IconEye, IconEyeOff, IconPlayerPlay, IconRefresh, IconSearch, IconTrash } from '@tabler/icons-react'
import { useCallback, useEffect, useState } from 'react'
import { rsdShort } from '../api'
import Logo from '../components/Logo'
import { visitor } from '../track'

const KEY = 'ulov.admin'
type Tab = 'home' | 'stores' | 'products' | 'nocat' | 'msgs' | 'health'

async function call<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const tok = localStorage.getItem(KEY) ?? ''
  const r = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', 'x-admin': tok, ...(opts.headers || {}) } })
  if (r.status === 403) throw new Error('403')
  if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.detail || String(r.status))
  return r.json()
}

type Overview = {
  stores: { slug: string; name: string; color: string; enabled: boolean; active: number; sale: number; nocat: number; last_run: string | null; ok: boolean | null; error: string; minutes: number | null }[]
  owners: number
  sources: Record<'7' | '30', { s: string; n: number }[]>
  unread: number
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
          setErr('Неверный пароль')
        }
      })
  }, [])
  useEffect(() => {
    if (!ok) return
    // this browser is the owner's: its visits never count in the stats
    call('/api/admin/me', { method: 'POST', body: JSON.stringify({ v: visitor }) })
      .catch(() => {})
      .finally(load)
  }, [ok, load])
  useEffect(() => {
    document.title = 'Snizz — админка'
  }, [])

  if (!ok)
    return (
      <div className="adm-login">
        <Logo />
        <h1>Админка</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            localStorage.setItem(KEY, pw.trim())
            setErr('')
            setOk(true)
          }}
        >
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Пароль" autoFocus />
          <button className="primary">Войти</button>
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
              ['home', 'Статистика'],
              ['stores', 'Магазины'],
              ['products', 'Вещи'],
              ['nocat', 'Без категории'],
              ['msgs', 'Сообщения'],
              ['health', 'Система'],
            ] as [Tab, string][]
          ).map(([k, l]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {l}
              {k === 'msgs' && ov && ov.unread > 0 && <span className="count">{ov.unread}</span>}
              {k === 'nocat' && ov && ov.stores.reduce((a, s) => a + s.nocat, 0) > 0 && <span className="count">{ov.stores.reduce((a, s) => a + s.nocat, 0)}</span>}
            </button>
          ))}
        </nav>
        <button className="ghost icon" onClick={load} aria-label="Обновить">
          <IconRefresh size={20} />
        </button>
      </header>
      {msg && <div className="toast">{msg}</div>}
      {!ov && <p className="muted">Загрузка…</p>}
      {ov && tab === 'home' && <Stats ov={ov} />}
      {ov && tab === 'stores' && <Stores ov={ov} reload={load} flash={flash} />}
      {tab === 'products' && <Products flash={flash} />}
      {tab === 'nocat' && <Products flash={flash} nocat />}
      {tab === 'msgs' && <Messages reload={load} />}
      {ov && tab === 'health' && <Health ov={ov} />}
      {tab === 'health' && <AiSettings flash={flash} />}
    </div>
  )
}

function Stats({ ov }: { ov: Overview }) {
  const rows: [string, string][] = [
    ['visitors', 'Посетители'],
    ['view', 'Просмотры вещей'],
    ['click', 'Переходы в магазин'],
    ['fav', 'Сохранения'],
    ['share', 'Репосты'],
  ]
  const max = Math.max(1, ...ov.days.map((d) => d.v))
  return (
    <div className="adm-body">
      <div className="adm-table">
        <div className="tr th">
          <span />
          <span>Сегодня</span>
          <span>7 дней</span>
          <span>30 дней</span>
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
      <p className="adm-note">
        Твои просмотры не считаются — исключено устройств: <b>{ov.owners}</b>. Чтобы исключить ещё одно (телефон, ноутбук), открой
        на нём админку один раз.
      </p>
      <Sources ov={ov} />
      <h3>Посетители по дням</h3>
      <div className="bars">
        {ov.days.map((d) => (
          <div key={d.d} className="bar" title={`${d.d}: ${d.v} посетителей, ${d.c} переходов`}>
            <i style={{ height: `${(d.v / max) * 100}%` }} />
            <small>{d.d.slice(8)}</small>
          </div>
        ))}
      </div>
      <div className="adm-2">
        <div>
          <h3>Переходы по магазинам (7 дней)</h3>
          {ov.top_stores.length === 0 && <p className="muted">Переходов пока нет.</p>}
          {ov.top_stores.map((s) => (
            <div className="tr" key={s.n}>
              <span>{s.n}</span>
              <b>{s.c}</b>
            </div>
          ))}
        </div>
        <div>
          <h3>Самые просматриваемые вещи (7 дней)</h3>
          {ov.top_items.length === 0 && <p className="muted">Данных пока нет.</p>}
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
      .then((r) => flash(r.ok ? 'Сбор запущен' : r.msg || 'Ошибка'))
      .catch(() => flash('Ошибка'))
  return (
    <div className="adm-body">
      <div className="adm-actions">
        <button className="primary" onClick={() => run()}>
          <IconPlayerPlay size={18} /> Собрать всё сейчас
        </button>
        {ov.health.running && <span className="live"><i />Идёт сбор</span>}
      </div>
      <div className="adm-stores">
        {ov.stores.map((s) => (
          <div key={s.slug} className={'st-card' + (s.enabled ? '' : ' off')}>
            <div className="st-top">
              <i className="sdot" style={{ background: s.color }} />
              <b>{s.name}</b>
              <span className={'pill ' + (s.ok === false ? 'bad' : s.ok ? 'good' : '')}>{s.ok === false ? 'ошибка' : s.ok ? 'OK' : '—'}</span>
            </div>
            <div className="st-nums">
              <span>
                <b>{s.active.toLocaleString('sr-RS')}</b> вещей
              </span>
              <span>
                <b>{s.sale.toLocaleString('sr-RS')}</b> со скидкой
              </span>
              <span>
                <b>{s.nocat}</b> без кат.
              </span>
            </div>
            <p className="muted small">
              Последний сбор: {s.last_run ? new Date(s.last_run).toLocaleString('sr-RS') : 'никогда'}
              {s.minutes != null && ` · ${s.minutes} мин`}
            </p>
            {s.error && <p className="warn small">{errText(s.error)}</p>}
            <div className="st-btns">
              <button className="ghost" onClick={() => run(s.slug)}>
                <IconPlayerPlay size={16} /> Собрать
              </button>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={s.enabled}
                  onChange={(e) =>
                    call(`/api/admin/store/${s.slug}`, { method: 'POST', body: JSON.stringify({ enabled: e.target.checked }) }).then(() => {
                      flash(e.target.checked ? 'Включён' : 'Выключен — вещи скрыты')
                      reload()
                    })
                  }
                />
                <span />
                {s.enabled ? 'Включён' : 'Выключен'}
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
      flash('Сохранено')
    })
  const addRule = () =>
    call<{ applied: number }>('/api/admin/rule', { method: 'POST', body: JSON.stringify(rule) })
      .then((r) => {
        flash(`Правило сохранено · применено к ${r.applied}`)
        setRule({ pattern: '', category: '', gender: '' })
        load()
      })
      .catch((e) => flash(e.message))

  return (
    <div className="adm-body">
      {nocat && (
        <div className="rule-box">
          <h3>Правило: название содержит → категория</h3>
          <p className="muted small">Действует и для будущих вещей. «Скрыть» убирает такие вещи из ленты (парфюм, товары для дома…).</p>
          <div className="rule-row">
            <input value={rule.pattern} onChange={(e) => setRule({ ...rule, pattern: e.target.value })} placeholder="напр. parfum, jastuk, edp" />
            <select value={rule.category} onChange={(e) => setRule({ ...rule, category: e.target.value })}>
              <option value="">Категория…</option>
              <option value="hide">Скрыть</option>
              {data?.cats.map((c) => (
                <option key={c.k} value={c.k}>
                  {c.l}
                </option>
              ))}
            </select>
            <select value={rule.gender} onChange={(e) => setRule({ ...rule, gender: e.target.value })}>
              <option value="">Пол: как есть</option>
              <option value="w">Женщины</option>
              <option value="m">Мужчины</option>
              <option value="u">Unisex</option>
            </select>
            <button className="primary" onClick={addRule} disabled={rule.pattern.length < 3 || !rule.category}>
              Сохранить
            </button>
          </div>
          {rules.length > 0 && (
            <div className="chips wrap">
              {rules.map((r) => (
                <span key={r.id} className="chip">
                  „{r.p}“ → {r.c === 'hide' ? 'скрыть' : data?.cats.find((c) => c.k === r.c)?.l ?? r.c}
                  <button onClick={() => call(`/api/admin/rule/${r.id}`, { method: 'DELETE' }).then(load)} aria-label="Удалить">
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
          <input value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} placeholder="Название, бренд или артикул" />
        </label>
        {!nocat && (
          <>
            <select value={cat} onChange={(e) => (setCat(e.target.value), setPage(1))}>
              <option value="">Все категории</option>
              <option value="__none">Без категории</option>
              {data?.cats.map((c) => (
                <option key={c.k} value={c.k}>
                  {c.l}
                </option>
              ))}
            </select>
            <label className="chk">
              <input type="checkbox" checked={hidden} onChange={(e) => (setHidden(e.target.checked), setPage(1))} /> Только скрытые
            </label>
          </>
        )}
        <span className="muted">{data?.total.toLocaleString('sr-RS')} вещей</span>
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
                {r.o ? ` (−${r.d}%)` : ''} {r.hit && '· Хит'} {r.lock && '· вручную'}
              </div>
            </div>
            <select value={r.c} onChange={(e) => patch(r.id, { category: e.target.value })} aria-label="Категория">
              <option value="">—</option>
              {data.cats.map((c) => (
                <option key={c.k} value={c.k}>
                  {c.l}
                </option>
              ))}
            </select>
            <select value={r.g} onChange={(e) => patch(r.id, { gender: e.target.value })} aria-label="Пол">
              <option value="">—</option>
              <option value="w">Ж</option>
              <option value="m">M</option>
              <option value="u">U</option>
            </select>
            <select value={r.hl ? r.h : 'auto'} onChange={(e) => patch(r.id, { honest: e.target.value })} aria-label="Скидка">
              <option value="auto">Авто ({r.h === 'real' ? 'настоящая' : r.h === 'fake' ? 'подозрительная' : 'проверяем'})</option>
              <option value="real">Настоящая скидка</option>
              <option value="fake">Подозрительная</option>
              <option value="new">Без метки</option>
            </select>
            <button className="ghost icon" onClick={() => patch(r.id, { hidden: !r.hid })} aria-label={r.hid ? 'Показать' : 'Скрыть'} title={r.hid ? 'Показать' : 'Скрыть'}>
              {r.hid ? <IconEyeOff size={19} /> : <IconEye size={19} />}
            </button>
          </div>
        ))}
      </div>
      {data && data.total > 40 && (
        <div className="pager">
          <button className="ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>
            ← Назад
          </button>
          <span>
            {page} / {Math.ceil(data.total / 40)}
          </span>
          <button className="ghost" disabled={page * 40 >= data.total} onClick={() => setPage(page + 1)}>
            Дальше →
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
        <div className="tr kv">
          <span>Сбор цен</span>
          <b>{h.running ? 'идёт сейчас' : 'ждёт'}</b>
        </div>
        <div className="tr kv">
          <span>Следующий сбор</span>
          <b>{h.next_run || '—'}</b>
        </div>
        <div className="tr kv">
          <span>Диск</span>
          <b>
            свободно {h.disk_free_gb} из {h.disk_total_gb} ГБ
          </b>
        </div>
      </div>
      <div className="disk">
        <i style={{ width: `${used * 100}%` }} className={used > 0.9 ? 'bad' : ''} />
      </div>
      <h3>Последние ошибки сервера</h3>
      {h.errors.length === 0 ? <p className="muted">Ошибок нет.</p> : <pre className="errs">{h.errors.join('\n')}</pre>}
    </div>
  )
}

function AiSettings({ flash }: { flash: (m: string) => void }) {
  const [st, setSt] = useState<{ has_key: boolean; key_tail: string; model: string } | null>(null)
  const [key, setKey] = useState('')
  const [model, setModel] = useState('')
  const [test, setTest] = useState('')
  const load = () =>
    call<{ has_key: boolean; key_tail: string; model: string }>('/api/admin/settings').then((r) => {
      setSt(r)
      setModel(r.model)
    })
  useEffect(() => {
    load()
  }, [])
  const save = () =>
    call('/api/admin/settings', { method: 'POST', body: JSON.stringify({ ...(key ? { openrouter_key: key } : {}), ai_model: model }) }).then(() => {
      setKey('')
      flash('Сохранено')
      load()
    })
  return (
    <div className="adm-body">
      <h3>ИИ-стилист (OpenRouter)</h3>
      <div className="rule-box">
        <p className="muted small">
          {st?.has_key ? `Ключ введён (…${st.key_tail}). Образы собирает ИИ.` : 'Ключ не введён — образы собирают правила стиля и цвета.'} Ключ создаётся на openrouter.ai → Keys.
        </p>
        <div className="rule-row ai-row">
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={st?.has_key ? 'Новый ключ (пусто — оставить текущий)' : 'sk-or-v1-…'} autoComplete="off" />
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="google/gemini-2.5-flash" />
          <button className="primary" onClick={save}>
            Сохранить
          </button>
          <button
            className="ghost"
            onClick={() => {
              setTest('Проверяю…')
              call<{ ok: boolean; msg: string }>('/api/admin/ai-test', { method: 'POST' }).then((r) => setTest(r.msg)).catch(() => setTest('Ошибка'))
            }}
          >
            Проверить
          </button>
        </div>
        {test && <p className="small">{test}</p>}
        {st?.has_key && (
          <button
            className="ghost"
            onClick={() => call('/api/admin/settings', { method: 'POST', body: JSON.stringify({ openrouter_key: '' }) }).then(() => (flash('Ключ удалён'), load()))}
          >
            Удалить ключ
          </button>
        )}
      </div>
    </div>
  )
}

/** Human text for collector errors; the technical tail stays out of the way. */
function errText(e: string): string {
  if (/AdminShutdown|terminating connection/i.test(e)) return 'Сбор был прерван обновлением сайта. Следующий сбор пройдёт нормально — или нажми «Собрать».'
  if (/timed out|timeout|ConnectError|ConnectTimeout/i.test(e)) return 'Сайт магазина не ответил вовремя. Попробуем при следующем сборе.'
  if (/403|429|blocked/i.test(e)) return 'Магазин временно ограничил доступ. Попробуем при следующем сборе.'
  if (/unavailable/i.test(e)) return 'Не удалось получить каталог магазина. Попробуем при следующем сборе.'
  return 'Ошибка сбора: ' + e.split('\n')[0].replace(/\[SQL:.*$/s, '').slice(0, 140)
}

const SRC_NAMES: Record<string, string> = { direct: 'Прямые заходы', app: 'Иконка на телефоне', telegram: 'Telegram', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', google: 'Google', youtube: 'YouTube', reddit: 'Reddit' }

function Sources({ ov }: { ov: Overview }) {
  const [d, setD] = useState<'7' | '30'>('7')
  const list = ov.sources[d] ?? []
  const max = Math.max(1, ...list.map((x) => x.n))
  return (
    <>
      <h3 className="adm-srch">
        Откуда приходят
        <span className="adm-seg">
          {(['7', '30'] as const).map((k) => (
            <button key={k} className={d === k ? 'on' : ''} onClick={() => setD(k)}>
              {k} дней
            </button>
          ))}
        </span>
      </h3>
      {list.length === 0 && <p className="muted">Пока нет данных.</p>}
      <div className="adm-src">
        {list.map((x) => (
          <div key={x.s} className="src-row">
            <span>{SRC_NAMES[x.s] ?? x.s}</span>
            <i style={{ width: `${(x.n / max) * 100}%` }} />
            <b>{x.n}</b>
          </div>
        ))}
      </div>
      <p className="adm-note">
        Чтобы видеть канал, добавляй к ссылке метку: <code>?utm_source=viber&amp;utm_medium=kanal</code> — например
        <code>snizz.rs/?utm_source=tiktok</code>. Ссылки без метки из Viber видны как «Прямые заходы».
      </p>
    </>
  )
}

type Msg = { id: number; at: string; name: string; contact: string; text: string; read: boolean; v: string }

function Messages({ reload }: { reload: () => void }) {
  const [list, setList] = useState<Msg[] | null>(null)
  const load = useCallback(() => {
    call<Msg[]>('/api/admin/messages').then(setList).catch(() => setList([]))
  }, [])
  useEffect(load, [load])
  const act = (m: Msg, body: object) =>
    call(`/api/admin/messages/${m.id}`, { method: 'POST', body: JSON.stringify(body) }).then(() => {
      load()
      reload()
    })
  if (!list) return <p className="muted adm-body">Загрузка…</p>
  return (
    <div className="adm-body">
      {list.length === 0 && <p className="muted">Сообщений пока нет. Они приходят со страницы «Kontakt».</p>}
      {list.map((m) => (
        <div key={m.id} className={'msg' + (m.read ? '' : ' new')}>
          <div className="msg-h">
            <b>{m.name || 'Без имени'}</b>
            {m.contact && <span>{m.contact}</span>}
            <small>{new Date(m.at).toLocaleString('ru-RU')}</small>
          </div>
          <p>{m.text}</p>
          <div className="msg-a">
            {!m.read && <button onClick={() => act(m, { read: true })}>Прочитано</button>}
            <button className="del" onClick={() => act(m, { delete: true })}>Удалить</button>
          </div>
        </div>
      ))}
    </div>
  )
}
