import { SURF, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf } from './_api.ts';

const flat = (c: number, s: number = SURF.plain): Surf => ({ s, c });

function hollow(model: Model) {
  model.doors = [];
  model.columns = [];
  model.masses.forEach((q, i) => {
    const d = model.detail![i];
    d.walls = [];
    d.elements = [];
    d.gables = d.hollows = d.arcs = undefined;
    d.style.parapet = d.style.cornice = d.style.plinthH = 0;
    d.style.bands = false;
    d.style.trimGiven = false;
    d.style.feat = new Set();
    d.roof = { ...d.roof, shape: 'other', faces: [], walls: [], flat: [], eaves: [], ridges: [], grid: undefined, slab: undefined, skirt: undefined, backs: undefined, glazing: undefined };
    q.grounded = true;
  });
}

function frame(cx: number, cz: number, ux: number, uz: number) {
  const l = Math.hypot(ux, uz); ux /= l; uz /= l;
  const P = (u: number, v: number, y: number): P3 => [cx + ux * u - uz * v, y, cz + uz * u + ux * v];
  return {
    P, ux, uz,
    box(m: MeshBuf, u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, open = 1) {
      const c = P((u0 + u1) / 2, (v0 + v1) / 2, 0);
      m.box(c[0], y0, c[2], u1 - u0, y1 - y0, v1 - v0, ux, uz, open);
    },
    face(m: MeshBuf, pts: P3[], du: number, dv: number, dy: number) {
      m.faceTo(pts.map(([u, v, y]) => P(u, v, y)), ux * du - uz * dv, dy, uz * du + ux * dv);
    },
  };
}

const NAVY = flat(0x1c2a4a), PAD = flat(0x24345a), DARK = flat(0x3a4252), ORANGE = flat(0xf26a21), CONC = flat(0xa8a59e, SURF.concrete), BENCH = flat(0xa9adb0), STEEL = flat(0x3a3f46);
const G = frame(-252.4, 1175.5, 0, 1), L = 17.5, W = 2.85, TOP = 2.4, FLIP = true;
const F = { ...G, box: (m: MeshBuf, u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, open = 1) => (FLIP ? G.box(m, L - u1, L - u0, v0, v1, y0, y1, open) : G.box(m, u0, u1, v0, v1, y0, y1, open)) };

const GLYPH: Record<string, number[][]> = {
  F: [[0, 0, 1, 6], [1, 5, 4, 6], [1, 2.6, 3.4, 3.6]],
  I: [[0, 0, 1.2, 6]],
  G: [[0, 0, 1, 6], [1, 5, 4, 6], [1, 0, 4, 1], [3, 1, 4, 3.2], [2, 2.3, 3, 3.2]],
  H: [[0, 0, 1, 6], [3, 0, 4, 6], [1, 2.5, 3, 3.5]],
  T: [[0, 5, 4, 6], [1.5, 0, 2.5, 5]],
  N: [[0, 0, 1, 6], [3, 0, 4, 6], [1, 4.2, 3, 0, 1]],
  L: [[0, 0, 1, 6], [1, 0, 3.6, 1]],
};
const TEXT = 'FIGHTING ILLINI';

function letters(m: MeshBuf, y: number) {
  const adv = (c: string) => (c === 'I' ? 2.2 : c === ' ' ? 3 : 5);
  const total = [...TEXT].reduce((s, c) => s + adv(c), -1), h = Math.min(W - 0.7, 1.5), g = h / 6, gx = Math.min(g * 1.5, (L - 5) / total);
  let x = (L - total * gx) / 2;
  const v0 = (W - h) / 2;
  const at = (px: number, py: number): P3 => [x + px * gx + py * g * 0.18, v0 + h - py * g, y];
  m.paint(ORANGE);
  for (const c of TEXT) {
    for (const [a, b, c1, d, diag] of GLYPH[c] ?? []) {
      if (diag) G.face(m, [at(a, b + 1.8), at(c1, d + 1.8), at(c1, d), at(a, b)], 0, 0, 1);
      else G.face(m, [at(a, b), at(c1, b), at(c1, d), at(a, d)], 0, 0, 1);
    }
    x += adv(c) * gx;
  }
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const m = k.m, near = k.lod === 0, top = k.model.base + TOP, c = F.P(L / 2, W / 2, 0), g = k.groundY(c[0], c[2]);
  const under = top - 0.22, E = L;
  m.paint(NAVY);
  F.box(m, 0, L, 0, W, under, top, 0);
  if (k.lod === 2) {
    F.face(m, [[0, W - 0.1, g - 0.5], [L, W - 0.1, g - 0.5], [L, W - 0.1, under], [0, W - 0.1, under]], 0, -1, 0);
    F.face(m, [[0, W, g - 0.5], [L, W, g - 0.5], [L, W, under], [0, W, under]], 0, 1, 0);
    m.paint(ORANGE); F.face(m, [[4, W * 0.35, top + 0.05], [L - 4, W * 0.35, top + 0.05], [L - 4, W * 0.65, top + 0.05], [4, W * 0.65, top + 0.05]], 0, 0, 1);
    return;
  }
  letters(m, top + 0.03);
  m.paint(CONC); F.box(m, 0.1, L - 0.1, 0.2, W - 0.1, g - 0.6, g + 0.1);
  m.paint(NAVY); F.box(m, 0, L, W - 0.2, W, g - 0.6, under, 3);
  F.box(m, 0, 0.25, 0, W - 0.2, g - 0.6, under, 3);
  F.box(m, L - 0.25, L, 0, W - 0.2, g - 0.6, under, 3);
  m.paint(DARK); F.face(m, [[0.25, W - 0.22, g], [L - 0.25, W - 0.22, g], [L - 0.25, W - 0.22, under], [0.25, W - 0.22, under]], 0, -1, 0);
  F.face(m, [[0.25, 0.1, under - 0.01], [L - 0.25, 0.1, under - 0.01], [L - 0.25, W - 0.22, under - 0.01], [0.25, W - 0.22, under - 0.01]], 0, 0, -1);
  const a = 1.7, b = E - 1.7, rail = g + 0.85;
  m.paint(PAD); F.box(m, a, b, 0.05, 0.3, g - 0.6, rail);
  m.paint(STEEL);
  for (let i = 0; i <= 4; i++) { const u = a + ((b - a - 0.1) * i) / 4; F.box(m, u, u + 0.1, 0.12, 0.22, rail, under, 3); }
  m.paint(BENCH); F.box(m, 0.8, E - 0.8, W - 0.75, W - 0.3, g + 0.45, g + 0.52, near ? 0 : 1);
  if (!near) return;
  m.paint(STEEL);
  for (let u = 1.2; u < E - 1; u += 2.5) F.box(m, u, u + 0.06, W - 0.6, W - 0.5, g, g + 0.45, 3);
  F.box(m, a, b, 0.12, 0.22, rail + 0.1, rail + 0.16, 0);
  for (let u = a + 0.5; u < b; u += 2) F.box(m, u, u + 0.06, 0.14, 0.2, rail, rail + 0.1, 3);
  m.paint(ORANGE); F.face(m, [[0, -0.02, under + 0.04], [L, -0.02, under + 0.04], [L, -0.02, under + 0.1], [0, -0.02, under + 0.1]], 0, -1, 0);
  m.paint(PAD); F.box(m, 1, E - 1, W - 0.5, W - 0.25, g + 1.3, g + 1.36, 0);
  for (let u = 1; u <= E - 1.05; u += 0.9) F.box(m, u, u + 0.04, W - 0.5, W - 0.25, g + 1.36, g + 1.7, 3);
}

export default {
  id: 'osm:way/856838414',
  style(st) { st.arch = 'utility'; },
  arrange(_city, model) { hollow(model); },
  draw,
  collide(k) {
    if (k.index !== 0) return;
    const top = k.model.base + TOP, c = F.P(L / 2, W / 2, 0), g = k.groundY(c[0], c[2]);
    F.box(k.m, 0, L, 0, W, top - 0.22, top, 0);
    F.box(k.m, 0, L, W - 0.25, W, g - 0.5, top - 0.22, 3);
    F.box(k.m, 0, 0.25, 0, W, g - 0.5, top - 0.22, 3);
    F.box(k.m, L - 0.25, L, 0, W, g - 0.5, top - 0.22, 3);
    F.box(k.m, 1.7, L - 1.7, 0.05, 0.3, g - 0.5, g + 0.85);
  },
} satisfies Site;
