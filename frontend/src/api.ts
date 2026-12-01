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
  sz: [string, number][]
  active?: boolean
  sale?: boolean
}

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
}

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

export const api = {
  meta: () => get<Meta>('/api/meta'),
  feed: (q: URLSearchParams) => get<{ total: number; page: number; items: Card[] }>('/api/feed?' + q.toString()),
  cats: (q: URLSearchParams) => get<{ total: number; cover: string; cats: { k: string; l: string; n: number; i: string }[] }>('/api/cats?' + q.toString()),
  brands: (g: string) => get<{ b: string; n: number }[]>('/api/brands?g=' + g),
  items: (ids: number[], size: URLSearchParams) => get<Card[]>(`/api/items?ids=${ids.join(',')}&${size}`),
  item: (id: number, size: URLSearchParams) => get<Item>(`/api/item/${id}?${size}`),
}

export const rsd = (n: number) => n.toLocaleString('sr-RS').replace(/,/g, '.') + ' RSD'
export const rsdShort = (n: number) => n.toLocaleString('sr-RS').replace(/,/g, '.')
