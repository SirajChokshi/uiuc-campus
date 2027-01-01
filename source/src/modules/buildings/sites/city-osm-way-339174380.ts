import { SURF, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const WOOD: Surf = { s: SURF.wood, c: 0x8c8478 };
const DARK: Surf = { s: SURF.wood, c: 0x5e574e };
const SHAKE: Surf = { s: SURF.shingle_wood, c: 0x6f675d };
const CX = 751.25, CZ = 1248.2, HW = 2.0, HL = 2.5, IN = 0.8, EAVE = 2.3, RISE = 3.0, OVER = 0.35;
const roofY = (x: number) => EAVE + RISE * (1 - Math.abs(x) / HW);
const BENTS = [-HL, -HL / 3, HL / 3, HL];

function frame(k: MassSite) {
  const g = k.groundY(CX, CZ), m = k.m;
  const P = (x: number, y: number, z: number): P3 => [CX + x, g + y, CZ + z];
  const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, open = 1) => m.box(CX + x, g + y, CZ + z, sx, sy, sz, 1, 0, open);
  return { g, m, P, box };
}
const RAILS: [number, number, number, number][] = [[-HW, -HL, -HW, HL], [HW, -HL, HW, HL]];
for (const z of [-HL, HL]) for (const s of [-1, 1]) RAILS.push([s * IN, z, s * HW, z]);

function posts(k: MassSite, w: number, all: boolean) {
  const { box } = frame(k);
  for (const z of BENTS) {
    const end = Math.abs(z) === HL;
    if (!all && !end) continue;
    for (const s of [-1, 1]) {
      box(s * HW, -0.5, z, w, EAVE + 0.5, w, 3);
      if (k.lod < 2 || k.col) box(s * IN, -0.5, z, w, roofY(IN) + 0.5, w, 3);
    }
  }
}

export default {
  id: 'osm:way/339174380',
  arrange(_c, model) {
    for (const d of model.detail!) {
      d.style.arch = 'shed'; d.style.cornice = 0; d.style.plinthH = 0; d.style.parapet = 0; d.style.bands = false;
      d.style.feat = new Set(['no_clutter']);
      d.walls = []; d.elements = [];
      d.roof = { ...d.roof, faces: [], walls: [], flat: [], ridges: [], eaves: [] };
    }
    model.columns = [];
  },
  draw(k) {
    const { m, P, box } = frame(k), lod = k.lod;
    const ex = HW + OVER, ez = HL + OVER, ey = roofY(ex), th = 0.14;
    for (const s of [-1, 1]) {
      const top: P3[] = [P(s * ex, ey, -ez), P(s * ex, ey, ez), P(0, EAVE + RISE, ez), P(0, EAVE + RISE, -ez)];
      const low = top.map(([x, y, z]): P3 => [x, y - th, z]);
      m.paint(SHAKE).faceTo(top, s, 0.7, 0);
      m.paint(DARK).faceTo(low, -s, -0.7, 0);
      if (lod < 2) {
        m.paint(WOOD).faceTo([top[0], top[1], low[1], low[0]], s, 0, 0);
        m.faceTo([top[0], top[3], low[3], low[0]], 0, 0, -1);
        m.faceTo([top[1], top[2], low[2], low[1]], 0, 0, 1);
      }
    }
    m.paint(WOOD);
    posts(k, lod === 2 ? 0.25 : 0.18, lod === 0);
    for (const [x0, z0, x1, z1] of RAILS) {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, along = x0 === x1, L = Math.abs(x1 - x0) + Math.abs(z1 - z0);
      const bar = (y: number, h: number, t: number) => box(cx, y, cz, along ? t : L, h, along ? L : t, lod ? 1 : 0);
      if (lod === 2) { bar(0.35, 0.6, 0.06); continue; }
      if (lod === 1) { bar(0.3, 0.68, 0.06); continue; }
      bar(0.9, 0.08, 0.16); bar(0.3, 0.1, 0.08);
      const n = Math.round(L / 0.24);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        box(x0 + (x1 - x0) * t, 0.4, z0 + (z1 - z0) * t, along ? 0.04 : 0.15, 0.5, along ? 0.15 : 0.04, 3);
      }
    }
    if (lod === 2) return;
    for (const s of [-1, 1]) { box(s * HW, EAVE - 0.22, 0, 0.16, 0.22, 2 * HL, 0); box(s * IN, roofY(IN) - 0.3, 0, 0.14, 0.2, 2 * HL, 0); }
    box(0, EAVE + RISE - 0.4, 0, 0.14, 0.25, 2 * HL, 0);
    for (const z of lod ? [-HL, HL] : BENTS) {
      for (const s of [-1, 1]) {
        box(s * (HW + IN) / 2, EAVE - 0.22, z, HW - IN, 0.2, 0.14, 0);
        m.beam(P(s * HW, EAVE - 0.2, z), P(0, EAVE + RISE - 0.25, z), 0.14);
      }
      box(0, 3.9, z, 2 * IN, 0.2, 0.14, 0);
      box(0, 4.1, z, 0.14, EAVE + RISE - 4.3, 0.14, 3);
      if (lod === 0 && Math.abs(z) === HL) {
        const o = Math.sign(z) * (ez + 0.02);
        for (const s of [-1, 1]) {
          m.beam(P(s * ex, ey - 0.12, o), P(0, EAVE + RISE - 0.12, o), 0.2);
          for (let i = 1; i < 9; i++) { const x = (ex * i) / 9; box(s * x, roofY(x) - 0.42, o, 0.14, 0.2, 0.08); }
        }
      }
    }
    if (lod === 0) for (const s of [-1, 1]) box(s * (HW - 0.3), 0.42, 0, 0.4, 0.06, 2 * HL - 0.3, 0);
  },
  collide(k) {
    const { box } = frame(k);
    posts(k, 0.2, true);
    for (const [x0, z0, x1, z1] of RAILS) box((x0 + x1) / 2, -0.3, (z0 + z1) / 2, Math.max(0.15, Math.abs(x1 - x0)), 1.3, Math.max(0.15, Math.abs(z1 - z0)));
  },
} satisfies Site;
