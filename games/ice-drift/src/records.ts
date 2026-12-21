export const ICE_PATH = '/api/leaderboards/ice-drift';
export const ICE_VERSION = 2;
export const COIN_VALUE = 10;
export const COIN_SPACING = 12;
export const totalScore = (metres: number, coins: number) => Math.floor(metres) + coins * COIN_VALUE;

// Distance in metres, speed in m/s. Shared by the simulation and score validation.
export const speedAt = (metres: number) => 20 + 17 * Math.log1p(metres / 500);
