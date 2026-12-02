export type Card = {
  id: number
  t: string
  b: string
  s: string
  p: number
  o: number | null
  d: number
  i: string
  i2: string
  h: 'real' | 'fake' | 'new'
  c: string
  g: string
  low: boolean
  fresh: boolean
  hit?: boolean
  col?: string
  xn?: number
  xs?: string[] // other shops with the same item
  fit?: boolean
  sq?: boolean
  sz: [string, number][]
  active?: boolean
  sale?: boolean
}

export type Trend = { k: string; n: string; d: string; c: number; i: string[] }

export type StyleCard = { k: string; n: string; d: string; i: string; f?: boolean }
export type LookItem = Card & { slot: string; label: string; m?: number }
export type Look = { style: string; name: string; why: string; ai: boolean; items: LookItem[]; total: number; saved: number; reel?: Record<string, string[]>; scanned?: number }

export type StoreInfo = { slug: string; name: string; url: string; color: string; sale: number; ok: boolean | null }
export type Meta = {
  stores: StoreInfo[]
  cats: { k: string; l: string; n: number }[]
  colors: { k: string; l: string }[]
  total: number
  sale: number
  best: number
  updated: string | null
}

export type Shop = { name: string; city: string; addr: string; lat: number | null; lng: number | null; hours: string; phone?: string; few: boolean }
export type Stock = { ok: boolean; unsupported?: boolean; sizes?: string[]; size?: string; stores?: Shop[] }

export type PlanShop = Shop & { chain: string; slug: string; items: { id: number; size: string; few: boolean }[] }
export type Place = { name: string; city: string; addr: string; lat: number | null; lng: number | null; shops: PlanShop[]; ids: number[] }
export type Plan = { places: Place[]; online: number[]; unsupported: number[]; failed: number[] }

export type Item = Card & {
  store: { slug: string; name: string; color: string }
  low30: number | null
  shop_low30: number | null
  since: string | null
  first: string
  hist: [string, number][]
  imgs: string[]
  kind: 'shoe' | 'letter' | 'jeans' | 'none'
  sizes: { l: string; t: string[]; q: number }[]
  known: boolean
  similar: Card[]
  others: { id: number; s: string; sn: string; p: number; o: number | null; d: number; sale: boolean }[]
}

// short in-memory cache: going "back" redraws the page instantly instead of refetching
const memo = new Map<string, { at: number; p: Promise<unknown> }>()
const ready = new Map<string, unknown>() // answers already in hand: a prefetched page draws in the first frame
const TTL = 3 * 60 * 1000
async function get<T>(url: string): Promise<T> {
  const hit = memo.get(url)
  if (hit && Date.now() - hit.at < TTL) return hit.p as Promise<T>
  const p = fetch(url).then((r) => {
    if (!r.ok) throw new Error(String(r.status))
    return r.json()
  })
  memo.set(url, { at: Date.now(), p })
  p.then((v) => ready.set(url, v)).catch(() => (memo.delete(url), ready.delete(url)))
  if (memo.size > 300) {
    const k = memo.keys().next().value as string
    memo.delete(k)
    ready.delete(k)
  }
  return p as Promise<T>
}

export const api = {
  meta: () => get<Meta>('/api/meta'),
  feed: (q: URLSearchParams) => get<{ total: number; page: number; items: Card[] }>('/api/feed?' + q.toString()),
  cats: (q: URLSearchParams) => get<{ total: number; cover: string; cats: { k: string; l: string; n: number; i: string; f?: boolean }[] }>('/api/cats?' + q.toString()),
  trends: (q: URLSearchParams) => get<Trend[]>('/api/trends?' + q.toString()),
  pulse: (q: URLSearchParams) => get<{ new: number; hits: number; drop: Card | null }>('/api/pulse?' + q.toString()),
  styles: (q: URLSearchParams) => get<StyleCard[]>('/api/styles?' + q.toString()),
  look: (body: object) =>
    fetch('/api/look', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => {
      if (!r.ok) throw new Error(String(r.status))
      return r.json() as Promise<Look | { error: string }>
    }),
  alts: (body: object) =>
    fetch('/api/look', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, alts: 10 }) }).then((r) => {
      if (!r.ok) throw new Error(String(r.status))
      return r.json() as Promise<{ alts: LookItem[] } | { error: string }>
    }),
  plan: (body: object) =>
    fetch('/api/stock/plan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => {
      if (!r.ok) throw new Error(String(r.status))
      return r.json() as Promise<Plan>
    }),
  foryou: (body: object) =>
    fetch('/api/foryou', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => {
      if (!r.ok) throw new Error(String(r.status))
      return r.json() as Promise<{ items: Card[] }>
    }),
  brands: (g: string) => get<{ b: string; n: number }[]>('/api/brands?g=' + g),
  items: (ids: number[], size: URLSearchParams) => get<Card[]>(`/api/items?ids=${ids.join(',')}&${size}`),
  item: (id: number, size: URLSearchParams) => get<Item>(`/api/item/${id}?${size}`),
  peekItem: (id: number, size: URLSearchParams): Item | null => {
    const k = `/api/item/${id}?${size}`
    const m = memo.get(k)
    return m && Date.now() - m.at < TTL ? ((ready.get(k) as Item) ?? null) : null
  },
  stock: (id: number, size: string) => get<Stock>(`/api/stock/${id}?size=${encodeURIComponent(size)}`),
}

export const rsd = (n: number) => n.toLocaleString('sr-RS').replace(/,/g, '.') + ' RSD'
export const rsdShort = (n: number) => n.toLocaleString('sr-RS').replace(/,/g, '.')

/** where the item sits on a model photo: crop to it, not to the face */
const FOCUS: Record<string, string> = {
  patike: '50% 90%', cizme: '50% 88%', sandale: '50% 92%', cipele: '50% 90%',
  sortsevi: '50% 74%', pantalone: '50% 72%', farmerke: '50% 72%', suknje: '50% 66%', trenerke: '50% 55%',
  majice: '50% 40%', kosulje: '50% 40%', duksevi: '50% 40%', dzemperi: '50% 40%', jakne: '50% 35%', sakoi: '50% 35%',
  haljine: '50% 40%', kupaci: '50% 45%', donji_ves: '50% 40%',
}
export const focus = (c: { c?: string; fit?: boolean }) => (c.fit ? undefined : { objectPosition: FOCUS[c.c ?? ''] ?? '50% 35%' })
