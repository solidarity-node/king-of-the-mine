import type { MatchInvite, MatchView } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  clockText,
  countdownAt,
  endText,
  hurry,
  inviteText,
  leadText,
  matchTitle,
  rankedMatch,
  timeLeft,
  watchedLeadText,
} from "../../src/match/matchText.ts";
import { matchCampaign, matchView } from "../fixtures.ts";

/** Match 4, a short duel. */
const match = (fields: Partial<MatchView>) => matchView({ id: 4, ...fields });

describe("leadText", () => {
  it("says who leads and by how many gems", () => {
    expect(leadText(12_000, 0, false, "Bob")).toBe("You lead +12");
    expect(leadText(12_000, 0, true, "Bob")).toBe("Your team leads +12");
    expect(leadText(0, 3000, false, "Bob")).toBe("Bob leads +3");
    expect(leadText(0, 3000, true, "Bob")).toBe("They lead +3");
  });

  it("calls a tie under one milli-gem", () => {
    expect(leadText(5000, 5000, false, "Bob")).toBe("Tied");
    expect(leadText(5000.5, 5000, false, "Bob")).toBe("Tied");
  });

  it("compares the gems the scores show, so that it never reads +0", () => {
    // 5.4 and 4.6 gems both show as 5.
    expect(leadText(5_400, 4_600, false, "Bob")).toBe("Tied");
    expect(leadText(5_600, 4_400, false, "Bob")).toBe("You lead +2");
    expect(leadText(4_400, 5_600, true, "Bob")).toBe("They lead +2");
  });

  it("names both sides for a spectator", () => {
    expect(watchedLeadText(12_000, 0, "Ann", "Bob")).toBe("Ann leads +12");
    expect(watchedLeadText(0, 3_000, "Team 1", "Team 2")).toBe("Team 2 leads +3");
    expect(watchedLeadText(5_400, 4_600, "Ann", "Bob")).toBe("Tied");
  });
});

describe("the match's title and clock", () => {
  it("titles a story level, or a match by its number, format and length", () => {
    expect(matchTitle(match({}), [180, 300, 900])).toBe("Match #4 · 1v1 · 3 min");
    expect(matchTitle(match({}), undefined)).toBe("Match #4 · 1v1 · Short");
    expect(matchTitle(match({ campaign: matchCampaign({ level: 3 }) }), undefined)).toBe("Story · level 3");
  });

  it("counts until the end, until the start, or shows nothing left", () => {
    expect(timeLeft(match({ status: "running", endAt: 200 }), 100)).toBe("1:40");
    expect(timeLeft(match({ status: "starting", startAt: 105 }), 100)).toBe("5 s");
    expect(timeLeft(match({ status: "ended" }), 100)).toBe("0 s");
  });

  it("turns red in the last 30 seconds", () => {
    expect(hurry(match({ endAt: 129 }), 100)).toBe(true);
    expect(hurry(match({ endAt: 130 }), 100)).toBe(false);
    expect(hurry(match({ status: "ended", endAt: 101 }), 100)).toBe(false);
  });

  it("says where a match off the arena stands", () => {
    expect(clockText(match({ status: "lobby", lobbyDeadline: 110 }), 100)).toBe("Lobby closes in 10 s");
    expect(clockText(match({ status: "starting", startAt: 103 }), 100)).toBe("Starts in 3 s");
    expect(clockText(match({ status: "running", endAt: 160 }), 100)).toBe("⏱ 1:00");
    expect(clockText(match({ status: "ended", surrenderTeam: 1 }), 100)).toBe("Game over!");
    expect(clockText(match({ status: "ended" }), 100)).toBe("Time's up!");
    expect(clockText(match({ status: "settled" }), 100)).toBe("Finished");
    expect(clockText(match({ status: "cancelled" }), 100)).toBe("");
  });

  it("counts down from the moment the start is known, then shows Go! for a second", () => {
    expect(countdownAt(match({ status: "lobby", startAt: 0 }), 100)).toBeNull();
    expect(countdownAt(match({ status: "starting", startAt: 103 }), 100)).toBe(3);
    expect(countdownAt(match({ status: "running", startAt: 99.5 }), 100)).toBe(-0.5);
    expect(countdownAt(match({ status: "running", startAt: 99 }), 100)).toBeNull();
    expect(countdownAt(match({ status: "ended", startAt: 100 }), 100)).toBeNull();
  });

  it("stamps one end on the arena, the crystal and the clock", () => {
    expect(endText(match({ status: "ended" }))).toBe("Time's up!");
    expect(endText(match({ status: "ended", surrenderTeam: 0 }))).toBe("Game over!");
  });

  it("reads whether a match is ranked from the chain, once it has the result", () => {
    expect(rankedMatch(match({ recorded: false, onChain: true }))).toBe(true);
    expect(rankedMatch(match({ recorded: true, ranked: false, onChain: true }))).toBe(false);
    expect(rankedMatch(match({}))).toBe(false);
  });
});

describe("inviteText", () => {
  const invite = (fields: Partial<MatchInvite>): MatchInvite => ({
    from: 1,
    fromName: "ann",
    to: [2, 3],
    names: ["bob", "cid"],
    team: 1,
    declined: [],
    pending: 0,
    ...fields,
  });

  it("waits for the friends who have not answered", () => {
    expect(inviteText(invite({ pending: 1, declined: [3] }))).toBe(
      "Waiting for bob: they see your invite on their home page. Nobody else can take the seat.",
    );
  });

  it("names the friends who said no", () => {
    expect(inviteText(invite({ declined: [2, 3] }))).toBe(
      "bob and cid said not now. Fill the seats with bots, or leave.",
    );
  });

  it("says the friend came", () => {
    expect(inviteText(invite({}))).toBe("Your friend is here: fill the other team with bots to start.");
  });
});
