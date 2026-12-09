import { afterEach, describe, expect, it, vi } from "vitest";
import { mailjetKeysOf, sendEmail } from "../src/mail.ts";

const keys = { apiKey: "k", secretKey: "s" };
const email = {
  to: "ann@example.com",
  subject: "Your link",
  text: "Open it",
  html: "<p>Open it</p>",
  replyTo: "bob@example.com",
};

/** Replaces fetch with one that answers `status` and `body`, and returns the requests it got. */
function answering(status: number, body: string) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(body, { status });
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("emails sent with Mailjet", () => {
  it("are on when both of Mailjet's keys are set", () => {
    expect(mailjetKeysOf({ MAILJET_API_KEY: "k", MAILJET_SECRET_KEY: "s" })).toEqual(keys);
    expect(mailjetKeysOf({ MAILJET_API_KEY: "k" })).toBeUndefined();
    expect(mailjetKeysOf({ MAILJET_SECRET_KEY: "s" })).toBeUndefined();
    expect(mailjetKeysOf({})).toBeUndefined();
  });

  it("go through Mailjet's API, signed with both keys, and track nothing", async () => {
    const calls = answering(200, '{"Messages":[{"Status":"success"}]}');
    await sendEmail(keys, "team@example.com", email);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://api.mailjet.com/v3.1/send");
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(
      `Basic ${Buffer.from("k:s").toString("base64")}`,
    );
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      Messages: [
        {
          From: { Email: "team@example.com", Name: "King of the Mine" },
          To: [{ Email: "ann@example.com" }],
          ReplyTo: { Email: "bob@example.com" },
          Subject: "Your link",
          TextPart: "Open it",
          HTMLPart: "<p>Open it</p>",
          TrackOpens: "disabled",
          TrackClicks: "disabled",
        },
      ],
    });
  });

  it("throw with Mailjet's answer, its addresses hidden, when Mailjet refuses", async () => {
    answering(400, '{"ErrorMessage":"\\"ann@example.com\\" is an invalid email address."}');
    const refused = sendEmail(keys, "team@example.com", email);
    await expect(refused).rejects.toThrow('Mailjet answered 400: {"ErrorMessage":"\\"***@example.com\\" is an invalid');
    await expect(refused).rejects.not.toThrow("ann@");
  });
});
