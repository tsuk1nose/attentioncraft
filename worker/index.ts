import { ICE_PATH, ICE_VERSION } from '../games/ice-drift/src/records';
import { CHARACTER_IDS } from '../shared/characters/types';
import { ELYTRA_GAME_VERSION } from '../games/elytra-zero/src/version';
import {
  ELYTRA_LEADERBOARD_PATH,
  normalizePilotUsage,
  normalizeSignature,
  type Leaderboard,
  type LeaderboardEntry,
} from '../shared/leaderboard';

interface LeaderboardStatement {
  bind(...values: (number | string | null)[]): LeaderboardStatement;
}

interface LeaderboardDatabase {
  prepare(sql: string): LeaderboardStatement;
  batch<T>(statements: LeaderboardStatement[]): Promise<Array<{ results: T[] }>>;
}

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  LEADERBOARD_DB: LeaderboardDatabase;
}

interface StoredEntry {
  signature: string;
  score: number;
  pilot_usage: string;
  peak_kmh: number | null;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const UTC_PLUS_8_OFFSET_MS = 8 * HOUR_MS;
interface Game { id: string; version: number }
const elytra = { id: 'elytra-zero', version: ELYTRA_GAME_VERSION };
const ice = { id: 'ice-drift', version: ICE_VERSION };
const SUBMISSION_ID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

function weekKey(now: number): string {
  const local = new Date(now + UTC_PLUS_8_OFFSET_MS);
  local.setUTCHours(0, 0, 0, 0);
  const daysSinceMonday = (local.getUTCDay() + 6) % 7;
  return new Date(local.getTime() - daysSinceMonday * DAY_MS).toISOString().slice(0, 10);
}

function monthStart(now: number): number {
  const local = new Date(now + UTC_PLUS_8_OFFSET_MS);
  local.setUTCDate(1);
  local.setUTCHours(0, 0, 0, 0);
  return local.getTime() - UTC_PLUS_8_OFFSET_MS;
}

function json(data: unknown, status = 200, headers?: Record<string, string>): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function advancePeriod(game: Game, db: LeaderboardDatabase, week: string, month: number): LeaderboardStatement {
  return db.prepare(`
    INSERT INTO leaderboard_periods (game_id, game_version, week_start, month_start)
    VALUES (?, ?, ?, ?)
    ON CONFLICT (game_id) DO UPDATE
      SET game_version = excluded.game_version, week_start = excluded.week_start, month_start = excluded.month_start
      WHERE (excluded.game_version, excluded.week_start, excluded.month_start) >
            (leaderboard_periods.game_version, leaderboard_periods.week_start, leaderboard_periods.month_start)
  `).bind(game.id, game.version, week, month);
}

function selectRanked(game: Game, db: LeaderboardDatabase, period: string | number): LeaderboardStatement {
  const filter = typeof period === 'string' ? 'week_start = ?' : 'submitted_at >= ?';
  const limit = typeof period === 'string' ? 10 : 3;
  return db.prepare(`
    SELECT signature, score, pilot_usage, peak_kmh FROM (
      SELECT id, signature, score, submitted_at, pilot_usage, peak_kmh,
        ROW_NUMBER() OVER (PARTITION BY signature ORDER BY score DESC, submitted_at ASC, id ASC) AS rank
      FROM leaderboard_scores WHERE game_id = ? AND game_version = ? AND ${filter}
    )
    WHERE rank = 1
    ORDER BY score DESC, submitted_at ASC, id ASC
    LIMIT ?
  `).bind(game.id, game.version, period, limit);
}

function readEntry(row: StoredEntry): LeaderboardEntry {
  return {
    signature: row.signature,
    ...(row.peak_kmh == null ? {} : { peakKmh: row.peak_kmh }),
    score: row.score,
    pilotUsage: normalizePilotUsage(JSON.parse(row.pilot_usage)) ?? [],
  };
}

async function submit(game: Game, request: Request, db: LeaderboardDatabase): Promise<Response> {
  const contentType = request.headers.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (contentType !== 'application/json') return json({ error: 'expected_json' }, 415);

  const payload: unknown = await request.json().catch(() => null);
  if (!payload || typeof payload !== 'object') return json({ error: 'invalid_submission' }, 400);
  const { signature, score, submissionId, gameVersion, peakKmh, pilotUsage } = payload as Record<string, unknown>;
  if (gameVersion !== game.version) return json({ error: 'game_updated' }, 409);
  const name = normalizeSignature(signature);
  if (name === null) return json({ error: 'invalid_signature' }, 400);
  const pilots = normalizePilotUsage(pilotUsage ?? []);
  if (typeof score !== 'number' || !Number.isSafeInteger(score) || score < 0 ||
      typeof submissionId !== 'string' || !SUBMISSION_ID.test(submissionId) || pilots === null) {
    return json({ error: 'invalid_submission' }, 400);
  }

  const peak = game === ice && typeof peakKmh === 'number' ? peakKmh : null;
  if (game === ice && (typeof peak !== 'number' || !Number.isInteger(peak) || peak < 43 || peak > 216 ||
      pilots.length !== 1 || pilots[0].basisPoints !== 10000 ||
      !CHARACTER_IDS.some(id => id === pilots[0].pilotId))) {
    return json({ error: 'invalid_submission' }, 400);
  }
  const now = Date.now();
  const week = weekKey(now);
  const month = monthStart(now);
  const insert = db.prepare(`
    INSERT INTO leaderboard_scores (
      game_id, game_version, week_start, signature, score, submitted_at, submission_id, pilot_usage, peak_kmh
    )
    SELECT game_id, game_version, week_start, ?, ?, ?, ?, ?, ?
    FROM leaderboard_periods
    WHERE game_id = ? AND game_version = ? AND week_start = ? AND month_start = ?
    ON CONFLICT (game_id, submission_id) DO NOTHING
  `).bind(name, score, now, submissionId.toLowerCase(), JSON.stringify(pilots), peak, game.id, game.version, week, month);
  const checkPeriod = db.prepare(`
    SELECT game_id FROM leaderboard_periods
    WHERE game_id = ? AND game_version = ? AND week_start = ? AND month_start = ?
  `).bind(game.id, game.version, week, month);
  const [, , current] = await db.batch([advancePeriod(game, db, week, month), insert, checkPeriod]);
  if (current.results.length === 0) return json({ error: 'game_updated' }, 409);
  return json({ ok: true });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    const game = pathname === ICE_PATH ? ice : pathname === ELYTRA_LEADERBOARD_PATH ? elytra : null;
    if (!game) {
      if (pathname.startsWith('/api/')) return json({ error: 'not_found' }, 404);
      return env.ASSETS.fetch(request);
    }

    try {
      if (request.method === 'GET') {
        const db = env.LEADERBOARD_DB;
        const now = Date.now();
        const week = weekKey(now);
        const month = monthStart(now);
        const selectBest = db.prepare(`
          SELECT signature, score, pilot_usage, peak_kmh FROM leaderboard_scores
          WHERE game_id = ? AND game_version = ?
          ORDER BY score DESC, submitted_at ASC, id ASC
          LIMIT 1
        `).bind(game.id, game.version);
        const [, weekly, monthly, best] = await db.batch<StoredEntry>([
          advancePeriod(game, db, week, month), selectRanked(game, db, week), selectRanked(game, db, month), selectBest,
        ]);
        const board: Leaderboard = {
          entries: weekly.results.map(readEntry),
          monthly: monthly.results.map(readEntry),
          versionBest: best.results[0] ? readEntry(best.results[0]) : null,
        };
        return json(board);
      }
      if (request.method === 'POST') return await submit(game, request, env.LEADERBOARD_DB);
      return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET, POST' });
    } catch (error) {
      console.error('Leaderboard request failed', error);
      return json({ error: 'leaderboard_unavailable' }, 503);
    }
  },
};
