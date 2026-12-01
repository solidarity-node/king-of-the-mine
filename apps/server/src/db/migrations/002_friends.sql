-- Friends: each link is kept by both players, by their
-- number on chain: friends, or a request one sent and the other received.
-- Private to the server: nothing of it goes on chain.
CREATE TABLE friends (
  player_id integer NOT NULL,
  friend_id integer NOT NULL,
  state text NOT NULL CHECK (state IN ('friend', 'sent', 'received')),
  since bigint NOT NULL,
  PRIMARY KEY (player_id, friend_id)
);
