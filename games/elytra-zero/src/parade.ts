import { ELYTRA_DAVID_ID } from '@shared/leaderboard';
import { X_LIM, Z_BOT, Z_TOP } from './constants';
import { castChiyoArrows } from './pilots/chiyo';
import { applyEnemyDamage, projectileWeapon, spawnParticles } from './weapons';
import type { Bullet, Enemy, PlayerState, SimulationEvents, SimulationState } from './types';

const ordinaryDamage = 1;
export const DAVID_ID = ELYTRA_DAVID_ID;

export const specialDamage = 3.5;
const promises = ['jay 过来一下', 'dylan 过来一下', '大家努努力', '多加班，现在正是闯的时候'];
const pool = [
  ['rex', 5], ['triceratops', 10], ['pterosaur', 10], ['stegosaur', 20],
  ['mosasaur', 15], ['dragon', 5], ['ankylosaur', 15], ['raptor', 20],
] as const;

function rollEnvelopeCall(state: SimulationState, events: SimulationEvents) {
  if (Math.random() >= 0.02) return;
  const player = state.player.parade;
  const line = Math.floor(Math.random() * 2);
  player.speechTime = state.time;
  player.speech = promises[line];
  if (Math.random() >= 0.5) return;

  const x = state.player.x;
  const z = state.player.z - 1.5;
  const allyX = x + (x > 0 ? -2 : 2);
  const jay = line === 0;
  state.bullets.push({ x: allyX, z, vx: 0, vz: -1, dmg: 0, visualOnly: true,
    mesh: jay ? 'jayAssist' : 'chiyoAssist', ttl: 1.25 });
  if (jay) {
    events.onSfx('cannon');
    for (let i = -1; i <= 1; i++) {
      state.bullets.push({ x: allyX, z, vx: i * 5, vz: -26, dmg: 4.2,
        mesh: 'guidedMissile', homing: true, aoe: 2.2, missileTrail: true });
    }
  } else {
    castChiyoArrows(state, events, allyX, z);
  }
  events.onToast(jay ? 'Jay 助战 · 追踪齐射' : 'Chiyo 助战 · 箭阵');
}

function fireParade(state: SimulationState, x: number, z: number) {
  const player = state.player.parade;
  if (player.floatTime <= 0 && Math.random() >= Math.min(1, 0.05 + player.breadCount * 0.01)) {
    player.breadCount++;
    state.bullets.push({ x, z, vx: 0, vz: -29, dmg: ordinaryDamage, mesh: 'flatbread' });
    if (state.time - player.speechTime >= 6 && Math.random() < 0.02) {
      player.speechTime = state.time;
      player.speech = promises[2 + Math.floor(Math.random() * 2)];
    }
    const envelopeChance = Math.min(1, 0.001 + player.envelopeBonusStacks * 0.05);
    if (Math.random() < envelopeChance) {
      player.envelopeBonusStacks = 0;
      state.pickups.push({ x, z: z - 2, kind: 'envelope', startIdx: 0, age: 0 });
    }
    return;
  }

  player.breadCount = 0;
  if (player.envelopeTime <= 0 && player.floatTime <= 0) {
    player.envelopeBonusStacks = Math.min(20, player.envelopeBonusStacks + 1);
  }
  launchRandomDinosaur(state, x, z);
}

function launchRandomDinosaur(state: SimulationState, x: number, z: number, fanAngle?: number) {
  let roll = Math.random() * 100;
  for (const [mesh, weight] of pool) {
    roll -= weight;
    if (roll >= 0) continue;
    if (fanAngle !== undefined) {
      state.bullets.push({ mesh, x, z, vx: 24 * Math.sin(fanAngle), vz: -24 * Math.cos(fanAngle),
        dmg: 0, visualOnly: true, ttl: 0.18, paradeLaunch: mesh, heading: fanAngle });
    } else {
      launchDinosaur(state, x, z, mesh, 0, state.player.parade.floatTime > 0 ? 1.25 : 1);
    }
    return;
  }
}

export type Dinosaur = typeof pool[number][0];

function launchDinosaur(state: SimulationState, x: number, z: number, mesh: Dinosaur, heading = 0, flightBoost = 1) {
  const shot: Bullet = { x, z, vx: 0, vz: -16, dmg: specialDamage, mesh, heading, flightBoost };
  switch (mesh) {
    case 'rex':
      shot.dmg = shot.dmg * 2.2 + state.player.parade.rexBonus;
      shot.pierce = 3;
      shot.paradeHits = new Set();
      break;
    case 'triceratops':
      shot.vz = -10;
      shot.sliceEnemyBullets = true;
      shot.pierce = 3;
      shot.paradeHits = new Set();
      break;
    case 'pterosaur':
      shot.dmg *= 0.7;
      shot.homing = true;
      shot.ttl = 5;
      shot.pierce = 3;
      shot.paradeHits = new Set();
      break;
    case 'stegosaur': {
      swordWave(state, shot);
      shot.spineDelay = 0.65;
      shot.visualOnly = true;
      shot.vz = -12;
      shot.ttl = 2.5;
      break;
    }
    case 'mosasaur': {
      let nearest: Enemy | undefined;
      let distance = Infinity;
      for (const e of state.enemies) {
        const gap = Math.hypot(e.x - x, e.z - z);
        if (e.hp > 0 && gap < distance) {
          nearest = e;
          distance = gap;
        }
      }
      shot.dmg *= 1.5;
      {
        shot.x = nearest?.x ?? x;
        shot.z = nearest?.z ?? Math.max(-17, z - 8);
        shot.vz = 0;
        shot.breachTarget = nearest;
        shot.breachDelay = 0.55;
        shot.ttl = 1.65;
        shot.visualOnly = true;
        state.shockwaves.push({ x: shot.x, z: shot.z, r: 0.2, maxR: 1.4, life: 0.32, tint: [0.2, 0.8, 1] });
      }
      break;
    }
    case 'dragon': {
      const targets = state.enemies.filter(e => e.hp > 0 && e.z >= -20 && e.z <= 18 && Math.abs(e.x) <= 16);
      const damage = specialDamage * Math.min(1.5, 5 / Math.max(1, targets.length));
      for (const target of targets) {
        if (applyEnemyDamage(target, damage) <= 0) continue;
        target.goldMarks = (target.goldMarks ?? 0) + 1;
        target.goldTime = 4;
        target.flash = 0.2;
        state.bullets.push({ x: target.x, z: target.z, vx: 0, vz: 0, dmg: 0,
          mesh: 'goldClaw', visualOnly: true, ttl: 4, attached: target, pulseCd: 1, markAngle: -0.56 });
        state.shockwaves.push({ x: target.x, z: target.z, r: 0, maxR: 1.6, life: 0.3, tint: [1, 0.8, 0.3] });
      }
      // The entrance seal is visible even when there are no targets.
      state.shockwaves.push({ x: -9, z: 0, r: 0.2, maxR: 3.8, life: 0.55, tint: [1, 0.76, 0.24] });
      spawnParticles(state, -9, 0.6, 0, '#fff0b3', 12, 4);
      shot.x = -13;
      shot.z = -2;
      shot.vx = 16;
      shot.vz = -1.6;
      shot.visualOnly = true;
      break;
    }
    case 'raptor':
      shot.dmg *= 0.8;
      shot.vz = -22;
      shot.strikes = 5;
      shot.pulseCd = 0;
      shot.visualOnly = true;
      break;
    case 'ankylosaur':
      shot.strikes = 4;
      shot.pulseCd = 0;
      shot.visualOnly = true;
      shot.vz = -4;
      break;
  }
  if (shot.vz < 0 && mesh !== 'dragon') {
    const speed = -shot.vz * flightBoost;
    shot.vx = speed * Math.sin(heading);
    shot.vz = -speed * Math.cos(heading);
  } else if (mesh === 'dragon') {
    shot.vx *= flightBoost;
    shot.vz *= flightBoost;
  }
  state.bullets.push(shot);
}

function swordWave(state: SimulationState, shot: Bullet) {
  for (let i = 0; i < 4; i++) {
    const angle = (shot.heading ?? 0) + (i / 3 - 0.5) * Math.PI / 4;
    const speed = 9 * (shot.flightBoost ?? 1);
    state.bullets.push({ x: shot.x, z: shot.z, vx: speed * Math.sin(angle), vz: -speed * Math.cos(angle),
      dmg: specialDamage * 0.75, mesh: 'spine' });
  }
}

function forwardTarget(state: SimulationState, b: Bullet, exclude?: Enemy) {
  let best: Enemy | undefined;
  let distance = Infinity;
  for (const e of state.enemies) {
    if (e === exclude || e.hp <= 0 || e.carriedTime !== undefined || e.z >= b.z || b.paradeHits?.has(e)) continue;
    const gap = Math.hypot(e.x - b.x, e.z - b.z);
    if (gap < distance) { best = e; distance = gap; }
  }
  return best;
}

export function paradeImpact(state: SimulationState, b: Bullet, enemy: Enemy) {
  if (b.mesh === 'spine') {
    enemy.swordTime = 2;
    enemy.swordStacks = Math.min(5, (enemy.swordStacks ?? 0) + 1);
    state.bullets.push({ ...b, vx: 0, vz: 0, attached: enemy, visualOnly: true, ttl: 2,
      markAngle: Math.atan2(-b.vx, -b.vz) });
  }
  if (b.mesh === 'rex') {
    if (!b.devoured && !enemy.type.startsWith('boss') && !enemy.ground && !/tower|turret/.test(enemy.type)) {
      b.devoured = true;
      enemy.hp = 0;
      state.player.parade.rexBonus += 0.5;
      state.shockwaves.push({ x: enemy.x, z: enemy.z, r: 1.5, maxR: 2.5, life: 0.38, tint: [1, 0.29, 0.12] });
      spawnParticles(state, enemy.x, 0.6, enemy.z, '#ffb461', 16, 5);
    }
    spawnParticles(state, enemy.x, 0.5, enemy.z, '#ff7045', 5 + 2 * (b.paradeHits?.size ?? 0), 5);
  } else if (b.mesh === 'triceratops') {
    state.shockwaves.push({ x: enemy.x, z: enemy.z, r: 0, maxR: 1.9, life: 0.28, tint: [0.55, 0.91, 0.68] });
  } else if (b.mesh === 'pterosaur') {
    spawnParticles(state, enemy.x, 0.8, enemy.z, '#9af5ff', 8, 3);
    if (b.pierce === 1 || !forwardTarget(state, b, enemy)) {
      b.pierce = 1;
    }
    {
      if (enemy.hp > 0 && !enemy.type.startsWith('boss') && !enemy.ground &&
          !enemy.type.includes('tower') && !enemy.type.includes('turret') && Math.random() < 0.25) {
        enemy.carriedTime = 0;
        state.bullets.push({ x: enemy.x, z: enemy.z, vx: 0, vz: -8, dmg: 0,
          mesh: 'pterosaur', visualOnly: true, ttl: 0.65 });
      }
    }
  } else if (b.mesh === 'ankylosaur' || b.mesh === 'mosasaur') {
    spawnParticles(state, enemy.x, 0.2, enemy.z, b.mesh === 'mosasaur' ? '#64e9ff' : '#ce965b', 12, 5);
  } else if (b.mesh === 'raptor') {
    spawnParticles(state, enemy.x, 0.3, enemy.z, '#beef62', 4, 3);
  }
  if (b.mesh === 'triceratops' && !enemy.ground && !enemy.type.startsWith('boss')) {
    enemy.z = Math.min(enemy.z, Math.max(-19, enemy.z - enemy.radius * 10));
  }
  if (b.mesh === 'raptor') {
    for (const angle of [-0.65, 0.65]) {
      state.bullets.push({ x: enemy.x, z: enemy.z, vx: 0, vz: 0, dmg: 0, mesh: 'clawMark',
        visualOnly: true, ttl: angle < 0 ? 0.46 : 0.56, markAngle: angle });
    }
  }
  if (b.mesh !== 'mosasaur') return;
  state.shockwaves.push({ x: enemy.x, z: enemy.z, r: 0.2, maxR: 4.6, life: 0.35,
    tint: [0.3, 0.9, 1] });
  if (enemy.hp > 0) applyEnemyDamage(enemy, specialDamage * 0.5);
  let remaining = 3;
  for (const other of state.enemies) {
    if (other === enemy || other.hp <= 0) continue;
    if (Math.hypot(other.x - enemy.x, other.z - enemy.z) > other.radius + 4.6) continue;
    applyEnemyDamage(other, specialDamage * 0.5);
    other.flash = 0.12;
    if (--remaining === 0) break;
  }
}

export function createParadeState() {
  return {
    rexBonus: 0,
    breadCount: 0,
    envelopeBonusStacks: 0,
    floatTime: 0,
    envelopeTime: 0,
    burstCd: 0,
    speechTime: -10,
    speech: '',
  };
}

export const fireDavidPrimary = projectileWeapon((state, events, x, z, overdrive) => {
  fireParade(state, x, z);
  events.onSfx('arrow');
  state.player.fireCd = (state.player.parade.floatTime > 0 ? 0.56 : 0.28) / overdrive;
});

export function canActivateParade(player: PlayerState): boolean {
  return player.parade.floatTime <= 0;
}

export function activateParade(state: SimulationState, events: SimulationEvents): void {
  state.player.parade.floatTime = 6;
  events.onSfx('skill');
}

export function endParade({ player }: SimulationState): void {
  player.parade.floatTime = 0;
  player.parade.envelopeTime = 0;
  player.parade.burstCd = 0;
  player.parade.speech = '';
}

export function collectEnvelope(state: SimulationState, events: SimulationEvents, x: number, z: number): void {
  state.pickups.push({ x, z, kind: Math.random() < 0.5 ? 'heart' : 'skill', startIdx: 0, age: 0 });
  if (state.player.parade.envelopeTime <= 0) state.player.parade.burstCd = 0;
  state.player.parade.envelopeTime = 10;
  rollEnvelopeCall(state, events);
  events.onSfx('pickup');
}

export function updateParade(state: SimulationState, _events: SimulationEvents, dt: number): void {
  const { parade } = state.player;
  if (parade.envelopeTime > 0) {
    parade.burstCd -= dt;
    if (parade.burstCd <= 0) {
      parade.burstCd += parade.floatTime > 0 ? 1.3 : 0.65;
      for (let vx = -8; vx <= 8; vx += 8) {
        if (parade.floatTime > 0) {
          launchRandomDinosaur(state, state.player.x, state.player.z - 1, (vx / 8) * Math.PI / 7.2);
          continue;
        }
        state.bullets.push({ x: state.player.x, z: state.player.z - 1, vx, vz: -30,
          dmg: 2.8, mesh: 'goldCoin' });
      }
    }
    parade.envelopeTime = Math.max(0, parade.envelopeTime - dt);
  }
  parade.floatTime = Math.max(0, parade.floatTime - dt);
}

export function updateParadeProjectile(state: SimulationState, events: SimulationEvents, b: Bullet, dt: number): boolean {
  if (b.attached) {
    const e = b.attached;
    if (e.hp <= 0 || !state.enemies.includes(e)) return false;
    b.x = e.x;
    b.z = e.z;
    if (b.mesh === 'goldClaw') {
      b.pulseCd = (b.pulseCd ?? 1) - dt;
      if (b.pulseCd <= 0) {
        b.pulseCd += 1;
        applyEnemyDamage(e, 0.8, 0.10);
      }
    }
  }
  if (b.strikes !== undefined) {
    b.pulseCd = (b.pulseCd ?? 0) - dt;
    if (b.mesh === 'ankylosaur' && b.pulseCd <= 0) {
      for (const e of state.enemies) {
        if (Math.hypot(e.x - b.x, e.z - b.z) <= 7 + e.radius) applyEnemyDamage(e, b.dmg);
      }
      state.shockwaves.push({ x:b.x, z:b.z, r:0, maxR:7, life:0.55, tint:[1,0.7,0.3] });
      b.strikes--; b.pulseCd = 0.55;
    } else if (b.mesh === 'raptor') {
      let target = b.chainTarget;
      if (!target || target.hp <= 0 || !state.enemies.includes(target) || Math.hypot(target.x-b.x,target.z-b.z)>4) {
        target = undefined;
        let range = 4;
        for (const e of state.enemies) {
          const dist = Math.hypot(e.x-b.x,e.z-b.z);
          if (e.hp > 0 && e.carriedTime === undefined && dist < range) { target=e; range=dist; }
        }
        b.chainTarget = target;
      }
      if (target) {
        const dx=target.x-b.x, dz=target.z-b.z, dist=Math.hypot(dx,dz);
        const speed=Math.min(22 * (b.flightBoost ?? 1), dist/dt);
        b.vx=dx/(dist||1)*speed; b.vz=dz/(dist||1)*speed;
        if (dist < target.radius+0.6 && b.pulseCd <= 0) {
          applyEnemyDamage(target,b.dmg); paradeImpact(state,b,target);
          b.strikes--; b.pulseCd=0.16;
        }
      } else if (b.strikes < 5 || !state.enemies.some(e => e.hp > 0 && e.z <= b.z)) b.strikes=0;
    }
    if (b.strikes <= 0) return false;
  }
  if (b.leapTime !== undefined) {
    b.leapTime -= dt;
    const target = b.chainTarget;
    if (target && b.leapTime > 0) {
      b.vx=(target.x-b.x)/Math.max(dt,b.leapTime);
      b.vz=(target.z-b.z)/Math.max(dt,b.leapTime);
      for (const e of state.enemies) {
        if (!b.paradeHits?.has(e) && Math.hypot(e.x-b.x,e.z-b.z)<e.radius+1) {
          applyEnemyDamage(e,b.dmg*0.6); b.paradeHits?.add(e);
        }
      }
    } else {
      for (const e of state.enemies) if (Math.hypot(e.x-b.x,e.z-b.z)<e.radius+4.6) applyEnemyDamage(e,b.dmg);
      state.shockwaves.push({x:b.x,z:b.z,r:0,maxR:4.6,life:0.55,tint:[0.3,0.85,1]});
      b.leapTime=undefined; b.vx=0; b.vz=0;
    }
  }
  if (b.spineDelay !== undefined) {
    b.spineDelay -= dt;
    if (b.spineDelay <= 0) {
      swordWave(state, b);
      b.spineDelay = undefined;
    }
  }
  if (b.breachDelay !== undefined) {
    const target = b.breachTarget;
    if (target) {
      b.x = target.x;
      b.z = target.z;
    }
    b.breachDelay -= dt;
    if (b.breachDelay <= 0) {
      if (target && target.hp > 0 && state.enemies.includes(target) && applyEnemyDamage(target, b.dmg) > 0) {
        target.flash = 0.15;
        paradeImpact(state, b, target);
        events.onSfx('hit');
      }
      let count = 0;
      for (const e of state.enemies) {
        if (e !== target && e.hp > 0 && Math.abs(e.x)<=X_LIM && e.z>=Z_TOP && e.z<=Z_BOT && Math.random()<1/++count) b.chainTarget=e;
      }
      b.leapTime=0.65;
      b.paradeHits=new Set();
      state.shockwaves.push({ x: b.x, z: b.z, r: 0.2, maxR: 3.4, life: 0.55, tint: [0.4, 0.96, 1] });
      b.breachDelay = undefined;
      b.breachTarget = undefined;
    }
  }
  if (b.homing && b.mesh === 'pterosaur') {
    const target = forwardTarget(state, b);
    const dx = target ? target.x - b.x : 0;
    const dz = target ? Math.min(-0.1, target.z - b.z) : -1;
    const length = Math.hypot(dx, dz);
    const speed = 17 * (b.flightBoost ?? 1);
    b.vx += (speed * dx / length - b.vx) * Math.min(1, dt * 8);
    b.vz += (speed * dz / length - b.vz) * Math.min(1, dt * 8);
  }
  return true;
}

export function expireParadeProjectile(state: SimulationState, b: Bullet): void {
  if (b.paradeLaunch) launchDinosaur(state, b.x, b.z, b.paradeLaunch, b.heading, 1.25);
}
