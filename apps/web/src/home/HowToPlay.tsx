import { useEffect, useRef, useState, type ReactNode } from "react";
import { Race, type ArtName, type HelpFacts } from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { racePortrait } from "../ui/RaceArt.tsx";
import { count } from "../lib/names.ts";
import type { Session } from "../lib/session.ts";

// How to play, as cards to swipe: one idea per
// card, a big picture and two sentences, Back and Next, and the last card
// starts a match against bots. Its numbers come from the server's rules
// (GET /help), so the cards always say what the rules do; until they
// arrive, the cards say it without numbers.

interface Card {
  title: string;
  text: ReactNode;
  /** The picture: the race to riches, some of the game's drawings, or race portraits. */
  photo?: string;
  art?: ArtName[];
  races?: Race[];
}

/** Milli-gems as gems. */
const gems = (mg: number) => count(Math.floor(mg / 1000));
const minutes = (facts: HelpFacts | null) =>
  facts ? `${facts.lengths.map((length) => length / 60).join(" or ")} minutes` : "a few minutes";
function times(n: number): string {
  if (n === 1) return "Once";
  if (n === 2) return "Twice";
  return `${n} times`;
}
const list = (xs: Array<number | string>) =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : String(xs[0] ?? "");
/** The buildings' prices in each length: "In a 3-minute match they cost 24, 160 and 1,200 gems; in 5 minutes, 60, 400 and 3,000". */
const prices = (facts: HelpFacts) =>
  facts.lengths
    .map((length, li) => {
      const costs = list([1, 2, 3].map((i) => gems(facts.buildings[i]?.costs[li] ?? 0)));
      return li === 0
        ? `In a ${length / 60}-minute match they cost ${costs} gems`
        : `in ${length / 60} minutes, ${costs}`;
    })
    .join("; ");

function cardsOf(facts: HelpFacts | null): Card[] {
  const building = (i: number) => facts?.buildings[i];
  return [
    {
      title: "Race to riches",
      photo: "/art/home-race.webp",
      text: (
        <>
          Four cave creatures race for gems. In <b>{minutes(facts)}</b>, end up holding the most.
        </>
      ),
    },
    {
      title: "Hold the most gems",
      art: ["strongbox"],
      text: (
        <>
          When time runs out, <b>the player holding the most gems wins</b>. Gems you spend leave your score: every
          building, hero and attack must pay for itself before the end.
        </>
      ),
    },
    {
      title: "Tap the crystal",
      art: ["gem"],
      text: (
        <>
          Tap the big crystal of your island to <b>mine gems by hand</b>
          {facts ? `, up to ${facts.tapsPerSecond} taps a second` : ""}. A better Pickaxe makes each tap worth more.
        </>
      ),
    },
    {
      title: "Build, and let them dig",
      art: ["prospector", "mine-shaft", "crystal-forge"],
      text:
        facts && building(1) && building(2) && building(3) ? (
          <>
            Buildings <b>mine every second</b>, even when you don't tap: a Prospector mines {gems(building(1)!.rate)} a
            second, a Mine Shaft {gems(building(2)!.rate)}, a Crystal Forge {gems(building(3)!.rate)}. {prices(facts)}.
            At <b>{list(facts.milestones)}</b> of a kind, they mine twice as much.
          </>
        ) : (
          <>
            Buildings <b>mine every second</b>, even when you don't tap. The more of a kind you have, the more each one
            mines.
          </>
        ),
    },
    {
      title: "Hire heroes",
      art: ["hero-foreman", "hero-rat-tamer", "hero-sentinel"],
      text: (
        <>
          Hire up to <b>{facts ? facts.maxHeroes : "a few"} heroes</b>. Each one helps all the time, and has{" "}
          <b>a power you fire</b>; then it rests. Level them up to make both stronger.
        </>
      ),
    },
    {
      title: "Send trouble their way",
      art: ["rats", "raid", "cave-in"],
      text: (
        <>
          <b>Rats</b> eat their mining, a <b>raid</b>'s thieves grab gems and run for the bridge, a <b>cave-in</b> stops
          their best building, a <b>trap</b> slows them down. Everyone sees an attack coming down the tunnel.
        </>
      ),
    },
    {
      title: "Tap the intruders",
      art: ["ferret", "strongbox", "dwarf-warden"],
      text: (
        <>
          When an attack lands, intruders walk into your mine: <b>tap them to chase them out</b>. A tap on an intruder
          doesn't mine. A Strongbox keeps gems safe from thieves; a Guard post taps for you.
        </>
      ),
    },
    {
      title: "Beat the troll",
      art: ["troll"],
      text: (
        <>
          {facts ? times(facts.trollsPerMatch) : "Now and then"} a match, <b>a troll blocks the tunnel</b>. Everyone
          hits it: knocked out, it drops a chest shared by hits; if it survives, it takes gems from whoever hit it
          least.
        </>
      ),
    },
    {
      title: "Pick your race",
      races: [Race.Gnome, Race.Goblin, Race.Dwarf, Race.Sprite],
      text: (
        <>
          <b>Crystal Growers</b> build, <b>Gem Slimes</b> attack, <b>Rock Golems</b> defend, <b>Spark Wisps</b> tap.
          Your race stays secret until the match is full.
        </>
      ),
    },
    {
      title: "Play as a team",
      races: [Race.Goblin, Race.Dwarf],
      text: (
        <>
          In 2 vs 2, <b>your team's gems add up</b>. Send gems to your teammate; the other team can intercept the convoy
          on its way.
        </>
      ),
    },
  ];
}

export function HowToPlay({
  session,
  onClose,
  onPlay,
}: {
  session: Session;
  onClose: () => void /** Starts a match against bots. */;
  onPlay: () => void;
}) {
  const [facts, setFacts] = useState<HelpFacts | null>(null);
  const [at, setAt] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => {
    session.server
      .help()
      .then(setFacts)
      .catch(() => undefined); // without them, the cards say it without numbers
  }, [session]);
  const cards = cardsOf(facts);
  const last = cards.length - 1;
  const go = (k: number) => {
    const t = track.current;
    if (t) t.scrollTo({ left: Math.max(0, Math.min(last, k)) * t.clientWidth, behavior: "smooth" });
  };
  // The keyboard: arrows to move, Escape to leave.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(at + 1);
      else if (e.key === "ArrowLeft") go(at - 1);
      else if (e.key === "Escape") onClose();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  return (
    <div className="howto" role="dialog" aria-label="How to play">
      <header className="mcard-bar howto-bar">
        <button type="button" className="mcard-back" onClick={onClose} aria-label="Back">
          ‹
        </button>
        <h1>How to play</h1>
        {at < last && (
          <button type="button" className="howto-skip" onClick={() => go(last)}>
            Skip
          </button>
        )}
      </header>
      <div
        className="howto-track"
        ref={track}
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
      >
        {cards.map((card, i) => (
          <section
            key={card.title}
            className="howto-card"
            aria-roledescription="card"
            aria-label={`${i + 1} of ${cards.length}: ${card.title}`}
          >
            <div className={`howto-pic ${card.photo ? "photo" : ""}`}>
              {i > 0 && (
                <span className="howto-num">
                  {i}/{last}
                </span>
              )}
              {card.photo && (
                <img
                  src={card.photo}
                  width={1376}
                  height={768}
                  alt="Cave creatures race up a slope of gems toward a giant crystal"
                />
              )}
              {card.art && (
                <span className={`howto-art ${card.art.length === 1 ? "solo" : ""}`}>
                  {card.art.map((name) => (
                    <Art key={name} name={name} size={card.art!.length === 1 ? 180 : 96} />
                  ))}
                </span>
              )}
              {card.races && (
                <span className="howto-art races">
                  {card.races.map((race) => (
                    <img key={race} className="race-art" src={racePortrait[race]} width={112} height={112} alt="" />
                  ))}
                </span>
              )}
            </div>
            <div className="howto-text">
              <h2>{card.title}</h2>
              <p>{card.text}</p>
            </div>
          </section>
        ))}
      </div>
      <footer className="howto-foot">
        <div className="howto-dots" aria-hidden="true">
          {cards.map((card, i) => (
            <span key={card.title} className={i === at ? "on" : ""} />
          ))}
        </div>
        <div className="howto-buttons">
          <button type="button" className="howto-back" disabled={at === 0} onClick={() => go(at - 1)}>
            Back
          </button>
          {at < last ? (
            <button type="button" className="howto-next" onClick={() => go(at + 1)}>
              Next
            </button>
          ) : (
            <button type="button" className="howto-next" onClick={onPlay}>
              Play a match vs bots
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
