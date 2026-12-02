-- Each player's experience, counted by the server under their home since 2 December
-- (progression.ts): the day of their last daily win bonus, and
-- whether the chain has the experience they gained as a guest. A player of the chain has
-- the same experience there; a guest has it here only.
CREATE TABLE experience (
  home text PRIMARY KEY,
  xp bigint NOT NULL,
  win_day integer NOT NULL,
  carried boolean NOT NULL
);
