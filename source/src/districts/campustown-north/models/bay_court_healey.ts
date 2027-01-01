import { M, mat, rect, tint, type Kit, type P2 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { condensers, farGrid, frame, glass, glassDoors, lite, SIDES } from './_shared.ts';

const brick = mat('brick', 0x9a5542);
const tan = mat('plain', 0xd8cbb2, { r: 0.85 });
const stone = mat('plain', 0xcfd0cc, { r: 0.8 });
const green = mat('plain', 0x35604d, { r: 0.5, m: 0.2 });
const rail = mat('plain', 0x4b6b5c, { r: 0.6, m: 0.2 });
const deck = mat('concrete', 0x45464a);

const FH = 2.95, H = 11.9, CORE = 1.8, CX = -504.9, CZ = -475.35;

const facet = (k: Kit, a: P2, b: P2, fn: (w: number) => void) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], w = Math.hypot(dx, dz);
  k.face((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -dz / w, dx / w, () => fn(w));
};

function oriel(k: Kit, c: number, w: number, o: number, y0: number, y1: number) {
  const cut = Math.min(0.9, w * 0.22), pts: P2[] = [[c - w / 2, -0.1], [c - w / 2 + cut, o], [c + w / 2 - cut, o], [c + w / 2, -0.1]];
  k.prism(tan, pts, y0, y1, deck, k.mid);
  return pts;
}

function railing(k: Kit, a: number, b: number, y: number, z: number) {
  if (k.hi) {
    for (let x = a; x < b - 0.05; x += 0.25) k.panel(green, x, y, x + 0.08, y + 1.0, z);
    k.box(green, a, y + 1.0, z - 0.08, b, y + 1.08, z + 0.04, 'ew');
    k.panel(green, a, y, b, y + 0.12, z);
  } else k.panel(rail, a, y, b, y + 1.05, z);
}

function loggia(k: Kit, a: number, b: number) {
  const c = (a + b) / 2, w = b - a;
  k.panel(tan, a, -3, b, H, -CORE);
  k.box(green, a, H - 0.5, -CORE, b, H + 0.3, 0.15, 'new');
  if (k.lo) { k.panel(rail, a, 0.3, b, 10.5, -CORE + 0.1); return; }
  for (let f = 0; f < 4; f++) {
    const y = 0.2 + f * FH;
    if (f > 0) { k.box(tint(tan, 0.95), a, y - 0.25, -CORE, b, y, 0.05, 'new'); k.panel(green, a, y - 0.25, b, y, 0.08); railing(k, a, b, y, -0.02); }
    const n = w > 5.5 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const m = a + (w * (i + 0.5)) / n, u = w / n;
      lite(k, m - u * 0.15, y + 0.9, Math.min(1.7, u * 0.4), 1.3, { cols: 2, frame: green, z: -CORE });
      if (f === 0 || k.hi) glassDoors(k, m + u * 0.25, y, 0.95, 2.2, green, -CORE);
    }
  }
}

function stoop(k: Kit, c: number) {
  const a = c - 1.4, b = c + 1.4, y = 0.3, land = 1.2, run = 0.34, low = -1.5;
  const under = (z: number) => (k.terrain(a, z) + k.terrain(c, z) + k.terrain(b, z)) / 3;
  let g = under(land), n = 1;
  for (let i = 0; i < 3; i++) { n = Math.max(1, Math.ceil((y - g) / 0.18)); g = under(land + (n - 1) * run + 0.05); }
  g = Math.min(g, y - 0.1); n = Math.max(1, Math.ceil((y - g) / 0.18));
  const r = (y - g) / n, end = land + (n - 1) * run, toe = end + run;
  k.solid(a, low, -1, b, y, land);
  k.ramp(a, b, land, toe, y, g);
  for (const x of [a, b]) k.solidQuad([x, low, land], [x, low, toe], [x, g, toe], [x, y, land]);
  if (k.lo) return;
  k.quad(M.concrete, [a, y, 0], [b, y, 0], [b, y, -1], [a, y, -1]);
  k.box(M.concrete, a, low, 0, b, y, land, 'bn');
  for (let i = 1; i < n; i++) k.box(M.concrete, a, low, land + (i - 1) * run, b, y - i * r, land + i * run, 'bn');
  if (!k.hi || n < 3) return;
  for (const x of [a + 0.12, b - 0.12]) {
    const z0 = 0.4, z1 = end - 0.12, y1 = y - (n - 1) * r;
    k.beam(M.iron, [x, y + 0.9, z0], [x, y + 0.9, land], 0.05);
    k.beam(M.iron, [x, y + 0.9, land], [x, y1 + 0.9, z1], 0.05);
    k.beam(M.iron, [x, y, z0], [x, y + 0.9, z0], 0.05);
    k.beam(M.iron, [x, y1, z1], [x, y1 + 0.9, z1], 0.05);
  }
}

function centre(k: Kit, c: number, w: number, door: boolean) {
  const top = 13.7, a = c - w / 2, b = c + w / 2;
  k.box(brick, a, -3, -3, b, top, 0.5, 'b', deck);
  k.box(stone, a - 0.1, top - 0.1, -3.1, b + 0.1, top + 0.2, 0.6, '', deck);
  k.at(0, 0, 0.5, 0, () => {
    const ow = w - 2.6, y0 = 3.2, y1 = 9.4;
    const pts = oriel(k, c, ow, 1.1, y0, y1);
    if (k.mid) k.box(stone, c - ow / 2 - 0.2, y0, 0, c + ow / 2 + 0.2, 12.2, 0.12, 'nb');
    facet(k, pts[1], pts[2], (q) => {
      for (let f = 0; f < 2; f++) lite(k, 0, y0 + 0.9 + f * FH, q - 0.7, 1.5, { cols: 3, frame: green });
      if (k.mid) railing(k, -q / 2, q / 2, y1, -0.02);
    });
    if (k.mid) for (const i of [0, 2]) facet(k, pts[i], pts[i + 1], (q) => { for (let f = 0; f < 2; f++) lite(k, 0, y0 + 0.9 + f * FH, q - 0.5, 1.5, { cols: 1, frame: green }); });
    if (k.mid) k.panel(tint(brick, 0.75), c - ow / 2 + 0.3, y1, c + ow / 2 - 0.3, 11.8, 0.15);
    lite(k, c, y1 + 1.0, ow - 1.4, 1.2, { cols: 4, frame: green, z: 0.16 });
    if (k.mid) k.poly(stone, [[c - 0.15, 11.7, 0.3], [c + 0.15, 11.7, 0.3], [c + 0.45, 13.5, 0.1], [c - 0.45, 13.5, 0.1]]);
    if (door) { k.panel(stone, c - 1.2, 0.2, c + 1.2, 2.9, 0.03); glassDoors(k, c, 0.3, 1.8, 2.4, green); stoop(k, c); if (k.mid) k.light([c, 3, 1.5]); }
    else for (const s of w > 9 ? [-2.2, 2.2] : [0]) { if (k.mid) k.panel(stone, c + s - 0.85, 0.95, c + s + 0.85, 2.75, 0.03); lite(k, c + s, 1.1, 1.3, 1.5, { cols: 2, frame: green }); }
  });
}

function pavilion(k: Kit, a: number, b: number, openL: boolean, openR: boolean) {
  const top = 12.9, skip = 'b' + (openL ? 'w' : '') + (openR ? 'e' : ''), l = a + (openL ? 3 : 0), r = b - (openR ? 3 : 0);
  k.box(brick, l, -3, -3, r, top, 0, skip, deck);
  k.box(stone, l - (openL ? 0 : 0.1), top - 0.1, -3, r + (openR ? 0 : 0.1), top + 0.15, 0.1, (openL ? 'w' : '') + (openR ? 'e' : ''), deck);
  const w = b - a, n = 2, step = w / n;
  for (let i = 0; i < n; i++) {
    const c = a + step * (i + 0.5), ow = Math.min(3.4, step - 1.8);
    lite(k, c, 10.0, 1.3, 1.4, { cols: 2, frame: green });
    if (k.hi) k.extrude(stone, [[c - 0.12, 11.4], [c + 0.12, 11.4], [c + 0.2, 11.8], [c - 0.2, 11.8]], 0, 0.08);
    lite(k, c, 1.0, 1.6, 1.5, { cols: 2, frame: green });
    const pts = oriel(k, c, ow, 0.9, 3.1, 9.2);
    if (k.mid) { const cap: P2[] = [[c - ow / 2 - 0.2, -0.1], [pts[1][0] - 0.1, 1.15], [pts[2][0] + 0.1, 1.15], [c + ow / 2 + 0.2, -0.1]]; k.prism(green, cap, 9.2, 9.5, green, true); }
    for (let f = 0; f < 2; f++) {
      facet(k, pts[1], pts[2], (q) => lite(k, 0, 4.0 + f * FH, q - 0.5, 1.5, { cols: 2, frame: green }));
      if (k.mid) for (const j of [0, 2]) facet(k, pts[j], pts[j + 1], (q) => lite(k, 0, 4.0 + f * FH, q - 0.45, 1.5, { cols: 1, frame: green }));
    }
  }
}

export default {
  key: 'campustown_north_bay_court',
  name: '408 East Healey Street',
  ids: ['osm:relation/12353049'],
  match: /(?!)/,
  ref: [-526.9, -495.8, -482.9, -454.9],
  height: H,
  ownCollision: true,
  doors: [{ at: [-504.8, -455], main: true }],
  view: [-0.5, 1],
  build(k, s) {
    for (const d of s.doors) d.done = true;
    const F = frame(k, CX, CZ, 43.8, 40.6, 0.007);
    F.run(() => {
      const court = rect(-8.9, -7.2, 8.8, 6.9);
      k.solidPrism([rect(F.x0, F.z0, F.x1, F.z1), court], -3, H);
      const core = [rect(F.x0 + CORE, F.z0 + CORE, F.x1 - CORE, F.z1 - CORE), court];
      k.cap(deck, core, H);
      for (const side of SIDES) {
        const e = F.side(side), L = e.len, long = side === 'N' || side === 'S';
        const cm = long ? 11 : 8, lg = 6, cg = (L - cm - 2 * lg) / 2, c = L / 2;
        k.on(e, () => {
          if (k.lo) {
            k.panel(brick, 0, -3, L, 12.8, 0);
            k.panel(stone, -0.01, 12.7, L, 13, 0.05);
            farGrid(k, 1, 3, L - 1, 9.2, Math.round(L / 4), 2);
            for (const q of [-1, 1]) { const m = c + q * (cm / 2 + lg / 2); k.panel(rail, m - lg / 2, 0.5, m + lg / 2, 11.5, 0.15); }
            k.box(brick, c - cm / 2, 0, 0, c + cm / 2, 13.8, 0.6, 'bn', deck);
            k.panel(tan, c - cm / 2 + 1.3, 3.2, c + cm / 2 - 1.3, 9.4, 0.7); k.panel(glass, c - cm / 2 + 2.3, 4, c + cm / 2 - 2.3, 8.5, 0.8);
            if (side === 'S') k.at(0, 0, 0.5, 0, () => stoop(k, c));
            return;
          }
          pavilion(k, 0, cg, !long, false); pavilion(k, L - cg, L, false, !long);
          loggia(k, cg, c - cm / 2); loggia(k, c + cm / 2, L - cg);
          centre(k, c, cm, side === 'S');
        });
      }
      if (k.lo) k.cap(deck, [rect(F.x0, F.z0, F.x1, F.z1), court], 12.8);
      const C = [F.edge(-8.9, -7.2, 8.8, -7.2), F.edge(8.8, -7.2, 8.8, 6.9), F.edge(8.8, 6.9, -8.9, 6.9), F.edge(-8.9, 6.9, -8.9, -7.2)];
      for (const e of C) {
        k.wall(tan, e, -3, H + 0.4);
        k.on(e, () => {
          k.panel(green, 0, H - 0.4, e.len, H + 0.4, 0.05);
          if (k.lo) return;
          for (let f = 0; f < 4; f++) {
            const y = 0.2 + f * FH;
            for (let x = 2.2; x < e.len - 1.5; x += 3.4) lite(k, x, y + 0.8, 1.6, 1.4, { cols: 2, frame: green });
            if (f) { k.panel(green, 0, y - 0.2, e.len, y + 0.05, 0.15); railing(k, 0, e.len, y, 0.6); }
          }
        });
      }
      for (const z of [-13.5, 13.2]) for (const x of [-14, -5, 5, 14]) condensers(k, x, H, z, 4);
      for (const x of [-15, 15]) for (const z of [-5, 4]) condensers(k, x, H, z, 5, 'z');
    });
  },
} satisfies Model;
