import { IconChevronLeft, IconChevronRight, IconLayoutGrid } from '@tabler/icons-react'
import CatIcon from './CatIcon'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api'

type Cat = { k: string; l: string; n: number; i: string; f?: boolean }

/** Category chips: icon, name and how many deals there are in the visitor's size. */
export default function CatRail({ base, selected, onChange }: { base: URLSearchParams; selected: string[]; onChange: (v: string[]) => void }) {
  const [data, setData] = useState<{ total: number; cover: string; cats: Cat[] } | null>(null)
  const row = useRef<HTMLDivElement>(null)
  const [edge, setEdge] = useState({ l: false, r: false })
  const [live, setLive] = useState(false) // tapped at least once: the selected chip may bounce

  const q = new URLSearchParams(base)
  q.delete('cat')
  q.delete('sort')
  q.delete('page')
  const key = q.toString()

  useEffect(() => {
    let live = true
    api.cats(new URLSearchParams(key)).then((d) => live && setData(d)).catch(() => {})
    return () => {
      live = false
    }
  }, [key])

  const measure = () => {
    const el = row.current
    if (!el) return
    setEdge({ l: el.scrollLeft > 4, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 })
  }
  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [data])

  const scroll = (d: number) => row.current?.scrollBy({ left: d * row.current.clientWidth * 0.8, behavior: 'smooth' })
  const pick = (v: string[]) => {
    setLive(true)
    onChange(v)
  }
  const toggle = (k: string) => pick(selected.includes(k) ? selected.filter((x) => x !== k) : [...selected, k])

  if (!data)
    return (
      <div className="cats">
        <div className="cats-row">
          {[96, 120, 104, 136, 112, 128].map((w, i) => (
            <span className="cchip sk" key={i} style={{ width: w }} />
          ))}
        </div>
      </div>
    )

  return (
    <div className={'cats' + (edge.l ? ' fl' : '') + (edge.r ? ' fr' : '') + (live ? ' live' : '')}>
      <button className="cats-arr l" onClick={() => scroll(-1)} aria-label="Nazad" tabIndex={edge.l ? 0 : -1}>
        <IconChevronLeft size={20} />
      </button>
      <div className="cats-row" ref={row} onScroll={measure}>
        <button className={'cchip' + (selected.length === 0 ? ' on' : '')} onClick={() => pick([])} aria-pressed={selected.length === 0}>
          <span className="cc-ic">
            <IconLayoutGrid size={19} stroke={1.8} />
          </span>
          <b>Sve kategorije</b>
          <small>{data.total.toLocaleString('sr-RS')}</small>
        </button>
        {data.cats.map((c, i) => {
          const on = selected.includes(c.k)
          return (
            <button key={c.k} className={'cchip' + (on ? ' on' : '')} onClick={() => toggle(c.k)} style={{ ['--i' as string]: i }} aria-pressed={on}>
              <span className="cc-ic">
                <CatIcon k={c.k} />
              </span>
              <b>{c.l}</b>
              <small>{c.n.toLocaleString('sr-RS')}</small>
            </button>
          )
        })}
      </div>
      <button className="cats-arr r" onClick={() => scroll(1)} aria-label="Dalje" tabIndex={edge.r ? 0 : -1}>
        <IconChevronRight size={20} />
      </button>
    </div>
  )
}
