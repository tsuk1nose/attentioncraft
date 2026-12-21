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
          SELECT id FROM (
            SELECT id, score, submitted_at,
              ROW_NUMBER() OVER (PARTITION BY signature ORDER BY score DESC, submitted_at ASC, id ASC) AS rank
            FROM leaderboard_scores
            WHERE game_id = NEW.game_id AND game_version = NEW.game_version
          )
          WHERE rank = 1
          ORDER BY score DESC, submitted_at ASC, id ASC
          LIMIT CASE WHEN NEW.game_id = 'ice-drift' THEN 10 ELSE 1 END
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
          LIMIT CASE WHEN NEW.game_id = 'ice-drift' THEN 10 ELSE 3 END
        )
      )
    );
END;
