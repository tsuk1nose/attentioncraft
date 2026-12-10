import * as THREE from 'three';
import { createCharacterRig } from '@shared/characters/rig';
import type { PoseInputState } from '@shared/characters/types';
import { prefersReducedMotion, createVoxelStage } from '@shared/engine/stage';
import { createVoxelMaterial } from '@shared/voxel/materials';
import { createVoxelGeometry } from '@shared/voxel/meshBuilder';
import { PILOTS_BY_ID, ROSTER } from './roster';
import type { PilotPreviewRig } from './types';

export interface CharacterShowcaseOptions {
  root?: ParentNode;
  isPaused: () => boolean;
  initialPilotId?: string;
}

export interface CharacterShowcase {
  select(id: string): void;
  update(dt: number): void;
  dispose(): void;
}

const DEFAULT_YAW = 0.28;
const AUTO_SPIN_RAD_PER_SEC = 0.34;
const DRAG_RAD_PER_PX = 0.012;
const CLICK_MAX_DRAG_PX = 6;

const poseInput: PoseInputState = {
  lookX: 0,
  lookY: 0,
  greet: 0,
  animate: true,
};

function createPedestalGeometry(): THREE.BufferGeometry {
  return createVoxelGeometry((b) => {
    b.boxCenter(0, -0.7, 0, 14, 1.4, 14, '#24372f');
    b.boxCenter(0, -1.6, 0, 16, 1.0, 16, '#172620');
    for (const sx of [-6.4, 6.4]) {
      for (const sz of [-6.4, 6.4]) {
        b.boxCenter(sx, -0.05, sz, 1.4, 0.25, 1.4, '#b7d49a', 0.25);
      }
    }
  });
}

export function createCharacterShowcase(
  opts: CharacterShowcaseOptions,
): CharacterShowcase {
  const root = opts.root ?? document;
  const canvas = root.querySelector<HTMLCanvasElement>('[data-showcase-canvas]');
  const tabList = root.querySelector<HTMLElement>('[data-showcase-tabs]');
  const tabs = tabList ? ROSTER.map((pilot) => {
    const button = tabList.ownerDocument.createElement('button');
    button.type = 'button';
    button.className = 'showcase-tab';
    button.setAttribute('role', 'tab');
    button.dataset.showcaseTab = pilot.id;

    const swatch = tabList.ownerDocument.createElement('i');
    swatch.style.background = pilot.tokenHex;
    const name = tabList.ownerDocument.createElement('span');
    name.textContent = pilot.name;
    button.append(swatch, name);
    return button;
  }) : [];
  tabList?.replaceChildren(...tabs);
  const swatchEl = root.querySelector<HTMLElement>('[data-showcase-swatch]');
  const nameEl = root.querySelector<HTMLElement>('[data-showcase-name]');
  const taglineEl = root.querySelector<HTMLElement>('[data-showcase-tagline]');
  const gearEl = root.querySelector<HTMLElement>('[data-showcase-gear]');
  const weaponNameEl = root.querySelector<HTMLElement>('[data-showcase-weapon-name]');
  const weaponDescEl = root.querySelector<HTMLElement>('[data-showcase-weapon-desc]');
  const skillNameEl = root.querySelector<HTMLElement>('[data-showcase-skill-name]');
  const skillDescEl = root.querySelector<HTMLElement>('[data-showcase-skill-desc]');

  let activeId = (opts.initialPilotId && PILOTS_BY_ID.get(opts.initialPilotId)?.id) || ROSTER[0].id;

  const updateDossier = (id: string): void => {
    const entry = PILOTS_BY_ID.get(id) ?? ROSTER[0];

    for (const tab of tabs) {
      const selected = tab.dataset.showcaseTab === entry.id;
      tab.setAttribute('aria-selected', String(selected));
      tab.classList.toggle('is-active', selected);
    }

    if (swatchEl) swatchEl.style.background = entry.tokenHex;
    if (nameEl) nameEl.textContent = entry.name;
    if (taglineEl) taglineEl.textContent = entry.tagline;
    if (gearEl) gearEl.textContent = entry.gear;
    if (weaponNameEl) weaponNameEl.textContent = entry.weaponName;
    if (weaponDescEl) weaponDescEl.textContent = entry.weaponDesc;
    if (skillNameEl) skillNameEl.textContent = entry.skill?.name ?? '无符卡';
    if (skillDescEl) skillDescEl.textContent = entry.skill?.description ?? '';
  };

  if (!canvas) {
    const onTabClick = (event: Event): void => {
      const target = event.currentTarget;
      if (!(target instanceof HTMLButtonElement)) return;
      const id = target.dataset.showcaseTab;
      if (id && PILOTS_BY_ID.has(id)) {
        activeId = id;
        updateDossier(id);
      }
    };
    for (const tab of tabs) {
      tab.addEventListener('click', onTabClick);
    }
    updateDossier(activeId);

    return {
      select(id: string): void {
        if (!PILOTS_BY_ID.has(id)) return;
        activeId = id;
        updateDossier(id);
      },
      update(): void {
        // No canvas present
      },
      dispose(): void {
        for (const tab of tabs) {
          tab.removeEventListener('click', onTabClick);
        }
      },
    };
  }

  const reducedMotion = prefersReducedMotion();
  const stage = createVoxelStage(canvas, {
    antialias: true,
    alpha: false,
    clearColor: 0x0f1a17,
    maxDpr: 2,
  });

  const scene = new THREE.Scene();
  const fogColor = new THREE.Color(0x0f1a17);
  const camera = new THREE.PerspectiveCamera(34, stage.aspect, 1, 260);

  const updateCamera = (aspect: number): void => {
    camera.aspect = aspect;
    camera.position.set(
      0,
      20.5,
      aspect < 0.85 ? 68 * (0.85 / Math.max(0.55, aspect)) : 68,
    );
    camera.lookAt(0, 17.0, 0);
    camera.updateProjectionMatrix();
  };
  updateCamera(stage.aspect);

  const turntable = new THREE.Group();
  turntable.rotation.order = 'YXZ';
  scene.add(turntable);

  const pedestalGeom = createPedestalGeometry();
  const pedestalMat = createVoxelMaterial({
    fogColor,
    fogStartY: 50,
    fogRangeY: 20,
  });
  const pedestalMesh = new THREE.Mesh(pedestalGeom, pedestalMat);
  turntable.add(pedestalMesh);

  const rigs = new Map<string, PilotPreviewRig>();

  const ensureRig = (id: string): PilotPreviewRig => {
    let rig = rigs.get(id);
    if (!rig) {
      const { model } = PILOTS_BY_ID.get(id) ?? ROSTER[0];
      rig = typeof model === 'string' ? createCharacterRig(model, fogColor) : model.createPreviewRig(fogColor);
      rig.root.visible = false;
      turntable.add(rig.root);
      rigs.set(id, rig);
    }
    return rig;
  };

  let yaw = DEFAULT_YAW;
  let elapsed = 0;
  let greetTimer = 0;
  let inView = true;

  let dragging = false;
  let activePointerId: number | null = null;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let dragDist = 0;

  const renderFrame = (): void => {
    const rig = ensureRig(activeId);
    poseInput.animate = !reducedMotion;
    poseInput.greet = reducedMotion ? 0 : Math.min(1, greetTimer / 0.5);
    rig.updatePose(reducedMotion ? 0 : elapsed, poseInput);
    turntable.rotation.y = yaw;
    stage.renderer.render(scene, camera);
  };

  const stopResize = stage.onResize((_w, _h, aspect) => {
    updateCamera(aspect);
    if (inView && !document.hidden && !opts.isPaused()) {
      renderFrame();
    }
  });

  let observer: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === canvas) {
            inView = entry.isIntersecting;
          }
        }
      },
      { threshold: 0.01 },
    );
    observer.observe(canvas);
  }

  const select = (id: string): void => {
    if (!PILOTS_BY_ID.has(id)) return;
    activeId = id;
    updateDossier(id);
    const nextRig = ensureRig(id);
    for (const [rigId, rig] of rigs) {
      rig.root.visible = rigId === id;
    }
    nextRig.root.visible = true;
    greetTimer = reducedMotion ? 0 : 0.8;
    if (inView && !document.hidden && !opts.isPaused()) {
      renderFrame();
    }
  };

  const onTabClick = (event: Event): void => {
    const target = event.currentTarget;
    if (!(target instanceof HTMLButtonElement)) return;
    const id = target.dataset.showcaseTab;
    if (id && PILOTS_BY_ID.has(id)) {
      select(id);
    }
  };

  for (const tab of tabs) {
    tab.addEventListener('click', onTabClick);
  }

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    dragging = true;
    activePointerId = event.pointerId;
    downX = event.clientX;
    downY = event.clientY;
    lastX = event.clientX;
    dragDist = 0;
    canvas.classList.add('is-dragging');
    if (event.pointerType !== 'touch' && canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Ignore pointer capture failures
      }
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!dragging || event.pointerId !== activePointerId) return;
    const dx = event.clientX - lastX;
    lastX = event.clientX;
    dragDist = Math.max(dragDist, Math.hypot(event.clientX - downX, event.clientY - downY));
    yaw += dx * DRAG_RAD_PER_PX;
    if (reducedMotion && inView && !document.hidden && !opts.isPaused()) {
      renderFrame();
    }
  };

  const onPointerEnd = (event: PointerEvent): void => {
    if (!dragging || event.pointerId !== activePointerId) return;
    const wasClick = event.type === 'pointerup' && dragDist < CLICK_MAX_DRAG_PX;
    dragging = false;
    activePointerId = null;
    canvas.classList.remove('is-dragging');
    if (wasClick && !reducedMotion) {
      greetTimer = 1.6;
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);

  select(activeId);

  return {
    select,
    update(dt: number): void {
      if (!inView || document.hidden || opts.isPaused()) return;
      if (!reducedMotion) {
        elapsed += dt;
        if (!dragging) {
          yaw += dt * AUTO_SPIN_RAD_PER_SEC;
        }
        if (greetTimer > 0) {
          greetTimer = Math.max(0, greetTimer - dt);
        }
      }
      renderFrame();
    },
    dispose(): void {
      observer?.disconnect();
      observer = null;
      stopResize();
      for (const tab of tabs) {
        tab.removeEventListener('click', onTabClick);
      }
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.classList.remove('is-dragging');
      for (const rig of rigs.values()) {
        turntable.remove(rig.root);
        rig.dispose();
      }
      rigs.clear();
      pedestalGeom.dispose();
      pedestalMat.dispose();
      scene.clear();
      stage.dispose();
    },
  };
}
