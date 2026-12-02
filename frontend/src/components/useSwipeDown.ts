import { useEffect, useRef, type RefObject } from 'react'

/** Bottom sheet that follows the finger down and closes on a pull or a flick, like native sheets.
 *  Only starts when the content under the finger is scrolled to the top, so normal scrolling still works;
 *  horizontal swipes (photo rows, size rows) are left alone. `close` should unmount right away. */
export function useSwipeDown(sheet: RefObject<HTMLElement | null>, close: () => void) {
  const done = useRef(close)
  done.current = close
  useEffect(() => {
    const el = sheet.current
    if (!el) return
    const wrap = el.parentElement as HTMLElement
    let y0 = 0
    let x0 = 0
    let t0 = 0
    let dy = 0
    let decided = false
    let active = false
    let scroller: HTMLElement | null = null
    let lastY = 0
    let lastT = 0
    let v = 0 // px/ms over the last moments: a quick flick closes even when short

    const findScroller = (t: EventTarget | null) => {
      let n = t as HTMLElement | null
      while (n && n !== wrap) {
        const oy = getComputedStyle(n).overflowY
        if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n
        n = n.parentElement
      }
      return null
    }
    const start = (e: TouchEvent) => {
      const t = e.touches[0]
      y0 = t.clientY
      x0 = t.clientX
      t0 = Date.now()
      dy = 0
      v = 0
      lastY = y0
      lastT = t0
      decided = false
      active = false
      scroller = findScroller(e.target)
    }
    const move = (e: TouchEvent) => {
      const t = e.touches[0]
      const my = t.clientY - y0
      const mx = t.clientX - x0
      if (!decided) {
        if (Math.hypot(mx, my) < 6) return
        decided = true
        active = my > 0 && Math.abs(my) > Math.abs(mx) * 1.2 && (!scroller || scroller.scrollTop <= 0)
        if (active) {
          el.style.animation = 'none'
          wrap.style.animation = 'none'
        }
      }
      if (!active) return
      e.preventDefault()
      const now = Date.now()
      if (now > lastT) v = v * 0.4 + ((t.clientY - lastY) / (now - lastT)) * 0.6
      lastY = t.clientY
      lastT = now
      // a little resistance makes it feel attached, not loose
      dy = Math.max(0, my < 60 ? my : 60 + (my - 60) * 0.9)
      el.style.transition = 'none'
      el.style.transform = `translate3d(0, ${dy}px, 0)`
      wrap.style.transition = 'none'
      wrap.style.backgroundColor = `rgba(0, 0, 0, ${0.6 * (1 - Math.min(1, dy / el.offsetHeight))})`
    }
    const end = () => {
      if (!active) return
      active = false
      if (Date.now() - lastT > 120) v = 0 // held still before letting go
      if (dy > Math.min(140, el.offsetHeight * 0.25) || (v > 0.35 && dy > 20)) {
        el.style.transition = 'transform 0.28s cubic-bezier(0.32, 0.72, 0, 1)'
        el.style.transform = `translate3d(0, ${el.offsetHeight + 40}px, 0)`
        wrap.style.transition = 'background-color 0.28s'
        wrap.style.backgroundColor = 'rgba(0, 0, 0, 0)'
        navigator.vibrate?.(5)
        setTimeout(() => done.current(), 250)
      } else {
        el.style.transition = 'transform 0.5s cubic-bezier(0.34, 1.3, 0.64, 1)'
        el.style.transform = ''
        wrap.style.transition = 'background-color 0.3s'
        wrap.style.backgroundColor = ''
      }
    }
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', end)
    }
  }, [sheet])
}
