// Emails sent with Mailjet or Brevo: the sign-in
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

/** The service the server sends emails with, and its keys. */
export type MailService = { kind: "mailjet"; apiKey: string; secretKey: string } | { kind: "brevo"; apiKey: string };

/** The service the environment sets up: Mailjet when both of its keys are set, else Brevo, else none. */
export function mailServiceOf(env: Record<string, string | undefined>): MailService | undefined {
  const { MAILJET_API_KEY: apiKey, MAILJET_SECRET_KEY: secretKey, BREVO_API_KEY: brevoKey } = env;
  if (apiKey && secretKey) return { kind: "mailjet", apiKey, secretKey };
  if (brevoKey) return { kind: "brevo", apiKey: brevoKey };
  return undefined;
}

const senderName = "King of the Mine";

/**
 * Sends an email from `from`. Throws when the service refuses it, with the
 * service's answer for the log, the addresses in it hidden.
 */
export async function sendEmail(service: MailService, from: string | undefined, email: Email): Promise<void> {
  const res =
    service.kind === "mailjet" ? await postToMailjet(service, from, email) : await postToBrevo(service, from, email);
  if (res.ok) return;
  const answer = (await res.text().catch(() => "")).slice(0, 300).replace(/[^\s"'<>@]+@/g, "***@");
  const name = service.kind === "mailjet" ? "Mailjet" : "Brevo";
  throw new Error(`the email could not be sent (${name} answered ${res.status}: ${answer})`);
}

function postToMailjet(service: { apiKey: string; secretKey: string }, from: string | undefined, email: Email) {
  return fetch("https://api.mailjet.com/v3.1/send", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Basic ${Buffer.from(`${service.apiKey}:${service.secretKey}`).toString("base64")}`,
    },
    body: JSON.stringify({
      Messages: [
        {
          From: { Email: from, Name: senderName },
          To: [{ Email: email.to }],
          ...(email.replyTo ? { ReplyTo: { Email: email.replyTo } } : {}),
          Subject: email.subject,
          TextPart: email.text,
          ...(email.html ? { HTMLPart: email.html } : {}),
        },
      ],
    }),
  });
}

function postToBrevo(service: { apiKey: string }, from: string | undefined, email: Email) {
  return fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "api-key": service.apiKey },
    body: JSON.stringify({
      sender: { name: senderName, email: from },
      to: [{ email: email.to }],
      ...(email.replyTo ? { replyTo: { email: email.replyTo } } : {}),
      subject: email.subject,
      textContent: email.text,
      ...(email.html ? { htmlContent: email.html } : {}),
    }),
  });
}
