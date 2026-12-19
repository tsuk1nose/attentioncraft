import type { Biome } from './run';

type Box = (x: number, y: number, z: number, w: number, h: number, d: number, color: number) => void;
const petals = [0xff779f, 0xffb2cd, 0xffd0de];
const leaves = [0x286646, 0x439743, 0x76ba43];
const flowers = [0xff4c46, 0xffdf42, 0xfff6ee, 0x9663ff];

export function landscape(box: Box) {
  function tree(x: number, y: number, z: number, k: number, pink: boolean, birch = false) {
    const colors = pink ? petals : leaves;
    const h = 3.3 + k * 4;
    box(x, y + h * 0.5, z, 0.87, h, 0.87, pink ? 0x633447 : birch ? 0xfff7d8 : 0x69432b);
    if (birch)
      for (let i = 1; i < h - 1; i += 1.4)
        box(x + 0.18 * Math.sin(i * 4), y + i, z + 0.44, 0.53, 0.19, 0.04, 0x463a38);
    box(x, y + h - 0.5, z, 5.8, 1.6, 4.5, colors[0]);
    box(x + 0.3, y + h + 0.9, z, 4.8, 1.5, 5.3, colors[1]);
    box(x - 0.4, y + h + 2, z, 3.1, 1, 3, colors[2]);
    box(x + 1.6, y + h - 0.15, z + 1.8, 2.6, 2, 2.1, colors[1]);
    if (pink) box(x - 2.3, y + h - 1.2, z + 0.6, 0.9, 2.4, 1.1, colors[1]);
  }

  function fir(x: number, y: number, z: number, k: number) {
    box(x, y + 2, z, 0.8, 4, 0.8, 0x4b3324);
    for (let i = 0; i < 5; i++) {
      const width = (5 - i) * (0.85 + 0.36 * k);
      box(x, y + 3 + i * (1 + k), z, width, 1.6 + k, width, i % 2 ? 0x246846 : 0x17553f);
    }
  }

  function mill(x: number, y: number, z: number) {
    box(x, y + 4, z, 4.5, 8, 4.5, 0xfff2ce);
    box(x, y + 1.2, z + 2.3, 1.3, 2.4, 0.2, 0x794026);
    for (let j = 0; j < 4; j++) box(x, y + 8.4 + j, z, 6 - j * 1.5, 1, 6 - j * 1.5, 0xbf3925);
    for (let j = 0; j < 4; j++) {
      const a = j < 2 ? -1 : 1,
        b = j % 2 ? -1 : 1;
      for (let n = 1; n < 6; n++) {
        box(x + a * n, y + 7 + b * n, z + 2.6, 1.16, 1.16, 0.45, 0x844723);
        if (n > 1) box(x + a * n + b, y + 7 + b * n, z + 2.6, 1, 1, 0.38, 0xfffbdf);
      }
    }
    box(x, y + 7, z + 2.8, 1.8, 1.8, 0.65, 0xffb439);
  }

  function cactus(x: number, y: number, z: number, k: number) {
    const h = 2.5 + 3 * k;
    box(x, y + h / 2, z, 0.85, h, 0.85, 0x21894c);
    box(x + 0.95, y + h * 0.52, z, 1.4, 0.65, 0.68, 0x42ac4d);
    box(x + 1.38, y + h * 0.52 + 0.5, z, 0.65, 1.55, 0.68, 0x42ac4d);
    box(x - 1, y + h * 0.3, z, 1.4, 0.65, 0.68, 0x1e8048);
    box(x - 1.45, y + h * 0.3 + 0.65, z, 0.6, 1.96, 0.68, 0x1e8048);
    box(x, y + h + 0.14, z, 0.5, 0.31, 0.5, 0xff4959);
  }

  return function drawLand(
    biome: Biome,
    side: number,
    x: number,
    y: number,
    z: number,
    k: number,
    seed: number,
  ) {
    const desert = biome === 'desert',
      forest = biome === 'forest',
      pink = biome === 'cherry';
    const top = y - 1.8 + Math.floor(k * 3);
    const grass = forest ? 0x539e41 : pink ? 0x93bc58 : 0x8dcf3e;
    const bank = x + side * 14;
    box(bank, top - 9, z, 11, 17, 5.04, desert ? 0xd8763b : 0x885032);
    box(bank, top - 0.4, z, 11.1, 0.85, 5.06, desert ? 0xffd27b : grass);
    const station = Math.round(-z - 0.5);
    const wave = Math.sin(seed / 14) * 0.5 + 0.5;
    for (let j = 0; j < 5; j++) {
      const h = top + Math.floor((wave + 0.2) * j * (desert ? 1.8 : 1.1));
      const u = x + side * (22 + 6 * j);
      box(u, h - 8, z, 6.4, 16, 5.1, desert ? 0xf6a74c : 0x669843);
      box(u, h, z, 6.45, 0.65, 5.12, desert ? 0xffda8e : j > 2 ? 0x64ae4b : grass);
    }
    if (desert) {
      if (station % 120 === 0) {
        for (let j = 0; j < 7; j++)
          box(
            bank + side * 5,
            top + 0.65 + j * 1.25,
            z,
            14 - j * 2,
            1.3,
            14 - j * 2,
            j === 4 ? 0xd25c34 : 0xffc060,
          );
        box(bank + side * 5, top + 1.5, z + 7, 2, 3, 0.24, 0x603329);
      } else if (k > 0.51) cactus(bank - side * 2, top, z, k);
      if (k < 0.32) box(bank, top + 0.43, z, 2.4, 0.9, 1.9, 0xe8964a);
      if (wave > 0.45) {
        const peak = top + 5 + Math.floor(wave * 14);
        const mesa = x + side * (31 + Math.floor(k * 6));
        box(mesa, peak - 9, z, 10, 18, 6, 0xc95531);
        box(mesa, peak - 4, z, 10.1, 1.6, 6.1, 0xffb263);
        box(mesa, peak, z, 10.3, 1, 6.3, 0xf68a44);
        box(mesa, peak + 1.4, z, 7, 2, 5, 0xbe452c);
      }
      return;
    }
    if (forest || pink) {
      if (forest && k < 0.76) fir(bank + side * 4, top, z, k);
      else tree(bank + side * 4, top, z, k, pink);
      if (k > 0.2) tree(bank - side * 1.65, top, z - 1, 1 - k, pink, forest && k < 0.52);
      if (forest) tree(bank + side * 9, top, z + 1, k + 0.35, false);
    } else if (station % 85 === 0 && side === (station % 170 === 0 ? 1 : -1)) mill(bank + side * 5, top, z);
    else if (k > 0.84) tree(bank, top, z, k * 0.46, false);
    else if (k < 0.16) {
      for (let j = 0; j < 3; j++) {
        const a = bank + (j === 0 ? -1 : j === 1 ? 1 : 0),
          b = top + (j === 2 ? 1.95 : 0.65);
        box(a, b, z, 1.9, 1.3, 1.5, 0xffc046);
        box(a, b, z, 1.92, 0.22, 1.52, 0xc66928);
      }
    }
    for (let j = 0; j < 4; j++) {
      const u = bank - side * (2.7 + ((k * 7 + j * 0.65) % 2.35)),
        v = z - 2 + j * 1.2;
      box(u, top + 0.28, v, 0.14, 0.53, 0.14, 0x358631);
      box(u, top + 0.62, v, 0.42, 0.34, 0.4, pink ? 0xffb2cd : flowers[(Math.abs(seed) + j) % 4]);
    }
  };
}

const valleyColors: Record<Biome, number> = {
  forest: 0x518537,
  meadow: 0x84b43c,
  cherry: 0x86ab53,
  desert: 0xe9a04b,
  snow: 0xcce6f8,
  glacier: 0x8abcdf,
  lava: 0xe44a10,
  stars: 0x7761ae,
};
const noise = (key: number) => Math.abs(Math.sin(key * 192.37) * 7963) % 1;

export function valley(box: Box) {
  return function drawValley(biome: Biome, x: number, y: number, s: number) {
    const z = -s - 0.5;
    const lava = biome === 'lava',
      stars = biome === 'stars',
      sand = biome === 'desert';
    const winter = biome === 'snow' || biome === 'glacier';
    const water = !lava && !stars && !sand;
    const floor = Math.round(y) - (stars ? 17 : 12);
    const color = valleyColors[biome];
    // Identical strip boundaries across biomes keep the floor closed on bends.
    box(0, floor - 10, z, 340, 20, 5, color);
    const stream = Math.round(x + 4 * Math.sin(s / 18));
    if (water) {
      const width = winter ? 15 : 11;
      box(stream, floor + 0.05, z, width + 2, 0.1, 5, winter ? 0x98cbe4 : 0xecc77c);
      box(stream, floor + 0.14, z, width, 0.18, 5, winter ? 0x558bbd : 0x247eae);
      for (let j = 0; j < 3; j++) {
        const u = stream + (noise(s + j) - 0.5) * (width - 2);
        box(u, floor + 0.265, z + j - 1, 1.2, 0.08, 0.24, 0x86d2eb);
      }
    }
    for (let j = -6; j <= 6; j++) {
      const key = s * 17 + j,
        k = noise(key);
      const u = Math.round(x) + j * 3;
      if (water && Math.abs(u - stream) < (winter ? 9 : 7)) {
        if (winter && k > 0.58) box(u, floor + 0.47, z, 2.6, 0.54, 2.7, 0xf4ffff);
        continue;
      }
      if (stars) {
        const h = 1 + Math.floor(2 * Math.sin(key * 0.17) + k * 4);
        box(u, floor + h - 4, z, 3, 8, 5, k > 0.5 ? 0xa68be5 : 0x9177cc);
      } else if (lava) {
        box(u, floor + 0.04, z, 3, 0.08, 5, k > 0.6 ? 0xff8123 : 0xf55a0a);
        if (k > 0.75) box(u, floor + 0.13, z, 1.5, 0.12, 3, 0xffcd42);
        else if (k < 0.18) box(u, floor + 0.32, z, 2, 0.7, 2.6, 0x472436);
      } else {
        const h = 0.35 + Math.floor(k * 3) * 0.65;
        const tint = winter ? 0xf0fbff : sand ? 0xffc56e : k > 0.55 ? 0x6f9e40 : 0x487939;
        box(u, floor + h * 0.5, z, 3, h, 5, tint);
        if (k > 0.7 && !sand) {
          box(u, floor + h + 0.5, z, 1, 1, 1, 0x654630);
          box(
            u,
            floor + h + 1.8,
            z,
            2.4,
            1.8,
            2.6,
            winter ? 0x57909a : biome === 'cherry' ? 0xe482ab : 0x22633e,
          );
          if (winter) box(u, floor + h + 2.8, z, 2.5, 0.4, 2.7, 0xffffff);
        }
      }
    }
  };
}
