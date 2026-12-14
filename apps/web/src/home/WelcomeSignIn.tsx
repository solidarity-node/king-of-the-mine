import { useState } from "react";
import { messageOf } from "@kingofthemine/core";
import type { Session } from "../lib/session.ts";
import { connectWallet, hasAdena } from "../lib/wallet.ts";
import { Sheet } from "../ui/Sheet.tsx";

// The sign-in of the welcome page, for a guest: two doors under the face-off,
// Email (a link, no password) and Wallet (Adena), each opening its sheet.

/** Which sheet is open. */
export type SignInWay = "none" | "email" | "wallet";

/** Where the sign-in link went; in development, the link itself. */
type Sent = { to: string; devLink?: string };

const INK = "#160f24";

/** The two doors, side by side, each saying what it means. */
export function SignInDoors({
  sectionRef,
  onOpen,
}: {
  /** The section, to bring it into view from the ranking. */
  sectionRef: React.RefObject<HTMLElement | null>;
  onOpen: (way: "email" | "wallet") => void;
}) {
  return (
    <section className="vs-doors" ref={sectionRef} aria-label="Sign in">
      <h2>
        Sign in · free<small>Keep your story, climb the ranking, play with friends.</small>
      </h2>
      <div className="vs-door-row">
        <button type="button" className="vs-door email" onClick={() => onOpen("email")}>
          <MailIcon />
          <b>Email</b>
          <small>
            No password.
            <br />A link in your inbox.
          </small>
          <span className="vs-door-go">Sign in</span>
        </button>
        <button type="button" className="vs-door wallet" onClick={() => onOpen("wallet")}>
          <WalletIcon />
          <b>Wallet</b>
          <small>
            Adena. Your rating
            <br />
            on Gno.land.
          </small>
          <span className="vs-door-go">Connect</span>
        </button>
      </div>
    </section>
  );
}

/** The sheet of the open door: the email and its link, or the wallet. What is going on, and what failed, show in it. */
export function SignInSheet({
  session,
  way,
  onClose,
  busy,
  step,
  failed,
  onStep,
  onFailed,
}: {
  session: Session;
  way: SignInWay;
  onClose: () => void;
  busy: boolean;
  /** What is going on; null when nothing is. */
  step: string | null;
  failed: string | null;
  onStep: (step: string | null) => void;
  onFailed: (error: string | null) => void;
}) {
  // The email and the link sent stay while the sheet opens and closes.
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<Sent | null>(null);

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
    <Sheet
      open={way !== "none"}
      title={way === "wallet" ? "Connect a wallet" : "Sign in with email"}
      label="Sign in"
      onClose={onClose}
    >
      <div className="vs-sheet">
        {step && (
          <p className="vs-step" aria-live="polite">
            {step}
          </p>
        )}
        {failed && <p className="error banner">{failed}</p>}
        {way === "wallet" ? (
          <WalletWay busy={busy} onConnect={() => void wallet()} />
        ) : (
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
    </Sheet>
  );
}

/** The email way: the field and its button, or where the link went. */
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
      <p>No password: we email you a link. Open it on this phone or any other, and your story and level follow you.</p>
      <input
        type="email"
        required
        autoComplete="email"
        placeholder="you@example.com"
        aria-label="Your email"
        value={email}
        onChange={(event) => onEmail(event.target.value)}
      />
      <button className="vs-go" type="submit" disabled={busy || !email.trim()}>
        Send me the link
      </button>
      <small>Your email stays on our server, never on the chain.</small>
    </form>
  );
}

/** The wallet way: what Adena asks, and its button; or where to get Adena. */
function WalletWay({ busy, onConnect }: { busy: boolean; onConnect: () => void }) {
  if (!hasAdena())
    return (
      <div className="welcome-body">
        <p>
          Install the{" "}
          <a href="https://www.adena.app" target="_blank" rel="noreferrer">
            Adena wallet
          </a>{" "}
          in this browser, then reload this page. Your level and rating will belong to your wallet, on Gno.land.
        </p>
      </div>
    );
  return (
    <div className="welcome-body">
      <p>
        Adena asks you to sign a message: free, no transaction, no GNOT. A game key on this device then plays for your
        wallet, without asking for every move. Your level and rating belong to your wallet, on Gno.land.
      </p>
      <button type="button" className="vs-go wallet" disabled={busy} onClick={onConnect}>
        Connect Adena
      </button>
    </div>
  );
}

/** A letter, for the email door. Decorative. */
function MailIcon() {
  return (
    <svg className="vs-door-art" viewBox="0 0 48 48" aria-hidden="true">
      <rect x="4" y="11" width="40" height="28" rx="5" fill="#fff6e0" stroke={INK} strokeWidth="4" />
      <path d="M6 14 L24 28 L42 14" fill="none" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <circle cx="38" cy="12" r="6" fill="#e05a4f" stroke={INK} strokeWidth="3" />
    </svg>
  );
}

/** A wallet with a gold flap, for the wallet door. Decorative. */
function WalletIcon() {
  return (
    <svg className="vs-door-art" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M8 14 L32 6 L35 14" fill="#c98a22" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <rect x="4" y="13" width="38" height="28" rx="6" fill="#2b4f9e" stroke={INK} strokeWidth="4" />
      <rect x="28" y="22" width="16" height="11" rx="4" fill="#8fc4ff" stroke={INK} strokeWidth="4" />
      <circle cx="34" cy="27.5" r="2.6" fill={INK} />
    </svg>
  );
}
