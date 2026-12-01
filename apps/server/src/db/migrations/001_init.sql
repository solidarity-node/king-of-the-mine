-- The game server's data: what it keeps off chain.
-- Nothing here is personal beyond the email of an email account:
-- addresses are public, and no IP is ever written.

-- A device's session: the token its requests carry, the address it proved, when it ends (auth.ts).
CREATE TABLE sessions (
  token text PRIMARY KEY,
  address text NOT NULL,
  expires bigint NOT NULL
);
CREATE INDEX sessions_address ON sessions (address);

-- A player's profile as last read on chain, for when the chain does not answer (progression.ts).
CREATE TABLE profiles (
  address text PRIMARY KEY,
  player_id integer,
  xp bigint NOT NULL,
  level integer NOT NULL,
  level_xp bigint NOT NULL,
  next_level_xp bigint NOT NULL,
  title text NOT NULL,
  frame text NOT NULL
);

-- The level of the bots of each match (bot/pool.ts). The bots' keys are secrets: they stay in the
-- server's data folder, never here.
CREATE TABLE bot_levels (
  match_id integer PRIMARY KEY,
  level smallint NOT NULL
);

-- Sign-in by email (accounts.ts): accounts, the keys not bound on chain yet, the links sent.
CREATE TABLE accounts (
  email text PRIMARY KEY,
  chain_player_id integer NOT NULL DEFAULT 0,
  chain_address text NOT NULL DEFAULT '',
  home text,
  created_at bigint NOT NULL
);
CREATE TABLE account_keys (
  address text PRIMARY KEY,
  email text NOT NULL
);
CREATE TABLE signin_links (
  token_hash text PRIMARY KEY,
  email text NOT NULL,
  from_address text NOT NULL,
  expires bigint NOT NULL
);
CREATE TABLE player_emails (
  player_id integer PRIMARY KEY,
  email text NOT NULL
);
CREATE TABLE guest_emails (
  address text PRIMARY KEY,
  email text NOT NULL
);

-- Where each key's progress is kept: one home for every key of a player (homes.ts).
CREATE TABLE homes (
  address text PRIMARY KEY,
  home text NOT NULL
);
CREATE TABLE player_homes (
  player_id integer PRIMARY KEY,
  home text NOT NULL
);

-- Challenges, medals, nuggets and looks, by home (challenges.ts).
CREATE TABLE challenge_players (
  home text PRIMARY KEY,
  nuggets bigint NOT NULL,
  day integer NOT NULL,
  daily bigint[] NOT NULL,
  daily_ids text[],
  chest_opened boolean NOT NULL,
  streak integer NOT NULL,
  streak_day integer NOT NULL,
  best_streak integer NOT NULL,
  counts bigint[] NOT NULL,
  tiers integer[] NOT NULL,
  tier_at bigint[] NOT NULL,
  owned text[] NOT NULL,
  frame text NOT NULL,
  title text NOT NULL,
  reports jsonb NOT NULL
);
-- The address that last played as each chain player, for the cards of other players.
CREATE TABLE chain_players (
  player_id integer PRIMARY KEY,
  address text NOT NULL
);

-- The best stars of each story level, by home (campaign.ts).
CREATE TABLE campaign_stars (
  home text NOT NULL,
  level integer NOT NULL,
  stars smallint NOT NULL,
  PRIMARY KEY (home, level)
);

-- The shop (shop.ts): premium items last read on chain, items bought with nuggets, what each player wears.
CREATE TABLE shop_players (
  home text PRIMARY KEY,
  premium text[] NOT NULL,
  owned text[] NOT NULL,
  wearing jsonb NOT NULL
);
-- The demo payments: the server's id of the payment, and the number sent to the realm
-- (since 30 November; before, a sha256 fingerprint of the payment was sent instead).
CREATE TABLE shop_payments (
  payment_id text PRIMARY KEY,
  n bigint UNIQUE,
  hash text,
  home text NOT NULL,
  item text NOT NULL,
  at bigint NOT NULL
);
CREATE INDEX shop_payments_home ON shop_payments (home);

-- Numbers that only grow: the last shop payment, the next match and player.
CREATE TABLE counters (
  name text PRIMARY KEY,
  value bigint NOT NULL
);

-- How many times each player clicked in each match (stats.ts).
CREATE TABLE match_clicks (
  match_id integer NOT NULL,
  address text NOT NULL,
  clicks integer NOT NULL,
  PRIMARY KEY (match_id, address)
);

-- The matches (game/games.ts): their players, each match's state as the referee keeps it, and
-- the settled matches whose result is not on chain yet, oldest first.
CREATE TABLE game_players (
  id integer PRIMARY KEY,
  address text NOT NULL UNIQUE,
  name text NOT NULL,
  bot boolean NOT NULL
);
-- status is only what is written: "open", "settled" or "cancelled"; whether an open match is in its
-- lobby, running or over comes from the server's clock.
CREATE TABLE matches (
  id integer PRIMARY KEY,
  status text NOT NULL,
  created_at bigint NOT NULL,
  state jsonb NOT NULL
);
CREATE TABLE unrecorded_matches (
  match_id integer PRIMARY KEY,
  position integer NOT NULL
);
