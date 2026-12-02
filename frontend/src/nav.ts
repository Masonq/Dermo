/** Remembers where you were: scroll position and loaded list per history entry. */
const MAX_AGE = 30 * 60 * 1000

type Snap = { at: number; y: number; data?: unknown }
const snaps = new Map<string, Snap>()

export function saveY(key: string, y: number) {
  const s = snaps.get(key)
  snaps.set(key, { ...(s ?? {}), at: Date.now(), y })
}
export function saveData(key: string, data: unknown) {
  const s = snaps.get(key)
  snaps.set(key, { y: s?.y ?? 0, at: Date.now(), data })
}
export function snap<T>(key: string): { y: number; data?: T } | null {
  const s = snaps.get(key)
  if (!s || Date.now() - s.at > MAX_AGE) return null
  return s as { y: number; data?: T }
}

/** the item opened last, so we can point at it when you come back */
let last = 0
export const setLastOpened = (id: number) => (last = id)
export const lastOpened = () => last
