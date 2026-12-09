import { beforeEach, describe, expect, test, vi } from "vitest";
import { Format, Length, MemoryStorage, ticketMessageMax } from "@kingofthemine/core";
import type { Email } from "../../src/mail.ts";
import { type Sender, Support, purchaseName, ticketEmail, ticketsKept } from "../../src/support/support.ts";

let now: number;
let store: MemoryStorage;
let sent: Array<Omit<Email, "to">>;
let support: Support;

const guest: Sender = {
  address: "g1guestkey",
  home: "g1guesthome",
  playerId: null,
  accountEmail: null,
  matches: [
    { id: 318, format: Format.Duel, length: Length.Short, status: "settled" },
    { id: 317, format: Format.Teams, length: Length.Medium, status: "settled" },
  ],
  purchases: [{ id: "demo-1", pack: "pouch", at: 1_000_000 }],
};
const member: Sender = {
  ...guest,
  address: "g1memberkey",
  home: "g1memberhome",
  playerId: 42,
  accountEmail: "mia@example.com",
};

beforeEach(() => {
  now = 1_765_000_000;
  store = new MemoryStorage();
  sent = [];
  support = new Support({
    store,
    clock: () => now,
    send: async (email) => {
      sent.push(email);
    },
  });
});

describe("support tickets", () => {
  test("a ticket gets the next number, is kept under the player's home and goes to the team", () => {
    const first = support.submit(guest, { topic: "bug", message: "  The crystal stopped mining after a raid.  " });
    expect(first.n).toBe(1);
    const second = support.submit(guest, { topic: "idea", message: "A dark theme for the cave, please!" });
    expect(second.n).toBe(2);
    expect(store.get("support/last")).toBe("2");
    expect(support.tickets("g1guesthome").map((ticket) => ticket.n)).toEqual([1, 2]);
    expect(support.tickets("g1guesthome")[0]).toMatchObject({
      message: "The crystal stopped mining after a raid.",
      address: "g1guestkey",
      email: null,
      matchId: null,
      payment: null,
      at: now,
    });
    // The page lists them newest first.
    expect(second.view.tickets.map((ticket) => [ticket.n, ticket.topic])).toEqual([
      [2, "idea"],
      [1, "bug"],
    ]);
    expect(sent.map((email) => email.subject)).toEqual([
      "[King of the Mine] Ticket #1 · Bug",
      "[King of the Mine] Ticket #2 · Idea",
    ]);
    // No email given: nobody to answer.
    expect(sent[0]!.replyTo).toBeUndefined();
  });

  test("an email account is answered at its email, a guest at the one they give", () => {
    support.submit(member, { topic: "account", message: "My level went back to 1.", email: "other@example.com" });
    expect(sent[0]!.replyTo).toBe("mia@example.com");
    expect(support.view(member).replyTo).toBe("m***@example.com");
    support.submit(guest, { topic: "account", message: "My level went back to 1.", email: " Gus@Example.com " });
    expect(sent[1]!.replyTo).toBe("gus@example.com");
    expect(support.view(guest).replyTo).toBeNull();
  });

  test("a ticket names only the player's own match and payment", () => {
    const out = support.submit(member, {
      topic: "purchase",
      message: "I bought a pouch but have no diamonds.",
      payment: "demo-1",
    });
    expect(support.tickets("g1memberhome")[0]).toMatchObject({ payment: "demo-1", playerId: 42 });
    expect(out.view.purchases).toEqual([{ id: "demo-1", name: "Pouch · 400 diamonds", at: 1_000_000 }]);
    support.submit(member, { topic: "match", message: "My opponent never moved.", matchId: 317 });
    expect(support.tickets("g1memberhome")[1]!.matchId).toBe(317);
    expect(() => support.submit(member, { topic: "match", message: "My opponent never moved.", matchId: 99 })).toThrow(
      "this is not one of your matches",
    );
    expect(() =>
      support.submit(member, { topic: "purchase", message: "I bought a pouch.", payment: "demo-someone-else" }),
    ).toThrow("this is not one of your purchases");
  });

  test("a ticket that cannot be used is refused, and takes no number", () => {
    expect(() => support.submit(guest, { topic: "love", message: "Hello there, team!" })).toThrow(
      "pick what the ticket is about",
    );
    expect(() => support.submit(guest, { topic: "bug", message: " \u0000short \u0007" })).toThrow(
      "write at least 10 characters",
    );
    expect(() => support.submit(guest, { topic: "bug", message: "x".repeat(ticketMessageMax + 1) })).toThrow(
      `a ticket holds ${ticketMessageMax} characters at most`,
    );
    expect(() => support.submit(guest, { topic: "bug", message: "It broke when I tapped.", email: "nope" })).toThrow(
      "this is not an email address",
    );
    expect(store.get("support/last")).toBeNull();
    expect(sent).toHaveLength(0);
  });

  test("a player's list keeps the latest tickets; the page shows ten, with the start of each message", () => {
    for (let i = 0; i < ticketsKept + 3; i++) support.submit(guest, { topic: "other", message: `Ticket number ${i}` });
    const kept = support.tickets("g1guesthome");
    expect(kept).toHaveLength(ticketsKept);
    expect(kept[0]!.n).toBe(4);
    support.submit(guest, { topic: "bug", message: `${"word ".repeat(30)}end` });
    const view = support.view(guest);
    expect(view.tickets).toHaveLength(10);
    expect(view.tickets[0]!.excerpt.length).toBeLessThanOrEqual(80);
    expect(view.tickets[0]!.excerpt.endsWith("…")).toBe(true);
  });

  test("an email that fails leaves the ticket kept", async () => {
    const failing = vi.fn(async () => {
      throw new Error("Mailjet answered 500");
    });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    support = new Support({ store, clock: () => now, send: failing });
    expect(support.submit(guest, { topic: "bug", message: "The shop does not open." }).n).toBe(1);
    await Promise.resolve();
    expect(failing).toHaveBeenCalledOnce();
    expect(support.tickets("g1guesthome")).toHaveLength(1);
    quiet.mockRestore();
  });

  test("the team's email says who wrote, what they name, and the message", () => {
    support.submit(member, {
      topic: "purchase",
      message: "I bought a pouch but have no diamonds.",
      payment: "demo-1",
      matchId: 318,
    });
    const text = sent[0]!.text;
    expect(text).toContain("Ticket #1 · Purchases");
    expect(text).toContain("Player: #42 on chain");
    expect(text).toContain("Key: g1memberkey");
    expect(text).toContain("Answer to: mia@example.com (their account)");
    expect(text).toContain("Match: #318 (settled)");
    expect(text).toContain("Payment: demo-1 · Pouch · 400 diamonds");
    expect(text).toContain("Latest matches: #318, #317");
    expect(text).toContain("I bought a pouch but have no diamonds.");
    expect(text).toContain("Reply to this email");
    const anonymous = ticketEmail({ ...support.tickets("g1memberhome")[0]!, email: null, playerId: null }, guest);
    expect(anonymous.text).toContain("Player: not on chain yet");
    expect(anonymous.text).toContain("Answer to: nobody: no email given");
    expect(anonymous.text).not.toContain("Reply to this email");
  });

  test("a purchase is named by its pack, or by the item an older payment bought", () => {
    expect(purchaseName("minecart")).toBe("Minecart · 6,000 diamonds");
    expect(purchaseName("no-ads")).toBe("No ads");
    expect(purchaseName("gone")).toBe("gone");
  });
});
