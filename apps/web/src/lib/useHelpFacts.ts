// The game server's help facts: the values its
// rules set, for the screens outside a match (race cards, lengths offered,
// How to play). Read once per page and shared by every screen.
import type { GameServer, HelpFacts } from "@kingofthemine/core";
import { useEffect, useState } from "react";

let shared: Promise<HelpFacts> | null = null;

/** The help facts, or null until they are read; a failed read is tried again by the next screen that asks. */
export function useHelpFacts(server: GameServer): HelpFacts | null {
  const [facts, setFacts] = useState<HelpFacts | null>(null);
  useEffect(() => {
    let live = true;
    shared ??= server.help();
    shared
      .then((read) => {
        if (live) setFacts(read);
      })
      .catch(() => {
        shared = null; // without them, the screens say it without numbers
      });
    return () => {
      live = false;
    };
  }, [server]);
  return facts;
}

/** What a race does differently, as the server words it; empty until the facts are read. */
export const perksOf = (facts: HelpFacts | null, race: number): string =>
  facts?.races.find((entry) => entry.race === race)?.perks ?? "";
