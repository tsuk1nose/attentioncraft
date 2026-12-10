CREATE TABLE leaderboard_scores (
  id INTEGER PRIMARY KEY,
  game_id TEXT NOT NULL,
  week_start TEXT NOT NULL,
  signature TEXT NOT NULL,
  score INTEGER NOT NULL CHECK (score >= 0),
  submitted_at INTEGER NOT NULL,
  submission_id TEXT NOT NULL,
  UNIQUE (game_id, submission_id)
);

CREATE INDEX leaderboard_week_ranking
  ON leaderboard_scores (game_id, week_start, score DESC, submitted_at ASC, id ASC);
