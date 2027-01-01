

import type { BalconySpec } from '../../../core/data.ts';
import { hardGrounds, quadsOutline } from '../../../core/hard-ground.ts';
import { pt2, SURF, type MeshBuf, type Surf } from '../mesh.ts';
import type { City, Door, Model, Wall } from '../model.ts';
import type { Balcony } from '../place.ts';

const SLAB = 0.1, AIR = 0.04;
const SHORTEST = 2.0;
const WIDEST = 5.5;
const BESIDE = 0.35;
const LIFT = 0.12;
const BASE: Surf = { s: SURF.concrete, c: 0xa29e95 };

const PLAIN = new Set<Door['kind']>(['flush', 'stoop', 'recess', 'canopy', 'awning']);

const loose = new WeakSet<Balcony>();
export function noteBalcony(src: BalconySpec, b: Balcony) { if (!Array.isArray(src.storeys) && !Array.isArray(src.at)) loose.add(b); }

const patios = new WeakMap<Balcony, number>();

const over = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
const ordinary = (b: Balcony) => b.kind === 'balcony' && !b.access;
const hooded = (o: Door) => o.kind === 'stoop' && ['house', 'shed', 'apartment', 'dorm'].includes(o.wall.style.arch);

function extent(o: Door): [number, number] {
  const hw = o.w / 2, arch = o.wall.style.arch;
  switch (o.kind) {
    case 'recess': { const f = arch === 'house' ? 0.2 : 0.35; return [hw + f, f]; }
    case 'canopy': return [hw + (o.w > 2.5 ? 1.5 : 0.6), o.w > 2.5 ? 0.95 : 0.6];
    case 'awning': return [hw + 0.4, 0.75];
    case 'stoop': return hooded(o) ? [hw + 0.5, 1] : [hw + 0.12, 0.12];
    default: return [hw + 0.12, 0.12];
  }
}

interface Board { y: number; o: number; w: number; h: number; rail: boolean }

export function fitBoard(o: Door, at: number, w: number, h: number, out: number, chars: number): Board | undefined {
  const list = o.wall.fit?.balconies;
  if (!list?.length || out >= 0.2 || o.shade || o.seat || o.wall.arc || !PLAIN.has(o.kind)) return;
  const y = o.ground + o.rise, least = Math.max(1, chars * 0.12);
  let b: Balcony | undefined, half = w / 2;
  for (const k of list) {
    if (!ordinary(k) || k.y < y + 1 || over(k.y - SLAB - 0.1, k.y + 1.1, at - h / 2, at + h / 2) <= 0) continue;
    if (over(k.s0, k.s1, o.s - o.w / 2, o.s + o.w / 2) > 0.15) { if (!b || k.y < b.y) b = k; }
    else half = Math.min(half, Math.max(k.s0 - o.s, o.s - k.s1) - 0.15);
  }
  if (!b) return half < w / 2 && half * 2 >= least ? { y: at, o: out, w: half * 2, h: Math.min(h, Math.max(0.4, half / 2)), rail: false } : undefined;
  if (b.curved || b.rail === 'none' || b.y > y + 4.5) return;
  const width = Math.min(w, 2 * (Math.min(o.s - b.s0, b.s1 - o.s) - 0.15), Math.max(1.4, chars * 0.3 + 0.4));
  return width < least ? undefined : { y: b.y + 0.6, o: b.depth + 0.1, w: width, h: 0.6, rail: true };
}

export function drawRailBoard(buf: MeshBuf, o: Door, k: Board, c: number) {
  if (k.rail) buf.paint({ c, s: SURF.plain }).ebox(o.wall.e, o.s - k.w / 2, o.s + k.w / 2, k.y - k.h / 2, k.y + k.h / 2, k.o - 0.14, k.o - 0.01);
}

function layPatios(city: City, m: Model) {
  m.detail!.forEach((d, mi) => {
    const q = m.masses[mi];
    if (!q.grounded) return;
    for (const w of d.walls) {
      const F = w.fit;
      if (!F?.balconies.length || w.arc) continue;
      const gone: Balcony[] = [];
      for (const b of F.balconies) {
        if (!ordinary(b) || b.curved || b.y > q.y0 + 0.5) continue;
        if (m.doors!.some((o) => o.wall === w && over(b.s0, b.s1, o.s - o.w / 2, o.s + o.w / 2) > 0)) { gone.push(b); continue; }
        let lo = Infinity, hi = -Infinity;
        const n = Math.max(1, Math.ceil((b.s1 - b.s0) / 3));
        for (let i = 0; i <= n; i++) for (const out of [0.2, b.depth]) {
          const g = city.groundY(...pt2(w.e, b.s0 + ((b.s1 - b.s0) * i) / n, out));
          lo = Math.min(lo, g); hi = Math.max(hi, g);
        }
        const up = Math.max(0, hi + LIFT - 0.08 - b.y);
        if (up > 0.6 || b.h - up < 2.2) continue;
        b.y += up; b.h -= up;
        patios.set(b, lo);
      }
      if (gone.length) F.balconies = F.balconies.filter((b) => !gone.includes(b));
    }
  });
}

export function drawPatios(buf: MeshBuf, m: Model, w: Wall, lod: number) {
  const list = w.fit!.balconies;
  if (!list.length || lod > 1) return;
  let quads: number[] | undefined, owner = '';
  for (const b of list) {
    const lo = patios.get(b);
    if (lo === undefined) continue;
    buf.paint(BASE).ebox(w.e, b.s0 + 0.01, b.s1 - 0.01, lo - 0.6, b.y, 0, b.depth - 0.01, 3);
    if (lod || !hardGrounds.on) continue;
    owner ||= `patio:${m.id}:${w.e.a[0].toFixed(1)},${w.e.a[1].toFixed(1)}`;
    if (hardGrounds.wants(owner)) (quads ??= []).push(...pt2(w.e, b.s0, 0), ...pt2(w.e, b.s1, 0), ...pt2(w.e, b.s1, b.depth), ...pt2(w.e, b.s0, b.depth));
  }
  if (quads && hardGrounds.claim(owner)) hardGrounds.add(quadsOutline(quads));
}

function makeRoom(o: Door) {
  const F = o.wall.fit!, y = o.ground + o.rise, [hw, up] = extent(o), want = hw + BESIDE;
  for (const b of F.balconies) {
    if (!ordinary(b) || b.curved || patios.has(b) || b.y < y + 1 || b.y - SLAB > y + o.h + up + 0.15) continue;
    const W = b.s1 - b.s0, right = (b.s0 + b.s1) / 2 > o.s, gap = right ? b.s0 - o.s : o.s - b.s1;
    if (W > WIDEST || gap < o.w / 2 - 0.15 || gap >= want) continue;
    const cut = Math.min(want - gap, W * 0.25, W - 2.2);
    if (cut < 0.05) continue;
    const { s0, s1 } = b;
    for (const k of F.balconies) if (ordinary(k) && !patios.has(k) && k.s0 === s0 && k.s1 === s1) { if (right) k.s0 += cut; else k.s1 -= cut; }
  }
}

function lower(o: Door, deck: number, frame: number) {
  if (o.rise < 0.3 || o.ramp || !(o.src.inferred || o.src.steps === undefined)) return false;
  const room = deck - SLAB - AIR - o.ground - frame, need = Math.min(o.h, SHORTEST);
  if (room < need) return false;
  o.rise = Math.max(0, Math.floor(Math.min(o.rise, room - need) / 0.16 + 1e-6) * 0.16);
  return true;
}

function cutBack(o: Door, b: Balcony, hw: number) {
  const W = b.s1 - b.s0, a = o.s - hw - BESIDE - b.s0, z = b.s1 - (o.s + hw + BESIDE);
  if (b.curved || Math.max(a, z) < Math.max(3, W / 2)) return false;
  if (a >= z) b.s1 = b.s0 + a; else b.s0 = b.s1 - z;
  return true;
}

export function clearEntrances(city: City, m: Model) {
  if (!Array.isArray(m.b.balconies) || m.terraces?.length) return;
  layPatios(city, m);
  for (const o of m.doors ?? []) {
    const F = o.wall.fit;
    if (!F?.balconies.length || !PLAIN.has(o.kind) || o.wall.arc || o.seat || o.shade || o.cols) continue;
    makeRoom(o);
    const y = o.ground + o.rise, [hw, up] = extent(o), frame = o.kind === 'recess' ? up : 0.12;
    const hits = F.balconies.filter((b) => ordinary(b) && over(b.s0, b.s1, o.s - hw, o.s + hw) > 0.15 && b.y > y + 0.3 && b.y - SLAB < y + o.h + up + AIR);
    if (!hits.length) continue;
    const spare = (b: Balcony) => F.balconies.some((k) => !hits.includes(k) && ordinary(k) && k.y > b.y + 1 && over(k.s0, k.s1, b.s0, b.s1) > 1);
    const gone = hits.filter((b) => loose.has(b) && b.s1 - b.s0 <= WIDEST && spare(b));
    const left = hits.filter((b) => !gone.includes(b));
    if (left.length) {
      const deck = Math.min(...left.map((b) => b.y)), fits = () => Math.min(o.h, SHORTEST) + frame <= deck - SLAB - (o.ground + o.rise) + 0.06;
      if (fits() || (!left.every((b) => spare(b) && b.s1 - b.s0 <= WIDEST) && lower(o, deck, frame))) {
        const room = deck - SLAB - AIR - (o.ground + o.rise);
        if (o.kind === 'canopy' || o.kind === 'awning' || hooded(o)) { o.kind = 'flush'; o.depth = Math.min(o.depth, 1.3); o.span = Math.min(o.span, o.w + 1); }
        o.h = Math.max(Math.min(o.h, SHORTEST), Math.min(o.h, room - frame));
      } else for (const b of left) {
        if (b.s1 - b.s0 > WIDEST && cutBack(o, b, hw)) continue;
        if (spare(b)) gone.push(b);
      }
    }
    if (gone.length) F.balconies = F.balconies.filter((b) => !gone.includes(b));
  }
}
