import { isMuted, toggleMuted, unlockAudio } from '@shared/audio/synth';
import { createGameInput } from '@shared/engine/input';
import { startGameLoop } from '@shared/engine/loop';
import { createVoxelStage } from '@shared/engine/stage';
import { X_LIM, Z_BOT, Z_TOP } from './constants';
import { mountFlightGuide } from './guide';
import { createFlightHud } from './hud';
import { mountFlightLeaderboard } from './leaderboard';
import { createElytraRenderer } from './renderer';
import { playSfx } from './sfx';
import { createCharacterShowcase } from './showcase';
import { createElytraSimulation, type ElytraSimulation } from './simulation';
import type { SimulationInput } from './types';

const JOYSTICK_RADIUS_PX = 48;
const TOUCH_MODE_STORAGE_KEY = 'elytra_zero_touch_movement';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

const canvas = document.querySelector<HTMLCanvasElement>('[data-flight-canvas]');

if (canvas) {
  const stage = createVoxelStage(canvas);
  const hud = createFlightHud();
  const leaderboard = mountFlightLeaderboard();
  const renderer = createElytraRenderer(stage);

  const stopResize = stage.onResize((width, height) => {
    renderer.resize(width, height);
  });

  hud.syncMute(isMuted());

  let simRef: ElytraSimulation | null = null;
  let hudDirty = false;

  const sim = createElytraSimulation({
    onSfx: playSfx,
    onToast: (text) => hud.showToast(text),
    onHudDirty: () => {
      if (simRef) {
        hud.sync(simRef.state);
      } else {
        hudDirty = true;
      }
    },
    onOverlay: (title, sub, btnText) => {
      gameInput.reset();
      hud.showOverlay(title, sub, btnText);
      if (simRef?.state.phase === 'gameover') {
        leaderboard.setScore(simRef.state.score, simRef.getPilotUsage());
      }
    },
    onHideOverlay: () => hud.hideOverlay(),
  });
  simRef = sim;
  mountFlightGuide(sim);

  const inputState: SimulationInput = {
    moveX: 0,
    moveZ: 0,
    pointerActive: false,
    pointerX: 0,
    pointerZ: 7.5,
  };

  const updatePointerTarget = (nx: number, ny: number): void => {
    const aspect = stage.aspect;
    const vScale = aspect < 0.8 ? 0.8 / Math.max(0.35, aspect) : 1;
    inputState.pointerX = clamp(nx * 11.2, -X_LIM, X_LIM);
    inputState.pointerZ = clamp(ny * 13.8 * vScale - 1.0, Z_TOP, Z_BOT);
  };

  const joystickEl = document.querySelector<HTMLElement>('[data-flight-joystick]');
  const joystickThumb = document.querySelector<HTMLElement>('[data-flight-joystick-thumb]');
  const touchModeSelect = document.querySelector<HTMLSelectElement>('[data-flight-touch-mode]');
  if (touchModeSelect) {
    try {
      touchModeSelect.value = localStorage.getItem(TOUCH_MODE_STORAGE_KEY) === 'joystick' ? 'joystick' : 'follow';
    } catch {
      // The touch mode still works for this page when storage is unavailable.
    }
  }
  const gameInput = createGameInput({
    canvas,
    joystickRadiusPx: JOYSTICK_RADIUS_PX,
    getTouchMovementMode: () => touchModeSelect?.value === 'joystick' ? 'joystick' : 'follow',
    isGameActive: () => sim.state.phase === 'playing',
    onJoystickChange: ({ active, originX, originY, x, y }) => {
      if (!joystickEl || !joystickThumb) return;
      joystickEl.hidden = !active;
      if (!active) return;
      joystickEl.style.transform = `translate(${originX}px, ${originY}px)`;
      joystickThumb.style.transform = `translate(${x * JOYSTICK_RADIUS_PX}px, ${y * JOYSTICK_RADIUS_PX}px)`;
    },
    onKeyDown: (event, keyLower) => {
      unlockAudio();
      if (event.repeat) return;
      if (event.key === ' ' && sim.state.phase === 'playing') {
        sim.triggerSkill();
        return;
      }
      if (
        (keyLower === 'p' || event.key === 'Escape') &&
        (sim.state.phase === 'playing' || sim.state.phase === 'paused')
      ) {
        sim.togglePause();
      }
    },
    onPointerDown: (nx, ny) => {
      unlockAudio();
      updatePointerTarget(nx, ny);
    },
    onPointerMove: updatePointerTarget,
    onSecondaryClick: () => {
      unlockAudio();
      sim.triggerSkill();
    },
    onDoubleTap: () => {
      unlockAudio();
      if (sim.state.phase === 'playing') {
        sim.triggerSkill();
      }
    },
  });

  touchModeSelect?.addEventListener('change', () => {
    gameInput.reset();
    try {
      localStorage.setItem(TOUCH_MODE_STORAGE_KEY, touchModeSelect.value);
    } catch {
      // Keep using the selected mode for this page.
    }
  });

  const { cabinetEl, startBtn, muteBtn, skillButtons, touchPauseBtn, fullscreenBtn } = hud.elements;

  type FullscreenElement = HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  type FullscreenDocument = Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void> | void;
  };

  const fsDoc = document as FullscreenDocument;
  let fullscreenLocked = false;
  let nativeFullscreenActive = false;

  const getNativeFullscreenEl = (): Element | null =>
    document.fullscreenElement ?? fsDoc.webkitFullscreenElement ?? null;

  const applyFullscreenLock = (locked: boolean): void => {
    fullscreenLocked = locked;
    hud.syncFullscreen(locked);
    stage.resize();
    requestAnimationFrame(() => stage.resize());
  };

  const enterFullscreenLock = (): void => {
    applyFullscreenLock(true);
    const target = (cabinetEl ?? document.documentElement) as FullscreenElement;
    try {
      const req = target.requestFullscreen ?? target.webkitRequestFullscreen;
      if (req) {
        const result = req.call(target);
        if (result && typeof result.catch === 'function') {
          void result.catch(() => {
            // Keep CSS viewport lock active when native Fullscreen API is unavailable/denied
          });
        }
      }
    } catch {
      // Keep CSS viewport lock active
    }
  };

  const exitFullscreenLock = (): void => {
    applyFullscreenLock(false);
    if (getNativeFullscreenEl()) {
      try {
        const exit = document.exitFullscreen ?? fsDoc.webkitExitFullscreen;
        if (exit) {
          const result = exit.call(document);
          if (result && typeof result.catch === 'function') {
            void result.catch(() => {
              // Ignore exit errors
            });
          }
        }
      } catch {
        // Ignore exit errors
      }
    }
  };

  const handleFullscreenChange = (): void => {
    const activeEl = getNativeFullscreenEl();
    if (activeEl) {
      nativeFullscreenActive = true;
      if (!fullscreenLocked) {
        applyFullscreenLock(true);
      }
    } else if (nativeFullscreenActive) {
      nativeFullscreenActive = false;
      if (fullscreenLocked) {
        applyFullscreenLock(false);
      }
    }
  };

  document.addEventListener('fullscreenchange', handleFullscreenChange);
  document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

  fullscreenBtn?.addEventListener('click', () => {
    unlockAudio();
    if (fullscreenLocked) {
      exitFullscreenLock();
    } else {
      enterFullscreenLock();
    }
  });

  startBtn?.addEventListener('click', () => {
    unlockAudio();
    if (!fullscreenLocked && window.matchMedia('(pointer: coarse)').matches) {
      enterFullscreenLock();
    }
    if (sim.state.phase === 'paused') {
      sim.resumeGame();
    } else {
      leaderboard.setScore(null);
      sim.resetGame();
    }
  });

  muteBtn?.addEventListener('click', () => {
    unlockAudio();
    hud.syncMute(toggleMuted());
  });

  const castSkill = (): void => {
    unlockAudio();
    sim.triggerSkill();
  };
  for (const button of skillButtons) button.addEventListener('click', castSkill);

  touchPauseBtn?.addEventListener('click', () => {
    unlockAudio();
    sim.togglePause();
  });

  const showcase = createCharacterShowcase({
    isPaused: () => fullscreenLocked,
  });

  hud.sync(sim.state);
  hudDirty = false;

  const stopLoop = startGameLoop((dt) => {
    const keys = gameInput.keys;
    let mx = 0;
    let mz = 0;
    if (keys.has('arrowleft') || keys.has('a')) mx -= 1;
    if (keys.has('arrowright') || keys.has('d')) mx += 1;
    if (keys.has('arrowup') || keys.has('w')) mz -= 1;
    if (keys.has('arrowdown') || keys.has('s')) mz += 1;

    if (mx === 0 && mz === 0 && gameInput.joystick.active) {
      mx = gameInput.joystick.x;
      mz = gameInput.joystick.y;
    }

    inputState.moveX = mx;
    inputState.moveZ = mz;
    inputState.pointerActive = gameInput.pointer.active;

    hud.tickToast(dt);
    sim.update(dt, inputState);
    if (hudDirty) {
      hudDirty = false;
      hud.sync(sim.state);
    }
    renderer.render(sim.state);
    showcase.update(dt);
    if (!fullscreenLocked) leaderboard.update(dt);
  });

  window.addEventListener(
    'pagehide',
    () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      hud.syncFullscreen(false);
      stopLoop();
      stopResize();
      gameInput.dispose();
      showcase.dispose();
      leaderboard.dispose();
      renderer.dispose();
      stage.dispose();
    },
    { once: true },
  );
}
