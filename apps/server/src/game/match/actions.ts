// The moves of a running match: building,
// paths, mining and chasing by hand, the troll, upgrades, the workshop,
// attacks, sends and convoys, emotes and surrender. Each move first brings
// the match up to its time (resolveUntil), then checks and applies itself,
// or refuses with a GameError.

import {
  AttackKind,
  Boost,
  Building,
  Hero,
  NoChase,
  NoTap,
  OpenInstinct,
  OpenPickaxe,
  Upgrade,
  emotes as emoteTexts,
  premiumEmotes,
} from "@kingofthemine/core";
import * as Rules from "../rules.ts";
import { chaseOut } from "./intrusions.ts";
import { addToTally, logEvent, Stat } from "./log.ts";
import { accrue } from "./production.ts";
import { resolveUntil } from "./resolution.ts";
import { buildingPriceOf, buildingsRateOf, craftsOf, incomeOf, pathsOf, rateOf } from "./seat.ts";
import { CooldownSlot, fail, type EventState, type MatchState, type SeatState } from "./state.ts";
import { assertAttack, assertOpen, assertWorkshop, closedByLevel } from "./story.ts";
import { callerSeat, endOf, pace, indexOfSeat, settleableAt, startOf, status, timings } from "./time.ts";

/** The cooldown slot of each attack a player sends with `attack`. */
const attackAction: Partial<Record<number, number>> = {
  [AttackKind.Rats]: CooldownSlot.Rats,
  [AttackKind.Raid]: CooldownSlot.Raid,
  [AttackKind.CaveIn]: CooldownSlot.CaveIn,
  [AttackKind.Trap]: CooldownSlot.Trap,
  [AttackKind.Quake]: CooldownSlot.Quake,
};

/** Checks that the match is running, finds the player's seat and brings the match up to `now`. */
export function seatForMove(match: MatchState, address: string, now: number): SeatState {
  if (status(match, now) !== "running") fail("the match is not running");
  const seat = callerSeat(match, address);
  resolveUntil(match, now);
  return seat;
}

export function pay(seat: SeatState, cost: number) {
  if (seat.stock < cost) fail("not enough gems");
  seat.stock -= cost;
}

export function build(match: MatchState, address: string, building: number, now: number) {
  const seat = seatForMove(match, address, now);
  if (!Number.isInteger(building) || building <= Building.Burrow || building >= Rules.NumBuildings) {
    fail("unknown building");
  }
  assertOpen(match, 1 << building);
  if (building === Building.DeepDrill) assertWorkshop(match);
  const owned = seat.buildings[building] ?? 0;
  if (building === Building.GuardPost && owned >= Rules.MaxGuardPosts)
    fail(`${Rules.MaxGuardPosts} Guard posts at most`);
  pay(seat, buildingPriceOf(match, seat, building, owned, now));
  seat.buildings[building] = owned + 1;
}

/**
 * Takes path `path` (1 or 2) at fork `fork`, for the rest of the
 * match: free, once the milestone is reached, and once per fork.
 */
export function choosePath(match: MatchState, address: string, fork: number, path: number, now: number) {
  const seat = seatForMove(match, address, now);
  if (!Number.isInteger(fork) || fork < 0 || fork >= Rules.NumForks) fail("unknown fork");
  if (path !== 1 && path !== 2) fail("unknown path");
  if (!Rules.forkReached(fork, seat.buildings, seat.upgrades, pace(match))) fail("reach the milestone first");
  const paths = [...pathsOf(seat)];
  if (paths[fork] !== 0) fail("a path was already taken at this milestone");
  paths[fork] = path;
  seat.paths = paths;
}

/**
 * Credits the gems the player mined by hand, in MG, and returns what was
 * credited: at most what the tapping time in their bank is worth, at
 * MaxTapsPerSecond taps a second. The last save may come up to MineGrace
 * seconds after the end; it credits tapping until the end, not after.
 */
export function mine(match: MatchState, address: string, gems: number, now: number): number {
  const matchStatus = status(match, now);
  const inGrace = matchStatus === "ended" && now < settleableAt(match) && !match.settled;
  if (!(matchStatus === "running" || inGrace)) fail("the match is not running");
  const seat = callerSeat(match, address);
  if (closedByLevel(match, seat, NoTap)) fail("tapping the crystal is not open in this level");
  resolveUntil(match, now);
  if (!(gems > 0)) fail("mine at least one milli-gem");
  accrue(match, seat, Math.min(now, endOf(match)));
  const { credited, used, spent } = Rules.mineFromWorth(Math.floor(gems), seat.mineBank, seat.mineValue);
  seat.mineBank -= used;
  seat.mineValue -= spent;
  seat.stock += credited;
  seat.produced += credited;
  addToTally(seat, Stat.HandMined, credited);
  return credited;
}

/**
 * Spends `taps` taps at most from the seat's bank, to chase an intruder or hit
 * the troll; returns the taps spent. Their share of the bank's worth goes
 * with them.
 */
function spendTaps(match: MatchState, seat: SeatState, at: number, taps: number): number {
  accrue(match, seat, at);
  const { credited, used } = Rules.mineCredit(taps * 1000, 1000, seat.mineBank);
  if (used > 0) {
    const worth = seat.mineValue;
    seat.mineValue = worth - Rules.mulDivUp(worth, used, seat.mineBank);
    seat.mineBank -= used;
  }
  return Rules.div(credited, 1000);
}

/**
 * Chases an intruder out of the player's mine with taps from the same bank
 * as mining, and returns the taps that counted. Each tap takes the
 * player's tap power from the intruder's health; at 0 it is chased. Taps
 * beyond what the intruder needs are not spent.
 */
export function chase(
  match: MatchState,
  address: string,
  attackId: number,
  intruder: number,
  hits: number,
  now: number,
): number {
  const seat = seatForMove(match, address, now);
  if (closedByLevel(match, seat, NoChase)) fail("chasing by hand is not open in this level");
  if (!Number.isInteger(intruder) || intruder < 0) fail("unknown intruder");
  if (!(hits > 0)) fail("tap at least once");
  // Taps that come too late (the intruder was just chased, hunted, or left) are not an error: they count for nothing.
  const seatIndex = indexOfSeat(match, seat);
  const intrusion = match.intrusions.find((it) => it.id === attackId && it.to === seatIndex);
  if (!intrusion) return 0;
  const health = intrusion.health[intruder] ?? 0;
  if (intrusion.overAt !== 0 || now >= intrusion.until || !(health > 0)) return 0;
  const power = Rules.tapPower(seat.race, seat.heroes);
  const needed = Rules.divUp(health, power);
  const counted = spendTaps(match, seat, now, Math.min(Math.floor(hits), needed));
  intrusion.health[intruder] = Math.max(0, health - counted * power);
  if (intrusion.health[intruder] === 0) chaseOut(match, intrusion, intruder, now);
  return counted;
}

/**
 * Hits the troll in the tunnel with taps from the same bank as mining,
 * and returns the hits that counted. When it falls, its chest is shared by
 * the hits of each player.
 */
export function hitTroll(match: MatchState, address: string, hits: number, now: number): number {
  const seat = seatForMove(match, address, now);
  const startAt = startOf(match);
  const troll =
    match.trolls.find(
      (it) => !it.over && it.hp > 0 && startAt + it.offset <= now && now < startAt + it.offset + it.duration,
    ) ?? fail("there is no troll to hit");
  if (!(hits > 0)) fail("hit at least once");
  const counted = spendTaps(match, seat, now, Math.min(Math.floor(hits), troll.hp));
  const seatIndex = indexOfSeat(match, seat);
  troll.damage[seatIndex] = (troll.damage[seatIndex] ?? 0) + counted;
  troll.hp -= counted;
  if (troll.hp <= 0) {
    troll.over = true;
    const total = troll.damage.reduce((sum, hitsOfSeat) => sum + hitsOfSeat, 0);
    for (let other = 0; other < match.seats.length; other++) {
      match.seats[other]!.stock += Rules.mulDiv(troll.chest, troll.damage[other] ?? 0, Math.max(1, total));
    }
    logEvent(match, now, "troll_down", seatIndex, -1, troll.chest);
  }
  return counted;
}

export function upgrade(match: MatchState, address: string, which: number, now: number) {
  const seat = seatForMove(match, address, now);
  if (!Number.isInteger(which) || which < 0 || which >= Rules.NumUpgrades) fail("unknown upgrade");
  assertOpen(match, which === Upgrade.Pickaxe ? OpenPickaxe : OpenInstinct);
  pay(seat, Rules.lengthPrice(pace(match), Rules.upgradeCost(which, seat.upgrades[which]!)));
  seat.upgrades[which]!++;
}

/** Buys one of the workshop's crafts, once, in a match of 5 minutes and more. */
export function craft(match: MatchState, address: string, which: number, now: number) {
  const seat = seatForMove(match, address, now);
  if (!Number.isInteger(which) || which < 0 || which >= Rules.NumCrafts) fail("unknown craft");
  assertWorkshop(match);
  const crafts = [...craftsOf(seat)];
  if ((crafts[which] ?? 0) > 0) fail("already crafted");
  pay(seat, Rules.lengthPrice(pace(match), Rules.craftCost(which)));
  crafts[which] = 1;
  seat.crafts = crafts;
}

/**
 * Uses one of the workshop's boosts, priced on production like an
 * attack: Gem Fever multiplies the taps, Overdrive what the buildings mine
 * (frozen when it starts, as Overtime), the Crystal Shield bounces off
 * what lands. Each then recharges.
 */
export function boost(match: MatchState, address: string, which: number, now: number) {
  const seat = seatForMove(match, address, now);
  if (!Number.isInteger(which) || which < 0 || which >= Rules.NumBoosts) fail("unknown boost");
  assertWorkshop(match);
  if (now < seat.boostReadyAt[which]!) fail("this boost is recharging");
  const lasts = Rules.boostLasts(which);
  let extra = 0;
  if (which === Boost.Overdrive) {
    extra = Rules.extraFrom(buildingsRateOf(match, seat), Rules.OverdriveBP);
    if (extra === 0) fail("build something for Overdrive to boost");
    if (now < seat.heroUntil[Hero.Foreman]!) fail("Overtime already doubles your buildings");
  }
  pay(seat, Rules.boostCost(which, rateOf(match, seat, now)));
  if (extra > 0) seat.effects.push({ start: now, end: now + lasts, delta: extra, source: 0 });
  seat.boostUntil[which] = now + lasts;
  seat.boostReadyAt[which] = now + Rules.boostCooldown(which);
}

/** Sends an attack; a trap with its setting. Everyone sees it on its way: its kind, its target and when it lands. */
export function attack(match: MatchState, address: string, target: number, kind: number, now: number, setting = 0) {
  const seat = seatForMove(match, address, now);
  const slot = attackAction[kind] ?? fail("unknown attack kind");
  assertAttack(match, seat, kind);
  if (kind === AttackKind.Quake) assertWorkshop(match);
  if (kind === AttackKind.Trap && (!Number.isInteger(setting) || setting < 0 || setting >= Rules.NumTrapSettings)) {
    fail("unknown trap setting");
  }
  if (now < seat.cooldowns[slot]!) fail("this attack is cooling down");
  launch(match, seat, target, kind, Rules.attackCost(kind, seat.race, incomeOf(match, seat, now)), now, { setting });
  seat.cooldowns[slot] = now + timings(match).attackCooldown;
}

/**
 * Sends an attack from the seat to the seat `target`, as strong as one that
 * cost `cost` (its loot cap, its intruders); a trap with its `setting`.
 * `free` sends it without paying: the Rat Tamer's Pack. A raid carries the
 * Pilferer's Wallwalk when it is armed, and is then free too.
 */
export function launch(
  match: MatchState,
  seat: SeatState,
  target: number,
  kind: AttackKind,
  cost: number,
  now: number,
  { setting = 0, free = false }: { setting?: number; free?: boolean } = {},
) {
  if (!Number.isInteger(target) || target < 0 || target >= match.seats.length) fail("unknown target");
  if (match.seats[target]!.team === seat.team) fail("attack an opponent");
  if (seat.inFlight >= Rules.MaxInFlight) fail("too many attacks in flight");
  const arrive = now + Rules.travel(kind, seat.race, pace(match));
  if (arrive >= endOf(match)) fail("the attack would arrive after the end");
  pay(seat, free || (kind === AttackKind.Raid && seat.wallwalk) ? 0 : cost);
  seat.inFlight++;
  match.nextEventId++;
  const event: EventState = {
    id: match.nextEventId,
    kind,
    from: indexOfSeat(match, seat),
    to: target,
    cost,
    launched: now,
    arrive,
    wallwalk: false,
  };
  if (kind === AttackKind.Trap) event.setting = setting;
  if (kind === AttackKind.Raid && seat.wallwalk) {
    event.wallwalk = true;
    seat.wallwalk = false;
  }
  insertEvent(match, event);
}

/** Puts an event on its way, in arrival order. */
function insertEvent(match: MatchState, event: EventState) {
  match.events.push(event);
  match.events.sort((left, right) => left.arrive - right.arrive || left.id - right.id);
}

/** Seat `to`, the teammate of the seat a send or a convoy goes to; refuses any other seat. */
function teammateOf(match: MatchState, seat: SeatState, to: number): SeatState {
  if (!Number.isInteger(to) || to < 0 || to >= match.seats.length) fail("unknown teammate");
  const mate = match.seats[to]!;
  if (mate === seat || mate.team !== seat.team) fail("send only to a teammate");
  return mate;
}

/** When a convoy that the seat sends at `now` arrives; refuses one that would arrive after the end. */
function convoyArrival(match: MatchState, seat: SeatState, now: number): number {
  const arrive = now + Rules.travel(AttackKind.Convoy, seat.race, pace(match));
  if (arrive >= endOf(match)) fail("the convoy would arrive after the end");
  return arrive;
}

/** Puts a convoy of the seat on its way to seat `to`, carrying `gems`; a fake one only shows them. */
function sendConvoy(
  match: MatchState,
  seat: SeatState,
  convoy: { to: number; gems: number; t: number; arrive: number; decoy?: boolean },
) {
  match.nextEventId++;
  insertEvent(match, {
    id: match.nextEventId,
    kind: AttackKind.Convoy,
    from: indexOfSeat(match, seat),
    to: convoy.to,
    cost: convoy.gems,
    launched: convoy.t,
    arrive: convoy.arrive,
    wallwalk: false,
    ...(convoy.decoy ? { decoy: true } : {}),
  });
}

/**
 * Sends gems, in MG, to a teammate at once (the express send): the
 * fee is destroyed, the teammate receives the rest. Returns what they
 * received. With `convoy`, the gems travel instead: a smaller fee,
 * but everyone sees the convoy and the other team can intercept it; returns
 * what it carries. A send cools down.
 */
export function send(
  match: MatchState,
  address: string,
  to: number,
  gems: number,
  now: number,
  convoy = false,
): number {
  const seat = seatForMove(match, address, now);
  const mate = teammateOf(match, seat, to);
  if (!Number.isInteger(gems) || gems < Rules.MinSend) fail("send 1 gem at least");
  if (now < seat.cooldowns[CooldownSlot.Send]!) fail("sending is cooling down");
  if (convoy) {
    const arrive = convoyArrival(match, seat, now);
    pay(seat, gems);
    const carried = Rules.convoyCarries(gems);
    sendConvoy(match, seat, { to, gems: carried, t: now, arrive });
    seat.cooldowns[CooldownSlot.Send] = now + timings(match).sendCooldown;
    return carried;
  }
  pay(seat, gems);
  const received = Rules.sendReceived(gems);
  mate.stock += received;
  seat.cooldowns[CooldownSlot.Send] = now + timings(match).sendCooldown;
  logEvent(match, now, "send", indexOfSeat(match, seat), to, received);
  return received;
}

/**
 * Sends a fake convoy to a teammate: it travels and shows `gems` as a
 * convoy of that much would, at most what the sender holds, but carries
 * nothing. It costs a flat price on production, like an attack, and
 * recharges apart from the sends, so that it can go with a real convoy.
 * Returns the gems it shows.
 */
export function decoy(match: MatchState, address: string, to: number, gems: number, now: number): number {
  const seat = seatForMove(match, address, now);
  teammateOf(match, seat, to);
  if (!Number.isInteger(gems) || gems < Rules.MinSend) fail("send 1 gem at least");
  if (gems > seat.stock) fail("a fake convoy cannot show more than you hold");
  if (now < seat.cooldowns[CooldownSlot.Decoy]!) fail("fake convoys are cooling down");
  const arrive = convoyArrival(match, seat, now);
  pay(seat, Rules.decoyCost(rateOf(match, seat, now)));
  const shown = Rules.convoyCarries(gems);
  sendConvoy(match, seat, { to, gems: shown, t: now, arrive, decoy: true });
  seat.cooldowns[CooldownSlot.Decoy] = now + timings(match).sendCooldown;
  return shown;
}

/**
 * Sends an interception at a convoy of the other team. It costs as
 * much as a raid and travels half as long as a convoy: it must leave in
 * time to get there first. It steals half of the convoy.
 */
export function intercept(match: MatchState, address: string, convoyId: number, now: number) {
  const seat = seatForMove(match, address, now);
  const convoy =
    match.events.find((event) => event.id === convoyId && event.kind === AttackKind.Convoy) ??
    fail("no such convoy on its way");
  if (match.seats[convoy.to]!.team === seat.team) fail("intercept the other team's convoys");
  assertAttack(match, seat, AttackKind.Intercept);
  if (now < seat.cooldowns[CooldownSlot.Intercept]!) fail("interceptions are cooling down");
  if (seat.inFlight >= Rules.MaxInFlight) fail("too many attacks in flight");
  const arrive = now + Rules.travel(AttackKind.Intercept, seat.race, pace(match));
  if (arrive >= convoy.arrive) fail("too late to catch this convoy");
  const cost = Rules.attackCost(AttackKind.Intercept, seat.race, incomeOf(match, seat, now));
  pay(seat, cost);
  seat.inFlight++;
  match.nextEventId++;
  insertEvent(match, {
    id: match.nextEventId,
    kind: AttackKind.Intercept,
    from: indexOfSeat(match, seat),
    to: convoy.to,
    cost,
    launched: now,
    arrive,
    wallwalk: false,
    convoy: convoyId,
  });
  seat.cooldowns[CooldownSlot.Intercept] = now + timings(match).attackCooldown;
}

/** Says one of the fixed emotes, or one bought in the shop, at most one every EmoteEvery seconds. */
export function emote(match: MatchState, address: string, which: number, now: number) {
  const matchStatus = status(match, now);
  if (matchStatus === "settled" || matchStatus === "cancelled") fail("the match is over");
  const seat = callerSeat(match, address);
  if (!Number.isInteger(which) || which < 0 || which >= emoteTexts.length + premiumEmotes.length) fail("unknown emote");
  if (which >= emoteTexts.length && !seat.emotesOwned?.includes(which)) fail("get this emote in the shop first");
  const seatIndex = indexOfSeat(match, seat);
  if (match.emotes.some((said) => said.seat === seatIndex && now - said.at < Rules.EmoteEvery)) {
    fail(`one emote every ${Rules.EmoteEvery} seconds`);
  }
  match.emotes.push({ at: now, seat: seatIndex, emote: which });
  if (match.emotes.length > Rules.EmotesKept) match.emotes = match.emotes.slice(-Rules.EmotesKept);
}

/**
 * Gives up the match. A team gives up when all its players have; its bots do
 * not vote, they follow. The match then ends at once, as a loss for that team.
 */
export function surrender(match: MatchState, address: string, now: number) {
  const matchStatus = status(match, now);
  if (matchStatus !== "starting" && matchStatus !== "running") fail("nothing to surrender");
  const seat = callerSeat(match, address);
  if (seat.surrendered) fail("already surrendered");
  resolveUntil(match, now);
  seat.surrendered = true;
  seat.surrenderedAt = now;
  logEvent(match, now, "surrender", indexOfSeat(match, seat), indexOfSeat(match, seat), 0);
  if (match.seats.some((teammate) => teammate.team === seat.team && !teammate.surrendered && !teammate.bot)) return;
  match.endedAt = now;
  match.surrenderTeam = seat.team;
}
