import { BOSS_NAMES, getBiomeForWave, isBoss } from './constants';
import { getPilot } from './roster';
import type { SimulationState } from './types';

export interface FlightHudElements {
  readonly cabinetEl: HTMLElement | null;
  readonly startBtn: HTMLButtonElement | null;
  readonly muteBtn: HTMLButtonElement | null;
  readonly skillButtons: NodeListOf<HTMLButtonElement>;
  readonly touchPauseBtn: HTMLButtonElement | null;
  readonly fullscreenBtn: HTMLButtonElement | null;
}

export interface FlightHud {
  readonly elements: FlightHudElements;
  sync(state: SimulationState): void;
  syncMute(muted: boolean): void;
  syncFullscreen(locked: boolean): void;
  showToast(text: string, durationSec?: number): void;
  tickToast(dt: number): void;
  showOverlay(title: string, sub: string, btnText: string): void;
  hideOverlay(): void;
}

export function createFlightHud(root: ParentNode = document): FlightHud {
  const cabinetEl = root.querySelector<HTMLElement>('[data-flight-cabinet]');
  const scoreEl = root.querySelector<HTMLElement>('[data-flight-score]');
  const bestEl = root.querySelector<HTMLElement>('[data-flight-best]');
  const waveEl = root.querySelector<HTMLElement>('[data-flight-wave]');
  const heartsEl = root.querySelector<HTMLElement>('[data-flight-hearts]');
  const charEl = root.querySelector<HTMLElement>('[data-flight-char]');
  const skillButtons = root.querySelectorAll<HTMLButtonElement>('[data-flight-skill]');
  const skillLabels = root.querySelectorAll<HTMLElement>('[data-flight-skill-label]');
  const touchControls = root.querySelector<HTMLElement>('[data-flight-touch-controls]');
  const touchPauseBtn = root.querySelector<HTMLButtonElement>('[data-flight-touch-pause]');
  const touchModeField = root.querySelector<HTMLElement>('[data-flight-touch-mode-field]');
  const muteBtn = root.querySelector<HTMLButtonElement>('[data-flight-mute]');
  const fullscreenBtn = root.querySelector<HTMLButtonElement>('[data-flight-fullscreen]');
  const bossBarEl = root.querySelector<HTMLElement>('[data-flight-boss-bar]');
  const bossNameEl = root.querySelector<HTMLElement>('[data-flight-boss-name]');
  const bossFillEl = root.querySelector<HTMLElement>('[data-flight-boss-fill]');
  const toastEl = root.querySelector<HTMLElement>('[data-flight-toast]');
  const overlayEl = root.querySelector<HTMLElement>('[data-flight-overlay]');
  const overlayTitleEl = root.querySelector<HTMLElement>('[data-flight-overlay-title]');
  const overlaySubEl = root.querySelector<HTMLElement>('[data-flight-overlay-sub]');
  const startBtn = root.querySelector<HTMLButtonElement>('[data-flight-start]');

  let toastTimer = 0;

  function sync(state: SimulationState): void {
    const ch = getPilot(state.player.charIdx);
    const bm = getBiomeForWave(state.wave);

    if (scoreEl) scoreEl.textContent = String(state.score).padStart(6, '0');
    if (bestEl) bestEl.textContent = String(state.bestScore).padStart(6, '0');
    if (waveEl) waveEl.textContent = `W${String(state.wave).padStart(2, '0')}·${bm.name}`;
    if (heartsEl) {
      heartsEl.textContent =
        '♥'.repeat(Math.max(0, state.player.hp)) +
        '♡'.repeat(Math.max(0, state.player.maxHp - state.player.hp));
    }
    if (charEl) charEl.textContent = ch.label;
    const playing = state.phase === 'playing';
    const paused = state.phase === 'paused';
    if (touchControls) touchControls.hidden = !playing && !paused;
    if (touchPauseBtn) touchPauseBtn.textContent = paused ? '继续' : '暂停';
    if (touchModeField) touchModeField.hidden = state.phase !== 'title' && !paused;
    const skillLabel = ch.skill ? `${ch.skill.name} ×${state.player.skills}` : '无符卡';
    for (const button of skillButtons) button.disabled = !playing || !ch.skill || state.player.skills === 0;
    for (const label of skillLabels) {
      label.textContent = ch.skill && label.dataset.flightSkillLabel === 'touch'
        ? `符卡 ×${state.player.skills}`
        : skillLabel;
    }

    const boss = state.enemies.find((e) => isBoss(e.type));
    if (bossBarEl && bossFillEl) {
      if (boss) {
        bossBarEl.hidden = false;
        const pct = boss.maxHp > 0 ? Math.max(0, (boss.hp / boss.maxHp) * 100) : 0;
        bossFillEl.style.width = `${pct}%`;
        if (bossNameEl && isBoss(boss.type)) {
          const detail = boss.shields > 0 ? ` · 护盾 ${boss.shields}` :
            (boss.type === 'boss_flagship' || boss.type === 'boss_wither') && boss.stage === 2 ? ' · 第二阶段' : '';
          const queen = boss.queen;
          const name = queen
            ? queen.move === 'cocoon' || queen.move === 'egg' ? '末影龙蛋' : `末影龙母 · 第 ${queen.bar} / 2 条血`
            : boss.dragon ? `${BOSS_NAMES[boss.type]} · 紫焰形态` : BOSS_NAMES[boss.type];
          bossNameEl.textContent = `${name} · W${state.wave}${detail}`;
        }
      } else {
        bossBarEl.hidden = true;
      }
    }
  }

  function syncMute(muted: boolean): void {
    if (!muteBtn) return;
    muteBtn.textContent = muted ? '静音' : '音效';
    muteBtn.setAttribute('aria-pressed', String(muted));
  }

  function syncFullscreen(locked: boolean): void {
    cabinetEl?.classList.toggle('is-fullscreen-locked', locked);
    document.documentElement.classList.toggle('flight-fs-lock', locked);
    document.body.classList.toggle('flight-fs-lock', locked);
    if (!fullscreenBtn) return;
    fullscreenBtn.textContent = locked ? '✕ 退出' : '⛶ 全屏';
    fullscreenBtn.setAttribute('aria-pressed', String(locked));
    fullscreenBtn.setAttribute('aria-label', locked ? '退出全屏锁定' : '锁死全屏');
    fullscreenBtn.title = locked ? '退出全屏锁定' : '锁死全屏';
  }

  function showToast(text: string, durationSec = 2.0): void {
    if (!toastEl) return;
    toastEl.textContent = text;
    toastEl.hidden = false;
    toastTimer = durationSec;
  }

  function tickToast(dt: number): void {
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) {
        toastTimer = 0;
        if (toastEl) toastEl.hidden = true;
      }
    }
  }

  function showOverlay(title: string, sub: string, btnText: string): void {
    if (!overlayEl) return;
    overlayEl.hidden = false;
    if (overlayTitleEl) overlayTitleEl.textContent = title;
    if (overlaySubEl) overlaySubEl.textContent = sub;
    if (startBtn) startBtn.textContent = btnText;
  }

  function hideOverlay(): void {
    if (overlayEl) overlayEl.hidden = true;
  }

  return {
    elements: {
      cabinetEl,
      startBtn,
      muteBtn,
      skillButtons,
      touchPauseBtn,
      fullscreenBtn,
    },
    sync,
    syncMute,
    syncFullscreen,
    showToast,
    tickToast,
    showOverlay,
    hideOverlay,
  };
}
