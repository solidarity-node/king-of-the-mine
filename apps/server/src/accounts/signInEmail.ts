// The sign-in email: a letter on paper under a dark band with the crowned
// name, like the app's cards. The same link signs up a new player and signs in
// one who comes back: the first is welcomed and told what the account gives,
// the second just gets the link. Built with tables and inline styles, which
// every mail app reads; the pictures and fonts are the app's (public/email,
// made by apps/web/scripts/email-images.ts), and the mail apps that load no
// fonts fall back to the system's.

import type { Email } from "../mail.ts";

export interface SignInEmailInput {
  /** The sign-in link. */
  link: string;
  /** The app's address, where the pictures and fonts are. */
  appUrl: string;
  /** The email has no account yet: a new player. */
  isNew: boolean;
  /** How long the link works. */
  minutes: number;
}

const ink = "#160f24";
const inkMuted = "#6b6273";
const purple = "#5b2fa0";
const titleFont = "'Lilita One','Arial Black',Arial,sans-serif";
const bodyFont = "Fredoka,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** What the account gives a new player: a drawing of public/email, a name, a line. */
const perks = [
  { art: "strongbox", name: "Your progress, saved", line: "Story, stars and nuggets on every device." },
  { art: "raid", name: "Ranked matches", line: "Climb the ranking with every win." },
  { art: "prospector", name: "Friends", line: "Add friends and play with them." },
] as const;

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The sign-in email to a player, without its recipient. */
export function signInEmail({ link, appUrl, isNew, minutes }: SignInEmailInput): Omit<Email, "to"> {
  const words = isNew
    ? {
        subject: "Confirm your email to start mining",
        preview: "Your account is one tap away: your story, ranked matches and friends.",
        title: "Welcome to the mine!",
        lede: "Hi miner, confirm your email and your account is ready. No password to remember: this link is your key.",
        button: "Confirm and play",
      }
    : {
        subject: "Your King of the Mine sign-in link",
        preview: `Tap to sign in. The link works for ${minutes} minutes, once.`,
        title: "Back to the mine",
        lede: "Here is your link to sign in. No password to remember: this link is your key.",
        button: "Sign in",
      };
  const life = `The link works for ${minutes} minutes, once, on any device.`;
  const why =
    "You get this email because someone typed this address in King of the Mine. Not you? Ignore it: nothing happens without the link.";
  const host = new URL(appUrl).host;

  const text = [
    words.title,
    words.lede,
    `${words.button}:\n${link}`,
    life,
    ...(isNew ? [`With your account:\n${perks.map((p) => `- ${p.name}: ${p.line}`).join("\n")}`] : []),
    why,
    `King of the Mine · a strategy game on Gno.land\n${appUrl}`,
  ].join("\n\n");

  return { subject: words.subject, text, html: letter({ ...words, life, why, host, link, appUrl, isNew }) };
}

function letter(w: {
  subject: string;
  preview: string;
  title: string;
  lede: string;
  button: string;
  life: string;
  why: string;
  host: string;
  link: string;
  appUrl: string;
  isNew: boolean;
}): string {
  const app = escapeHtml(w.appUrl);
  const link = escapeHtml(w.link);
  const table = `role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"`;
  const perkRows = perks
    .map(
      (p) => `
<tr><td style="padding-top:12px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="44" height="44" align="center" valign="middle" bgcolor="#f1e6ff" style="width:44px;height:44px;border:2px solid ${ink};border-radius:12px;background:#f1e6ff;"><img src="${app}/email/${p.art}.png" width="36" height="36" alt="" style="display:block;border:0;width:36px;height:36px;"></td>
<td valign="middle" style="padding-left:12px;font-family:${bodyFont};font-weight:500;font-size:14px;line-height:1.35;color:${inkMuted};"><strong style="display:block;font-weight:700;font-size:15px;color:${ink};">${escapeHtml(p.name)}</strong>${escapeHtml(p.line)}</td>
</tr></table>
</td></tr>`,
    )
    .join("");
  const perksBlock = w.isNew
    ? `
<tr><td style="padding-top:20px;"><div style="border-top:2px dashed #d8ccb8;font-size:0;line-height:0;">&nbsp;</div></td></tr>
<tr><td style="padding-top:16px;font-family:${bodyFont};font-weight:700;font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:${inkMuted};">With your account</td></tr>${perkRows}`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${escapeHtml(w.subject)}</title>
<style>
@font-face { font-family: "Lilita One"; font-weight: 400; src: url("${app}/email/lilita-one.woff2") format("woff2"); }
@font-face { font-family: "Fredoka"; font-weight: 500; src: url("${app}/email/fredoka-500.woff2") format("woff2"); }
@font-face { font-family: "Fredoka"; font-weight: 700; src: url("${app}/email/fredoka-700.woff2") format("woff2"); }
:root { color-scheme: light only; }
body { margin: 0; padding: 0; }
@media (max-width: 480px) { .letter { padding-left: 18px !important; padding-right: 18px !important; } }
</style>
</head>
<body style="margin:0;padding:0;background:#efe7da;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(w.preview)}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>
<table ${table} bgcolor="#efe7da" style="background:#efe7da;">
<tr><td align="center" style="padding:24px 12px 32px;">
<table ${table} style="max-width:480px;">
<tr><td align="center" bgcolor="#2a1c40" style="padding:18px 20px 14px;background:#2a1c40;background-image:radial-gradient(ellipse at 50% 0%,#4b3170,#2a1c40 60%,${ink});border:3px solid ${ink};border-bottom:0;border-radius:20px 20px 0 0;">
<a href="${app}" style="text-decoration:none;"><img src="${app}/email/logo.png" width="200" height="62" alt="King of the Mine" style="display:block;border:0;width:200px;height:62px;color:#ffd86b;font-family:${titleFont};font-size:24px;"></a>
</td></tr>
<tr><td class="letter" bgcolor="#fffaf2" style="padding:24px 24px 26px;background:#fffaf2;border:3px solid ${ink};border-bottom-width:8px;border-radius:0 0 20px 20px;">
<table ${table}>
<tr><td style="font-family:${titleFont};font-weight:400;font-size:28px;line-height:1.15;color:${purple};"><h1 style="margin:0;font:inherit;color:inherit;">${escapeHtml(w.title)}</h1></td></tr>
<tr><td style="padding:10px 0 20px;font-family:${bodyFont};font-weight:500;font-size:16px;line-height:1.5;color:${ink};">${escapeHtml(w.lede)}</td></tr>
<tr><td>
<table ${table}><tr>
<td align="center" bgcolor="#f2c14e" style="border:3px solid ${ink};border-bottom-width:7px;border-radius:14px;background:#f2c14e;background-image:linear-gradient(#ffe38f,#f2c14e);">
<a href="${link}" style="display:block;padding:14px 16px;font-family:${titleFont};font-weight:400;font-size:21px;line-height:1.2;color:${ink};text-decoration:none;">${escapeHtml(w.button)}</a>
</td></tr></table>
</td></tr>
<tr><td align="center" style="padding-top:12px;font-family:${bodyFont};font-weight:500;font-size:13px;line-height:1.4;color:${inkMuted};">${escapeHtml(w.life)}</td></tr>${perksBlock}
<tr><td style="padding-top:20px;font-family:${bodyFont};font-weight:500;font-size:12px;line-height:1.45;color:${inkMuted};word-break:break-all;">Button not working? Copy this link into your browser:<br><a href="${link}" style="color:${purple};text-decoration:underline;">${link}</a></td></tr>
</table>
</td></tr>
<tr><td align="center" style="padding:20px 16px 0;font-family:${bodyFont};font-weight:500;font-size:12px;line-height:1.5;color:#8a7f74;">${escapeHtml(w.why)}<br><br>King of the Mine · a strategy game on Gno.land<br><a href="${app}" style="color:#6b5a8a;text-decoration:underline;">${escapeHtml(w.host)}</a></td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
