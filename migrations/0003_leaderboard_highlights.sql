ALTER TABLE leaderboard_scores ADD COLUMN pilot_usage TEXT NOT NULL DEFAULT '[]';
ALTER TABLE leaderboard_periods ADD COLUMN month_start INTEGER NOT NULL DEFAULT 0;

CREATE INDEX leaderboard_version_ranking
  ON leaderboard_scores (game_id, game_version, score DESC, submitted_at ASC, id ASC);

DROP TRIGGER leaderboard_clear_expired;

CREATE TRIGGER leaderboard_clear_expired
AFTER UPDATE OF game_version, week_start, month_start ON leaderboard_periods
BEGIN
  DELETE FROM leaderboard_scores
  WHERE game_id = NEW.game_id
    AND (
      game_version < NEW.game_version
      OR (
        game_version = NEW.game_version AND week_start < NEW.week_start
        AND id NOT IN (
          SELECT id FROM leaderboard_scores
          WHERE game_id = NEW.game_id AND game_version = NEW.game_version
          ORDER BY score DESC, submitted_at ASC, id ASC
          LIMIT 1
        )
        AND id NOT IN (
          SELECT id FROM (
            SELECT id, score, submitted_at,
              ROW_NUMBER() OVER (PARTITION BY signature ORDER BY score DESC, submitted_at ASC, id ASC) AS rank
            FROM leaderboard_scores
            WHERE game_id = NEW.game_id AND game_version = NEW.game_version
              AND submitted_at >= NEW.month_start
          )
          WHERE rank = 1
          ORDER BY score DESC, submitted_at ASC, id ASC
          LIMIT 3
        )
      )
    );
END;
