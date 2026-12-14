// The chain whose player numbers the server's data holds. Each chain counts its
// players from 1, so a number read on one chain names another player on the
// next. When the server starts on a new chain (CHAIN_ID), it forgets what it
// learned from the old one, before it reads its tables:
//
// - the player numbers: of the email accounts, and the emails, homes and
//   addresses kept by player number;
// - the profiles and the premium items last read on chain;
// - the friends, kept by player number;
// - the results still waiting for the old chain, which stay off chain;
// - the chain players and the friend invites of the open matches.
//
// It keeps what belongs to the keys: every key's progress (its home), the
// experience, which the next result carries to the new chain, and the email and
// wallet accounts. The keys of an email account that the old chain knew become
// keys the new chain does not know yet: their next result binds them again.

import type { Db, Sql } from "./pg.ts";

/** What the server found at start: a first start, the same chain, or a move from another one. */
export type ChainStart =
  | { kind: "first" }
  | { kind: "same" }
  | { kind: "moved"; from: string; accounts: number; keys: number; friends: number; results: number };

/** Records `chainId` as the chain of the data, and forgets the old chain's numbers when it changed. */
export async function keepChain(db: Db, chainId: string): Promise<ChainStart> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    try {
      const row = (await client.query<{ chain_id: string }>("SELECT chain_id FROM chain FOR UPDATE")).rows[0];
      let start: ChainStart;
      if (!row) {
        await client.query("INSERT INTO chain (chain_id) VALUES ($1)", [chainId]);
        start = { kind: "first" };
      } else if (row.chain_id === chainId) {
        start = { kind: "same" };
      } else {
        start = { kind: "moved", from: row.chain_id, ...(await forgetChain(client)) };
        await client.query("UPDATE chain SET chain_id = $1", [chainId]);
      }
      await client.query("COMMIT");
      return start;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  } finally {
    client.release();
  }
}

async function forgetChain(sql: Sql) {
  // The keys of the email accounts the old chain knew: every key that shares the
  // account's home, the home itself and the account's first key on chain. A
  // home that a wallet also uses is left out, as are the wallets' keys.
  const keys = await sql.query(`
    INSERT INTO account_keys (address, email)
    SELECT DISTINCT ON (k.address) k.address, a.email
    FROM accounts a
    JOIN (
      SELECT address, home FROM homes
      UNION SELECT home, home FROM accounts WHERE home IS NOT NULL AND home <> ''
      UNION SELECT chain_address, COALESCE(NULLIF(home, ''), chain_address) FROM accounts WHERE chain_address <> ''
    ) k ON k.home = COALESCE(NULLIF(a.home, ''), a.chain_address)
    WHERE a.chain_player_id <> 0
      AND k.address NOT IN (SELECT address FROM wallet_keys)
      AND k.address NOT IN (SELECT address FROM wallets)
      AND k.home NOT IN (SELECT home FROM wallets)
    ORDER BY k.address, a.created_at
    ON CONFLICT (address) DO NOTHING`);
  const accounts = await sql.query(
    "UPDATE accounts SET chain_player_id = 0, chain_address = '' WHERE chain_player_id <> 0 OR chain_address <> ''",
  );
  for (const table of ["player_emails", "player_homes", "chain_players", "profiles"]) {
    await sql.query(`DELETE FROM ${table}`);
  }
  const friends = await sql.query("DELETE FROM friends");
  const results = await sql.query("DELETE FROM unrecorded_matches");
  await sql.query("UPDATE shop_players SET premium = '{}'");
  await sql.query(`
    UPDATE matches SET state = (state - 'invite') || jsonb_build_object('seats', (
      SELECT COALESCE(jsonb_agg(seat - 'chainId' ORDER BY i), '[]'::jsonb)
      FROM jsonb_array_elements(state->'seats') WITH ORDINALITY AS s(seat, i)
    ))
    WHERE status = 'open'`);
  return {
    accounts: accounts.rowCount ?? 0,
    keys: keys.rowCount ?? 0,
    friends: friends.rowCount ?? 0,
    results: results.rowCount ?? 0,
  };
}
