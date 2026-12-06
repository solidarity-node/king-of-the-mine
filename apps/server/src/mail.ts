// Emails sent with Brevo: the sign-in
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

/** Sends an email with Brevo's API, from `from`; throws when Brevo refuses it. */
export async function sendWithBrevo(apiKey: string, from: string | undefined, email: Email): Promise<void> {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "api-key": apiKey },
    body: JSON.stringify({
      sender: { name: "King of the Mine", email: from },
      to: [{ email: email.to }],
      ...(email.replyTo ? { replyTo: { email: email.replyTo } } : {}),
      subject: email.subject,
      textContent: email.text,
      ...(email.html ? { htmlContent: email.html } : {}),
    }),
  });
  if (!res.ok) throw new Error(`the email could not be sent (Brevo answered ${res.status})`);
}
