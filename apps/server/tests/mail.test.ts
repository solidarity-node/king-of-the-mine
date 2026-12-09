import { afterEach, describe, expect, it, vi } from "vitest";
import { mailServiceOf, sendEmail } from "../src/mail.ts";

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

describe("the email service", () => {
  it("is Mailjet when both of its keys are set, else Brevo, else none", () => {
    expect(mailServiceOf({ MAILJET_API_KEY: "k", MAILJET_SECRET_KEY: "s", BREVO_API_KEY: "b" })).toEqual({
      kind: "mailjet",
      apiKey: "k",
      secretKey: "s",
    });
    expect(mailServiceOf({ MAILJET_API_KEY: "k", BREVO_API_KEY: "b" })).toEqual({ kind: "brevo", apiKey: "b" });
    expect(mailServiceOf({ MAILJET_API_KEY: "k" })).toBeUndefined();
    expect(mailServiceOf({})).toBeUndefined();
  });

  it("sends with Mailjet's API, signed with both keys", async () => {
    const calls = answering(200, '{"Messages":[{"Status":"success"}]}');
    await sendEmail({ kind: "mailjet", apiKey: "k", secretKey: "s" }, "team@example.com", email);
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
        },
      ],
    });
  });

  it("sends with Brevo's API", async () => {
    const calls = answering(201, '{"messageId":"1"}');
    await sendEmail({ kind: "brevo", apiKey: "b" }, "team@example.com", {
      to: "ann@example.com",
      subject: "S",
      text: "T",
    });
    expect(calls[0]!.url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((calls[0]!.init.headers as Record<string, string>)["api-key"]).toBe("b");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      sender: { name: "King of the Mine", email: "team@example.com" },
      to: [{ email: "ann@example.com" }],
      subject: "S",
      textContent: "T",
    });
  });

  it("throws with the service's answer, its addresses hidden, when the service refuses", async () => {
    answering(400, '{"ErrorMessage":"\\"ann@example.com\\" is an invalid email address."}');
    const refused = sendEmail({ kind: "mailjet", apiKey: "k", secretKey: "s" }, "team@example.com", email);
    await expect(refused).rejects.toThrow('Mailjet answered 400: {"ErrorMessage":"\\"***@example.com\\" is an invalid');
    await expect(refused).rejects.not.toThrow("ann@");
  });
});
