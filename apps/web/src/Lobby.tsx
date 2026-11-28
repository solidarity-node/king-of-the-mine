import { useState } from "react";
import { Format, Length, Race, raceArt, type ArtName, type PlayerMatch, type Status } from "@clickerwars/core";
import { Art } from "./Art.tsx";
import { CaveScene } from "./CaveScene.tsx";
import { ChampionScene } from "./ChampionScene.tsx";
import { usePending, usePolling, useNow } from "./hooks.ts";
import { GemLogo } from "./Logo.tsx";
import { formatName, lengthName, races, seconds } from "./names.ts";
import { fillWithBots, type Session } from "./session.ts";

// The home page (option C of the mockups, public/mockups/home.html): the
// cave of the match already. In the middle, your miner stands on a hoard of
// gems (ChampionScene, option 1 of public/mockups/home-art.html); the arrows
// on its sides pick the race. Below: "Play vs bots", the length as gems of
// three sizes, and the format. The dock opens the rest: a match for a
// friend, the open matches to join, your matches, and how to play.

type Sheet = "create" | "join" | "mine" | "help";

const lengths = [Length.Short, Length.Medium, Length.Long];
const gemSizes = [22, 32, 44];

const statusText: Record<Status, string> = {
  lobby: "waiting for players",
  reveal: "revealing races",
  starting: "about to start",
  running: "running",
  ended: "counting the gems",
  settled: "finished",
  cancelled: "closed",
};

const unfinished = (m: PlayerMatch) => m.status !== "settled" && m.status !== "cancelled";

export function Lobby({ session, onOpen }: { session: Session; onOpen: (id: number) => void }) {
  const { client, reader } = session;
  const [format, setFormat] = useState(Format.Duel);
  const [length, setLength] = useState(Length.Short);
  const [race, setRace] = useState(Race.Gnome);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = usePending(client.queue);
  const busy = pending.length > 0;
  const now = useNow(1);

  const open = usePolling(() => reader.openMatches(), 3000, [reader]);
  const mine = usePolling(
    async () => {
      const id = await reader.playerIdOf(session.address);
      return id === null ? [] : reader.playerMatches(id);
    },
    5000,
    [reader, session.address],
  );
  // The newest match still going on, to get back to it.
  const current = [...(mine ?? [])].filter(unfinished).sort((a, b) => b.id - a.id)[0] ?? null;

  const run = async (action: () => Promise<number | void>, then?: (v: number) => void) => {
    setError(null);
    try {
      const v = await action();
      if (typeof v === "number" && then) then(v);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const playVsBots = () =>
    run(async () => {
      const id = await client.createMatch(format, length, race);
      await fillWithBots(id);
      return id;
    }, onOpen);

  const index = Math.max(0, races.findIndex((r) => r.race === race));
  const r = races[index]!;
  const step = (d: number) => setRace(races[(index + d + races.length) % races.length]!.race);
  const short = r.name.split(" ")[0];
  const choice = `${formatName(format)}, ${lengthName(length)}, as ${r.name}`;

  const dock: Array<{ key: Sheet; label: string; art: ArtName; count?: number }> = [
    { key: "create", label: "Create", art: "prospector" },
    { key: "join", label: "Join", art: "raid", count: open?.length ?? 0 },
    { key: "mine", label: "My matches", art: "strongbox" },
    { key: "help", label: "How to play", art: "gem" },
  ];
  const titles: Record<Sheet, string> = {
    create: "A match for a friend",
    join: "Open matches",
    mine: "Your matches",
    help: "How to play",
  };

  return (
    <div className="home cave with-dock">
      <CaveScene />
      <h1 className="home-logo">
        <GemLogo size={40} />
        Clicker Wars
      </h1>

      <div className="home-stage">
        <button className="home-arrow prev" onClick={() => step(-1)} aria-label="Previous race">
          ‹
        </button>
        <ChampionScene race={race} />
        <button className="home-arrow next" onClick={() => step(1)} aria-label="Next race">
          ›
        </button>
      </div>
      <div className="home-who" aria-live="polite">
        <b>{r.name}</b>
        <small>{r.perks}</small>
      </div>

      <button className="home-play" disabled={busy} onClick={playVsBots} aria-label={`Play vs bots: ${choice}`}>
        {busy ? "Finding bots…" : "Play vs bots"}
      </button>

      <div className="home-picks">
        <div className="home-gems" role="radiogroup" aria-label="Length">
          {lengths.map((l, i) => (
            <button key={l} role="radio" aria-checked={length === l} className={`home-gem ${length === l ? "on" : ""}`} onClick={() => setLength(l)}>
              <Art name="gem" size={gemSizes[i]} />
              {lengthName(l)}
            </button>
          ))}
        </div>
        <div className="home-format" role="radiogroup" aria-label="Format">
          {[Format.Duel, Format.Teams].map((f) => (
            <button key={f} role="radio" aria-checked={format === f} className={format === f ? "on" : ""} onClick={() => setFormat(f)}>
              {f === Format.Duel ? "1 vs 1" : "2 vs 2"}
            </button>
          ))}
        </div>
      </div>

      {current && (
        <button className="home-resume" onClick={() => onOpen(current.id)}>
          <Art name="raid" size={34} />
          <span>
            Back to match #{current.id}
            <small>
              {formatName(current.format)}, {lengthName(current.length)}, {statusText[current.status]}
            </small>
          </span>
        </button>
      )}
      {error && <p className="error banner">{error}</p>}

      {sheet && <div className="sheet-backdrop" onClick={() => setSheet(null)} />}
      <section className={`sheet ${sheet ? "open" : ""}`} aria-hidden={!sheet} aria-label={sheet ? titles[sheet] : undefined}>
        {sheet && (
          <>
            <div className="sheet-head">
              <b>{titles[sheet]}</b>
              <button className="btn small" onClick={() => setSheet(null)} aria-label="Close">
                ✕
              </button>
            </div>

            {sheet === "create" && (
              <div className="home-sheet">
                <p>
                  Your friend finds it in <b>Join</b>, or you send them its number. Bots can fill the empty seats while you wait.
                </p>
                <div className="arow">
                  <Art name={raceArt[race]} size={40} />
                  <span className="arow-text">
                    <b>
                      {format === Format.Duel ? "1 vs 1" : "2 vs 2"}, {lengthName(length)}
                    </b>
                    <small>As {r.name}, as picked on this page. Nobody sees your race before the match is full.</small>
                  </span>
                </div>
                <button
                  className="btn primary big"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const id = await client.createMatch(format, length, race);
                      setSheet(null);
                      return id;
                    }, onOpen)
                  }
                >
                  Create match
                </button>
              </div>
            )}

            {sheet === "join" && (
              <div className="arows">
                {open === null && <p className="hint">Loading…</p>}
                {open?.length === 0 && <p className="hint">No open match right now. Create one, or play vs bots.</p>}
                {open?.map((m) => (
                  <div key={m.id} className="arow">
                    <Art name={m.format === Format.Teams ? "rats" : "raid"} size={40} />
                    <span className="arow-text">
                      <b>Match #{m.id}</b>
                      <small>
                        {formatName(m.format)}, {lengthName(m.length)}, {m.seats - m.taken} {m.seats - m.taken === 1 ? "seat" : "seats"} left, closes in{" "}
                        {seconds(m.lobbyDeadline - now)}
                      </small>
                    </span>
                    <span className="arow-buttons">
                      <button
                        className="buy"
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            await client.joinMatch(m.id, race);
                            setSheet(null);
                            return m.id;
                          }, onOpen)
                        }
                      >
                        Join as {short}
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            )}

            {sheet === "mine" && (
              <div className="arows">
                {mine?.length === 0 && <p className="hint">No match yet: play vs bots for your first.</p>}
                {[...(mine ?? [])]
                  .sort((a, b) => b.id - a.id)
                  .map((m) => (
                    <div key={m.id} className="arow">
                      <Art name={unfinished(m) ? "raid" : "gem"} size={40} />
                      <span className="arow-text">
                        <b>Match #{m.id}</b>
                        <small>
                          {formatName(m.format)}, {lengthName(m.length)}, {statusText[m.status]}
                        </small>
                      </span>
                      <span className="arow-buttons">
                        <button
                          className="buy"
                          onClick={() => {
                            setSheet(null);
                            onOpen(m.id);
                          }}
                        >
                          Open
                        </button>
                      </span>
                    </div>
                  ))}
              </div>
            )}

            {sheet === "help" && (
              <div className="home-sheet">
                <ol className="home-steps">
                  <li>
                    In a match, <b>tap the crystal</b> to mine gems by hand.
                  </li>
                  <li>
                    <b>Build</b>: buildings mine gems for you every second.
                  </li>
                  <li>
                    <b>Hire up to 3 heroes</b>: each one helps all the time, and has a power you fire.
                  </li>
                  <li>
                    <b>Attack</b> with rats and raids; when they attack you, hide or buy a ferret.
                  </li>
                  <li>
                    When time runs out, <b>the player holding the most gems wins</b>. Spent gems do not count.
                  </li>
                </ol>
                <p className="hint">Your race stays secret until the match is full. Every action has a “?” that tells what it does.</p>
              </div>
            )}
          </>
        )}
      </section>

      <nav className="dock" aria-label="Menu">
        <div className="dock-inner">
          {dock.map((d) => (
            <button
              key={d.key}
              className={sheet === d.key ? "on" : ""}
              aria-expanded={sheet === d.key}
              aria-label={d.count ? `${d.label}, ${d.count} open` : d.label}
              onClick={() => setSheet(sheet === d.key ? null : d.key)}
            >
              <Art name={d.art} size={28} />
              <span>{d.label}</span>
              {d.count ? <b className="ready">{d.count}</b> : null}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
