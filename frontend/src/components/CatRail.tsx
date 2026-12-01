import { IconCheck, IconChevronLeft, IconChevronRight } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api'

type Cat = { k: string; l: string; n: number; i: string }

/** Category tiles with a real photo: the best deal of each category in the visitor's size. */
export default function CatRail({ base, selected, onChange }: { base: URLSearchParams; selected: string[]; onChange: (v: string[]) => void }) {
  const [data, setData] = useState<{ total: number; cover: string; cats: Cat[] } | null>(null)
  const row = useRef<HTMLDivElement>(null)
  const [edge, setEdge] = useState({ l: false, r: false })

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
  const toggle = (k: string) => onChange(selected.includes(k) ? selected.filter((x) => x !== k) : [...selected, k])

  if (!data)
    return (
      <div className="cats">
        <div className="cats-row">
          {Array.from({ length: 7 }).map((_, i) => (
            <div className="cat sk" key={i}>
              <div className="cat-ph" />
              <div className="line w60" />
            </div>
          ))}
        </div>
      </div>
    )

  return (
    <div className={'cats' + (edge.l ? ' fl' : '') + (edge.r ? ' fr' : '')}>
      <button className="cats-arr l" onClick={() => scroll(-1)} aria-label="Nazad" tabIndex={edge.l ? 0 : -1}>
        <IconChevronLeft size={20} />
      </button>
      <div className="cats-row" ref={row} onScroll={measure}>
        <button className={'cat' + (selected.length === 0 ? ' on' : '')} onClick={() => onChange([])}>
          <span className="cat-ph all">
            <span className="cat-mosaic">
              {data.cats.slice(0, 4).map((c) => (c.i ? <img key={c.k} src={c.i} alt="" loading="lazy" /> : <i key={c.k} />))}
            </span>
            <b>Sve</b>
          </span>
          <span className="cat-l">Sve ponude</span>
          <span className="cat-n">{data.total.toLocaleString('sr-RS')}</span>
        </button>
        {data.cats.map((c, i) => {
          const on = selected.includes(c.k)
          return (
            <button key={c.k} className={'cat' + (on ? ' on' : '')} onClick={() => toggle(c.k)} style={{ ['--i' as string]: i }} aria-pressed={on}>
              <span className="cat-ph">
                {c.i && <img src={c.i} alt="" loading="lazy" />}
                {on && (
                  <i className="cat-ok">
                    <IconCheck size={14} stroke={3} />
                  </i>
                )}
              </span>
              <span className="cat-l">{c.l}</span>
              <span className="cat-n">{c.n.toLocaleString('sr-RS')}</span>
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
