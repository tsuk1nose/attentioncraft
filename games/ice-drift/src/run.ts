import { playTone } from '@shared/audio/synth';
import { COIN_SPACING, speedAt, totalScore } from './records';

export const centre = (s: number) => 11 * Math.sin(s / 39) + 5 * Math.sin(s / 23);
export const height = (s: number) => 4 * Math.sin(s / 44) - 2 * Math.sin(s / 26);
export const clamp = (x: number, max: number) => Math.max(-max, Math.min(max, x));
// Keep each encounter within the generated track window even on very long runs.
const encounterSpeed = (s: number) => Math.min(speedAt(s), 96);
export const realms = [
  { name: '极地雪原', biome: 'snow' },
  { name: '云杉森林', biome: 'forest' },
  { name: '风车草原', biome: 'meadow' },
  { name: '赤砂荒漠', biome: 'desert' },
  { name: '熔岩深渊', biome: 'lava' },
  { name: '樱花山谷', biome: 'cherry' },
  { name: '冰晶峡谷', biome: 'glacier' },
  { name: '星穹浮岛', biome: 'stars' },
] as const;
export type Biome = (typeof realms)[number]['biome'];
function needsPortal(index: number) {
  const biome = realms[index].biome;
  return biome === 'lava' || biome === 'stars';
}
const realmLength = () => 500 + Math.floor(Math.random() * 1501);
export const cliffHeight = 20;
export const climb = 74;
export const smooth = (t: number) => {
  const a = Math.max(0, Math.min(t, 1));
  return a * a * (3 - 2 * a);
};
export const laneWidth = 4;
export const roadHalfWidth = laneWidth * 1.5;
// Keep the outer edge fixed and reopen the inner edge one tile at a time.
export function landingOffset(x: number, after: number) {
  const tiles = Math.floor((Math.max(0, Math.floor(after)) * (laneWidth * 2)) / 12);
  return Math.sign(x) * Math.max(0, laneWidth - tiles / 2);
}
type Kind = 'boundary' | 'cliff' | 'portal' | 'rock' | 'spire' | 'hole' | 'jump';
export interface Gate {
  s: number;
  x: number;
  kind: Kind;
  length: number;
  done: boolean;
}

const hit = { freq: 180, endFreq: 35, duration: 0.28, type: 'sawtooth' as const };
const bounce = { freq: 180, endFreq: 980, duration: 0.35 };
const portalTone = { freq: 600, endFreq: 1300, duration: 0.2 };
const land = { freq: 110, endFreq: 45, duration: 0.16 };

const chime = { freq: 880, endFreq: 1568, duration: 0.12, volume: 0.045 };
export const coinSlots = 16;

export class Run {
  coins = 0;
  get score() {
    return totalScore(this.s, this.coins);
  }
  // Fixed-size ring of pickups. Each slot is recycled once the boat passes it.
  pickups = Array.from({ length: coinSlots }, () => ({ s: 0, x: 0, lift: 0, visible: false }));
  private cursor = 0;
  private trailStart = 0;
  private trailEnd = 0;
  private trailLength = 0;
  private trailIndex = 0;
  lastCoinAt = -Infinity;
  lastCoinX = 0;
  gates: Gate[] = [];
  s = 0;
  x = 0;
  target = 0;
  vx = 0;
  speed = speedAt(0);
  peak = this.speed;
  private collided = false;
  jump = 0;
  lift = 0;
  realm = 0;
  enteredAt = -Infinity;
  get destination() {
    return (this.realm + 1) % realms.length;
  }
  // The 499 m generation window contains at most one upcoming 500+ m boundary.
  biomeAt(s: number): Biome {
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i];
      if (g.kind !== 'boundary') continue;
      if (!g.done && s >= g.s) return realms[this.destination].biome;
      if (g.done && s < g.s) return realms[(this.realm + realms.length - 1) % realms.length].biome;
    }
    return realms[this.realm].biome;
  }
  cliff?: Gate;
  overhead = 0;
  // Keep each ramp on the upper level right up to its last vertex.
  elevation(s: number, upper = false) {
    let y = height(s);
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i];
      if (g.kind === 'cliff' && (s < g.s || (upper && s === g.s)) && s > g.s - climb)
        y += cliffHeight * smooth(1 + (s - g.s) / climb);
    }
    return y;
  }
  lost = '';
  crash = 0;
  get falling() {
    return !!this.lost && !this.collided;
  }
  private takeoff = 0;
  private span = 0;
  private next = 42;
  private nextBoundary = realmLength();
  private count = 0;

  constructor(start = Math.floor(Math.random() * 4)) {
    this.realm = start;
    this.extend();
    for (let i = 0; i < coinSlots; i++) this.placeCoin(i, (i + 1) * COIN_SPACING);
  }

  private placeCoin(index: number, s: number) {
    const coin = this.pickups[index];
    coin.s = s;
    coin.lift = 0;
    coin.visible = true;
    if (this.trailIndex === this.trailLength) {
      this.trailStart = this.trailEnd;
      this.trailEnd = (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.35 ? 5 : 3.4);
      this.trailLength = 4 + Math.floor(Math.random() * 4);
      this.trailIndex = 0;
    }
    const t = smooth(this.trailIndex++ / (this.trailLength - 1));
    coin.x = this.trailStart + (this.trailEnd - this.trailStart) * t;
    if (s <= COIN_SPACING * 2) coin.x = 0;
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i],
        d = s - g.s;
      if (d < -6 || d > g.length + 12) continue;
      if (g.kind === 'cliff') {
        if (d < 0) {
          coin.visible = false;
          return;
        }
        const p = Math.min(1, d / g.length);
        coin.lift = cliffHeight * (1 - p * p);
        coin.x = g.x * smooth(p * 1.5);
      } else if (g.kind === 'jump') {
        if (d < 0 || d > g.length + 5) {
          coin.visible = false;
          return;
        }
        const p = d / (g.length + 5);
        coin.lift = 16 * p * (1 - p);
        coin.x = g.x;
      } else if (
        (g.kind === 'rock' || g.kind === 'spire' || g.kind === 'hole') &&
        d < g.length + 5 &&
        Math.abs(coin.x - g.x) < 2.8
      ) {
        coin.visible = false;
        return;
      }
    }
  }

  private collect() {
    const coin = this.pickups[this.cursor];
    if (this.s < coin.s) return;
    if (coin.visible && Math.abs(this.x - coin.x) <= 1.22 && Math.abs(this.lift - coin.lift) < 1.5) {
      this.coins++;
      this.lastCoinAt = coin.s;
      this.lastCoinX = coin.x;
      playTone(chime);
    }
    this.placeCoin(this.cursor, coin.s + coinSlots * COIN_SPACING);
    this.cursor = (this.cursor + 1) % coinSlots;
  }

  private extend() {
    while (this.next < this.s + 499) {
      const s = this.next;
      const n = this.count;
      if (s === this.nextBoundary) {
        const kind = needsPortal(this.realm) || needsPortal(this.destination) ? 'portal' : 'boundary';
        this.gates.push({ s, x: 0, length: 2, kind, done: false });
        this.nextBoundary += realmLength();
        this.next += 2 + Math.ceil(Math.max(n % 9 === 6 ? climb + 15 : 30, encounterSpeed(s) * 1.65));
        continue;
      }
      let x = (Math.floor(Math.random() * 3) - 1) * laneWidth;
      const roll = Math.random();
      const speed = encounterSpeed(s);
      let kind: Kind = roll < 0.5 ? 'spire' : 'rock';
      if (n % 9 === 6) kind = 'cliff';
      else if (n === 3 || (n > 5 && roll < 0.17)) kind = 'jump';
      else if (n === 2 || (n > 4 && roll < 0.37)) kind = 'hole';
      let length = 2;
      if (kind === 'cliff') {
        length = Math.ceil(speed * 1.65);
        x = Math.random() < 0.5 ? -laneWidth : laneWidth;
      } else if (kind === 'jump') {
        length = Math.round(speed * 0.72);
        if (n === 3) x = 0;
      } else if (kind === 'hole') length = 7;
      // Reserve the landing and steering distance before each scenery change.
      const spacing = Math.ceil(Math.max(30, speed * 1.65) + Math.random() * 9);
      if (s + length + spacing > this.nextBoundary) {
        this.next = this.nextBoundary;
        continue;
      }
      this.count++;
      this.gates.push({ s, x, length, kind, done: false });
      if (s > 420 && (kind === 'spire' || kind === 'rock') && Math.random() < 0.55) {
        this.gates.push({ s, x: x === 0 ? 4 : 0, length, kind: 'spire', done: false });
      }
      const approach = this.count % 9 === 6 ? Math.max(climb + 15, spacing) : spacing;
      this.next = Math.min(this.nextBoundary, s + length + approach);
    }
    while (this.gates[0].s + this.gates[0].length < this.s - 90) this.gates.shift();
  }

  step(dt: number, direction: number) {
    if (this.lost) return;
    if (direction) this.target = clamp(this.target + direction * dt * 14, 6.4);
    const air = this.jump > 0 || !!this.cliff;
    const bend = centre(this.s + 4) + centre(this.s - 4) - 2 * centre(this.s);
    this.vx +=
      ((this.target - this.x) * (air ? 40 : 85) -
        this.vx * (air ? 9 : 13) -
        clamp((bend * this.speed ** 2) / 80, 24)) *
      dt;
    this.x += this.vx * dt;
    this.s += this.speed * dt;
    this.speed = speedAt(this.s);
    this.peak = Math.max(this.speed, this.peak);
    this.extend();
    if (this.span) {
      this.jump = Math.min(1, (this.s - this.takeoff) / this.span);
      this.lift = 16 * this.jump * (1 - this.jump);
      if (this.jump >= 1) {
        this.jump = this.span = 0;
        playTone(land);
      }
    }
    this.overhead = 0;
    const transition = Math.min(this.speed, 90);
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i];
      if (g.kind !== 'cliff') continue;
      const d = this.s - g.s;
      if (d < -transition * 1.2 || d > g.length + transition) continue;
      this.overhead = smooth(1 + d / (transition * 1.2)) * smooth(1 - (d - g.length) / transition);
      if (d < 0 || g.done) continue;
      this.cliff = g;
      const p = Math.min(1, d / g.length);
      this.lift = cliffHeight * (1 - p * p);
      if (p === 1) {
        g.done = true;
        this.cliff = undefined;
        if (Math.abs(this.x - g.x) > laneWidth / 2) this.lost = '错过下层冰道';
        else playTone(land);
      }
    }
    if (Math.abs(this.x) > roadHalfWidth && !this.span && !this.cliff) this.lost = '滑出冰道';
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i];
      const d = this.s - g.s;
      if (g.kind === 'cliff') {
        const after = d - g.length;
        if (g.done && after >= 0 && after < 12 && !this.lost) {
          const offset = landingOffset(g.x, after);
          if (Math.abs(this.x - offset) > roadHalfWidth - Math.abs(offset)) this.lost = '滑出冰道';
        }
        continue;
      }
      if (g.done || d < 0 || d >= g.length || this.lost || this.span) continue;
      const dx = Math.abs(this.x - g.x);
      if (g.kind === 'portal' || g.kind === 'boundary') {
        this.realm = this.destination;
        this.enteredAt = this.s;
        g.done = true;
        if (g.kind === 'portal') playTone(portalTone);
      } else if (g.kind === 'jump') {
        if (d < 1 && dx <= laneWidth / 2) {
          this.takeoff = this.s;
          this.span = g.length + 5 - d;
          g.done = true;
          playTone(bounce);
        } else if (d >= 1) this.lost = '没能飞越断桥';
      } else if (g.kind === 'hole') {
        if (dx < 2) this.lost = '坠入冰隙';
      } else if (dx < 1.95) {
        this.collided = true;
        this.lost = g.kind === 'spire' ? '撞上冰柱' : '撞上岩石';
        playTone(hit);
        return;
      }
    }
    if (!this.lost) this.collect();
  }
}
