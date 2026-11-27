import { useState } from "react";
import { Format, Length, Race } from "@clickerwars/core";
import { usePending, usePolling } from "./hooks.ts";
import { formatName, lengthName, seconds } from "./names.ts";
import { RacePicker } from "./RacePicker.tsx";
import { fillWithBots, type Session } from "./session.ts";

export function Lobby({ session, onOpen }: { session: Session; onOpen: (id: number) => void }) {
  const { client, reader } = session;
  const [format, setFormat] = useState(Format.Duel);
  const [length, setLength] = useState(Length.Short);
  const [race, setRace] = useState(Race.Gnome);
  const [error, setError] = useState<string | null>(null);
  const pending = usePending(client.queue);
  const busy = pending.length > 0;

  const open = usePolling(() => reader.openMatches(), 3000, [reader]);
  const mine = usePolling(
    async () => {
      const id = await reader.playerIdOf(session.address);
      return id === null ? [] : reader.playerMatches(id);
    },
    5000,
    [reader, session.address],
  );

  const run = async (action: () => Promise<number | void>, then?: (v: number) => void) => {
    setError(null);
    try {
      const v = await action();
      if (typeof v === "number" && then) then(v);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="lobby">
      <section className="card intro">
        <h2>Dig gems. Raid rivals. Hoard the most.</h2>
        <ol>
          <li>Click your gem to mine, and buy buildings that mine for you every second.</li>
          <li>Send rats and raids at your opponent; hide or buy a ferret when they attack you.</li>
          <li>When time runs out, the player holding the most gems wins.</li>
        </ol>
      </section>
      <section className="card">
        <h2>New match</h2>
        <div className="row">
          <Segmented
            label="Format"
            value={format}
            options={[Format.Duel, Format.Teams]}
            render={formatName}
            onChange={setFormat}
          />
          <Segmented
            label="Length"
            value={length}
            options={[Length.Short, Length.Medium, Length.Long]}
            render={lengthName}
            onChange={setLength}
          />
        </div>
        <h3>Your race</h3>
        <RacePicker value={race} onChange={setRace} />
        <p className="hint">Your race stays secret until the lobby is full, and you can change it while you wait.</p>
        <div className="row">
          <button className="btn primary big" disabled={busy} onClick={() => run(() => client.createMatch(format, length, race), onOpen)}>
            Create match
          </button>
          <button
            className="btn big"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const id = await client.createMatch(format, length, race);
                await fillWithBots(id);
                return id;
              }, onOpen)
            }
          >
            Play vs bots
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </section>

      <section className="card">
        <h2>Open lobbies</h2>
        {open === null && <p className="hint">Loading…</p>}
        {open?.length === 0 && <p className="hint">No open lobby. Create one!</p>}
        <ul className="list">
          {open?.map((m) => (
            <li key={m.id}>
              <span>
                <b>#{m.id}</b> {formatName(m.format)} · {lengthName(m.length)} · {m.taken}/{m.seats} players · closes in{" "}
                {seconds(m.lobbyDeadline - Date.now() / 1000)}
              </span>
              <button
                className="btn"
                disabled={busy}
                onClick={() => run(async () => {
                  await client.joinMatch(m.id, race);
                  return m.id;
                }, onOpen)}
              >
                Join as {raceShort(race)}
              </button>
            </li>
          ))}
        </ul>

        <h2>Your matches</h2>
        {mine?.length === 0 && <p className="hint">None yet.</p>}
        <ul className="list">
          {mine?.map((m) => (
            <li key={m.id}>
              <span>
                <b>#{m.id}</b> {formatName(m.format)} · {lengthName(m.length)} · {m.status}
              </span>
              <button className="btn" onClick={() => onOpen(m.id)}>
                Open
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function raceShort(r: Race): string {
  return ["Gnome", "Goblin", "Dwarf", "Sprite"][r] ?? "?";
}

function Segmented<T extends number>(props: {
  label: string;
  value: T;
  options: T[];
  render: (v: T) => string;
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={props.value === o}
          className={props.value === o ? "on" : ""}
          onClick={() => props.onChange(o)}
        >
          {props.render(o)}
        </button>
      ))}
    </div>
  );
}
