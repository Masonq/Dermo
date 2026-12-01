import { useSyncExternalStore } from 'react'

export type Item = { slug: string; qty: number }
const LS = 'dermo.basket'

function load(): Item[] {
  try {
    const v = JSON.parse(localStorage.getItem(LS) || '[]')
    return Array.isArray(v) ? v.filter((x) => x && typeof x.slug === 'string') : []
  } catch {
    return []
  }
}

let items: Item[] = load()
const subs = new Set<() => void>()
function save() {
  try { localStorage.setItem(LS, JSON.stringify(items)) } catch { /* private mode */ }
  subs.forEach((f) => f())
}

export const basket = {
  has: (slug: string) => items.some((i) => i.slug === slug),
  add(slug: string) {
    if (!items.some((i) => i.slug === slug)) { items = [...items, { slug, qty: 1 }]; save() }
  },
  remove(slug: string) { items = items.filter((i) => i.slug !== slug); save() },
  setQty(slug: string, qty: number) {
    items = items.map((i) => (i.slug === slug ? { ...i, qty: Math.max(1, Math.min(20, qty)) } : i)); save()
  },
  clear() { items = []; save() },
}

export function useBasket(): Item[] {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => items)
}
