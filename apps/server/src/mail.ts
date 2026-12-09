// Emails sent with Mailjet: the sign-in
// links, and the support tickets sent to the team.

/** An email to send: plain text, and HTML when there is some. */
export interface Email {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Where an answer goes: the player who wrote a support ticket. */
  replyTo?: string;
}

/** The two keys of Mailjet's API. */
export interface MailjetKeys {
  apiKey: string;
  secretKey: string;
}

/** Mailjet's keys from the environment, when both are set. */
export function mailjetKeysOf(env: Record<string, string | undefined>): MailjetKeys | undefined {
  const { MAILJET_API_KEY: apiKey, MAILJET_SECRET_KEY: secretKey } = env;
  return apiKey && secretKey ? { apiKey, secretKey } : undefined;
}

/**
 * Sends an email from `from` with Mailjet. Throws when Mailjet refuses it,
 * with Mailjet's answer for the log, the addresses in it hidden. Nothing is
 * tracked, whatever the Mailjet account says: tracking clicks sends every
 * link through Mailjet's own address, a sign-in link included, and tracking
 * opens notes who reads the email.
 */
export async function sendEmail(keys: MailjetKeys, from: string | undefined, email: Email): Promise<void> {
  const res = await fetch("https://api.mailjet.com/v3.1/send", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Basic ${Buffer.from(`${keys.apiKey}:${keys.secretKey}`).toString("base64")}`,
    },
    body: JSON.stringify({
      Messages: [
        {
          From: { Email: from, Name: "King of the Mine" },
          To: [{ Email: email.to }],
          ...(email.replyTo ? { ReplyTo: { Email: email.replyTo } } : {}),
          Subject: email.subject,
          TextPart: email.text,
          ...(email.html ? { HTMLPart: email.html } : {}),
          TrackOpens: "disabled",
          TrackClicks: "disabled",
        },
      ],
    }),
  });
  if (res.ok) return;
  const answer = (await res.text().catch(() => "")).slice(0, 300).replace(/[^\s"'<>@]+@/g, "***@");
  throw new Error(`the email could not be sent (Mailjet answered ${res.status}: ${answer})`);
}
