import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { IconHome2, IconSearch, IconDiscount2, IconShoppingBag } from '@tabler/icons-react'
import { setLang, useLang, useT, type Lang } from './i18n'
import { useBasket } from './basket'
import { BRAND } from './brand'
import Home from './pages/Home'
import Search from './pages/Search'
import Product from './pages/Product'
import Deals from './pages/Deals'
import Basket from './pages/Basket'
import Near from './pages/Near'

const Admin = lazy(() => import('./pages/Admin'))

function Routed() {
  const loc = useLocation()
  return (
    <main className="page route-in" key={loc.pathname}>
      <Routes location={loc}>
        <Route path="/" element={<Home />} />
        <Route path="/s" element={<Search />} />
        <Route path="/p/:slug" element={<Product />} />
        <Route path="/akcije" element={<Deals />} />
        <Route path="/korpa" element={<Basket />} />
        <Route path="/apoteke" element={<Near />} />
        <Route path="/admin" element={<Suspense fallback={null}><Admin /></Suspense>} />
        <Route path="*" element={<Home />} />
      </Routes>
    </main>
  )
}

function ScrollTop() {
  const { pathname, search } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname, search])
  return null
}

function LangSwitch() {
  const lang = useLang()
  return (
    <div className="lang" role="group" aria-label="language">
      {(['sr', 'ru', 'en'] as Lang[]).map((l) => (
        <button key={l} className={l === lang ? 'on' : ''} onClick={() => setLang(l)}>{l.toUpperCase()}</button>
      ))}
    </div>
  )
}

function Header() {
  const t = useT()
  const n = useBasket().length
  return (
    <header className="top">
      <div className="top-in">
        <Link to="/" className="logo" aria-label={BRAND}>
          <span className="logo-mark" aria-hidden><svg viewBox="0 0 64 64"><path d="M22 16h12a16 16 0 0 1 0 32H22z" fill="none" stroke="currentColor" strokeWidth="7" strokeLinejoin="round" /><circle cx="47" cy="17" r="6" fill="var(--gold)" /></svg></span>
          <span className="logo-text">{BRAND}</span>
        </Link>
        <nav className="top-nav">
          <NavLink to="/s">{t('search')}</NavLink>
          <NavLink to="/akcije">{t('deals')}</NavLink>
        </nav>
        <div className="top-right">
          <LangSwitch />
          <Link to="/korpa" className="icon-btn basket-btn" aria-label={t('basket')}>
            <IconShoppingBag size={21} stroke={1.7} />
            {n > 0 && <span className="dot">{n}</span>}
          </Link>
        </div>
      </div>
    </header>
  )
}

function TabBar() {
  const t = useT()
  const n = useBasket().length
  return (
    <nav className="tabbar" aria-label="main">
      <NavLink to="/" end><IconHome2 size={22} stroke={1.7} /><span>{t('home')}</span></NavLink>
      <NavLink to="/s"><IconSearch size={22} stroke={1.7} /><span>{t('search')}</span></NavLink>
      <NavLink to="/akcije"><IconDiscount2 size={22} stroke={1.7} /><span>{t('deals')}</span></NavLink>
      <NavLink to="/korpa" className="tab-basket"><IconShoppingBag size={22} stroke={1.7} />{n > 0 && <i className="dot">{n}</i>}<span>{t('basket')}</span></NavLink>
    </nav>
  )
}

function Footer() {
  const t = useT()
  return (
    <footer className="foot">
      <p>{t('disclaimer')}</p>
      <p className="muted">© {new Date().getFullYear()} {BRAND}</p>
    </footer>
  )
}

// the admin area has no shopper footer and tab bar
function Chrome() {
  const { pathname } = useLocation()
  if (pathname.startsWith('/admin')) return null
  return <><Footer /><TabBar /></>
}

export default function App() {
  useLang()
  return (
    <BrowserRouter>
      <ScrollTop />
      <Header />
      <Routed />
      <Chrome />
    </BrowserRouter>
  )
}
