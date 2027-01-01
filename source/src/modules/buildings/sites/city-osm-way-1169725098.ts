import { SURF, type MeshBuf, type Model, type P3, type Site, type Surf } from './_api.ts';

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

function both(m: MeshBuf, p: P3[], dx: number, dy: number, dz: number) { m.faceTo(p, dx, dy, dz); m.faceTo(p, -dx, -dy, -dz); }

const STEEL = flat(0x2b3033), DECK = flat(0x4a4e50), ROOF = flat(0x3d4448, SURF.seam), RAIL = flat(0x9aa0a2), MESH = flat(0x5d6466), CONC = flat(0xa9a69f, SURF.concrete), BLACK = flat(0x16181a);
const F = frame(-161.1, 1096.9, 0.866, 0.5);
const HU = 2.6, HV = 1.2, DECKY = 3.0, EAVE = 5.3, PEAK = 5.9;

function rail(m: MeshBuf, u0: number, v0: number, u1: number, v1: number, y: number, near: boolean) {
  const du = v1 - v0, dv = u0 - u1;
  const q = (a: number, b: number, h0: number, h1: number): P3[] => {
    const p = (t: number, h: number) => F.P(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t, y + h);
    return [p(a, h0), p(b, h0), p(b, h1), p(a, h1)];
  };
  const n = F.P(du, dv, 0), o = F.P(0, 0, 0), nx = n[0] - o[0], nz = n[2] - o[2];
  m.paint(RAIL); both(m, q(0, 1, 1.0, 1.08), nx, 0, nz);
  if (!near) { m.paint(MESH); both(m, q(0, 1, 0.15, 0.95), nx, 0, nz); return; }
  m.paint(RAIL); both(m, q(0, 1, 0.1, 0.16), nx, 0, nz);
  const len = Math.hypot(u1 - u0, v1 - v0), panels = Math.max(1, Math.round(len / 1.3));
  for (let i = 0; i < panels; i++) {
    const a = i / panels, b = (i + 1) / panels;
    m.paint(RAIL); both(m, q(a, a + 0.06 / len, 0, 1.05), nx, 0, nz);
    m.paint(MESH);
    for (let t = 1; t < 8; t++) { const s = a + ((b - a) * t) / 8; both(m, q(s, s + 0.05 / len, 0.16, 1.0), nx, 0, nz); }
    for (const h of [0.4, 0.7]) both(m, q(a, b, h, h + 0.04), nx, 0, nz);
  }
}

export default {
  id: 'osm:way/1169725098',
  arrange(_city, model) { hollow(model); },
  draw(k) {
    if (k.index !== 0) return;
    const m = k.m, near = k.lod === 0, far = k.lod === 2, c = F.P(0, 0, 0), g = k.groundY(c[0], c[2]);
    const y = g + DECKY, e = g + EAVE, p = g + PEAK;
    m.paint(STEEL);
    for (const u of far ? [-HU + 0.15, HU - 0.15] : [-HU + 0.15, 0, HU - 0.15]) for (const v of [-HV + 0.15, HV - 0.15]) F.box(m, u - 0.1, u + 0.1, v - 0.1, v + 0.1, g - 0.5, e, 3);
    m.paint(DECK); F.box(m, -HU, HU, -HV, HV, y - 0.25, y, 0);
    const ou = HU + 0.35, ov = HV + 0.35, r = ou - ov;
    m.paint(ROOF);
    F.face(m, [[-ou, ov, e], [ou, ov, e], [r, 0, p], [-r, 0, p]], 0, 1, 1);
    F.face(m, [[-ou, -ov, e], [ou, -ov, e], [r, 0, p], [-r, 0, p]], 0, -1, 1);
    F.face(m, [[ou, -ov, e], [ou, ov, e], [r, 0, p]], 1, 0, 1);
    F.face(m, [[-ou, -ov, e], [-ou, ov, e], [-r, 0, p]], -1, 0, 1);
    m.paint(STEEL); F.box(m, -ou, ou, -ov, ov, e - 0.15, e, 2);
    rail(m, -HU, HV, HU, HV, y, near);
    rail(m, -HU, -HV, -HU, HV, y, near);
    rail(m, HU, -HV, HU, HV, y, near);
    rail(m, -0.6, -HV, HU, -HV, y, near);
    rail(m, -HU, -HV, -1.7, -HV, y, near);
    if (far) return;
    m.paint(STEEL);
    for (const v of [-HV + 0.15, HV - 0.15]) for (const s of [-1, 1]) {
      m.beam(F.P(0, v, g + 0.3), F.P(s * (HU - 0.15), v, y - 0.3), 0.07);
      if (near) m.beam(F.P(s * (HU - 0.15), v, g + 0.3), F.P(0, v, y - 0.3), 0.07);
    }
    const s0 = -HV - 0.05, s1 = -HV - 1.05, ua = -0.6, ub = 2.6;
    m.paint(DECK); F.box(m, -1.7, ua, s1, -HV, y - 0.2, y, 0);
    m.paint(STEEL); F.box(m, -1.7, -1.55, s1, s1 + 0.15, g - 0.5, y - 0.2, 3);
    for (const v of [s0, s1]) m.beam(F.P(ua, v, y - 0.1), F.P(ub, v, g), 0.12);
    rail(m, -1.7, s1, ua, s1, y, near);
    rail(m, -1.7, s1, -1.7, -HV, y, near);
    m.paint(RAIL); m.beam(F.P(ua, s1, y + 1.0), F.P(ub, s1, g + 1.0), 0.06);
    F.box(m, ub - 0.05, ub, s1 - 0.03, s1 + 0.03, g, g + 1.0, 3);
    m.paint(DECK);
    if (near) for (let i = 1; i < 12; i++) { const u = ua + ((ub - ua) * i) / 12, h = y - (DECKY * i) / 12; F.box(m, u - 0.14, u + 0.14, s1, s0, h - 0.05, h, 0); }
    else F.face(m, [[ua, s1, y], [ua, s0, y], [ub, s0, g], [ub, s1, g]], 0, 0, 1);
    if (!near) return;
    m.paint(CONC);
    for (const u of [-HU + 0.15, 0, HU - 0.15]) for (const v of [-HV + 0.15, HV - 0.15]) F.box(m, u - 0.3, u + 0.3, v - 0.3, v + 0.3, g - 0.5, g + 0.15);
    m.paint(BLACK);
    for (let i = 0; i < 3; i++) { const t = i * 2.094; m.beam(F.P(0.8 + Math.cos(t) * 0.35, 0.5 + Math.sin(t) * 0.35, y), F.P(0.8, 0.5, y + 1.3), 0.04); }
    F.box(m, 0.68, 0.92, 0.2, 0.85, y + 1.3, y + 1.58, 0);
    F.box(m, 0.72, 0.88, 0.85, 1.1, y + 1.36, y + 1.52, 0);
  },
  collide(k) {
    if (k.index !== 0) return;
    const c = F.P(0, 0, 0), g = k.groundY(c[0], c[2]);
    F.box(k.m, -HU, HU, -HV, HV, g - 0.5, g + EAVE);
  },
} satisfies Site;
