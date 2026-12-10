import type { PilotUsage } from '@shared/leaderboard';
import { activeWind, windSpeed } from './dragonBattle';
import { collectEnvelope, createParadeState, DAVID_ID, expireParadeProjectile, updateParadeProjectile } from './parade';
import {
  inAirflow,
  BEST_KEY,
  BIOMES,
  getBiomeForWave,
  getLoop,
  hexToSrgbTuple,
  isBoss,
  PORTAL_COLORS,
  PORTAL_LABELS,
  X_LIM,
  Z_BOT,
  Z_TOP,
} from './constants';
import { reflectProjectiles, updateBattleHazards, updateHostileProjectiles } from './battle';
import { spawnFormation, updateEnemiesAndCollisions } from './enemies';
import { getPilot, getTotemPilotIndex, pickRandomPilotIndex, ROSTER } from './roster';
import type { Enemy, RosterEntry, SimulationEvents, SimulationInput, SimulationState } from './types';
import {
  applyEnemyDamage,
  awardScore,
  detonateOnigiri,
  spawnParticles,
} from './weapons';

export interface ElytraSimulation {
  readonly state: SimulationState;
  resetGame(): void;
  getPilotUsage(): PilotUsage[];
  togglePause(): void;
  resumeGame(): void;
  triggerSkill(): void;
  update(dt: number, input: SimulationInput): void;
}

function readBestScore(): number {
  try {
    if (typeof localStorage !== 'undefined') {
      return Number(localStorage.getItem(BEST_KEY) || 0);
    }
  } catch {
    // Ignore storage access errors
  }
  return 0;
}

function isPurpleDragon(enemy: Enemy): boolean {
  return enemy.dragon !== undefined;
}

export function createElytraSimulation(events: SimulationEvents): ElytraSimulation {
  const pilotSeconds = new Float64Array(ROSTER.length);
  const state: SimulationState = {
    phase: 'title',
    score: 0,
    bestScore: readBestScore(),
    wave: 1,
    dragonEncounters: 0,
    formationsSpawned: 0,
    spawnTimer: 0,
    shake: 0,
    time: 0,
    blackHoleBlend: 0,
    portalCharge: 0,
    visualBiomeIdx: 0,
    surfaceScroll: 0,
    portal: null,
    curSky: [BIOMES[0].sky[0], BIOMES[0].sky[1], BIOMES[0].sky[2]],
    curFog: [BIOMES[0].fog[0], BIOMES[0].fog[1], BIOMES[0].fog[2]],
    player: {
      charIdx: pickRandomPilotIndex(),
      parade: createParadeState(),
      x: 0,
      z: 7.5,
      vx: 0,
      vz: 0,
      roll: 0,
      hp: 5,
      maxHp: 5,
      skills: 2,
      fireCd: 0,
      laserTickCd: 0,
      invuln: 0,
      overdrive: 0,
      dragonBeam: 0,
      catDomainTimer: 0,
      gptOrbCharge: 0,
      gptOrbAbsorbed: 0,
    },
    bullets: [],
    enemyBullets: [],
    enemies: [],
    pickups: [],
    particles: [],
    shockwaves: [],
    whales: [],
    jets: [],
    beams: [],
    hazards: [],
    energyOrbs: [],
    clouds: [],
    islands: [],
  };

  function initScenery(): void {
    const bm = BIOMES[state.visualBiomeIdx];
    state.clouds = [];
    for (let i = 0; i < 10; i++) {
      state.clouds.push({
        x: (Math.random() - 0.5) * 32,
        y: -4.5 - Math.random() * 4.5,
        z: -24 + i * 5.2,
        speed: 3.2 + Math.random() * 2.2,
        scale: 0.75 + Math.random() * 0.75,
      });
    }
    state.islands = [];
    for (let i = 0; i < 6; i++) {
      state.islands.push({
        x: (i % 2 === 0 ? -1 : 1) * (4.5 + Math.random() * 10.5),
        y: bm.groundY - Math.random() * 2.5,
        z: -28 + i * 10.5,
        kind: bm.terrains[i % bm.terrains.length],
        rot: Math.floor(Math.random() * 4) * (Math.PI / 2),
        scale: 0.9 + Math.random() * 0.45,
      });
    }
  }

  function resetGame(): void {
    pilotSeconds.fill(0);
    state.score = 0;
    state.wave = 1;
    state.dragonEncounters = 0;
    state.formationsSpawned = 0;
    state.spawnTimer = 0.6;
    state.shake = 0;
    getPilot(state.player.charIdx).onExit?.(state);
    state.player.charIdx = pickRandomPilotIndex();
    state.player.parade = createParadeState();
    state.player.x = 0;
    state.player.z = 7.5;
    state.player.vx = 0;
    state.player.vz = 0;
    state.player.roll = 0;
    state.player.hp = 5;
    state.player.skills = 2;
    state.player.fireCd = 0;
    state.player.laserTickCd = 0;
    state.player.invuln = 1.0;
    state.player.overdrive = 0;
    state.bullets = [];
    state.enemyBullets = [];
    state.enemies = [];
    state.pickups = [];
    state.particles = [];
    state.shockwaves = [];
    state.whales = [];
    state.jets = [];
    state.beams = [];
    state.hazards = [];
    state.energyOrbs = [];
    state.blackHoleBlend = 0;
    state.portalCharge = 0;
    state.visualBiomeIdx = 0;
    state.surfaceScroll = 0;
    state.portal = null;
    state.curSky[0] = BIOMES[0].sky[0];
    state.curSky[1] = BIOMES[0].sky[1];
    state.curSky[2] = BIOMES[0].sky[2];
    state.curFog[0] = BIOMES[0].fog[0];
    state.curFog[1] = BIOMES[0].fog[1];
    state.curFog[2] = BIOMES[0].fog[2];
    initScenery();
    state.phase = 'playing';
    events.onHideOverlay();
    events.onHudDirty();
    const lead = getPilot(state.player.charIdx);
    events.onToast(`✦ 随机出战：${lead.label} · 进入主世界白天`);
  }

  function togglePause(): void {
    if (state.phase !== 'playing' && state.phase !== 'paused') return;
    state.phase = state.phase === 'playing' ? 'paused' : 'playing';
    if (state.phase === 'paused') {
      events.onOverlay('PAUSED', '点击「继续」或按 P 恢复飞行', '继续');
    } else {
      events.onHideOverlay();
    }
    events.onHudDirty();
  }

  function resumeGame(): void {
    if (state.phase !== 'paused') return;
    state.phase = 'playing';
    events.onHideOverlay();
    events.onHudDirty();
  }

  function triggerSkill(): void {
    if (state.phase !== 'playing' || state.player.skills <= 0 || (state.portal && !state.portal.passed)) return;

    const pilot = getPilot(state.player.charIdx);
    const skill = pilot.skill;
    if (!skill || skill.canActivate?.(state.player) === false) return;

    state.player.skills--;
    state.shake = 0.45;
    events.onToast(`✦ 符卡发动：${pilot.label} · ${skill.name}`);
    skill.activate(state, events);
    events.onHudDirty();
  }

  function damagePlayer(amount = 1): void {
    state.player.hp = Math.max(0, state.player.hp - amount);
    state.player.invuln = 1.6;
    state.shake = 0.45;
    events.onSfx('hurt');
    spawnParticles(state, state.player.x, 0.3, state.player.z, '#ff6868', 16, 9);
    if (state.player.hp <= 0) {
      state.phase = 'gameover';
      events.onOverlay(
        'GAME OVER',
        `得分 ${state.score} · 抵达第 ${state.wave} 波 · 最高 ${state.bestScore}`,
        '再来一局',
      );
    }
    events.onHudDirty();
  }

  function beginPortal(): void {
    const kind = getBiomeForWave(state.wave).portalKind;
    const toBiomeIdx = (state.visualBiomeIdx + 1) % BIOMES.length;
    state.portal = { kind, toBiomeIdx, z: -23, vz: 19, passed: false };
    state.enemies.length = 0;
    state.beams.length = 0;
    state.hazards.length = 0;
    state.player.invuln = Math.max(state.player.invuln, 2.25);
    events.onToast(`✦ 前方出现 ${PORTAL_LABELS[kind]} → ${BIOMES[toBiomeIdx].name}`);
    events.onHudDirty();
  }

  function updatePortal(dt: number): void {
    const portal = state.portal;
    if (!portal) return;
    portal.z += portal.vz * dt;
    if (!portal.passed && portal.z >= state.player.z) {
      const count = state.enemyBullets.length;
      const prevSkills = state.player.skills;
      portal.passed = true;
      awardScore(state, count * 30);
      if (count > 0) {
        state.portalCharge += Math.min(1, 0.45 + count * 0.035);
        if (state.portalCharge >= 1) {
          state.player.skills = Math.min(5, state.player.skills + 1);
          state.portalCharge -= 1;
        }
      }
      state.enemyBullets.length = 0;
      state.bullets.length = 0;
      state.visualBiomeIdx = portal.toBiomeIdx;
      state.wave++;
      state.formationsSpawned = 0;
      state.spawnTimer = 1.35;
      state.shake = Math.max(state.shake, 0.38);
      initScenery();

      const color = PORTAL_COLORS[portal.kind];
      const { x, z } = state.player;
      state.shockwaves.push({ x, z, r: 1, maxR: 16, life: 0.5, tint: hexToSrgbTuple(color) });
      spawnParticles(state, x, 0.3, z, color, 20, 11);
      events.onSfx('swap');
      const charge = state.player.skills > prevSkills ? ' · 技能充能 +1' : '';
      const bonus = count ? ` · 消弹 +${count * 30} 分${charge}` : '';
      events.onToast(`✦ 穿越${PORTAL_LABELS[portal.kind]} · 进入${BIOMES[portal.toBiomeIdx].name}${bonus}`);
      events.onHudDirty();
    }
    if (portal.z > 24) state.portal = null;
  }

  function updateCombat(dt: number, ch: RosterEntry): void {
    let activeBoss: Enemy | undefined;
    for (const e of state.enemies) {
      if (isBoss(e.type)) {
        activeBoss = e;
        break;
      }
    }
    const prevBossHp = activeBoss?.hp;
    const prevBossStage = activeBoss?.stage;
    const prevBossShields = activeBoss?.shields;
    if (ch.isBeamActive?.(state.player) && state.player.laserTickCd <= dt) {
      reflectProjectiles(state, events, true);
    }
    ch.firePrimary(state, events, dt);

    for (let i = state.whales.length - 1; i >= 0; i--) {
      const wh = state.whales[i];
      wh.z += wh.vz * dt;
      for (let j = state.enemyBullets.length - 1; j >= 0; j--) {
        const eb = state.enemyBullets[j];
        if (Math.abs(eb.x - wh.x) < 4.4 && Math.abs(eb.z - wh.z) < 5.2) {
          spawnParticles(state, eb.x, 0.3, eb.z, '#8ce6ff', 2, 5);
          state.enemyBullets.splice(j, 1);
        }
      }
      for (const e of state.enemies) {
        if (
          !wh.hitSet.has(e) &&
          Math.abs(e.x - wh.x) < e.radius + 4.2 &&
          Math.abs(e.z - wh.z) < e.radius + 4.8
        ) {
          wh.hitSet.add(e);
          applyEnemyDamage(e, e.type.startsWith('boss') ? 32 : 99);
          e.flash = 0.25;
          state.shake = Math.max(state.shake, 0.45);
          spawnParticles(state, e.x, 0.4, e.z, '#72d8ff', 14, 10);
        }
      }
      if (Math.random() < 0.6) {
        spawnParticles(state, wh.x + (Math.random() - 0.5) * 4, 0.2, wh.z + 3.2, '#b0f0ff', 1, 5);
      }
      if (wh.z < -24) state.whales.splice(i, 1);
    }

    ch.update?.(state, events, dt);

    for (let i = state.energyOrbs.length - 1; i >= 0; i--) {
      const orb = state.energyOrbs[i];
      orb.z += orb.vz * dt;
      for (let j = state.enemyBullets.length - 1; j >= 0; j--) {
        const eb = state.enemyBullets[j];
        if (Math.hypot(eb.x - orb.x, eb.z - orb.z) < orb.radius + 0.6) {
          spawnParticles(state, eb.x, 0.25, eb.z, '#e8dcff', 2, 4);
          state.enemyBullets.splice(j, 1);
        }
      }
      for (const e of state.enemies) {
        if (
          !orb.hitSet.has(e) &&
          Math.hypot(e.x - orb.x, e.z - orb.z) < e.radius + orb.radius
        ) {
          orb.hitSet.add(e);
          applyEnemyDamage(e, orb.dmg);
          e.flash = 0.25;
          state.shake = Math.max(state.shake, 0.45);
          events.onSfx('explode');
          state.shockwaves.push({
            x: e.x,
            z: e.z,
            r: 0.6,
            maxR: 4.5 + orb.radius,
            life: 0.38,
            tint: [0.92, 0.82, 1.0],
          });
          spawnParticles(state, e.x, 0.4, e.z, '#e6d8ff', 14, 10);
        }
      }
      if (Math.random() < 0.7) {
        spawnParticles(
          state,
          orb.x + (Math.random() - 0.5) * orb.radius,
          0.25,
          orb.z + orb.radius * 0.6,
          '#e6d8ff',
          1,
          4,
        );
      }
      if (orb.z < -20) state.energyOrbs.splice(i, 1);
    }

    for (let i = state.jets.length - 1; i >= 0; i--) {
      const jt = state.jets[i];
      jt.z += jt.vz * dt;
      for (let j = state.enemyBullets.length - 1; j >= 0; j--) {
        const eb = state.enemyBullets[j];
        if (Math.abs(eb.x - jt.x) < 2.8 && Math.abs(eb.z - jt.z) < 2.6) {
          spawnParticles(state, eb.x, 0.2, eb.z, '#7ce8ff', 2, 5);
          state.enemyBullets.splice(j, 1);
        }
      }
      jt.salvoCd -= dt;
      if (jt.salvoLeft > 0 && jt.salvoCd <= 0 && jt.z < 14 && jt.z > -12) {
        jt.salvoLeft--;
        jt.salvoCd = 0.14;
        events.onSfx('cannon');
        state.bullets.push({
          x: jt.x + jt.side * 0.9,
          z: jt.z - 0.6,
          vx: jt.side * (6 + Math.random() * 5),
          vz: -24,
          dmg: 5.2,
          mesh: 'guidedMissile',
          homing: true,
          aoe: 3.0,
          missileTrail: true,
        });
      }
      if (Math.random() < 0.7) {
        spawnParticles(
          state,
          jt.x + (Math.random() - 0.5) * 0.8,
          0.2,
          jt.z + 2.1,
          '#7ce8ff',
          1,
          4,
        );
      }
      if (jt.z < -24) state.jets.splice(i, 1);
    }

    for (let i = state.beams.length - 1; i >= 0; i--) {
      const beam = state.beams[i];
      beam.age += dt;
      if (beam.age > beam.warn && beam.age < beam.warn + beam.active) {
        if (Math.abs(state.player.x - beam.x) < 1.15 && state.player.invuln <= 0) {
          damagePlayer();
        }
      }
      if (beam.age >= beam.warn + beam.active) state.beams.splice(i, 1);
    }

    const bossWave = state.wave % 3 === 0;
    const formationCount = bossWave ? 1 : (state.wave % 3 === 1 ? 8 : 11) + Math.min(3, getLoop(state.wave));
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0 && state.formationsSpawned < formationCount) {
      spawnFormation(state, events);
      state.spawnTimer = Math.max(0.8, (state.wave % 3 === 1 ? 1.65 : 1.27) - getLoop(state.wave) * 0.09);
    }

    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      if (b.ttl !== undefined) {
        const previousTtl = b.ttl;
        b.ttl -= dt;
        if (b.mesh === 'mosasaur' && previousTtl > 0.42 && b.ttl <= 0.42) {
          state.shockwaves.push({ x: b.x, z: b.z, r: 0, maxR: 4.6, life: 0.55, tint: [0.18, 0.68, 1] });
        }
        if (b.ttl <= 0) {
          expireParadeProjectile(state, b);
          state.bullets.splice(i, 1);
          continue;
        }
      }
      if (!updateParadeProjectile(state, events, b, dt)) {
        state.bullets.splice(i, 1);
        continue;
      }
      if (b.onigiri && b.fuse !== undefined) {
        b.fuse -= dt;
        if (b.fuse <= 0) {
          detonateOnigiri(state, events, b.x, b.z);
          state.bullets.splice(i, 1);
          continue;
        }
      }
      if (b.reflectionTarget && b.reflectionTarget.hp > 0 && b.reflectionTarget.z <= 17) {
        const dx = b.reflectionTarget.x - b.x;
        const dz = b.reflectionTarget.z - b.z;
        const d = Math.hypot(dx, dz) || 1;
        b.vx = dx / d * 22;
        b.vz = dz / d * 22;
      }
      if (b.homing && b.mesh !== 'pterosaur' && state.enemies.length > 0) {
        let best = state.enemies[0];
        let bestD = Infinity;
        for (const e of state.enemies) {
          const d = Math.hypot(e.x - b.x, e.z - b.z);
          if (d < bestD) {
            bestD = d;
            best = e;
          }
        }
        const dx = best.x - b.x;
        const dz = best.z - b.z;
        const l = Math.hypot(dx, dz) || 1;
        b.vx += ((dx / l) * 30 - b.vx) * Math.min(1, dt * 6);
        b.vz += ((dz / l) * 30 - b.vz) * Math.min(1, dt * 6);
      }
      if (b.missileTrail && Math.random() < 0.55) {
        spawnParticles(state, b.x, 0.15, b.z + 0.5, '#ffaa4d', 1, 3);
      }
      if (
        b.waveOriginX !== undefined &&
        b.waveSign !== undefined &&
        b.waveAmp !== undefined &&
        b.waveFreq !== undefined
      ) {
        const prevAge = b.waveAge ?? 0;
        const nextAge = prevAge + dt;
        b.waveAge = nextAge;
        b.x = b.waveOriginX + b.waveSign * b.waveAmp * Math.sin(b.waveFreq * nextAge);
        b.z += b.vz * dt;
        b.vx = b.waveSign * b.waveAmp * b.waveFreq * Math.cos(b.waveFreq * nextAge);
        if (state.player.catDomainTimer > 0 && b.waveSign === 1) {
          const prevNode = Math.floor((b.waveFreq * prevAge) / Math.PI);
          const nextNode = Math.floor((b.waveFreq * nextAge) / Math.PI);
          if (nextNode > prevNode) {
            b.waveNodesTriggered = nextNode;
            for (const e of state.enemies) {
              if (Math.hypot(e.x - b.waveOriginX, e.z - b.z) < e.radius + 1.8) {
                applyEnemyDamage(e, 0.85);
                e.flash = Math.max(e.flash, 0.06);
              }
            }
            spawnParticles(state, b.waveOriginX, 0.25, b.z, '#ff7da8', 3, 5);
            spawnParticles(state, b.waveOriginX, 0.25, b.z, '#68dcff', 3, 5);
          }
        }
      } else {
        b.x += b.vx * dt;
        b.z += b.vz * dt;
      }
      if (b.sliceEnemyBullets) {
        for (let j = state.enemyBullets.length - 1; j >= 0; j--) {
          const eb = state.enemyBullets[j];
          if (!eb.reflectable && Math.hypot(eb.x - b.x, eb.z - b.z) < 1.0) {
            spawnParticles(state, eb.x, 0.2, eb.z, '#ffe26a', 2, 4);
            state.enemyBullets.splice(j, 1);
          }
        }
      }
      if (b.goldenTrail && Math.random() < 0.65) {
        spawnParticles(state, b.x, 0.15, b.z, '#ffe26a', 1, 2.5);
      }
      if (b.bouncesLeft && b.bouncesLeft > 0) {
        const hitX = b.x < -X_LIM || b.x > X_LIM;
        const hitZ = b.z < Z_TOP || b.z > Z_BOT;
        if (hitX || hitZ) {
          b.x = Math.max(-X_LIM, Math.min(X_LIM, b.x));
          b.z = Math.max(Z_TOP, Math.min(Z_BOT, b.z));
          b.bouncesLeft -= 1;
          b.lastHit = null;
          if (state.enemies.length > 0) {
            let nearest = state.enemies[0];
            let bestD = Infinity;
            for (const e of state.enemies) {
              const d = Math.hypot(e.x - b.x, e.z - b.z);
              if (d < bestD) {
                bestD = d;
                nearest = e;
              }
            }
            const dx = nearest.x - b.x;
            const dz = nearest.z - b.z;
            const l = Math.hypot(dx, dz) || 1;
            b.vx = (dx / l) * 38;
            b.vz = (dz / l) * 38;
          } else {
            if (hitX) b.vx = -b.vx;
            if (hitZ) b.vz = -b.vz;
          }
          spawnParticles(state, b.x, 0.2, b.z, '#ffe26a', 5, 6);
        }
      }
      if (!(b.bouncesLeft && b.bouncesLeft > 0)) {
        if (b.z < -20 || b.z > 18 || Math.abs(b.x) > 16) state.bullets.splice(i, 1);
      }
    }

    reflectProjectiles(state, events, false, dt);
    const bossDefeated = updateEnemiesAndCollisions(state, events, dt, damagePlayer);
    if (bossDefeated && state.phase === 'playing') {
      beginPortal();
    } else {
      updateHostileProjectiles(state, dt, damagePlayer, events, activeWind(activeBoss?.dragon));
      updateBattleHazards(state, dt, damagePlayer);
      if (!bossWave && state.formationsSpawned >= formationCount && state.enemies.length === 0 &&
        state.phase === 'playing') {
        state.wave++;
        state.formationsSpawned = 0;
        state.spawnTimer = 0.85;
        events.onHudDirty();
      }
    }

    if (activeBoss && (activeBoss.hp !== prevBossHp || activeBoss.stage !== prevBossStage ||
      activeBoss.shields !== prevBossShields)) {
      events.onHudDirty();
    }
  }

  function update(dt: number, input: SimulationInput): void {
    if (state.phase === 'paused') return;
    state.time += dt;

    const visualBm = BIOMES[state.visualBiomeIdx];
    const blackHole = visualBm.id === 'shattered' && state.wave % 3 === 0 && state.formationsSpawned > 0;
    state.blackHoleBlend += (Number(blackHole) - state.blackHoleBlend) * Math.min(1, dt * 1.65);
    const lerpT = Math.min(1, dt * (state.portal?.passed ? 3.2 : 1.6));
    for (let k = 0; k < 3; k++) {
      state.curSky[k] += (visualBm.sky[k] - state.curSky[k]) * lerpT;
      state.curFog[k] += (visualBm.fog[k] - state.curFog[k]) * lerpT;
    }

    state.surfaceScroll += 3.1 * dt;

    for (const c of state.clouds) {
      c.z += c.speed * dt;
      if (c.z > 24) {
        c.z = -28;
        c.x = (Math.random() - 0.5) * 32;
      }
    }
    for (const isl of state.islands) {
      isl.z += 3.1 * dt;
      if (isl.z > 26) {
        isl.z = -34;
        isl.x = (Math.random() < 0.5 ? -1 : 1) * (4.5 + Math.random() * 10.5);
        isl.y = visualBm.groundY - Math.random() * 2.5;
        isl.kind = visualBm.terrains[Math.floor(Math.random() * visualBm.terrains.length)];
      }
    }

    if (state.phase !== 'playing') {
      state.player.x = Math.sin(state.time * 0.9) * 2.2;
      state.player.z = 7.2 + Math.cos(state.time * 1.1) * 0.6;
      state.player.roll = -Math.cos(state.time * 0.9) * 0.25;
      return;
    }

    pilotSeconds[state.player.charIdx] += dt;

    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 1.6);
    if (state.player.invuln > 0) state.player.invuln = Math.max(0, state.player.invuln - dt);
    if (state.player.overdrive > 0) {
      state.player.overdrive = Math.max(0, state.player.overdrive - dt);
    }
    if (state.player.dragonBeam > 0) {
      state.player.dragonBeam = Math.max(0, state.player.dragonBeam - dt);
    }

    const dragon = state.enemies.find(isPurpleDragon)?.dragon;
    const wind = activeWind(dragon);
    const mx = input.moveX;
    const mz = input.moveZ;
    const movingForward = mx !== 0 || mz !== 0 ? mz < 0 : input.pointerActive && input.pointerZ < state.player.z;
    const moveBoost = movingForward && visualBm.id === 'shattered' && state.blackHoleBlend < 0.5 &&
      inAirflow(state.player.x, state.player.z) ? 1.35 : 1;
    const speed = (state.player.overdrive > 0 ? 19.5 : 15.5) * moveBoost;
    if (mx !== 0 || mz !== 0) {
      const len = Math.hypot(mx, mz);
      const scale = len > 1 ? 1 / len : 1;
      state.player.vx = mx * scale * speed * windSpeed(mx, wind?.x, wind?.down);
      state.player.vz = mz * scale * speed * windSpeed(mz, wind?.z, wind?.down);
      state.player.x = Math.max(-X_LIM, Math.min(X_LIM, state.player.x + state.player.vx * dt));
      state.player.z = Math.max(Z_TOP, Math.min(Z_BOT, state.player.z + state.player.vz * dt));
    } else if (input.pointerActive) {
      const targetDx = input.pointerX - state.player.x;
      const targetDz = input.pointerZ - state.player.z;
      const dx = targetDx * windSpeed(targetDx, wind?.x, wind?.down);
      const dz = targetDz * windSpeed(targetDz, wind?.z, wind?.down);
      state.player.vx = dx * 12;
      state.player.vz = dz * 12;
      state.player.x = Math.max(
        -X_LIM,
        Math.min(X_LIM, state.player.x + targetDx * Math.min(1, dt * 14 * moveBoost * windSpeed(targetDx, wind?.x, wind?.down))),
      );
      state.player.z = Math.max(
        Z_TOP,
        Math.min(Z_BOT, state.player.z + targetDz * Math.min(1, dt * 14 * moveBoost * windSpeed(targetDz, wind?.z, wind?.down))),
      );
    } else {
      state.player.vx *= 0.8;
      state.player.vz *= 0.8;
    }

    if (state.portal && !state.portal.passed && state.portal.z > state.player.z - 7) {
      state.player.x *= Math.max(0, 1 - dt * 2.7);
    }
    updatePortal(dt);
    const enteringPortal = state.portal !== null && !state.portal.passed;

    const targetRoll = Math.max(-0.48, Math.min(0.48, -state.player.vx * 0.032));
    state.player.roll += (targetRoll - state.player.roll) * Math.min(1, dt * 12);

    const ch = getPilot(state.player.charIdx);
    if (ch.hasJetpack && Math.random() < 0.35) {
      spawnParticles(
        state,
        state.player.x + (Math.random() < 0.5 ? -0.45 : 0.45),
        0.15,
        state.player.z + 1.3,
        '#6ceaff',
        1,
        3,
      );
    }

    if (!enteringPortal) updateCombat(dt, ch);

    for (let i = state.pickups.length - 1; i >= 0; i--) {
      const p = state.pickups[i];
      p.age += dt;
      p.z += (p.bossSupply ? 6.2 : 3.8) * dt;
      if (p.bossSupply && Math.hypot(p.x - state.player.x, p.z - state.player.z) < 5.2) {
        p.x += (state.player.x - p.x) * Math.min(1, dt * 2.7);
      }
      if (p.kind === 'nether_star') {
        const t = Math.min(1, dt * 2.1);
        p.x += (state.player.x - p.x) * t;
        p.z += (state.player.z - p.z) * t;
      }
      const canCollect = p.kind !== 'envelope' || getPilot(state.player.charIdx).id === DAVID_ID;
      if (canCollect && Math.hypot(p.x - state.player.x, p.z - state.player.z) < 1.65) {
        if (p.kind === 'swap') {
          const targetIdx = getTotemPilotIndex(p.startIdx, p.age);
          const target = getPilot(targetIdx);
          if (targetIdx === state.player.charIdx) {
            state.player.skills = Math.min(5, state.player.skills + 1);
            state.player.overdrive = Math.max(state.player.overdrive, 3.0);
            awardScore(state, 200);
            events.onSfx('pickup');
            events.onToast(`✦ 不死图腾 · ${target.label} 超频 + 技能充能！`);
          } else {
            getPilot(state.player.charIdx).onExit?.(state);
            state.player.charIdx = targetIdx;
            events.onSfx('swap');
            const skillLabel = target.skill ? `（${target.skill.name}）` : '';
            events.onToast(`✦ 不死图腾 · 切换：${target.label}${skillLabel}`);
          }
          spawnParticles(state, p.x, 0.3, p.z, target.tokenHex, 14, 7);
        } else if (p.kind === 'envelope') {
          collectEnvelope(state, events, p.x, p.z);
        } else if (p.kind === 'skill' || p.kind === 'nether_star') {
          events.onSfx('pickup');
          state.player.skills = Math.min(5, state.player.skills + 1);
          if (p.kind === 'nether_star') awardScore(state, 850);
          events.onToast(p.kind === 'nether_star' ? '✦ 凋零的下界之星 · +850 分 · 技能充能 +1' : '✦ 下界之星 · 技能充能 +1');
        } else if (p.kind === 'heart') {
          events.onSfx('pickup');
          state.player.hp = Math.min(state.player.maxHp, state.player.hp + 1);
          events.onToast('♥ 金苹果 · 生命恢复 +1');
        }
        state.pickups.splice(i, 1);
        events.onHudDirty();
        continue;
      }
      if (p.z > 17) state.pickups.splice(i, 1);
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      pt.vy -= 12 * dt;
      pt.rx += pt.vrx * dt;
      pt.ry += pt.vry * dt;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }

    for (let i = state.shockwaves.length - 1; i >= 0; i--) {
      const sw = state.shockwaves[i];
      sw.life -= dt;
      sw.r = sw.maxR * (1 - sw.life / 0.55);
      if (sw.life <= 0) state.shockwaves.splice(i, 1);
    }
  }

  initScenery();

  function getPilotUsage(): PilotUsage[] {
    const total = pilotSeconds.reduce((sum, seconds) => sum + seconds, 0);
    if (total <= 0) return [];
    return ROSTER.map((pilot, index) => ({ pilotId: pilot.id, seconds: pilotSeconds[index] }))
      .filter(({ seconds }) => seconds > 0)
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 3)
      .map(({ pilotId, seconds }) => ({ pilotId, basisPoints: Math.floor(seconds / total * 10000) }));
  }

  return {
    state,
    resetGame,
    getPilotUsage,
    togglePause,
    resumeGame,
    triggerSkill,
    update,
  };
}
