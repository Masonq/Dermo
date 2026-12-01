import { IconChevronLeft, IconChevronRight, IconZoomIn } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Lightbox from './Lightbox'

/** Product photos: swipe on the phone, arrows and thumbnails on desktop, tap to open full screen. */
export default function Gallery({ imgs, alt, badge, contain = false }: { imgs: string[]; alt: string; badge?: string; contain?: boolean }) {
  const [i, setI] = useState(0)
  const [box, setBox] = useState<number | null>(null)
  const [loaded, setLoaded] = useState<Record<number, boolean>>({})
  const track = useRef<HTMLDivElement>(null)

  const show = (j: number, smooth = true) => {
    const el = track.current
    if (!el) return
    const k = Math.max(0, Math.min(imgs.length - 1, j))
    el.scrollTo({ left: k * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' })
  }
  const onScroll = () => {
    const el = track.current
    if (!el) return
    setI(Math.round(el.scrollLeft / el.clientWidth))
  }
  useEffect(() => {
    setI(0)
    track.current?.scrollTo({ left: 0 })
  }, [imgs])

  return (
    <div className="gallery">
      <div className={'g-main' + (contain ? ' contain' : '')}>
        <div className="g-track" ref={track} onScroll={onScroll}>
          {imgs.map((src, j) => (
            <button key={src} className={'g-slide' + (loaded[j] ? ' ok' : '')} onClick={() => setBox(j)} aria-label="Otvori sliku preko celog ekrana">
              <img
                src={src}
                alt={j === 0 ? alt : ''}
                loading={j < 2 ? 'eager' : 'lazy'}
                draggable={false}
                onLoad={() => setLoaded((x) => ({ ...x, [j]: true }))}
              />
            </button>
          ))}
        </div>
        {badge && <span className="badge big">{badge}</span>}
        <span className="g-zoom" aria-hidden="true">
          <IconZoomIn size={18} />
        </span>
        {imgs.length > 1 && (
          <>
            <button className="g-arr l" onClick={() => show(i - 1)} disabled={i === 0} aria-label="Prethodna slika">
              <IconChevronLeft size={22} />
            </button>
            <button className="g-arr r" onClick={() => show(i + 1)} disabled={i === imgs.length - 1} aria-label="Sledeća slika">
              <IconChevronRight size={22} />
            </button>
            <div className="g-dots" aria-hidden="true">
              {imgs.map((_, j) => (
                <i key={j} className={j === i ? 'on' : ''} />
              ))}
            </div>
            <span className="g-count">
              {i + 1} / {imgs.length}
            </span>
          </>
        )}
      </div>
      {imgs.length > 1 && (
        <div className={'g-thumbs' + (contain ? ' contain' : '')}>
          {imgs.map((src, j) => (
            <button key={src} className={j === i ? 'on' : ''} onClick={() => show(j)} aria-label={`Slika ${j + 1}`}>
              <img src={src} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      {box !== null &&
        createPortal(
        <Lightbox
          imgs={imgs}
          start={box}
          onClose={(j) => {
            setBox(null)
            show(j, false)
          }}
        />,
          document.body,
        )}
    </div>
  )
}
