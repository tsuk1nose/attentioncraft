import {
  ELYTRA_LEADERBOARD_PATH,
  normalizeSignature,
  type LeaderboardEntry,
  type WeeklyLeaderboard,
} from '../shared/leaderboard';

interface LeaderboardStatement {
  bind(...values: (number | string)[]): LeaderboardStatement;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  LEADERBOARD_DB: { prepare(sql: string): LeaderboardStatement };
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const TAIPEI_OFFSET_MS = 8 * HOUR_MS;
const GAME_ID = 'elytra-zero';
const SUBMISSION_ID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

function weekKey(now: number): string {
  const local = new Date(now + TAIPEI_OFFSET_MS);
  local.setUTCHours(0, 0, 0, 0);
  const daysSinceMonday = (local.getUTCDay() + 6) % 7;
  return new Date(local.getTime() - daysSinceMonday * DAY_MS).toISOString().slice(0, 10);
}

function json(data: unknown, status = 200, headers?: Record<string, string>): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

async function submit(request: Request, db: Env['LEADERBOARD_DB']): Promise<Response> {
  const contentType = request.headers.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (contentType !== 'application/json') return json({ error: 'expected_json' }, 415);

  const payload: unknown = await request.json().catch(() => null);
  if (!payload || typeof payload !== 'object') return json({ error: 'invalid_submission' }, 400);
  const { signature, score, submissionId } = payload as Record<string, unknown>;
  const name = normalizeSignature(signature);
  if (name === null) return json({ error: 'invalid_signature' }, 400);
  if (typeof score !== 'number' || !Number.isSafeInteger(score) || score < 0 ||
      typeof submissionId !== 'string' || !SUBMISSION_ID.test(submissionId)) {
    return json({ error: 'invalid_submission' }, 400);
  }

  const now = Date.now();
  await db.prepare(`
    INSERT INTO leaderboard_scores (game_id, week_start, signature, score, submitted_at, submission_id)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (game_id, submission_id) DO NOTHING
  `).bind(GAME_ID, weekKey(now), name, score, now, submissionId.toLowerCase()).run();
  return json({ ok: true });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname !== ELYTRA_LEADERBOARD_PATH) {
      if (pathname.startsWith('/api/')) return json({ error: 'not_found' }, 404);
      return env.ASSETS.fetch(request);
    }

    try {
      if (request.method === 'GET') {
        const { results } = await env.LEADERBOARD_DB.prepare(`
          SELECT signature, score FROM leaderboard_scores
          WHERE game_id = ? AND week_start = ?
          ORDER BY score DESC, submitted_at ASC, id ASC
          LIMIT 10
        `).bind(GAME_ID, weekKey(Date.now())).all<LeaderboardEntry>();
        const board: WeeklyLeaderboard = { entries: results };
        return json(board);
      }
      if (request.method === 'POST') return await submit(request, env.LEADERBOARD_DB);
      return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET, POST' });
    } catch (error) {
      console.error('Leaderboard request failed', error);
      return json({ error: 'leaderboard_unavailable' }, 503);
    }
  },
};
