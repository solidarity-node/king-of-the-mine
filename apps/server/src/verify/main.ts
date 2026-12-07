// Checks a ranked match without trusting the game server: reads its result
// on chain, downloads its journal from the
// server, checks the journal's sha256 against the proof on chain, replays
// every move with this repository's referee and compares the end.
//
//   make verify MATCH=12
//   SERVER_URL=https://<site>/api RPC_URL=https://rpc.onyx.testnets.gno.land:443 make verify MATCH=12
//
// Exits 0 when the chain and the replay agree, 1 when they do not, 2 when a
// read fails. The realm keeps its last 20 results (ResultJSON); an older
// match is only in its MatchRecorded event.

import { ChainReader, type Race, readString } from "@kingofthemine/core";
import { realmPaths } from "../chain/setup.ts";
import * as MatchEngine from "../game/match.ts";
import { raceNames } from "../game/unlocks.ts";
import { arrayOf, isString, objectOf, parseJson } from "../shape.ts";
import { differences, isRecordedResult, replay } from "./replay.ts";

const isJournal = objectOf({ lines: arrayOf(isString) });

/** Milli-gems as gems, with their three decimals. */
const gems = (milli: number) => (milli / 1000).toLocaleString("en-US", { minimumFractionDigits: 3 });

async function main(): Promise<number> {
  const id = Number(process.argv[2]);
  if (!Number.isInteger(id) || id <= 0) {
    console.error("usage: make verify MATCH=<id of a ranked match>");
    return 2;
  }
  const serverUrl = (process.env.SERVER_URL ?? "http://localhost:8787").replace(/\/+$/, "");
  const rpcUrl = process.env.RPC_URL ?? "http://127.0.0.1:26657";
  const { gamePath, playersPath } = realmPaths;

  console.log(`Match ${id}: result on ${gamePath} (${rpcUrl}), journal from ${serverUrl}`);
  const reader = new ChainReader({ rpcUrl, gamePath, playersPath });
  const result = parseJson(await readString(reader, gamePath, `ResultJSON(${id})`), isRecordedResult, "ResultJSON");
  const response = await fetch(`${serverUrl}/matches/${id}/journal`);
  if (!response.ok) throw new Error(`the journal: the server answered ${response.status} ${await response.text()}`);
  const { lines } = parseJson(await response.text(), isJournal, "the journal");

  const proof = MatchEngine.journalProof(lines);
  if (proof !== result.proof) {
    console.log(`✗ the journal's sha256 is ${proof}, the proof on chain is ${result.proof}`);
    console.log("This journal is not the one the server committed to when it recorded the match.");
    return 1;
  }
  console.log(`✓ the journal's ${lines.length} moves hash to the proof on chain (${proof.slice(0, 16)}…)`);

  let match: MatchEngine.MatchState;
  try {
    match = replay(result, lines);
  } catch (err) {
    console.log(`✗ the replay stops: ${(err as Error).message}`);
    return 1;
  }
  const found = differences(result, match);
  for (const [index, player] of result.players.entries()) {
    const seat = match.seats[index]!;
    console.log(
      `  seat ${index + 1}, team ${player.team + 1}, ${raceNames[player.race as Race] ?? `race ${player.race}`}: ` +
        `score ${gems(seat.stock)} (chain ${gems(player.score)}), produced ${gems(seat.produced)} (chain ${gems(player.produced)})`,
    );
  }
  if (found.length > 0) {
    console.log("✗ the replay does not end like the result on chain:");
    for (const difference of found) console.log(`  - ${difference}`);
    return 1;
  }
  const winner = result.winner < 0 ? "a draw" : `team ${result.winner + 1} wins`;
  console.log(`✓ replayed with this referee: the same end, scores and production, and ${winner}, as on chain.`);
  return 0;
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error(`✗ ${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  },
);
