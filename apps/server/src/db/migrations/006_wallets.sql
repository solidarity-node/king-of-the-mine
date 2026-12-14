-- Sign-in with a wallet (wallets.ts): the wallets, their keys known only to this server, and the guests whose progress a wallet kept.
CREATE TABLE wallets (
  address text PRIMARY KEY,
  home text NOT NULL,
  created_at bigint NOT NULL
);
CREATE TABLE wallet_keys (
  address text PRIMARY KEY,
  wallet text NOT NULL
);
CREATE TABLE guest_wallets (
  address text PRIMARY KEY,
  wallet text NOT NULL
);
