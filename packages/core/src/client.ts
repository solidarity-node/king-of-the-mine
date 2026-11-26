import { ChainReader } from "./chain.ts";
import { randomSalt, raceCommitment } from "./commit.ts";
import { qevalValues } from "./gnovalue.ts";
import { TxQueue } from "./queue.ts";
import type { CallResult, GameSigner } from "./signer.ts";
import type { KeyValueStorage } from "./storage.ts";
import { AttackKind, Building, Format, Length, Race } from "./types.ts";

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
  build(id: number, building: Building) {
    return this.send(`Build ${Building[building]}`, "Build", [String(id), String(building)]);
  }
  rush(id: number) {
    return this.send("Rush", "Rush", [String(id)]);
  }
  attack(id: number, targetSeat: number, kind: AttackKind) {
    return this.send(AttackKind[kind], "Attack", [String(id), String(targetSeat), String(kind)]);
  }
  buyFerret(id: number) {
    return this.send("Ferret", "BuyDefense", [String(id), "0"]);
  }
  hide(id: number) {
    return this.send("Hide", "Hide", [String(id)]);
  }
  surrender(id: number) {
    return this.send("Surrender", "Surrender", [String(id)]);
  }
  settle(id: number) {
    return this.send("Settle", "Settle", [String(id)]);
  }

  private send(label: string, func: string, args: string[]): Promise<CallResult> {
    return this.queue.enqueue(label, () => this.signer.call(this.reader.config.gamePath, func, args));
  }

  private saveSecret(id: number, secret: Secret) {
    this.storage.set(`clickerwars.race.${id}`, JSON.stringify(secret));
  }

  private secret(id: number): Secret | null {
    const raw = this.storage.get(`clickerwars.race.${id}`);
    return raw ? (JSON.parse(raw) as Secret) : null;
  }
}
