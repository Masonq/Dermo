import { useEffect, useState, type ReactNode } from 'react'
import type { Card } from '../api'
import ProductCard from './ProductCard'

const H: Record<string, number> = { '3 / 4': 4 / 3, '2 / 3': 1.5, '4 / 5': 1.25 }
const RATIOS = ['3 / 4', '3 / 4', '2 / 3', '4 / 5', '3 / 4', '2 / 3']

export function useCols() {
  const get = () => {
    const w = window.innerWidth
    return w < 640 ? 2 : w < 900 ? 3 : w < 1200 ? 4 : 5
  }
  const [n, setN] = useState(get)
  useEffect(() => {
    const f = () => setN(get())
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  return n
}

/** Pinterest-like columns: each card goes to the shortest column, so order stays natural top to bottom. */
export default function Masonry({ items, cols, start = 0, extra }: { items: Card[]; cols: number; start?: number; extra?: ReactNode }) {
  const columns: { c: Card; i: number }[][] = Array.from({ length: cols }, () => [])
  const heights = new Array(cols).fill(0)
  items.forEach((c, i) => {
    let k = 0
    for (let j = 1; j < cols; j++) if (heights[j] < heights[k] - 0.01) k = j
    columns[k].push({ c, i })
    heights[k] += (H[RATIOS[c.id % RATIOS.length]] ?? 1.33) + 0.42
  })
  return (
    <div className="masonry" style={{ ['--cols' as string]: cols }}>
      {columns.map((col, k) => (
        <div className="m-col" key={k}>
          {col.map(({ c, i }) => (
            <ProductCard key={c.id} c={c} i={(start + i) % 12} varied />
          ))}
          {k === 0 && extra}
        </div>
      ))}
    </div>
  )
}
