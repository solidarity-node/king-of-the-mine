import type { MatchView, PlayerProfile } from "@kingofthemine/core";
import type { Session } from "../lib/session.ts";
import { raceLock } from "../profile/useProfile.ts";
import type { Act } from "./actions/rows.ts";
import { inviteText } from "./matchText.ts";
import { RacePicker } from "./RacePicker.tsx";
import { perksOf, useHelpFacts } from "../lib/useHelpFacts.ts";

/** A match waiting for its players: who it waits for, the race to play, and the bots to fill the seats. */
export function MatchLobby({
  view,
  session,
  profile,
  busy,
  act,
}: {
  view: MatchView;
  session: Session;
  profile: PlayerProfile | null;
  /** Whether a move is on its way. */
  busy: boolean;
  act: Act;
}) {
  const { client } = session;
  const facts = useHelpFacts(session.server);
  const id = view.id;
  return (
    <div className="card">
      {view.invite ? (
        <>
          <h2>Only for you and {view.invite.names.join(" and ")}</h2>
          <p>{inviteText(view.invite)}</p>
        </>
      ) : (
        <>
          <h2>Waiting for players</h2>
          <p>
            Share the match number <b>#{view.id}</b>, or fill the empty seats with bots.
          </p>
        </>
      )}
      <h3>Your race</h3>
      <RacePicker
        value={client.chosenRace(id) ?? 0}
        onChange={(race) => {
          if (race !== client.chosenRace(id)) act(() => client.changeRace(id, race));
        }}
        lockOf={(race) => raceLock(profile, race)}
        perksOf={(race) => perksOf(facts, race)}
      />
      <p className="hint">You can change it until the lobby is full. Nobody sees it before.</p>
      <div className="row">
        <button
          type="button"
          className="btn primary"
          disabled={busy || (view.invite?.pending ?? 0) > 0}
          onClick={() => act(() => session.server.fillWithBots(id))}
        >
          Fill with bots
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => act(() => client.leaveMatch(id))}>
          Leave
        </button>
      </div>
    </div>
  );
}
