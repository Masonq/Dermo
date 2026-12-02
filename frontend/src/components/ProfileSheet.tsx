import { IconCheck, IconChevronRight, IconHeartFilled, IconRefresh, IconTrendingDown, IconCards, IconHelpCircle, IconDeviceMobile } from '@tabler/icons-react'
import { startTour } from './Tour'
import { useInstall } from './Install'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { setProfile, sizeParams, useFavs, useProfile, type Profile } from '../state'
import { getSwiped } from '../track'

const LETTERS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']
const SHOES: Record<Profile['g'], string[]> = {
  w: ['35', '36', '37', '38', '39', '40', '41', '42', '43'],
  m: ['39', '40', '41', '42', '43', '44', '45', '46', '47'],
}
const WAISTS = ['24', '25', '26', '27', '28', '29', '30', '31', '32', '33', '34', '36', '38']
const EU: Record<Profile['g'], Record<string, string>> = {
  w: { XS: '34', S: '36', M: '38', L: '40', XL: '42', XXL: '44' },
  m: { XS: '44', S: '46', M: '48', L: '50', XL: '52', XXL: '54' },
}

/** One row of sizes that scrolls sideways; the chosen one is brought into view. */
function Row({ items, value, onPick, sub, any }: { items: string[]; value: string; onPick: (v: string) => void; sub?: (v: string) => string; any?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('.on')
    el?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [])
  return (
    <div className="pf-row" ref={ref}>
      {any && (
        <button className={'pf-sz any' + (!value ? ' on' : '')} onClick={() => onPick('')}>
          {any}
        </button>
      )}
      {items.map((v) => (
        <button key={v} className={'pf-sz' + (v === value ? ' on' : '')} onClick={() => onPick(v === value ? '' : v)} aria-pressed={v === value}>
          <b>{v}</b>
          {sub?.(v) && <small>{sub(v)}</small>}
        </button>
      ))}
    </div>
  )
}

/** Profile: gender and sizes (with a live count of deals), a little activity, reset of the recommendations. */
export default function ProfileSheet({ onDone }: { onDone?: () => void }) {
  const cur = useProfile()
  const favs = useFavs()
  const [p, setP] = useState<Profile>(cur ?? { g: 'w', letter: '', shoe: '', waist: '' })
  const [count, setCount] = useState<number | null>(null)
  const [cheaper, setCheaper] = useState<number | null>(null)
  const [reset, setReset] = useState(false)
  const inst = useInstall()
  const set = (k: keyof Profile, v: string) => setP((x) => ({ ...x, [k]: v }) as Profile)
  const changed = JSON.stringify(p) !== JSON.stringify(cur)

  // how many deals these sizes open up — updates while you pick
  useEffect(() => {
    const q = sizeParams(p)
    q.set('g', p.g)
    q.set('per', '6')
    let live = true
    const t = setTimeout(() => api.feed(q).then((r) => live && setCount(r.total)).catch(() => {}), 150)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [p])

  useEffect(() => {
    if (!favs.length) return setCheaper(0)
    api
      .items(favs.map((f) => f.id), new URLSearchParams())
      .then((r) => setCheaper(r.filter((c) => favs.some((f) => f.id === c.id && c.p < f.p)).length))
      .catch(() => {})
  }, [favs])

  const save = () => {
    setProfile(p)
    onDone?.()
  }
  const restart = () => {
    if (!reset) return setReset(true)
    for (const k of ['ulov.v', 'ulov.swiped', 'ulov.taste', 'ulov.outfit']) localStorage.removeItem(k)
    document.cookie = 'uv=; max-age=0; path=/'
    location.href = '/'
  }

  return (
    <div className="pf">
      <h2 className="pf-h">Tvoj profil</h2>

      <div className="pf-g" role="radiogroup" aria-label="Za koga" style={{ ['--i' as string]: p.g === 'm' ? 1 : 0 }}>
        {(['w', 'm'] as const).map((g) => (
          <button
            key={g}
            role="radio"
            aria-checked={p.g === g}
            className={p.g === g ? 'on' : ''}
            onClick={() => setP((x) => ({ ...x, g, shoe: SHOES[g].includes(x.shoe) ? x.shoe : '', letter: x.letter }))}
          >
            {g === 'w' ? 'Žene' : 'Muškarci'}
          </button>
        ))}
      </div>

      <div className="pf-card">
        <div className="pf-sec">
          <div className="pf-t">
            <span>Odeća</span>
            <b>{p.letter ? `${p.letter}${EU[p.g][p.letter] ? ' · EU ' + EU[p.g][p.letter] : ''}` : 'Sve veličine'}</b>
          </div>
          <Row items={LETTERS} value={p.letter} onPick={(v) => set('letter', v)} sub={(v) => (EU[p.g][v] ? 'EU ' + EU[p.g][v] : '')} />
        </div>
        <div className="pf-sec">
          <div className="pf-t">
            <span>Obuća</span>
            <b>{p.shoe ? `EU ${p.shoe}` : 'Sve veličine'}</b>
          </div>
          <Row key={p.g} items={SHOES[p.g]} value={p.shoe} onPick={(v) => set('shoe', v)} />
        </div>
        <div className="pf-sec">
          <div className="pf-t">
            <span>Farmerke · struk</span>
            <b>{p.waist ? `W${p.waist}` : 'Svejedno'}</b>
          </div>
          <Row items={WAISTS} value={p.waist} onPick={(v) => set('waist', v)} any="Svejedno" sub={() => ''} />
        </div>
      </div>

      <p className="pf-live">
        {count === null ? '…' : <b>{count.toLocaleString('sr-RS')}</b>} ponuda u tvojoj veličini
      </p>

      <div className="pf-stats">
        <Link to="/omiljeno" onClick={onDone}>
          <IconHeartFilled size={18} className="r" />
          <b>{favs.length}</b>
          <span>sačuvano</span>
        </Link>
        <Link to="/omiljeno" onClick={onDone}>
          <IconTrendingDown size={18} className="g" />
          <b>{cheaper ?? '…'}</b>
          <span>pojeftinilo</span>
        </Link>
        <Link to="/swipe" onClick={onDone}>
          <IconCards size={18} className="l" />
          <b>{getSwiped().length}</b>
          <span>swipe-ova</span>
        </Link>
      </div>

      <button className={'pf-reset' + (reset ? ' sure' : '')} onClick={restart}>
        <IconRefresh size={18} />
        <span>{reset ? 'Sigurno? Dodirni još jednom' : 'Počni preporuke ispočetka'}</span>
        <IconChevronRight size={18} />
      </button>
      {inst.can && (
        <button className="pf-reset pf-help" onClick={inst.install}>
          <IconDeviceMobile size={18} />
          <span>Dodaj Snizz na početni ekran</span>
          <IconChevronRight size={18} />
        </button>
      )}
      {inst.sheet}
      <button className="pf-reset pf-help" onClick={() => { onDone?.(); startTour() }}>
        <IconHelpCircle size={18} />
        <span>Kako radi Snizz</span>
        <IconChevronRight size={18} />
      </button>

      {(changed || !cur) && (
      <div className="pf-foot">
        <button className="primary pf-save" onClick={save} disabled={!changed && !!cur}>
          <IconCheck size={20} /> Sačuvaj
        </button>
      </div>
      )}
      <div className="pf-end" />
    </div>
  )
}
