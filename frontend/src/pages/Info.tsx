import { IconCheck, IconSend } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { visitor } from "../track";

type Page = "about" | "privacy" | "contact";
const TITLES: Record<Page, string> = { about: "O nama", privacy: "Privatnost", contact: "Kontakt" };

/** O nama / Privatnost / Kontakt — short, plain, in the site's voice. */
export default function Info({ page }: { page: Page }) {
  useEffect(() => {
    document.title = `${TITLES[page]} — Snizz`;
    window.scrollTo(0, 0);
  }, [page]);
  return (
    <div className="info">
      <nav className="info-tabs">
        {(Object.keys(TITLES) as Page[]).map((k) => (
          <Link key={k} to={k === "about" ? "/o-nama" : k === "privacy" ? "/privatnost" : "/kontakt"} className={k === page ? "on" : ""}>
            {TITLES[k]}
          </Link>
        ))}
      </nav>
      {page === "about" && <About />}
      {page === "privacy" && <Privacy />}
      {page === "contact" && <Contact />}
    </div>
  );
}

function About() {
  return (
    <article className="info-body">
      <h1>
        Svi popusti.
        <br />
        <em>Samo u tvojoj veličini.</em>
      </h1>
      <p className="lead">
        Snizz skuplja odeću i obuću na popustu iz online prodavnica u Srbiji i pokazuje samo ono što još ima u tvojoj veličini — da ne
        listaš stvari kojih odavno nema u M ili 43.
      </p>
      <h2>Kako radi</h2>
      <ul>
        <li>
          <b>Dva puta dnevno</b> proveravamo cene i veličine u prodavnicama: Zara, Reserved, Cropp, Mohito, Sinsay, House, Buzz i Sport
          Vision.
        </li>
        <li>
          <b>Proveravamo da li je popust pravi.</b> Pratimo cenu svake stvari i poredimo je sa najnižom cenom iz poslednjih 30 dana. Ako
          je „stara“ cena bila naduvana, to ti kažemo.
        </li>
        <li>
          <b>Pokazujemo gde je ima uživo</b> — u kojoj radnji u tvom gradu je tvoja veličina, kad prodavnica to objavljuje.
        </li>
        <li>
          <b>Kupuješ na sajtu prodavnice.</b> Snizz ne prodaje ništa, ne naplaćuje ništa i ne traži registraciju.
        </li>
      </ul>
      <h2>Ko smo</h2>
      <p>
        Snizz je nezavisan projekat. Nismo povezani ni sa jednom prodavnicom — nazivi i fotografije pripadaju njima, a cene i dostupnost
        uvek proveri na njihovom sajtu pre kupovine.
      </p>
      <p>
        Imaš ideju, našao si grešku ili želiš da tvoja prodavnica bude na Snizz-u? <Link to="/kontakt">Piši nam</Link>.
      </p>
    </article>
  );
}

function Privacy() {
  return (
    <article className="info-body">
      <h1>Privatnost</h1>
      <p className="lead">Kratko: ne znamo ko si, i ne treba nam. Nema naloga, nema imena, nema emaila.</p>
      <h2>Šta se čuva u tvom telefonu</h2>
      <ul>
        <li>Tvoj pol i veličine, sačuvane stvari i stvari koje si preskočio u Swipe-u.</li>
        <li>Nasumičan anonimni broj (ID) i istoimeni kolačić, da bi lenta „Za tebe“ znala šta ti se sviđa.</li>
        <li>Sve to možeš da obrišeš: Veličine → „Počni preporuke ispočetka“, ili brisanjem podataka sajta u pregledaču.</li>
      </ul>
      <h2>Šta vidimo na serveru</h2>
      <ul>
        <li>
          Anonimne radnje vezane za taj ID: koje stvari si otvorio, sačuvao, preskočio ili kliknuo ka prodavnici, i odakle si došao na
          sajt (npr. Instagram ili link sa oznakom kampanje). Koristimo ih samo za preporuke i opštu statistiku.
        </li>
        <li>Ove podatke čuvamo najviše 12 meseci, zatim se brišu automatski.</li>
        <li>Ne prodajemo ih i ne delimo ni sa kim. Nemamo reklamne kolačiće ni piksele društvenih mreža.</li>
      </ul>
      <h2>Lokacija</h2>
      <p>
        Dugme „Najbliže meni“ traži lokaciju samo kad ga pritisneš. Razdaljina do radnji se računa u tvom telefonu — lokacija se ne šalje
        nama i ne čuva se.
      </p>
      <h2>Prodavnice</h2>
      <p>
        Fotografije stvari se učitavaju sa servera prodavnica, a kad odeš na njihov sajt, važe njihova pravila privatnosti. Da bismo
        pokazali stanje u radnjama, pitamo prodavnicu za tu stvar i veličinu — bez ikakvih podataka o tebi.
      </p>
      <h2>Kontakt</h2>
      <p>
        Pitanja ili zahtev za brisanje podataka pošalji preko stranice <Link to="/kontakt">Kontakt</Link>. Tvoj anonimni ID je{" "}
        <code>{visitor}</code> — navedi ga ako želiš da obrišemo i podatke na serveru.
      </p>
      <p className="muted">Poslednja izmena: decembar 2026.</p>
    </article>
  );
}

function Contact() {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [text, setText] = useState("");
  const [state, setState] = useState<"" | "busy" | "ok" | string>("");
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 3) return setState("Napiši poruku");
    setState("busy");
    try {
      const r = await fetch("/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, contact, text, v: visitor }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.detail || "Greška");
      setState("ok");
    } catch (err) {
      setState(err instanceof Error ? err.message : "Greška — pokušaj ponovo");
    }
  };
  if (state === "ok")
    return (
      <article className="info-body sent">
        <span className="sent-ic">
          <IconCheck size={30} />
        </span>
        <h1>Hvala!</h1>
        <p className="lead">Poruka je stigla. Ako si ostavio kontakt, javljamo se uskoro.</p>
        <Link to="/" className="primary">
          Nazad na popuste
        </Link>
      </article>
    );
  return (
    <article className="info-body">
      <h1>Piši nam</h1>
      <p className="lead">Greška na sajtu, ideja, saradnja ili prodavnica koju želiš da dodamo — čitamo sve.</p>
      <form className="cform" onSubmit={send}>
        <label>
          <span>Ime</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" placeholder="Nije obavezno" />
        </label>
        <label>
          <span>Email, Telegram ili Instagram za odgovor</span>
          <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} placeholder="Nije obavezno" />
        </label>
        <label>
          <span>Poruka</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} rows={6} placeholder="Šta želiš da nam kažeš?" />
        </label>
        {state && state !== "busy" && <p className="cerr">{state}</p>}
        <button className="primary big" disabled={state === "busy"}>
          <IconSend size={19} /> {state === "busy" ? "Šaljemo…" : "Pošalji"}
        </button>
      </form>
    </article>
  );
}
