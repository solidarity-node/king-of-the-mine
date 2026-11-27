import { ChainReader } from "./chain.ts";
import { ClickBatcher } from "./clicks.ts";
import { randomSalt, raceCommitment } from "./commit.ts";
import { qevalValues } from "./gnovalue.ts";
import { TxQueue } from "./queue.ts";
import type { CallResult, GameSigner, RealmCall } from "./signer.ts";
import type { KeyValueStorage } from "./storage.ts";
import { heroActive } from "./heroes.ts";
import { AttackKind, Building, Format, Hero, Length, Race, Upgrade } from "./types.ts";

/**
 * Gas requested per realm function. A call pays gasWanted × the gas price
 * whatever it uses, so light calls ask for less. Measured on gnodev:
 * CreateMatch 12 M, JoinMatch 15 M, RevealRace 8–9 M; the others are
 * estimates with a margin. Functions not listed get the signer's default.
 */
export const gasFor: Record<string, number> = {
  Mine: 15_000_000,
  RevealRace: 15_000_000,
  CommitRace: 15_000_000,
  Hide: 15_000_000,
  Build: 20_000_000,
  Upgrade: 20_000_000,
  BuyDefense: 20_000_000,
  HireHero: 20_000_000,
  LevelUpHero: 20_000_000,
  CreateMatch: 20_000_000,
  JoinMatch: 25_000_000,
};

/** Gas asked for a move not listed in gasFor (Attack, UseHero). */
const defaultMoveGas = 30_000_000;
/** Extra gas asked when a move also carries mined gems (Mine in the same
 * transaction): measured on gnodev, Mine + Build used 13.5 M gas in all. */
const mineAlongGas = 4_000_000;

interface Secret {
  race: Race;
  salt: string;
}

/**
 * The game as one player sees it: every action goes through the transaction
 * queue, and the race secret of each match is kept on the device until it is
 * revealed.
 */
export class GameClient {
  readonly queue = new TxQueue();
  private readonly batchers = new Map<number, ClickBatcher>();

  constructor(
    readonly reader: ChainReader,
    private readonly signer: GameSigner,
    private readonly storage: KeyValueStorage,
  ) {}

  address(): Promise<string> {
    return this.signer.address();
  }

  async createMatch(format: Format, length: Length, race: Race): Promise<number> {
    const secret = { race, salt: randomSalt() };
    const hash = raceCommitment(race, secret.salt, await this.address());
    const res = await this.send("Create match", "CreateMatch", [String(format), String(length), hash]);
    const id = Number(qevalValues(res.data)[0]?.[0]);
    if (!Number.isFinite(id) || id <= 0) throw new Error(`unexpected CreateMatch result: ${res.data}`);
    this.saveSecret(id, secret);
    return id;
  }

  async joinMatch(id: number, race: Race, team = -1): Promise<void> {
    const secret = { race, salt: randomSalt() };
    const hash = raceCommitment(race, secret.salt, await this.address());
    this.saveSecret(id, secret);
    await this.send("Join match", "JoinMatch", [String(id), String(team), hash]);
  }

  /**
   * Changes the race while the lobby is open. The new secret is kept only if
   * the chain accepts it; races lock when the lobby fills.
   */
  async changeRace(id: number, race: Race): Promise<void> {
    const secret = { race, salt: randomSalt() };
    const hash = raceCommitment(race, secret.salt, await this.address());
    await this.send("Change race", "CommitRace", [String(id), hash]);
    this.saveSecret(id, secret);
  }

  /** Reveals the race chosen for a match on this device. */
  async revealRace(id: number): Promise<void> {
    const secret = this.secret(id);
    if (!secret) throw new Error("the race of this match was chosen on another device");
    await this.send("Reveal race", "RevealRace", [String(id), String(secret.race), secret.salt]);
  }

  /** The race chosen for a match on this device, if any. */
  chosenRace(id: number): Race | null {
    return this.secret(id)?.race ?? null;
  }

  leaveMatch(id: number) {
    return this.send("Leave", "LeaveMatch", [String(id)]);
  }

  /** The click counter of a match: click(gain) on each tap; the gems leave with the next move, or flush(). */
  clicker(id: number): ClickBatcher {
    let b = this.batchers.get(id);
    if (!b) {
      // The click count survives a reload of the page: it is kept on the device.
      const key = `clickerwars.clicks.${id}`;
      const batcher = new ClickBatcher((gems) => this.mine(id, gems), 3, () => Date.now(), Number(this.storage.get(key) ?? 0));
      let saved = batcher.clicks;
      batcher.subscribe(() => {
        if (batcher.clicks === saved) return;
        saved = batcher.clicks;
        this.storage.set(key, String(saved));
      });
      b = batcher;
      this.batchers.set(id, b);
    }
    return b;
  }

  /** Saves gems mined by hand, in milli-gems, on their own; returns what the chain credited. */
  async mine(id: number, gems: number): Promise<number> {
    const res = await this.send("Save mined gems", "Mine", [String(id), String(Math.floor(gems))]);
    return Number(qevalValues(res.data)[0]?.[0] ?? 0);
  }

  // Every move of a match carries the gems mined by hand since the last save,
  // in the same transaction and before the move: they are in the stock when
  // it lands, and they cost no transaction of their own.
  private async spend(id: number, label: string, func: string, args: string[]) {
    const taken = this.batchers.get(id)?.take();
    const calls: RealmCall[] = [{ func, args }];
    let gasWanted = gasFor[func] ?? defaultMoveGas;
    if (taken && taken.gems > 0) {
      calls.unshift({ func: "Mine", args: [String(id), String(Math.floor(taken.gems))] });
      gasWanted += mineAlongGas;
    }
    try {
      const res = await this.queue.enqueue(label, () => this.signer.callMany(this.reader.config.gamePath, calls, { gasWanted }));
      taken?.done(true);
      return res;
    } catch (err) {
      taken?.done(false);
      throw err;
    }
  }

  build(id: number, building: Building) {
    return this.spend(id, `Build ${Building[building]}`, "Build", [String(id), String(building)]);
  }
  upgrade(id: number, upgrade: Upgrade) {
    return this.spend(id, Upgrade[upgrade], "Upgrade", [String(id), String(upgrade)]);
  }
  attack(id: number, targetSeat: number, kind: AttackKind) {
    return this.spend(id, AttackKind[kind], "Attack", [String(id), String(targetSeat), String(kind)]);
  }
  buyFerret(id: number) {
    return this.spend(id, "Ferret", "BuyDefense", [String(id), "0"]);
  }
  hide(id: number) {
    return this.spend(id, "Hide", "Hide", [String(id)]);
  }
  hireHero(id: number, hero: Hero) {
    return this.spend(id, `Hire ${Hero[hero]}`, "HireHero", [String(id), String(hero)]);
  }
  levelUpHero(id: number, hero: Hero) {
    return this.spend(id, `Level up ${Hero[hero]}`, "LevelUpHero", [String(id), String(hero)]);
  }
  /** Fires a hero's active; targetSeat is where the Rat Tamer's Pack goes. */
  useHero(id: number, hero: Hero, targetSeat = -1) {
    return this.spend(id, heroActive[hero], "UseHero", [String(id), String(hero), String(targetSeat)]);
  }
  surrender(id: number) {
    return this.send("Surrender", "Surrender", [String(id)]);
  }
  settle(id: number) {
    return this.send("Settle", "Settle", [String(id)]);
  }

  private send(label: string, func: string, args: string[]): Promise<CallResult> {
    return this.queue.enqueue(label, () =>
      this.signer.call(this.reader.config.gamePath, func, args, { gasWanted: gasFor[func] }),
    );
  }

  private saveSecret(id: number, secret: Secret) {
    this.storage.set(`clickerwars.race.${id}`, JSON.stringify(secret));
  }

  private secret(id: number): Secret | null {
    const raw = this.storage.get(`clickerwars.race.${id}`);
    return raw ? (JSON.parse(raw) as Secret) : null;
  }
}
