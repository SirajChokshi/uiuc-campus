import { FRINGE, MIX_SOIL, Plant as Tuft, SCRUB, plant as tuft, vert } from '../../infra/earthworks/shared.ts';
import { area, clamp, cleanRing, lerp, noise, rng, segX, smooth } from '../../util.ts';
import { groundAt, stretchesOf, type Half, type Section } from '../course.ts';
import { crosses } from '../water.ts';
import { creekPanel, creekWeather, creekWeatherOf, type CreekWeather } from '../kit/ext-materials.ts';
import { RIM, SHORE, banks, bridges, rails, paint, quad, surface, type BankAt, type Bridge, type Channel, type Creek, type Finish, type Kit, type Profile, type Run, type Segment, type Side, type Sink, type V3, type XZ } from '../kit/index.ts';

const SIDES: Side[] = ['left', 'right'];
const CONCRETE: Finish = { layer: 'concrete', k: 0.95, wear: 0.55 };
const DARK: Finish = { layer: 'painted', tint: 0x34383a, wear: 0.3 };
const TRUSS: Finish = { layer: 'painted', tint: 0x74402c, wear: 0.35 };
const BED: Finish = { layer: 'earth', k: 0.7 };
const GRASS: Finish = { layer: 'turf', ground: 'grass' };
const MUD: Finish = { layer: 'earth', ground: 'dirt', k: 0.8 };

const up = (p: V3, h: number): V3 => [p[0], p[1] + h, p[2]];
const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

type Span = [number, number, number, number, number];

const throat = (len: number): [number, number] => { const w = Math.min(1.7, len / 2 - 0.8); return [len / 2 - w, len / 2 + w]; };

interface Shape {
  half: number; run: number;
  mouth: number;
  rough?: number;
  spans?: Span[];
  open?: number;
  hidden?: number;
  straight?: boolean;
  extra?(at: BankAt): { half?: number; run?: number };
}

function clearance(x: number, z: number, nx: number, nz: number, [ax, az, bx, bz, hw]: Span, pad: number) {
  const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
  for (let d = 0.4; d < 10; d += 0.1) {
    const px = x + nx * d - ax, pz = z + nz * d - az, t = px * ux + pz * uz, off = Math.abs(pz * ux - px * uz);
    if (off < hw + pad && ((t < 0.9 && t > -6) || (t > L - 0.9 && t < L + 6))) return d - 0.1;
  }
  return 99;
}

function onSpan([ax, az, bx, bz, hw]: Span, x: number, z: number, nx: number, nz: number) {
  const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, t = (x - ax) * ux + (z - az) * uz, c = nx * ux + nz * uz;
  return { L, hw, t, c, out: Math.abs((z - az) * ux - (x - ax) * uz) - hw, to: (at: number) => (at - t) / c };
}

const CURVE: [number, number][] = [[0.12, 0.1], [0.3, 0.3], [0.5, 0.55], [0.7, 0.78], [0.86, 0.93], [1, 1]];

const CUT: [number, number][] = [[0.14, 0.12], [0.32, 0.32], [0.5, 0.53], [0.68, 0.73], [0.85, 0.92], [1, 1]];

function ditch(key: string, o: Shape) {
  return (at: BankAt): Profile => {
    const k = at.side === 'left' ? 0 : 1, S = stretchesOf(key)[at.stretch], st = S.reach.st[S.i0 + Math.round(at.s / (S.reach.st[S.i0 + 1].s - S.reach.st[S.i0].s))];
    if (at.s < (o.hidden ?? 0)) return { edge: 'natural', shift: -5, run: 0.15, bare: true };
    const ex = o.extra?.(at) ?? {}, amp = o.rough ?? 0.5;
    const wob = noise(at.s / 9, k * 7, at.stretch + 3) - 0.5, fine = noise(at.s / 3.3, k * 5 + 2, at.stretch + 9) - 0.5;
    let half = (ex.half ?? o.half) + (wob * 0.8 + fine * 0.7) * amp, run = (ex.run ?? o.run) + (o.straight ? 0 : wob * 1.4);
    let wall = 0;
    const end = Math.min(o.open === 0 ? 99 : at.s, o.open === 1 ? 99 : at.len - at.s);
    if (end < 12) {
      half = lerp(o.mouth + (o.straight ? 0.25 : 0.45) * clamp(end / 4.5, 0, 1), half, smooth(4, o.straight ? 7 : 11, end));
      if (!o.straight) run = lerp(run * 0.6, run, smooth(4, 12, end));
      wall = end < 1 ? 1 : end < 3 ? 0.62 : 0;
    }
    const g = k ? 1 : -1, nx = st.nx * g, nz = st.nz * g, room = at.half + at.room;
    for (const sp of o.spans ?? []) {
      const S0 = onSpan(sp, at.x, at.z, nx, nz), ahead = S0.c > 0;
      if (S0.out > 14 || S0.t < -8 || S0.t > S0.L + 8 || Math.abs(S0.c) < 0.5) continue;
      const hold = Math.max(0.6, S0.to(throat(S0.L)[ahead ? 1 : 0]));
      const out = onSpan(sp, at.x + nx * hold, at.z + nz * hold, nx, nz).out;
      if (out < 1.2) {
        const most = clearance(at.x, at.z, nx, nz, sp, 0.3);
        half = Math.min(hold, Math.max(0.6, most - 0.3)); wall = 1;
        run = Math.max(0.15, Math.min(0.3, most - half));
        continue;
      }
      const w = 1 - smooth(1.2, 8, out);
      half = lerp(half, hold, w);
      let most = 99;
      for (const e of [-0.8, 0, 0.8]) most = Math.min(most, clearance(at.x + st.nz * e, at.z - st.nx * e, nx, nz, sp, 0.4));
      half = Math.min(half, Math.max(0.6, most - 0.4));
      run = Math.min(run, 1.3 + (out - 1.2) * 0.55, Math.max(0.3, most - half));
      if (out < 3.6) wall = Math.max(wall, lerp(0.6, 0.3, smooth(1.2, 3.6, out)));
    }
    half = clamp(half, Math.min(0.6, at.half), Math.max(at.half, room - 0.4));
    if (wall >= 1) run = Math.min(run, 0.35);
    else if (wall > 0 && end < 12) run = Math.min(run, 0.6 + (1 - wall) * run * 1.3);
    run = Math.min(Math.max(0.15, room - half), Math.max(0.15, run));
    const H = Math.max(0.3, groundAt(st, k, half + run) - at.level);
    let shape: [number, number | null, boolean?][];
    if (wall > 0) {
      const h0 = wall >= 1 ? H : H * wall;
      shape = [[0.02, h0, true], ...CURVE.slice(1).map(([f, u], i): [number, number | null] => [lerp(0.02, run, f), i === 4 ? null : lerp(h0, H, u)])];
    } else shape = (o.straight ? CUT : CURVE).map(([f, u], i) => [f * run, i === 5 ? null : u * H]);
    return { edge: 'natural', shift: half - at.half, shape, faces: [wall > 0 ? CONCRETE : MUD, GRASS, GRASS, GRASS, GRASS, GRASS], bed: BED };
  };
}

function shade(k: Kit, f: Finish, q: V3[], n: V3, lo: number, hi = lo) {
  paint(k, f);
  const flat = Math.abs(n[1]) > 0.7, l = Math.hypot(n[0], n[2]) || 1;
  quad(k, q, n, q.map((p) => (flat ? [p[0], p[2]] : [(p[0] * n[2] - p[2] * n[0]) / l, p[1]])), undefined, (i) => k.shade(f.tint ?? 0xffffff, (f.k ?? 1) * (i < 2 ? lo : hi)));
}

const aged = (c: Creek, water: number): CreekWeather => creekWeatherOf(c, { water, age: 0.75, damp: 0.4, flood: 0.7 });

function cast(k: Kit, w: CreekWeather, A: V3, B: V3, ha: number, hb: number, n: V3, fine = false) {
  if ((B[0] - A[0]) * n[2] - (B[2] - A[2]) * n[0] < 0) { [A, B] = [B, A]; [ha, hb] = [hb, ha]; }
  creekPanel(k, 'concrete', w, A[0], A[2], B[0], B[2], A[1], ha, { lo1: B[1], hi1: hb, detail: fine ? 2 : 1, step: fine ? 0.9 : 2.5 });
}

function parapet(k: Kit, line: { p: XZ; back: XZ; lo: number; hi: number }[], thick: number, w: CreekWeather, fine = false) {
  const f = CONCRETE, F = (i: number, y: number, d = 0): V3 => [line[i].p[0] + line[i].back[0] * d, y, line[i].p[1] + line[i].back[1] * d];
  const from = k.n;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], n: V3 = [-(a.back[0] + b.back[0]) / 2, 0, -(a.back[1] + b.back[1]) / 2];
    shade(k, f, [F(i, a.hi, -0.04), F(i + 1, b.hi, -0.04), F(i + 1, b.hi, thick), F(i, a.hi, thick)], [0, 1, 0], 1.05);
    shade(k, f, [F(i, a.hi - 0.5, thick), F(i + 1, b.hi - 0.5, thick), F(i + 1, b.hi, thick), F(i, a.hi, thick)], [-n[0], 0, -n[2]], 0.8, 0.95);
  }
  for (const [i, j] of [[0, 1], [line.length - 1, line.length - 2]]) {
    const a = line[i], b = line[j];
    if (a.hi - a.lo < 0.6) continue;
    shade(k, f, [F(i, a.lo, -0.04), F(i, a.lo, thick), F(i, a.hi, thick), F(i, a.hi, -0.04)], [a.p[0] - b.p[0], 0, a.p[1] - b.p[1]], 0.6, 1);
  }
  creekWeather(k, from, w, 'concrete');
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1];
    cast(k, w, F(i, a.lo, -0.04), F(i + 1, b.lo, -0.04), a.hi, b.hi, [-a.back[0], 0, -a.back[1]], fine);
  }
}

const walled = (h: Half) => h.riser[SHORE];
const onSec = (q: Section, k: number, d: number): XZ => { const g = k ? 1 : -1; return [q.st.x + q.st.nx * g * d, q.st.z + q.st.nz * g * d]; };

type Mouth = { F: number; sod: number };

function revet(c: Creek, r: Run, mouths: (Mouth | undefined)[] = []) {
  const S = r.secs;
  for (const k of [0, 1]) for (let i = 0; i < S.length; i++) {
    if (!walled(S[i].halves[k])) continue;
    let j = i;
    while (j + 1 < S.length && walled(S[j + 1].halves[k])) j++;
    const line: Parameters<typeof parapet>[1] = [];
    for (let m = Math.max(0, i - 1); m <= Math.min(S.length - 1, j + 1); m++) {
      const q = S[m], h = q.halves[k], g = k ? 1 : -1, on = walled(h), back: XZ = [q.st.nx * g, q.st.nz * g];
      const into = m === 0 ? 0.3 : m === S.length - 1 ? -0.3 : 0, p = onSec(q, k, h.o[SHORE]);
      const post = { p: [p[0] + q.st.nz * into, p[1] - q.st.nx * into] as XZ, back, lo: q.level - 0.4, hi: on ? h.y[SHORE + 1] + 0.05 : q.level - 0.05 };
      const mouth = into ? mouths[m ? 1 : 0] : undefined;
      if (!mouth || !on) { line.push(post); continue; }
      const n = S[m ? m - 1 : 1], nh = n.halves[k], t = mouth.F / Math.abs(n.s - q.s), e = onSec(n, k, nh.o[SHORE]), sg = Math.sign(into);
      const gate = { ...post, p: [lerp(p[0], e[0], t), lerp(p[1], e[1], t)] as XZ, hi: lerp(post.hi, walled(nh) ? nh.y[SHORE + 1] + 0.05 : n.level - 0.05, t) };
      const hid = { ...post, p: [gate.p[0] - q.st.nz * sg * 0.2, gate.p[1] + q.st.nx * sg * 0.2] as XZ, hi: Math.min(gate.hi, mouth.sod - 0.08) };
      if (m) line.push(gate, hid); else line.push(hid, gate);
    }
    const m = S[(i + j) >> 1].st;
    const w = aged(c, S[i].level);
    if (line.length > 1) c.draw(m.x, m.z, (o) => { if (!o.lod) parapet(o.mid, line, 0.3, w); });
    i = j;
  }
}

function culvert(c: Creek, r: Run, end: 0 | 1): Mouth {
  r.ownEnd(end);
  const q = r.secs[end ? r.secs.length - 1 : 0], g = end ? -1 : 1, ix = q.st.nz * g, iz = -q.st.nx * g, L = q.level;
  const P = (d: number, into: number, y: number): V3 => [q.st.x + q.st.nx * d + ix * into, y, q.st.z + q.st.nz * d + iz * into];
  const [A, B] = q.halves, w0 = -A.o[SHORE], w1 = B.o[SHORE];
  const ground = (d: number, into: number) => { const p = P(d, into, 0); return c.grade(p[0], p[2]); };
  const way = (d: number, into: number, pad: number) => { const p = P(d, into, 0); return c.onWay(p[0], p[2], pad); };
  let F = 0.95;
  while (F > 0.45 && [w0, 0, w1].some((d) => way(d, F + 0.3, 0.4))) F -= 0.15;
  const l0 = Math.min(w0 - 0.4, -A.o[RIM] - 0.1), r1 = Math.max(w1 + 0.4, B.o[RIM] + 0.1);
  const behind = Math.max(...[l0, 0, r1].flatMap((d) => [ground(d, -0.2), ground(d, -0.6)]), A.y[RIM], B.y[RIM]);
  const top = Math.max(L + 0.8, behind + 0.08), roof = Math.min(top - 0.32, L + 1.3), foot = L - 0.45, back = -0.15, T = F - 0.32;
  const a0 = w0 + 0.12, a1 = w1 - 0.12;
  const lid = [P(l0, back, top), P(r1, back, top), P(r1, F, top), P(l0, F, top)];
  c.platform(lid.map((p): XZ => [p[0], p[2]]), top - 0.04);
  c.wall([P(l0, F - 0.1, foot), P(r1, F - 0.1, foot)], top - foot - 0.05, 0.2);
  const W = aged(c, L);
  c.draw(q.st.x, q.st.z, (o) => {
    const k = o.mid, N: V3 = [ix, 0, iz];
    const face = (d0: number, d1: number, y0: number, y1: number, into: number, lo = 0.55, hi = 1, f = CONCRETE) => shade(k, f, [P(d0, into, y0), P(d1, into, y0), P(d1, into, y1), P(d0, into, y1)], N, lo, hi);
    const dark: Finish = { layer: 'matte', tint: 0x0c0d0c, wear: 0 };
    const turf = surface(o, A.fin[RIM - 1] ?? GRASS, q.st.x, q.st.z), G = (d: number, e = 0.9) => P(d, back - e, ground(d, back - e) - 0.03);
    const sod = (A: V3, B: V3, C: V3, D: V3) => quad(turf, [A, B, C, D], [0, 1, 0], [A, B, C, D].map((v) => [v[0], v[2]]), [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]]);
    const y = top - 0.06;
    sod(P(l0, T, y), P(r1, T, y), P(r1, back, y), P(l0, back, y));
    sod(P(l0, back, y), P(r1, back, y), G(r1), G(l0));
    for (const d of [l0, r1]) {
      const e = d + Math.sign(d) * 0.8, E = (into: number) => P(e, into, ground(e, into) - 0.03);
      sod(P(d, T, y), P(d, back, y), E(back), E(T));
      sod(P(d, back, y), G(d), G(e), E(back));
      if (!o.lod) quad(turf, [P(d, T, y), E(T), P(e, T, ground(e, T) - 0.3), P(d, T, Math.min(y, ground(d, T)) - 0.3)], N, [[0, 0], [0.8, 0], [0.8, 0.3], [0, 0.3]], [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]]);
    }
    if (o.lod) {
      face(l0, r1, foot, top, F);
      face(a0, a1, foot, roof, F + 0.04, 1, 1, dark);
      return;
    }
    cast(k, W, P(l0, F, foot), P(a0, F, foot), top, top, N, true); cast(k, W, P(a1, F, foot), P(r1, F, foot), top, top, N, true);
    const from = k.n;
    face(a0, a1, roof, top, F, 0.85, 1);
    shade(k, CONCRETE, [P(l0, F, top), P(r1, F, top), P(r1, T, top), P(l0, T, top)], [0, 1, 0], 1);
    shade(k, CONCRETE, [P(l0, T, top - 0.4), P(r1, T, top - 0.4), P(r1, T, top), P(l0, T, top)], [-ix, 0, -iz], 0.8, 1);
    for (const [d, s] of [[l0, -1], [r1, 1]]) shade(k, CONCRETE, [P(d, T, foot), P(d, F, foot), P(d, F, top), P(d, T, top)], [q.st.nx * s, 0, q.st.nz * s], 0.6, 0.95);
    const deep = 0.03;
    for (const [d, s] of [[a0, 1], [a1, -1]]) shade(k, CONCRETE, [P(d, deep, foot), P(d, deep, roof), P(d, F, roof), P(d, F, foot)], [q.st.nx * s, 0, q.st.nz * s], 0.08, 0.6);
    shade(k, CONCRETE, [P(a0, deep, roof), P(a1, deep, roof), P(a1, F, roof), P(a0, F, roof)], [0, -1, 0], 0.06, 0.45);
    face(a0, a1, foot, roof, deep, 1, 1, dark);
    creekWeather(k, from, W, 'concrete');
    paint(k, CONCRETE, 1.05).strut(P(l0 - 0.03, F - 0.16, top + 0.03), P(r1 + 0.03, F - 0.16, top + 0.03), 0.4, 0.1, 0.02);
  });
  return { F, sod: top - 0.06 };
}

function armour(c: Creek, F: banks.BankFace, seed: number, size = 0.45) {
  const R = rng(seed), list: { x: number; y: number; z: number; o: banks.StoneOptions }[] = [], pitch = size * 0.72;
  for (let s = F.s0 + 0.1; s < F.s1; s += pitch) {
    const [a, b] = F.span(s), n = Math.max(1, Math.round((b - a) / pitch));
    for (let j = 0; j < n; j++) {
      const t = clamp(s + (R() - 0.5) * pitch * 0.8, F.s0, F.s1), f = (j + 0.15 + R() * 0.7) / n, d = lerp(a, b, f), [x, z] = F.at(t, d);
      const e = smooth(0, 1.8, Math.min(t - F.s0, F.s1 - t)), top = (0.4 + 0.6 * e) * (0.8 + 0.4 * noise(x / 2, z / 2, seed));
      const keep = R(), len = size * lerp(1.25, 0.8, f) * (0.7 + 0.6 * R()) * (0.75 + 0.25 * e), u = R(), v = R(), w = R();
      if (keep > 1 - smooth(top - 0.25, top + 0.05, f) || F.skip?.(t)) continue;
      const y = F.y(x, z, t, d), [x2, z2] = F.at(t, d + 0.3), run = Math.hypot(x2 - x, z2 - z) || 1, g = clamp((F.y(x2, z2, t, d + 0.3) - y) / run, 0, 1.2) * 0.7;
      list.push({ x, y, z, o: { size: len, shape: w < 0.4 ? 'slab' : 'block', up: [(-(x2 - x) / run) * g + (u - 0.5) * 0.7, 1, (-(z2 - z) / run) * g + (v - 0.5) * 0.7], flat: 0.85 + v * 0.4, bury: 0.35 + u * 0.15, water: F.water(t), detail: len > size * 1.05 ? 1 : 0, surface: 'pale', seed: Math.floor(w * 1e6) } });
    }
  }
  if (!list.length) return;
  c.draw(list[0].x, list[0].z, (o) => {
    if (o.lod) return;
    for (const { x, y, z, o: st } of list) {
      if (st.size > size * 1.6) banks.stone(o.flat, x, y, z, st);
      else if (o.near) banks.stone(o.fine(x, z), x, y, z, st);
    }
  });
}

function riprap(c: Creek, r: Run, s0: number, s1: number, reach: number, only?: Side) {
  for (const side of only ? [only] : SIDES) armour(c, banks.faceOf(c, r, side, { s0, s1, d0: -0.4, d1: reach }), Math.round(s0 * 7) + (side === 'left' ? 1 : 2));
}

function rough(c: Creek, r: Run, o: { s0?: number; s1?: number; d1?: number; every?: number } = {}) {
  const { s0 = 3, s1 = r.len - 3, d1 = 1.8, every = 1.4 } = o;
  for (const side of SIDES) {
    const R = c.rng(`rough${r.index}${side}${s0}`);
    for (let s = s0; s < s1; s += every * (0.6 + R() * 0.8)) {
      const b = r.bank(s, side), [x, y, z] = b.at(lerp(0.3, Math.max(0.3, Math.min(d1, b.rim - b.shore - 0.4)), R()));
      if (c.onWay(x, z, 1.3) || walled(b.half)) continue;
      c.plant('grasses', x, z, { y: y - 0.1, w: 1.1, h: 0.8, tone: 1 });
    }
  }
}

function take(c: Creek, b: Bridge) {
  b.claim();
  for (let t = 0; t <= b.len; t += 1.5) { const p = b.at(t); c.removeTrees(p[0], p[2], b.half[0] + 2.5); }
  const a = -b.half[0] - 0.6, e = b.half[1] + 0.6;
  c.clearGrass([b.at(-0.6, a), b.at(b.len + 0.6, a), b.at(b.len + 0.6, e), b.at(-0.6, e)].map((p): XZ => [p[0], p[2]]));
}

function follow(k: Kit, b: Bridge, t0: number, t1: number, o: number, h: number, w: number, d: number, n = 4) {
  for (let i = 0; i < n; i++) k.strut(b.at(lerp(t0, t1, i / n), o, h), b.at(lerp(t0, t1, (i + 1) / n), o, h), w, d);
}

function slab(c: Creek, o: Sink, b: Bridge, x: number, z: number, extra: number, depth: number) {
  const mid = (b.half[1] - b.half[0]) / 2, w = b.half[0] + b.half[1] + extra, n = o.lod ? 1 : 10, l = mid - w / 2, r = mid + w / 2, lift = 0.045;
  follow(paint(o.big, CONCRETE, 0.95), b, 0, b.len, mid, lift - 0.012 - depth / 2, w, depth, o.lod ? 1 : 3);
  const g = surface(o, { layer: 'concrete', ground: 'concrete', k: 0.95 }, x, z);
  g.bias = 6;
  const top = (A: V3, B: V3, C: V3, D: V3) => quad(g, [A, B, C, D], [0, 1, 0], [A, B, C, D].map((v) => [v[0], v[2]]));
  for (let i = 0; i < n; i++) { const t0 = (b.len * i) / n, t1 = (b.len * (i + 1)) / n; top(b.at(t0, l, lift), b.at(t1, l, lift), b.at(t1, r, lift), b.at(t0, r, lift)); }
  if (o.lod) return;
  for (const [t, s] of [[0, -1], [b.len, 1]]) {
    const E = (off: number, d: number): V3 => { const p = b.at(t + s * d, off, lift); if (d) p[1] = c.grade(p[0], p[2]) + 0.02; return p; };
    const m = 4;
    for (let i = 0; i < m; i++) { const u = lerp(-b.half[0] + 0.1, b.half[1] - 0.1, i / m), v = lerp(-b.half[0] + 0.1, b.half[1] - 0.1, (i + 1) / m); top(E(u, 0), E(u, 0.6), E(v, 0.6), E(v, 0)); }
  }
}

function abut(c: Creek, o: Sink, b: Bridge, depth: number, open: [number, number]) {
  if (o.lod) return;
  const mid = (b.half[1] - b.half[0]) / 2, w = b.half[0] + b.half[1] + 0.6;
  for (const [t0, t1] of [[-0.1, open[0] + 0.05], [open[1] - 0.05, b.len + 0.1]]) {
    const p = b.at((t0 + t1) / 2, mid, -depth), low = Math.min(c.ground(p[0], p[2]), c.water(p[0], p[2])) - 0.4, h = p[1] - low;
    const q = b.at(t1, mid, -depth), m = b.at(t0, mid, -depth);
    paint(o.mid, CONCRETE, 0.85).strut([m[0], low + h / 2, m[2]], [q[0], low + h / 2, q[2]], w, h);
  }
}

function member(k: Kit, a: V3, b: V3, s: number) { k.strut(a, b, s, s); }

function alleyBridge(c: Creek, b: Bridge) {
  const [x, , z] = b.at(b.len / 2), depth = 0.42;
  take(c, b);
  c.draw(x, z, (o) => {
    slab(c, o, b, x, z, 0.6, depth);
    abut(c, o, b, depth, throat(b.len));
    for (const s of [0, 1]) {
      const off = (s ? 1 : -1) * (b.half[s] + 0.15);
      follow(paint(o.mid, CONCRETE, 1.05), b, 0, b.len, off, 0.08, 0.3, 0.22, o.lod ? 1 : 3);
      const k = paint(o.mid, DARK), n = 3;
      follow(k, b, 0.1, b.len - 0.1, off, 0.98, 0.07, 0.07, o.lod ? 1 : 3);
      if (!o.lod) follow(k, b, 0.1, b.len - 0.1, off, 0.58, 0.05, 0.05, 3);
      for (let i = 0; i <= n; i++) {
        const t = lerp(0.14, b.len - 0.14, i / n);
        member(k, b.at(t, off, 0.15), b.at(t, off, 1.01), 0.08);
        if (o.near) paint(o.fine(x, z), DARK).strut(b.at(t - 0.09, off, 0.2), b.at(t + 0.09, off, 0.2), 0.18, 0.03);
      }
    }
  });
}

type Deck = Pick<Bridge, 'len' | 'half' | 'at'>;

const dressed = (c: Creek) => c.quality !== 'low' && banks.styleFor(c).ground === 'blend';

function bush(o: Sink, [x, y, z]: V3, size: number, R: () => number) {
  const k = o.own(SCRUB), cell = R() < 0.5 ? Tuft.Leaves : Tuft.LeavesAlt;
  tuft(k, x, y - 0.3 * size, z, Tuft.Bramble, R() * 6.28, 1.3 * size, 1.4, 0.85);
  for (let i = 0; i < 5 + size * 3; i++) {
    const a = R() * 6.28, r = i ? (0.25 + R() * 0.5) * size : 0, lift = (i ? 0.5 + R() * 0.5 : 1) * size * (1 - (r / size) * 0.45), h = (0.8 + R() * 0.5) * size;
    tuft(k, x + Math.cos(a) * r, y + lift - h / 2, z + Math.sin(a) * r, cell, a + R(), h, 1.15, 0.72 + (lift / size) * 0.25, i ? Math.cos(a) * 0.5 : 0, i ? Math.sin(a) * 0.5 : 0);
  }
}

type Lay = [number, number, number, number];

function lay(o: Sink, rows: number, cols: number, at: (i: number, j: number) => { p: V3; n: V3; u: number; v: number; w: Lay }) {
  const k = o.own(FRINGE), id: number[] = [], cover: number[] = [], P: V3[] = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const { p, n, u, v, w } = at(i, j), cv = clamp(Math.max(w[2], Math.max(w[0], w[1]) * 1.15), 0, 1);
    id.push(vert(k, p[0], p[1], p[2], n[0], n[1], n[2], u, v, MIX_SOIL, w[0], w[1], cv, w[3]));
    cover.push(cv); P.push(p);
  }
  for (let i = 0; i + 1 < rows; i++) for (let j = 0; j + 1 < cols; j++) {
    const a = i * cols + j, b = a + cols, c = b + 1, d = a + 1;
    if (Math.max(cover[a], cover[b], cover[c], cover[d]) < 0.1) continue;
    const A = P[a], B = P[b], C = P[c], D = P[d];
    if ((C[2] - A[2]) * (D[0] - B[0]) - (C[0] - A[0]) * (D[2] - B[2]) > 0) k.idx.push(id[a], id[b], id[c], id[a], id[c], id[d]); else k.idx.push(id[a], id[c], id[b], id[a], id[d], id[c]);
  }
}

interface Dress {
  wide: number;
  stone?: [number, number, number, Side?][];
  density?: number;
  bushes?: number;
  earth?: number;
  s0?: number;
}

function dress(c: Creek, r: Run, o: Dress) {
  const { wide, stone = [], density = 1, s0 = 0, earth = 0 } = o, seed = r.index * 17 + c.key.length;
  const stony = (s: number, d: number, k: number) => {
    let m = 0;
    for (const [a, b, reach, only] of stone) {
      if (only && only !== SIDES[k]) continue;
      const edge = reach * (0.7 + 0.6 * noise(s / 2.5, k * 9, seed));
      m = Math.max(m, smooth(a - 1.5, a + 1.5, s) * (1 - smooth(b - 1.5, b + 1.5, s)) * (1 - smooth(edge * 0.6, edge + 0.5, d)));
    }
    return m;
  };
  const reachAt = (s: number, k: number) => wide * (0.65 + 0.7 * noise(s / 8, k * 5, seed + 1));
  const secs = r.secs;
  for (let i0 = Math.max(0, secs.findIndex((q) => q.s >= s0)); i0 < secs.length - 1; i0 += 10) {
    const i1 = Math.min(secs.length - 1, i0 + 10), mid = secs[(i0 + i1) >> 1].st;
    c.draw(mid.x, mid.z, (out) => {
      if (out.lod) return;
      for (const k of [0, 1]) {
        const g = k ? 1 : -1;
        lay(out, i1 - i0 + 1, RIM, (i, j0) => {
          const q = secs[i0 + i], h = q.halves[k], j = j0 + 1, d = h.o[j] - h.o[SHORE], W = h.o[RIM] - h.o[SHORE];
          const A = Math.max(1, j - 1), B = Math.min(RIM, j + 1), dO = h.o[B] - h.o[A], dY = h.y[B] - h.y[A], l = Math.hypot(dO, dY) || 1;
          const nx = q.st.nx * g, nz = q.st.nz * g, n: V3 = j === RIM ? [0, 1, 0] : [(-nx * dY) / l, dO / l, (-nz * dY) / l];
          const p: V3 = [q.st.x + nx * h.o[j] + n[0] * 0.015, h.y[j] + n[1] * 0.015, q.st.z + nz * h.o[j] + n[2] * 0.015];
          const R = Math.min(reachAt(q.s, k), W - 0.2), patch = noise(q.s / 4, d / 2 + k * 7, seed + 2), off = j === RIM || walled(h);
          const cv = off ? 0 : earth ? 1 - smooth(W * 0.8, W, d) : 1 - smooth(R * 0.55, R + 0.6, d), rock = stony(q.s, d, k);
          const soil = Math.max((1 - smooth(0.2, 0.8 + patch * 0.9, d)) * 0.9, earth * (0.55 + 0.7 * patch), rock * 0.9);
          const w: Lay = off ? [0, 0, 0, 1] : [Math.min(1, soil), rock * 0.3, cv, lerp(0.72, 1, smooth(0, 1.2, d))];
          return { p, n, u: q.s, v: 20 + d + k * 40, w };
        });
      }
    });
  }

  const R = c.rng(`tufts${r.index}`), groups = new Map<number, number[]>(), bushes: [V3, number][] = [];
  const per = 4.2 * density * clamp(c.scale, 0.5, 1.2);
  for (const k of [0, 1]) {
    const side = SIDES[k], n = Math.round(r.len * per);
    for (let i = 0; i < n; i++) {
      const s = 0.6 + R() * (r.len - 1.2), a = R(), b = R(), e = R();
      if (s < s0) continue;
      const bk = r.bank(s, side), D = Math.min(reachAt(s, k), bk.rim - bk.shore - 0.3);
      const d = 0.15 + D * a ** 1.4, t = clamp(d / Math.max(D, 0.3), 0, 1);
      const clump = noise(s / 5, d / 3 + k * 3, seed + 3);
      if (e > (1.3 - t * t * 1.25) * (0.7 + clump * 0.6) || t > 0.9 || stony(s, d, k) > 0.2 + b * 0.3) continue;
      const p = bk.at(d);
      if (walled(bk.half) || c.onWay(p[0], p[2], 0.5)) continue;
      const kind = noise(s / 11, k * 4 + 2, seed + 4);
      const cell = b > (kind < 0.45 ? 0.72 : 0.92) ? Tuft.Bramble : b < 0.08 ? Tuft.Dry : b < 0.4 ? Tuft.Seeded : Tuft.Grass, leafy = cell === Tuft.Bramble;
      const h = (0.55 + 0.55 * (1 - t) * (0.5 + clump) + 0.3 * ((e * 13.7) % 1)) * (leafy ? 0.95 : 1);
      const key = Math.floor(s / 24), list = groups.get(key) ?? [];
      groups.set(key, list);
      list.push(p[0], p[1] - (leafy ? 0.2 : 0.12), p[2], cell, e * 40, h, leafy ? 1.3 : 1.2 + b * 0.5, 0.85 + 0.3 * ((b * 7.3) % 1), -bk.out[0] * 0.15, -bk.out[1] * 0.15);
    }
    for (let s = s0 + 4 + R() * 6; s < r.len - 4; s += 5 + R() * 9) {
      const bk = r.bank(s, side), d = (bk.rim - bk.shore) * 0.6;
      if (R() > 0.12 * (o.bushes ?? 1) || stony(s, d, k) > 0.1 || walled(bk.half)) continue;
      const p = bk.at(d);
      if (!c.onWay(p[0], p[2], 2)) bushes.push([p, 0.5 + R() * 0.4]);
    }
  }
  for (const g of groups.values()) c.draw(g[0], g[2], (out) => {
    if (out.lod) return;
    const m = out.own(SCRUB);
    for (let i = 0; i < g.length; i += 10) tuft(m, g[i], g[i + 1], g[i + 2], g[i + 3], g[i + 4], g[i + 5], g[i + 6], g[i + 7], g[i + 8], g[i + 9]);
  });
  bushes.forEach(([p, size], i) => c.draw(p[0], p[2], (out) => { if (!out.lod) bush(out, p, size, c.rng(`bush${r.index}:${i}`)); }));
}

function reclaim(key: string) {
  return (_: Channel, stretch: number): Partial<Channel> => {
    const S = stretchesOf(key)[stretch], st = S.reach.st.slice(S.i0, S.i1 + 1), n = st.length, pad = 3;
    const side = (k: number) => {
      const g = k ? 1 : -1, pts: XZ[] = [];
      const add = (i: number, a: number) => {
        const q = st[i], o = g * (Math.max(4, ...st.slice(Math.max(0, i - 2), i + 3).map((e) => e.extent[k])) + pad);
        pts.push([q.x + q.nx * o + q.nz * a, q.z + q.nz * o - q.nx * a]);
      };
      add(0, -6);
      for (let i = 0; i < n; i++) add(i, 0);
      add(n - 1, 6);
      for (let i = 0; i + 3 < pts.length; i++) for (let j = Math.min(pts.length - 2, i + 40); j > i + 1; j--) {
        const x = segX(pts[i], pts[i + 1], pts[j], pts[j + 1]);
        if (x) { pts.splice(i + 1, j - i, [lerp(pts[i][0], pts[i + 1][0], x[0]), lerp(pts[i][1], pts[i + 1][1], x[0])]); break; }
      }
      return pts;
    };
    const ring = cleanRing([...side(1), ...side(0).reverse()]);
    if (crosses(ring)) return {};
    return { replaces: area(ring) < 0 ? ring.reverse() : ring };
  };
}

const JOIN = 3, OX = -826.6, FACE = -1194.2, DEEP = -1194.9, BEND = -1189.9, WALK = -1191.47;

interface Row { x: number; z: number; nx: number; nz: number; t: number; o: number[][]; h: number[][] }

function forebay(r: Run): Row[] {
  const J = r.secs[JOIN], L = r.secs[0].level, rows: Row[] = [];
  const row = (x: number, z: number, nx: number, nz: number, t: number) => {
    const o: number[][] = [], h: number[][] = [];
    for (const k of [0, 1]) {
      const H = J.halves[k], shore = lerp(1.5, H.o[SHORE], smooth(0, 1, t)), top = H.y[RIM] - J.level;
      const w = 1 - smooth(0.1, 0.6, t), run = lerp(0.3, H.o[RIM] - H.o[SHORE], smooth(0.15, 1, t));
      const O = [0, shore - (H.o[SHORE] - H.o[1]), shore], Y = [H.y[0] - J.level, H.y[1] - J.level, 0];
      for (let j = SHORE + 1; j <= RIM; j++) {
        const f = (H.o[j] - H.o[SHORE]) / (H.o[RIM] - H.o[SHORE]), u = (H.y[j] - J.level) / top;
        const f0 = (H.o[SHORE + 1] - H.o[SHORE]) / (H.o[RIM] - H.o[SHORE]), d0 = lerp(f0 * run, 0.03, smooth(0, 0.15, w));
        O.push(shore + lerp(d0, run, (f - f0) / (1 - f0)));
        Y.push(top * lerp(u, 1, w));
      }
      if (t >= 1) { o.push(H.o.slice()); h.push(H.y.map((y) => y - L)); } else { o.push(O); h.push(Y); }
    }
    rows.push({ x, z, nx, nz, t, o, h });
  };
  for (const z of [DEEP, FACE, -1193.4, -1192.7, WALK, -1190.25, BEND]) row(OX, z, -1, 0, 0);
  const ex = J.st.nz, ez = -J.st.nx, m = Math.hypot(J.st.x - OX, J.st.z - BEND) * 0.9, n = 10;
  for (let i = 1; i < n; i++) {
    const t = i / n, a = 2 * t ** 3 - 3 * t * t + 1, b = (t ** 3 - 2 * t * t + t) * m, c = -2 * t ** 3 + 3 * t * t, d = (t ** 3 - t * t) * m;
    const da = 6 * t * t - 6 * t, db = (3 * t * t - 4 * t + 1) * m, dc = -da, dd = (3 * t * t - 2 * t) * m;
    const dx = da * OX + dc * J.st.x + dd * ex, dz = da * BEND + db + dc * J.st.z + dd * ez, l = Math.hypot(dx, dz);
    row(a * OX + c * J.st.x + d * ex, a * BEND + b + c * J.st.z + d * ez, -dz / l, dx / l, t);
  }
  row(J.st.x, J.st.z, J.st.nx, J.st.nz, 1);
  return rows;
}
const spot = (q: Row, k: number, d: number): XZ => { const g = k ? d : -d; return [q.x + q.nx * g, q.z + q.nz * g]; };

function outletWater(ch: Channel, stretch: number, _live: [boolean, boolean], r: Run): Partial<Channel> {
  const own = reclaim('nb-univ')(ch, stretch);
  if (stretch) return own;
  const rows = forebay(r), rest = r.secs.slice(JOIN + 1), r3 = (p: XZ): XZ => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];
  const side = (k: number) => [...rows.map((q) => spot(q, k, q.o[k][SHORE])), ...rest.map((q) => onSec(q, k, q.halves[k].o[SHORE]))].map(r3);
  const ring = [...side(1), ...side(0).reverse()], first = ch.course[0];
  const course = [rows[0], rows[6], rows[12]].map((q) => ({ ...first, at: r3([q.x, q.z]) }));
  return { ...own, outline: [area(ring) < 0 ? ring.reverse() : ring], course: [...course, ...ch.course.slice(1)] };
}

function outlet(c: Creek, r: Run) {
  r.ownEnd(0, { collide: false });
  const rows = forebay(r), L = r.secs[0].level, J = r.secs[JOIN], N = r.secs[JOIN + 1];
  const G = rows.map((q) => [0, 1].map((k) => {
    const e = spot(q, k, q.o[k][RIM]), top = c.grade(e[0], e[1]) - L, ref = q.h[k][RIM];
    return q.o[k].map((d, j): V3 => { const p = spot(q, k, d); return [p[0], L + (q.t >= 1 || j <= SHORE ? q.h[k][j] : (q.h[k][j] / ref) * top), p[1]]; });
  }));
  const lap = [0, 1].map((k) => J.halves[k].o.map((d, j): V3 => {
    const a = onSec(J, k, d), b = onSec(N, k, N.halves[k].o[j]), f = 0.02;
    return [lerp(a[0], b[0], f), lerp(J.halves[k].y[j], N.halves[k].y[j], f), lerp(a[1], b[1], f)];
  }));
  const grid = [...G, lap].map(([A, B]) => [...A.slice(1).reverse(), ...B]), W = grid[0].length;
  const pos = grid.flat(2), idx: number[] = [];
  for (let i = 0; i + 1 < grid.length; i++) for (let j = 0; j + 1 < W; j++) { const a = i * W + j, b = a + W; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  const xz = (p: V3): XZ => [p[0], p[2]];
  const ring = [...grid.map((g) => xz(g[0])), ...grid.map((g) => xz(g[W - 1])).reverse()];
  c.reshape({ ring, pos, idx, finish: null, edge: null, trees: false, key: 'concrete' });

  const top = Math.max(c.grade(OX - 2, FACE), c.grade(OX + 2, FACE), c.grade(OX, DEEP)) + 0.03, roof = Math.min(top - 0.35, L + 1.05), foot = L - 0.4;
  const hw = 1.5, mouth = 1.3, outer = hw + 0.35;
  const P = (d: number, z: number, y: number): V3 => [OX + d, y, z];
  c.mesh([OX - outer, top - 0.04, DEEP - 0.1, OX - outer, top - 0.04, FACE, OX + outer, top - 0.04, FACE, OX + outer, top - 0.04, DEEP - 0.1], [0, 1, 2, 0, 2, 3]);
  c.wall([P(-outer, FACE - 0.1, foot), P(outer, FACE - 0.1, foot)], top - foot, 0.2);
  c.wall([P(-outer, DEEP - 0.1, foot), P(outer, DEEP - 0.1, foot)], top - foot, 0.2);
  for (const s of [-1, 1]) c.wall([P(s * (hw + 0.15), DEEP, foot), P(s * (hw + 0.15), FACE, foot)], top - foot, 0.3);

  const walls = [0, 1].map((k) => rows.slice(1, 13).map((q, i) => {
    const g = k ? 1 : -1, p = spot(q, k, q.o[k][SHORE]), hi = i < 11 ? G[i + 1][k][SHORE + 1][1] + 0.04 : L - 0.05;
    return { p, back: [q.nx * g, q.nz * g] as XZ, lo: foot, hi: i === 0 ? top - 0.02 : Math.abs(p[1] - WALK) < 1.3 ? Math.min(hi, c.grade(p[0], p[1]) - 0.3) : hi };
  }));
  for (const w of walls) c.wall(w.slice(0, 7).map((e): V3 => [e.p[0] + e.back[0] * 0.15, foot, e.p[1] + e.back[1] * 0.15]), 1.2, 0.3);

  const len = 8, x0 = OX - len / 2;
  const deck: Deck = { len, half: [1.1, 1.1], at: (t, o = 0, h = 0) => [x0 + t, c.grade(x0 + t, WALK + o) + 0.025 + h, WALK + o] };
  for (const s of [-1, 1] as const) {
    rails.placeRail(c, [0, 2, 4, 6, 8].map((t) => deck.at(t, s * 1.08, 0.03)), { preset: 'xtruss', inside: s > 0 ? -1 : 1 });
    c.draw(OX, WALK, (o) => { for (let i = 0; i < 4; i++) paint(o.mid, TRUSS).strut(deck.at(i * 2, s * 1.2, -0.12), deck.at(i * 2 + 2, s * 1.2, -0.12), 0.1, 0.28); });
  }
  c.clearGrass([[x0 - 0.3, WALK - 1.35], [x0 + len + 0.3, WALK - 1.35], [x0 + len + 0.3, WALK + 1.35], [x0 - 0.3, WALK + 1.35]]);
  c.removeTrees(OX, WALK, 6);
  rails.placeRail(c, [[-830.6, -1195.35], [-823.2, -1195.35]], { preset: 'guardrail', inside: -1 });

  const Wx = aged(c, L);
  c.draw(OX, WALK, (o) => {
    const k = o.mid, S: V3 = [0, 0, 1], dark: Finish = { layer: 'matte', tint: 0x0c0d0c, wear: 0 };
    const face = (d0: number, d1: number, y0: number, y1: number, z: number, lo = 0.55, hi = 1, f = CONCRETE) => shade(k, f, [P(d0, z, y0), P(d1, z, y0), P(d1, z, y1), P(d0, z, y1)], S, lo, hi);
    const flat = (m: ReturnType<typeof surface>, q: V3[], ns?: V3[]) => quad(m, q, [0, 1, 0], q.map((v) => [v[0], v[2]]), ns);
    const turf = () => surface(o, GRASS, OX, WALK);
    for (let i = 0; i < 4; i++) paint(o.big, CONCRETE, 0.9).strut(deck.at(i * 2 + (i ? 0 : 0.1), 0, -0.21), deck.at(i * 2 + (i < 3 ? 2 : 1.9), 0, -0.21), 2.35, 0.4);
    const g = surface(o, { layer: 'concrete', ground: 'sidewalk' }, OX, WALK);
    g.bias = 6;
    for (let i = 0; i < 4; i++) flat(g, [deck.at(i * 2, -1.2, 0.03), deck.at(i * 2 + 2, -1.2, 0.03), deck.at(i * 2 + 2, 1.2, 0.03), deck.at(i * 2, 1.2, 0.03)]);
    if (!o.lod) for (const [t, e] of [[0, -1.2], [len, len + 1.2]]) flat(g, [deck.at(t, -1.2, 0.03), deck.at(e, -0.75, -0.01), deck.at(e, 0.75, -0.01), deck.at(t, 1.2, 0.03)]);
    const T = FACE - 0.32, y = top - 0.05, G0 = (d: number, z: number) => P(d, z, c.grade(OX + d, z) - 0.02);
    flat(turf(), [P(-outer, T, y), P(outer, T, y), P(outer, DEEP, y), P(-outer, DEEP, y)]);
    flat(turf(), [P(-outer, DEEP, y), P(outer, DEEP, y), G0(outer, DEEP - 0.5), G0(-outer, DEEP - 0.5)]);
    for (const s of [-1, 1]) flat(turf(), [P(s * outer, T, y), P(s * outer, DEEP, y), G0(s * (outer + 0.6), DEEP), G0(s * (outer + 0.6), T)]);
    if (o.lod) { face(-outer, outer, foot, top, FACE); face(-mouth, mouth, foot, roof, FACE + 0.04, 1, 1, dark); }
    else {
      cast(k, Wx, P(-outer, FACE, foot), P(-mouth, FACE, foot), top, top, S, true); cast(k, Wx, P(mouth, FACE, foot), P(outer, FACE, foot), top, top, S, true);
      const from = k.n;
      face(-mouth, mouth, roof, top, FACE, 0.85, 1);
      shade(k, CONCRETE, [P(-outer, FACE, top), P(outer, FACE, top), P(outer, T, top), P(-outer, T, top)], [0, 1, 0], 1);
      shade(k, CONCRETE, [P(-outer, T, top - 0.4), P(outer, T, top - 0.4), P(outer, T, top), P(-outer, T, top)], [0, 0, -1], 0.8, 1);
      for (const s of [-1, 1]) {
        shade(k, CONCRETE, [P(s * outer, T, foot), P(s * outer, FACE, foot), P(s * outer, FACE, top), P(s * outer, T, top)], [s, 0, 0], 0.6, 0.95);
        shade(k, CONCRETE, [P(s * mouth, DEEP + 0.05, foot), P(s * mouth, DEEP + 0.05, roof), P(s * mouth, FACE, roof), P(s * mouth, FACE, foot)], [-s, 0, 0], 0.08, 0.6);
      }
      shade(k, CONCRETE, [P(-mouth, DEEP + 0.05, roof), P(mouth, DEEP + 0.05, roof), P(mouth, FACE, roof), P(-mouth, FACE, roof)], [0, -1, 0], 0.06, 0.45);
      creekWeather(k, from, Wx, 'concrete');
      face(-mouth, mouth, foot, roof, DEEP + 0.05, 1, 1, dark);
      paint(k, CONCRETE, 1.1).strut(P(-outer - 0.03, FACE - 0.16, top + 0.03), P(outer + 0.03, FACE - 0.16, top + 0.03), 0.4, 0.1, 0.02);
      for (const w of walls) parapet(k, w, 0.3, Wx);
    }
    const step = o.lod ? 4 : 1, cols = o.lod ? [0, 2, 3, 5, 8] : [0, 1, 2, 3, 4, 5, 6, 7, 8];
    for (const kk of [0, 1]) {
      const normal = (i: number, j: number): V3 => {
        if (j >= RIM) return [0, 1, 0];
        const q = rows[i], g = kk ? 1 : -1, A = G[i][kk][Math.max(0, j - 1)], B = G[i][kk][j + 1], dO = q.o[kk][j + 1] - q.o[kk][Math.max(0, j - 1)], dY = B[1] - A[1], l = Math.hypot(dO, dY) || 1;
        return [(-q.nx * g * dY) / l, dO / l, (-q.nz * g * dY) / l];
      };
      for (let i = 0; i + 1 < rows.length; i += step) {
        const n = Math.min(rows.length - 1, i + step);
        for (let m = 0; m + 1 < cols.length; m++) {
          const j = cols[m], e = cols[m + 1], q = [G[i][kk][j], G[n][kk][j], G[n][kk][e], G[i][kk][e]];
          if (j === SHORE && i < 12) { const g = kk ? -1 : 1; shade(o.flat, CONCRETE, q, [rows[i].nx * g, 0.3, rows[i].nz * g], 0.55, 1); continue; }
          flat(surface(o, j < SHORE ? BED : j === SHORE ? MUD : GRASS, q[0][0], q[0][2]), q, [normal(i, j), normal(n, j), normal(n, e), normal(i, e)]);
        }
        const lip = (i: number, d: number, h: number): V3 => { const p = spot(rows[i], kk, rows[i].o[kk][RIM] + d); return d ? [p[0], c.grade(p[0], p[1]) + h, p[1]] : G[i][kk][RIM]; };
        if (!o.lod && (i < 3 || i > 4)) {
          flat(turf(), [lip(i, 0, 0), lip(n, 0, 0), lip(n, 0.4, 0.02), lip(i, 0.4, 0.02)]);
          flat(turf(), [lip(i, 0.4, 0.02), lip(n, 0.4, 0.02), lip(n, 0.7, -0.06), lip(i, 0.7, -0.06)]);
        }
      }
    }
  });

  const R = c.rng('outlet'), weeds: [V3, number, number][] = [], last = rows.length - 1;
  const on = (k: number, u: number, v: number) => {
    const a = Math.min(last - 1, Math.floor(u)), j = Math.min(RIM - 1, Math.floor(v));
    return mix(mix(G[a][k][j], G[a][k][j + 1], v - j), mix(G[a + 1][k][j], G[a + 1][k][j + 1], v - j), u - a);
  };
  for (const k of [0, 1]) {
    const edge = rows.slice(10).map((q) => spot(q, k, q.o[k][SHORE]));
    armour(c, banks.faceAlong(c, edge, -0.35, 1.3, { side: k ? 1 : -1, water: L }), 5 + k, 0.46);
    for (let i = 0; i < 45; i++) weeds.push([up(on(k, lerp(13, last, R()), lerp(4.2, 6.8, R())), -0.12), 0.6 + R() * 0.5, R()]);
  }
  const rich = dressed(c);
  if (!rich) weeds.forEach(([p], i) => { if (i % 6 === 0) c.plant('grasses', p[0], p[2], { y: p[1], w: 1.1, h: 0.8, tone: 1 }); });
  c.draw(OX, WALK, (o) => {
    if (o.lod) return;
    if (!rich) return;
    for (const [p, h, e] of weeds) tuft(o.own(SCRUB), p[0], p[1], p[2], e < 0.15 ? Tuft.Bramble : e < 0.5 ? Tuft.Seeded : Tuft.Grass, e * 40, h, 1.4, 0.85 + e * 0.3);
    for (const k of [0, 1]) lay(o, last - 9, RIM, (i, j) => {
      const q = rows[i + 10], p = up(G[i + 10][k][j + 1], 0.02), d = q.o[k][j + 1] - q.o[k][SHORE], edge = j + 1 === RIM, cv = edge ? 0 : 1 - smooth(1.4, 3, d);
      const w: Lay = edge ? [0, 0, 0, 1] : [(1 - smooth(0.4, 1.5, d)) * 0.9, (1 - smooth(0.6, 1.4, d)) * (1 - smooth(3, 6, i)) * 0.3, cv, lerp(0.72, 1, smooth(0, 1.2, d))];
      return { p, n: [0, 1, 0], u: J.s - (last - 10 - i) * 0.9, v: 20 + d + k * 40, w };
    });
  });
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  water: { depth: 0.25, speed: 0.15, channel: outletWater },
  banks: [
    { stretch: 0, mode: 'lowered', profile: ditch('nb-univ', { half: 1.25, run: 4.2, mouth: 1.1, open: 0, hidden: 5, extra: (at) => ({ half: lerp(1.45, 1.25, smooth(6, 14, at.s)), run: lerp(3.2, 4.2, smooth(6, 14, at.s)) }), spans: [[-791.6, -1147.6, -785.3, -1147.8, 2.3]] }) },
    { stretch: 1, mode: 'lowered', profile: ditch('nb-univ', { half: 1.3, run: 1.2, mouth: 1.05, rough: 0.06, straight: true, extra: (at) => ({ run: at.side === 'left' ? 1.25 : lerp(1.6, 2.6, 1 - smooth(3, 6, Math.abs(at.s - 10))) }) }) },
  ],
  build(c) {
    if (c.mode !== 'lowered') return;
    const [r, south] = c.runs;
    outlet(c, r);
    revet(c, r, [undefined, culvert(c, r, 1)]);
    revet(c, south, [culvert(c, south, 0), culvert(c, south, 1)]);
    const b = c.bridge('osm:way/287901137');
    if (b) alleyBridge(c, b);

    const stones: [number, number, number, Side?][] = [[24, 30, 1.2, 'right'], [37, 42, 1.1, 'left'], [62, 67, 1.3], [81, 86, 1.1, 'right'], [r.len - 10, r.len - 3.5, 1.5]];
    for (const [a, e, w, side] of stones) riprap(c, r, a, e, w, side);
    const ends: [number, number, number][] = [[3.5, 6.5, 0.8], [south.len - 6.5, south.len - 3.5, 0.8]];
    for (const [a, e, w] of ends) riprap(c, south, a, e, w);

    const stripAt = (s: number, d: number): XZ => { const q = south.bank(s, 'left'), e = q.at(q.rim - q.shore + d); return [e[0], e[2]]; };
    const reach = (s: number) => { let d = 0.2; while (d < 2.6 && !c.M.F.inBuilding(...stripAt(s, d + 0.1), 0.15)) d += 0.1; return d; };
    const ss = south.stations(0, south.len, 1), wide = ss.map(reach);
    const inner = ss.map((s) => stripAt(s, -0.1)), outerS = ss.map((s, i) => stripAt(s, Math.max(0.3, Math.min(wide[i], wide[i - 1] ?? 9, wide[i + 1] ?? 9))));
    c.clearGrass([...inner, ...outerS.slice().reverse()]);
    c.draw(inner[0][0], inner[0][1], (o) => {
      const m = surface(o, { layer: 'ballast', ground: 'gravel', k: 1.25 }, inner[0][0], inner[0][1]);
      m.bias = 3;
      const st = o.lod ? 4 : 1;
      for (let i = 0; i + 1 < ss.length; i += st) { const j = Math.min(ss.length - 1, i + st); m.quad(inner[i], inner[j], outerS[j], outerS[i], 0.04); }
    });
    rails.placeRail(c, [[-770, -1073], [-770.3, -1051]], { preset: 'chainlink', height: 1.25 });

    if (dressed(c)) {
      dress(c, r, { wide: 2.5, stone: stones, s0: 6 });
      dress(c, south, { wide: 1.8, stone: ends, bushes: 0, density: 0.7, earth: 0.8 });
    } else {
      rough(c, r, { s0: 8, s1: r.len - 2 });
      rough(c, south, { s0: 3, s1: south.len - 3, d1: 1.2, every: 1.6 });
    }

    c.trees((t) => {
      if (t.z > -1182 && t.z < -1140 && t.x > -830 && t.x < -770 && Math.hypot(t.x + 811, t.z + 1186) > 6) t.remove();
    }, 20);
  },
};
