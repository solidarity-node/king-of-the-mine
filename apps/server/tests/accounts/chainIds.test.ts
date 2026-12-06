import { describe, expect, test } from "vitest";
import type { ChainReader } from "@kingofthemine/core";
import type { EmailAccounts, PendingKey } from "../../src/accounts/accounts.ts";
import { ChainIds } from "../../src/accounts/chainIds.ts";
import type { Config } from "../../src/config/config.ts";
import { SignIns } from "../../src/players/signIns.ts";

const pendingKey = (chainPlayerId: number): PendingKey => ({
  email: "e@example.com",
  chainPlayerId,
  chainAddress: "",
  home: "",
});

describe("the player on chain of a key", () => {
  const onChain: Record<string, number> = { wallet: 3 };
  const pending: Record<string, PendingKey> = { phone: pendingKey(5), fresh: pendingKey(0) };
  let reads = 0;
  const reader = {
    playerIdOf: async (a: string) => {
      reads++;
      return onChain[a] ?? null;
    },
    qeval: async (_path: string, expr: string) =>
      expr === 'NameOwner("flint")' ? "(4 uint64)\n(true bool)" : "(0 uint64)\n(false bool)",
  } as unknown as ChainReader;
  const accounts = { pendingOf: (a: string) => pending[a] ?? null } as unknown as EmailAccounts;
  const ids = new ChainIds(reader, accounts, { playersPath: "gno.land/r/test/players" } as Config);

  test("the chain's, else its email account's; a new account has none", async () => {
    expect(await ids.of("wallet")).toBe(3);
    expect(await ids.of("phone")).toBe(5);
    expect(await ids.of("fresh")).toBeNull();
    expect(await ids.of("guest")).toBeNull();
  });

  test("kept once found, without a read after", async () => {
    expect(ids.known("wallet")).toBeUndefined();
    expect(await ids.kept("wallet")).toBe(3);
    const before = reads;
    expect(await ids.kept("wallet")).toBe(3);
    expect(ids.known("wallet")).toBe(3);
    expect(reads).toBe(before);
  });

  test("the holder of a name", async () => {
    expect(await ids.ofName("flint")).toBe(4);
    expect(await ids.ofName("nobody")).toBeNull();
  });

  test("signed in: an email account's key, or a player the chain ranks", async () => {
    const ranked: Record<number, boolean> = { 3: true, 4: false };
    const signIns = new SignIns(accounts, {
      card: async (id) => {
        if (!(id in ranked)) throw new Error("fetch failed");
        return { ranked: ranked[id] } as never;
      },
    });
    expect(await signIns.signedIn("phone", 5)).toBe(true);
    expect(await signIns.signedIn("fresh", null)).toBe(true);
    expect(await signIns.signedIn("wallet", 3)).toBe(true);
    expect(await signIns.signedIn("guest", 4)).toBe(false);
    expect(await signIns.signedIn("guest", null)).toBe(false);
    expect(await signIns.signedIn("guest", 9)).toBe(false); // the chain does not answer
  });
});
