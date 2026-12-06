// The dispatcher of the moves: each move a player
// sends goes to its rule in the match engine. The HTTP route checked each
// field's type (MovesField, http/pipes.ts); the rules check its value.

import type { Move } from "@kingofthemine/core";
import * as MatchEngine from "../match.ts";

/**
 * Applies one move of a player to the match; returns what it gave: the gems
 * credited for a "mine", received for a "send" (or carried by a convoy,
 * shown by a fake one), the taps that counted for a "chase" or a "troll", 0
 * for the others.
 */
export function applyMove(match: MatchEngine.MatchState, address: string, move: Move, now: number): number {
  switch (move.kind) {
    case "mine":
      return MatchEngine.mine(match, address, move.gems, now);
    case "build":
      MatchEngine.build(match, address, move.building, now);
      return 0;
    case "upgrade":
      MatchEngine.upgrade(match, address, move.upgrade, now);
      return 0;
    case "craft":
      MatchEngine.craft(match, address, move.craft, now);
      return 0;
    case "boost":
      MatchEngine.boost(match, address, move.boost, now);
      return 0;
    case "attack":
      MatchEngine.attack(match, address, move.target, move.attack, now, move.setting ?? 0);
      return 0;
    case "chase":
      return MatchEngine.chase(match, address, move.attack, move.intruder, move.hits, now);
    case "send":
      if (move.decoy === true) return MatchEngine.decoy(match, address, move.to, move.gems, now);
      return MatchEngine.send(match, address, move.to, move.gems, now, move.convoy === true);
    case "intercept":
      MatchEngine.intercept(match, address, move.convoy, now);
      return 0;
    case "troll":
      return MatchEngine.hitTroll(match, address, move.hits, now);
    case "emote":
      MatchEngine.emote(match, address, move.emote, now);
      return 0;
    case "hire":
      MatchEngine.hireHero(match, address, move.hero, now);
      return 0;
    case "levelUp":
      MatchEngine.levelUpHero(match, address, move.hero, now);
      return 0;
    case "path":
      MatchEngine.choosePath(match, address, move.fork, move.path, now);
      return 0;
    case "useHero":
      MatchEngine.useHero(match, address, move.hero, move.target, now);
      return 0;
    case "surrender":
      MatchEngine.surrender(match, address, now);
      return 0;
    default:
      throw new MatchEngine.GameError("unknown move");
  }
}
