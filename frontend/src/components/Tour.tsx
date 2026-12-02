import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Logo from "./Logo";
import { useLocation, useNavigate } from "react-router-dom";
import {
  IconCards,
  IconFlame,
  IconHanger,
  IconHeart,
  IconHeartFilled,
} from "@tabler/icons-react";

/** Short first-visit guide: a spotlight glides over the real interface and explains what to tap. */

const KEY = "ulov.tour";
export const startTour = () => window.dispatchEvent(new Event("ulov:tour"));

type Step = {
  t?: string; // data-tour target; none = centered card
  sel?: string; // custom selector
  title: string;
  text?: string;
  lines?: string[];
  pad?: number;
};

const STEPS: Step[] = [
  { title: "Kako radi Snizz", text: "Popusti iz svih prodavnica, samo u tvojoj veličini. Pokazaćemo ti sve za 30 sekundi." },
  {
    t: "modes",
    title: "Dve lente",
    lines: ["Za tebe — najbolji popusti, uči šta voliš dok listaš", "Sve ponude — svi popusti, najnoviji prvi"],
  },
  {
    sel: ".stream .card[data-pid]",
    title: "Kartica",
    lines: ["Dodir — otvori stvar", "Dva dodira — sačuvaj", "Drži — brzi pogled"],
    pad: 6,
  },
  { t: "swipe", title: "Swipe", text: "Desno — sviđa mi se, levo — ne. Odbijene stvari nestaju iz ponuda, a lenta Za tebe postaje tačnija." },
  { t: "autfit", title: "Autfit", text: "Izaberi stil, sezonu i budžet — složimo ceo look od stvari na popustu. Svaku stvar možeš da zameniš." },
  { t: "fav", title: "Omiljeno", text: "Sve sačuvano je ovde. Odmah vidiš šta je dodatno pojeftinilo." },
  { t: "me", title: "Tvoje veličine", text: "Pol i veličine menjaš ovde, kad hoćeš. Tu je i ovaj vodič, ako zatreba." },
  { title: "Spremno!", text: "Srećan šoping." },
];

const visible = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
};
const find = (s: Step) => {
  const q = s.sel ?? `[data-tour="${s.t}"]`;
  return [...document.querySelectorAll(q)].find(visible) as HTMLElement | undefined;
};

type Box = { x: number; y: number; w: number; h: number; r: number };

export default function Tour() {
  const loc = useLocation();
  const nav = useNavigate();
  const [on, setOn] = useState(false);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [out, setOut] = useState(false);
  const [phase, setPhase] = useState(0);
  const tip = useRef<HTMLDivElement>(null);
  const [tipH, setTipH] = useState(160);

  // first visit: start once the feed has cards
  useEffect(() => {
    let tries = 0;
    let stored: string | null = "1";
    try {
      stored = localStorage.getItem(KEY);
    } catch {
      /* private mode */
    }
    if (stored || on || loc.pathname !== "/") return;
    const t = setInterval(() => {
      if (document.querySelector(".stream .card[data-pid]") || ++tries > 30) {
        clearInterval(t);
        if (tries <= 30) setTimeout(() => begin(), 700);
      }
    }, 300);
    return () => clearInterval(t);
  }, [loc.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const begin = useCallback(() => {
    window.scrollTo({ top: 0 });
    setI(0);
    setOut(false);
    setBox(null);
    setOn(true);
  }, []);

  useEffect(() => {
    const h = () => {
      if (loc.pathname !== "/") nav("/");
      setTimeout(begin, 450);
    };
    window.addEventListener("ulov:tour", h);
    return () => window.removeEventListener("ulov:tour", h);
  }, [loc.pathname, nav, begin]);

  const step = STEPS[i];
  const measure = useCallback(() => {
    if (!on) return;
    const el = step.t || step.sel ? find(step) : undefined;
    if (!el) return setBox(null);
    const r = el.getBoundingClientRect();
    const p = step.pad ?? 8;
    const cs = getComputedStyle(el);
    const rad = parseFloat(cs.borderTopLeftRadius) || 14;
    setBox({ x: r.left - p, y: r.top - p, w: r.width + p * 2, h: r.height + p * 2, r: rad + p });
  }, [on, step]);

  useLayoutEffect(() => {
    if (!on) return;
    const el = step.t || step.sel ? find(step) : undefined;
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 70 || r.bottom > innerHeight - 20) {
        el.scrollIntoView({ block: "center" });
      }
    }
    measure();
    if (tip.current) setTipH(tip.current.offsetHeight);
  }, [on, i]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!on) return;
    const h = () => measure();
    addEventListener("resize", h);
    addEventListener("scroll", h, { passive: true });
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "ArrowRight" || e.key === "Enter") next();
      if (e.key === "ArrowLeft") setI((v) => Math.max(0, v - 1));
    };
    addEventListener("keydown", k);
    return () => {
      removeEventListener("resize", h);
      removeEventListener("scroll", h);
      removeEventListener("keydown", k);
    };
  });

  // gesture demo on the card step
  useEffect(() => {
    if (!on || i !== 2) return;
    setPhase(0);
    const t = setInterval(() => setPhase((p) => (p + 1) % 3), 1900);
    return () => clearInterval(t);
  }, [on, i]);

  useLayoutEffect(() => {
    if (tip.current) setTipH(tip.current.offsetHeight);
  }, [phase, box]);

  const finish = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* ignore */
    }
    setOut(true);
    setTimeout(() => setOn(false), 320);
  };
  const next = () => (i >= STEPS.length - 1 ? finish() : setI(i + 1));

  if (!on) return null;
  const vw = innerWidth;
  const vh = innerHeight;
  const centered = !box;
  const tipW = Math.min(340, vw - 24);
  // place the tip below the target, or above if there's no room
  let tx = 0,
    ty = 0,
    above = false,
    ax = tipW / 2;
  if (box) {
    const cx = box.x + box.w / 2;
    tx = Math.min(Math.max(12, cx - tipW / 2), vw - tipW - 12);
    above = box.y + box.h + tipH + 24 > vh && box.y - tipH - 24 > 0;
    ty = above ? box.y - tipH - 16 : Math.min(box.y + box.h + 16, vh - tipH - 12);
    ax = Math.min(Math.max(22, cx - tx), tipW - 22);
  }
  const hole = box ?? { x: vw / 2, y: vh / 2, w: 0, h: 0, r: 999 };
  const last = i === STEPS.length - 1;

  return createPortal(
    <div
      className={"tour" + (out ? " out" : "") + (centered ? " c" : "")}
      onClick={next}
      role="dialog"
      aria-label="Vodič kroz Snizz"
    >
      <div className="tour-veil" />
      <div
        className="tour-hole"
        style={{
          transform: `translate(${hole.x}px, ${hole.y}px)`,
          width: hole.w,
          height: hole.h,
          borderRadius: hole.r,
        }}
      >
        {box && <i className="tour-ring" key={i} />}
        {i === 2 && box && (
          <span className={"tour-finger ph" + phase} key={"f" + phase}>
            <b className="tour-dot" />
            {phase === 1 && <IconHeartFilled className="tour-heart" size={44} />}
            {phase === 2 && <svg className="tour-hold" viewBox="0 0 44 44"><circle cx="22" cy="22" r="19" /></svg>}
          </span>
        )}
      </div>

      {centered ? (
        <div className="tour-center" key={i} onClick={(e) => e.stopPropagation()}>
          {i === 0 ? (
            <div className="tour-orbit">
              <span style={{ ["--k" as string]: 0 }}><IconFlame size={24} /></span>
              <span style={{ ["--k" as string]: 1 }}><IconCards size={24} /></span>
              <span style={{ ["--k" as string]: 2 }}><IconHanger size={24} /></span>
              <span style={{ ["--k" as string]: 3 }}><IconHeart size={24} /></span>
              <b className="tour-logo"><Logo /></b>
            </div>
          ) : (
            <div className="tour-burst">
              {Array.from({ length: 14 }, (_, k) => (
                <i key={k} style={{ ["--k" as string]: k }} />
              ))}
              <IconHeartFilled size={46} />
            </div>
          )}
          <h3>{step.title}</h3>
          <p>{step.text}</p>
          <div className="tour-act">
            {i === 0 && (
              <button className="ghost" onClick={finish}>
                Preskoči
              </button>
            )}
            <button className="primary" onClick={i === 0 ? () => setI(1) : finish}>
              {i === 0 ? "Pokaži mi" : "Kreni"}
            </button>
          </div>
        </div>
      ) : (
        <div
          ref={tip}
          className={"tour-tip" + (above ? " up" : "")}
          style={{ width: tipW, transform: `translate(${tx}px, ${ty}px)`, ["--ax" as string]: ax + "px" }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="tour-in" key={i}>
            <div className="tour-top">
              <h4>{step.title}</h4>
              <span className="tour-n">
                {i}/{STEPS.length - 2}
              </span>
            </div>
            {step.text && <p>{step.text}</p>}
            {step.lines && (
              <ul>
                {step.lines.map((l, k) => (
                  <li key={k} className={i === 2 && k === phase ? "on" : ""} style={{ ["--k" as string]: k }}>
                    {l}
                  </li>
                ))}
              </ul>
            )}
            <div className="tour-foot">
              <div className="tour-dots">
                {STEPS.slice(1, -1).map((_, k) => (
                  <i key={k} className={k + 1 === i ? "on" : k + 1 < i ? "done" : ""} />
                ))}
              </div>
              <button className="tour-skip" onClick={finish}>
                Preskoči
              </button>
              <button className="primary tour-next" onClick={next}>
                {last ? "Kreni" : "Dalje"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
