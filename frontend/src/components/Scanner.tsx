import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { IconX } from '@tabler/icons-react'
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser'
import { BarcodeFormat, DecodeHintType } from '@zxing/library'
import { get } from '../api'
import { useT } from '../i18n'

export default function Scanner({ onClose }: { onClose: () => void }) {
  const t = useT()
  const nav = useNavigate()
  const video = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const done = useRef(false)

  const lookup = async (c: string) => {
    const v = c.replace(/\D/g, '')
    if (v.length < 8 || busy) return
    setBusy(true)
    try {
      const r = await get<{ slug: string | null }>(`/api/ean/${v}`, false)
      if (r.slug) { onClose(); nav(`/p/${r.slug}`) } else { setErr(t('scanNotFound')); setCode(v); done.current = false }
    } catch { setErr(t('scanNotFound')) } finally { setBusy(false) }
  }

  useEffect(() => {
    let controls: IScannerControls | undefined
    const hints = new Map()
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E])
    const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 })
    reader
      .decodeFromConstraints({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } }, video.current!, (res) => {
        if (res && !done.current) {
          done.current = true
          navigator.vibrate?.(40)
          lookup(res.getText())
        }
      })
      .then((c) => { controls = c })
      .catch(() => setErr(t('scanNoCam')))
    document.body.style.overflow = 'hidden'
    return () => { controls?.stop(); document.body.style.overflow = '' }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return createPortal(
    <div className="scanner" role="dialog" aria-modal="true">
      <div className="scanner-top">
        <span>{t('scanHead')}</span>
        <button className="icon-btn light" onClick={onClose} aria-label="close"><IconX size={22} /></button>
      </div>
      <div className="scanner-view">
        <video ref={video} playsInline muted autoPlay />
        <div className="scanner-frame">
          <i><b className="c1" /><b className="c2" /><b className="c3" /><b className="c4" /><em /></i>
          <span className="scanner-tip">{t('scanTitle')}</span>
        </div>
      </div>
      <form className="scanner-manual" onSubmit={(e) => { e.preventDefault(); lookup(code) }}>
        {err && <div className="scanner-err">{err}</div>}
        <label>{t('scanManual')}</label>
        <div className="scanner-row">
          <input inputMode="numeric" pattern="[0-9]*" value={code} onChange={(e) => setCode(e.target.value)} placeholder="3337875…" />
          <button className="btn primary" disabled={busy}>{t('find')}</button>
        </div>
      </form>
    </div>,
    document.body,
  )
}
