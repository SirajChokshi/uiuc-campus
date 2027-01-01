import { SURF, at, pt2, shade, type Detail, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const GRAY: Surf = { s: SURF.plain, c: 0xc9cdd0 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xd6d9db };
const DECK: Surf = { s: SURF.concrete, c: 0xb0b3b4 };
const TREAD: Surf = { s: SURF.plain, c: 0xa4a9ad };
const LEAF: Surf = { s: SURF.door, c: 0x6a5a50 };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff0d0 };
const SPOUT: Surf = { s: SURF.plain, c: 0xdcdedf };
const INK: Surf = { s: SURF.plain, c: 0x26292c };
const WALK: Surf = { s: SURF.concrete, c: 0xaeaaa2 };
const WELL: Surf = { s: SURF.concrete, c: 0xb0aa9e };
const BRASS: Surf = { s: SURF.metal, c: 0xb8a878 };

const GALLERY = 2.35, DECK_Y = 3.0, THICK = 0.2, POST = 0.17, NUMBER_POST = 0.22;
const REACH = 0.6, EAVE = 0.7;
const FOOT = 2.3, RUN = 4.0, LANE = 1.32, OUTER = GALLERY - 0.2;
const PATH = 5.9;

interface Frame { e: Edge; L: number; base: number; roof: (o: number) => number; posts: number[] }

const west = (walls: { e: Edge; ring: number }[]) => walls.find((q) => q.e.nx < -0.9 && !q.ring)?.e;
const outOf = (e: Edge, p: P3) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz;
const alongOf = (e: Edge, p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz;
const postW = (i: number) => (i === 0 ? NUMBER_POST : POST);

function frame(k: MassSite): Frame | undefined {
  const e = west(k.detail.walls);
  if (!e) return;
  const R = k.detail.roof, h = (o: number) => { const [x, z] = pt2(e, e.len / 2, o); return R.heightAt(x, z); };
  const y1 = h(-1), pitch = (h(-3) - y1) / 2;
  const bays = 7, posts = Array.from({ length: bays + 1 }, (_, i) => 0.2 + ((e.len - 0.4) * i) / bays);
  return { e, L: e.len, base: k.model.base, roof: (o) => y1 - pitch * (o + 1), posts };
}

const ground = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };

function lengthen(d: Detail, e: Edge) {
  const R = d.roof, h = (o: number) => { const [x, z] = pt2(e, e.len / 2, o); return R.heightAt(x, z); };
  const pitch = (h(-3) - h(-1)) / 2;
  if (!(pitch > 0.05)) return;
  const move = (p: P3): P3 => {
    const s = alongOf(e, p), u = s < -0.3 ? -REACH : s > e.len + 0.3 ? REACH : 0, o = outOf(e, p) > -0.3 ? GALLERY : 0;
    return [p[0] + e.nx * o + e.tx * u, p[1] - pitch * o, p[2] + e.nz * o + e.tz * u];
  };
  const base = R.heightAt.bind(R);
  d.roof = {
    ...R, faces: R.faces.map((f) => f.map(move)), eaves: R.eaves.map((v) => ({ ...v, q: v.q.map(move), rake: v.rake || outOf(e, v.q[2]) > 0.1 })), withGable: undefined,
    heightAt: (x, z) => {
      const o = (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
      return o > 0 ? base(x - e.nx * (o + 0.5), z - e.nz * (o + 0.5)) - pitch * (o + 0.5) : base(x, z);
    },
  };
}

function eaves(k: MassSite) {
  const { m } = k, drop = (p: P3, t: number): P3 => [p[0], p[1] - t, p[2]];
  for (const { q, inner } of k.detail.roof.eaves) {
    m.paint(SOFFIT).faceTo(q.map((p) => drop(p, 0.17)), 0, -1, 0);
    if (inner) continue;
    const dx = q[3][0] - q[0][0], dz = q[3][2] - q[0][2], l = Math.hypot(dx, dz) || 1;
    const out = (p: P3, t: number): P3 => [p[0] + (dx / l) * 0.01, p[1] - t, p[2] + (dz / l) * 0.01];
    m.paint(GRAY).faceTo([out(q[3], 0), out(q[2], 0), out(q[2], 0.2), out(q[3], 0.2)], dx, 0, dz);
  }
}

function soffit(k: MassSite, f: Frame) {
  const { m } = k, { e, L } = f, th = k.lod === 0 && k.fine ? THICK : 0.16;
  const P = (s: number, o: number, dy = -th) => at(e, s, f.roof(o) + dy, o);
  m.paint(SOFFIT).faceTo([P(0, 0), P(L, 0), P(L, GALLERY), P(0, GALLERY)], 0, -1, 0);
  m.paint(GRAY);
  if (k.lod > 0) {
    m.faceTo([P(0, GALLERY, 0), P(L, GALLERY, 0), P(L, GALLERY), P(0, GALLERY)], e.nx, 0, e.nz);
    m.faceTo([P(0, 0, 0), P(0, GALLERY, 0), P(0, GALLERY), P(0, 0)], -e.tx, 0, -e.tz);
    m.faceTo([P(L, 0, 0), P(L, GALLERY, 0), P(L, GALLERY), P(L, 0)], e.tx, 0, e.tz);
    return;
  }
  const edge = GALLERY + EAVE, low = f.roof(edge), ext = EAVE + REACH;
  m.paint(SPOUT).ebox(e, -ext, L + ext, low - 0.18, low - 0.05, edge, edge + 0.12);
  const s = f.posts[0], o = GALLERY + 0.05, g = ground(k, e, s, o);
  m.ebox(e, s - 0.04, s + 0.04, g + 0.15, low - 0.6, o - 0.04, o + 0.04, 3);
  m.beam(at(e, s, low - 0.62, o), at(e, s, low - 0.25, edge + 0.06), 0.08);
  m.beam(at(e, s, low - 0.28, edge + 0.06), at(e, s, low - 0.15, edge + 0.06), 0.08);
  m.beam(at(e, s, g + 0.2, o), at(e, s, g + 0.08, o + 0.3), 0.08);
}

function rail(k: MassSite, e: Edge, a: [number, number], b: [number, number], y: number) {
  const { m } = k, along = Math.abs(a[0] - b[0]) > 0.01;
  const bar = (h: number, t: number, w = 0.022) => {
    if (k.lod === 0) {
      if (along) m.ebox(e, a[0], b[0], y + h, y + h + t, a[1] - w, a[1] + w);
      else m.ebox(e, a[0] - w, a[0] + w, y + h, y + h + t, a[1], b[1]);
      return;
    }
    const q: P3[] = [at(e, a[0], y + h, a[1]), at(e, b[0], y + h, b[1]), at(e, b[0], y + h + t, b[1]), at(e, a[0], y + h + t, a[1])];
    const [nx, nz] = along ? [e.nx, e.nz] : [e.tx, e.tz];
    m.faceTo(q, nx, 0, nz); m.faceTo(q, -nx, 0, -nz);
  };
  m.paint(GRAY);
  if (k.lod === 2) { bar(0.15, 0.85); return; }
  for (const h of [0.14, 0.36, 0.58, 0.8]) bar(h, 0.1);
  bar(1.0, 0.05, 0.045);
}

function board(m: MeshBuf, e: Edge, s0: number, y0: number, s1: number, y1: number, o: number, lo: number, hi: number, w: number, solid: boolean) {
  const side = (q: number): P3[] => [at(e, s0, y0 + lo, q), at(e, s1, y1 + lo, q), at(e, s1, y1 + hi, q), at(e, s0, y0 + hi, q)];
  if (!solid) { m.faceTo(side(o), e.nx, 0, e.nz); m.faceTo(side(o), -e.nx, 0, -e.nz); return; }
  m.faceTo(side(o + w), e.nx, 0, e.nz); m.faceTo(side(o - w), -e.nx, 0, -e.nz);
  for (const [h, d] of [[hi, 1], [lo, -1]]) m.faceTo([at(e, s0, y0 + h, o - w), at(e, s1, y1 + h, o - w), at(e, s1, y1 + h, o + w), at(e, s0, y0 + h, o + w)], 0, d, 0);
}

function stair(k: MassSite, f: Frame) {
  const { m } = k, { e } = f, y0 = ground(k, e, FOOT, 1.7), y1 = f.base + DECK_Y, near = k.lod === 0;
  const Y = (u: number) => y0 + ((y1 - y0) * u) / RUN;
  m.paint(GRAY);
  for (const o of [LANE, OUTER]) {
    board(m, e, FOOT, y0, FOOT + RUN, y1, o, -0.16, 0.03, 0.025, near);
    if (k.lod < 2) {
      board(m, e, FOOT, y0, FOOT + RUN, y1, o, 0.95, 1.01, 0.035, near);
      for (const h of [0.35, 0.65]) board(m, e, FOOT, y0, FOOT + RUN, y1, o, h, h + 0.08, 0.018, near);
    }
    if (near) for (const u of [0.08, RUN / 2, RUN - 0.08]) m.ebox(e, FOOT + u - 0.035, FOOT + u + 0.035, Y(u) - 0.1, Y(u) + 0.98, o - 0.035, o + 0.035, 3);
  }
  m.paint(TREAD);
  if (k.lod === 2) {
    const q: P3[] = [at(e, FOOT, y0, LANE), at(e, FOOT + RUN, y1, LANE), at(e, FOOT + RUN, y1, OUTER), at(e, FOOT, y0, OUTER)];
    m.faceTo(q, 0, 1, 0); m.faceTo(q, -e.tx, 0, -e.tz);
    return;
  }
  const n = 16, run = RUN / n;
  for (let i = 1; i < n; i++) {
    const u = FOOT + run * i, y = Y(run * i);
    if (near) m.ebox(e, u - run / 2 - 0.02, u + run / 2, y - 0.045, y, LANE, OUTER);
    else {
      m.faceTo([at(e, u - run / 2, y, LANE), at(e, u + run / 2, y, LANE), at(e, u + run / 2, y, OUTER), at(e, u - run / 2, y, OUTER)], 0, 1, 0);
      m.faceTo([at(e, u - run / 2, y - 0.06, LANE), at(e, u - run / 2, y - 0.06, OUTER), at(e, u - run / 2, y, OUTER), at(e, u - run / 2, y, LANE)], -e.tx, 0, -e.tz);
    }
  }
}

const ring = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number) =>
  Array.from({ length: n + 1 }, (_, i): [number, number] => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
const GLYPHS: Record<string, [number, number][]> = {
  '1': [[0.25, 0.78], [0.55, 1], [0.55, 0]],
  '0': ring(0.5, 0.5, 0.42, 0.47, 0, 360, 14),
  '5': [[0.85, 0.95], [0.22, 0.95], [0.16, 0.55], ...ring(0.5, 0.33, 0.4, 0.3, 140, -150, 10)],
};

function number(m: MeshBuf, e: Edge, s: number, o: number, y: number) {
  const W = 0.12, H = 0.19, t = 0.017;
  m.paint(INK);
  [...'1105'].forEach((ch, i) => {
    const g = GLYPHS[ch].map(([x, v]) => [x * W, v * H]);
    const q = (x: number, v: number) => at(e, s, y - i * 0.25 + v, o - W / 2 + x);
    for (let j = 0; j + 1 < g.length; j++) {
      const [x0, v0] = g[j], [x1, v1] = g[j + 1], l = Math.hypot(x1 - x0, v1 - v0) || 1;
      const dx = ((x1 - x0) / l) * t, dv = ((v1 - v0) / l) * t, ext = 0.5;
      const a = [x0 - dx * ext, v0 - dv * ext], b = [x1 + dx * ext, v1 + dv * ext];
      m.faceTo([q(a[0] - dv, a[1] + dx), q(b[0] - dv, b[1] + dx), q(b[0] + dv, b[1] - dx), q(a[0] + dv, a[1] - dx)], -e.tx, 0, -e.tz);
    }
  });
}

function lights(k: MassSite, e: Edge) {
  const w = k.detail.walls.find((q) => q.e === e);
  return (w?.fit?.panels ?? []).flatMap((p) => {
    const win = p.win;
    if (!win) return [];
    return Array.from({ length: p.n }, (_, i) => ({ s: p.a + (i + 0.5) * p.bw, y: p.base + win.sill, w: win.w, h: win.h, wall: p.wall }));
  });
}

function plinth(k: MassSite, f: Frame) {
  k.m.paint(WELL);
  for (const { e } of k.detail.walls) if (Math.abs(e.nz) > 0.9) k.m.relief(e, -0.05, e.len + 0.05, f.base - 0.5, f.base + 0.45, 0.05);
}

function sills(k: MassSite) {
  for (const { e } of k.detail.walls) for (const l of lights(k, e)) {
    k.m.paint({ s: l.wall.s, c: shade(l.wall.c, 0.92) }).relief(e, l.s - l.w / 2 - 0.1, l.s + l.w / 2 + 0.1, l.y - 0.11, l.y - 0.01, 0.07);
  }
}

function casing(k: MassSite, e: Edge, s: number, y: number, w: number, h: number, leaf: boolean) {
  const { m } = k, a = s - w / 2, b = s + w / 2;
  m.paint(GRAY);
  if (k.lod > 0) {
    if (!leaf) return;
    m.wall(e, a - 0.08, b + 0.08, y, y + h + 0.08, 0, 0, 0.02);
  } else {
    m.relief(e, a - 0.1, a, y, y + h + 0.1, 0.09);
    m.relief(e, b, b + 0.1, y, y + h + 0.1, 0.09);
    m.relief(e, a, b, y + h, y + h + 0.1, 0.09);
    if (leaf) m.paint(LAMP).relief(e, b + 0.22, b + 0.36, y + 1.75, y + 1.97, 0.1);
    if (leaf) m.paint(BRASS).relief(e, b - 0.14, b - 0.08, y + 0.95, y + 1.01, 0.09);
  }
  if (!leaf) return;
  m.paint(LEAF);
  const v = (x: number, t: number) => m.v(...at(e, a + x * w, y + t * h, 0.04), e.nx, 0, e.nz, x, t);
  m.q(v(0, 0), v(1, 0), v(1, 1), v(0, 1));
}

function doors(k: MassSite, f: Frame) {
  for (const d of k.doors) if (d.wall.e === f.e) casing(k, f.e, d.s, d.ground + d.rise, d.w, d.h, false);
  for (const l of lights(k, f.e)) {
    const up = l.y > f.base + DECK_Y, s = l.s + 1.7;
    if (s > f.L - 0.8) continue;
    casing(k, f.e, s, up ? f.base + DECK_Y : f.base + 0.03, 0.9, 2.05, true);
  }
}

function path(k: MassSite, f: Frame) {
  const { m } = k, { e } = f, o0 = -0.2, o1 = GALLERY + 0.3, n = k.lod === 0 ? 5 : 1;
  m.paint(WALK);
  const P = (s: number, o: number, dy = 0.06) => at(e, s, ground(k, e, s, o) + dy, o);
  for (let i = 0; i < n; i++) {
    const a = (-PATH * i) / n, b = (-PATH * (i + 1)) / n;
    m.faceTo([P(a, o0), P(b, o0), P(b, o1), P(a, o1)], 0, 1, 0);
    m.faceTo([P(a, o0), P(b, o0), P(b, o0, -0.3), P(a, o0, -0.3)], -e.nx, 0, -e.nz);
    m.faceTo([P(a, o1), P(b, o1), P(b, o1, -0.3), P(a, o1, -0.3)], e.nx, 0, e.nz);
  }
}

const deckParts = (L: number): [number, number, number][] => [[0.1, FOOT, GALLERY], [FOOT, FOOT + RUN, LANE - 0.02], [FOOT + RUN, L - 0.1, GALLERY]];

export default {
  id: 'osm:way/557571031',
  keepCorrections: true,
  arrange(_city, model) {
    const d = model.detail![0], e = west(d.walls);
    if (e) lengthen(d, e);
  },
  draw(k) {
    if (k.index !== 0) return;
    const f = frame(k);
    if (!f) return;
    const { m } = k, { e, L } = f, y = f.base + DECK_Y, head = FOOT + RUN, po = GALLERY - 0.12;
    soffit(k, f);
    if (k.lod === 1) eaves(k);
    m.paint(DECK);
    for (const [a, b, o] of deckParts(L)) m.ebox(e, a, b, y - 0.22, y, 0, o);
    if (k.lod === 0) {
      m.paint(GRAY);
      m.ebox(e, 0.08, FOOT, y - 0.26, y + 0.01, GALLERY - 0.02, GALLERY + 0.02);
      m.ebox(e, head, L - 0.08, y - 0.26, y + 0.01, GALLERY - 0.02, GALLERY + 0.02);
      for (const s of [0.1, L - 0.1]) m.ebox(e, s - 0.02, s + 0.02, y - 0.26, y + 0.01, 0, GALLERY);
    }
    rail(k, e, [0.2, po], [FOOT, po], y);
    rail(k, e, [head, po], [L - 0.2, po], y);
    rail(k, e, [FOOT, LANE - 0.06], [head - 0.5, LANE - 0.06], y);
    rail(k, e, [FOOT, LANE - 0.06], [FOOT, po], y);
    rail(k, e, [0.2, 0], [0.2, po], y);
    rail(k, e, [L - 0.2, 0], [L - 0.2, po], y);
    m.paint(GRAY);
    const top = f.roof(po) - THICK;
    f.posts.forEach((s, i) => { const h = postW(i) / 2; m.ebox(e, s - h, s + h, ground(k, e, s, po) - 0.3, top + 0.05, po - h, po + h, 3); });
    m.ebox(e, 0, L, top - 0.22, top + 0.05, po - 0.07, po + 0.07);
    if (k.lod === 0) {
      m.paint(WELL);
      for (const s of f.posts) { const g = ground(k, e, s, po); m.ebox(e, s - 0.17, s + 0.17, g - 0.3, g + 0.2, po - 0.17, po + 0.17, 1); }
      m.paint(LAMP);
      for (let i = 0; i < f.posts.length - 1; i += 2) {
        const s = (f.posts[i] + f.posts[i + 1]) / 2, c = f.roof(1.1) - THICK;
        m.ebox(e, s - 0.13, s + 0.13, c - 0.12, c + 0.05, 0.97, 1.23, 2);
      }
      sills(k);
      number(m, e, f.posts[0] - NUMBER_POST / 2 - 0.008, po, f.base + 2.35);
    }
    if (k.lod < 2) {
      m.paint(WALK).ebox(e, 0, L, f.base - 0.6, f.base + 0.03, 0, GALLERY + 0.3, 1);
      path(k, f);
      plinth(k, f);
      doors(k, f);
    }
    stair(k, f);
  },
  collide(k) {
    if (k.index !== 0) return;
    const f = frame(k);
    if (!f) return;
    const { m } = k, { e, L } = f, y = f.base + DECK_Y, po = GALLERY - 0.12, head = FOOT + RUN;
    f.posts.forEach((s, i) => { const h = postW(i) / 2; m.ebox(e, s - h, s + h, f.base - 0.5, y, po - h, po + h, 3); });
    for (const [a, b, o] of deckParts(L)) m.ebox(e, a, b, y - 0.22, y, 0, o);
    const guard = (s0: number, s1: number, o0: number, o1: number) => m.ebox(e, s0, s1, y, y + 1.05, o0, o1, 1);
    guard(0.2, FOOT, po - 0.04, po + 0.04);
    guard(head, L - 0.2, po - 0.04, po + 0.04);
    guard(FOOT, head - 0.5, LANE - 0.1, LANE - 0.02);
    guard(FOOT - 0.04, FOOT + 0.04, LANE - 0.06, po);
    guard(0.16, 0.24, 0, po);
    guard(L - 0.24, L - 0.16, 0, po);
    const y0 = ground(k, e, FOOT, 1.7);
    m.faceTo([at(e, FOOT, y0, LANE), at(e, head, y, LANE), at(e, head, y, OUTER), at(e, FOOT, y0, OUTER)], 0, 1, 0);
    for (const [o, d] of [[LANE, -1], [OUTER, 1]]) m.faceTo([at(e, FOOT, y0 - 0.5, o), at(e, head, y0 - 0.5, o), at(e, head, y, o), at(e, FOOT, y0, o)], e.nx * d, 0, e.nz * d);
  },
} satisfies Site;
