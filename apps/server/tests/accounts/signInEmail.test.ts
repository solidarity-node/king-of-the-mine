import { describe, expect, it } from "vitest";
import { signInEmail } from "../../src/accounts/signInEmail.ts";

const link = "https://play.example/?signin=Xr4-q9_z";
const base = { link, appUrl: "https://play.example", minutes: 15 };

describe("the sign-in email", () => {
  it("welcomes a new player and says what the account gives", () => {
    const email = signInEmail({ ...base, isNew: true });
    expect(email.subject).toBe("Confirm your email to start mining");
    expect(email.html).toContain("Welcome to the mine!");
    expect(email.html).toContain("Confirm and play");
    expect(email.html).toContain("With your account");
    expect(email.text).toContain("Confirm and play:\nhttps://play.example/?signin=Xr4-q9_z");
    expect(email.text).toContain("- Your progress, saved: Story, stars and nuggets on every device.");
  });

  it("just gives the link to a player who comes back", () => {
    const email = signInEmail({ ...base, isNew: false });
    expect(email.subject).toBe("Your King of the Mine sign-in link");
    expect(email.html).toContain("Back to the mine");
    expect(email.html).not.toContain("With your account");
    expect(email.text).toContain("Sign in:\nhttps://play.example/?signin=Xr4-q9_z");
    expect(email.text).not.toContain("With your account");
  });

  it("puts the link on the button and as text to copy, and says how long it works", () => {
    for (const isNew of [true, false]) {
      const email = signInEmail({ ...base, isNew });
      expect(email.html!.match(/href="https:\/\/play\.example\/\?signin=Xr4-q9_z"/g)).toHaveLength(2);
      expect(email.html).toContain(">https://play.example/?signin=Xr4-q9_z</a>");
      expect(email.html).toContain("The link works for 15 minutes, once, on any device.");
      expect(email.text).toContain("The link works for 15 minutes, once, on any device.");
      expect(email.text).toContain("Not you? Ignore it: nothing happens without the link.");
    }
  });

  it("takes its pictures and fonts from the app", () => {
    const html = signInEmail({ ...base, isNew: true }).html!;
    for (const file of [
      "logo.png",
      "strongbox.png",
      "raid.png",
      "prospector.png",
      "lilita-one.woff2",
      "fredoka-500.woff2",
    ]) {
      expect(html).toContain(`https://play.example/email/${file}`);
    }
    expect(html).toContain(">play.example</a>");
  });

  it("escapes what it writes in the page", () => {
    const html = signInEmail({ ...base, link: 'https://play.example/?signin=a&b"<c>', isNew: false }).html!;
    expect(html).toContain('href="https://play.example/?signin=a&amp;b&quot;&lt;c&gt;"');
    expect(html).not.toContain('b"<c>');
  });
});
