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
import * as R from "../rules.ts";
import { chaseOut } from "./intrusions.ts";
import { addToTally, record, Stat } from "./log.ts";
import { accrue } from "./production.ts";
import { resolveUntil } from "./resolution.ts";
import { buildingPriceOf, buildingsRateOf, craftsOf, pathsOf, rateOf } from "./seat.ts";
import { CooldownSlot, fail, zeros, type EventState, type MatchState, type SeatState } from "./state.ts";
import { assertAttack, assertOpen, assertWorkshop, closedByLevel } from "./story.ts";
import { callerSeat, end, pace, seatIndex, settleableAt, start, status, timings } from "./time.ts";

/** The cooldown slot of each attack a player sends with `attack`. */
const attackAction: Partial<Record<number, number>> = {
  [AttackKind.Rats]: CooldownSlot.Rats,
  [AttackKind.Raid]: CooldownSlot.Raid,
  [AttackKind.CaveIn]: CooldownSlot.CaveIn,
  [AttackKind.Trap]: CooldownSlot.Trap,
  [AttackKind.Quake]: CooldownSlot.Quake,
};

/** Checks that the match is running, finds the player's seat and brings the match up to t. */
export function begin(m: MatchState, address: string, t: number): SeatState {
  if (status(m, t) !== "running") fail("the match is not running");
  const s = callerSeat(m, address);
  resolveUntil(m, t);
  return s;
}

export function pay(s: SeatState, cost: number) {
  if (s.stock < cost) fail("not enough gems");
  s.stock -= cost;
}

export function build(m: MatchState, address: string, building: number, t: number) {
  const s = begin(m, address, t);
  if (!Number.isInteger(building) || building <= Building.Burrow || building >= R.NumBuildings)
    fail("unknown building");
  assertOpen(m, 1 << building);
  if (building === Building.DeepDrill) assertWorkshop(m);
  const owned = s.buildings[building] ?? 0;
  if (building === Building.GuardPost && owned >= R.MaxGuardPosts) fail(`${R.MaxGuardPosts} Guard posts at most`);
  pay(s, buildingPriceOf(m, s, building, owned, t));
  s.buildings[building] = owned + 1;
}

/**
 * Takes path `path` (1 or 2) at fork `fork`, for the rest of the
 * match: free, once the milestone is reached, and once per fork.
 */
export function choosePath(m: MatchState, address: string, fork: number, path: number, t: number) {
  const s = begin(m, address, t);
  if (!Number.isInteger(fork) || fork < 0 || fork >= R.NumForks) fail("unknown fork");
  if (path !== 1 && path !== 2) fail("unknown path");
  if (!R.forkReached(fork, s.buildings, s.upgrades)) fail("reach the milestone first");
  const paths = [...pathsOf(s)];
  if (paths[fork] !== 0) fail("a path was already taken at this milestone");
  paths[fork] = path;
  s.paths = paths;
}

/**
 * Credits the gems the player mined by hand, in MG, and returns what was
 * credited: at most what the clicking time in their bank is worth, at
 * MaxClicksPerSecond taps a second. The last save may come up to MineGrace
 * seconds after the end; it credits clicking until the end, not after.
 */
export function mine(m: MatchState, address: string, gems: number, t: number): number {
  const matchStatus = status(m, t);
  const inGrace = matchStatus === "ended" && t < settleableAt(m) && !m.settled;
  if (!(matchStatus === "running" || inGrace)) fail("the match is not running");
  const s = callerSeat(m, address);
  if (closedByLevel(m, s, NoTap)) fail("tapping the crystal is not open in this level");
  resolveUntil(m, t);
  if (!(gems > 0)) fail("mine at least one milli-gem");
  accrue(m, s, Math.min(t, end(m)));
  const { credited, used, spent } = R.mineFromWorth(Math.floor(gems), s.mineBank, s.mineValue ?? 0);
  s.mineBank -= used;
  s.mineValue = (s.mineValue ?? 0) - spent;
  s.stock += credited;
  s.produced += credited;
  addToTally(s, Stat.HandMined, credited);
  return credited;
}

/**
 * Spends `taps` taps at most from seat s's bank, to chase an intruder or hit
 * the troll; returns the taps spent. Their share of the bank's worth goes
 * with them.
 */
function spendTaps(m: MatchState, s: SeatState, at: number, taps: number): number {
  accrue(m, s, at);
  const { credited, used } = R.mineCredit(taps * 1000, 1000, s.mineBank);
  if (used > 0) {
    const worth = s.mineValue ?? 0;
    s.mineValue = worth - Math.ceil((worth * used) / s.mineBank);
    s.mineBank -= used;
  }
  return Math.floor(credited / 1000);
}

/**
 * Chases an intruder out of the player's mine with taps from the same bank
 * as mining, and returns the taps that counted. Each tap takes the
 * player's tap power from the intruder's health; at 0 it is chased. Taps
 * beyond what the intruder needs are not spent.
 */
export function chase(
  m: MatchState,
  address: string,
  attackId: number,
  intruder: number,
  hits: number,
  t: number,
): number {
  const s = begin(m, address, t);
  if (closedByLevel(m, s, NoChase)) fail("chasing by hand is not open in this level");
  if (!Number.isInteger(intruder) || intruder < 0) fail("unknown intruder");
  if (!(hits > 0)) fail("tap at least once");
  // Taps that come too late (the intruder was just chased, hunted, or left) are not an error: they count for nothing.
  const seat = seatIndex(m, s);
  const intrusion = (m.intrusions ?? []).find((it) => it.id === attackId && it.to === seat);
  if (!intrusion) return 0;
  const health = intrusion.health[intruder] ?? 0;
  if (intrusion.overAt !== 0 || t >= intrusion.until || !(health > 0)) return 0;
  const power = R.tapPower(s.race, s.heroes);
  const needed = Math.ceil(health / power);
  const counted = spendTaps(m, s, t, Math.min(Math.floor(hits), needed));
  intrusion.health[intruder] = Math.max(0, health - counted * power);
  if (intrusion.health[intruder] === 0) chaseOut(m, intrusion, intruder, t);
  return counted;
}

/**
 * Hits the troll in the tunnel with taps from the same bank as mining,
 * and returns the hits that counted. When it falls, its chest is shared by
 * the hits of each player.
 */
export function hitTroll(m: MatchState, address: string, hits: number, t: number): number {
  const s = begin(m, address, t);
  const startAt = start(m);
  const troll =
    (m.trolls ?? []).find(
      (it) => !it.over && it.hp > 0 && startAt + it.offset <= t && t < startAt + it.offset + it.duration,
    ) ?? fail("there is no troll to hit");
  if (!(hits > 0)) fail("hit at least once");
  const counted = spendTaps(m, s, t, Math.min(Math.floor(hits), troll.hp));
  const seat = seatIndex(m, s);
  troll.damage[seat] = (troll.damage[seat] ?? 0) + counted;
  troll.hp -= counted;
  if (troll.hp <= 0) {
    troll.over = true;
    const total = troll.damage.reduce((a, b) => a + b, 0);
    for (let other = 0; other < m.seats.length; other++)
      m.seats[other]!.stock += Math.floor((troll.chest * (troll.damage[other] ?? 0)) / Math.max(1, total));
    record(m, t, "troll_down", seat, -1, troll.chest);
  }
  return counted;
}

export function upgrade(m: MatchState, address: string, u: number, t: number) {
  const s = begin(m, address, t);
  if (!Number.isInteger(u) || u < 0 || u >= R.NumUpgrades) fail("unknown upgrade");
  assertOpen(m, u === Upgrade.Pickaxe ? OpenPickaxe : OpenInstinct);
  pay(s, R.lengthPrice(pace(m), R.upgradeCost(u, s.upgrades[u]!)));
  s.upgrades[u]!++;
}

/** Buys one of the workshop's crafts, once, in a match of 5 minutes and more. */
export function craft(m: MatchState, address: string, c: number, t: number) {
  const s = begin(m, address, t);
  if (!Number.isInteger(c) || c < 0 || c >= R.NumCrafts) fail("unknown craft");
  assertWorkshop(m);
  const crafts = [...craftsOf(s)];
  if ((crafts[c] ?? 0) > 0) fail("already crafted");
  pay(s, R.lengthPrice(pace(m), R.craftCost(c)));
  crafts[c] = 1;
  s.crafts = crafts;
}

/**
 * Uses one of the workshop's boosts, priced on production like an
 * attack: Gem Fever doubles the taps, Overdrive doubles what the buildings
 * mine (frozen when it starts, as Overtime), the Crystal Shield bounces off
 * what lands. Each then recharges.
 */
export function boost(m: MatchState, address: string, b: number, t: number) {
  const s = begin(m, address, t);
  if (!Number.isInteger(b) || b < 0 || b >= R.NumBoosts) fail("unknown boost");
  assertWorkshop(m);
  const readyAt = s.boostReadyAt ?? zeros(R.NumBoosts);
  const until = s.boostUntil ?? zeros(R.NumBoosts);
  if (t < (readyAt[b] ?? 0)) fail("this boost is recharging");
  const lasts = R.boostLasts(b);
  let extra = 0;
  if (b === Boost.Overdrive) {
    extra = buildingsRateOf(s);
    if (extra === 0) fail("build something for Overdrive to boost");
    if (t < s.heroUntil[Hero.Foreman]!) fail("Overtime already doubles your buildings");
  }
  pay(s, R.boostCost(b, rateOf(s, t)));
  if (extra > 0) s.effects.push({ start: t, end: t + lasts, delta: extra, source: 0 });
  s.boostUntil = until.map((at, i) => (i === b ? t + lasts : at));
  s.boostReadyAt = readyAt.map((at, i) => (i === b ? t + R.boostCooldown(b) : at));
}

/** Sends an attack; a trap with its setting. Everyone sees it on its way: its kind, its target and when it lands. */
export function attack(m: MatchState, address: string, target: number, kind: number, t: number, setting = 0) {
  const s = begin(m, address, t);
  const slot = attackAction[kind] ?? fail("unknown attack kind");
  assertAttack(m, s, kind);
  if (kind === AttackKind.Quake) assertWorkshop(m);
  if (kind === AttackKind.Trap && (!Number.isInteger(setting) || setting < 0 || setting >= R.NumTrapSettings))
    fail("unknown trap setting");
  if (t < (s.cooldowns[slot] ?? 0)) fail("this attack is cooling down");
  launch(m, s, target, kind, R.attackCost(kind, s.race, rateOf(s, t)), t, { setting });
  s.cooldowns[slot] = t + timings(m).attackCooldown;
}

/**
 * Sends an attack from seat s to the seat `target`, as strong as one that
 * cost `cost` (its loot cap, its intruders); a trap with its `setting`.
 * `free` sends it without paying: the Rat Tamer's Pack. A raid carries the
 * Pilferer's Wallwalk when it is armed, and is then free too.
 */
export function launch(
  m: MatchState,
  s: SeatState,
  target: number,
  kind: AttackKind,
  cost: number,
  t: number,
  { setting = 0, free = false }: { setting?: number; free?: boolean } = {},
) {
  if (!Number.isInteger(target) || target < 0 || target >= m.seats.length) fail("unknown target");
  if (m.seats[target]!.team === s.team) fail("attack an opponent");
  if (s.inFlight >= R.MaxInFlight) fail("too many attacks in flight");
  const arrive = t + R.travel(kind, s.race, pace(m));
  if (arrive >= end(m)) fail("the attack would arrive after the end");
  pay(s, free || (kind === AttackKind.Raid && s.wallwalk) ? 0 : cost);
  s.inFlight++;
  m.nextEventId++;
  const event: EventState = {
    id: m.nextEventId,
    kind,
    from: seatIndex(m, s),
    to: target,
    cost,
    launched: t,
    arrive,
    wallwalk: false,
  };
  if (kind === AttackKind.Trap) event.setting = setting;
  if (kind === AttackKind.Raid && s.wallwalk) {
    event.wallwalk = true;
    s.wallwalk = false;
  }
  insertEvent(m, event);
}

/** Puts an event on its way, in arrival order. */
function insertEvent(m: MatchState, event: EventState) {
  m.events.push(event);
  m.events.sort((a, b) => a.arrive - b.arrive || a.id - b.id);
}

/** Seat `to`, the teammate of seat s a send or a convoy goes to; refuses any other seat. */
function teammateOf(m: MatchState, s: SeatState, to: number): SeatState {
  if (!Number.isInteger(to) || to < 0 || to >= m.seats.length) fail("unknown teammate");
  const mate = m.seats[to]!;
  if (mate === s || mate.team !== s.team) fail("send only to a teammate");
  return mate;
}

/** When a convoy that seat s sends at t arrives; refuses one that would arrive after the end. */
function convoyArrival(m: MatchState, s: SeatState, t: number): number {
  const arrive = t + R.travel(AttackKind.Convoy, s.race, pace(m));
  if (arrive >= end(m)) fail("the convoy would arrive after the end");
  return arrive;
}

/** Puts a convoy of seat s on its way to seat `to`, carrying `gems`; a fake one only shows them. */
function sendConvoy(
  m: MatchState,
  s: SeatState,
  convoy: { to: number; gems: number; t: number; arrive: number; decoy?: boolean },
) {
  m.nextEventId++;
  insertEvent(m, {
    id: m.nextEventId,
    kind: AttackKind.Convoy,
    from: seatIndex(m, s),
    to: convoy.to,
    cost: convoy.gems,
    launched: convoy.t,
    arrive: convoy.arrive,
    wallwalk: false,
    ...(convoy.decoy ? { decoy: true } : {}),
  });
}

/**
 * Sends gems, in MG, to a teammate at once (the express send of): the
 * fee is destroyed, the teammate receives the rest. Returns what they
 * received. With `convoy`, the gems travel instead: a smaller fee,
 * but everyone sees the convoy and the other team can intercept it; returns
 * what it carries. A send cools down.
 */
export function send(m: MatchState, address: string, to: number, gems: number, t: number, convoy = false): number {
  const s = begin(m, address, t);
  const mate = teammateOf(m, s, to);
  if (!Number.isInteger(gems) || gems < R.MinSend) fail("send 1 gem at least");
  if (t < (s.cooldowns[CooldownSlot.Send] ?? 0)) fail("sending is cooling down");
  if (convoy) {
    const arrive = convoyArrival(m, s, t);
    pay(s, gems);
    const carried = R.convoyCarries(gems);
    sendConvoy(m, s, { to, gems: carried, t, arrive });
    s.cooldowns[CooldownSlot.Send] = t + timings(m).sendCooldown;
    return carried;
  }
  pay(s, gems);
  const received = R.sendReceived(gems);
  mate.stock += received;
  s.cooldowns[CooldownSlot.Send] = t + timings(m).sendCooldown;
  record(m, t, "send", seatIndex(m, s), to, received);
  return received;
}

/**
 * Sends a fake convoy to a teammate: it travels and shows `gems` as a
 * convoy of that much would, at most what the sender holds, but carries
 * nothing. It costs a flat price on production, like an attack, and
 * recharges apart from the sends, so that it can go with a real convoy.
 * Returns the gems it shows.
 */
export function decoy(m: MatchState, address: string, to: number, gems: number, t: number): number {
  const s = begin(m, address, t);
  teammateOf(m, s, to);
  if (!Number.isInteger(gems) || gems < R.MinSend) fail("send 1 gem at least");
  if (gems > s.stock) fail("a fake convoy cannot show more than you hold");
  if (t < (s.cooldowns[CooldownSlot.Decoy] ?? 0)) fail("fake convoys are cooling down");
  const arrive = convoyArrival(m, s, t);
  pay(s, R.decoyCost(rateOf(s, t)));
  const shown = R.convoyCarries(gems);
  sendConvoy(m, s, { to, gems: shown, t, arrive, decoy: true });
  s.cooldowns[CooldownSlot.Decoy] = t + timings(m).sendCooldown;
  return shown;
}

/**
 * Sends an interception at a convoy of the other team. It costs as
 * much as a raid and travels half as long as a convoy: it must leave in
 * time to get there first. It steals half of the convoy.
 */
export function intercept(m: MatchState, address: string, convoyId: number, t: number) {
  const s = begin(m, address, t);
  const convoy =
    m.events.find((event) => event.id === convoyId && event.kind === AttackKind.Convoy) ??
    fail("no such convoy on its way");
  if (m.seats[convoy.to]!.team === s.team) fail("intercept the other team's convoys");
  assertAttack(m, s, AttackKind.Intercept);
  if (t < (s.cooldowns[CooldownSlot.Intercept] ?? 0)) fail("interceptions are cooling down");
  if (s.inFlight >= R.MaxInFlight) fail("too many attacks in flight");
  const arrive = t + R.travel(AttackKind.Intercept, s.race, pace(m));
  if (arrive >= convoy.arrive) fail("too late to catch this convoy");
  const cost = R.attackCost(AttackKind.Intercept, s.race, rateOf(s, t));
  pay(s, cost);
  s.inFlight++;
  m.nextEventId++;
  insertEvent(m, {
    id: m.nextEventId,
    kind: AttackKind.Intercept,
    from: seatIndex(m, s),
    to: convoy.to,
    cost,
    launched: t,
    arrive,
    wallwalk: false,
    convoy: convoyId,
  });
  s.cooldowns[CooldownSlot.Intercept] = t + timings(m).attackCooldown;
}

/** Says one of the fixed emotes, or one bought in the shop, at most one every 3 seconds. */
export function emote(m: MatchState, address: string, which: number, t: number) {
  const matchStatus = status(m, t);
  if (matchStatus === "settled" || matchStatus === "cancelled") fail("the match is over");
  const s = callerSeat(m, address);
  if (!Number.isInteger(which) || which < 0 || which >= emoteTexts.length + premiumEmotes.length) fail("unknown emote");
  if (which >= emoteTexts.length && !s.emotesOwned?.includes(which)) fail("get this emote in the shop first");
  const seat = seatIndex(m, s);
  m.emotes ??= [];
  if (m.emotes.some((said) => said.seat === seat && t - said.at < 3)) fail("one emote every 3 seconds");
  m.emotes.push({ at: t, seat, emote: which });
  if (m.emotes.length > 10) m.emotes = m.emotes.slice(-10);
}

/**
 * Gives up the match. A team gives up when all its players have; its bots do
 * not vote, they follow. The match then ends at once, as a loss for that team.
 */
export function surrender(m: MatchState, address: string, t: number) {
  const matchStatus = status(m, t);
  if (matchStatus !== "starting" && matchStatus !== "running") fail("nothing to surrender");
  const s = callerSeat(m, address);
  if (s.surrendered) fail("already surrendered");
  resolveUntil(m, t);
  s.surrendered = true;
  s.surrenderedAt = t;
  record(m, t, "surrender", seatIndex(m, s), seatIndex(m, s), 0);
  if (m.seats.some((o) => o.team === s.team && !o.surrendered && !o.bot)) return;
  m.endedAt = t;
  m.surrenderTeam = s.team;
}
