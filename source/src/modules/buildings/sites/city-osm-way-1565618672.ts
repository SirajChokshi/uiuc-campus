
import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import { planRoof } from '../roof.ts';

const pl = (c: number): Surf => ({ s: SURF.plain, c });
const BLACK = pl(0x1c1f23), WHITE = pl(0xf4f4f2), SILVER = pl(0xa9adb2), GREY = pl(0x6c7076), COPE = pl(0xcbbb98), STEEL = pl(0x9a9c9e), GUTTER = pl(0x5a5650);

const LIFT = 0.3, THICK = 0.3;
const SW = 4.0, SH = 3.1, FOOT = 3.35, SKIN = 0.05;

type Q = [number, number];

const GLYPH: Record<string, [number, string]> = {
  A: [8, '0,0 4,10 8,0|1.5,3.2 6.5,3.2'], B: [7, '0,0 0,10 5,10 6.5,8.6 6.5,6.6 5,5.2 0,5.2|5,5.2 7,3.8 7,1.4 5.5,0 0,0'],
  C: [7.5, '7.5,7.6 6,10 2,10 0,8 0,2 2,0 6,0 7.5,2.4'], E: [6.5, '6.5,10 0,10 0,0 6.5,0|0,5 5.5,5'], F: [6.5, '6.5,10 0,10 0,0|0,5 5.5,5'],
  G: [7.5, '7.5,8 6,10 2,10 0,8 0,2 2,0 6,0 7.5,1.6 7.5,4.6 4,4.6'], H: [7, '0,0 0,10|7,0 7,10|0,5 7,5'], I: [0, '0,0 0,10'],
  K: [7, '0,0 0,10|7,10 0.5,4.5|2.5,6 7,0'], L: [6, '0,10 0,0 6,0'], M: [9, '0,0 0,10 4.5,2 9,10 9,0'], N: [7, '0,0 0,10 7,0 7,10'],
  O: [7.5, '2,0 0,2 0,8 2,10 5.5,10 7.5,8 7.5,2 5.5,0 2,0'], P: [7, '0,0 0,10 5.5,10 7,8.5 7,6 5.5,4.5 0,4.5'],
  R: [7, '0,0 0,10 5.5,10 7,8.5 7,6.2 5.5,4.8 0,4.8|4,4.8 7,0'], S: [7, '7,8.4 5.6,10 1.4,10 0,8.6 0,6.6 1.4,5.3 5.6,4.7 7,3.4 7,1.4 5.6,0 1.4,0 0,1.6'],
  T: [7, '0,10 7,10|3.5,10 3.5,0'], U: [7, '0,10 0,1.6 1.6,0 5.4,0 7,1.6 7,10'], Y: [7.5, '0,10 3.75,5 7.5,10|3.75,5 3.75,0'], '-': [4, '0,4.5 4,4.5'],
};

function sign(k: MassSite, e: Edge) {
  const m = k.m, c = e.len / 2, y = k.model.base + FOOT, o = SKIN + 0.07;
  if (k.lod) m.paint(BLACK).wall(e, c - SW / 2, c + SW / 2, y, y + SH, 0, 0, o);
  else m.paint(BLACK).ebox(e, c - SW / 2, c + SW / 2, y, y + SH, 0, o);
  if (k.lod === 2) return;
  const P = (u: number, v: number, d = 0.012): P3 => at(e, c + (u - 0.5) * SW, y + v * SH, o + d * 1.6);
  const quad = (u0: number, v0: number, u1: number, v1: number, d?: number) => m.faceTo([P(u0, v0, d), P(u1, v0, d), P(u1, v1, d), P(u0, v1, d)], e.nx, 0, e.nz);
  const band = (f: Surf, pts: [number, number, number][], d = 0.012) => {
    m.paint(f);
    for (let i = 0; i + 1 < pts.length; i++) { const [a, l0, h0] = pts[i], [b, l1, h1] = pts[i + 1]; m.faceTo([P(a, l0, d), P(b, l1, d), P(b, h1, d), P(a, h1, d)], e.nx, 0, e.nz); }
  };
  if (k.lod) { m.paint(WHITE); quad(0.08, 0.6, 0.92, 0.67); quad(0.06, 0.47, 0.94, 0.5); quad(0.3, 0.72, 0.85, 0.75); return; }

  const arc = (u0: number, u1: number, f: (t: number) => Q, n = 32): [number, number, number][] => Array.from({ length: n + 1 }, (_, i) => [u0 + ((u1 - u0) * i) / n, ...f(i / n)]);
  const bell = (t: number, p = 1) => Math.max(0, Math.sin(Math.PI * Math.pow(t, p)));
  const ease = (t: number) => t * t * (3 - 2 * t);
  band(SILVER, arc(0.1, 0.63, (t) => { const lo = 0.742 + 0.05 * ease(Math.max(0, (t - 0.55) / 0.45)); return [lo, Math.max(lo + 0.001, 0.744 + 0.1 * bell(t, 1.5) ** 0.8 + 0.045 * t * t)]; }));
  band(BLACK, arc(0.27, 0.6, (t) => { const mid = 0.768 + 0.03 * t, h = 0.03 * bell(t, 0.6) ** 0.7 + 0.001; return [mid - h * 0.8, mid + h * 1.2]; }), 0.02);
  band(SILVER, arc(0.08, 0.27, (t) => { const mid = 0.7 + 0.03 * Math.sqrt(t), h = 0.011 * bell(t, 0.7) + 0.001; return [mid - h, mid + h]; }, 16));
  band(WHITE, arc(0.28, 0.91, (t) => { const mid = 0.718 + 0.062 * ease(Math.min(1, t / 0.7)) - 0.012 * ease(Math.max(0, (t - 0.75) / 0.25)), h = 0.024 * bell(t, 1.8) ** 0.8 + 0.001; return [mid - h, mid + h]; }, 40), 0.026);
  m.paint(WHITE);
  const checks = (u0: number, u1: number, v: number) => {
    const n = Math.round(((u1 - u0) * SW) / 0.06), du = (u1 - u0) / n, dv = (du * SW) / SH;
    for (let i = 0; i < n; i++) { const w = v + (i % 2) * dv; quad(u0 + i * du, w, u0 + (i + 1) * du, w + dv); }
  };
  checks(0.04, 0.96, 0.465); checks(0.08, 0.27, 0.535);
  m.faceTo([P(0.27, 0.535), P(0.6, 0.535), P(0.62, 0.565), P(0.29, 0.565)], e.nx, 0, e.nz);

  const word = (t: string, u: number, v: number, w: number, h: number, weight: number, slant: number, turn = 0) => {
    const gap = weight * 1.7, adv = (ch: string) => (ch === ' ' ? 0.35 : GLYPH[ch][0] / 10 + gap);
    const total = [...t].reduce((s, ch) => s + adv(ch), -gap), sx = (w * SW) / total, ca = Math.cos(turn), sa = Math.sin(turn);
    const X = (x: number, yy: number): P3 => { const a = (x - total / 2 + (yy - 0.5) * slant) * sx, b = (yy - 0.5) * h; return at(e, c + (u - 0.5) * SW + a * ca - b * sa, y + v * SH + a * sa + b * ca, o + 0.02); };
    let x0 = 0;
    const r = weight / 2;
    for (const ch of t) {
      if (ch !== ' ') for (const run of GLYPH[ch][1].split('|')) {
        const pts = run.split(' ').map((p) => p.split(',').map(Number));
        for (let i = 0; i + 1 < pts.length; i++) {
          const [ax, ay] = pts[i].map((q) => q / 10), [bx, by] = pts[i + 1].map((q) => q / 10), l = Math.hypot(bx - ax, by - ay);
          const dx = ((bx - ax) / l) * r, dy = ((by - ay) / l) * r, A = x0 + ax - dx * 0.8, B = ay - dy * 0.8, C = x0 + bx + dx * 0.8, D = by + dy * 0.8;
          m.faceTo([X(A - dy, B + dx * 0.85), X(C - dy, D + dx * 0.85), X(C + dy, D - dx * 0.85), X(A + dy, B - dx * 0.85)], e.nx, 0, e.nz);
        }
      }
      x0 += adv(ch);
    }
  };
  word('CHAMPAIGN-URBANA', 0.5, 0.638, 0.87, 0.23, 0.3, 0.22);
  word('AUTO PARK', 0.785, 0.553, 0.3, 0.11, 0.27, 0.22);
  word('BUY', 0.12, 0.36, 0.1, 0.12, 0.24, 0, 0.2);
  word('FINANCE', 0.5, 0.405, 0.22, 0.12, 0.24, 0);
  word('SELL', 0.87, 0.36, 0.12, 0.12, 0.24, 0, -0.2);
  const dot = (u: number, v: number, r: number) => m.faceTo(Array.from({ length: 8 }, (_, i) => P(u + (Math.cos((i * Math.PI) / 4) * r) / SW, v + (Math.sin((i * Math.PI) / 4) * r) / SH)), e.nx, 0, e.nz);
  m.paint(SILVER); dot(0.215, 0.378, 0.05); dot(0.775, 0.378, 0.05);
  m.paint(WHITE); dot(0.33, 0.398, 0.025); dot(0.67, 0.398, 0.025);
  m.paint(STEEL).ebox(e, c - 0.08, c + 0.08, y + SH + 0.02, y + SH + 0.14, 0, 0.32);

  const bare = { depth: 0.005, layers: 0, markColor: 0xffffff, shadow: 0x101214 };
  const text = (t: string, u: number, v: number, w: number, h: number) =>
    k.signs.push({ text: t, p: P(u, v, 0.03), nx: e.nx, nz: e.nz, w: w * SW, h: h * SH, fg: 0xf4f4f2, bg: BLACK.c, serif: false, lit: false, bare });
  text('(217) 367-5044', 0.5, 0.275, 0.46, 0.085);
  text('www.champaign-urbana-autopark.com', 0.5, 0.15, 0.94, 0.11);
}

function parapet(k: MassSite, e: Edge, pts: P3[]) {
  const m = k.m, wall = k.detail.style.wall;
  const top: Q[] = pts.filter((p) => p[1] > k.mass.y1 + 0.1).map((p): Q => [(p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz, p[1]]).sort((a, b) => a[0] - b[0]);
  if (top.length !== 2) return;
  const y0 = k.mass.y1, line: Q[] = [[0, y0], top[0], top[1], [e.len, y0]];
  const P = (q: Q, up: number, o: number): P3 => at(e, q[0], q[1] + up, o);
  m.paint(wall).faceTo([at(e, 0, k.model.base - 0.1, SKIN), at(e, e.len, k.model.base - 0.1, SKIN), ...[...line].reverse().map((q) => P(q, LIFT, SKIN))], e.nx, 0, e.nz);
  for (let i = 0; i < 3; i++) {
    const a = line[i], b = line[i + 1];
    m.paint(wall);
    m.faceTo([P(a, -0.1, -THICK), P(b, -0.1, -THICK), P(b, LIFT, -THICK), P(a, LIFT, -THICK)], -e.nx, 0, -e.nz);
    m.paint(COPE).faceTo([P(a, LIFT + 0.06, 0.11), P(b, LIFT + 0.06, 0.11), P(b, LIFT + 0.06, -THICK - 0.05), P(a, LIFT + 0.06, -THICK - 0.05)], 0, 1, 0);
    m.faceTo([P(a, LIFT - 0.06, 0.11), P(b, LIFT - 0.06, 0.11), P(b, LIFT + 0.06, 0.11), P(a, LIFT + 0.06, 0.11)], e.nx, 0, e.nz);
    if (k.lod) continue;
    m.faceTo([P(a, LIFT - 0.06, SKIN), P(b, LIFT - 0.06, SKIN), P(b, LIFT - 0.06, 0.11), P(a, LIFT - 0.06, 0.11)], 0, -1, 0);
    m.faceTo([P(a, LIFT - 0.06, -THICK - 0.05), P(b, LIFT - 0.06, -THICK - 0.05), P(b, LIFT + 0.06, -THICK - 0.05), P(a, LIFT + 0.06, -THICK - 0.05)], -e.nx, 0, -e.nz);
  }
  for (const [q, g] of [[line[0], -1], [line[3], 1]] as [Q, number][]) {
    m.paint(wall).faceTo([P(q, -0.1, -THICK), P(q, -0.1, SKIN), P(q, LIFT, SKIN), P(q, LIFT, -THICK)], g * e.tx, 0, g * e.tz);
    m.faceTo([at(e, q[0], k.model.base - 0.1, 0), at(e, q[0], k.model.base - 0.1, SKIN), P(q, -0.1, SKIN), P(q, -0.1, 0)], g * e.tx, 0, g * e.tz);
  }
}

export default {
  id: 'osm:way/1565618672',
  keepCorrections: true,
  arrange(_city, model) {
    const d = model.detail![0], r = model.b.roof;
    if (r?.skirt) {
      d.roof = planRoof(model.masses[0].poly, r, d.roof.eave, 0);
      d.roof.flat = d.roof.flat.map((poly) => poly.map((ring) => { const x0 = Math.min(...ring.map((q) => q[0])); return ring.map(([x, z]): [number, number] => [x < x0 + 0.5 ? x + 0.2 : x, z]); }));
    }
    model.arch = 'strip';
    model.b = { ...model.b, yearBuilt: 2015 };
  },
  draw(k) {
    const m = k.m, R = k.detail.roof, w = k.detail.walls.find((q) => q.e.nx < -0.9);
    if (!w) return;
    const g = R.walls.find((q) => q.e.nx < -0.9);
    if (g && k.lod < 2) parapet(k, w.e, g.pts);
    sign(k, w.e);
    if (k.lod) return;
    const [x, , z] = at(w.e, 5.4, 0, -1.6);
    m.paint(STEEL).cyl(x, R.top - 0.1, z, 0.12, 0.12, 1.0, 8);
    m.cyl(x, R.top + 0.9, z, 0.18, 0.05, 0.12, 8);
    for (const q of k.detail.walls) if (q.e.nz < -0.9) m.paint(GUTTER).relief(q.e, 0, q.e.len, R.eave - 0.04, R.eave + 0.08, 0.14);
  },
} satisfies Site;
