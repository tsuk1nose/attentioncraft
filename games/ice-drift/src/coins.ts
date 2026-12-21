import * as T from 'three';
import { centre, coinSlots, type Run } from './run';

// A stepped gold rim, inset faces and a raised central bar, in coin-local coordinates.
const pieces = [
  [0, 0, 0, 0.94, 0.54, 0.23, 0xd3720c],
  [0, 0, 0, 0.73, 0.8, 0.23, 0xd3720c],
  [0, 0, 0, 0.48, 1, 0.23, 0xd3720c],
  [0, 0, 0, 0.86, 0.5, 0.26, 0xffd322],
  [0, 0, 0, 0.66, 0.73, 0.26, 0xffd322],
  [0, 0, 0, 0.42, 0.92, 0.26, 0xffef70],
  [0, 0, 0, 0.53, 0.61, 0.28, 0xf69b0a],
  [0, 0, 0, 0.17, 0.47, 0.32, 0xfff587],
  [-0.27, 0.23, 0, 0.14, 0.13, 0.31, 0xfffbd6],
] as const;

export function createCoins(scene: T.Scene) {
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial(),
    coinSlots * pieces.length,
  );
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const matrix = new T.Matrix4(),
    color = new T.Color();
  for (let i = 0; i < mesh.count; i++) {
    mesh.setColorAt(i, color.setHex(pieces[i % pieces.length][6]));
  }
  scene.add(mesh);
  return function drawCoins(run: Run, t: number, menu: boolean, reduced: boolean) {
    mesh.visible = !menu;
    if (menu) return;
    const burst = (run.s - run.lastCoinAt) / Math.min(12, run.speed * 0.32);
    const sparks = !reduced && burst < 1;
    let count = 0;
    for (let i = 0; i < run.pickups.length; i++) {
      const coin = run.pickups[i];
      if (!coin.visible || coin.s - run.s > 115) continue;
      const angle = reduced ? 0 : t * 3 + coin.s * 0.06;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const x = centre(coin.s) + coin.x;
      const y = run.elevation(coin.s) + coin.lift + 1.05 + (reduced ? 0 : 0.09 * Math.sin(t * 5 + coin.s));
      for (let j = 0; j < pieces.length; j++) {
        const [u, v, w, a, b, d] = pieces[j];
        matrix.set(
          c * a,
          0,
          s * d,
          x + c * u + s * w,
          0,
          b,
          0,
          y + v,
          -s * a,
          0,
          c * d,
          -coin.s - s * u + c * w,
          0,
          0,
          0,
          1,
        );
        mesh.setMatrixAt(count++, matrix);
      }
    }
    if (sparks) {
      const size = 0.17 * (1 - burst);
      for (let j = 0; j < 12; j++) {
        const a = (j * Math.PI) / 6;
        matrix.makeScale(size, size, size);
        matrix.setPosition(
          centre(run.s) + run.lastCoinX + Math.cos(a) * (0.6 + burst * 1.4),
          run.elevation(run.s) + run.lift + 1 + Math.sin(a) * (0.5 + burst) + burst,
          -run.s + burst * 2,
        );
        mesh.setMatrixAt(count++, matrix);
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  };
}
