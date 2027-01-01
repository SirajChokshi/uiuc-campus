
import { MODE, SURF, at, mixc, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const SKIN = 0xbcc5c8, LOW = 0x85918c, CROP = 0x6c7f68, BENCH = 0x747872;
const BOW = 1.45, BAY = 1.25, CURB_H = 0.4, OUT = 0.05;
const RIB: Surf = { s: SURF.plain, c: 0x9aa2a4 };
const FRAME: Surf = { s: SURF.metal, c: 0xc6cacb };
const RAIL: Surf = { s: SURF.metal, c: 0xc2c6c7 };
const CURB: Surf = { s: SURF.concrete, c: 0x8f8c84 };
const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

const lift = (t: number) => 1 - Math.pow(1 - t, BOW);

function quad(k: MassSite, p: P3[], n: P3[], c: number[], uv: [number, number][]) {
  const m = k.m, [a, b, d] = p;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const flip = (uy * vz - uz * vy) * n[0][0] + (uz * vx - ux * vz) * n[0][1] + (ux * vy - uy * vx) * n[0][2] < 0;
  m.paint({ s: SURF.plain, c: c[0] });
  const i = p.map((q, j) => { m.col = c[j]; return m.v(q[0], q[1], q[2], n[j][0], n[j][1], n[j][2], uv[j][0], uv[j][1]); });
  if (flip) m.q(i[0], i[3], i[2], i[1]); else m.q(i[0], i[1], i[2], i[3]);
}

function dropLamp(k: MassSite, d: Door) {
  if (k.lod) return;
  const m = k.m, f = m.f, e = d.wall.e, s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8, [cx, , cz] = at(e, s, 0, 0.12);
  for (let i = m.ni - 3; i >= 0; i -= 3) {
    const q = m.idx[i] * 10;
    if (Math.abs(f[q] - cx) > 0.4 || Math.abs(f[q + 2] - cz) > 0.4 || f[q + 1] < y - 0.05 || f[q + 1] > y + 0.4) continue;
    const sf = m.c[m.idx[i] * 4 + 3];
    if (sf === SURF.lamp || sf === SURF.metal) m.idx[i + 1] = m.idx[i + 2] = m.idx[i];
  }
}

const lean = (n: P3, tx: number, tz: number, a: number): P3 => { const x = n[0] + tx * a, z = n[2] + tz * a, l = Math.hypot(x, n[1], z); return [x / l, n[1] / l, z / l]; };

function doorway(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, a = d.s - d.w / 2, b = d.s + d.w / 2, y = d.ground + d.rise, h = y + d.h;
  const G = (s: number, o: number): P3 => { const p = at(e, s, 0, o); return [p[0], k.groundY(p[0], p[2]) + 0.05, p[2]]; };
  m.paint(CURB).faceTo([G(a - 0.4, 0), G(b + 0.4, 0), G(b + 0.4, 1.8), G(a - 0.4, 1.8)], 0, 1, 0);
  if (k.lod) return;
  m.paint(FRAME);
  m.relief(e, a - 0.1, a + 0.06, y - 0.1, h, 0.2, true); m.relief(e, b - 0.06, b + 0.1, y - 0.1, h, 0.2, true);
  m.relief(e, a - 0.1, b + 0.1, h - 0.06, h + 0.1, 0.2);
  m.relief(e, a, b, y, y + 0.3, 0.19, true);
  m.relief(e, a, b, y + 1.0, y + 1.08, 0.19);
}

function fans(k: MassSite, e: Edge, y0: number, out: number) {
  const m = k.m, r = 0.6, y = y0 + 1.55;
  for (const c of [e.len * 0.3, e.len * 0.7]) {
    if (k.lod) { m.paint({ s: SURF.plain, c: 0x6d7273 }).wall(e, c - r, c + r, y - r, y + r, 0, 0, out + 0.05); continue; }
    m.paint(FRAME).relief(e, c - r - 0.07, c + r + 0.07, y - r - 0.07, y + r + 0.07, 0.12);
    m.paint({ s: SURF.louver, c: 0x6a6f70 }).wall(e, c - r, c + r, y - r, y + r, 0, 0, 0.13);
  }
}

function shell(k: MassSite, solid: boolean) {
  const m = k.m, lod = solid ? 2 : k.lod, y0 = k.mass.y0, H = k.mass.y1 - y0, R = k.detail.roof, rise = R.top - R.eave;
  const es = k.detail.walls.map((w) => w.e);
  const A = es.find((e) => e.nx > 0.7), B = es.find((e) => e.nx < -0.7);
  if (!A || !B) return;
  const seg = lod === 0 ? 5 : lod === 1 ? 3 : 2, out = lod ? 0.06 : OUT;

  const roof = (u: number, v: number, up = 0): P3 => {
    const ax = A.a[0] + (A.b[0] - A.a[0]) * u, az = A.a[1] + (A.b[1] - A.a[1]) * u;
    const bx = B.b[0] + (B.a[0] - B.b[0]) * u, bz = B.b[1] + (B.a[1] - B.b[1]) * u;
    const t = 1 - Math.abs(2 * u - 1), side = (u - 0.5) * 2 * up;
    return [ax + (bx - ax) * v + (A.tx * side), y0 + H + rise * lift(t) + up, az + (bz - az) * v + (A.tz * side)];
  };
  const norm = (u: number, s: number): P3 => {
    const t = Math.min(0.999, 1 - Math.abs(2 * u - 1)), slope = (rise * BOW * Math.pow(1 - t, BOW - 1)) / (A.len / 2), l = Math.hypot(1, slope);
    return [(A.tx * s * slope) / l, 1 / l, (A.tz * s * slope) / l];
  };
  const us: number[] = [];
  for (let i = 0; i <= 2 * seg; i++) us.push(i / (2 * seg));
  const L = Math.hypot(A.a[0] - B.b[0], A.a[1] - B.b[1]), bays = Math.max(2, Math.round(L / BAY));

  if (solid) {
    for (let i = 0; i < 2 * seg; i++) m.faceTo([roof(us[i], 0), roof(us[i + 1], 0), roof(us[i + 1], 1), roof(us[i], 1)], 0, 1, 0);
    for (const [e, v] of [[A, 0], [B, 1]] as [Edge, number][]) m.faceTo(us.map((u) => roof(u, v)), e.nx, 0, e.nz);
    return;
  }

  const cols = lod === 0 ? bays : 1, half = 1, lx = (B.b[0] - A.a[0]) / L, lz = (B.b[1] - A.a[1]) / L;
  for (let j = 0; j < cols * half; j++) {
    const v0 = j / (cols * half), v1 = (j + 1) / (cols * half), bay = Math.floor(j / half), tone = lod ? 1 : 0.96 + 0.07 * rnd(bay + L);
    const l0 = lod ? 0 : -0.12, l1 = lod ? 0 : 0.12;
    for (let i = 0; i < 2 * seg; i++) {
      const s = i < seg ? -1 : 1, u0 = us[i], u1 = us[i + 1], n0 = norm(u0, s), n1 = norm(u1, s);
      const c = (u: number, l: number) => shade(mixc(SKIN, LOW, 0.7 * Math.abs(2 * u - 1) ** 1.5), tone * (l > 0 ? 1.02 : 0.97));
      quad(k, [roof(u0, v0), roof(u0, v1), roof(u1, v1), roof(u1, v0)], [lean(n0, lx, lz, l0), lean(n0, lx, lz, l1), lean(n1, lx, lz, l1), lean(n1, lx, lz, l0)],
        [c(u0, l0), c(u0, l1), c(u1, l1), c(u1, l0)], [[v0 * L, u0 * 10], [v1 * L, u0 * 10], [v1 * L, u1 * 10], [v0 * L, u1 * 10]]);
    }
  }
  if (lod < 2) {
    m.paint(RIB);
    const w = (lod ? 0.06 : 0.03) / L;
    for (let j = 0; j <= bays; j += lod ? 2 : 1) {
      const v = j / bays;
      for (let i = 0; i < 2 * seg; i++) m.faceTo([roof(us[i], v - w, 0.025), roof(us[i], v + w, 0.025), roof(us[i + 1], v + w, 0.025), roof(us[i + 1], v - w, 0.025)], 0, 1, 0);
    }
    if (!lod) for (const u of [0.25, 0.5, 0.75]) m.faceTo([roof(u - 0.004, 0, 0.02), roof(u + 0.004, 0, 0.02), roof(u + 0.004, 1, 0.02), roof(u - 0.004, 1, 0.02)], 0, 1, 0);
  }

  for (const w of k.detail.walls) {
    const e = w.e, end = e === A || e === B, n: P3 = [e.nx, 0, e.nz];
    const posts = end ? Math.round(e.len / BAY) : bays, pw = e.len / posts;
    const top = (s: number) => (end ? H + rise * lift(1 - Math.abs((2 * s) / e.len - 1)) : H);
    const d = k.doors.find((q) => q.wall === w);
    const gap = d ? [d.s - d.w / 2 - 0.1, d.s + d.w / 2 + 0.1, d.ground + d.rise + d.h + 0.1 - y0] : null;
    const runs: [number, number][] = gap ? [[0, gap[0]], [gap[1], e.len]] : [[0, e.len]];
    const P = (s: number, y: number, o = out) => at(e, s, y0 + y, o);
    const seed = Math.round(e.a[0] * 3 + e.a[1] * 7);
    const crop = (s: number) => 1.35 + 0.3 * rnd(Math.round(s * 1.7) + seed) + 0.1 * Math.sin(s * 0.9 + seed);
    const col = (s: number, y: number) => {
      const tone = lod ? 1 : 0.97 + 0.05 * rnd(Math.round(s * 3) + seed);
      if (lod) return mixc(mixc(LOW, CROP, 0.5), SKIN, Math.max(0, Math.min(1, (y - CURB_H) / (H - CURB_H))));
      const c = crop(s);
      if (y <= 0.81) return shade(mixc(LOW, BENCH, 0.8), tone * 0.95);
      if (y <= 0.96) return shade(mixc(LOW, CROP, 0.6), tone * 0.95);
      if (y <= c + 0.01) return shade(mixc(LOW, CROP, 0.45 + 0.25 * rnd(Math.round(s * 2.3) + seed)), tone);
      return shade(mixc(LOW, SKIN, Math.max(0, Math.min(1, (y - 1.5) / (H + 0.6 - 1.5)))), tone);
    };
    const panel = (a: number, b: number, la: number, lb: number, ha: number, hb: number) => {
      if (b - a < 0.01 || Math.max(ha - la, hb - lb) < 0.01) return;
      quad(k, [P(a, la), P(b, lb), P(b, hb), P(a, ha)], [n, n, n, n], [col(a, la), col(b, lb), col(b, hb), col(a, ha)], [[a, la], [b, lb], [b, hb], [a, ha]]);
    };
    const cnt = lod === 0 ? posts : end ? 2 * seg : 1;
    let cuts = Array.from({ length: cnt + 1 }, (_, i) => (i * e.len) / cnt);
    if (!lod && end) cuts = [...new Set([...cuts, ...Array.from({ length: 2 * seg }, (_, i) => (i * e.len) / (2 * seg))])].sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 0.05 || i === l.length - 1);
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i], b = cuts[i + 1];
      for (const [r0, r1] of runs) {
        const p = Math.max(a, r0), q = Math.min(b, r1);
        if (q <= p) continue;
        if (lod) { panel(p, q, CURB_H, CURB_H, top(p), top(q)); continue; }
        const ca = crop(p), cb = crop(q);
        panel(p, q, CURB_H - 0.05, CURB_H - 0.05, 0.8, 0.8);
        panel(p, q, 0.8, 0.8, 0.95, 0.95);
        panel(p, q, 0.95, 0.95, ca, cb);
        panel(p, q, ca, cb, 2.25, 2.25);
        panel(p, q, 2.25, 2.25, top(p), top(q));
      }
      if (gap) { const p = Math.max(a, gap[0]), q = Math.min(b, gap[1]); if (q > p) panel(p, q, gap[2], gap[2], top(p), top(q)); }
    }
    m.paint(CURB);
    for (const [a, b] of runs) {
      const a2 = a ? a : -0.1, b2 = b < e.len ? b : e.len + 0.1;
      if (lod) m.wall(e, a, b, y0 - 1, y0 + CURB_H, a, 0, out + 0.05);
      else m.relief(e, a2, b2, y0 - 1, y0 + CURB_H, 0.1, true);
    }
    if (lod === 2) continue;
    m.paint(RAIL);
    if (!end) { if (lod) m.wall(e, 0, e.len, y0 + H - 0.08, y0 + H + 0.03, 0, 0, out + 0.04); else m.relief(e, 0, e.len, y0 + H - 0.07, y0 + H + 0.03, 0.09, true); }
    else if (!lod) m.relief(e, 0, e.len, y0 + H - 0.04, y0 + H + 0.04, 0.07, true);
    m.paint(RIB);
    for (let i = 0; i <= posts; i += lod ? 2 : 1) {
      const s = (i * e.len) / posts, t = lod ? 0.06 : 0.03, inGap = gap && s > gap[0] - 0.05 && s < gap[1] + 0.05;
      m.wall(e, s - t, s + t, y0 + (inGap ? gap![2] : CURB_H), y0 + top(s), 0, 0, out + 0.025);
    }
    if (d) { dropLamp(k, d); doorway(k, d); }
    else if (e === B) fans(k, e, y0, out);
  }
}

export default {
  id: 'osm:way/1361775857',
  style(st) {
    st.feat = new Set(['no_clutter', 'no_sign', 'no_cornice']);
    st.wall = { s: SURF.plain, c: LOW };
    st.roof = { s: SURF.plain, c: SKIN };
    st.trim = { s: SURF.metal, c: 0xc4c8c9 };
    st.win = { ...st.win, mode: MODE.none };
    st.exact = true; st.plinthH = 0; st.cornice = 0; st.bands = false; st.overhang = 0;
  },
  arrange(_c, model) {
    for (const d of model.detail!) {
      d.elements = [];
      d.roof = { ...d.roof, faces: [], walls: [], flat: [], ridges: [], eaves: [], glazing: undefined };
    }
  },
  draw(k) { if (k.index === 0) shell(k, false); },
  collide(k) { if (k.index === 0) shell(k, true); },
} satisfies Site;
