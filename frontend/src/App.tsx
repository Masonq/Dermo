import {
  IconCards,
  IconFlame,
  IconHanger,
  IconHeart,
} from "@tabler/icons-react";
import {
  Suspense,
  lazy,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from "react-router-dom";
import { lastOpened, saveY, snap } from "./nav";
import { api, type Meta } from "./api";
import Logo from "./components/Logo";
import Feed from "./pages/Feed";
import Onboarding from "./pages/Onboarding";
import ProfileSheet from "./components/ProfileSheet";
import { useSwipeDown } from "./components/useSwipeDown";
import { loadProduct } from "./prefetch";

// pages load when first opened: the feed comes up faster, admin never reaches visitors' phones
const Admin = lazy(() => import("./pages/Admin"));
const Favorites = lazy(() => import("./pages/Favorites"));
const Outfit = lazy(() => import("./pages/Outfit"));
const Product = lazy(loadProduct);
const Swipe = lazy(() => import("./pages/Swipe"));
const Info = lazy(() => import("./pages/Info"));
import Tour from "./components/Tour";
import { profileLabel, useFavs, useProfile } from "./state";
import { visitOncePerDay } from "./track";

const MetaCtx = createContext<Meta | null>(null);
export const useMeta = () => useContext(MetaCtx);

export default function App() {
  const profile = useProfile();
  const favs = useFavs();
  const [meta, setMeta] = useState<Meta | null>(null);
  const loc = useLocation();

  useEffect(() => {
    api
      .meta()
      .then(setMeta)
      .catch(() => {});
    visitOncePerDay();
  }, []);
  const [sizes, setSizes] = useState(false);
  // the page slides in when you go somewhere, not when the site first opens
  const moved = useRef(false);
  const firstPath = useRef(loc.pathname);
  if (loc.pathname !== firstPath.current) moved.current = true;
  const navType = useNavigationType();
  // remember the scroll position of every history entry
  const curKey = useRef(loc.key);
  useLayoutEffect(() => {
    curKey.current = loc.key;
  }, [loc.key]);
  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => saveY(curKey.current, window.scrollY));
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  // new page → top; "back" → exactly where you were, pointing at the item you opened
  useEffect(() => {
    setSizes(false);
    if (navType === "REPLACE") return;
    const s = navType === "POP" ? snap(loc.key) : null;
    if (!s) {
      window.scrollTo({ top: 0 });
      return;
    }
    let tries = 0;
    let t: ReturnType<typeof setTimeout>;
    const go = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (max >= s.y - 2 || tries++ > 40) {
        window.scrollTo(0, Math.min(s.y, Math.max(0, max)));
        const id = lastOpened();
        const el = id
          ? document.querySelector<HTMLElement>(`.card[data-pid="${id}"]`)
          : null;
        if (el) {
          const r = el.getBoundingClientRect();
          if (r.bottom < 80 || r.top > window.innerHeight - 80)
            el.scrollIntoView({ block: "center" });
          el.classList.add("was");
          setTimeout(() => el.classList.remove("was"), 1600);
        }
        return;
      }
      t = setTimeout(go, 50);
    };
    go();
    return () => clearTimeout(t);
  }, [loc.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const isAdmin = loc.pathname.startsWith("/admin");
  useEffect(() => {
    document.documentElement.classList.toggle("light", isAdmin);
  }, [isAdmin]);

  if (isAdmin)
    return (
      <Suspense fallback={null}>
        <Admin />
      </Suspense>
    );
  const full = loc.pathname === "/autfit" || loc.pathname === "/swipe";
  const pdp = loc.pathname.startsWith("/p/");
  const infoPage = ["/o-nama", "/privatnost", "/kontakt"].includes(loc.pathname);
  if (!profile && !loc.pathname.startsWith("/p/") && !infoPage)
    return (
      <MetaCtx.Provider value={meta}>
        <Onboarding />
      </MetaCtx.Provider>
    );

  return (
    <MetaCtx.Provider value={meta}>
      <header className="top">
        <div className="top-in">
          <Link to="/" className="brand" aria-label="Snizz — početna">
            <Logo />
          </Link>
          <nav className="top-nav">
            <NavLink to="/" end>
              Ponude
            </NavLink>
            <NavLink to="/swipe" data-tour="swipe">Swipe</NavLink>
            <NavLink to="/autfit" data-tour="autfit">Složi autfit</NavLink>
            <NavLink to="/poslednje">Poslednji komadi</NavLink>
            <NavLink to="/omiljeno" data-tour="fav">
              Omiljeno
              {favs.length > 0 && <span className="count">{favs.length}</span>}
            </NavLink>
          </nav>
          {profile && (
            <button
              className="me"
              data-tour="me"
              title="Moje veličine"
              onClick={() => setSizes(true)}
            >
              <span className="me-g">
                {profile.g === "w" ? "Žene" : "Muškarci"}
              </span>
              <span className="me-s">
                {profileLabel(profile) || "Veličine"}
              </span>
            </button>
          )}
        </div>
      </header>
      <main className={"page" + (full ? " full" : "")}>
        <div key={loc.pathname} className={"route" + (moved.current ? " anim" : "")}>
<Suspense fallback={<div className="route-wait" />}>
<Routes>
          <Route path="/" element={<Feed shelf="" />} />
          <Route path="/zene" element={<Feed shelf="" />} />
          <Route path="/muskarci" element={<Feed shelf="" />} />
          <Route path="/poslednje" element={<Feed shelf="last" />} />
          <Route path="/omiljeno" element={<Favorites />} />
          <Route path="/swipe" element={<Swipe />} />
          <Route path="/autfit" element={<Outfit />} />
          <Route path="/profil" element={<div className="pf-page"><ProfileSheet /></div>} />
          <Route path="/p/:id" element={<Product />} />
          <Route path="/o-nama" element={<Info page="about" />} />
          <Route path="/privatnost" element={<Info page="privacy" />} />
          <Route path="/kontakt" element={<Info page="contact" />} />
          <Route path="*" element={<Feed shelf="" />} />
        </Routes>
</Suspense>
</div>
      </main>
      {!full && (
        <footer className="foot">
          <Logo small />
          <p>
            Snizz skuplja popuste iz online prodavnica u Srbiji i proverava da li
            je cena zaista pala. Kupovina se obavlja na sajtu prodavnice.
          </p>
          {meta?.updated && (
            <p className="muted">
              Cene ažurirane: {new Date(meta.updated).toLocaleString("sr-RS")}
            </p>
          )}
          <nav className="foot-links">
            <Link to="/o-nama">O nama</Link>
            <Link to="/privatnost">Privatnost</Link>
            <Link to="/kontakt">Kontakt</Link>
          </nav>
        </footer>
      )}
      <nav className={"tabbar" + (pdp ? " hide-m" : "")}>
        <NavLink to="/" end>
          <IconFlame size={23} stroke={1.8} />
          <span>Ponude</span>
        </NavLink>
        <NavLink to="/swipe" data-tour="swipe">
          <IconCards size={23} stroke={1.8} />
          <span>Swipe</span>
        </NavLink>
        <NavLink to="/autfit" data-tour="autfit">
          <IconHanger size={23} stroke={1.8} />
          <span>Autfit</span>
        </NavLink>
        <NavLink to="/omiljeno" data-tour="fav">
          <span className="tab-ic">
            <IconHeart size={23} stroke={1.8} />
            {favs.length > 0 && (
              <i className="dot">{favs.length > 99 ? "99" : favs.length}</i>
            )}
          </span>
          <span>Omiljeno</span>
        </NavLink>
      </nav>
      <Tour />
      {sizes &&
        createPortal(
          <SizesSheet onClose={() => setSizes(false)} />,
          document.body,
        )}
    </MetaCtx.Provider>
  );
}

function SizesSheet({ onClose }: { onClose: () => void }) {
  const [out, setOut] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  useSwipeDown(sheet, onClose);
  const close = () => {
    setOut(true);
    setTimeout(onClose, 200);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = "";
    };
  });
  return (
    <div className={"zsheet-wrap" + (out ? " out" : "")} onClick={close}>
      <div
        ref={sheet}
        className="zsheet tall"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Tvoj profil"
      >
        <div className="grab" />
        <ProfileSheet onDone={close} />
      </div>
    </div>
  );
}
