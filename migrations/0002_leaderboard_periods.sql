ALTER TABLE leaderboard_scores ADD COLUMN game_version INTEGER NOT NULL DEFAULT 0;

CREATE TABLE leaderboard_periods (
  game_id TEXT PRIMARY KEY,
  game_version INTEGER NOT NULL,
  week_start TEXT NOT NULL
);

INSERT INTO leaderboard_periods (game_id, game_version, week_start)
VALUES ('elytra-zero', 0, '');

CREATE INDEX leaderboard_period_ranking
  ON leaderboard_scores (game_id, game_version, week_start, score DESC, submitted_at ASC, id ASC);

CREATE TRIGGER leaderboard_clear_expired
AFTER UPDATE OF game_version, week_start ON leaderboard_periods
BEGIN
  DELETE FROM leaderboard_scores
  WHERE game_id = NEW.game_id
    AND (game_version, week_start) < (NEW.game_version, NEW.week_start);
END;

CREATE TRIGGER leaderboard_ignore_expired
BEFORE INSERT ON leaderboard_scores
WHEN (NEW.game_version, NEW.week_start) < (
  SELECT game_version, week_start FROM leaderboard_periods WHERE game_id = NEW.game_id
)
BEGIN
  SELECT RAISE(IGNORE);
END;
