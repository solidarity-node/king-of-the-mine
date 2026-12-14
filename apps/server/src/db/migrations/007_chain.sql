-- The chain whose player numbers the server's data holds (chain.ts): one row,
-- written at the first start, and again when the server moves to another chain.
CREATE TABLE chain (
  only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  chain_id text NOT NULL
);
