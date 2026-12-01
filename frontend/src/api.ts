export type Card = {
  slug: string; brand: string; name: string; size: string; image: string
  min: number | null; max: number | null; stores: number; discount: number; low30: number | null; category: string
}
export type OfferRow = {
  id: number; store: string; store_slug: string; title: string; price: number; old: number | null
  unit: number; units: number; promo: string; in_stock: boolean; delivery: number | null; free_from: number | null
  total: number; discount: number; seen: string; go: string
}
export type ProductFull = Card & {
  ean: string | null; offers: OfferRow[]; history: { d: string; p: number }[]
  similar: Card[]; sizes: Card[]; bot: string | null; alert_link: string | null
}
export type Meta = {
  stores: { slug: string; name: string; url: string; delivery: number | null; free_from: number | null; items: number }[]
  brands: { name: string; count: number }[]
  categories: { slug: string; count: number }[]
  total: number; compared: number; offers: number; updated: string | null; bot: string | null
}
export type BasketLine = { slug: string; offer: number; price: number; qty: number; cost: number; go: string }
export type BasketRes = {
  items: (Card & { qty: number })[]
  single: { store: string; store_slug: string; subtotal: number; delivery: number | null; total: number; missing: string[]; lines: BasketLine[] }[]
  split: { total: number; groups: { store: string; store_slug: string; subtotal: number; delivery: number | null; lines: BasketLine[] }[] } | null
}

const cache = new Map<string, unknown>()

export async function get<T>(url: string, useCache = true): Promise<T> {
  if (useCache && cache.has(url)) return cache.get(url) as T
  const r = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!r.ok) throw new Error(String(r.status))
  const j = (await r.json()) as T
  if (useCache) cache.set(url, j)
  return j
}

export async function post<T>(url: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()) as T
}

export function qs(o: Record<string, string | number | boolean | undefined>) {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '' && v !== false) p.set(k, String(v))
  const s = p.toString()
  return s ? '?' + s : ''
}
