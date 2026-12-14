// Full views of a match, as the game server sends them,
// for the tests. Every builder starts from a complete, typed default: when the
// server adds a field to a view, this file stops compiling until it has a value
// here, instead of each test casting a partial object.
import {
  AttackKind,
  BotLevel,
  Format,
  Goal,
  Length,
  NeutralBP,
  neutralRules,
  Race,
  type Achievement,
  type CampaignView,
  type DailyChallenge,
  type PlayerProfile,
  type ChallengesView,
  type Look,
  type LogEntry,
  type PlayerCard,
  type PlayerMatch,
  type SummaryPlayer,
  type FriendsView,
  type FriendView,
  type LevelDef,
  type ShopItem,
  type ShopView,
  type GameClient,
  type GameServer,
  type HeroView,
  type IncomingAttack,
  type IntrusionView,
  type MatchCampaign,
  type MatchReader,
  type MatchView,
  type SeatView,
  type TrollView,
} from "@kingofthemine/core";
import type { Session } from "../src/lib/session.ts";
import type { ActionProps, ActionRow, SheetItem } from "../src/match/actions/rows.ts";

/** A hero as the server computes it: not hired (level 0), its active ready. */
export function heroView(fields: Partial<HeroView> = {}): HeroView {
  const defaults: HeroView = {
    level: 0,
    readyAt: 0,
    until: 0,
    blockedUntil: 0,
    levelCost: 0,
    passive: 1_000,
    passiveNext: 1_500,
    duration: 20,
    durationNext: 25,
    cooldown: 60,
    cooldownNext: 50,
    value: 0,
  };
  return { ...defaults, ...fields };
}

/** The six heroes of a seat, in the order of the Hero enum, none hired. */
export const sixHeroes = (): HeroView[] => Array.from({ length: 6 }, () => heroView());

/** One value per seat of a duel. */
const bySeat = (value: number) => [value, value];

/**
 * A seat of a running duel: seat 0, team 0, a Crystal Grower with no
 * building and no hero, every attack ready and priced, nothing in flight.
 * Its seat-indexed fields have two entries, for a duel.
 */
export function seatView(fields: Partial<SeatView> = {}): SeatView {
  const seat = fields.seat ?? 0;
  const defaults: SeatView = {
    seat,
    playerId: seat + 10,
    name: `p${seat}`,
    team: seat,
    race: Race.Gnome,
    revealed: true,
    surrendered: false,
    stock: 0,
    produced: 0,
    rate: 0,
    nextChangeAt: 0,
    buildings: [1, 0, 0, 0, 0, 0, 0],
    nextCost: [0, 10_000, 100_000, 1_000_000, 20_000, 30_000, 2_000_000],
    milestone: [1, 1, 1, 1, 1, 1, 1],
    nextMilestone: [0, 10, 10, 10, 0, 0, 0],
    buildingGain: [0, 1_000, 8_000, 50_000, 0, 0, 200_000],
    protection: 0,
    protectionNext: 1_000,
    ratsLoss: bySeat(0),
    raidLoot: bySeat(0),
    attackTravel: [10, 12, 8],
    caveInLoss: bySeat(0),
    tapGain: 1_000,
    tapGainAfter: [1_500, 1_200],
    paths: [0, 0, 0],
    forkOpen: [false, false, false],
    pathGain: [
      [0, 0],
      [0, 0],
      [0, 0],
    ],
    minedAt: 0,
    mineBank: 0,
    mineBankTaps: 0,
    mined: 0,
    upgrades: [0, 0],
    upgradeCost: [5_000, 8_000],
    attackCost: [5_000, 8_000, 6_000],
    attackReadyAt: [0, 0, 0],
    sendReadyAt: 0,
    trapCost: 3_000,
    trapReadyAt: 0,
    trapTravel: 9,
    trapTaps: [[], []],
    trapLoss: [[], []],
    interceptCost: 4_000,
    interceptReadyAt: 0,
    interceptTravel: 6,
    decoyCost: 2_000,
    decoyReadyAt: 0,
    workshop: false,
    crafts: [0, 0, 0, 0],
    craftCost: [0, 0, 0, 0],
    craftGain: [0, 0, 0, 0],
    protectionReinforced: 0,
    boosts: [],
    boostGain: [0, 0, 0],
    quakeCost: 9_000,
    quakeReadyAt: 0,
    quakeTravel: 7,
    quakeLasts: 40,
    quakeLoss: bySeat(0),
    inFlight: 0,
    tapPower: 10_000,
    thievesRun: 20,
    raidShieldUntil: 0,
    effects: [],
    hireCost: 25_000,
    wallwalk: false,
    heroes: sixHeroes(),
    heroLocks: [0, 0, 0, 0, 0, 0],
  };
  return { ...defaults, ...fields };
}

/**
 * A duel that runs from 0 to 1000, read at 100: seat 0 against seat 1, with
 * the values of the rules the app shows. No attack on its way, no intruder,
 * no troll, no log.
 */
export function matchView(fields: Partial<MatchView> = {}): MatchView {
  const defaults: MatchView = {
    id: 1,
    format: Format.Duel,
    length: Length.Short,
    status: "running",
    now: 100,
    createdAt: 0,
    lobbyDeadline: 0,
    startAt: 0,
    endAt: 1_000,
    ranked: false,
    surrenderTeam: -1,
    ratsDuration: 30,
    finalRushSeconds: 20,
    chaseShareBP: 10_000,
    trapSettings: [
      { cutBP: 3_000, lasts: 20, tapsBP: 10_000 },
      { cutBP: 2_000, lasts: 30, tapsBP: 15_000 },
      { cutBP: 1_000, lasts: 60, tapsBP: 25_000 },
    ],
    raidShieldDuration: 60,
    caveInDuration: 25,
    sendFeeBP: 2_000,
    minSend: 1_000,
    interceptShareBP: 5_000,
    trollLootBP: 1_500,
    craftMineBP: 15_000,
    workshopLengths: [Length.Medium, Length.Long],
    milestoneBP: 20_000,
    overtimeBP: 20_000,
    gemFeverBP: 20_000,
    overdriveBP: 20_000,
    caveInRefundBP: 5_000,
    maxInFlight: 2,
    intruders: [6, 5, 4, 0, 0, 1, 4],
    convoyFeeBP: 800,
    convoyTravel: 15,
    maxTapsPerSecond: 6,
    mineWindow: 60,
    mineGrace: 10,
    maxHeroes: 3,
    maxGuardPosts: 3,
    guardTapEvery: 1,
    guardTapBP: 10_000,
    maxMoves: 20,
    maxHeroLevel: 5,
    players: [seatView({ seat: 0 }), seatView({ seat: 1 })],
    incoming: [],
    intrusions: [],
    log: [],
  };
  return { ...defaults, ...fields };
}

/** Rats from seat 1 in seat 0's mine, landed at 90: two still there, one chased at 95. */
export function intrusionView(fields: Partial<IntrusionView> = {}): IntrusionView {
  const defaults: IntrusionView = {
    id: 5,
    kind: AttackKind.Rats,
    from: 1,
    to: 0,
    landedAt: 90,
    until: 130,
    health: [10_000, 10_000, 0],
    maxHealth: 10_000,
    chasedAt: [0, 0, 95],
    share: [500, 500, 500],
    overAt: 0,
    taken: 3_000,
    potential: 9_000,
    urgency: 0,
  };
  return { ...defaults, ...fields };
}

/** Rats from seat 1 on their way to seat 0, landing at 110. */
export function incomingAttack(fields: Partial<IncomingAttack> = {}): IncomingAttack {
  const defaults: IncomingAttack = { id: 7, kind: AttackKind.Rats, from: 1, to: 0, launchedAt: 95, arriveAt: 110 };
  return { ...defaults, ...fields };
}

/** A troll announced for 110, standing until 140, not out yet. */
export function trollView(fields: Partial<TrollView> = {}): TrollView {
  const defaults: TrollView = { at: 110, until: 140, hp: -1, maxHp: 30, chest: 12_000, damage: [0, 0], over: false };
  return { ...defaults, ...fields };
}

/** A story level in progress: win the duel, with no level rule. */
export function matchCampaign(fields: Partial<MatchCampaign> = {}): MatchCampaign {
  const defaults: MatchCampaign = {
    level: 1,
    name: "First Swing",
    goal: Goal.Win,
    target: 0,
    botAttacks: 0,
    value: 0,
    reached: false,
    stars: [10_000, 20_000, 30_000],
    rules: {
      you: -1,
      tapBP: NeutralBP,
      buildBP: NeutralBP,
      prodBP: NeutralBP,
      botProdBP: NeutralBP,
      botStock: 0,
      flags: 0,
    },
  };
  return { ...defaults, ...fields };
}

/** The moves of the game client a test watches: each one a spy or a stub. */
export type ClientDouble = Partial<GameClient>;

/**
 * A session whose client and server are test doubles: only the methods a
 * test gives exist. The one cast of the tests lives here.
 */
export function sessionDouble(
  client: ClientDouble = {},
  server: Partial<GameServer> = {},
  reader: Partial<MatchReader> = {},
): Session {
  return {
    client: client as GameClient,
    server: server as GameServer,
    reader: reader as MatchReader,
    address: "g1test",
    playerId: 10,
    account: null,
    keyHex: "",
  };
}

/**
 * What the action rows read: seat 0 of `view` as me, seat 1 as the target,
 * at server time 100, with 100 gems in stock.
 */
export function actionProps(fields: Partial<ActionProps> = {}): ActionProps {
  const view = fields.view ?? matchView();
  const defaults: ActionProps = {
    view,
    me: view.players?.[0] ?? seatView(),
    target: view.players?.[1] ?? null,
    serverTime: 100,
    stock: 100_000,
    act: () => undefined,
    session: sessionDouble(),
  };
  return { ...defaults, ...fields };
}

/** A row or a title of a sheet, with every field optional: a test reads either without narrowing. */
export type AnyItem = Partial<ActionRow> & { title?: string };

/** The items of a sheet as AnyItem: a widening, not a cast. */
export const anyItems = (items: SheetItem[]): AnyItem[] => items;

/** An item of the shop: a decoration the player owns, for sale. */
export function shopItem(fields: Partial<ShopItem> = {}): ShopItem {
  const defaults: ShopItem = { id: "x", name: "x", kind: "decor", what: "", owned: true, forSale: true };
  return { ...defaults, ...fields };
}

/** The shop of a player who wears nothing, with no item, no nugget and no diamond. */
export function shopView(fields: Partial<ShopView> = {}): ShopView {
  const defaults: ShopView = {
    items: [],
    wearing: { crystal: "", burst: "", island: "", mascot: "", pickaxe: "", attacks: "", buildings: "", heroes: "" },
    decorations: { hat: "", front: "", back: "", tap: "", numbers: "", card: "", victory: "" },
    trader: { picks: [], deal: "", dealOff: 0, endsAt: 0 },
    nuggets: 0,
    diamonds: 0,
    packs: [],
    shopPath: "gno.land/r/test/shop",
    rate: 0,
    demo: true,
    chain: true,
  };
  return { ...defaults, ...fields };
}

/** A story level of chapter 1 with no rule of its own: win a short match against a normal bot. */
export function levelDef(fields: Partial<LevelDef> = {}): LevelDef {
  const defaults: LevelDef = {
    n: 1,
    chapter: 1,
    name: "First Swing",
    line: "",
    race: Race.Gnome,
    bot: BotLevel.Normal,
    seconds: 180,
    stock: 0,
    open: 0,
    attacks: 0,
    botAttacks: 0,
    trolls: 0,
    goal: Goal.Win,
    target: 0,
    stars: [10_000, 20_000, 30_000],
    nuggets: 0,
    title: "",
    ...neutralRules(0),
  };
  return { ...defaults, ...fields };
}

/** The story mode with no chapter and no level. */
export function campaignView(fields: Partial<CampaignView> = {}): CampaignView {
  const defaults: CampaignView = { chapters: [], levels: [], best: [], open: [], fromChain: true, realm: "" };
  return { ...defaults, ...fields };
}

/** Player 7, a friend since 0, offline. */
export function friendView(fields: Partial<FriendView> = {}): FriendView {
  const defaults: FriendView = {
    playerId: 7,
    name: "",
    avatar: 0,
    race: Race.Gnome,
    level: 1,
    ratings: [1_000, 1_000],
    status: "offline",
    seenAt: 0,
    since: 0,
  };
  return { ...defaults, ...fields };
}

/** The friends of a signed-in player who has none, no request and no invite. */
export function friendsView(fields: Partial<FriendsView> = {}): FriendsView {
  const defaults: FriendsView = { me: null, friends: [], received: [], sent: [], invites: [], maxFriends: 50 };
  return { ...defaults, ...fields };
}

/** Today's challenges with nothing done: no challenge, the chest shut, no streak, no look. */
export function challengesView(fields: Partial<ChallengesView> = {}): ChallengesView {
  const defaults: ChallengesView = {
    day: 0,
    resetsAt: 86_400,
    daily: [],
    chest: { nuggets: 30, ready: false, opened: false },
    streak: { days: 0, today: false, prize: 50, cycle: 7, lit: 0, candle: 0 },
    achievements: [],
    nuggets: 0,
    looks: [],
    wearing: { frame: "", title: "" },
  };
  return { ...defaults, ...fields };
}

/** A frame for sale, not owned. */
export function look(fields: Partial<Look> = {}): Look {
  const defaults: Look = { id: "frame-x", kind: "frame", name: "Frame", price: 0, from: "", owned: false };
  return { ...defaults, ...fields };
}

/** Match 4 of the player: a short duel, running. */
export function playerMatch(fields: Partial<PlayerMatch> = {}): PlayerMatch {
  const defaults: PlayerMatch = { id: 4, format: Format.Duel, length: Length.Short, status: "running" };
  return { ...defaults, ...fields };
}

/** Seat 0 sent seat 1 nothing, at 10. */
export function logEntry(fields: Partial<LogEntry> = {}): LogEntry {
  const defaults: LogEntry = { at: 10, what: "send", from: 0, to: 1, amount: 0 };
  return { ...defaults, ...fields };
}

/** Player 1 of team 0 at the end of a match, with no score. */
export function summaryPlayer(fields: Partial<SummaryPlayer> = {}): SummaryPlayer {
  const defaults: SummaryPlayer = {
    playerId: 1,
    name: "",
    team: 0,
    race: Race.Gnome,
    score: 0,
    produced: 0,
    eloDelta: 0,
  };
  return { ...defaults, ...fields };
}

/** The card of player 7, signed in, without a name, rated 1000 and in no ranking. */
export function playerCard(fields: Partial<PlayerCard> = {}): PlayerCard {
  const defaults: PlayerCard = {
    playerId: 7,
    name: "",
    ratings: [1_000, 1_000],
    allTimeRatings: [1_000, 1_000],
    xp: 0,
    level: 1,
    levelXp: 0,
    nextLevelXp: 100,
    title: "",
    frame: "",
    avatar: -1,
    race: -1,
    matches: 0,
    wins: 0,
    season: 0,
    ranks: [0, 0, 0],
    ranked: true,
    since: 0,
  };
  return { ...defaults, ...fields };
}

/** The profile of player 7 at level 1, everything open from level 1, ranked from level 5. */
export function playerProfile(fields: Partial<PlayerProfile> = {}): PlayerProfile {
  const defaults: PlayerProfile = {
    playerId: 7,
    address: "g1test",
    xp: 0,
    level: 1,
    levelXp: 0,
    nextLevelXp: 100,
    title: "",
    frame: "",
    raceLevels: [1, 1, 1, 1],
    heroLevels: [1, 1, 1, 1, 1, 1],
    avatarLevels: [],
    rankedLevel: 5,
  };
  return { ...defaults, ...fields };
}

/** One of today's challenges, not started: 0 done of 3. */
export function dailyChallenge(fields: Partial<DailyChallenge> = {}): DailyChallenge {
  const defaults: DailyChallenge = { id: "d", title: "Daily", art: "pickaxe", n: 0, of: 3, xp: 10, nuggets: 5 };
  return { ...defaults, ...fields };
}

/** An achievement of three tiers (10, 50, 100: bronze, silver, gold), none earned. */
export function achievement(fields: Partial<Achievement> = {}): Achievement {
  const defaults: Achievement = {
    id: "a",
    name: "Achievement",
    what: "",
    art: "pickaxe",
    n: 0,
    tiers: [10, 50, 100],
    got: 0,
    medals: [1, 2, 3],
    rewards: ["", "", ""],
  };
  return { ...defaults, ...fields };
}
