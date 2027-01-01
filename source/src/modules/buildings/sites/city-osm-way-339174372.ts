import { SURF, at, edgeAB, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

const STONE: Surf = { s: SURF.stone, c: 0xc8b593 }, CAP: Surf = { s: SURF.dressed, c: 0xdccfb4 }, JOINT: Surf = { s: SURF.plain, c: 0xb3a283 };
const BRONZE: Surf = { s: SURF.metal, c: 0x4a4038 }, LIGHT: Surf = { s: SURF.plain, c: 0xdfe1e0 }, CURB: Surf = { s: SURF.plain, c: 0x8a8a88 };
const FRONT = edgeAB([39.04, 802.2], [39.04, 816.2]), C = 7;
const STEPS: [number, number][] = [[7, 6.0], [4.6, 6.4], [3.4, 6.8], [1.8, 7.25]];
const PIERS: [number, number, number, number][] = [[2.3, 3.1, 5.6, 0.75], [3.1, 3.9, 5.2, 0.45], [5.6, 6.6, 5.6, 0.3]];
const DOMES: [number, number][] = [[42.2, 798.5], [42.2, 828.5], [50.3, 828.3], [46.5, 834]];
const DIAMONDS: [number, number][] = [[50.3, 790.9], [57.3, 833.8]];
const SKY: [number, number][] = [[58.3, 822.8], [61.8, 822.8], [64.6, 822.8]];
const HATCH: [number, number][] = [[71, 822.5], [76.3, 822.5], [73.8, 826.8]];


function pavilion(k: MassSite) {
  const m = k.m, B = k.model.base, e = FRONT, far = k.lod === 2, near = k.lod === 0;
  const door = k.doors.find((d) => d.wall.e.nx < -0.9), head = door ? door.ground + door.rise + door.h : B + 2.9;
  STEPS.forEach(([h, t], i) => {
    const y0 = i ? B + STEPS[i - 1][1] : B + 4.9;
    m.paint(STONE).ebox(e, C - h, C + h, y0, B + t, -1.0, 0.2, 1);
    if (!far) m.paint(CAP).ebox(e, C - h - 0.08, C + h + 0.08, B + t, B + t + 0.16, -1.08, 0.3);
  });
  for (const sd of [-1, 1]) for (const [a, b, t, d] of PIERS) {
    const s0 = sd > 0 ? C + a : C - b, s1 = sd > 0 ? C + b : C - a;
    m.paint(STONE).ebox(e, s0, s1, B - 1, B + t, -0.05, d, 1);
    if (!far) m.paint(CAP).ebox(e, s0 - 0.05, s1 + 0.05, B + t, B + t + 0.14, -0.05, d + 0.06);
  }
  const g0 = head + 0.35, g1 = B + 4.25;
  m.paint(STONE).ebox(e, C - 2.3, C + 2.3, g0 - 0.3, B + 5, -0.05, 0.2);
  if (far) return;
  m.paint({ s: SURF.glass, c: 0x2f3a40 }).wall(e, C - 1.5, C + 1.5, g0 + 0.1, g1, 0, 0, 0.23);
  m.paint(CAP);
  m.ebox(e, C - 2.3, C + 2.3, g0 - 0.3, g0 + 0.05, -0.05, 0.45);
  m.ebox(e, C - 1.7, C + 1.7, g1, g1 + 0.15, 0.1, 0.3);
  for (const sd of [-1, 1]) m.ebox(e, C + sd * 1.6 - 0.1, C + sd * 1.6 + 0.1, g0 + 0.05, g1, 0.1, 0.3, 3);
  if (near) {
    m.paint(BRONZE);
    for (const u of [-0.5, 0.5]) m.ebox(e, C + u - 0.04, C + u + 0.04, g0 + 0.1, g1, 0.2, 0.28, 3);
    for (const sd of [-1, 1]) {
      const s = C + sd * 2.7;
      m.paint(BRONZE).ebox(e, s - 0.14, s + 0.14, B + 2.2, B + 2.9, 0.75, 0.85);
      m.paint({ s: SURF.lamp, c: 0xc8a878 }).ebox(e, s - 0.09, s + 0.09, B + 2.3, B + 2.8, 0.85, 0.95);
    }
  }
  m.paint({ s: SURF.plain, c: 0xcbbd9f }).ebox(e, C - 2.2, C + 2.2, B + 4.55, B + 6.2, 0.1, 0.26);
  k.signs.push({ text: 'MT. HOPE', lines: ['MT. HOPE', 'MAUSOLEUM'], p: at(e, C, B + 5.37, 0.29), nx: -1, nz: 0, w: 4.2, h: 1.55, fg: 0x5a4e3a, bg: 0xcbbd9f, serif: true, lit: false });
}

function walls(k: MassSite, course: boolean) {
  const m = k.m, B = k.model.base, near = k.lod === 0, cap = k.detail.style.trim;
  for (const w of k.detail.walls) {
    const e = w.e;
    for (const r of w.runs) {
      if (r.hide > k.top - 0.2) continue;
      m.paint(cap).ebox(e, r.s0 - 0.06, r.s1 + 0.06, k.top - 0.3, k.top + 0.08, -0.3, 0.1);
      if (!course || !near || r.hide > B + 1) continue;
      const gaps: [number, number][] = k.doors.filter((d) => d.wall === w).map((d) => [d.s - d.w / 2 - 0.6, d.s + d.w / 2 + 0.6]);
      if (e.nx < -0.9) gaps.push([802.2 - e.a[1], 816.2 - e.a[1]]);
      gaps.sort((a, b) => a[0] - b[0]);
      let s = r.s0;
      const run = (a: number, b: number) => {
        if (b - a < 0.5) return;
        m.paint(JOINT);
        for (let y = B + 1.65; y < k.top - 0.8; y += 1.2) m.wall(e, a, b, y, y + 0.035, a, y, 0.015);
        const n = Math.round((b - a) / 5.5);
        m.paint(STONE);
        for (let i = 1; i < n; i++) { const c = a + ((b - a) * i) / n; m.relief(e, c - 0.35, c + 0.35, B - 0.5, k.top - 0.3, 0.12); }
      };
      for (const [a, b] of gaps) { if (a > s) run(s, Math.min(a, r.s1)); s = Math.max(s, b); }
      run(s, r.s1);
    }
  }
}

function light(k: MassSite, x: number, z: number, y: number, w: number, d: number, turn = 0) {
  const u = Math.cos(turn), v = Math.sin(turn);
  k.m.paint(CURB).box(x, y, z, w + 0.2, 0.25, d + 0.2, u, v);
  k.m.paint(LIGHT).box(x, y + 0.25, z, w, 0.15, d, u, v);
}

export default {
  id: 'osm:way/339174372',
  style(st) { st.cornice = 0; st.bands = false; },
  draw(k) {
    const p = k.mass.part, y = k.mass.y1, far = k.lod === 2;
    if (p === 0) {
      pavilion(k);
      if (far) return;
      walls(k, true);
      for (const [x, z] of DOMES) { k.m.paint(CURB).cyl(x, y, z, 0.75, 0.75, 0.25, 10, false); k.m.paint(LIGHT).cyl(x, y + 0.25, z, 0.7, 0.35, 0.35, 10); }
      for (const [x, z] of DIAMONDS) light(k, x, z + (z < 792 ? 1.5 : 0), y, 1.3, 1.3, Math.PI / 4);
      k.m.paint({ s: SURF.membrane, c: 0x5d6266 }).box(61.4, y, 822.8, 8.4, 0.04, 4.4);
      for (const [x, z] of SKY) light(k, x, z, y, 0.9, 1.4);
      if (k.lod === 0) { k.m.paint(CURB).box(45, y, 816.5, 1.6, 1.0, 2.2); k.m.box(63.5, y, 828.5, 1.4, 0.8, 1.4); }
    } else if (p === 2 && !far) {
      walls(k, true);
      for (const [x, z] of HATCH) light(k, x, z, y, 1.2, 1.2);
    } else if (p === 3 && !far) {
      walls(k, false);
      k.m.paint(CURB).box(41.8, y, 785.5, 1.4, 0.7, 1.8);
      k.m.paint({ s: SURF.plain, c: 0x2a2b2d }).cyl(55.5, y, 785.5, 1.3, 1.1, 0.5, 10);
    }
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    const B = k.model.base, e: Edge = FRONT;
    for (const sd of [-1, 1]) for (const [a, b, t, d] of PIERS) k.m.ebox(e, sd > 0 ? C + a : C - b, sd > 0 ? C + b : C - a, B - 1, B + t, -0.05, d);
  },
} satisfies Site;
