/** Anonymous visitor id (browser storage + cookie) and the implicit signals the personal feed learns from. */
import type { Card } from './api'

function ls<T>(k: string, d: T): T {
  try {
    const v = localStorage.getItem(k)
    return v ? (JSON.parse(v) as T) : d
  } catch {
    return d
  }
}
function save(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* private mode */
  }
}

export const visitor: string = (() => {
  let v = ls<string>('ulov.v', '')
  if (!v) {
    v = Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-6)
    save('ulov.v', v)
    // the owner's browser (admin password saved here) stays out of the stats even with a fresh id
    try {
      const tok = localStorage.getItem('ulov.admin')
      if (tok)
        fetch('/api/admin/me', { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin': tok }, body: JSON.stringify({ v }) })
    } catch {
      /* ignore */
    }
  }
  try {
    document.cookie = `uv=${v}; max-age=${60 * 60 * 24 * 400}; path=/; samesite=lax`
  } catch {
    /* ignore */
  }
  return v
})()

export function ev(k: 'visit' | 'view' | 'dwell' | 'fav' | 'unfav' | 'click' | 'like' | 'skip' | 'unskip' | 'share', id?: number, src?: string) {
  try {
    const body = JSON.stringify({ k, id, v: visitor, src })
    if (navigator.sendBeacon) navigator.sendBeacon('/api/ev', new Blob([body], { type: 'application/json' }))
    else fetch('/api/ev', { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true })
  } catch {
    /* never break the page for stats */
  }
}

// ---------- cards seen on screen (batched) ----------
const seenQ = new Set<number>()
const seenOnce = new Set<number>()
function flushSeen() {
  if (!seenQ.size) return
  const body = JSON.stringify({ k: 'seen', v: visitor, ids: [...seenQ] })
  seenQ.clear()
  try {
    if (navigator.sendBeacon) navigator.sendBeacon('/api/evs', new Blob([body], { type: 'application/json' }))
    else fetch('/api/evs', { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true })
  } catch {
    /* ignore */
  }
}
if (typeof window !== 'undefined') {
  setInterval(flushSeen, 5000)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushSeen())
  window.addEventListener('pagehide', flushSeen)
}
const timers = new Map<Element, ReturnType<typeof setTimeout>>()
const io =
  typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            const id = Number((e.target as HTMLElement).dataset.pid)
            if (e.isIntersecting) {
              if (!timers.has(e.target))
                timers.set(
                  e.target,
                  setTimeout(() => {
                    timers.delete(e.target)
                    // one "seen" per card per page view is enough
                    if (!seenOnce.has(id)) {
                      seenOnce.add(id)
                      seenQ.add(id)
                    }
                  }, 900),
                )
            } else {
              clearTimeout(timers.get(e.target))
              timers.delete(e.target)
            }
          }
        },
        { threshold: 0.6 },
      )
    : null
/** Count a card as seen once it stays mostly on screen for about a second. */
export function watchSeen(el: HTMLElement | null, id: number) {
  if (!el || !io) return () => {}
  el.dataset.pid = String(id)
  io.observe(el)
  return () => {
    io.unobserve(el)
    clearTimeout(timers.get(el))
    timers.delete(el)
  }
}
export function resetSeen() {
  seenOnce.clear()
}

/** Where this visit came from: utm tags of our links, the site that sent the person here, the home-screen app, or direct. */
function source(): { src: string; tagged: boolean } {
  try {
    const u = new URL(location.href)
    const p = u.searchParams
    const utm = ['utm_source', 'utm_medium', 'utm_campaign'].map((k) => p.get(k)).filter(Boolean)
    const app = p.get('src') === 'app'
    if (utm.length || p.has('src')) {
      ;['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'src', 'fbclid', 'gclid'].forEach((k) => p.delete(k))
      history.replaceState(history.state, '', u.pathname + (p.toString() ? '?' + p : '') + u.hash) // clean address bar
    }
    if (utm.length) return { src: utm.join('/'), tagged: true }
    if (app) return { src: 'app', tagged: false }
    const ref = document.referrer ? new URL(document.referrer).hostname.replace(/^(www|m|l|lm)\./, '') : ''
    if (ref && ref !== location.hostname) {
      const known: Record<string, string> = { 't.me': 'telegram', 'web.telegram.org': 'telegram', 'facebook.com': 'facebook', 'instagram.com': 'instagram', 'tiktok.com': 'tiktok', 'google.com': 'google', 'google.rs': 'google', 'youtube.com': 'youtube', 'reddit.com': 'reddit' }
      return { src: known[ref] ?? ref, tagged: false }
    }
  } catch {
    /* ignore */
  }
  return { src: 'direct', tagged: false }
}

export function visitOncePerDay() {
  const day = new Date().toISOString().slice(0, 10)
  const { src, tagged } = source()
  // a link from a campaign counts even if this person already came today
  let seen = ''
  try {
    seen = sessionStorage.getItem('ulov.src') ?? ''
    if (tagged && seen !== src) {
      sessionStorage.setItem('ulov.src', src)
      if (ls('ulov.visit', '') === day) return ev('visit', undefined, src)
    }
  } catch {
    /* ignore */
  }
  if (ls('ulov.visit', '') !== day) {
    save('ulov.visit', day)
    save('ulov.days', ls<number>('ulov.days', 0) + 1) // days with a visit (the install card waits for the 3rd)
    ev('visit', undefined, src)
  }
}

// ---------- taste ----------
export type Taste = { b: Record<string, number>; c: Record<string, number>; col: Record<string, number>; n: number }
const KEY_T = 'ulov.taste'
const KEY_S = 'ulov.swiped'
let taste: Taste = ls<Taste>(KEY_T, { b: {}, c: {}, col: {}, n: 0 })
let swiped: number[] = ls<number[]>(KEY_S, [])

const bump = (m: Record<string, number>, k: string, d: number) => {
  if (!k) return
  m[k] = Math.max(-1.5, Math.min(1.5, (m[k] ?? 0) * 0.97 + d))
}

/** like = +1 (heart / swipe right), skip = -1 (swipe left) */
export function learn(c: Card & { col?: string }, like: boolean) {
  const d = like ? 0.35 : -0.12
  bump(taste.b, c.b.toLowerCase(), d)
  bump(taste.c, c.c, d * 0.9)
  if (c.col) bump(taste.col, c.col, d * 0.6)
  taste.n += 1
  save(KEY_T, taste)
}
export const getTaste = () => taste
export const hasTaste = () => taste.n >= 3

export function markSwiped(id: number) {
  swiped = [id, ...swiped.filter((x) => x !== id)].slice(0, 400)
  save(KEY_S, swiped)
}
export const getSwiped = () => swiped
export function undoSwiped(id: number) {
  swiped = swiped.filter((x) => x !== id)
  save(KEY_S, swiped)
}

// ---------- swiped left = not interested: never shown again in the feed ----------
const KEY_N = 'ulov.nope'
let nope: number[] = ls<number[]>(KEY_N, [])
export function markNope(id: number) {
  nope = [id, ...nope.filter((x) => x !== id)].slice(0, 1500)
  save(KEY_N, nope)
}
export function unNope(id: number) {
  nope = nope.filter((x) => x !== id)
  save(KEY_N, nope)
}
export const nopeSet = () => new Set(nope)
