import { bend, crowds, endOf, joinAt, joinStops, taperAt } from '../../terrainfix/rail/seams-bridges.ts';
import { behind } from '../../terrainfix/rail/swept-fill.ts';
import { clamp, hash2, lerp, noise, rng, smooth } from '../../util.ts';
import type { Sink } from '../types.ts';
import { banked, ease, mouth, plane, type Bank, type Run, type Station } from './bank.ts';
import { CREST, MIX_LESSER, MIX_RIPRAP, MIX_SOIL, REACH, Plant, SCRUB, plant } from './shared.ts';
import { Drawn, rootOn } from './seams-plants-tufts.ts';
import { Sheet, grassTone } from './sheet.ts';

export const blank = () => ({}) as Station;

export interface Pt { o: number; y: number; g: number; soil: number; agg: number; cover: number; light: number; settle: number }

export const scratch = (): Pt => ({ o: 0, y: 0, g: 0, soil: 0, agg: 0, cover: 0, light: 1, settle: 0 });
const APRON = [0.5, 1.05, 1.6, 2.3, 3.2], SPREAD = 3.2;
const LIFT = 0.015;
const SINK = 0.06;

const apronOf = (B: Bank, q: Station) => Math.min(SPREAD, q.room * 0.95) * ease(B, q) * (1 - q.join);

export interface Edge { run?: Run; a: number; b: number; hardA: boolean; hardB: boolean; plainA: boolean; plainB: boolean; rip: boolean; span: number }

export class Face {
  B: Bank;
  cuts: { s: number; face: number; hw: number; H: number; y: number }[];
  constructor(B: Bank) {
    this.B = B;
    this.cuts = B.culverts.map((c) => { const C = B.S[c], m = mouth(C.top - C.gy, C.foot - CREST); const face = C.foot - m.back; return { s: C.s, face, hw: m.W / 2, H: m.H, y: B.M.t.at(C.x + C.nx * face, C.z + C.nz * face) }; });
  }

  private edges = new Map<Run, Edge>();
  edge(r: Run): Edge {
    let E = this.edges.get(r);
    if (!E) this.edges.set(r, (E = this.measure(r)));
    return E;
  }
  private measure(r: Run): Edge {
    const S = this.B.S, i = this.B.runs.indexOf(r), l = this.B.runs[i - 1], n = this.B.runs[i + 1];
    const diff = (o?: Run) => !!o && (o.hold !== r.hold || o.plain !== r.plain);
    let span = 0;
    for (let k = r.i0; k <= r.i1; k++) span = Math.max(span, Math.hypot(Math.max(S[k].foot, S[k].join ? S[k].mid : 0) - CREST, S[k].top - S[k].gy));
    return { run: r, span, a: S[r.i0].s, b: S[r.i1].s, hardA: diff(l), hardB: diff(n), plainA: !!l?.plain, plainB: !!n?.plain, rip: r.hold === 'riprap' };
  }

  on(q: Station, u: number, E: Edge, P: Pt) {
    const M = this.B.M, s = q.s, key = this.B.key;
    const end = lerp(q.foot, q.mid, q.join), run = Math.max(0.02, end - CREST);
    const o = CREST + u * run, x = q.x + q.nx * o, z = q.z + q.nz * o, g = M.t.at(x, z);
    const rise = Math.max(0, q.top - q.gy);
    const straight = lerp(q.top, q.low, clamp((o - CREST) / Math.max(0.05, q.toe - CREST), 0, 1));
    const shape = u - (Math.min(0.18, rise * 0.07) / Math.max(rise, 0.5)) * Math.sin(u * Math.PI * 2);
    let y = lerp(q.top - SINK, q.gy, clamp(shape, 0, 1));
    const free = ease(this.B, q);
    y = lerp(straight, y, Math.min(1, free * 1.5));

    if (q.join > 0) {
      const m = o / Math.max(q.mid, 0.1);
      const un = Math.max(g, plane(q.top, q.toe, q.low, o), plane(q.theirs, q.theirToe, q.theirLow, q.gap - o));
      const sag = lerp(q.top - SINK, q.saddle, Math.sin(Math.min(1, m) * Math.PI * 0.5) ** 1.2);
      y = lerp(y, Math.max(sag, lerp(un, sag, q.join)), q.join);
    }

    const margin = Math.min(E.hardA ? s - E.a : 99, E.hardB ? E.b - s : 99), inner = smooth(0, 3.5, margin);
    const amt = free * smooth(0.4, 1.6, rise) * (0.35 + 0.65 * inner);
    const body = Math.sin(Math.PI * clamp(u, 0, 1));
    const len = Math.hypot(run, rise), along = u * len, up = len - along;

    const lump = (noise(s / 7, along / 4, key) - 0.5) * 0.5 + (noise(s / 2.3, along / 1.9, key + 1) - 0.5) * 0.2;
    let dy = 0, light = 1;
    const patch = noise(s / 9, u * 1.6, key + 2) * 0.65 + noise(s / 3, along / 2.5, key + 3) * 0.35;
    let bare = smooth(0.68, 0.84, patch + 0.05 * (1 - u)) * 0.8;


    const over = Math.max(0, this.B.bed.toe - CREST) * (len / run);
    const spill = (over ? 0.7 : 1) * (0.35 + 0.8 * noise(s / 9, 1.5, key + 5) ** 1.5 + 0.8 * smooth(0.6, 0.9, noise(s / 3, 7, key + 6)));
    let agg = 1 - smooth(over + spill * 0.1, over + spill + 0.35, along);
    const stain = (1 - smooth(over + spill, over + spill + 0.9, along)) * 0.35;

    for (const c of this.B.scars) {
      if (s < Math.min(c.s0, c.s1) - c.w * 3 || s > Math.max(c.s0, c.s1) + c.w * 3 || u < c.t0 || u > c.t1) continue;
      const f = (u - c.t0) / (c.t1 - c.t0), fade = smooth(0, 0.12, f) * (c.kind === 'gully' || c.kind === 'spill' ? 1 : 1 - smooth(0.85, 1, f) * 0.6);
      switch (c.kind) {
        case 'gully': {
          const cs = lerp(c.s0, c.s1, f) + 0.25 * Math.sin(f * 9 + c.s0), w = c.w * (0.5 + 0.8 * f), dd = Math.abs(s - cs) / w;
          if (dd < 2.4) { const v = Math.max(0, 1 - dd); dy -= c.depth * v * v * (3 - 2 * v) * fade; bare = Math.max(bare, (1 - smooth(0.4, 1.5, dd)) * fade * 0.95); light -= 0.3 * v * fade; agg = Math.max(agg, (1 - smooth(0, 0.9, dd)) * Math.max(0, 1 - f * 2.5) * 0.8); }
          break;
        }
        case 'spill': {
          const cs = lerp(c.s0, c.s1, f), w = c.w * (1 - 0.5 * f), dd = Math.abs(s - cs) / w;
          if (dd < 1.8) { agg = Math.max(agg, (1 - smooth(0.3, 1.5, dd)) * (1 - smooth(0.5, 1, f))); bare = Math.max(bare, (1 - smooth(0.8, 1.8, dd)) * 0.8); dy += c.depth * Math.max(0, 1 - dd) * (1 - f); }
          break;
        }
        case 'path': {
          const L = len * (c.t1 - c.t0), ds = c.s1 - c.s0, cs = lerp(c.s0, c.s1, f) + 0.4 * Math.sin(f * 5 + c.s1);
          const across = (Math.abs(s - cs) * L) / Math.hypot(L, ds), dd = across / c.w;
          if (dd < 3) { bare = Math.max(bare, 1.05 * (1 - smooth(0.3, 1.7, dd))); dy -= c.depth * (1 - smooth(0, 2, dd)); light += 0.15 * (1 - smooth(0, 1.2, dd)); }
          break;
        }
        case 'slip': {
          const cs = lerp(c.s0, c.s1, f), e = Math.hypot((s - cs) / c.w, (f - 0.5) * 2) + (noise(s, along, key + 8) - 0.5) * 0.5;
          if (e < 1.3) { bare = Math.max(bare, 1 - smooth(0.6, 1.2, e)); dy -= c.depth * (1 - smooth(0.3, 1.1, e)) * (f < 0.7 ? 1 : -0.5); }
          break;
        }
        default: { const never: never = c.kind; throw never; }
      }
    }

    const W = apronOf(this.B, q), carry = smooth(0.3, 2.5, W);
    let cover: number;
    const clear = over ? smooth(over, over + 1.2, along) : 1;
    if (E.rip) {

      const off = Math.min(E.hardA && !E.plainA ? s - E.a : 99, E.hardB && !E.plainB ? E.b - s : 99);
      const stone = Math.min(smooth(0, 0.8, off), smooth(0.3, 1.8, off - u * 1.5 + (noise(s / 1.7, along / 1.7, key + 9) - 0.45) * 2.4));
      P.soil = Math.max(agg * (1 - stone), 1 - smooth(over + 0.1, over + 0.5, along));
      P.agg = stone * 1.3 * smooth(over * 0.7, over * 0.7 + 0.4, along);
      y += lump * 0.4 * body * amt;
      cover = 1;
    } else {
      P.soil = Math.max(stain, bare * smooth(0.3, 1, amt + 0.2));
      P.agg = agg;
      if (q.yard > 0) { P.agg = Math.max(P.agg, q.yard * 1.3 * (1 - smooth(0.3, 2.2 + 2 * noise(s / 6, 3, key + 10), up))); P.soil = Math.max(P.soil, q.yard * 0.45); }
      y += clamp(lump + dy - Math.min(1, bare) * 0.04, -0.35, 0.3) * body * amt * clear;
      cover = 1;
      cover = lerp(lerp(0, this.carryCover(q), carry), cover, smooth(0.2, 1.6 + 1.4 * noise(s / 6, 5, key + 18), up));
      if (q.yard < 1) P.soil *= lerp(smooth(0, 1.0, up), 1, Math.max(carry, q.join));
    }
    if (q.join > 0) {
      const close = 1 - smooth(6, 11, q.gap);
      P.agg = Math.max(P.agg, lerp(0, close, q.join) * 1.2);
      P.soil = Math.max(P.soil, q.join * 0.5);
      if (q.join > 0.5) cover = 1;
    }
    const deep = 1 - 0.14 * smooth(0.3, 2.5, rise);
    light *= lerp(1, deep, smooth(0.5, 1, u) * (1 - q.join * 0.5) * free);
    if (q.join > 0) light *= lerp(1, 0.9, q.join * u);
    if ((E.hardA || E.hardB) && !E.rip) { const keep = q.join > 0 ? 1 : inner; P.soil *= keep; cover = lerp(0.4, cover, keep); light = lerp(1, light, keep); }

    for (const c of this.cuts) {
      const dd = Math.abs(s - c.s), lipO = c.face - 1.2;
      if (dd > 9 || E.rip) continue;
      const k = (1 - smooth(c.hw, c.hw + 2.5, dd)) * smooth(lipO - 2, lipO + 1, o);
      const fill = Math.max(y, c.y + c.H - 0.12), wingTop = c.y + c.H - 0.3, spread = (1 - smooth(c.hw + 0.1, c.hw + 6, dd));
      const graded = lerp(y, fill, spread * smooth(lipO - 3.5, lipO - 0.4, o) * clear);
      if (o <= lipO) y = graded;
      else {
        const f = clamp((o - c.face) / (1.1 + 0.5 * c.H), 0, 1), inside = (1 - smooth(c.hw - 0.3, c.hw - 0.1, dd));
        const held = o < c.face ? lerp(c.y + c.H - 0.12, wingTop, smooth(lipO, c.face, o)) : lerp(wingTop, g, f);
        const flank = lerp(y, Math.max(y, held), spread * (1 - smooth(0.9, 1, u)));
        y = lerp(flank, g, inside);
        const before = smooth(c.face - 0.2, c.face + 0.2, o);
        y = lerp(y, g, before * (1 - smooth(c.hw, c.hw + 0.6, dd)));
      }
      P.agg *= 1 - smooth(lipO - 1, lipO, o) * spread; P.soil = Math.max(P.soil * (1 - spread * 0.7), k * 0.3); light *= 1 - 0.12 * k;
    }
    if (q.off < REACH && q.join < 0.3) y = banked(this.B, q, o, y, g);
    P.o = o; P.g = g; P.y = this.natural(q) ? Math.max(y, g) : y; P.light = light; P.cover = cover;
    P.settle = q.join > 0.3 || E.rip ? 0 : smooth(0.6, 1, u) * 0.85 * inner;
    if (E.hardA || E.hardB) bend(this.B, E.run, q, u, end, P);
    return P;
  }

  beyond(q: Station, a: number, E: Edge, P: Pt): number {
    const M = this.B.M, s = q.s, key = this.B.key, J = E.run && (E.hardA || E.hardB) ? joinAt(this.B, E.run, s) : undefined;
    const W = J?.[0].kind === 'wall' ? 0 : apronOf(this.B, q), k = W / SPREAD, o = (J ? endOf(this.B, E.run!, q, q.foot) : q.foot) + a * k;
    const x = q.x + q.nx * o, z = q.z + q.nz * o, g = M.t.at(x, z), f = a / SPREAD;
    const rise = Math.max(0, q.top - q.gy), ditch = q.ditch * smooth(2, 3, W), tall = smooth(0.2, 2, rise);
    const margin = Math.min(E.hardA ? s - E.a : 99, E.hardB ? E.b - s : 99), inner = smooth(0, 3.5, margin);
    const fillet = 0.04 * tall * (1 - smooth(0, 0.3, f));
    let cover = this.carryCover(q) * (1 - smooth(0.6 * noise(s / 5, 2, key + 11), 0.95, f));
    cover = Math.max(cover, ditch * (1 - smooth(1.6, 3.1, a)));
    const chan = ditch * Math.exp(-(((a - 1.1) / 0.55) ** 2));
    const trail = q.trail * Math.exp(-(((a - (1.05 + 0.3 * (noise(s / 14, 3, key + 12) - 0.5))) / 0.33) ** 2)) * (0.75 + 0.4 * noise(s / 4, 1, key + 17));
    P.soil = Math.max(chan * 1.3, trail * 1.25);
    const skirt = (1 - smooth(0.5, 1.6, rise)) * (1 - smooth(0.2, 1.5 + noise(s / 5, 9, key + 14), a)) * 1.3;
    P.agg = E.rip ? 1.3 * (1 - smooth(0.3, 1.8 + noise(s / 2, 1, key + 15) * 0.6, a)) * inner : skirt;
    if (E.rip) { P.soil = 0; cover = Math.max(cover, 0.9 * (1 - smooth(1.0, 3.0, a)) * inner); }
    cover = Math.max(cover, q.trail * 0.9 * (1 - smooth(1.2, 3, a)));
    for (const c of this.cuts) {
      const dd = Math.abs(s - c.s);
      if (!E.rip && dd < 3.5) { const v = 1 - smooth(0.6, 2.0 - a * 0.4, dd); P.soil = Math.max(P.soil, v); cover = Math.max(cover, v); }
    }
    cover *= inner;
    P.o = o; P.g = g; P.y = g + LIFT + fillet - LIFT * smooth(0.75, 1, f);
    if (J?.[0].kind === 'wall') P.y = Math.max(g, taperAt(this.B, J[0], q, J[1]).y);
    P.cover = a >= SPREAD ? (P.soil = P.agg = 0) : cover;
    P.light = lerp(1 - 0.14 * smooth(0.3, 2.5, rise) * inner, 1, smooth(0, 0.6, f)) * (1 - 0.4 * chan) + trail * 0.1;
    P.settle = 1;
    return ditch * clamp((1.1 - a) * 0.9, -0.6, 0.6) * (1 - smooth(1.8, 2.4, a)) * smooth(0, 0.4, a);
  }
  private natural(q: Station) { return q.free > 0 || this.B.met[q.s - this.B.s0 < this.B.s1 - q.s ? 0 : 1]; }
  private carryCover(q: Station) {
    const s = q.s, key = this.B.key;
    return 1.1 * smooth(0.2, 0.6, noise(s / 17, 4, key + 4)) * (0.6 + 0.5 * noise(s / 4, 2, key + 16));
  }

  draw(o: Sink, r: Run, sA: number, sB: number, scale: number) {
    const B = this.B, M = B.M, E = this.edge(r), S = B.S;
    let tall = 0;
    for (let i = r.i0; i <= r.i1; i++) if (S[i].s >= sA - 3 && S[i].s <= sB + 3) tall = Math.max(tall, S[i].top - S[i].gy);
    const low = o.quality === 'low', detail = o.lod === 0 && !low;
    const step = r.plain ? 3 : o.lod ? 8 : low ? 4 : tall < 0.5 ? 3 : 0.9 / scale;
    const abutted = S[r.i0].off < 1 || S[r.i1].off < 1;
    const K = r.plain ? 1 : o.lod ? (abutted ? 5 : 3) : clamp(Math.ceil(E.span / ((low ? 2.5 : E.rip ? 1.3 : 0.9) / (low ? 1 : scale))), abutted ? 5 : 2, 8);
    const apron = r.plain || !detail ? [] : APRON;
    const ds = (sB - sA) / Math.max(1, Math.ceil((sB - sA) / step)), cuts = E.rip ? [] : this.cuts.filter((c) => c.s > sA - 9 && c.s < sB + 9);
    const cut = cuts[0];
    let list: number[] = [];
    for (let s = sA; s < sB - 1e-6; s += ds) if (!cut || Math.abs(s - cut.s) > cut.hw + (detail ? 6.5 : 1.5)) list.push(s);
    if (!r.plain) {
      for (let i = r.i0 + 1; i < r.i1; i++) {
        const s = S[i].s;
        if (s <= sA + 0.3 || s >= sB - 0.3 || (S[i + 1].s - s > 2 && s - S[i - 1].s > 2) || cut) continue;
        list = list.filter((v) => v === sA || Math.abs(v - s) > 0.35); list.push(s);
      }
      for (const d of o.lod ? [2, 5] : [0.7, 1.6, 3, 4.6, 6.5]) for (const k of [0, 1]) {
        const s = k ? B.s1 - d : B.s0 + d;
        if (!B.walls[k] || s <= sA + 0.3 || s >= sB - 0.3) continue;
        list = list.filter((v) => v === sA || Math.abs(v - s) > 0.35); list.push(s);
      }
      for (const s of joinStops(B, sA, sB, o.lod > 0)) { list = list.filter((v) => v === sA || Math.abs(v - s) > 0.35); list.push(s); }
      list.sort((a, b) => a - b);
    }
    if (cut) {
      const offs = detail ? [0, cut.hw - 0.35, cut.hw - 0.08, cut.hw + 0.05, cut.hw + 0.5, cut.hw + 1.2, cut.hw + 2.2, cut.hw + 3.4, cut.hw + 4.8, cut.hw + 6.2] : [0, cut.hw - 0.35, cut.hw];
      for (const d of offs) for (const s of d ? [cut.s - d, cut.s + d] : [cut.s]) if (s > sA + 0.05 && s < sB - 0.05) list.push(s);
      list.sort((a, b) => a - b);
    }
    if (!list.length || list[0] > sA) list.unshift(sA);
    list.push(sB);
    list = list.filter((s, i) => !i || s - list[i - 1] > 1e-4);
    const n = list.length - 1;
    const cols = K + 1 + apron.length + 1;
    const sh = new Sheet(n + 3, cols), q = blank(), P = scratch(), dirs: number[][] = [];
    sh.raised = K + 1;
    const fine = cut && K >= 5;
    for (let i = -1; i <= n + 1; i++) {
      const s = clamp(i < 0 ? sA - ds : i > n ? sB + ds : list[i], E.a, E.b);
      B.sect(s, q);
      if (r.plain) { q.free = 0; q.foot = q.toe; q.join = 0; }
      const row = i + 1, X = (off: number) => behind(B, q, off, 0)[0], Z = (off: number) => behind(B, q, off, 0)[2];
      dirs.push([q.nx * 0.5, 1, q.nz * 0.5]);
      const A0 = r.plain ? CREST : CREST - 0.4, y0 = r.plain ? q.top + 0.02 : q.top - SINK * Math.min(1, ease(B, q) * 1.5);
      const zone = M.zones.at(X(q.foot), Z(q.foot)), tone = zone ? 1 : grassTone(q.x, q.z);
      sh.set(row, 0, X(A0), Math.max(y0, M.t.at(X(A0), Z(A0))), Z(A0), s, 9.6, E.rip ? 1 : 0, E.rip ? 0 : 1, 1, 1, 0, 0, 0);
      const run = Math.max(0.02, lerp(q.foot, q.mid, q.join) - CREST);
      const slopeLen = Math.hypot(1, Math.max(0, q.top - q.gy) / Math.max(0.3, run));
      const fixedV = (off: number) => 10 + (off - CREST) * slopeLen;
      const bend = fine ? 1 - smooth(cut.hw + 1.5, cut.hw + 5.5, Math.abs(s - cut.s)) : 0;
      let v = 10;
      for (let j = 0; j <= K; j++) {
        let u = j / K;
        if (bend > 0) {
          const uc = clamp((cut!.face - 1.2 - CREST) / run, 0.1, 0.7), uf = clamp((cut!.face - CREST) / run, uc + 0.05, 0.92), jc = K - 3;
          u = lerp(u, j < jc ? (j / jc) * uc : [uc - 0.004, uc + 0.004, uf + 0.02, 1][j - jc], bend);
        }
        this.on(q, u, E, P);
        v = fixedV(P.o) + (bend > 0 ? (bend * 0.6 * Math.max(0, P.y - lerp(q.top, q.gy, u))) * (P.o > cut!.face ? 1 : -1) : 0);
        if (r.plain) { P.soil = 0; P.agg = j ? 0 : 0.8; P.cover = 0; P.light = 1; P.settle = 0; P.y += 0.02 * (1 - u); }
        else { P.y = Math.max(P.y, Math.max(P.g + LIFT, P.g + (zone?.lift ?? 0) + 0.01)); P.light *= tone; }
        sh.set(row, j + 1, X(P.o), P.y, Z(P.o), s, v, P.soil, P.agg, P.cover, P.light, 0, 0, P.settle);
      }
      for (let j = 0; j < apron.length; j++) {
        if (q.join > 0.01) {
          this.on(q, 1, E, P);
          const oo = P.o + 0.3;
          sh.set(row, K + 2 + j, X(oo), P.y - 0.08, Z(oo), s, fixedV(oo), P.soil, P.agg, 1, P.light * tone, 0, 0, 0);
          continue;
        }
        const lean = this.beyond(q, apron[j], E, P);
        sh.set(row, K + 2 + j, X(P.o), P.y, Z(P.o), s, v + (P.o - q.foot), P.soil, P.agg, P.cover, P.light * tone, q.nx * lean, q.nz * lean, 1);
      }
    }
    sh.emit(o, M, E.rip ? MIX_RIPRAP : B.bed.lesser ? MIX_LESSER : MIX_SOIL, 1, n + 1, (i) => dirs[i]);
    if (detail && !r.plain) this.dress(o, E, sA, sB, scale, tall, new Drawn(sh, 1, n + 1));
  }

  private dress(o: Sink, E: Edge, sA: number, sB: number, scale: number, tall: number, D: Drawn) {
    const B = this.B, R = rng(hash2(Math.round(sA * 10), B.key, 3) * 2 ** 31), q = blank(), P = scratch();
    const len = sB - sA;
    const margin = (s: number) => Math.min(E.hardA ? s - E.a : 99, E.hardB ? E.b - s : 99);
    const nearCulvert = (s: number, d: number) => this.cuts.some((c) => Math.abs(c.s - s) < d);
    B.sect((sA + sB) / 2, q);
    if (E.rip) {
      const span = Math.hypot(q.foot - CREST, q.top - q.gy), cnt = Math.round(len * (span + 1) * 4 * scale);
      for (let i = 0; i < cnt; i++) {
        const s = sA + R() * len, t = 0.5 + R() * (span + 0.8), sz = 0.17 + R() * R() * 0.28, yaw = R() * 6.28, k = 0.75 + R() * 0.3;
        B.sect(s, q);
        const grade = t < span ? (q.top - q.gy) / Math.max(0.5, q.foot - CREST) : 0;
        if (t > span) { if (apronOf(this.B, q) < 1) continue; this.beyond(q, (t - span) * 1.2, E, P); } else this.on(q, t / span, E, P);
        if (P.agg < 0.6 || !this.natural(q) || crowds(B, E.run, s, t / span)) continue;
        const [rx, , rz] = behind(B, q, P.o, 0);
        o.put('earthworks.rock', rx, P.y - sz * (0.35 + 0.55 * Math.min(1, grade)), rz, yaw, sz, k + 0.1);
      }
      for (let i = 0; i < len * 0.8; i++) {
        const s = sA + R() * len, r = R(); B.sect(s, q);
        if (apronOf(B, q) < 1.5 || ease(B, q) < 0.4) continue;
        this.beyond(q, 1.2 + r * 1.2, E, P);
        { const [x, , z] = behind(B, q, P.o, P.y), cell = r < 0.5 ? Plant.Grass : Plant.Dry, [y, h, wide] = rootOn(D, B.M.t, x, z, cell, 0.4 + R() * 0.5, 1.3); plant(o.own(SCRUB), x, y, z, cell, r * 30, h, wide, 1, 0, 0, false); }
      }
      return;
    }
    const out = o.own(SCRUB);
    const span = Math.hypot(Math.max(0.5, q.foot - CREST), tall), reach = span + 2.2;
    const cnt = Math.round(len * reach * 3.0 * scale * scale);
    for (let i = 0; i < cnt; i++) {
      const s = sA + R() * len, t = R() * reach, r1 = R(), r2 = R(), r3 = R();
      const clump = noise(s / 11, t / 5, B.key + 20) * 0.7 + noise(s / 3.5, t / 3, B.key + 21) * 0.3;
      const thin = t > span ? 1 - (t - span) / 2.6 : 1;
      if (r1 > (smooth(0.33, 0.62, clump) * 0.85 + 0.1) * thin || margin(s) < 0.8 || nearCulvert(s, 2.6)) continue;
      B.sect(s, q);
      if (ease(B, q) < 0.4 || q.off < 1) continue;
      if (t < span) this.on(q, t / span, E, P);
      else { if (q.join > 0.01 || apronOf(this.B, q) < 1) continue; this.beyond(q, ((t - span) / 2.2) * 2.8, E, P); if (q.ditch > 0.5 && r2 < 0.5) P.soil = 0; else if (q.trail > 0.3 && P.soil > 0.2) continue; }
      if (P.o < B.bed.toe + 0.2 || crowds(B, E.run, s, t / span)) continue;
      if (P.agg > 0.35 || P.soil > 0.45) { if (r2 > (P.agg > P.soil ? 0.2 : 0.1) || P.agg > 0.7 || P.soil > 0.8) continue; }
      const kind = noise(s / 23, 4 + t / 8, B.key + 22), dry = noise(s / 13, t / 6, B.key + 23);
      const cell = kind > 0.78 && r2 < 0.12 ? Plant.Goldenrod : kind < 0.34 && r2 < 0.4 ? Plant.Forb : r2 < 0.05 + 0.3 * smooth(0.5, 0.7, dry) ? Plant.Dry : r2 < 0.45 ? Plant.Seeded : Plant.Grass;
      const h = ((cell >= Plant.Goldenrod ? 0.6 : 0.38) + r3 * r3 * 0.55) * (0.4 + 1.2 * clump) * (0.6 + 0.4 * thin) + (t > span && q.ditch > 0.5 ? 0.25 : 0);
      const lean = t < span ? 0.2 : 0;
      const [x, , z] = behind(B, q, P.o, P.y), [y, tall, wide] = rootOn(D, B.M.t, x, z, cell, h, cell >= Plant.Goldenrod ? 1.1 : 1.15 + r1 * 0.5);
      plant(out, x, y, z, cell, r3 * 40 + i, tall, wide, 0.85 + 0.3 * ((r2 * 7.3) % 1), q.nx * lean, q.nz * lean, false);
    }
    if (tall > 1) for (let s = Math.floor(sA / 5) * 5; s < sB; s += 5) {
      if (s < sA) continue;
      const Q = rng(hash2(s / 5, B.key, 9) * 2 ** 31), dens = smooth(0.55, 0.78, noise(s / 40, 1, B.key + 30));
      if (Q() > dens * 0.6 + 0.03) continue;
      const at = s + Q() * 3, u = 0.45 + Q() * 0.5, size = 0.6 + Q() * 0.6;
      if (margin(at) < 2 || nearCulvert(at, 5.5) || joinAt(B, E.run, at)) continue;
      B.sect(at, q); this.on(q, Math.min(u, 1), E, P);
      if (ease(B, q) < 0.9 || q.join > 0.2 || P.soil > 0.4 || P.agg > 0.3) continue;
      const [X, , Z] = behind(B, q, P.o, P.y);
      bush(o, X, D.at(X, Z, B.M.t.at(X, Z)), Z, size, Q, q.nx, q.nz, (q.top - q.gy) / Math.max(1, q.foot - CREST));
    }
  }
}

export function bush(o: Sink, x: number, y: number, z: number, size: number, R: () => number, nx = 0, nz = 0, grade = 0) {
  const out = o.own(SCRUB), alt = R(), cell = alt < 0.5 ? Plant.Leaves : Plant.LeavesAlt;
  plant(out, x, y - 0.3 * size, z, Plant.Bramble, R() * 6.28, 1.3 * size, 1.4, 0.95);
  const n = 5 + Math.floor(size * 3);
  for (let i = 0; i < n; i++) {
    const a = R() * 6.28, r = (i ? 0.25 + R() * 0.5 : 0) * size, dx = Math.cos(a) * r, dz = Math.sin(a) * r, lift = (i ? 0.5 + R() * 0.5 : 1.0) * size * (1 - (r / size) * 0.45);
    const h = (0.8 + R() * 0.5) * size, drop = -(dx * nx + dz * nz) * grade;
    plant(out, x + dx, y + drop + lift - h / 2, z + dz, cell, a + R(), h, 1.15, 0.85 + ((alt * 7) % 1) * 0.12 + (lift / size) * 0.3, Math.cos(a) * 0.5 * (i ? 1 : 0), Math.sin(a) * 0.5 * (i ? 1 : 0));
  }
}
