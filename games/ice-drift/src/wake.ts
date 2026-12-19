import * as T from 'three';
import { centre, type Run } from './run';

const count = 32;

function shardTexture() {
  const pixels = [
    '     ## ',
    '    ### ',
    '  ##### ',
    '  ####+ ',
    ' ####+  ',
    ' ###++  ',
    '  ++    ',
    '        ',
  ].join('');
  const data = new Uint8Array(pixels.length * 4);
  for (let i = 0; i < pixels.length; i++) {
    const shade = pixels[i] === '+';
    data[4 * i] = shade ? 117 : 255;
    data[4 * i + 1] = shade ? 209 : 255;
    data[4 * i + 2] = 255;
    data[4 * i + 3] = pixels[i] === ' ' ? 0 : 255;
  }
  const map = new T.DataTexture(data, 8, 8);
  map.minFilter = map.magFilter = T.NearestFilter;
  map.colorSpace = T.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

export function createWake(scene: T.Scene) {
  const spray = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      map: shardTexture(),
      alphaTest: 0.5,
    }),
    count,
  );
  spray.frustumCulled = false;
  spray.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(spray);
  const matrix = new T.Matrix4(),
    pos = new T.Vector3(),
    scale = new T.Vector3();
  const blue = new T.Color(0xa5eeff),
    white = new T.Color(0xffffff);
  function tint(accent: number) {
    const color = new T.Color(accent).lerp(white, 0.48);
    for (let i = 0; i < count; i++) spray.setColorAt(i, i % 5 === 0 ? color : i % 3 === 0 ? blue : white);
    spray.instanceColor!.needsUpdate = true;
  }
  function update(run: Run, camera: T.Camera, enabled: boolean) {
    spray.visible = enabled && !run.jump && !run.cliff && !run.lost;
    if (!spray.visible) return;
    // Advance by distance so paused boats leave a stationary wake.
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      const seed = (i * 0.618034) % 1;
      const age = (run.s / 4.2 + i * 0.414214) % 1;
      const at = run.s - 1.12 - age * 3;
      const drift = (run.vx * (run.s - at)) / run.speed;
      pos.set(
        centre(at) + run.x - drift + side * (0.63 + age * (0.55 + seed)),
        run.elevation(at) + 0.14 + 4 * age * (1 - age) * (0.15 + seed * 0.7),
        -at,
      );
      const size = (0.15 + seed * 0.19) * (1 - 0.67 * age);
      scale.set(size, size, 1);
      matrix.compose(pos, camera.quaternion, scale);
      spray.setMatrixAt(i, matrix);
    }
    spray.instanceMatrix.needsUpdate = true;
  }
  return { tint, update };
}
