
import { SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const STEEL: Surf = { s: SURF.plain, c: 0x9a9da2 };
const FRAME: Surf = { s: SURF.plain, c: 0x5f6268 };
const DECK: Surf = { s: SURF.plain, c: 0x5c5f64 };
const LEAF: Surf = { s: SURF.plain, c: 0xa6a9ad };
const VOID: Surf = { s: SURF.plain, c: 0x17181a };
const PAD = 0xa9a59c;
const STOREY = 2.625;

const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
const flat = (k: MassSite, e: Edge, c: Surf, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.paint(c).wall(e, s0, s1, y0, y1, s0, y0, o);
const both = (k: MassSite, q: P3[]) => { k.m.face(q); k.m.face([...q].reverse()); };

function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  if (k.lod === 0) k.m.ebox(e, s0, s1, y0, y1, o0, o1, 3);
  else k.m.wall(e, s0, s1, y0, y1, 0, 0, o1);
}

function hatch(k: MassSite, e: Edge, s: number, y: number, w: number, h: number, open: boolean) {
  const a = s - w / 2, b = s + w / 2, f = 0.08;
  if (k.lod) { if (open) flat(k, e, VOID, a, b, y, y + h, 0.05); return; }
  flat(k, e, FRAME, a - f, b + f, y - f, y + h + f, 0.02);
  if (open) {
    flat(k, e, VOID, a, b, y, y + h, 0.04);
    k.m.paint(FRAME).relief(e, a - f, b + f, y + h, y + h + f, 0.1, true);
    k.m.paint(LEAF).relief(e, b + f, b + f + w * 0.9, y, y + h, 0.07, true);
  } else {
    k.m.paint(LEAF).relief(e, a, b, y, y + h, 0.07, true);
    if (k.close) flat(k, e, FRAME, a + 0.1, b - 0.1, y + h * 0.45, y + h * 0.45 + 0.06, 0.08);
  }
}

function cargo(k: MassSite, e: Edge, s: number, y: number) {
  const a = s - 1.05, b = s + 1.05, h = 2.2;
  if (k.lod) return;
  flat(k, e, FRAME, a - 0.08, b + 0.08, y, y + h + 0.08, 0.02);
  k.m.paint(LEAF).relief(e, a, s - 0.02, y + 0.05, y + h, 0.06, true);
  k.m.relief(e, s + 0.02, b, y + 0.05, y + h, 0.06, true);
  if (k.close) for (const d of [-0.7, -0.3, 0.3, 0.7]) flat(k, e, FRAME, s + d - 0.025, s + d + 0.025, y + 0.05, y + h, 0.07);
}

function dress(k: MassSite) {
  const q = k.mass, y0 = q.grounded ? k.model.base : q.y0, n = Math.max(1, Math.round((q.y1 - y0) / STOREY)), fh = (q.y1 - y0) / n;
  k.detail.walls.forEach((w, wi) => {
    const e = w.e;
    for (const r of w.runs) {
      const L = r.s1 - r.s0;
      if (L < 1.8) continue;
      const lo = Math.max(y0, r.hide);
      if (k.lod === 0) {
        k.m.paint(FRAME);
        const bays = Math.max(1, Math.round(L / 6));
        for (let i = 0; i <= bays; i++) {
          const s = Math.min(r.s1 - 0.1, Math.max(r.s0 + 0.1, r.s0 + (L * i) / bays));
          k.m.relief(e, s - 0.1, s + 0.1, lo - (q.grounded && r.hide < y0 ? 0.3 : 0), q.y1, 0.06, true);
        }
      }
      const slots = Math.max(1, Math.round(L / 3.1)), units = Math.max(1, Math.round(L / 6)), wall = k.detail.style.wall;
      for (let f = 0; f < n; f++) {
        const y = y0 + f * fh;
        if (y < lo - 0.1) continue;
        if (k.lod === 0) for (let u = 0; u < units; u++) {
          const t = hash(u + wi * 5, f + q.part * 11);
          if (t < 0.45) continue;
          const a = r.s0 + (L * u) / units;
          flat(k, e, { s: wall.s, c: shade(wall.c, t < 0.75 ? 0.86 : 1.1) }, a, a + L / units, y + 0.12, y + fh - 0.12, 0.008);
        }
        for (let i = 0; i < slots; i++) {
          const s = r.s0 + (L * (i + 0.5)) / slots, v = hash(q.part * 7 + wi * 3 + i, f);
          if (k.doors.some((d) => d.wall === w && f === 0 && Math.abs(d.s - s) < d.w / 2 + 1.3)) continue;
          if (q.part === 0 && e.nz > 0.9 && (s < 3.2 || s > e.len - 3.2)) {
            if (f > 0 && !k.lod) flat(k, e, VOID, s < 6 ? 0.4 : e.len - 1.4, s < 6 ? 1.4 : e.len - 0.4, y + 0.05, y + 2.1, 0.03);
            continue;
          }
          if (f === 0 && q.grounded && L > 2.6 && v < 0.3) cargo(k, e, s, y + 0.1);
          else if (v < 0.9) hatch(k, e, s - (v > 0.5 ? 0.4 : 0), y + 0.85, 0.95, 1.15, v > 0.5);
        }
      }
    }
  });
}

function stair(k: MassSite, e: Edge, s0: number, floors: number) {
  const W = 2.6, A = 1.3, B = 4.5, D = 5.8, y = k.model.base, top = y + floors * STOREY;
  const [cx, cz] = pt2(e, s0 + W / 2, D / 2), g = k.groundY(cx, cz);
  if (k.col) { k.m.box(cx, g - 0.3, cz, W, top - g + 0.3, D, e.tx, e.tz, 1); return; }
  const P = (s: number, h: number, o: number) => at(e, s0 + s, h, o);
  k.m.paint(STEEL);
  for (const s of [0.08, W - 0.08]) for (const o of [0.1, D - 0.08]) {
    if (k.lod === 2) { both(k, [P(s - 0.12, g, o), P(s + 0.12, g, o), P(s + 0.12, top + 1, o), P(s - 0.12, top + 1, o)]); continue; }
    const [x, z] = pt2(e, s0 + s, o);
    k.m.box(x, g - 0.3, z, 0.2, top + 1.05 - g + 0.3, 0.2, e.tx, e.tz, 3);
  }
  const deck = (o0: number, o1: number, h: number) => {
    if (k.lod === 0) k.m.paint(DECK).ebox(e, s0, s0 + W, h - 0.24, h, o0, o1, 0);
    else { k.m.paint(DECK); both(k, [P(0, h, o0), P(W, h, o0), P(W, h, o1), P(0, h, o1)]); }
    k.m.paint(STEEL);
    for (const r of k.lod ? [1.0] : [0.5, 1.0]) {
      const t = k.lod ? 0.08 : 0.04;
      for (const s of [0.05, W - 0.05]) both(k, [P(s, h + r - t, o0), P(s, h + r - t, o1), P(s, h + r + t, o1), P(s, h + r + t, o0)]);
      if (o1 === D) both(k, [P(0, h + r - t, D - 0.05), P(W, h + r - t, D - 0.05), P(W, h + r + t, D - 0.05), P(0, h + r + t, D - 0.05)]);
    }
  };
  const flight = (a: number, b: number, oa: number, ha: number, ob: number, hb: number) => {
    k.m.paint(DECK);
    if (k.lod) both(k, [P(a, ha, oa), P(b, ha, oa), P(b, hb, ob), P(a, hb, ob)]);
    else {
      const n = 7;
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n, h = ha + (hb - ha) * ((i + 0.5) / n), u = oa + (ob - oa) * t0, v = oa + (ob - oa) * t1;
        both(k, [P(a, h, u), P(b, h, u), P(b, h, v), P(a, h, v)]);
      }
    }
    k.m.paint(STEEL);
    for (const s of [a, b]) {
      both(k, [P(s, ha - 0.28, oa), P(s, hb - 0.28, ob), P(s, hb + 0.08, ob), P(s, ha + 0.08, oa)]);
      for (const r of k.lod ? [0.95] : [0.5, 0.95]) both(k, [P(s, ha + r, oa), P(s, hb + r, ob), P(s, hb + r + 0.08, ob), P(s, ha + r + 0.08, oa)]);
    }
  };
  if (k.lod === 2) {
    k.m.paint(DECK);
    for (let f = 0; f < floors; f++) {
      const h = y + f * STOREY, up = f % 2 === 0;
      both(k, [P(0.1, h, up ? 0 : D), P(W - 0.1, h, up ? 0 : D), P(W - 0.1, h + STOREY, up ? D : 0), P(0.1, h + STOREY, up ? D : 0)]);
    }
    return;
  }
  for (let f = 0; f < floors; f++) {
    const h = y + f * STOREY, mid = h + STOREY / 2;
    flight(0.15, 1.25, A, f ? h : g + 0.05, B, mid);
    deck(B, D, mid);
    flight(1.35, 2.45, B, mid, A, h + STOREY);
    deck(0, A, h + STOREY);
  }
}

function gantry(k: MassSite, e: Edge, s: number, y: number) {
  if (k.lod === 2) return;
  k.m.paint(STEEL);
  for (const d of [-1.2, 1.2]) {
    bar(k, e, s + d - 0.08, s + d + 0.08, y, y + 2.6, -1.6, -1.44);
    if (k.lod === 0) {
      k.m.ebox(e, s + d - 0.07, s + d + 0.07, y + 2.45, y + 2.6, -1.6, 0.8);
      k.m.beam(at(e, s + d, y + 1.5, -1.5), at(e, s + d, y + 2.5, -0.4), 0.08);
    }
  }
  bar(k, e, s - 1.3, s + 1.3, y + 2.45, y + 2.62, 0.65, 0.8);
  if (k.lod) bar(k, e, s - 1.3, s + 1.3, y + 2.45, y + 2.62, -1.6, -1.44);
}

const ROWS: [number, number, number][] = [[2424, -1458, -1424], [2429, -1458, -1420], [2434, -1458, -1417], [2439, -1458, -1416], [2444, -1458, -1416], [2449, -1458, -1416], [2454, -1458, -1417], [2458.5, -1458, -1420], [2461.5, -1456, -1426], [2463, -1450, -1436]];
function pad(k: MassSite) {
  const step = k.lod === 0 ? 5 : 10, up = k.lod ? 0.12 : 0.08;
  const rows = k.lod === 2 ? ROWS.filter((_, i) => i % 3 === 0) : ROWS;
  const p = (x: number, z: number, h = 0): P3 => [x, k.groundY(x, z) + up + h, z];
  for (let j = 0; j + 1 < rows.length; j++) {
    const [a, wa, ea] = rows[j], [b, wb, eb] = rows[j + 1];
    const A = (x: number) => Math.min(ea, Math.max(wa, x)), B = (x: number) => Math.min(eb, Math.max(wb, x));
    for (let x = -1460; x < Math.max(ea, eb); x += step) {
      if (x + step <= Math.min(wa, wb)) continue;
      k.m.paint({ s: SURF.concrete, c: k.lod ? PAD : shade(PAD, 0.95 + hash(x, a) * 0.08) }).faceTo([p(A(x), a), p(A(x + step), a), p(B(x + step), b), p(B(x), b)], 0, 1, 0);
      if (k.lod) continue;
      k.m.paint({ s: SURF.concrete, c: shade(PAD, 0.75) });
      if (A(x + step) > A(x)) k.m.faceTo([p(A(x), a, 0.012), p(A(x + step), a, 0.012), p(A(x + step), a + 0.05, 0.012), p(A(x), a + 0.05, 0.012)], 0, 1, 0);
      if (x > Math.max(wa, wb)) k.m.faceTo([p(x, a, 0.012), p(x + 0.05, a, 0.012), p(x + 0.05, b, 0.012), p(x, b, 0.012)], 0, 1, 0);
    }
  }
}

const SOUTH = edgeAB([-1444.8, 2448], [-1432.6, 2447.2]);
const stairs = (k: MassSite) => { stair(k, SOUTH, 0.2, 3); stair(k, SOUTH, SOUTH.len - 2.8, 4); };

export default {
  id: 'new:fsi-technical-rescue-prop',
  draw(k) {
    if (k.mass.part === 0) { pad(k); stairs(k); gantry(k, SOUTH, SOUTH.len / 2, k.mass.y1); }
    if (k.lod < 2) dress(k);
  },
  collide(k) { if (k.mass.part === 0) stairs(k); },
} satisfies Site;
