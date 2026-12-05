-- The experience is the server's count and the day of the last daily win bonus (progression.ts):
-- the server no longer writes `carried`, and the column refused every row without it.
ALTER TABLE experience DROP COLUMN carried;
