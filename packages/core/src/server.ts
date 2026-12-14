import type {
  AttackKind,
  Boost,
  BotLevel,
  Building,
  Craft,
  Fork,
  Hero,
  Upgrade,
  CampaignView,
  ChallengesView,
  Format,
  FriendsView,
  Length,
  LookKind,
  MatchChallenges,
  MatchView,
  CardSave,
  NameCheck,
  OpenMatch,
  PlayerCard,
  PlayerLook,
  PlayerMatch,
  PlayerProfile,
  QueueStatus,
  Race,
  Ranking,
  RankingBoard,
  ShopView,
  AdsView,
  NewTicket,
  SupportView,
  TicketSent,
  SkinCategory,
  DecorSlot,
  HelpFacts,
} from "./types.ts";
import { ServerError } from "./errors.ts";

/**
 * The text a device signs with its key to open a session on the game server.
 * The server checks the signature against the address and the time, then
 * hands back a token: every move after that carries the token, not a
 * signature, so a move costs one HTTP request.
 */
export function sessionMessage(address: string, at: number): string {
  return `King of the Mine session: player ${address}, at ${at}`;
}

/**
 * The text a wallet signs off chain (Adena's SignArbitrary) to sign in: the
 * new game key of the device, and the time. One line, as a Ledger signs no
 * line break. Signing it is free: it is no transaction.
 */
export function walletSignInText(key: string, at: number): string {
  const time = new Date(at * 1000).toISOString().replace(/\.000Z$/, "Z");
  return `Sign in to King of the Mine: the game key ${key} of this device plays for this wallet. ${time}. No transaction, no fee.`;
}

/** The use a wallet sign-in names, which Adena shows and signs with the text. */
export const walletSignInPurpose = "auth/SignIn";

/** The text a guest key signs to hand its progress to the key a sign-in with a wallet makes. */
export function guestHandoverText(guest: string, key: string, at: number): string {
  return `King of the Mine guest ${guest} hands its progress to ${key}, at ${at}`;
}

/**
 * A sign-in with a wallet, as the device's new key sends it: what the wallet
 * signed (walletSignInText, at the page's origin), and, for a guest who keeps
 * their progress, the guest key's signature of guestHandoverText.
 */
export interface WalletSignIn {
  wallet: string;
  at: number;
  /** The page's origin, which the wallet signs with the text. */
  origin: string;
  /** The wallet's public key, base64, and its signature, base64 r ‖ s. */
  pubKey: string;
  signature: string;
  guest?: { address: string; pubKey: string; signature: string };
}

/** A key that can prove which address it holds. */
export interface Identity {
  address(): Promise<string>;
  signText(text: string): Promise<{ pubKey: string; signature: string }>;
}

/**
 * Gems sent to a teammate's seat: at once, by convoy, or as a fake
 * convoy that carries nothing. A send is one of the three: never a
 * convoy and a fake convoy together.
 */
export type SendMove =
  | { kind: "send"; to: number; gems: number; convoy?: false; decoy?: false }
  | { kind: "send"; to: number; gems: number; convoy: true; decoy?: false }
  | { kind: "send"; to: number; gems: number; convoy?: false; decoy: true };

/** One move of a player: what the server applies, all or none when several go together. */
export type Move =
  | { kind: "mine"; gems: number }
  | { kind: "build"; building: Building }
  | { kind: "upgrade"; upgrade: Upgrade }
  | { kind: "craft"; craft: Craft }
  | { kind: "boost"; boost: Boost }
  | { kind: "attack"; target: number; attack: AttackKind; setting?: number }
  | { kind: "chase"; attack: number; intruder: number; hits: number }
  | SendMove
  | { kind: "intercept"; convoy: number }
  | { kind: "troll"; hits: number }
  | { kind: "emote"; emote: number }
  | { kind: "hire"; hero: Hero }
  | { kind: "levelUp"; hero: Hero }
  | { kind: "path"; fork: Fork; path: number }
  | { kind: "useHero"; hero: Hero; target: number }
  | { kind: "surrender" };

/** The reads the app and the bots need, whoever serves them. */
export interface MatchReader {
  match(id: number): Promise<MatchView>;
  openMatches(): Promise<OpenMatch[]>;
  playerMatches(playerId: number): Promise<PlayerMatch[]>;
  /** The game server's number of the player holding an address, or null (not their id on the chain). */
  serverPlayerIdOf(address: string): Promise<number | null>;
}

/** The message of an answer the app cannot read: a page of a proxy, a cut connection. */
const unreadableAnswer = "The game server sent an answer the app cannot read. Try again in a moment.";

/** The message of a failure without the server's own words: the proxy's page while the server restarts. */
const serverDown = "The game server is not answering right now. Try again in a moment.";

/**
 * The game server, which referees the matches: it
 * reads them and takes the moves. Only fetch is needed, so it works in
 * browsers, Node and React Native.
 */
export class GameServer implements MatchReader {
  private token: string | null = null;
  private playerId: number | null = null;

  constructor(
    readonly baseUrl: string,
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {}

  /** Opens a session for the key: signs the session text, and keeps the token. */
  async openSession(identity: Identity): Promise<{ playerId: number; address: string }> {
    const address = await identity.address();
    const at = Math.floor(Date.now() / 1000);
    const { pubKey, signature } = await identity.signText(sessionMessage(address, at));
    const out = await this.request<{ token: string; playerId: number }>("POST", "/session", {
      address,
      at,
      pubKey,
      signature,
    });
    this.token = out.token;
    this.playerId = out.playerId;
    return { playerId: out.playerId, address };
  }

  /** The game server's number of the session's player, null before openSession. */
  get sessionPlayerId(): number | null {
    return this.playerId;
  }

  /** Asks for a sign-in link by email; in development without an email service, the server returns the link. */
  startEmailSignIn(email: string): Promise<{ sent: boolean; devLink?: string }> {
    return this.request("POST", "/auth/email/start", { email });
  }

  /** Finishes a sign-in by email with the token of the link: the key of this session joins the player of the email. */
  finishEmailSignIn(token: string): Promise<{ email: string }> {
    return this.request("POST", "/auth/email/finish", { token });
  }

  /** Signs in with a wallet: the key of this session becomes a key of the wallet. Nothing goes on chain. */
  signInWithWallet(proof: WalletSignIn): Promise<{ wallet: string }> {
    return this.request("POST", "/auth/wallet", proof);
  }

  /** The player of the session: level, experience, and what each level unlocks. */
  profile(): Promise<PlayerProfile> {
    return this.request("GET", "/me");
  }

  /**
   * A player's card, by their number on the chain; without one, the card of
   * the session's player, or null when the chain does not know them yet.
   * fresh skips the server's copy, after a change.
   */
  async card(chainPlayerId?: number, fresh = false): Promise<PlayerCard | null> {
    return (await this.cardAndLook(chainPlayerId, fresh)).card;
  }

  /** A card, with what its player wears: frame, title and best medals; look is null when the server does not know the player. */
  cardAndLook(chainPlayerId?: number, fresh = false): Promise<{ card: PlayerCard | null; look: PlayerLook | null }> {
    const path = chainPlayerId === undefined ? "/card" : `/cards/${chainPlayerId}`;
    return this.request("GET", fresh ? `${path}?fresh=1` : path);
  }

  /** Today's challenges, the achievements, the nuggets and the looks of the session's player. */
  challenges(): Promise<ChallengesView> {
    return this.request("GET", "/challenges");
  }

  /** The story mode: the chapters and levels, and the stars of the session's player. */
  campaign(): Promise<CampaignView> {
    return this.request("GET", "/campaign");
  }

  /** Starts story level n, as `race`, against its bot; returns the match. */
  async playLevel(level: number, race: Race): Promise<number> {
    const out = await this.request<{ id: number }>("POST", "/campaign/play", { level, race });
    return out.id;
  }

  /** Opens the chest of the day, once today's three challenges are done. */
  openChest(): Promise<ChallengesView> {
    return this.request("POST", "/challenges/chest", {});
  }

  /** What a match did for the session's challenges; null until the server has counted it, a few seconds after its end. */
  async matchChallenges(matchId: number): Promise<MatchChallenges | null> {
    try {
      return await this.request<MatchChallenges>("GET", `/challenges/match/${matchId}`);
    } catch (err) {
      if (err instanceof ServerError && err.status === 404) return null;
      throw err;
    }
  }

  /** Buys a look with nuggets. */
  buyLook(look: string): Promise<ChallengesView> {
    return this.request("POST", "/looks/buy", { look });
  }

  /** Wears a look; "" takes off the frame or the title. */
  wearLook(look: string, kind: LookKind): Promise<ChallengesView> {
    return this.request("POST", "/looks/wear", { look, kind });
  }

  /** The shop: skins, emotes, collections and the Founder pack, with what the session's player owns and wears. */
  shop(): Promise<ShopView> {
    return this.request("GET", "/shop");
  }

  /** Gets a pack of diamonds from the demo payment page: free during the test. */
  demoBuy(pack: string): Promise<ShopView> {
    return this.request("POST", "/shop/demo", { pack });
  }

  /** Buys a premium item with the player's diamonds. */
  buyWithDiamonds(item: string): Promise<ShopView> {
    return this.request("POST", "/shop/diamonds", { item });
  }

  /** Buys an item with nuggets. */
  buyWithNuggets(item: string): Promise<ShopView> {
    return this.request("POST", "/shop/nuggets", { item });
  }

  /** Reads the shop again after a purchase made with a wallet. */
  refreshShop(): Promise<ShopView> {
    return this.request("POST", "/shop/refresh", {});
  }

  /** The numbers of the How to play cards, from the server's rules. */
  help(): Promise<HelpFacts> {
    return this.request("GET", "/help");
  }

  /** The ad break: which ads play, and whether the session's player owns No ads. */
  ads(): Promise<AdsView> {
    return this.request("GET", "/ads");
  }

  /** The support page: where the team answers, the matches and purchases a ticket may name, and the tickets sent. */
  support(): Promise<SupportView> {
    return this.request("GET", "/support");
  }

  /** Sends a ticket to the team; the server keeps it and emails it. */
  sendTicket(ticket: NewTicket): Promise<TicketSent> {
    return this.request("POST", "/support", ticket);
  }

  /** Wears an item in its category, or a decoration in its slot; "" goes back to the base look. */
  wearSkin(category: SkinCategory | DecorSlot, item: string): Promise<ShopView> {
    return this.request("POST", "/shop/wear", { category, item });
  }

  /** The session's friends, requests and invites; asking also tells the server the player is in the app. */
  friends(): Promise<FriendsView> {
    return this.request("GET", "/friends");
  }

  /** Asks a player to be friends, by their name or their number on chain; accepts their request if they sent one. */
  addFriend(who: { name: string } | { playerId: number }): Promise<FriendsView> {
    return this.request("POST", "/friends/add", who);
  }

  acceptFriend(playerId: number): Promise<FriendsView> {
    return this.request("POST", "/friends/accept", { playerId });
  }

  /** Declines a request, cancels one sent, or removes a friend. */
  dropFriend(playerId: number): Promise<FriendsView> {
    return this.request("POST", "/friends/drop", { playerId });
  }

  /** Opens a match only for you and a friend, who joins the other team in a 1v1 and yours in a 2v2; returns the match. */
  async inviteFriend(playerId: number, format: Format, length: Length, race: Race): Promise<number> {
    const out = await this.request<{ id: number }>("POST", "/friends/invite", { playerId, format, length, race });
    return out.id;
  }

  /** Says no to an invite. */
  declineInvite(matchId: number): Promise<FriendsView> {
    return this.request("POST", "/friends/decline", { matchId });
  }

  /** Asks for a match against players who want the same format and length; bots fill the seats after a while. */
  findPlayer(format: Format, length: Length, race: Race): Promise<QueueStatus> {
    return this.request("POST", "/queue", { format, length, race });
  }

  /** Where the session's player stands in the queue. */
  queueStatus(): Promise<QueueStatus> {
    return this.request("GET", "/queue");
  }

  leaveQueue(): Promise<unknown> {
    return this.request("POST", "/queue/leave", {});
  }

  /** Whether the session's player can take a name. */
  checkName(name: string): Promise<NameCheck> {
    return this.request("GET", `/names/check?name=${encodeURIComponent(name)}`);
  }

  /** Saves the session's name and avatar on chain: the server signs and pays the transaction. A new name costs diamonds. */
  saveCard(change: { name?: string; avatar?: number }): Promise<CardSave> {
    return this.request("POST", "/card", change);
  }

  /** The best players of a ranking, and where the player of the session stands. */
  ranking(board: RankingBoard): Promise<Ranking> {
    return this.request("GET", `/ranking?board=${board}`);
  }

  match(id: number): Promise<MatchView> {
    return this.request("GET", `/matches/${id}`);
  }

  openMatches(): Promise<OpenMatch[]> {
    return this.request("GET", "/matches/open");
  }

  playerMatches(playerId: number): Promise<PlayerMatch[]> {
    return this.request("GET", `/players/${playerId}/matches`);
  }

  /** The game server's number of the player holding an address, or null; their id on the chain is ChainReader.playerIdOf. */
  async serverPlayerIdOf(address: string): Promise<number | null> {
    const out = await this.request<{ playerId: number | null }>("GET", `/players/of/${encodeURIComponent(address)}`);
    return out.playerId;
  }

  async createMatch(format: Format, length: Length, race: Race): Promise<number> {
    const out = await this.request<{ id: number }>("POST", "/matches", { format, length, race });
    return out.id;
  }

  joinMatch(id: number, race: Race, team: number): Promise<unknown> {
    return this.request("POST", `/matches/${id}/join`, { race, team });
  }

  changeRace(id: number, race: Race): Promise<unknown> {
    return this.request("POST", `/matches/${id}/race`, { race });
  }

  leaveMatch(id: number): Promise<unknown> {
    return this.request("POST", `/matches/${id}/leave`, {});
  }

  /** Sends moves, applied in order, all or none; returns what each gave (the gems credited for a "mine"). */
  async play(id: number, moves: Move[]): Promise<number[]> {
    const out = await this.request<{ results?: unknown }>("POST", `/matches/${id}/moves`, { moves });
    const results = out?.results;
    if (!Array.isArray(results) || results.length !== moves.length || !results.every(Number.isFinite)) {
      throw new ServerError(unreadableAnswer, 200);
    }
    return results as number[];
  }

  /** Seats bots in every free seat of an open lobby; returns how many. */
  async fillWithBots(id: number, level?: BotLevel): Promise<number> {
    const out = await this.request<{ added: number }>("POST", "/bots/fill", { matchId: id, level });
    return out.added;
  }

  /** Reports the taps counted on this device in a match, for statistics. */
  reportTaps(id: number, taps: number): Promise<unknown> {
    return this.request("POST", "/stats/taps", { matchId: id, taps });
  }

  /**
   * Sends a request and returns the JSON of its answer. A refusal throws a
   * ServerError with the server's message, and so does an answer that is not
   * JSON: the caller never reads a made-up value.
   */
  private async request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ServerError("The game server cannot be reached. Check your connection.", 0);
    }
    const unreadable = Symbol("unreadable");
    const json: unknown = await response.json().catch(() => unreadable);
    if (!response.ok) {
      const refusal = typeof json === "object" && json !== null ? (json as { error?: unknown }).error : undefined;
      if (typeof refusal === "string") throw new ServerError(refusal, response.status);
      throw new ServerError(
        response.status >= 500 ? serverDown : `the server answered ${response.status}`,
        response.status,
      );
    }
    if (json === unreadable) throw new ServerError(unreadableAnswer, response.status);
    return json as T;
  }
}
