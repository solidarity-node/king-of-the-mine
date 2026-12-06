import { useEffect, useId, useState } from "react";
import {
  messageOf,
  supportTopicNames,
  supportTopics,
  ticketMessageMax,
  ticketMessageMin,
  type NewTicket,
  type SupportTopic,
  type SupportView,
  type TicketSummary,
} from "@kingofthemine/core";
import { useCaveColors } from "../ui/CaveScene.tsx";
import type { Session } from "../lib/session.ts";
import { useHelpFacts } from "../lib/useHelpFacts.ts";
import { dayText, matchLabel, purchaseLabel, topicAsks, topicIcons, topicNotes } from "./supportText.ts";

// The support page, option C of the mockups
// `mockups/support.html`: two steps. First the topic, in a list; then the
// message, with what that topic needs: the match for Match, the payment for
// Purchases. The game server keeps the ticket and emails it to the team, who
// answer by email. The page says where: the account's email, or the one a
// guest or a wallet gives.

/** A ticket just sent: its number, its topic, and where the team answers. */
interface Sent {
  n: number;
  topic: SupportTopic;
  answerAt: string | null;
}

export function SupportScreen({ session, onBack }: { session: Session; onBack: () => void }) {
  useCaveColors();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  const facts = useHelpFacts(session.server);
  const [view, setView] = useState<SupportView | null>(null);
  const [topic, setTopic] = useState<SupportTopic | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    session.server
      .support()
      .then(setView)
      .catch((failure) => setError(messageOf(failure)));
  }, [session]);

  const back = () => {
    if (topic && !sent) {
      setTopic(null);
      setError(null);
    } else onBack();
  };
  const title = topic && !sent ? supportTopicNames[topic] : "Help & support";

  return (
    <div className="mcard-screen support-screen">
      <header className="mcard-bar">
        <button type="button" className="mcard-back" onClick={back} aria-label="Back">
          ‹
        </button>
        <h1>{title}</h1>
      </header>
      <div className="support-body">
        {sent ? (
          <Done sent={sent} tickets={view?.tickets ?? []} onBack={onBack} />
        ) : topic ? (
          <TicketForm
            session={session}
            topic={topic}
            view={view}
            lengthSeconds={facts?.seconds}
            onChange={() => setTopic(null)}
            onSent={(out, answerAt) => {
              setView(out.view);
              setSent({ n: out.n, topic, answerAt });
              window.scrollTo(0, 0);
            }}
          />
        ) : (
          <>
            <p className="support-lede">What is it about? A real person reads every ticket.</p>
            <ul className="support-topics">
              {supportTopics.map((each) => (
                <li key={each}>
                  <button type="button" onClick={() => setTopic(each)}>
                    <i aria-hidden="true">{topicIcons[each]}</i>
                    <span>
                      <b>{supportTopicNames[each]}</b>
                      <small>{topicNotes[each]}</small>
                    </span>
                    <span className="support-go" aria-hidden="true">
                      ›
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="support-faq">
              <b>New to the game?</b> How to play, at the bottom of the home page, explains a match in one minute.
            </p>
            {error && <p className="error banner">{error}</p>}
            <MyTickets tickets={view?.tickets ?? []} />
          </>
        )}
      </div>
    </div>
  );
}

/** The second step: what the topic needs, the message, where the team answers, and Send. */
function TicketForm({
  session,
  topic,
  view,
  lengthSeconds,
  onChange,
  onSent,
}: {
  session: Session;
  topic: SupportTopic;
  view: SupportView | null;
  lengthSeconds: readonly number[] | undefined;
  onChange: () => void;
  onSent: (out: { n: number; view: SupportView }, answerAt: string | null) => void;
}) {
  const ids = useId();
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  // The match or purchase picked; null until the player picks: the latest one. "" names none.
  const [matchPick, setMatchPick] = useState<string | null>(null);
  const [paymentPick, setPaymentPick] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matches = topic === "match" ? (view?.matches ?? []) : [];
  const purchases = topic === "purchase" ? (view?.purchases ?? []) : [];
  const matchValue = matchPick ?? String(matches[0]?.id ?? "");
  const paymentValue = paymentPick ?? purchases[0]?.id ?? "";
  const length = message.trim().length;
  const ask = topicAsks[topic];

  const send = async () => {
    setSending(true);
    setError(null);
    const given = email.trim();
    const ticket: NewTicket = {
      topic,
      message,
      ...(!view?.replyTo && given ? { email: given } : {}),
      ...(matchValue ? { matchId: Number(matchValue) } : {}),
      ...(paymentValue ? { payment: paymentValue } : {}),
    };
    try {
      onSent(await session.server.sendTicket(ticket), view?.replyTo ?? (given || null));
    } catch (failure) {
      setError(messageOf(failure));
      setSending(false);
    }
  };

  return (
    <form
      className="support-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!sending && length >= ticketMessageMin) void send();
      }}
    >
      <button type="button" className="support-crumb" onClick={onChange}>
        <i aria-hidden="true">{topicIcons[topic]}</i>
        {supportTopicNames[topic]}
        <small>Change</small>
      </button>

      {matches.length > 0 && (
        <>
          <label className="support-label" htmlFor={`${ids}-match`}>
            Which match?
          </label>
          <select
            id={`${ids}-match`}
            className="support-field"
            value={matchValue}
            onChange={(event) => setMatchPick(event.target.value)}
          >
            {matches.map((match) => (
              <option key={match.id} value={String(match.id)}>
                {matchLabel(match, lengthSeconds)}
              </option>
            ))}
            <option value="">Another match</option>
          </select>
        </>
      )}
      {purchases.length > 0 && (
        <>
          <label className="support-label" htmlFor={`${ids}-payment`}>
            Which purchase?
          </label>
          <select
            id={`${ids}-payment`}
            className="support-field"
            value={paymentValue}
            onChange={(event) => setPaymentPick(event.target.value)}
          >
            {purchases.map((purchase) => (
              <option key={purchase.id} value={purchase.id}>
                {purchaseLabel(purchase)}
              </option>
            ))}
            <option value="">A wallet purchase, or another</option>
          </select>
        </>
      )}

      <label className="support-label" htmlFor={`${ids}-message`}>
        {ask.label}
      </label>
      <textarea
        id={`${ids}-message`}
        className="support-field"
        value={message}
        maxLength={ticketMessageMax}
        placeholder={ask.hint}
        onChange={(event) => setMessage(event.target.value)}
      />
      <span className="support-count">
        {length > 0 && length < ticketMessageMin ? `${ticketMessageMin} characters at least · ` : ""}
        {message.length} / {ticketMessageMax}
      </span>

      {view?.replyTo ? (
        <p className="support-reply">
          <span aria-hidden="true">📧</span>
          <span>
            We answer at <b>{view.replyTo}</b>
          </span>
        </p>
      ) : (
        <>
          <label className="support-label" htmlFor={`${ids}-email`}>
            Your email, to get an answer
          </label>
          <input
            id={`${ids}-email`}
            className="support-field"
            type="email"
            autoComplete="email"
            maxLength={254}
            placeholder="Optional"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </>
      )}
      <p className="support-adds">
        Sent with it: your player and your latest matches, to find them fast. Kept by the game server, never on chain.
      </p>

      {error && <p className="error banner">{error}</p>}
      <button type="submit" className="support-send" disabled={sending || length < ticketMessageMin}>
        {sending ? "Sending…" : "Send to support"}
      </button>
    </form>
  );
}

/** After sending: the ticket's number, where the team answers, and the tickets sent. */
function Done({ sent, tickets, onBack }: { sent: Sent; tickets: TicketSummary[]; onBack: () => void }) {
  return (
    <>
      <div className="support-done" role="status">
        <span className="support-tick" aria-hidden="true">
          ✓
        </span>
        <h2>Ticket sent!</h2>
        <span className="support-num">
          #{sent.n} · {supportTopicNames[sent.topic]}
        </span>
        <p>
          {sent.answerAt
            ? `We answer at ${sent.answerAt}.`
            : "We read every ticket. Without an email we cannot answer you, but we look into it."}
        </p>
      </div>
      <MyTickets tickets={tickets} />
      <button type="button" className="support-ghost" onClick={onBack}>
        Back home
      </button>
    </>
  );
}

/** The tickets the player sent, newest first. */
function MyTickets({ tickets }: { tickets: TicketSummary[] }) {
  if (tickets.length === 0) return null;
  const now = Math.floor(Date.now() / 1000);
  return (
    <section className="support-mine" aria-label="Your tickets">
      <h2 className="support-label">Your tickets</h2>
      <ul>
        {tickets.map((ticket) => (
          <li key={ticket.n}>
            <i aria-hidden="true">{topicIcons[ticket.topic]}</i>
            <span>
              <b>
                #{ticket.n} {supportTopicNames[ticket.topic]}
              </b>
              <small>{ticket.excerpt}</small>
            </span>
            <small className="support-day">{dayText(ticket.at, now)}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
