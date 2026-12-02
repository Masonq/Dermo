import { useSyncExternalStore } from 'react'

export type Profile = { g: 'w' | 'm'; letter: string; shoe: string; waist: string }
export type Fav = { id: number; p: number; at: number }

const KEY_P = 'ulov.profile'
const KEY_F = 'ulov.favs'

function read<T>(k: string, d: T): T {
  try {
    const v = localStorage.getItem(k)
    return v ? (JSON.parse(v) as T) : d
  } catch {
    return d
  }
}
function write(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* private mode */
  }
}

let profile: Profile | null = read<Profile | null>(KEY_P, null)
let favs: Fav[] = read<Fav[]>(KEY_F, [])
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
const subscribe = (f: () => void) => {
  subs.add(f)
  return () => subs.delete(f)
}

export function setProfile(p: Profile) {
  profile = p
  write(KEY_P, p)
  emit()
}
export const useProfile = () => useSyncExternalStore(subscribe, () => profile)
export const getProfile = () => profile

export function toggleFav(id: number, price: number, force?: boolean) {
  const on = favs.some((f) => f.id === id)
  if (force === on) return on
  favs = on ? favs.filter((f) => f.id !== id) : [{ id, p: price, at: Date.now() }, ...favs]
  write(KEY_F, favs)
  emit()
  return !on
}
export const useFavs = () => useSyncExternalStore(subscribe, () => favs)

/** size part of every API call */
export function sizeParams(p: Profile | null): URLSearchParams {
  const q = new URLSearchParams()
  if (!p) return q
  if (p.letter) q.set('letter', p.letter)
  if (p.shoe) q.set('shoe', p.shoe)
  if (p.waist) q.set('waist', p.waist)
  return q
}

export function profileLabel(p: Profile): string {
  return [p.letter, p.shoe && `${p.shoe}`, p.waist && `W${p.waist}`].filter(Boolean).join(' · ')
}

/** saved items: they live in Omiljeno, the feed does not need to show them again */
export const favIds = () => new Set(favs.map((f) => f.id))
