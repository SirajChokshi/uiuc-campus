
import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const END = edgeAB([-1461.3, 1068.5], [-1467.4, 1072.8]);
const NW = edgeAB([-1467.8, 1074.7], [-1475.5, 1080.5]);
const SOUTH = edgeAB([-1478.4, 1106.1], [-1460, 1108.1]);
const KICKS: [number, number][] = [[0.6, 3.9], [4.6, 6.75]];
const PIERS: [number, number][] = [[0, 0.6], [3.9, 4.6], [7.9, 8.25]];
const A0 = 0.05, A1 = 8.47, LOW = 2.95, FASCIA = 0.7, TOP = 4.35, DEEP = 1.3;

const TAUPE: Surf = { s: SURF.stucco, c: 0xb3ab9c };
const POST: Surf = { s: SURF.stucco, c: 0x6b6256 };
const CAP: Surf = { s: SURF.plain, c: 0x3a3a3c };
const COPE: Surf = { s: SURF.plain, c: 0xc9c6c0 };
const STRIPE: Surf = { s: SURF.plain, c: 0xdcd8cf };
const CLOTH: Surf = { s: SURF.plain, c: 0x2f3a52 };
const UNDER: Surf = { s: SURF.plain, c: 0xc8c6c0 };
const BLUE: Surf = { s: SURF.plain, c: 0x2c3e86 };
const ORANGE: Surf = { s: SURF.plain, c: 0xe8541e };
const WHITE: Surf = { s: SURF.plain, c: 0xf1f0ec };
const PAVE: Surf = { s: SURF.concrete, c: 0xb5b1a8 };

type F = (s: number, h: number, o: number) => P3;
const frame = (k: MassSite, e: Edge): F => (s, h, o) => at(e, s, k.model.base + h, o);
const face = (k: MassSite, c: Surf, e: Edge, p: P3[], up = 0, back = 1) => k.m.paint(c).faceTo(p, e.nx * back, up, e.nz * back);
const cheek = (k: MassSite, c: Surf, e: Edge, p: P3[], d: number) => k.m.paint(c).faceTo(p, e.tx * d, 0, e.tz * d);

const piece = (k: MassSite, c: Surf, e: Edge, s0: number, s1: number, h0: number, h1: number, d: number) => {
  const y = k.model.base;
  k.m.paint(c);
  if (k.lod === 0 && d > 0.06) k.m.relief(e, s0, s1, y + h0, y + h1, d);
  else k.m.wall(e, s0, s1, y + h0, y + h1, 0, 0, d);
};

function awning(k: MassSite) {
  const P = frame(k, NW), f = LOW + FASCIA;
  face(k, CLOTH, NW, [P(A0, LOW, DEEP), P(A1, LOW, DEEP), P(A1, f, DEEP), P(A0, f, DEEP)]);
  face(k, CLOTH, NW, [P(A0, f, DEEP), P(A1, f, DEEP), P(A1, TOP, 0), P(A0, TOP, 0)], 1);
  k.m.paint(UNDER).faceTo([P(A0, LOW, 0), P(A1, LOW, 0), P(A1, LOW, DEEP), P(A0, LOW, DEEP)], 0, -1, 0);
  cheek(k, CLOTH, NW, [P(A0, LOW, 0), P(A0, LOW, DEEP), P(A0, f, DEEP), P(A0, TOP, 0)], -1);
  const y = k.model.base, W: P3 = [-1474.57, 0, 1079.8], C: P3 = [-1475.9, 0, 1079.8], O = P(A1, 0, DEEP), I = P(A1, 0, 0);
  const h = (p: P3, v: number): P3 => [p[0], y + v, p[2]];
  const Q: P3 = [C[0], 0, C[2] - DEEP];
  k.m.paint(CLOTH).faceTo([h(O, LOW), h(Q, LOW), h(Q, f), h(O, f)], 0, 0, -1);
  k.m.faceTo([h(O, f), h(Q, f), h(C, TOP), h(I, TOP)], 0, 1, -1);
  k.m.faceTo([h(C, LOW), h(Q, LOW), h(Q, f), h(C, TOP)], -1, 0, 0);
  k.m.paint(UNDER).faceTo([h(I, LOW), h(O, LOW), h(Q, LOW), h(C, LOW), h(W, LOW)], 0, -1, 0);
  if (k.lod === 2) return;
  const c = LOW + FASCIA / 2, o = DEEP + 0.015, a = 1.4, b = 8.2;
  face(k, WHITE, NW, [P(a, c, o), P(a + 0.2, c - 0.24, o), P(b - 0.2, c - 0.24, o), P(b, c, o), P(b - 0.2, c + 0.24, o), P(a + 0.2, c + 0.24, o)]);
  if (k.lod > 0) return;
  face(k, WHITE, NW, [P(0.8, c, o), P(1.0, c - 0.24, o), P(1.2, c, o), P(1.0, c + 0.24, o)]);
  face(k, CLOTH, NW, [P(0.9, c, o + 0.01), P(1.0, c - 0.12, o + 0.01), P(1.1, c, o + 0.01), P(1.0, c + 0.12, o + 0.01)]);
  k.signs.push({ text: 'OFFICIAL FAN STORE OF THE FIGHTING ILLINI', p: P((a + b) / 2, c, o + 0.02), nx: NW.nx, nz: NW.nz, w: 6.3, h: 0.42, fg: BLUE.c, bg: WHITE.c, serif: false, lit: false, font: 'condensed',
    bare: { depth: 0, layers: 1, markColor: BLUE.c, shadow: 0xc8c8c4 } });
}

function crest(k: MassSite) {
  const P = frame(k, END), L = END.len, m = L / 2, y = 5.0, sh = 5.6, pk = 6.1, t = -0.3;
  const prof: [number, number][] = [[0, y], [L, y], [L, sh], [m, pk], [0, sh]];
  face(k, TAUPE, END, prof.map(([s, h]) => P(s, h, 0.06)));
  if (k.lod === 2) return;
  face(k, TAUPE, END, prof.map(([s, h]) => P(s, h, t)), 0, -1);
  for (const [s, d] of [[0, -1], [L, 1]]) cheek(k, TAUPE, END, [P(s, y, 0.06), P(s, y, t), P(s, sh, t), P(s, sh, 0)], d);
  for (const [a, ha, b, hb] of [[0, sh, m, pk], [m, pk, L, sh]]) {
    k.m.paint(COPE).faceTo([P(a, ha, 0.1), P(b, hb, 0.1), P(b, hb, t), P(a, ha, t)], 0, 1, 0);
    face(k, COPE, END, [P(a, ha - 0.12, 0.1), P(b, hb - 0.12, 0.1), P(b, hb, 0.1), P(a, ha, 0.1)]);
  }
}

function logo(k: MassSite) {
  const P = frame(k, END), o = 0.08;
  piece(k, STRIPE, END, 0, END.len, 3.2, 3.85, 0.02);
  const lo: [number, number][] = [[3.75, 2.75], [4.7, 2.95], [5.7, 2.8], [7.0, 2.95]];
  const hi: [number, number][] = [[4.05, 4.15], [4.95, 4.3], [5.9, 4.05], [6.6, 3.95]];
  for (let i = 0; i < 3; i++) face(k, ORANGE, END, [P(...lo[i], o), P(...lo[i + 1], o), P(...hi[i + 1], o), P(...hi[i], o)]);
  if (k.lod > 0) return;
  face(k, BLUE, END, [P(3.55, 2.45, o + 0.01), P(3.67, 2.45, o + 0.01), P(4.1, 4.35, o + 0.01), P(3.98, 4.35, o + 0.01)]);
  const say = (text: string, s: number, h: number, w: number, hh: number, fg: number, bg: number, d: number) =>
    k.signs.push({ text, p: P(s, h, d), nx: END.nx, nz: END.nz, w, h: hh, fg, bg, serif: false, lit: true, font: 'condensed', bare: { depth: 0.08, layers: 4, markColor: fg, shadow: 0x1c2030 } });
  say('GAMEDAY', 2.1, 3.55, 3.3, 1.05, BLUE.c, TAUPE.c, 0.06);
  say('FANSTORE', 2.05, 2.75, 3.0, 0.5, BLUE.c, TAUPE.c, 0.06);
  say('SPIRIT', 5.35, 3.52, 2.3, 0.95, 0xffffff, ORANGE.c, o + 0.03);
}

function walk(k: MassSite) {
  const p = (s: number, o: number): P3 => { const [x, z] = pt2(NW, s, o); return [x, k.groundY(x, z) + 0.05, z]; };
  const out = (s: number) => 3.0 - (s / 9) * 1.0;
  k.m.paint(PAVE);
  for (let i = 0; i < 3; i++) { const a = i * 3, b = a + 3; k.m.faceTo([p(a, 0), p(b, 0), p(b, out(b)), p(a, out(a))], 0, 1, 0); }
}

function frameTower(k: MassSite, e: Edge, s0: number, s1: number) {
  piece(k, POST, e, s0, s0 + 0.45, -0.3, 5.5, 0.18);
  piece(k, POST, e, s1 - 0.45, s1, -0.3, 5.5, 0.18);
  piece(k, POST, e, s0 + 0.45, s1 - 0.45, 3.05, 3.4, 0.14);
}

function front(k: MassSite) {
  for (const [a, b] of PIERS) for (const h of [1.0, 1.8]) piece(k, STRIPE, NW, a, b, h, h + 0.1, 0.03);
  piece(k, STRIPE, NW, 0, 8.25, 4.6, 4.7, 0.03);
  for (const [a, b] of KICKS) {
    piece(k, BLUE, NW, a, b, 0.05, 0.58, 0.04);
    if (k.lod === 0) for (let s = a + 0.5; s < b; s += 1.1) piece(k, ORANGE, NW, s - 0.18, s + 0.18, 0.24, 0.4, 0.05);
  }
  walk(k);
}

export default {
  id: 'osm:way/332097475',
  keepCorrections: true,
  arrange(_city, model) {
    const o = model.doors?.find((d) => d.main);
    if (o?.shade) o.shade = { ...o.shade, s0: o.s - 0.3, s1: o.s + 0.3, y: model.base + LOW + 0.15, depth: 0.4, fascia: 0.1 };
  },
  draw(k) {
    const part = k.mass.part;
    if (part === 0) {
      awning(k);
      crest(k);
      if (k.lod === 2) return;
      logo(k);
      front(k);
      frameTower(k, SOUTH, 0, 3.2);
      return;
    }
    if (k.lod === 2) return;
    for (const { e } of k.detail.walls) {
      if (part === 2 && e.nx < -0.9) frameTower(k, e, 0, e.len);
      if (part === 1 && e.nx < -0.9) {
        piece(k, POST, e, 0, 0.45, 4.6, 5.5, 0.12);
        piece(k, POST, e, e.len - 0.45, e.len, 4.6, 5.5, 0.12);
      }
      if (k.lod === 0) k.m.paint(CAP).relief(e, -0.12, e.len + 0.12, k.mass.y1 - 0.28, k.mass.y1 + 0.02, 0.14);
    }
  },
} satisfies Site;
