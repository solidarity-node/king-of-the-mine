import { useState } from "react";
import { messageOf } from "@kingofthemine/core";
import type { Session } from "../lib/session.ts";
import { connectWallet, hasAdena } from "../lib/wallet.ts";

// The sign-in of the welcome page, for a guest: by
// email, with a link and no password, or with the Adena wallet.

/** Which way of signing in is open. */
export type SignInWay = "none" | "email" | "wallet";

/** Where the sign-in link went; in development, the link itself. */
type Sent = { to: string; devLink?: string };

export function SignInSection({
  session,
  sectionRef,
  open,
  onOpen,
  busy,
  onStep,
  onFailed,
}: {
  session: Session;
  /** The section, to bring it above the dock. */
  sectionRef: React.RefObject<HTMLElement | null>;
  open: SignInWay;
  onOpen: (way: SignInWay) => void;
  busy: boolean;
  /** What is going on, shown in the dock; null when nothing is. */
  onStep: (step: string | null) => void;
  onFailed: (error: string | null) => void;
}) {
  // The email and the link sent stay while the ways open and close.
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<Sent | null>(null);
  const toggle = (way: SignInWay) => onOpen(open === way ? "none" : way);

  const sendLink = async () => {
    onFailed(null);
    onStep("Sending the link…");
    try {
      const out = await session.server.startEmailSignIn(email);
      setSent({ to: email.trim(), devLink: out.devLink });
    } catch (failure) {
      onFailed(messageOf(failure));
    } finally {
      onStep(null);
    }
  };

  const wallet = async () => {
    onFailed(null);
    try {
      await connectWallet(onStep);
      location.reload();
    } catch (failure) {
      onFailed(messageOf(failure));
      onStep(null);
    }
  };

  return (
    <section className="vs-sec vs-signin" ref={sectionRef} aria-label="Sign in">
      <h2>
        Sign in
        <small>
          Keep your story and your level on every device, enter the ranking and add friends. Or play as a guest right
          now.
        </small>
      </h2>
      <div className={`welcome-way ${open === "email" ? "open" : ""}`}>
        <button
          type="button"
          className="welcome-toggle"
          aria-expanded={open === "email"}
          onClick={() => toggle("email")}
        >
          <b>With your email</b>
          <small>No password: we email you a link.</small>
        </button>
        {open === "email" && (
          <EmailWay
            email={email}
            onEmail={setEmail}
            sent={sent}
            onAnother={() => setSent(null)}
            busy={busy}
            onSend={() => void sendLink()}
          />
        )}
      </div>

      <div className={`welcome-way ${open === "wallet" ? "open" : ""}`}>
        <button
          type="button"
          className="welcome-toggle"
          aria-expanded={open === "wallet"}
          onClick={() => toggle("wallet")}
        >
          <b>With a wallet</b>
          <small>Adena and a little GNOT: your level and rating belong to your wallet.</small>
        </button>
        {open === "wallet" && (
          <div className="welcome-body">
            {hasAdena() ? (
              <>
                <p>
                  Adena asks you to approve one transaction. It sends 0.1 GNOT to a game key on this device, so that you
                  play without approving every move.
                </p>
                <button type="button" className="btn primary" disabled={busy} onClick={() => void wallet()}>
                  Connect Adena
                </button>
              </>
            ) : (
              <p>
                Install the{" "}
                <a href="https://www.adena.app" target="_blank" rel="noreferrer">
                  Adena wallet
                </a>{" "}
                in this browser, then reload this page.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** The email way, open: the field and its button, or where the link went. */
function EmailWay({
  email,
  onEmail,
  sent,
  onAnother,
  busy,
  onSend,
}: {
  email: string;
  onEmail: (email: string) => void;
  sent: Sent | null;
  onAnother: () => void;
  busy: boolean;
  onSend: () => void;
}) {
  if (sent)
    return (
      <div className="welcome-body" aria-live="polite">
        <p>
          Check your inbox: we sent a link to <b>{sent.to}</b>. Open it on this phone or on any other.
        </p>
        {sent.devLink && (
          <a className="btn small" href={sent.devLink}>
            Open the link (development)
          </a>
        )}
        <button type="button" className="btn ghost small" onClick={onAnother}>
          Use another email
        </button>
      </div>
    );
  return (
    <form
      className="welcome-body"
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
    >
      <input
        type="email"
        required
        autoComplete="email"
        placeholder="you@example.com"
        aria-label="Your email"
        value={email}
        onChange={(event) => onEmail(event.target.value)}
      />
      <button className="btn primary" type="submit" disabled={busy || !email.trim()}>
        Send the link
      </button>
      <small>Your email stays on our server, never on the chain.</small>
    </form>
  );
}
