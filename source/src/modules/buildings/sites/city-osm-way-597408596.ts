import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const TRIM: Surf = { s: SURF.plain, c: 0x7c3434 };
const CREAM: Surf = { s: SURF.plain, c: 0xe8e0c4 };
const SIDING: Surf = { s: SURF.siding, c: 0xe8e0c4 };
const SCALE: Surf = { s: SURF.shingle, c: 0xe6dcc0 };
const SLATE: Surf = { s: SURF.slate, c: 0x56606c };
const SHAKE: Surf = { s: SURF.shingle, c: 0x6e655a };
const CREST: Surf = { s: SURF.metal, c: 0x5d646c };
const GLASS: Surf = { s: SURF.glass, c: 0x3a444a };
const DECK: Surf = { s: SURF.wood, c: 0x8a8478 };
const STEP: Surf = { s: SURF.plain, c: 0x7d8288 };
const IRON: Surf = { s: SURF.plain, c: 0x25272a };

const EAVE = 6.9, F2 = 3.7;
type Q = [number, number];
const south = (x0: number, x1: number, z: number) => edgeAB([x0, z], [x1, z]);
const north = (x0: number, x1: number, z: number) => edgeAB([x1, z], [x0, z]);
const east = (x: number, z0: number, z1: number) => edgeAB([x, z1], [x, z0]);
const west = (x: number, z0: number, z1: number) => edgeAB([x, z0], [x, z1]);

class Pen {
  k: MassSite; e: Edge; B: number;
  constructor(k: MassSite, e: Edge) { this.k = k; this.e = e; this.B = k.model.base; }
  p(s: number, y: number, o = 0) { return at(this.e, s, this.B + y, o); }
  rect(S: Surf, s0: number, s1: number, y0: number, y1: number, o = 0.02) { this.k.m.paint(S).wall(this.e, s0, s1, this.B + y0, this.B + y1, s0, y0, o); }
  flat(S: Surf, q: Q[], o = 0.02) { this.k.m.paint(S).faceTo(q.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz); }
  box(S: Surf, s0: number, s1: number, y0: number, y1: number, o = 0.06) {
    if (this.k.lod) this.rect(S, s0, s1, y0, y1, o); else this.k.m.paint(S).relief(this.e, s0, s1, this.B + y0, this.B + y1, o);
  }
  pane(s0: number, s1: number, y0: number, y1: number) {
    if (this.k.lod === 2) this.rect(GLASS, s0, s1, y0, y1, 0.05);
    else this.k.pane(this.e, s0, s1, this.B + y0, this.B + y1, 0.03, this.k.detail.style.win, MODE.punched, TRIM);
  }
  win(c: number, y0: number, w = 0.9, h = 1.9, n = 1, rail = true) {
    const gap = 0.22, W = n * w + (n - 1) * gap, a = c - W / 2, b = c + W / 2, y1 = y0 + h, t = 0.13;
    if (this.k.lod === 2) { this.pane(a, b, y0, y1); return; }
    if (this.k.lod) this.rect(TRIM, a - t, b + t, y0 - 0.08, y1 + 0.2);
    else {
      this.rect(TRIM, a - t, b + t, y0, y1 + t);
      this.box(TRIM, a - t - 0.06, b + t + 0.06, y1 + t, y1 + t + 0.12, 0.1);
      this.box(TRIM, a - t - 0.04, b + t + 0.04, y0 - 0.08, y0, 0.09);
    }
    for (let i = 0; i < n; i++) {
      const s = a + i * (w + gap);
      this.pane(s, s + w, y0, y1);
      if (rail && !this.k.lod) this.rect(TRIM, s, s + w, y0 + h / 2 - 0.03, y0 + h / 2 + 0.03, 0.045);
    }
  }
  half(c: number, y: number, r: number) {
    const n = this.k.lod ? 5 : 10, arc = (R: number, d = 0) => Array.from({ length: n + 1 }, (_, i): Q => [c + Math.cos((i / n) * Math.PI) * R, y + d + Math.sin((i / n) * Math.PI) * R]);
    this.flat(TRIM, arc(r + 0.14), 0.02); this.flat(GLASS, arc(r, 0.06), 0.04);
  }
  trim(y0: number, y1: number, boards = true) {
    if (this.k.lod === 2) return;
    const L = this.e.len;
    this.box(TRIM, 0, L, y1 - 0.28, y1, 0.05);
    if (boards && !this.k.lod) { this.rect(TRIM, 0, 0.14, y0, y1 - 0.28); this.rect(TRIM, L - 0.14, L, y0, y1 - 0.28); }
  }
  gable(y: number, rise: number, depth: number, windows = true) {
    const L = this.e.len, c = L / 2, m = this.k.m, o = 0.37;
    if (this.k.lod < 2) {
      for (const s of [-0.3, L + 0.3]) {
        const y0 = y - (0.3 / c) * rise - 0.2;
        this.flat(TRIM, [[s, y0], [c, y + rise - 0.2], [c, y + rise + 0.04], [s, y0 + 0.24]], o);
      }
      this.box(TRIM, 0, L, y, y + 0.2, 0.12);
    }
    if (windows) this.win(c, y + 0.65, 0.5, 0.42, 2, false);
    if (this.k.lod === 2) return;
    const [x, , z] = this.p(c, 0, o - 0.1);
    m.paint(CREST).cyl(x, this.B + y + rise - 0.2, z, 0.07, 0.02, 0.9, 5, false);
    if (this.k.lod) return;
    for (let d = 0.3; d < depth; d += 0.6) {
      const q = (dd: number, h: number) => this.p(c, y + rise + h, -dd);
      const pts: P3[] = [q(d, -0.02), q(d + 0.4, -0.02), q(d + 0.3, 0.2), q(d + 0.1, 0.2)];
      m.faceTo(pts, this.e.tx, 0, this.e.tz); m.faceTo(pts, -this.e.tx, 0, -this.e.tz);
    }
  }
}

const CX = -717.3, CZ = -999.0, PR = 2.1, PX = -723.3, PZ = -1003.8;
function outline(r: number, n: number, x0 = PX): XZ[] {
  const pts: XZ[] = [[x0, CZ + r]];
  for (let i = 0; i <= n; i++) { const t = Math.PI / 2 - (i / n) * (Math.PI / 2); pts.push([CX + Math.cos(t) * r, CZ + Math.sin(t) * r]); }
  pts.push([CX + r, PZ]);
  return pts;
}
function strip(k: MassSite, S: Surf, a: XZ[], y0: number, b: XZ[], y1: number, up = 0) {
  k.m.paint(S);
  for (let i = 0; i < a.length - 1; i++) {
    const e = edgeAB(a[i], a[i + 1]);
    k.m.faceTo([[a[i][0], y0, a[i][1]], [a[i + 1][0], y0, a[i + 1][1]], [b[i + 1][0], y1, b[i + 1][1]], [b[i][0], y1, b[i][1]]], e.nx, up, e.nz);
  }
}

function porch(k: MassSite, solid: boolean) {
  const o = k.model.doors!.find((d) => d.main);
  if (!o) return;
  const m = k.m, y = o.ground + o.rise, g0 = o.ground, dx = -721.6, top = y + 2.75, zf = CZ + PR;
  const n = k.lod === 2 ? 2 : k.lod || solid ? 4 : 8;
  const deck = outline(PR - 0.1, n, -722.9), ring: XZ[] = [...deck, [CX - 0.2, PZ], [CX - 0.2, CZ - 0.2], [-722.9, CZ - 0.2]];
  const posts: XZ[] = [[-722.65, zf - 0.3], [-720.55, zf - 0.3], [CX, zf - 0.3], [CX + (PR - 0.3) * 0.707, CZ + (PR - 0.3) * 0.707], [CX + PR - 0.3, CZ], [CX + PR - 0.3, PZ + 0.5]];
  const steps = Math.max(1, Math.round((y - g0) / 0.17)), run = steps * 0.3;
  if (solid) {
    m.prism(ring, g0 - 1, y);
    m.faceTo([[dx - 0.85, y, zf - 0.1], [dx + 0.85, y, zf - 0.1], [dx + 0.85, g0, zf + run], [dx - 0.85, g0, zf + run]], 0, 1, 0);
    for (const [x, z] of posts) m.box(x, y, z, 0.16, 2.7, 0.16, 1, 0, 3);
    return;
  }
  strip(k, TRIM, deck, g0 - 0.8, deck, y);
  m.paint(DECK).cap([ring], y);
  m.paint(STEP);
  for (let i = 1; i < steps && k.lod < 2; i++) m.box(dx, g0 - 0.4, zf - 0.1 + (i - 0.5) * 0.3, 1.7, y - ((y - g0) * i) / steps - g0 + 0.4, 0.3);
  const eave = outline(PR + 0.15, n), inner = outline(0.05, n, -722.9);
  strip(k, TRIM, eave, top - 0.05, eave, top + 0.22);
  strip(k, SHAKE, eave, top + 0.22, inner, top + 1.25, 1);
  m.paint(CREAM).cap([[...eave, [CX, PZ], [CX, CZ], [PX, CZ]]], top - 0.05, true);
  m.paint(SHAKE).faceTo([[PX, top - 0.05, CZ + PR + 0.15], [PX, top - 0.05, CZ], [-722.9, top + 1.25, CZ + 0.05]], -1, 0, 0);
  const g = new Pen(k, south(dx - 1.25, dx + 1.25, zf + 0.15)), gy = top + 0.22 - k.model.base;
  g.flat(SCALE, [[0, gy], [2.5, gy], [1.25, gy + 1.35]], 0);
  for (const d of [-1, 1]) {
    const s = 1.25 + d * 1.4;
    m.paint(SHAKE).faceTo([g.p(s, gy - 0.1, 0.15), g.p(1.25, gy + 1.42, 0.15), g.p(1.25, gy + 1.42, -2.4), g.p(s, gy - 0.1, -2.4)], d, 1, 0);
    if (k.lod < 2) g.flat(TRIM, [[s, gy - 0.25], [1.25, gy + 1.25], [1.25, gy + 1.45], [s, gy - 0.05]], 0.16);
  }
  for (const [x, z] of k.lod === 2 ? [] : posts) {
    m.paint(CREAM);
    if (k.lod) { m.box(x, y, z, 0.16, 2.75, 0.16, 1, 0, 3); continue; }
    m.box(x, y, z, 0.18, 0.7, 0.18, 1, 0, 1);
    m.cyl(x, y + 0.7, z, 0.08, 0.1, 0.6, 6, false); m.cyl(x, y + 1.3, z, 0.1, 0.07, 0.6, 6, false);
    m.paint(TRIM).cyl(x, y + 0.85, z, 0.1, 0.1, 0.1, 6, false);
    m.paint(CREAM).box(x, y + 1.9, z, 0.17, 0.85, 0.17, 1, 0, 3);
  }
  if (k.lod === 2) return;
  for (let i = 0; i < posts.length - 1; i++) {
    const e = edgeAB(posts[i], posts[i + 1]);
    m.paint(TRIM).ebox(e, 0, e.len, top - 0.3, top, -0.06, 0.06, 2);
    if (k.lod) continue;
    for (const [s, d] of [[0.08, 1], [e.len - 0.08, -1]]) {
      const q: P3[] = [at(e, s, top - 0.3), at(e, s + d * 0.6, top - 0.3), at(e, s + d * 0.22, top - 0.48), at(e, s, top - 0.95)];
      m.faceTo(q, e.nx, 0, e.nz); m.faceTo(q, -e.nx, 0, -e.nz);
    }
  }
}

function rear(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, B = k.model.base;
  const dz = -1010.8, dx = -718.8, dy = B + 5.4;
  m.paint(SIDING).box(dx - 1.2, dy, dz, 2.4, 1.7, 2.2, 1, 0, 3);
  const g = new Pen(k, east(dx, dz - 1.1, dz + 1.1));
  g.win(1.1, 6.0, 0.6, 0.85, 2, false);
  g.flat(SCALE, [[0, 7.1], [2.2, 7.1], [1.1, 8.2]]);
  for (const d of [-1, 1]) m.paint(SLATE).faceTo([g.p(1.1 + d * 1.3, 6.95, 0.2), g.p(1.1, 8.25, 0.2), g.p(1.1, 8.25, -3), g.p(1.1 + d * 1.3, 6.95, -3)], 0, 1, -d);
  if (k.lod < 2) g.box(TRIM, 0, 2.2, 7.0, 7.15);
}

function fence(k: MassSite) {
  if (k.lod) return;
  const m = k.m.paint(IRON);
  const runs: [XZ, XZ][] = [[[-729, -994.6], [-723.1, -994.6]], [[-720.5, -994.6], [-712.6, -994.6]], [[-712.6, -994.6], [-712.6, -1016]]];
  for (const [a, b] of runs) {
    const e = edgeAB(a, b), seg = Math.ceil(e.len / 3);
    for (let i = 0; i < seg; i++) {
      const s0 = (e.len * i) / seg, s1 = (e.len * (i + 1)) / seg, [x, z] = pt2(e, s0), y = k.groundY(x, z);
      for (const h of [0.15, 0.85]) { m.wall(e, s0, s1, y + h, y + h + 0.04, 0, 0, 0.01); m.faceTo([at(e, s0, y + h), at(e, s1, y + h), at(e, s1, y + h + 0.04), at(e, s0, y + h + 0.04)], -e.nx, 0, -e.nz); }
      m.box(x, y - 0.2, z, 0.07, 1.35, 0.07, 1, 0, 1);
      for (let s = s0 + 0.2; s < s1 - 0.05; s += 0.25) {
        const q: P3[] = [at(e, s - 0.015, y + 0.05), at(e, s + 0.015, y + 0.05), at(e, s + 0.015, y + 1.05), at(e, s - 0.015, y + 1.05)];
        m.faceTo(q, e.nx, 0, e.nz); m.faceTo(q, -e.nx, 0, -e.nz);
      }
    }
  }
}

function house(k: MassSite) {
  const P = (e: Edge) => new Pen(k, e);
  let g = P(south(-726.9, -722.9, -997.6));
  g.trim(0.5, EAVE); g.win(2, 1.1, 0.85, 2.0, 2); g.win(2, 4.4, 0.85, 1.9, 2); g.gable(EAVE, 2.5, 2.6);
  if (k.lod < 2) {
    k.m.paint(SCALE).faceTo([g.p(0.8, 3.4, 0.35), g.p(3.2, 3.4, 0.35), g.p(3.2, 4.3, 0.02), g.p(0.8, 4.3, 0.02)], 0, 1, 1);
    g.rect(TRIM, 0.8, 3.2, 3.28, 3.4, 0.35);
    for (const [s, d] of [[0.8, -1], [3.2, 1]]) k.m.paint(SCALE).faceTo([g.p(s, 3.4, 0), g.p(s, 3.4, 0.35), g.p(s, 4.3, 0.02)], d, 0, 0);
  }
  g = P(east(-722.9, -999.0, -997.6)); g.trim(0.5, EAVE);
  g = P(south(-722.9, -717.3, -999.0));
  g.trim(0.5, EAVE); g.win(2.8, 4.4); g.win(3.7, 1.1, 1.2, 1.8);
  if (!k.lod) g.box(TRIM, 0.65, 1.95, 2.85, 3.05, 0.08);
  g = P(east(-717.3, -1003.8, -999.0));
  g.trim(0.5, EAVE); g.half(2.6, 4.6, 0.65); g.win(2.6, 1.1, 0.9, 1.8);
  g = P(south(-724.6, -720.8, -1000.8)); g.gable(8.7, 2.3, 5, false);
  g = P(east(-716.6, -1008.0, -1003.8));
  g.trim(F2, EAVE); g.win(2.1, 4.4, 0.85, 1.9, 2); g.gable(EAVE, 2.5, 2.6);
  if (k.lod < 2) g.box(TRIM, 0, 4.2, F2 - 0.12, F2 + 0.05, 0.05);
  if (!k.lod) for (const [s, d] of [[0.05, 1], [4.15, -1]]) {
    g.rect(TRIM, s - 0.05, s + 0.05, F2 - 0.8, F2, 0.03);
    g.flat(TRIM, [[s, F2 - 0.7], [s + d * 0.7, F2 - 0.1], [s + d * 0.25, F2 - 0.1], [s, F2 - 0.3]], 0.03);
  }
  for (const e of [south(-717.3, -716.6, -1003.8), north(-717.3, -716.6, -1008.0)]) { g = P(e); g.trim(F2, EAVE); if (k.lod < 2) g.box(TRIM, 0, e.len, F2 - 0.12, F2 + 0.05, 0.05); }
  g = P(east(-716.6, -1007.3, -1004.5)); g.win(1.4, 1.1, 1.6, 1.9, 1, false);
  for (const e of [edgeAB([-717.3, -1003.8], [-716.6, -1004.5]), edgeAB([-716.6, -1007.3], [-717.3, -1008.0])]) P(e).win(e.len / 2, 1.1, 0.5, 1.9);
  g = P(west(-727.5, -1008.0, -1003.8)); g.trim(0.5, EAVE); g.win(2.1, 1.1, 0.85, 1.9, 2); g.win(2.1, 4.4, 0.85, 1.9, 2); g.gable(EAVE, 2.5, 2);
  g = P(west(-726.9, -1003.8, -997.6)); g.trim(0.5, EAVE); g.win(2.4, 1.1); g.win(2.4, 4.4);
  g = P(west(-726.9, -1013.8, -1008.0)); g.trim(0.5, 4.2); g.win(2.8, 1.1, 0.85, 1.9, 2);
  g = P(east(-717.3, -1013.8, -1008.0)); g.trim(0.5, 4.2); g.win(3.0, 1.1, 0.85, 1.9, 2);
  g = P(north(-726.9, -717.3, -1013.8)); g.win(1.9, 1.1); g.win(7.7, 1.1); g.win(4.8, 4.6, 0.8, 1.6, 2);
}

export default {
  id: 'osm:way/597408596',
  style(st, { mass }) {
    st.bands = false; st.cornice = 0;
    if (mass.part < 7) { st.trim = TRIM; st.trimGiven = true; }
  },
  arrange(_city, model) {
    for (const o of model.doors!) if (o.main) (model.terraces ??= []).push({ at: pt2(o.wall.e, o.s, 1), tx: o.wall.e.tx, tz: o.wall.e.tz, hw: 1, hd: 1 });
  },
  draw(k) {
    if (k.mass.part !== 0 || k.model.masses.length < 8) return;
    house(k); rear(k); porch(k, false); fence(k);
  },
  collide(k) { if (k.mass.part === 0 && k.model.masses.length >= 8) porch(k, true); },
} satisfies Site;
