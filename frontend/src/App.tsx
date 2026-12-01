import { IconFlame, IconHeart, IconHourglassLow, IconUserCircle } from '@tabler/icons-react'
import { createContext, useContext, useEffect, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { api, type Meta } from './api'
import Logo from './components/Logo'
import Favorites from './pages/Favorites'
import Feed from './pages/Feed'
import Onboarding from './pages/Onboarding'
import Product from './pages/Product'
import { profileLabel, useFavs, useProfile } from './state'

const MetaCtx = createContext<Meta | null>(null)
export const useMeta = () => useContext(MetaCtx)

export default function App() {
  const profile = useProfile()
  const favs = useFavs()
  const [meta, setMeta] = useState<Meta | null>(null)
  const loc = useLocation()

  useEffect(() => {
    api.meta().then(setMeta).catch(() => {})
  }, [])
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [loc.pathname])

  if (!profile && !loc.pathname.startsWith('/p/')) return <MetaCtx.Provider value={meta}><Onboarding /></MetaCtx.Provider>

  return (
    <MetaCtx.Provider value={meta}>
      <header className="top">
        <div className="top-in">
          <Link to="/" className="brand" aria-label="Ulov — početna">
            <Logo />
          </Link>
          <nav className="top-nav">
            <NavLink to="/" end>Ponude</NavLink>
            <NavLink to="/poslednje">Poslednje veličine</NavLink>
            <NavLink to="/omiljeno">
              Omiljeno{favs.length > 0 && <span className="count">{favs.length}</span>}
            </NavLink>
          </nav>
          {profile && (
            <Link to="/profil" className="me" title="Moje veličine">
              <span className="me-g">{profile.g === 'w' ? 'Žene' : 'Muškarci'}</span>
              <span className="me-s">{profileLabel(profile) || 'Veličine'}</span>
            </Link>
          )}
        </div>
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<Feed shelf="" />} />
          <Route path="/zene" element={<Feed shelf="" />} />
          <Route path="/muskarci" element={<Feed shelf="" />} />
          <Route path="/poslednje" element={<Feed shelf="last" />} />
          <Route path="/omiljeno" element={<Favorites />} />
          <Route path="/profil" element={<Onboarding edit />} />
          <Route path="/p/:id" element={<Product />} />
          <Route path="*" element={<Feed shelf="" />} />
        </Routes>
      </main>
      <footer className="foot">
        <Logo small />
        <p>
          Ulov skuplja popuste iz online prodavnica u Srbiji i proverava da li je cena zaista pala. Kupovina se obavlja
          na sajtu prodavnice.
        </p>
        {meta?.updated && <p className="muted">Cene ažurirane: {new Date(meta.updated).toLocaleString('sr-RS')}</p>}
      </footer>
      <nav className="tabbar">
        <NavLink to="/" end>
          <IconFlame size={23} stroke={1.8} />
          <span>Ponude</span>
        </NavLink>
        <NavLink to="/poslednje">
          <IconHourglassLow size={23} stroke={1.8} />
          <span>Poslednje</span>
        </NavLink>
        <NavLink to="/omiljeno">
          <span className="tab-ic">
            <IconHeart size={23} stroke={1.8} />
            {favs.length > 0 && <i className="dot">{favs.length > 99 ? '99' : favs.length}</i>}
          </span>
          <span>Omiljeno</span>
        </NavLink>
        <NavLink to="/profil">
          <IconUserCircle size={23} stroke={1.8} />
          <span>Veličine</span>
        </NavLink>
      </nav>
    </MetaCtx.Provider>
  )
}
