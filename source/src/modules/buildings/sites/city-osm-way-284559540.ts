import { SURF, at, type MassSite, type P3, type Site, type Surf } from './_api.ts';


const LEN = 6.9, HALF = 1.75, SPRING = 2.75, RISE = 0.85;
const GREEN: Surf = { s: SURF.plain, c: 0x6d8a4e };
const WHITE: Surf = { s: SURF.plain, c: 0xe4e2d6 };
const UNDER: Surf = { s: SURF.plain, c: 0x8c9a70 };
const IRON: Surf = { s: SURF.plain, c: 0x3b3d3c };
const PAVE: Surf = { s: SURF.concrete, c: 0xa8a49c };
const FRAME: Surf = { s: SURF.plain, c: 0x8c8a84 };

const doorOf = (k: MassSite) => k.doors.find((o) => o.src?.name === 'Residents entrance');
const POSTS = [2.4, 4.6, LEN - 0.15];

function passage(k: MassSite) {
  const o = doorOf(k);
  if (!o) return;
  const m = k.m, e = o.wall.e, c = o.s, y = o.ground + o.rise, spring = y + SPRING, n = k.lod ? 6 : 12;
  const P = (s: number, h: number, out: number) => at(e, c + s, h, out);
  const arc = (t: number, out: number, drop = 0): P3 => P(HALF * t, spring + RISE * Math.sqrt(Math.max(0, 1 - t * t)) - drop, out);

  if (k.lod < 2) {
    m.paint(PAVE);
    const G = (s: number, out: number): P3 => { const q = at(e, s, 0, out); return [q[0], Math.max(k.groundY(q[0], q[2]) + 0.05, out ? -1e4 : y - 0.02), q[2]]; };
    const cuts = [0, 2.4, 4.8, 7.9];
    for (let i = 0; i < 3; i++) m.faceTo([G(0, cuts[i]), G(e.len - 0.1, cuts[i]), G(e.len - 0.1, cuts[i + 1]), G(0, cuts[i + 1])], 0, 1, 0);
  }

  for (let i = 0; i < n; i++) {
    const a = -1 + (2 * i) / n, b = -1 + (2 * (i + 1)) / n, mid = (a + b) / 2;
    const nx = e.tx * mid * 0.8, nz = e.tz * mid * 0.8;
    m.paint(GREEN).faceTo([arc(a, 0), arc(b, 0), arc(b, LEN), arc(a, LEN)], nx, 1, nz);
    m.paint(UNDER).faceTo([arc(a, 0, 0.03), arc(b, 0, 0.03), arc(b, LEN, 0.03), arc(a, LEN, 0.03)], -nx, -1, -nz);
    const A = arc(a, LEN), B = arc(b, LEN), A0: P3 = [A[0], spring - 0.3, A[2]], B0: P3 = [B[0], spring - 0.3, B[2]];
    m.paint(GREEN).faceTo([A0, B0, B, A], e.nx, 0, e.nz);
    m.paint(UNDER).faceTo([A0, B0, B, A].map((q): P3 => [q[0] - e.nx * 0.03, q[1], q[2] - e.nz * 0.03]), -e.nx, 0, -e.nz);
  }
  m.paint(GREEN);
  for (const s of [-HALF, HALF]) {
    const d = Math.sign(s), q = [P(s, spring - 0.3, 0), P(s, spring - 0.3, LEN), P(s, spring, LEN), P(s, spring, 0)];
    m.faceTo(q, e.tx * d, 0, e.tz * d);
    if (k.lod < 2) m.faceTo(q, -e.tx * d, 0, -e.tz * d);
  }
  if (k.lod === 2) return;
  m.paint(WHITE);
  for (let i = 0; i < 12; i++) {
    const t = -1 + (2 * (i + 0.5)) / 12, w = 0.018;
    if (Math.abs(t) > 0.3) m.faceTo([P(HALF * (t - w), spring - 0.3, LEN + 0.02), P(HALF * (t + w), spring - 0.3, LEN + 0.02), arc(t + w, LEN + 0.02), arc(t - w, LEN + 0.02)], e.nx, 0, e.nz);
    if (!k.lod) m.faceTo([arc(t - w, 0, -0.02), arc(t + w, 0, -0.02), arc(t + w, LEN, -0.02), arc(t - w, LEN, -0.02)], e.tx * t, 1, e.tz * t);
  }
  m.paint(IRON);
  for (const out of POSTS) for (const s of [-HALF + 0.06, HALF - 0.06]) m.ebox(e, c + s - 0.04, c + s + 0.04, y - 0.5, spring - 0.25, out - 0.04, out + 0.04, 3);
  const hw = o.w / 2, head = y + o.h;
  m.paint({ s: SURF.glass, c: 0x3c464c });
  m.wall(e, c - hw - 0.6, c - hw, y + 0.3, head, 0, 0, 0.03); m.wall(e, c + hw, c + hw + 0.6, y + 0.3, head, 0, 0, 0.03);
  m.wall(e, c - hw - 0.6, c + hw + 0.6, head, head + 0.4, 0, 0, 0.03);
  m.paint(FRAME);
  for (const s of [c - hw - 0.6, c - hw, c + hw, c + hw + 0.6]) m.ebox(e, s - 0.04, s + 0.04, y, head + 0.4, 0, 0.08, 3);
  for (const h of [head, head + 0.4]) m.ebox(e, c - hw - 0.6, c + hw + 0.6, h - 0.04, h + 0.04, 0, 0.08);
  m.ebox(e, c - hw - 0.6, c - hw, y, y + 0.3, 0, 0.07, 1); m.ebox(e, c + hw, c + hw + 0.6, y, y + 0.3, 0, 0.07, 1);
  if (!k.lod) k.signs.push({ text: '513', p: P(0, spring + 0.12, LEN + 0.05), nx: e.nx, nz: e.nz, w: 0.9, h: 0.5, fg: 0xf2f0e6, bg: 0x6d8a4e, serif: false, lit: false });
}

export default {
  id: 'osm:way/284559540',
  keepCorrections: true,
  draw: passage,
  collide(k) {
    const o = doorOf(k);
    if (!o) return;
    for (const out of POSTS) for (const s of [-HALF + 0.06, HALF - 0.06]) k.m.ebox(o.wall.e, o.s + s - 0.05, o.s + s + 0.05, o.ground - 0.5, o.ground + SPRING, out - 0.05, out + 0.05, 3);
  },
} satisfies Site;
