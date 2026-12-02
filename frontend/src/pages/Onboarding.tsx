import { IconArrowLeft, IconArrowRight, IconCheck } from '@tabler/icons-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMeta } from '../App'
import Logo from '../components/Logo'
import { setProfile, useProfile, type Profile } from '../state'

const LETTERS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']
const SHOES_W = ['35', '36', '37', '38', '39', '40', '41', '42', '43']
const SHOES_M = ['39', '40', '41', '42', '43', '44', '45', '46', '47']
const WAISTS = ['24', '25', '26', '27', '28', '29', '30', '31', '32', '33', '34', '36', '38']
const HINT_W: Record<string, string> = { XS: 'EU 34', S: 'EU 36', M: 'EU 38', L: 'EU 40', XL: 'EU 42', XXL: 'EU 44' }
const HINT_M: Record<string, string> = { XS: 'EU 44', S: 'EU 46', M: 'EU 48', L: 'EU 50', XL: 'EU 52', XXL: 'EU 54' }

export default function Onboarding({ edit = false, onDone }: { edit?: boolean; onDone?: () => void }) {
  const cur = useProfile()
  const meta = useMeta()
  const nav = useNavigate()
  const [step, setStep] = useState(edit ? 1 : 0)
  const [p, setP] = useState<Profile>(cur ?? { g: 'w', letter: '', shoe: '', waist: '' })
  const set = (k: keyof Profile, v: string) => setP((x) => ({ ...x, [k]: x[k] === v && k !== 'g' ? '' : v }) as Profile)

  const finish = () => {
    setProfile(p)
    if (onDone) onDone()
    else nav('/')
  }
  const hints = p.g === 'w' ? HINT_W : HINT_M

  return (
    <div className={'onb' + (edit ? ' edit' : '') + (onDone ? ' in-sheet' : '')}>
      {!edit && (
        <div className="onb-top">
          <Logo />
        </div>
      )}
      {step === 0 && (
        <section className="onb-hero rise">
          <h1>
            Svi popusti.
            <br />
            <em>Samo u tvojoj veličini.</em>
          </h1>
          <p className="lead">
            Zara, Reserved, Sinsay, Buzz, Sport Vision i druge — na jednom mestu. Snizz pokazuje samo ono što još ima u
            tvojoj veličini i proverava da li je popust pravi.
          </p>
          {meta && meta.sale > 0 && (
            <div className="onb-stats">
              <div>
                <b>{meta.sale.toLocaleString('sr-RS')}</b>
                <span>stvari na popustu</span>
              </div>
              <div>
                <b>{meta.stores.filter((s) => s.sale > 0).length}</b>
                <span>prodavnica</span>
              </div>
              <div>
                <b>−{meta.best}%</b>
                <span>najveći popust</span>
              </div>
            </div>
          )}
          <p className="q">Za koga tražimo?</p>
          <div className="gender">
            <button className="gbtn" onClick={() => (set('g', 'w'), setStep(1))}>
              Žene <IconArrowRight size={20} />
            </button>
            <button className="gbtn" onClick={() => (set('g', 'm'), setStep(1))}>
              Muškarci <IconArrowRight size={20} />
            </button>
          </div>
          <p className="fine">Bez registracije. Veličine se čuvaju samo u tvom pregledaču.</p>
        </section>
      )}
      {step >= 1 && (
        <section className="onb-sizes rise" key={step}>
          <div className="onb-head">
            {!edit && (
              <button className="ghost icon" onClick={() => setStep(0)} aria-label="Nazad">
                <IconArrowLeft size={20} />
              </button>
            )}
            <h2>{edit ? 'Moje veličine' : 'Tvoje veličine'}</h2>
          </div>
          {edit && (
            <div className="seg">
              <button className={p.g === 'w' ? 'on' : ''} onClick={() => set('g', 'w')}>
                Žene
              </button>
              <button className={p.g === 'm' ? 'on' : ''} onClick={() => set('g', 'm')}>
                Muškarci
              </button>
            </div>
          )}
          <div className="sz-block">
            <h3>Odeća</h3>
            <div className="sz-grid">
              {LETTERS.map((l) => (
                <button key={l} className={'sz' + (p.letter === l ? ' on' : '')} onClick={() => set('letter', l)}>
                  <b>{l}</b>
                  {hints[l] && <small>{hints[l]}</small>}
                </button>
              ))}
            </div>
          </div>
          <div className="sz-block">
            <h3>Obuća <span>EU</span></h3>
            <div className="sz-grid shoes">
              {(p.g === 'w' ? SHOES_W : SHOES_M).map((s) => (
                <button key={s} className={'sz' + (p.shoe === s ? ' on' : '')} onClick={() => set('shoe', s)}>
                  <b>{s}</b>
                </button>
              ))}
            </div>
          </div>
          <div className="sz-block">
            <h3>Farmerke <span>struk, W — nije obavezno</span></h3>
            <div className="sz-grid shoes">
              {WAISTS.map((s) => (
                <button key={s} className={'sz' + (p.waist === s ? ' on' : '')} onClick={() => set('waist', s)}>
                  <b>{s}</b>
                </button>
              ))}
            </div>
          </div>
          <p className="fine">Ako ne izabereš veličinu za neku grupu, prikazujemo sve iz te grupe.</p>
          <div className="onb-cta">
            <button className="primary big" onClick={finish}>
              <IconCheck size={20} /> {edit ? 'Sačuvaj' : 'Pokaži popuste'}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
