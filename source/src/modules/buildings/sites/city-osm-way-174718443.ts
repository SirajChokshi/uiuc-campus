
import { SURF, at, edgeAB, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as K from './_city-0-kit.ts';

const FRAME: Surf = { s: SURF.plain, c: 0x403c35 };
const PALE: Surf = { s: SURF.plain, c: 0xe2e2dc };
const WHITE: Surf = { s: SURF.plain, c: 0xeeeeea };
const DECK: Surf = { s: SURF.plain, c: 0x8d867a };
const JOIST: Surf = { s: SURF.plain, c: 0x4a463f };
const SCREEN: Surf = { s: SURF.plain, c: 0x34363a };
const GUTTER: Surf = { s: SURF.plain, c: 0x9a9a84 };
const DEPTH = 1.5;

const off = (k: MassSite) => (k.lod > 1 ? 0.08 : k.lod ? 0.04 : 0.02);

function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  if (k.lod) k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
  else k.m.relief(e, s0, s1, y0, y1, o + 0.04);
}

interface Rows { low: number; pitch: number; h: number; sill: number }

function strip(k: MassSite, like: Win, e: Edge, s0: number, n: number, bw: number, r: Rows, from: number, bottom: number, t0: number, t1: number) {
  const o = off(k), s1 = s0 + n * bw, foot = r.low + from * r.pitch, t = k.lod ? 0.06 : 0.05;
  const last = Math.min(t0, t1, r.low - r.sill + 3 * r.pitch);
  const id = k.kit.id(`orchard-south|${r.pitch}|${r.h}|${bw}|${like.seed}`, { ...like, floorH: r.pitch, w: bw - 0.08, h: r.h, sill: r.sill, cols: 1, rows: 2, trimBits: 0, frame: FRAME.c, frameW: 0.07, group: 1, recess: 0.05 });
  k.m.paint(PALE, id, bw).wall(e, s0, s1, foot, last, 0, r.sill + from * r.pitch, o);
  k.m.paint(PALE);
  if (bottom < foot - 0.01) k.m.wall(e, s0, s1, bottom, foot, s0, 0, o);
  if (Math.max(t0, t1) > last + 0.01) k.m.wall(e, s0, s1, last, t0, s0, 0, o, t1);
  if (k.lod > 1) return;
  k.m.paint(FRAME);
  for (let i = 0; i <= n; i++) bar(k, e, s0 + i * bw - t, s0 + i * bw + t, bottom - 0.04, t0 + ((t1 - t0) * i) / n, o + 0.02);
  k.m.wall(e, s0, s1, t0 - 0.1, t0, 0, 0, o + 0.05, t1, t1 - 0.1);
  if (k.lod) return;
  if (bottom < foot - 0.1) bar(k, e, s0, s1, bottom - 0.04, bottom + 0.04, o + 0.02);
  for (let f = from; f < 3; f++) for (const y of [r.low + f * r.pitch, r.low + f * r.pitch + r.h]) bar(k, e, s0, s1, y - 0.04, y + 0.04, o + 0.02);
}

function pickets(k: MassSite, e: Edge, a: [number, number], b: [number, number], y: number) {
  const m = k.m, len = Math.hypot(b[0] - a[0], b[1] - a[1]), ds = (b[0] - a[0]) / len, dO = (b[1] - a[1]) / len;
  const box = (u0: number, u1: number, y0: number, y1: number, t: number) => {
    const sa = a[0] + ds * u0, sb = a[0] + ds * u1, oa = a[1] + dO * u0, ob = a[1] + dO * u1;
    m.ebox(e, Math.min(sa, sb) - Math.abs(dO) * t, Math.max(sa, sb) + Math.abs(dO) * t, y0, y1, Math.min(oa, ob) - Math.abs(ds) * t, Math.max(oa, ob) + Math.abs(ds) * t);
  };
  m.paint(WHITE);
  box(0, len, y + 0.95, y + 1.01, 0.04);
  const step = k.lod ? 0.5 : 0.17, n = Math.round(len / step);
  for (let i = 0; i <= n; i++) {
    const u = (len * i) / n;
    if (k.lod) {
      const P = (v: number, h: number) => at(e, a[0] + ds * v, h, a[1] + dO * v);
      const q = [P(u - 0.04, y - 0.2), P(u + 0.04, y - 0.2), P(u + 0.04, y + 0.95), P(u - 0.04, y + 0.95)];
      const nx = e.tx * dO + e.nx * ds, nz = e.tz * dO + e.nz * ds;
      m.faceTo(q, nx, 0, nz); m.faceTo(q, -nx, 0, -nz);
    } else box(u - 0.022, u + 0.022, y - 0.22, y + 0.95, 0.022);
  }
}

function battens(k: MassSite, w: Wall, top: (s: number) => number, skip: [number, number][]) {
  if (k.lod) return;
  const e = w.e, m = k.m.paint({ s: SURF.plain, c: shade(w.style.wall.c, 0.8) }), y0 = k.mass.y0 + 0.3;
  for (let s = 0.12; s < e.len - 0.05; s += 0.24) {
    if (skip.some(([a, b]) => s > a - 0.08 && s < b + 0.08)) continue;
    m.wall(e, s - 0.025, s + 0.025, y0, top(s), 0, 0, 0.012);
  }
}

function notch(k: MassSite, like: Win, w: Wall, outer: number, floors: number[], r: Rows, ac: boolean) {
  const e = w.e, m = k.m, L = e.len, o = off(k);
  const S = (d: number) => (outer ? d : L - d);
  const span = (d0: number, d1: number): [number, number] => (outer ? [d0, d1] : [L - d1, L - d0]);
  const [wa, wb] = span(1.2, L - 0.2), side = 0.3;
  battens(k, w, () => k.mass.y1, [[wa, wb], span(0.1, 1.11)]);
  strip(k, like, e, wa + side, 1, Math.round((wb - wa - 2 * side) * 100) / 100, r, 0, r.low, k.mass.y1, k.mass.y1);
  for (const [a, b] of [[wa, wa + side], [wb - side, wb]]) {
    m.paint(PALE).wall(e, a, b, r.low, k.mass.y1, 0, 0, o);
    if (k.lod > 1) continue;
    m.paint(FRAME);
    const s = a === wa ? a : b;
    bar(k, e, s - 0.05, s + 0.05, r.low - 0.04, k.mass.y1, o + 0.02);
    if (!k.lod) for (let f = 0; f < 3; f++) for (const y of [r.low + f * r.pitch, r.low + f * r.pitch + r.h]) bar(k, e, a, b, y - 0.04, y + 0.04, o + 0.02);
  }
  const [da, db] = span(0.18, 1.03);
  for (let f = 0; f < 3; f++) {
    const y = floors[f];
    if (f === 0 && ac) {
      if (k.lod) continue;
      const [a, b] = span(0.25, 1.0);
      m.paint({ s: SURF.metal, c: 0x9a9c98 }).relief(e, a, b, k.mass.y0 + 1.0, k.mass.y0 + 1.8, 0.12);
      m.paint({ s: SURF.plain, c: 0xc9ccca });
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) m.ebox(e, a + 0.08 + i * 0.22, a + 0.24 + i * 0.22, k.mass.y0 + 1.1 + j * 0.35, k.mass.y0 + 1.3 + j * 0.35, 0.12, 0.2);
      continue;
    }
    if (k.lod > 1) continue;
    m.paint(WHITE).wall(e, da - 0.08, db + 0.08, y, y + 2.08, 0, 0, o);
    m.paint({ s: SURF.plain, c: 0x8e8c84 }).wall(e, da, db, y, y + 2.0, 0, 0, o + 0.015);
    m.paint(SCREEN).wall(e, da + 0.1, db - 0.1, y + 1.0, y + 1.9, 0, 0, o + 0.03);
    m.wall(e, da + 0.1, db - 0.1, y + 0.15, y + 0.9, 0, 0, o + 0.03);
    if (k.lod) continue;
    m.paint({ s: SURF.plain, c: 0xb4b4ae });
    for (let i = 1; i < 6; i++) { const s = da + 0.1 + ((db - da - 0.2) * i) / 6; m.wall(e, s - 0.012, s + 0.012, y + 1.0, y + 1.9, 0, 0, o + 0.04); }
  }
  for (let f = 1; f < 3; f++) {
    const y = floors[f];
    m.paint(WHITE);
    if (k.lod > 1) { m.wall(e, 0, L, y - 0.16, y, 0, 0, DEPTH); continue; }
    m.ebox(e, 0, L, y - 0.16, y, 0, DEPTH);
    m.paint(DECK).faceTo([at(e, 0, y + 0.01, 0), at(e, L, y + 0.01, 0), at(e, L, y + 0.01, DEPTH), at(e, 0, y + 0.01, DEPTH)], 0, 1, 0);
    m.paint(JOIST).faceTo([at(e, 0, y - 0.17, 0), at(e, L, y - 0.17, 0), at(e, L, y - 0.17, DEPTH), at(e, 0, y - 0.17, DEPTH)], 0, -1, 0);
    if (!k.lod) m.ebox(e, 0, L, y - 0.34, y - 0.16, DEPTH - 0.2, DEPTH - 0.06);
    pickets(k, e, [S(0.03), DEPTH + 0.03], [S(L + 0.03), DEPTH + 0.03], y);
    pickets(k, e, [S(L + 0.03), 0.05], [S(L + 0.03), DEPTH + 0.03], y);
  }
  const p = S(L - 0.13);
  m.paint(FRAME);
  if (k.lod > 1) m.wall(e, p - 0.08, p + 0.08, k.mass.y0 - 0.4, k.mass.y1, 0, 0, DEPTH - 0.1);
  else m.ebox(e, p - 0.07, p + 0.07, k.mass.y0 - 0.4, k.mass.y1, DEPTH - 0.2, DEPTH - 0.06, 3);
  if (ac && !k.lod) {
    const c = (wa + wb) / 2, y = r.low + r.pitch;
    m.paint({ s: SURF.louver, c: 0xc8c6be }).ebox(e, c - 0.3, c + 0.3, y + 0.05, y + 0.45, 0, 0.4);
  }
}

function facade(k: MassSite) {
  const cap = k.model.masses.find((q) => q.part === 1), roof = cap && k.model.detail?.[k.model.masses.indexOf(cap)]?.roof;
  const walls = k.detail.walls, like = walls.flatMap((w) => w.fit?.panels ?? []).find((p) => p.win)?.win;
  if (!cap || !roof || !like) return;
  const q = k.mass, F = (q.y1 - q.y0) / 3;
  const cx = (q.box.minX + q.box.maxX) / 2, cz = (q.box.minZ + q.box.maxZ) / 2;
  const long = walls.reduce((a, b) => (b.e.len > a.e.len ? b : a)).e;
  const rows = (low: number, h: number, top = q.y1 - 0.12): Rows => {
    const pitch = Math.round(((top - h - low) / 2) * 100) / 100;
    return { low, pitch, h, sill: pitch - h - 0.05 };
  };
  const end = rows(q.y0 + 0.35, 1.45), gable = rows(q.y0 + 0.35, 1.55, q.y1 + 0.75), side = rows(q.y0 + 0.8, 1.3);
  const floors = [q.y0 + 0.1, q.y0 + F, q.y0 + 2 * F];
  let n = 0;
  for (const w of walls) {
    const e = w.e, L = e.len, along = Math.abs(e.tx * long.tx + e.tz * long.tz) > 0.9;
    if (along && L > 10) {
      const door = k.doors.find((d) => d.wall === w), c = door ? door.s : L / 2;
      for (const s of [-1, 1]) {
        strip(k, like, e, c + s * 3.5 - 1.8, 3, 1.2, side, 0, q.y0 + 0.3, q.y1, q.y1);
        if (k.lod) continue;
        const u = c + s * 3.5 + 1.2 * s, y = side.low + (s > 0 ? 2 : 1) * side.pitch + 0.06;
        k.m.paint({ s: SURF.plain, c: 0xc4c3bd }).relief(e, u - 0.3, u + 0.3, y, y + 0.38, 0.38);
        k.m.paint({ s: SURF.louver, c: 0x77797a }).wall(e, u - 0.24, u + 0.24, y + 0.06, y + 0.32, 0, 0, 0.39);
      }
      if (!door) strip(k, like, e, c - 0.5, 1, 1.0, side, 0, q.y0 + 0.3, q.y1, q.y1);
      else {
        const low = door.ground + door.rise + door.h + 0.3, pitch = Math.round(((q.y1 - 0.12 - low + 0.35) / 3) * 100) / 100;
        strip(k, like, e, c - 0.6, 1, 1.2, { low, pitch, h: pitch - 0.35, sill: 0.3 }, 0, low, q.y1, q.y1);
      }
      if (k.lod < 2) for (const s of [c - 5.8, c + 5.8]) {
        if (s < 0.3 || s > L - 0.3) continue;
        k.m.paint(GUTTER);
        if (k.lod) { k.m.wall(e, s - 0.05, s + 0.05, q.y0, q.y1, 0, 0, 0.08); continue; }
        k.m.relief(e, s - 0.045, s + 0.045, q.y0 + 0.1, q.y1 - 0.1, 0.1);
        k.m.beam(at(e, s, q.y1 - 0.1, 0.06), at(e, s, roof.eave - 0.55, 1.35), 0.08);
        k.m.beam(at(e, s, q.y0 + 0.12, 0.06), at(e, s, q.y0 - 0.05, 0.4), 0.08);
      }
      battens(k, w, () => q.y1, [[c - 5.3, c - 1.7], [c + 1.7, c + 5.3], door ? [c - 0.7, c + 0.7] : [c - 0.5, c + 0.5]]);
      if (door && k.lod < 2) stoop(k, w);
    } else if (!along && L > 4.5) {
      const g = roof.walls.find((x) => x.e.nx * e.nx + x.e.nz * e.nz > 0.9);
      const half = g ? g.e.len / 2 : 6.5, peak = g ? Math.max(...g.pts.map((p) => p[1])) : roof.top;
      const under = (s: number) => Math.max(q.y1, peak - 0.3 - ((peak - roof.eave) * Math.abs(s - L / 2)) / half);
      for (const s of [-0.72, 0.72]) {
        const a = L / 2 + s - 0.6;
        strip(k, like, e, a, 1, 1.2, gable, 0, gable.low, under(a), under(a + 1.2));
      }
      battens(k, w, (s) => under(s) + 0.4, [[L / 2 - 1.32, L / 2 + 1.32]]);
      if (k.close) plate(k, e, L / 2, gable.low + gable.h + 0.6);
    } else if (!along && L > 2) {
      const mid = at(e, L / 2, 0), d = (mid[0] - cx) * e.tx + (mid[2] - cz) * e.tz;
      notch(k, like, w, d > 0 ? 1 : 0, floors, end, n++ % 3 === 0);
    } else if (along) battens(k, w, () => q.y1, []);
  }
}

function stoop(k: MassSite, w: Wall) {
  for (const d of k.doors) if (d.wall === w) {
    const f = K.stoop(k, d, { width: 2.8, landing: 1.5, rails: 'none' });
    if (f && !k.col && k.lod < 2) {
      const e = w.e, m = k.m.paint(WHITE), t = k.lod ? 0.07 : 0.045, low = d.ground + (f.top - d.ground) / Math.ceil(d.rise / 0.17);
      for (const s of [f.s0 + 0.08, f.s1 - 0.08]) {
        const pts: [number, number][] = [[0.05, f.top], [f.landing, f.top], [f.end - 0.12, low]];
        for (const h of k.lod ? [0.9] : [0.9, 0.5]) for (let i = 0; i < 2; i++) m.beam(at(e, s, pts[i][1] + h, pts[i][0]), at(e, s, pts[i + 1][1] + h, pts[i + 1][0]), t);
        for (const [o, y] of [[0.15, f.top], pts[1], pts[2]]) m.beam(at(e, s, y, o), at(e, s, y + 0.9, o), t);
      }
    }
    K.entrance(k, d, { kind: 'casing', width: 0.1, d: 0.08, color: FRAME });
  }
}

const DIGITS: Record<string, number[]> = {"0":[46,78,42,91,29,81,31,76,42,91,30,99,25,84,29,81,30,99,16,99,21,84,25,84,16,99,4,91,17,81,21,84,4,91,0,78,15,76,17,81,0,78,0,22,15,24,15,76,0,22,4,9,17,19,15,24,4,9,16,1,21,16,17,19,16,1,30,1,25,16,21,16,30,1,42,9,29,19,25,16,42,9,46,22,31,24,29,19,46,22,46,78,31,76,31,24],"1":[11,68,21,81,31,104,1,80,21,81,18,0,34,0,31,104],"2":[14,76,17,82,6,93,1,83,17,82,21,84,18,100,6,93,21,84,26,84,31,99,18,100,26,84,29,82,42,91,31,99,29,82,31,77,46,78,42,91,31,77,29,72,44,67,46,78,29,72,0,12,15,9,44,67,0,12,0,0,15,15,15,9,0,0,46,0,46,15,15,15]};
function plate(k: MassSite, e: Edge, c: number, y: number) {
  const m = k.m;
  m.paint(WHITE).wall(e, c - 0.075, c + 0.075, y - 0.3, y + 0.3, 0, 0, 0.03);
  m.paint({ s: SURF.plain, c: 0x2f2c29 }).wall(e, c - 0.065, c + 0.065, y - 0.29, y + 0.29, 0, 0, 0.036);
  m.paint(WHITE);
  const u = 0.0011;
  [...'2102'].forEach((ch, i) => {
    const q = DIGITS[ch], a = c - 23 * u, y0 = y + 0.155 - i * 0.14;
    const V = (j: number) => { const p = at(e, a + q[j] * u, y0 + q[j + 1] * u, 0.042); return m.v(p[0], p[1], p[2], e.nx, 0, e.nz, 0, 0); };
    for (let j = 0; j < q.length; j += 8) m.q(V(j), V(j + 2), V(j + 4), V(j + 6));
  });
}

function vents(k: MassSite) {
  const [cx, cz] = k.model.c, roof = k.detail.roof;
  k.m.paint({ s: SURF.plain, c: 0x9a9b9a });
  for (const x of [-5.8, 5.8]) for (const z of [-4, -1.2, -0.4, 0.4, 1.2, 4]) k.m.cyl(cx + x, roof.heightAt(cx + x, cz + z) - 0.15, cz + z, 0.18, 0.18, 0.55, 6);
}

function fascia(k: MassSite) {
  const roof = k.detail.roof, wall = k.detail.style.wall, under: Surf = { s: SURF.plain, c: shade(wall.c, 0.7) };
  const rise = Math.max(0.5, roof.top - roof.eave);
  const drop = (p: P3, rake: boolean) => (rake ? 0.4 + 0.6 * Math.max(0, (p[1] - roof.eave) / rise) : 0.4);
  for (const { q, rake, inner } of roof.eaves) {
    const dn = (p: P3): P3 => [p[0], p[1] - drop(p, rake), p[2]];
    if (k.lod === 1) k.m.paint(under).faceTo(q.map((p): P3 => [p[0], p[1] - 0.18, p[2]]), 0, -1, 0);
    if (inner) continue;
    const a = q[3], b = q[2];
    let ox = a[0] - q[0][0], oz = a[2] - q[0][2];
    const l = Math.hypot(ox, oz) || 1; ox /= l; oz /= l;
    const out = (p: P3, d: number): P3 => [p[0] + ox * d, p[1], p[2] + oz * d];
    let A = out(a, 0.03), B = out(b, 0.03);
    let e = edgeAB([A[0], A[2]], [B[0], B[2]]);
    if (e.nx * ox + e.nz * oz < 0) { [A, B] = [B, A]; e = edgeAB([A[0], A[2]], [B[0], B[2]]); }
    const da = drop(A, rake), db = drop(B, rake);
    k.m.paint(wall).wall(e, 0, e.len, A[1] - da, A[1] - 0.2, 0, A[1] - da - roof.eave, 0, B[1] - 0.2, B[1] - db);
    k.m.paint(FRAME).wall(e, 0, e.len, A[1] - 0.2, A[1] + 0.03, 0, 0, 0, B[1] + 0.03, B[1] - 0.2);
    if (!rake && e.len > 10) k.m.paint(GUTTER).relief(e, 0, e.len, A[1] - 0.34, A[1] - 0.2, 0.13, k.lod > 0);
    if (rake && !k.lod && A[1] > B[1]) {
      const hi = A[1] > B[1] ? 0 : e.len, dir = hi ? -1 : 1, y = Math.max(A[1], B[1]);
      const s0 = hi + dir * 0.25, s1 = hi + dir * 0.65;
      k.m.paint({ s: SURF.louver, c: 0x6f7064 }).wall(e, Math.min(s0, s1), Math.max(s0, s1), y - 0.8, y - 0.36, 0, 0, 0.03);
    }
    if (k.lod) continue;
    if (rake) {
      k.m.paint({ s: SURF.plain, c: shade(wall.c, 0.8) });
      for (let s = 0.12; s < e.len; s += 0.24) {
        const f = s / e.len, y = A[1] + (B[1] - A[1]) * f;
        k.m.wall(e, s - 0.025, s + 0.025, y - (da + (db - da) * f), y - 0.2, 0, 0, 0.012);
      }
    }
    const C = out(a, -0.15), D = out(b, -0.15);
    k.m.paint(under);
    k.m.faceTo([dn(A), dn(B), dn(out(B, -0.18)), dn(out(A, -0.18))], 0, -1, 0);
    k.m.faceTo([dn(C), dn(D), [D[0], D[1] - 0.15, D[2]], [C[0], C[1] - 0.15, C[2]]], -ox, 0, -oz);
  }
}

export default {
  id: 'osm:way/174718443',
  keepCorrections: true,
  arrange(city, model, reg) {
    K.prepare(city, model, reg, { doors: 'all', noSign: true });
    const low = model.detail?.[model.masses.findIndex((q) => q.part === 0)];
    if (low) {
      for (const st of [low.style, ...low.walls.map((w) => w.style)]) { st.cornice = 0; st.bands = false; }
      const y = low.roof.eave, wall = low.style.wall;
      low.roof = { ...low.roof, slab: { strips: [], depth: 0, y0: y, y1: y, side: wall, under: wall } };
    }
    for (const d of model.detail ?? []) for (const w of d.walls) for (const p of w.fit?.panels ?? []) if (p.win) { p.id = 0; p.wall = w.style.wall; }
  },
  draw(k) {
    if (k.mass.part === 0) facade(k);
    else if (k.mass.part === 1 && k.lod < 2) { fascia(k); vents(k); }
  },
  collide(k) {
    if (k.mass.part === 0) for (const d of k.doors) stoop(k, d.wall);
  },
} satisfies Site;
