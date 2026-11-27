import { AttackKind, artDataUrl, heroActive, heroArt, heroName, heroes, raceArt, stockAt, type MatchView, type SeatView } from "@clickerwars/core";
import { gems, perSecond, seconds } from "./names.ts";

// The duel bar: you against the opponent you look at, with the attacks
// travelling between you and the heroes they hired.

function Side({ seat, stock, rate, me, t }: { seat: SeatView; stock: number; rate: number; me: boolean; t: number }) {
  const race = raceArt[seat.race as keyof typeof raceArt];
  const hired = heroes.filter((h) => (seat.heroes[h]?.level ?? 0) > 0);
  return (
    <div className={`duel-side ${me ? "me" : "them"}`}>
      {race ? <img src={artDataUrl(race)} alt="" /> : <span className="duel-hidden">?</span>}
      <span className="duel-numbers">
        <b>{me ? "You" : seat.name || `Player #${seat.playerId}`}</b>
        <span>{gems(stock)} 💎</span>
        <small>{perSecond(rate)}</small>
        {!me && hired.length > 0 && (
          <span className="duel-heroes">
            {hired.map((h) => {
              const v = seat.heroes[h]!;
              const state = v.until > t ? "running" : v.readyAt <= t ? "ready" : "waiting";
              return (
                <img
                  key={h}
                  className={state}
                  src={artDataUrl(heroArt[h])}
                  alt={heroName[h]}
                  title={`${heroName[h]} level ${v.level}: ${heroActive[h]} ${state === "waiting" ? `in ${seconds(v.readyAt - t)}` : state}`}
                />
              );
            })}
          </span>
        )}
      </span>
    </div>
  );
}

export function DuelBar({ view, me, opponent, t, myStock }: { view: MatchView; me: SeatView; opponent: SeatView | null; t: number; myStock: number }) {
  const running = view.status === "running";
  // Every attack I sent, and every attack coming at me, whoever sent it.
  const flying = (view.incoming ?? []).filter((a) => a.arriveAt > t && (a.from === me.seat || a.to === me.seat));
  return (
    <section className="duel">
      <div className="duel-row">
        <Side seat={me} stock={myStock} rate={running ? me.rate : 0} me t={t} />
        <span className="duel-vs">VS</span>
        {opponent ? (
          <Side seat={opponent} stock={stockAt(view, opponent, t)} rate={running ? opponent.rate : 0} me={false} t={t} />
        ) : (
          <div className="duel-side them">Waiting…</div>
        )}
      </div>
      {flying.length > 0 && (
        <div className="duel-flying">
          {flying.map((a) => {
            const mine = a.from === me.seat;
            return (
              <span key={a.id} className={`chip ${mine ? "out" : "in"}`}>
                <img src={artDataUrl(a.kind === AttackKind.Rats ? "rats" : "raid")} alt="" />
                {mine ? "Your" : "Their"} {a.kind === AttackKind.Rats ? "rats" : "raid"} {mine ? "→" : "←"} {seconds(a.arriveAt - t)}
              </span>
            );
          })}
        </div>
      )}
    </section>
  );
}
