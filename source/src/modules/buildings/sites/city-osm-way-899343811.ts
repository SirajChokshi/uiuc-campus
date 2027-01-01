import { SURF, mixc, shade, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const SKIN: Surf = { s: SURF.plain, c: 0x9a9a90 };
const RIB: Surf = { s: SURF.metal, c: 0x8d8f8c };
const CONC: Surf = { s: SURF.concrete, c: 0xa8a398 };
const GRAVEL: Surf = { s: SURF.gravel, c: 0x8f897e };
const INNER: Surf = { s: SURF.plain, c: 0x55544c };
const X0 = 902, X1 = 930, Z0 = 2044.5, Z1 = 2053.5, EAVE = 2.0, RISE = 1.5, BAYS = 20;
const ZC = (Z0 + Z1) / 2, HW = (Z1 - Z0) / 2, BW = (X1 - X0) / BAYS;
const GONE = new Set([0, 5, 9, 10, 11, 12, 13, 17]);
const SLABS: [number, number, number, number][] = [[905.5, 2035, 929, 2038], [905.5, 2040.5, 929.5, 2043.5], [904, 2055.5, 930, 2058], [905, 2058, 930, 2061], [902, 2058, 905.5, 2062.5]];
const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function shell(k: MassSite) {
  const m = k.m, lod = k.col ? 2 : k.lod, g = k.groundY((X0 + X1) / 2, ZC);
  const seg = lod === 0 ? 4 : lod === 1 ? 3 : 2;
  const prof = (side: number, i: number, lift = 0): [number, number] => {
    const t = i / seg, a = t * Math.PI / 2;
    return [ZC + side * (HW + lift) * Math.cos(a), g + EAVE + (RISE + lift) * Math.sin(a)];
  };
  const strip = (x0: number, x1: number, side: number, lift: number, c: Surf, under = false) => {
    m.paint(c);
    for (let i = 0; i < seg; i++) {
      const [za, ya] = prof(side, i, lift), [zb, yb] = prof(side, i + 1, lift), s = under ? -1 : 1;
      m.faceTo([[x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb]], 0, s * Math.abs(za - zb), s * side * (yb - ya));
    }
  };
  const end = (x: number, dir: number, c: Surf) => {
    const p: P3[] = [[x, g - 0.5, Z0]];
    for (let i = 0; i <= seg; i++) { const [z, y] = prof(-1, i); p.push([x, y, z]); }
    for (let i = seg - 1; i >= 0; i--) { const [z, y] = prof(1, i); p.push([x, y, z]); }
    p.push([x, g - 0.5, Z1]);
    m.paint(c).faceTo(p, dir, 0, 0);
  };
  const wall = (x0: number, x1: number, z: number, y0: number, y1: number, dir: number) => m.faceTo([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], 0, 0, dir);
  if (k.col) { m.box((X0 + X1) / 2, g - 0.5, ZC, X1 - X0, EAVE + 0.5 + RISE * 0.6, Z1 - Z0); return; }

  strip(X0, X1 - BW, -1, 0, SKIN);
  if (lod === 2) strip(X0, X1, 1, 0, SKIN);
  else {
    for (let b = 0; b < BAYS - 1; b++) {
      const x = X0 + b * BW;
      if (GONE.has(b)) continue;
      strip(x, x + BW, 1, 0, { s: SURF.plain, c: shade(SKIN.c, 0.93 + 0.1 * rnd(b)) });
    }
    strip(X0 + 0.05, X1 - BW, -1, -0.08, INNER, true);
    strip(X0 + 0.05, X1 - BW, 1, -0.08, INNER, true);
    m.paint(INNER); wall(X0, X1 - BW, Z0 + 0.08, g - 0.5, g + EAVE, 1);
    end(X1 - BW, 1, INNER);
  }
  for (const side of [-1, 1]) {
    const z = ZC + side * HW;
    m.paint(CONC); wall(X0, X1, z + side * 0.03, g - 0.6, g + 0.5, side);
    m.paint({ s: SURF.plain, c: shade(SKIN.c, 0.9) });
    if (side < 0 || lod === 2) wall(X0, X1 - (lod === 2 ? 0 : BW), z, g + 0.5, g + EAVE, side);
    else for (let b = 0; b < BAYS - 1; b++) if (!GONE.has(b) || b % 2) wall(X0 + b * BW, X0 + (b + 1) * BW, z, g + 0.5, g + EAVE, side);
  }
  end(X0, -1, SKIN);
  if (lod === 2) { end(X1, 1, SKIN); return; }
  m.paint({ s: SURF.door, c: 0x8a8a84 }).faceTo([[X0 - 0.04, g, ZC - 0.8], [X0 - 0.04, g, ZC + 0.8], [X0 - 0.04, g + 2.1, ZC + 0.8], [X0 - 0.04, g + 2.1, ZC - 0.8]], -1, 0, 0);
  const step = lod ? 2 : 1;
  for (let b = 0; b <= BAYS; b += step) {
    const x = X0 + b * BW, t = lod ? 0.07 : 0.04;
    for (const side of [-1, 1]) {
      strip(x - t, x + t, side, 0.03, RIB);
      if (!lod) strip(x - t, x + t, side, 0.02, RIB, true);
      m.paint(RIB).box(x, g + 0.5, ZC + side * HW, t * 2, EAVE - 0.5, 0.08, 3);
    }
  }
  if (!lod) {
    m.paint(RIB).box((X0 + X1) / 2, g + EAVE + RISE - 0.03, ZC, X1 - X0, 0.08, 0.12);
    for (const side of [-1, 1]) m.box((X0 + X1) / 2, g + EAVE - 0.05, ZC + side * HW, X1 - X0, 0.1, 0.12);
  }
}

function patch(k: MassSite, c: Surf, x0: number, z0: number, x1: number, z1: number, lift: number, n = 1) {
  const m = k.m.paint(c), P = (i: number, j: number): P3 => { const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * j) / n; return [x, k.groundY(x, z) + lift, z]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}

export default {
  id: 'osm:way/899343811',
  arrange(_c, model) {
    for (const d of model.detail!) {
      d.style.arch = 'shed'; d.style.cornice = 0; d.style.plinthH = 0; d.style.parapet = 0; d.style.bands = false;
      d.style.feat = new Set(['no_clutter', 'no_sign']);
      d.walls = []; d.elements = [];
      d.roof = { ...d.roof, faces: [], walls: [], flat: [], ridges: [], eaves: [], glazing: undefined, grid: undefined };
    }
    model.doors = [];
  },
  draw(k) {
    if (k.index !== 0) return;
    shell(k);
    const lod = k.lod;
    patch(k, GRAVEL, 902.5, 2016, 930.5, 2063, 0.06, lod ? 2 : 6);
    if (lod === 2) return;
    SLABS.forEach(([x0, z0, x1, z1], i) => patch(k, { s: SURF.concrete, c: mixc(0xb0ab9f, 0x8f8b80, rnd(i + 3)) }, x0, z0, x1, z1, 0.12 + i * 0.005, 2));
    if (lod) return;
    k.m.paint(CONC);
    for (const z of [2035, 2036.5, 2038, 2040.5, 2042, 2043.5, 2061, 2062.8]) for (let x = 906; x < 928; x += 3.2) {
      if (rnd(x + z) < 0.15) continue;
      k.m.box(x + 1.5, k.groundY(x + 1.5, z) - 0.2, z, 3.0, 0.55, 0.18);
    }
  },
  collide(k) { if (k.index === 0) shell(k); },
} satisfies Site;
