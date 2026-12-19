import * as T from 'three';
import { createCharacterRig } from '@shared/characters/rig';
import type { CharacterId } from '@shared/characters/types';
import {
  centre,
  height,
  Run,
  clamp,
  laneWidth,
  landingOffset,
  roadHalfWidth,
  realms,
  smooth,
  type Biome,
} from './run';

import { createWake } from './wake';
import { landscape, valley } from './landscape';

const white = 0xf6ffff;
const rand = (n: number) => Math.abs(Math.sin(n * 471.78) * 3543) % 1;
const frosts = [0x5bb9ed, 0x72cdf9, 0x60bff6, 0x76d6fc, 0x56b4ef];
const sides = [-1, 1];

export function createWorld(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const camera = new T.PerspectiveCamera(52, 1, 0.1, 350);
  const scene = new T.Scene();
  const fog = new T.FogExp2(0xc3edff, 0.011);
  scene.fog = fog;
  function climate(top: number, horizon: number, sun: number, dust: number) {
    return { top: new T.Color(top), horizon: new T.Color(horizon), sun: new T.Color(sun), dust };
  }
  const skies = {
    snow: climate(0x399aee, 0xc3edff, 0xfff4d8, white),
    glacier: climate(0x1652aa, 0x9deeff, 0xdcffff, white),
    lava: climate(0x230e28, 0xb54329, 0xffcfaa, 0xffb12a),
    stars: climate(0x090d33, 0x5f4c9f, 0xf4caff, 0xf4b0ff),
    meadow: climate(0x238de6, 0xcafaff, 0xfff8da, 0xfff399),
    forest: climate(0x3288bf, 0xbdebc2, 0xffedbb, 0xd2ff76),
    cherry: climate(0x9f83eb, 0xffcfdf, 0xffebee, 0xffaccb),
    desert: climate(0x4ba3dc, 0xffde9c, 0xffd695, 0xffd977),
  };
  const zenith = new T.Color();
  const background = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: { topColor: { value: zenith }, horizon: { value: fog.color } },
      vertexShader: 'varying float h; void main(){ h=position.y; gl_Position=vec4(position.xy,1.,1.); }',
      fragmentShader: `varying float h;
      uniform vec3 topColor, horizon;
      void main(){
        gl_FragColor=vec4(mix(horizon,topColor,smoothstep(0.,1.,h)),1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  background.renderOrder = -1;
  background.frustumCulled = false;
  scene.add(background);
  let realm: Biome | undefined;
  const portal = new T.Mesh(
    new T.PlaneGeometry(12.9, 8),
    new T.MeshBasicMaterial({ color: 0xb44aff, transparent: true, opacity: 0.32, depthWrite: false }),
  );
  scene.add(portal);
  scene.add(new T.HemisphereLight(0xfffaff, 0xaccfff, 1.9));
  const sun = new T.DirectionalLight(0xfff4d8, 2.05);
  sun.position.set(-6, 10, 5);
  scene.add(sun);
  const cube = new T.BoxGeometry();
  const material = new T.MeshLambertMaterial();
  const terrain = new T.InstancedMesh(cube, material, 9000);
  const wake = createWake(scene);
  const fx = new T.InstancedMesh(cube, material, 160);
  scene.add(terrain, fx);
  terrain.frustumCulled = fx.frustumCulled = false;
  const m = new T.Matrix4(),
    color = new T.Color();
  let batch = terrain,
    count = 0;
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    c: number,
    dx = 0,
    dy = 0,
  ) {
    m.set(w, 0, -dx * l, x, 0, h, -dy * l, y, 0, 0, l, z, 0, 0, 0, 1);
    batch.setMatrixAt(count, m);
    batch.setColorAt(count++, color.setHex(c));
  }
  function flush() {
    batch.count = count;
    batch.instanceMatrix.needsUpdate = true;
    batch.instanceColor!.needsUpdate = true;
    count = 0;
  }
  const drawLand = landscape(box);
  const drawValley = valley(box);
  function pine(x: number, y: number, z: number, k: number) {
    box(x, y + k, z, 0.55 * k, 3 * k, 0.55 * k, 0x614a46);
    for (let j = 0; j < 4; j++) {
      const w = (3.6 - 0.77 * j) * k;
      box(x, y + (2 + j) * k, z, w, k, w, j % 2 ? 0x197481 : 0x145268);
      box(x, y + (2.57 + j) * k, z, w + 0.08, 0.38 * k, w + 0.08, white);
    }
  }
  function build(r: Run, base: number) {
    batch = terrain;
    const lava = realm === 'lava',
      stars = realm === 'stars';
    // The overhead camera can see well behind the boat. Keep the valley independent
    // of the elevated road so it also runs below ramps, missing tiles and drops.
    for (let s = Math.floor((base - 80) / 5) * 5; s < base + 180; s += 5) {
      drawValley(r.biomeAt(s), centre(s), height(s), s);
    }
    for (let s = base - 14; s < base + 158; s++) {
      const x = (centre(s) + centre(s + 1)) / 2,
        y = (r.elevation(s) + r.elevation(s + 1, true)) / 2,
        z = -s - 0.5;
      const dx = centre(s + 1) - centre(s),
        dy = r.elevation(s + 1, true) - r.elevation(s);
      let hole = 99,
        gap = false,
        pad = 99,
        guide = 99,
        strip = 0,
        lip = false,
        warning = 99;
      for (let i = 0; i < r.gates.length; i++) {
        const g = r.gates[i],
          d = s - g.s;
        if (g.kind === 'hole') {
          if (d >= 0 && d < g.length) hole = g.x;
          if (d < 0 && d >= -2) warning = g.x;
        }
        if (g.kind === 'jump') {
          if (d === 0) pad = g.x;
          if (d < 0 && d >= -18 && d % 3 === 0) guide = g.x;
          gap ||= d >= 1 && d < g.length;
        }
        if (g.kind === 'cliff') {
          lip ||= d >= -2 && d < 0;
          if (d >= 0 && d < g.length * 0.28) gap = true;
          else if (d >= 0 && d < g.length + 12) strip = landingOffset(g.x, d - g.length);
        }
      }
      if (!gap) {
        for (let j = -roadHalfWidth; j < roadHalfWidth; j++) {
          const u = j + 0.5;
          if (Math.abs(hole - u) < 2 || (strip && Math.abs(u - strip) > roadHalfWidth - Math.abs(strip)))
            continue;
          const t = rand(s * 13 + j);
          let c = frosts[Math.floor(t * 5)];
          if (Math.abs(warning - u) < 2) c = (s + j) % 2 ? 0xff572c : 0xffcd45;
          else if (pad !== 99) c = 0xfc6836;
          else if (lip) c = j % 2 ? 0xffdd39 : 0x202749;
          else if (strip && Math.abs(u - strip) > roadHalfWidth - Math.abs(strip) - 1) c = 0x54ffce;
          else if (Math.abs(u) > 5) c = s % 6 < 3 ? 0xf6ffff : 0x299acd;
          box(x + u, y - 0.55, z, 1.003, 1.1, 1.004, c, dx, dy);
          if (t < 0.12 && pad === 99 && warning === 99)
            box(x + u, y + 0.007, z, 0.56, 0.008, 0.09, 0xc3f9ff, dx, dy);
        }
        if (pad !== 99) {
          box(x + pad, y + 0.08, z, laneWidth, 0.16, 1, 0x54fc25, dx, dy);
          box(x + pad, y + 0.17, z, laneWidth - 0.4, 0.025, 0.6, 0xb5ff4c, dx, dy);
        }
        if (guide !== 99) {
          for (const side of sides) {
            box(x + guide + side * 0.38, y + 0.018, z, 0.22, 0.03, 0.44, 0x1cb453, dx, dy);
            box(x + guide + side * 0.15, y + 0.018, z - 0.26, 0.28, 0.03, 0.24, 0x95ff47, dx, dy);
          }
        }
        if (s % 12 === 0 && !strip)
          for (const side of sides) {
            const u = x + side * 5.92;
            if (Math.abs(side * 5.92 - hole) < 2) continue;
            box(u, y + 0.79, z, 0.14, 1.65, 0.14, 0x244462);
            box(u + side * 0.42, y + 1.37, z, 0.85, 0.56, 0.09, 0xff4635);
            box(u + side * 0.42, y + 1.37, z + 0.06, 0.15, 0.57, 0.05, white);
          }
      }
      if (s % 38 === 0 && !lava && !stars) {
        const u = rand(s) * 60 - 30;
        box(u, 46, z, 18, 1, 5, white);
        box(u + 1, 47, z, 10, 2, 5, white);
      }
      if (s % 5 === 0) {
        const bank = height(s) - 3.5;
        for (const side of sides) {
          const seed = s + side * 33,
            k = rand(seed),
            biome = r.biomeAt(s + (rand(seed + 19) - 0.5) * 68);
          if (biome === 'forest' || biome === 'meadow' || biome === 'cherry' || biome === 'desert') {
            drawLand(biome, side, x + side * 4, bank, z, k, seed);
            continue;
          }
          const u = x + side * (15 + 6 * k),
            top = bank + 4 * rand(seed + 4) - 3;
          if (lava) {
            const h = 10 + k * 24;
            for (let j = 0; j < 3; j++) {
              box(
                u + side * j * 4,
                top - 14 + h * 0.5 + j * 2,
                z,
                4.2,
                h + 12,
                5.2,
                j === 1 ? 0x682133 : 0x392032,
              );
              box(u + side * j * 4, top + h - 8 + j * 2, z, 4.2, 0.7, 5.2, 0xba3622);
            }
            if (k > 0.52) {
              box(u - side * 2.2, top - 7, z, 1.1, h, 2, 0xff6204);
              box(u - side * 2.8, top - 7, z, 0.18, h, 1, 0xffcb42);
            }
            continue;
          }
          if (stars) {
            const altitude = top + 22 * k - 8;
            for (let j = 0; j < 4; j++)
              box(u, altitude - j * 1.3, z, 6 - j * 1.4, 1.4, 6 - j * 1.4, j === 0 ? 0xc877ed : 0x42337f);
            box(u, altitude + 4, z, 1, 7, 1, 0x512381);
            box(u, altitude + 8, z, 1.8, 1.8, 1.8, 0x54ffff);
            for (let j = 0; j < 6; j++)
              box(side * (16 + rand(seed + j) * 35), rand(seed - j) * 42 - 12, z, 0.25, 0.25, 0.25, white);
            continue;
          }
          box(u, top - 14, z, 7, 28, 7, 0x508fba);
          box(u, top - 0.8, z, 7.1, 1.9, 7.1, 0x98d8f6);
          box(u, top + 0.4, z, 7.3, 0.7, 7.3, white);
          if (biome === 'glacier' || k > 0.8) {
            for (let a = 0; a < 3; a++) {
              const h = 3 + rand(seed + a) * 11;
              box(u + side * a, top + h / 2, z + a, 1.8, h, 1.9, a === 1 ? 0x3d9cdb : 0x79d8fa);
              box(u + side * a, top + h, z + a, 1.9, 0.46, 2, white);
            }
          } else pine(u - side, top, z, 0.85 + k * 1.8);
          const peak = 12 + rand(seed + 3) * 29;
          for (let a = 0; a < 8; a++) {
            const width = 24 - a * 2.96;
            box(side * (35 + 12 * k), peak * (a / 8) - 5, z, width, 13, width, a > 4 ? white : 0x729ec4);
          }
        }
      }
    }
    for (let i = 0; i < r.gates.length; i++) {
      const g = r.gates[i],
        s = g.s + 1,
        x = centre(s) + g.x,
        y = r.elevation(s),
        z = -s;
      if (g.kind === 'cliff') {
        const landing = g.s + g.length;
        for (let j = -1; j <= 1; j++) {
          const target = landing + 2 * j;
          for (const side of sides) {
            box(
              centre(target) + g.x + side * 0.65,
              r.elevation(target) + 0.045,
              -target,
              1.1,
              0.08,
              0.5,
              0xffdd45,
            );
            box(
              centre(target) + g.x + side * 0.24,
              r.elevation(target + 0.5) + 0.045,
              -target - 0.5,
              0.48,
              0.08,
              0.5,
              0xffdd45,
            );
          }
        }
      }
      if (g.kind === 'portal') {
        for (const side of sides) {
          box(x + side * 6.8, y + 4, z, 1, 9, 1.6, 0x231844);
          box(x + side * 6.24, y + 4, z, 0.13, 8, 1, 0xe879ff);
          for (let j = 0; j < 5; j++) box(x + side * 6.8, y + j * 2, z + 0.85, 0.58, 0.58, 0.14, 0xb44aff);
        }
        box(x, y + 8.3, z, 14.6, 1, 1.6, 0x231844);
        box(x, y + 7.7, z, 13, 0.2, 1, 0xe879ff);
      }
      if (g.kind === 'rock' || g.kind === 'spire') {
        const ice = g.kind === 'spire';
        box(x, y + 0.49, z, 2.4, 1.5, 2, ice ? 0x2468c4 : 0x41435b);
        box(x - 0.25, y + 1.47, z, 1.55, ice ? 3.5 : 1.55, 1.6, ice ? 0x368de6 : 0x706576);
        box(x - 0.25, y + (ice ? 3.28 : 2.27), z, 1.59, 0.24, 1.7, white);
        if (ice) box(x + 0.76, y + 0.99, z, 0.69, 2.5, 1, 0x85ebff);
        for (let j = -1; j <= 1; j++)
          box(x + j * 0.68, y + 0.6, z + 1.02, 0.68, 0.42, 0.08, j ? 0xff492c : white);
      }
    }
    flush();
  }

  const boat = new T.Group();
  scene.add(boat);
  function plank(
    parent: T.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
  ) {
    const part = new T.Mesh(cube, new T.MeshLambertMaterial({ color: c }));
    part.scale.set(w, h, d);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  }
  plank(boat, 0, 0.2, 0, 1.56, 0.26, 2.54, 0x753c24);
  const oars: T.Group[] = [];
  const trims: T.Mesh<T.BoxGeometry, T.MeshLambertMaterial>[] = [];
  for (const side of sides) {
    for (let j = 0; j < 3; j++) {
      const c = [0x713419, 0xb96328, 0xf5a54b][j];
      plank(boat, side * 0.8, 0.24 + j * 0.17, 0, 0.16, 0.17, 2.63, c);
      plank(boat, 0, 0.24 + j * 0.17, side * 1.26, 1.58, 0.17, 0.18, c);
    }
    trims.push(plank(boat, 0, 0.41, side * 1.36, 1.6, 0.14, 0.03, 0xff598d));
    const oar = new T.Group();
    oar.position.set(side * 0.6, 0.88, 0.1);
    boat.add(oar);
    plank(oar, side * 0.69, 0, 0, 1.55, 0.085, 0.1, 0x602913);
    plank(oar, side * 1.47, 0, 0, 0.64, 0.14, 0.36, 0xe59037);
    oars.push(oar);
  }
  const palette = [0xff538d, 0xf0faff, 0x9877ff, 0x21eead, 0x248bff];
  let rig = createCharacterRig('Chiyo'),
    accent = palette[0];
  function seat() {
    rig.root.scale.setScalar(0.071);
    rig.root.position.set(0, -0.36, -0.22);
    rig.bones.legLU.rotation.x = rig.bones.legRU.rotation.x = -1.47;
    boat.add(rig.root);
  }
  seat();
  wake.tint(accent);
  function select(id: CharacterId, index: number) {
    boat.remove(rig.root);
    rig.dispose();
    rig = createCharacterRig(id);
    accent = palette[index];
    wake.tint(accent);
    for (const trim of trims) trim.material.color.setHex(accent);
    seat();
  }
  const shadow = new T.Mesh(
    new T.CircleGeometry(1, 24),
    new T.MeshBasicMaterial({ color: 0x164078, transparent: true, opacity: 0.36 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1.12, 1.62, 1);
  scene.add(shadow);
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);
  let last = -Infinity,
    previous: Run | undefined;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function draw(r: Run, menu: boolean, time: number) {
    const s = r.s,
      x = centre(s),
      y = r.elevation(s),
      v = r.speed;
    const current = realms[r.realm].biome;
    if (realm !== current) {
      realm = current;
      last = -Infinity;
    }
    const from = skies[r.biomeAt(s - 40)],
      to = skies[r.biomeAt(s + 40)];
    let mix = 0;
    if (from !== to) {
      for (let i = 0; i < r.gates.length; i++) {
        const g = r.gates[i];
        if (g.kind === 'boundary') mix = smooth(0.5 + (s - g.s) / 80);
      }
    }
    zenith.lerpColors(from.top, to.top, mix);
    fog.color.lerpColors(from.horizon, to.horizon, mix);
    sun.color.lerpColors(from.sun, to.sun, mix);
    if (s - last >= 5 || previous !== r) {
      last = Math.floor(s);
      previous = r;
      build(r, last);
    }
    const t = reduced.matches ? 0 : time;
    const crash = reduced.matches ? 0 : r.crash;
    const stroke = Math.sin(menu ? t * 2 : s * 0.29);
    const slope = clamp((r.elevation(s + 1, true) - r.elevation(s - 1)) * 0.5, 0.48) * (1 - r.overhead);
    const angle = Math.atan((centre(s + 1) - centre(s - 1)) * 0.5);
    boat.position.set(x + r.x, y + r.lift + 0.025 - (r.falling ? 6 * crash * crash : 0), -s);
    boat.rotation.set(
      menu ? 0 : -slope + (r.jump ? (r.jump - 0.5) * 0.68 : 0),
      menu ? -0.34 : Math.PI - angle - clamp(r.vx * 0.026, 0.32),
      clamp(-r.vx * 0.012, 0.2) + crash * 1.5,
      'YXZ',
    );
    boat.visible = r.shield < 0.2 || reduced.matches || Math.floor(time * 12) % 3 !== 0;
    shadow.visible = !r.jump && !r.cliff && !r.falling;
    shadow.position.set(x + r.x, y + 0.035, -s);
    shadow.rotation.x = -Math.PI / 2 + slope;
    rig.bones.torso.rotation.x = 0.09 + stroke * 0.05;
    rig.bones.torso.rotation.z = clamp(r.vx * 0.017, 0.26);
    rig.bones.armLU.rotation.x = rig.bones.armRU.rotation.x = -1.22 + stroke * 0.2;
    boat.updateWorldMatrix(true, false);
    for (let i = 0; i < 2; i++) {
      const hand = i ? rig.bones.armRL : rig.bones.armLL;
      oars[i].position.set(0, -5.6, 0);
      hand.localToWorld(oars[i].position);
      boat.worldToLocal(oars[i].position);
      oars[i].rotation.set(0, sides[i] * stroke * 0.5, -sides[i] * (0.34 + 0.1 * Math.cos(s * 0.29)));
    }
    batch = fx;
    portal.visible = false;
    for (let i = 0; i < r.gates.length; i++) {
      const g = r.gates[i],
        a = g.s + (g.kind === 'jump' ? 0.5 : 1),
        u = centre(a) + g.x,
        b = r.elevation(a) + 1;
      if (g.kind === 'portal' && !g.done && !portal.visible) {
        portal.visible = true;
        portal.position.set(u, b + 2.9, -a);
        portal.material.opacity = 0.31 + 0.08 * Math.sin(t * 5);
        for (let j = 0; j < 20; j++)
          box(
            u + rand(j) * 12 - 6,
            b - 1 + ((rand(j + 5) * 8 + t * 2) % 8),
            -a + 0.5,
            0.12,
            0.17,
            0.1,
            0xff99ff,
          );
      }
      if (g.kind === 'repair' && !g.done) {
        box(u, b, -a, 1.3, 0.46, 0.6, 0xff2451);
        box(u, b, -a, 0.46, 1.36, 0.61, 0xff2451);
      } else if (g.kind === 'jump' && g.done && s - a < 3) {
        box(u, r.elevation(a) + r.lift - 0.12, -a, laneWidth, 0.5, 1, 0x87ed49);
      }
    }
    if (!reduced.matches)
      for (let i = menu ? 0 : 36; i < 100; i++) {
        const p = (t * 0.34 + rand(i)) % 1;
        box(
          x + rand(i + 5) * 30 - 15,
          y + 13 - 15 * (realm === 'lava' ? 1 - p : p),
          -s + 5 - rand(i + 29) * 39,
          realm === 'cherry' ? 0.17 : 0.048,
          realm === 'cherry' ? 0.095 : 0.048,
          0.048,
          skies[current].dust,
        );
      }
    flush();
    const narrow = Math.max(0, 1 - camera.aspect);
    camera.fov = menu ? 48 + narrow * 25 : 61 + narrow * 37 + (reduced.matches ? 0 : v * 0.19);
    camera.updateProjectionMatrix();
    if (menu) {
      camera.position.set(0, 2.45, 7.65 + narrow * 1.6);
      camera.lookAt(0, 0.95, 0);
    } else {
      const blend = r.overhead,
        chase = 1 - blend;
      const focus = y + r.lift;
      camera.position.set(
        (centre(s - 6) + r.x * (0.52 + narrow * 0.5)) * chase + (x + r.x * 0.2) * blend,
        (y + 5 + r.lift * 0.55) * chase + (focus + 14) * blend,
        6 - s,
      );
      // Aim relative to the boat. Looking at the road ahead would snap across the drop.
      const pitch = Math.atan2(camera.position.y - focus - 0.95, 6) - (0.25 - 0.12 * blend);
      camera.lookAt(
        (centre(s + 10) + r.x * 0.38) * chase + centre(s + 3) * blend,
        camera.position.y - Math.tan(pitch) * (16 - 7 * blend),
        -s - 10 + blend * 7,
      );
    }
    wake.update(r, camera, !menu && !reduced.matches);
    renderer.render(scene, camera);
  }
  return { draw, select };
}
