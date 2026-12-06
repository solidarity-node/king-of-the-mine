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
  SkinCategory,
  DecorSlot,
  HelpFacts,
} from "./types.ts";

/**
 * The text a device signs with its key to open a session on the game server.
 * The server checks the signature against the address and the time, then
 * hands back a token: every move after that carries the token, not a
 * signature, so a move costs one HTTP request.
 */
export function sessionMessage(address: string, at: number): string {
  return `King of the Mine session: player ${address}, at ${at}`;
}

/** A key that can prove which address it holds. */
export interface Identity {
  address(): Promise<string>;
  signText(text: string): Promise<{ pubKey: string; signature: string }>;
}

/** One move of a player: what the server applies, all or none when several go together. */
export type Move =
  | { kind: "mine"; gems: number }
  | { kind: "build"; building: Building }
  | { kind: "upgrade"; upgrade: Upgrade }
  | { kind: "craft"; craft: Craft }
  | { kind: "boost"; boost: Boost }
  | { kind: "attack"; target: number; attack: AttackKind; setting?: number }
  | { kind: "chase"; attack: number; intruder: number; hits: number }
  | { kind: "send"; to: number; gems: number; convoy?: boolean; decoy?: boolean }
  | { kind: "intercept"; convoy: number }
  | { kind: "troll"; hits: number }
  | { kind: "emote"; emote: number }
  | { kind: "hire"; hero: Hero }
  | { kind: "levelUp"; hero: Hero }
  | { kind: "path"; fork: Fork; path: number }
  | { kind: "useHero"; hero: Hero; target: number }
  | { kind: "surrender" };

/** A refusal from the game server: a move the rules refuse, or a bad request. Its message is for the player. */
export class ServerError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** The reads the app and the bots need, whoever serves them. */
export interface MatchReader {
  match(id: number): Promise<MatchView>;
  openMatches(): Promise<OpenMatch[]>;
  playerMatches(playerId: number): Promise<PlayerMatch[]>;
  playerIdOf(address: string): Promise<number | null>;
}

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
    private readonly fetchFn: typeof fetch = (...a) => fetch(...a),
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

  /** The player of the open session. */
  get me(): number | null {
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

  /** Asks the server for the GNOT the session's key needs to save its name and avatar; it sends some only when the key is low. */
  fundCard(): Promise<{ sent: number; balance: number }> {
    return this.request("POST", "/card/gas", {});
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

  async playerIdOf(address: string): Promise<number | null> {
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
    const out = await this.request<{ results: number[] }>("POST", `/matches/${id}/moves`, { moves });
    return out.results;
  }

  /** Seats bots in every free seat of an open lobby; returns how many. */
  async fillWithBots(id: number, level?: BotLevel): Promise<number> {
    const out = await this.request<{ added: number }>("POST", "/bots/fill", { matchId: id, level });
    return out.added;
  }

  /** Reports the clicks counted on this device in a match, for statistics. */
  reportClicks(id: number, clicks: number): Promise<unknown> {
    return this.request("POST", "/stats/clicks", { matchId: id, clicks });
  }

  private async request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    let res: Response;
    try {
      res = await this.fetchFn(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ServerError("The game server cannot be reached. Check your connection.", 0);
    }
    const json = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new ServerError(json.error ?? `the server answered ${res.status}`, res.status);
    return json;
  }
}
