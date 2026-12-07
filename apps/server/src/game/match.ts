// One match of King of the Mine, played on the server:
// lobby, start, moves, resolution of the attacks in arrival order,
// settlement, and the view the app and the bots read. Only the result of a
// match goes to the chain (results.ts).
//
// The engine lives in game/match/, one file per part; this file gathers its
// public API, for `import * as MatchEngine from "./match.ts"`.
//
//   state.ts       the data of a match (MatchState, SeatState…), GameError
//   stored.ts      a match read back from a save, filled in to the current engine
//   log.ts         the log and each player's tally for the challenges (Stat)
//   time.ts        pace, start, end and status; finding a seat
//   seat.ts        what a seat's state gives at a time: production, taps, prices
//   story.ts       the story levels: rules, what they open, goals and result
//   lobby.ts       creating a match, joining, leaving, invites
//   production.ts  a seat brought up to a time: production and bank of taps
//   intrusions.ts  intruders in a mine: landing, chasing, Guard posts, leaving
//   arrival.ts     what arrives: convoys, interceptions, attacks landing
//   resolution.ts  resolveUntil: everything that happened, in time order; trolls
//   actions.ts     the moves of a running match
//   heroes.ts      hiring, levelling up and firing the heroes
//   settlement.ts  the scores, the winner and the proof of an ended match
//   view.ts        the view of a match, and of an open lobby
//   seatView.ts    a seat's part of the view: prices, gains, estimates

export {
  attack,
  boost,
  build,
  chase,
  choosePath,
  craft,
  decoy,
  emote,
  hitTroll,
  intercept,
  mine,
  send,
  surrender,
  upgrade,
} from "./match/actions.ts";
export { hireHero, levelUpHero, useHero } from "./match/heroes.ts";
export { changeRace, declineInvite, invitesPending, join, leave, newLevelMatch, newMatch } from "./match/lobby.ts";
export { NumStats, Stat } from "./match/log.ts";
export { resolveUntil, trollsKnockedOut } from "./match/resolution.ts";
export { settleMatch, hasWon, journalProof } from "./match/settlement.ts";
export {
  GameError,
  StartingStock,
  type EventState,
  type IntrusionState,
  type InviteState,
  type Joiner,
  type LevelState,
  type MatchState,
  type SeatState,
  type TrollState,
} from "./match/state.ts";
export { fromStored, type StoredMatch, type StoredSeat } from "./match/stored.ts";
export { endOf, isFull, seatOf, settleableAt, startOf, status } from "./match/time.ts";
export { openMatchView, view } from "./match/view.ts";
