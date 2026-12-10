export interface NormalizedPointer {
  active: boolean;
  nx: number;
  ny: number;
}

export interface TouchJoystickState {
  active: boolean;
  originX: number;
  originY: number;
  x: number;
  y: number;
}

export type TouchMovementMode = 'joystick' | 'follow';

export interface GameInputOptions {
  canvas: HTMLCanvasElement;
  isGameActive?: () => boolean;
  preventKeys?: readonly string[];
  joystickRadiusPx?: number;
  getTouchMovementMode?: () => TouchMovementMode;
  onKeyDown?: (event: KeyboardEvent, keyLower: string) => void;
  onKeyUp?: (event: KeyboardEvent, keyLower: string) => void;
  onPointerDown?: (nx: number, ny: number, event: PointerEvent) => void;
  onPointerMove?: (nx: number, ny: number, event: PointerEvent) => void;
  onPointerUp?: () => void;
  onSecondaryClick?: (event: PointerEvent) => void;
  onDoubleTap?: (event: PointerEvent) => void;
  onJoystickChange?: (state: Readonly<TouchJoystickState>) => void;
}

export interface GameInput {
  readonly keys: ReadonlySet<string>;
  readonly pointer: Readonly<NormalizedPointer>;
  readonly joystick: Readonly<TouchJoystickState>;
  reset(): void;
  dispose(): void;
}

const DEFAULT_PREVENT_KEYS: readonly string[] = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  ' ',
];

export function isFormControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

const TOUCH_DEADZONE_PX = 6;
const TAP_DURATION_MS = 250;
const TAP_MOVE_PX = 12;
const DOUBLE_TAP_WINDOW_MS = 280;
const DOUBLE_TAP_DIST_PX = 44;
const DRAG_ALONG_FACTOR = 1.35;

export function createGameInput(opts: GameInputOptions): GameInput {
  const { canvas } = opts;
  const preventKeys = opts.preventKeys ?? DEFAULT_PREVENT_KEYS;
  const radius = Math.max(TOUCH_DEADZONE_PX + 1, opts.joystickRadiusPx ?? 48);
  const keys = new Set<string>();
  const pointer: NormalizedPointer = { active: false, nx: 0, ny: 0 };
  const joystick: TouchJoystickState = { active: false, originX: 0, originY: 0, x: 0, y: 0 };

  let activePointerId: number | null = null;
  let activeTouchId: number | null = null;
  let canvasLeft = 0;
  let canvasTop = 0;
  let touchStartX = 0;
  let touchStartY = 0;
  let tapStartTime: number | null = null;
  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;

  const resetJoystick = (): void => {
    if (!joystick.active) return;
    joystick.active = false;
    joystick.x = 0;
    joystick.y = 0;
    opts.onJoystickChange?.(joystick);
  };

  const tryCapturePointer = (pointerId: number): void => {
    if (canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(pointerId);
      } catch {
        // Ignore capture errors on synthetic pointers
      }
    }
  };

  const updatePointerCoords = (event: PointerEvent): boolean => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    pointer.nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    return true;
  };

  const startPointer = (event: PointerEvent): void => {
    if (activePointerId !== null || !updatePointerCoords(event)) return;
    activePointerId = event.pointerId;
    pointer.active = true;
    tryCapturePointer(event.pointerId);
    opts.onPointerDown?.(pointer.nx, pointer.ny, event);
  };

  const movePointer = (event: PointerEvent): void => {
    if (event.pointerId === activePointerId && updatePointerCoords(event)) {
      opts.onPointerMove?.(pointer.nx, pointer.ny, event);
    }
  };

  const endPointer = (event: PointerEvent): void => {
    if (event.pointerId !== activePointerId) return;
    activePointerId = null;
    pointer.active = false;
    opts.onPointerUp?.();
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (isFormControl(event.target) || (event.key === ' ' && event.target instanceof HTMLButtonElement)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const active = opts.isGameActive ? opts.isGameActive() : true;
    if (active && preventKeys.includes(event.key)) {
      event.preventDefault();
    }

    const keyLower = event.key.toLowerCase();
    keys.add(keyLower);
    opts.onKeyDown?.(event, keyLower);
  };

  const handleKeyUp = (event: KeyboardEvent): void => {
    const keyLower = event.key.toLowerCase();
    keys.delete(keyLower);
    opts.onKeyUp?.(event, keyLower);
  };

  const reset = (): void => {
    keys.clear();
    activePointerId = null;
    activeTouchId = null;
    pointer.active = false;
    resetJoystick();
    tapStartTime = null;
    lastTapTime = 0;
  };

  const handlePointerDown = (event: PointerEvent): void => {
    const active = opts.isGameActive ? opts.isGameActive() : true;
    if (!active) return;

    if (event.pointerType === 'touch') {
      if (activeTouchId !== null) {
        tapStartTime = null;
        lastTapTime = 0;
        return;
      }
      activeTouchId = event.pointerId;
      touchStartX = event.clientX;
      touchStartY = event.clientY;
      tapStartTime = performance.now();
      if (opts.getTouchMovementMode?.() === 'follow') {
        startPointer(event);
        return;
      }
      const rect = canvas.getBoundingClientRect();
      canvasLeft = rect.left;
      canvasTop = rect.top;
      joystick.originX = touchStartX - canvasLeft;
      joystick.originY = touchStartY - canvasTop;
      joystick.active = true;
      tryCapturePointer(event.pointerId);
      opts.onJoystickChange?.(joystick);
      return;
    }

    if (event.button === 2) {
      opts.onSecondaryClick?.(event);
      return;
    }

    startPointer(event);
  };

  const handlePointerMove = (event: PointerEvent): void => {
    if (opts.isGameActive?.() === false) {
      if (event.pointerId === activeTouchId) reset();
      return;
    }
    if (event.pointerType === 'touch') {
      if (event.pointerId !== activeTouchId) return;
      if (tapStartTime !== null && Math.hypot(event.clientX - touchStartX, event.clientY - touchStartY) > TAP_MOVE_PX) {
        tapStartTime = null;
        lastTapTime = 0;
      }
      if (!joystick.active) {
        movePointer(event);
        return;
      }
      const dx = event.clientX - canvasLeft - joystick.originX;
      const dy = event.clientY - canvasTop - joystick.originY;
      const dist = Math.hypot(dx, dy);
      if (dist <= TOUCH_DEADZONE_PX) {
        joystick.x = 0;
        joystick.y = 0;
        opts.onJoystickChange?.(joystick);
        return;
      }
      const mag = Math.min(1, (dist - TOUCH_DEADZONE_PX) / (radius - TOUCH_DEADZONE_PX));
      const nx = dx / dist;
      const ny = dy / dist;
      joystick.x = nx * mag;
      joystick.y = ny * mag;
      const dragLimit = radius * DRAG_ALONG_FACTOR;
      if (dist > dragLimit) {
        const pull = dist - dragLimit;
        joystick.originX += nx * pull;
        joystick.originY += ny * pull;
      }
      opts.onJoystickChange?.(joystick);
      return;
    }

    movePointer(event);
  };

  const handlePointerUp = (event: PointerEvent): void => {
    endPointer(event);
    if (event.pointerType === 'touch') {
      if (event.pointerId !== activeTouchId) return;
      const now = performance.now();
      const isTap = event.type === 'pointerup' &&
        (opts.isGameActive?.() ?? true) &&
        tapStartTime !== null && now - tapStartTime <= TAP_DURATION_MS &&
        Math.hypot(event.clientX - touchStartX, event.clientY - touchStartY) <= TAP_MOVE_PX;
      activeTouchId = null;
      tapStartTime = null;
      resetJoystick();
      if (!isTap) {
        lastTapTime = 0;
      } else if (
        lastTapTime > 0 && now - lastTapTime <= DOUBLE_TAP_WINDOW_MS &&
        Math.hypot(event.clientX - lastTapX, event.clientY - lastTapY) <= DOUBLE_TAP_DIST_PX
      ) {
        lastTapTime = 0;
        opts.onDoubleTap?.(event);
      } else {
        lastTapTime = now;
        lastTapX = event.clientX;
        lastTapY = event.clientY;
      }
    }
  };

  const handleContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', reset);
  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('pointercancel', handlePointerUp);
  canvas.addEventListener('lostpointercapture', handlePointerUp);
  canvas.addEventListener('contextmenu', handleContextMenu);

  return {
    keys,
    pointer,
    joystick,
    reset,
    dispose(): void {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', reset);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('pointercancel', handlePointerUp);
      canvas.removeEventListener('lostpointercapture', handlePointerUp);
      canvas.removeEventListener('contextmenu', handleContextMenu);
      reset();
    },
  };
}
