import { IconDeviceMobile, IconPlus, IconShare2, IconX } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Logo from "./Logo";
import { useSwipeDown } from "./useSwipeDown";

/** "Snizz as an app": Android/Chrome gets the real install prompt, iPhone gets a two-step how-to. */

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: Prompt | null = null;
const subs = new Set<() => void>();
if (typeof window !== "undefined")
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as Prompt;
    subs.forEach((f) => f());
  });

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

export function canInstall() {
  return !isStandalone() && (!!deferred || isIOS());
}

export function useInstall() {
  const [, force] = useState(0);
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  }, []);
  const install = async () => {
    if (deferred) {
      await deferred.prompt();
      deferred = null;
      force((n) => n + 1);
    } else setSheet(true);
  };
  return { can: canInstall(), install, sheet: sheet ? <IosSheet onClose={() => setSheet(false)} /> : null };
}

function IosSheet({ onClose }: { onClose: () => void }) {
  const [out, setOut] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = () => {
    setOut(true);
    setTimeout(onClose, 200);
  };
  useSwipeDown(ref, close);
  return createPortal(
    <div className={"zsheet-wrap" + (out ? " out" : "")} onClick={close}>
      <div ref={ref} className="zsheet ins" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Dodaj Snizz na početni ekran">
        <div className="grab" />
        <div className="ins-app">
          <span className="ins-ic">
            <Logo mark />
          </span>
          <div>
            <b>Snizz na početnom ekranu</b>
            <small>Otvara se kao aplikacija, bez adrese i dugmića pregledača</small>
          </div>
        </div>
        <ol className="ins-steps">
          <li>
            <i>1</i>
            <span>
              Dodirni <b className="ins-key"><IconShare2 size={17} /> Podeli</b> u donjoj traci Safarija
            </span>
          </li>
          <li>
            <i>2</i>
            <span>
              Izaberi <b className="ins-key"><IconPlus size={17} /> Dodaj na početni ekran</b>
            </span>
          </li>
          <li>
            <i>3</i>
            <span>
              Dodirni <b>Dodaj</b> — gotovo
            </span>
          </li>
        </ol>
        <button className="primary big" onClick={close}>
          Važi
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** One gentle card in the feed from the third day on; never again after "x" or after installing. */
export function InstallCard() {
  const { can, install, sheet } = useInstall();
  const [gone, setGone] = useState(() => {
    try {
      return localStorage.getItem("ulov.inst") === "x" || Number(localStorage.getItem("ulov.days") || "0") < 3;
    } catch {
      return true;
    }
  });
  if (gone || !can) return sheet;
  const hide = () => {
    try {
      localStorage.setItem("ulov.inst", "x");
    } catch {
      /* ignore */
    }
    setGone(true);
  };
  return (
    <div className="inst-card">
      <span className="ins-ic sm">
        <Logo mark />
      </span>
      <div className="inst-t">
        <b>Snizz na telefonu</b>
        <small>Kao aplikacija — jedan dodir</small>
      </div>
      <button className="primary inst-go" onClick={install}>
        <IconDeviceMobile size={17} /> Dodaj
      </button>
      <button className="inst-x" onClick={hide} aria-label="Zatvori">
        <IconX size={17} />
      </button>
      {sheet}
    </div>
  );
}
