
import type { Polygon, XZ } from '../../../core/data.ts';
import { Grid, cleanPoly, inPoly, inRect, overlaps, polyArea, rArea, rd, rectOf, rPoly, rw, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';

const WIDE = 1.6, NARROW = 1.2, SHIFT = 3.5;
const STRETCH = 2, KEEP = 2.4;

export interface Shape { poly: Polygon; box: Rect }

const shapeOf = (poly: Polygon): Shape => ({ poly, box: rectOf(poly[0]) });
const inside = (s: Shape, x: number, z: number) => inRect(s.box, x, z) && inPoly(s.poly, x, z);

function snapper(firm: number[]) {
  const l = [...new Set(firm)].sort((a, b) => a - b);
  return (v: number) => {
    let lo = 0, hi = l.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (l[m] < v) lo = m + 1; else hi = m; }
    let best = v, d = 0.06;
    for (const x of [l[lo - 1], l[lo]]) if (x !== undefined && Math.abs(x - v) < d) { d = Math.abs(x - v); best = x; }
    return best;
  };
}
const merged = (P: Partition, label: number[]) => (P.merge(label).get(0) ?? []).map((p) => cleanPoly(unspike(p), 0.01)).filter((p): p is Polygon => !!p);

function unspike(p: Polygon): Polygon {
  return p.map((g) => {
    const r = g.slice();
    for (let i = 0; r.length > 3 && i < r.length; i++) {
      const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length];
      const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1], l = Math.hypot(ux, uz) * Math.hypot(vx, vz);
      if (!l || (ux * vx + uz * vz) / l < -0.999) { r.splice(i, 1); i = Math.max(-1, i - 2); }
    }
    return r;
  });
}

function fit(poly: Polygon, rects: Rect[]) {
  const pts = poly.flat(), sx = snapper(pts.map((p) => p[0])), sz = snapper(pts.map((p) => p[1]));
  return rects.map((r) => ({ x0: sx(r.x0), x1: sx(r.x1), z0: sz(r.z0), z1: sz(r.z1) })).filter((r) => rw(r) > 0.01 && rd(r) > 0.01);
}
const cuts = (rects: Rect[]): [number[], number[]] => [rects.flatMap((r) => [r.x0, r.x1]), rects.flatMap((r) => [r.z0, r.z1])];

export function without(poly: Polygon, rects: Rect[]): Polygon[] {
  const box = rectOf(poly[0]), hit = fit(poly, rects.filter((r) => overlaps(r, box)));
  if (!hit.length) return [poly];
  const P = new Partition(poly, ...cuts(hit));
  let gone = 0;
  const label = P.pieces.map((c) => (hit.some((r) => inRect(r, c.cx, c.cz)) ? ((gone += c.area), -1) : 0));
  return gone < 0.01 ? [poly] : merged(P, label);
}

export function together(polys: Polygon[], rects: Rect[]): Polygon[] {
  const all = polys.map(shapeOf), add = fit(polys.flat(), rects);
  if (!add.length) return polys;
  const zone = rectOf(add.flatMap((r) => rPoly(r)[0])), hit = all.filter((s) => overlaps(s.box, zone)), rest = all.filter((s) => !hit.includes(s)).map((s) => s.poly);
  const pts = [...hit.flatMap((s) => s.poly.flat()), ...add.flatMap((r) => rPoly(r)[0])];
  const P = new Partition(rPoly(rectOf(pts)), pts.map((p) => p[0]), pts.map((p) => p[1]));
  return [...merged(P, P.pieces.map((c) => (add.some((r) => inRect(r, c.cx, c.cz)) || hit.some((s) => inside(s, c.cx, c.cz)) ? 0 : -1))), ...rest].sort((a, b) => polyArea(b) - polyArea(a));
}


function axis(v: number[]) {
  const out: number[] = [];
  for (const x of v.sort((a, b) => a - b)) if (!out.length || x - out[out.length - 1] > 0.03) out.push(x);
  return out;
}

export function strips(poly: Polygon, was: Polygon, least: number): Rect[] {
  const box = rectOf(poly[0]);
  if (poly.length === 1 && poly[0].length === 4 && polyArea(poly) > rArea(box) - 0.05) return [];
  const pts = poly.flat(), xs = axis(pts.map((p) => p[0])), zs = axis(pts.map((p) => p[1])), w = xs.length - 1, h = zs.length - 1;
  if (w < 1 || h < 1 || w * h > 6000) return [];
  const on = new Uint8Array(w * h), cx = (i: number) => (xs[i] + xs[i + 1]) / 2, cz = (j: number) => (zs[j] + zs[j + 1]) / 2;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (inPoly(poly, cx(i), cz(j))) on[j * w + i] = 1;
  const rx = new Float32Array(w * h), rz = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w;) {
    if (!on[j * w + i]) { i++; continue; }
    let e = i; while (e < w && on[j * w + e]) e++;
    for (let k = i; k < e; k++) rx[j * w + k] = xs[e] - xs[i];
    i = e;
  }
  for (let i = 0; i < w; i++) for (let j = 0; j < h;) {
    if (!on[j * w + i]) { j++; continue; }
    let e = j; while (e < h && on[e * w + i]) e++;
    for (let k = j; k < e; k++) rz[k * w + i] = zs[e] - zs[j];
    j = e;
  }
  const thin = new Uint8Array(w * h);
  let body = false;
  for (let k = 0; k < w * h; k++) if (on[k]) { if (Math.min(rx[k], rz[k]) < least - 0.02) thin[k] = 1; else body = true; }
  if (!body) return [];
  const out: Rect[] = [];
  for (let k = 0; k < w * h; k++) {
    if (thin[k] !== 1) continue;
    const q = [k]; thin[k] = 2;
    let area = 0, fresh = 0, len = 0;
    for (let t = 0; t < q.length; t++) {
      const c = q[t], i = c % w, j = (c - i) / w, a = (xs[i + 1] - xs[i]) * (zs[j + 1] - zs[j]);
      area += a; len = Math.max(len, rx[c], rz[c]);
      const alongX = rz[c] < rx[c];
      let lo = alongX ? j : i, hi = lo;
      if (alongX) { while (lo > 0 && on[(lo - 1) * w + i]) lo--; while (hi < h - 1 && on[(hi + 1) * w + i]) hi++; } else { while (lo > 0 && on[j * w + lo - 1]) lo--; while (hi < w - 1 && on[j * w + hi + 1]) hi++; }
      const cutSide = alongX ? inPoly(was, cx(i), zs[lo] - 0.1) || inPoly(was, cx(i), zs[hi + 1] + 0.1) : inPoly(was, xs[lo] - 0.1, cz(j)) || inPoly(was, xs[hi + 1] + 0.1, cz(j));
      if (cutSide) fresh += a;
      for (const n of [i > 0 ? c - 1 : -1, i < w - 1 ? c + 1 : -1, c - w, c + w]) if (n >= 0 && n < w * h && thin[n] === 1) { thin[n] = 2; q.push(n); }
    }
    if (fresh < area * 0.5) continue;
    const across = Math.max(...q.map((c) => Math.min(rx[c], rz[c])));
    if (across > 0.3 && (len < 1.2 || area / Math.max(across, 0.1) < Math.max(1, across))) continue;
    for (const c of q) { const i = c % w, j = (c - i) / w; out.push({ x0: xs[i], x1: xs[i + 1], z0: zs[j], z1: zs[j + 1] }); }
  }
  return out;
}


export interface Floor {
  has(x: number, z: number): boolean;
  xs: number[]; zs: number[];
}
export interface Room extends Shape {
  parts: Shape[];
  role: 'corridor' | 'way' | 'fixed' | 'give';
}
interface Stretch { c: Room; alongX: boolean; dir: number; u0: number; u1: number; edge: number; deep: number; from: number; to: number }

const at = (alongX: boolean, u: number, v: number): XZ => (alongX ? [u, v] : [v, u]);
const rect = (alongX: boolean, u0: number, u1: number, v0: number, v1: number) => rectOf([at(alongX, u0, v0), at(alongX, u1, v1)]);
const band = (S: Stretch) => rect(S.alongX, S.u0, S.u1, S.from, S.to);

function run(ok: (u: number, v: number) => boolean, u: number, v: number, dir: number, max: number, step = 0.1) {
  let d = 0;
  while (d < max && ok(u, v + dir * (d + step / 2))) d += step;
  return Math.min(d, max);
}

type Lookup = (x: number, z: number) => Room | undefined;

function stretches(c: Room, F: Floor, roomAt: Lookup): Stretch[] {
  const out: Stretch[] = [];
  for (const g of c.poly) for (let i = 0; i < g.length; i++) {
    const p = g[i], q = g[(i + 1) % g.length], dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    const alongX = Math.abs(dz) < 0.08;
    if (len < 1 || (!alongX && Math.abs(dx) > 0.08)) continue;
    const dir = alongX ? -Math.sign(dx) : Math.sign(dz), edge = alongX ? (p[1] + q[1]) / 2 : (p[0] + q[0]) / 2;
    const a = alongX ? Math.min(p[0], q[0]) : Math.min(p[1], q[1]), b = alongX ? Math.max(p[0], q[0]) : Math.max(p[1], q[1]);
    const has = (u: number, v: number) => F.has(...at(alongX, u, v)), mine = (u: number, v: number) => inside(c, ...at(alongX, u, v));
    const who = (u: number, v: number) => roomAt(...at(alongX, u, v));
    const give = (u: number, v: number) => { const r = who(u, v); return has(u, v) && !!r && (r.role === 'give' || r === c); };
    const lines = alongX ? F.zs : F.xs;
    const n = Math.max(2, Math.ceil((b - a) / 0.4)), step = (b - a) / n;
    let cut = false;
    for (let s = 0; s < n && !cut; s++) for (let d = 0.1; d < 2.5 && !cut; d += 0.4) cut = !has(a + (s + 0.5) * step, edge - dir * d);
    if (!cut) continue;
    let cur: Stretch | null = null;
    for (let s = 0; s < n; s++) {
      const u = a + (s + 0.5) * step, next = who(u, edge + dir * 0.3);
      let got: Stretch | null = null;
      if (next && next !== c && next.role === 'give') {
        const deep = run(mine, u, edge, -dir, 5, 0.2);
        const back = edge - dir * deep, off = run((x, v) => !has(x, v), u, back, dir, deep + SHIFT);
        const left = deep - off, wide = Math.min(WIDE, Math.max(deep, NARROW));
        if (deep >= 0.9 && off > 0.05 && off < deep + SHIFT && left < Math.min(NARROW, deep - 0.15)) {
          let from = back + dir * off, best = 0.15;
          for (const l of lines) if (Math.abs(l - (back + dir * off)) < best) { best = Math.abs(l - (back + dir * off)); from = l; }
          const to = from + dir * wide, start = left > 0 ? edge : from, need = (to - start) * dir + KEEP;
          if (run(give, u, start, dir, need, 0.2) >= need - 0.01) got = { c, alongX, dir, u0: u - step / 2, u1: u + step / 2, edge, deep, from, to };
        }
      }
      if (got && cur && Math.abs(got.to - cur.to) < 1 && Math.abs(got.u0 - cur.u1) < 0.01) {
        cur.u1 = got.u1;
        if ((got.to - cur.to) * dir > 0) cur.to = got.to;
        if ((got.from - cur.from) * dir < 0) cur.from = got.from;
        continue;
      }
      cur = got;
      if (got) out.push(got);
    }
  }
  return out;
}

function twins(A: Stretch, B: Stretch) {
  if (A.c !== B.c || A.alongX !== B.alongX || A.dir === B.dir) return false;
  const lap = Math.min(A.u1, B.u1) - Math.max(A.u0, B.u0), gap = (A.edge - B.edge) * A.dir;
  return lap > 0.5 && gap > 0 && gap < Math.max(A.deep, B.deep) + 0.3;
}

function contact(r: Shape, b: Rect) {
  if (!overlaps({ x0: b.x0 - 0.3, z0: b.z0 - 0.3, x1: b.x1 + 0.3, z1: b.z1 + 0.3 }, r.box)) return 0;
  let len = 0;
  const probe = (x: number, z: number, ox: number, oz: number) => { if (inside(r, x + ox, z + oz) || inside(r, x - ox, z - oz)) len += 0.25; };
  for (let x = b.x0 + 0.125; x < b.x1; x += 0.25) { probe(x, b.z0, 0, -0.2); probe(x, b.z1, 0, 0.2); }
  for (let z = b.z0 + 0.125; z < b.z1; z += 0.25) { probe(b.x0, z, -0.2, 0); probe(b.x1, z, 0.2, 0); }
  return len;
}
const near = (a: Rect, b: Rect, d = 0.2) => a.x0 < b.x1 + d && b.x0 < a.x1 + d && a.z0 < b.z1 + d && b.z0 < a.z1 + d;

function clipTo(c: Room, b: Rect, rooms: Room[], F: Floor, roomAt: Lookup): Rect[] {
  const take: Rect[] = [];
  const xs = [b.x0, b.x1, ...F.xs.filter((x) => x > b.x0 && x < b.x1)], zs = [b.z0, b.z1, ...F.zs.filter((z) => z > b.z0 && z < b.z1)];
  for (const r of rooms) if (overlaps(r.box, b)) for (const [x, z] of r.poly.flat()) { if (x > b.x0 && x < b.x1) xs.push(x); if (z > b.z0 && z < b.z1) zs.push(z); }
  const X = axis(xs), Z = axis(zs);
  X[X.length - 1] = Math.max(X[X.length - 1], b.x1); Z[Z.length - 1] = Math.max(Z[Z.length - 1], b.z1);
  for (let j = 0; j + 1 < Z.length; j++) {
    let cur: Rect | null = null;
    for (let i = 0; i + 1 < X.length; i++) {
      const x = (X[i] + X[i + 1]) / 2, z = (Z[j] + Z[j + 1]) / 2, r = F.has(x, z) ? roomAt(x, z) : undefined;
      if (r && (r === c || r.role === 'give')) { if (cur) cur.x1 = X[i + 1]; else take.push((cur = { x0: X[i], x1: X[i + 1], z0: Z[j], z1: Z[j + 1] })); } else cur = null;
    }
  }
  return take;
}

export function shiftCorridors(rooms: Room[], F: Floor, touch: (a: Shape, b: Shape) => boolean): Map<Room, Rect[]> {
  const moved = new Map<Room, Rect[]>();
  const roomAt: Lookup = (x, z) => { let b: Room | undefined; for (const r of rooms) if (inside(r, x, z) && (!b || rArea(r.box) < rArea(b.box))) b = r; return b; };
  let list: Stretch[] = [];
  for (const c of rooms) {
    if (c.role !== 'corridor') continue;
    if (polyArea(c.poly) - c.parts.reduce((s, p) => s + polyArea(p.poly), 0) < 1) continue;
    list.push(...stretches(c, F, roomAt));
  }
  if (!list.length) return moved;
  const cost = (S: Stretch) => (S.from - S.edge) * S.dir * 4 - (S.u1 - S.u0) * 0.1;
  list.sort((A, B) => cost(A) - cost(B));
  const chosen: Stretch[] = [];
  for (const S of list) if (!chosen.some((O) => twins(O, S))) chosen.push(S);
  list = chosen.filter((S) => S.u1 - S.u0 >= STRETCH - 0.01);
  if (!list.length) return moved;

  const ways = rooms.filter((r) => r.role === 'corridor' || r.role === 'way').flatMap((r) => r.parts);
  const open = (x: number, z: number) => { const r = roomAt(x, z); return F.has(x, z) && !!r && r.role !== 'fixed'; };
  const links: { S: Stretch; r: Rect }[] = [];

  const orig = list.map(band);
  list.forEach((S, si) => {
    const wide = (S.to - S.from) * S.dir, mid = (S.from + S.to) / 2;
    const other = (u: number, v: number) => { const [x, z] = at(S.alongX, u, v); return ways.some((w) => inside(w, x, z)) || orig.some((b, k) => k !== si && list[k].alongX !== S.alongX && inRect(b, x, z)); };
    const old = (u: number, v: number) => inside(S.c, ...at(S.alongX, u, v));
    const e0 = S.u0, e1 = S.u1;
    for (const e of [-1, 1]) {
      const end = e < 0 ? e0 : e1;
      let met = false;
      list.forEach((O, k) => {
        if (met || O.alongX === S.alongX || O.c !== S.c) return;
        const B = orig[k], lo = S.alongX ? B.x0 : B.z0, hi = S.alongX ? B.x1 : B.z1, near0 = e < 0 ? hi : lo, far = e < 0 ? lo : hi;
        const ahead = (near0 - end) * e, v0 = S.alongX ? B.z0 : B.x0, v1 = S.alongX ? B.z1 : B.x1;
        if (ahead < -0.3 || ahead > SHIFT + 1 || (O.dir !== e) || Math.min(Math.abs(v0 - S.from), Math.abs(v1 - S.from), Math.abs(v0 - S.to), Math.abs(v1 - S.to)) > SHIFT + 1) return;
        if (!old(end - e * 0.3, S.edge - S.dir * 0.3) || !inside(S.c, ...at(O.alongX, (O.u0 + O.u1) / 2, O.edge - O.dir * 0.3))) return;
        if (e < 0) S.u0 = Math.min(S.u0, far); else S.u1 = Math.max(S.u1, far);
        met = true;
      });
      if (met) continue;
      let arm = 0;
      while (arm < 4 && old(end - e * (arm + 0.1), S.edge - S.dir * (S.deep + 0.3))) arm += 0.2;
      if (arm >= 0.8 && (S.from - S.edge) * S.dir > -S.deep) {
        const back = S.edge - S.dir * (S.deep + 0.2);
        if (other(end - e * arm / 2, back)) links.push({ S, r: rect(S.alongX, end, end - e * Math.min(arm, 2.4), back, S.from) });
        continue;
      }
      let reach = 0;
      for (const v of [S.edge - S.dir * 0.3, S.edge + S.dir * 0.3]) reach = Math.max(reach, run((x, y) => old(y, x), v, end, e, 8, 0.2));
      if (reach < 0.4) continue;
      const limit = Math.min(10, reach + SHIFT + WIDE);
      let hit = -1, low = S.from;
      for (let d = 0.1; d < limit && hit < 0; d += 0.2) {
        const u = end + e * d;
        if (!open(...at(S.alongX, u, mid))) break;
        if (other(u, mid)) { hit = d; break; }
        for (let v = S.from; (v - (S.edge - S.dir * S.deep)) * S.dir > -0.3; v -= S.dir * 0.2) {
          if (!F.has(...at(S.alongX, u, v - S.dir * 0.1))) break;
          if (other(u, v - S.dir * 0.1)) { hit = d; low = v; break; }
        }
      }
      if (hit < 0) continue;
      let d = hit;
      while (d < hit + Math.max(wide, 1.2) - 0.05 && open(...at(S.alongX, end + e * (d + 0.05), mid))) d += 0.1;
      const far = end + e * d;
      if (e < 0) S.u0 = far; else S.u1 = far;
      if ((S.from - low) * S.dir > 0.05) links.push({ S, r: rect(S.alongX, end + e * (hit - 0.1), far, low - S.dir * 0.2, S.from) });
    }
  });

  const group = list.map((_, i) => i), find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])));
  const boxes = list.map(band);
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (near(boxes[i], boxes[j]) && Math.min(boxes[i].x1, boxes[j].x1) - Math.max(boxes[i].x0, boxes[j].x0) + Math.min(boxes[i].z1, boxes[j].z1) - Math.max(boxes[i].z0, boxes[j].z0) > 0.6) group[find(j)] = find(i);
  const served = (r: Room) => r.parts.some((p) => ways.some((w) => touch(p, w)));
  const lost = rooms.filter((r) => r.role !== 'corridor' && r.role !== 'way' && boxes.some((b) => near(b, r.box, 0.3)) && r.parts.length && !served(r) && rooms.some((c) => c.role === 'corridor' && touch(r, c)));
  const useful = new Set<number>();
  for (const g of new Set(list.map((_, i) => find(i)))) {
    const mine = list.map((S, i) => i).filter((i) => find(i) === g);
    const bs = [...mine.map((i) => boxes[i]), ...links.filter((l) => mine.some((i) => list[i] === l.S)).map((l) => l.r)];
    const met = ways.filter((w) => bs.some((b) => contact(w, b) >= 1));
    const gives = lost.filter((r) => r.parts.some((p) => bs.some((b) => contact(p, b) >= 1))).length;
    if ((gives && met.length) || gives > 1 || met.length > 1) useful.add(g);
  }

  list.forEach((S, i) => {
    if (!useful.has(find(i))) return;
    const take = moved.get(S.c) ?? [];
    moved.set(S.c, take);
    take.push(...clipTo(S.c, boxes[i], rooms, F, roomAt));
    for (const l of links) if (l.S === S) take.push(...clipTo(S.c, l.r, rooms, F, roomAt));
  });
  return moved;
}

const DETOUR = 14;

export function rejoin(c: Room, parts: Shape[], rooms: Room[], F: Floor, taken: Rect[], once = false): Rect[] {
  const close = (A: Shape, B: Shape) => A !== B && near(A.box, B.box, DETOUR);
  if (!parts.some((A, i) => (!once || !i) && parts.some((B) => close(A, B)))) return [];
  const cell = 0.4, n = 3, most = Math.round(DETOUR / cell);
  const o = once ? parts[0].box : rectOf(parts.flatMap((q) => q.poly[0])), far = once ? DETOUR : 2;
  const G = new Grid({ x0: o.x0 - far, z0: o.z0 - far, x1: o.x1 + far, z1: o.z1 + far }, cell, 0), { w, h } = G;
  if (G.n > 90000) return [];
  const box = { x0: G.x0, z0: G.z0, x1: G.x0 + w * cell, z1: G.z0 + h * cell };
  const nb = rooms.filter((r) => overlaps(r.box, box));
  const roomAt: Lookup = (x, z) => { let b: Room | undefined; for (const r of nb) if (inside(r, x, z) && (!b || rArea(r.box) < rArea(b.box))) b = r; return b; };
  const out: Rect[] = [];
  if (!once) for (const A of parts) for (const B of parts) {
    if (A === B || !near(A.box, B.box, 0.4)) continue;
    const g = A.poly[0];
    for (let i = 0; i < g.length; i++) {
      const p = g[i], q = g[(i + 1) % g.length], dx = q[0] - p[0], dz = q[1] - p[1], alongX = Math.abs(dz) < 0.02;
      if (Math.hypot(dx, dz) < 0.8 || (!alongX && Math.abs(dx) > 0.02)) continue;
      const dir = alongX ? -Math.sign(dx) : Math.sign(dz), u = alongX ? (p[0] + q[0]) / 2 : (p[1] + q[1]) / 2, v = alongX ? p[1] : p[0];
      if (inside(B, ...at(alongX, u, v + dir * 0.45)) && (roomAt(...at(alongX, u, v + dir * 0.02)) ?? c) === c) out.push(rect(alongX, alongX ? p[0] : p[1], alongX ? q[0] : q[1], v, v + dir * 0.5));
    }
  }
  const kind = new Int16Array(G.n);
  for (const r of nb.slice().sort((A, B) => rArea(B.box) - rArea(A.box))) { const v = r === c || r.role === 'give' ? 1 : 0; G.fill(r.poly, (k) => (kind[k] = v)); }
  for (const t of taken) G.fill(rPoly(t), (k) => (kind[k] = 0));
  for (let k = 0; k < G.n; k++) if (kind[k] && !F.has(G.cx(k), G.cz(k))) kind[k] = 0;
  parts.forEach((q, i) => G.fill(q.poly, (k) => (kind[k] = i + 2)));
  const ok = new Uint8Array(G.n), hit = new Int16Array(G.n);
  for (let j = 0; j + n <= h; j++) for (let i = 0; i + n <= w; i++) {
    let good = true, p = 0;
    for (let b = 0; b < n && good; b++) for (let a = 0; a < n; a++) { const k = kind[(j + b) * w + i + a]; if (!k) { good = false; break; } if (k > 1) p = k; }
    if (good) { ok[j * w + i] = 1; hit[j * w + i] = p; }
  }
  const steps = [1, -1, w, -w], step = (k: number, d: number) => { const m = k + steps[d]; return m < 0 || m >= G.n || !ok[m] || (d === 0 && m % w === 0) || (d === 1 && k % w === 0) ? -1 : m; };
  const rim: number[] = [];
  for (let k = 0; k < G.n; k++) if (hit[k] && steps.some((_, d) => { const m = step(k, d); return m >= 0 && hit[m] !== hit[k]; })) rim.push(k);
  const cost = new Float64Array(G.n * 4), prev = new Int32Array(G.n * 4), len = new Int16Array(G.n * 4);
  const hk: number[] = [], hv: number[] = [];
  const push = (v: number, s: number) => { let i = hk.length; hk.push(s); hv.push(v); while (i) { const p = (i - 1) >> 1; if (hv[p] <= v) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = s; hv[i] = v; };
  const pop = () => {
    const top = hk[0], s = hk.pop()!, v = hv.pop()!, N = hk.length;
    if (N) { let i = 0; for (;;) { let m = 2 * i + 1; if (m >= N) break; if (m + 1 < N && hv[m + 1] < hv[m]) m++; if (hv[m] >= v) break; hk[i] = hk[m]; hv[i] = hv[m]; i = m; } hk[i] = s; hv[i] = v; }
    return top;
  };
  const seen = new Set<number>();
  for (let start = 2; start < (once ? 3 : parts.length + 2); start++) {
    if (seen.has(start)) continue;
    const joined = new Set([start]); seen.add(start);
    while ([...joined].some((A) => parts.some((B, i) => !seen.has(i + 2) && close(parts[A - 2], B)))) {
      cost.fill(Infinity); hk.length = hv.length = 0;
      for (const k of rim) if (joined.has(hit[k])) for (let d = 0; d < 4; d++) { const s = k * 4 + d; cost[s] = 0; prev[s] = -1; len[s] = 0; push(0, s); }
      let end = -1;
      while (hk.length) {
        const d0 = hv[0], s = pop();
        if (d0 > cost[s]) continue;
        const k = s >> 2, dir = s & 3;
        if (hit[k] && !joined.has(hit[k])) { end = s; break; }
        if (len[s] >= most) continue;
        for (let d = 0; d < 4; d++) {
          const m = step(k, d);
          if (m < 0 || (hit[m] && (joined.has(hit[m]) || seen.has(hit[m])))) continue;
          const i = m % w, j = (m - i) / w;
          const edge = (i > 0 && !kind[m - 1]) || (i + n < w && !kind[m + n]) || (j > 0 && !kind[m - w]) || (j + n < h && !kind[m + n * w]);
          const t = m * 4 + d, nd = d0 + (edge ? 1 : 1.5) + (d === dir ? 0 : 4);
          if (nd < cost[t]) { cost[t] = nd; prev[t] = s; len[t] = len[s] + 1; push(nd, t); }
        }
      }
      if (end < 0) break;
      joined.add(hit[end >> 2]); seen.add(hit[end >> 2]);
      const path: number[] = [];
      for (let s = end; s >= 0; s = prev[s]) path.push(s >> 2);
      const legs: Rect[] = [];
      for (let a = 0; a < path.length - 1;) {
        let b = a + 1;
        while (b + 1 < path.length && path[b + 1] - path[b] === path[a + 1] - path[a]) b++;
        const i0 = Math.min(path[a] % w, path[b] % w), i1 = Math.max(path[a] % w, path[b] % w), j0 = Math.min((path[a] / w) | 0, (path[b] / w) | 0), j1 = Math.max((path[a] / w) | 0, (path[b] / w) | 0);
        const r = { x0: box.x0 + i0 * cell, z0: box.z0 + j0 * cell, x1: box.x0 + (i1 + n) * cell, z1: box.z0 + (j1 + n) * cell };
        const flat = Math.abs(path[a + 1] - path[a]) === 1;
        const passable = (x: number, z: number) => { if (!F.has(x, z)) return false; const q = roomAt(x, z); return !!q && (q === c || q.role === 'give'); };
        const lines: number[] = [];
        for (const q of [...parts, ...nb]) if (near(q.box, r, 1.5)) for (const ring of q.poly) ring.forEach((p, i) => {
          const e = ring[(i + 1) % ring.length], k = flat ? 1 : 0, m = 1 - k, lo = flat ? r.x0 : r.z0, hi = flat ? r.x1 : r.z1;
          if (Math.abs(p[k] - e[k]) < 0.02 && Math.min(p[m], e[m]) < hi + 0.5 && Math.max(p[m], e[m]) > lo - 0.5) lines.push(p[k]);
        });
        const side = (v: number, s: number) => {
          const u = flat ? (r.x0 + r.x1) / 2 : (r.z0 + r.z1) / 2;
          let d = 0; while (d < 1.3 && passable(...at(flat, u, v + s * (d + 0.05)))) d += 0.1;
          if (d < 1.3) return v + s * (d + 0.1);
          let best = v + s * (WIDE - n * cell) / 2, bd = 0.7;
          for (const l of lines) { const e = (l - v) * s; if (e > -0.1 && Math.abs(e - 0.2) < bd) { bd = Math.abs(e - 0.2); best = l; } }
          return best;
        };
        legs.push(flat ? { ...r, z0: side(r.z0, -1), z1: side(r.z1, 1) } : { ...r, x0: side(r.x0, -1), x1: side(r.x1, 1) });
        a = b;
      }
      for (let i = 1; i < legs.length; i++) {
        const A = legs[i - 1], B = legs[i];
        if (rw(A) > rd(A) === rw(B) > rd(B)) continue;
        const [H, V] = rw(A) > rd(A) ? [A, B] : [B, A];
        if (Math.abs(H.x0 - V.x0) < 1.5) H.x0 = V.x0; else if (Math.abs(H.x1 - V.x1) < 1.5) H.x1 = V.x1;
        if (Math.abs(V.z0 - H.z0) < 1.5) V.z0 = H.z0; else if (Math.abs(V.z1 - H.z1) < 1.5) V.z1 = H.z1;
      }
      for (const l of legs) out.push(...clipTo(c, l, nb, F, roomAt).filter((q) => !taken.some((t) => overlaps(t, q))));
      if (once) break;
    }
  }
  return out;
}
