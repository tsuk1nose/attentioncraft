import { CHARACTER_IDS } from './characters/types';

export const ELYTRA_LEADERBOARD_PATH = '/api/leaderboards/elytra-zero';
export const SIGNATURE_MIN = 2;
export const SIGNATURE_MAX = 32;

export const ELYTRA_DAVID_ID = 'chenzong';
const PILOT_IDS = new Set<string>([...CHARACTER_IDS, ELYTRA_DAVID_ID]);

export interface PilotUsage {
  pilotId: string;
  basisPoints: number;
}

export interface LeaderboardEntry {
  signature: string;
  score: number;
  peakKmh?: number;
  distance?: number;
  coins?: number;
  pilotUsage: PilotUsage[];
}

export interface IceLeaderboard extends Leaderboard {
  version: LeaderboardEntry[];
}

export type ElytraLeaderboard = Leaderboard;

export interface Leaderboard {
  entries: LeaderboardEntry[];
  monthly: LeaderboardEntry[];
  versionBest: LeaderboardEntry | null;
}

export function normalizePilotUsage(value: unknown): PilotUsage[] | null {
  if (!Array.isArray(value) || value.length > 3) return null;
  const usage: PilotUsage[] = [];
  let total = 0;
  for (const item of value) {
    if (!item || typeof item !== 'object') return null;
    const { pilotId, basisPoints } = item as Record<string, unknown>;
    if (typeof pilotId !== 'string' || !PILOT_IDS.has(pilotId) ||
        typeof basisPoints !== 'number' || !Number.isInteger(basisPoints) ||
        basisPoints < 0 || usage.some((entry) => entry.pilotId === pilotId)) return null;
    total += basisPoints;
    if (total > 10000) return null;
    usage.push({ pilotId, basisPoints });
  }
  return usage.sort((a, b) => b.basisPoints - a.basisPoints);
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
