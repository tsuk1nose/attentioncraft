export const ELYTRA_LEADERBOARD_PATH = '/api/leaderboards/elytra-zero';
export const SIGNATURE_MIN = 2;
export const SIGNATURE_MAX = 32;

export interface LeaderboardEntry {
  signature: string;
  score: number;
}

export interface WeeklyLeaderboard {
  entries: LeaderboardEntry[];
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function normalizeSignature(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const signature = value.trim();
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(signature)) return null;
  let length = 0;
  for (const _segment of segmenter.segment(signature)) {
    if (++length > SIGNATURE_MAX) return null;
  }
  return length >= SIGNATURE_MIN ? signature : null;
}
