-- Support tickets: what a player wrote to the team,
-- with what it names. Private to the server, never on chain: a row can be
-- deleted on request. The number of the last ticket is in counters ('support.lastTicket').
CREATE TABLE support_tickets (
  n bigint PRIMARY KEY,
  home text NOT NULL,
  address text NOT NULL,
  player_id integer,
  topic text NOT NULL,
  message text NOT NULL,
  email text,
  match_id integer,
  payment_id text,
  at bigint NOT NULL
);
CREATE INDEX support_tickets_home ON support_tickets (home);
