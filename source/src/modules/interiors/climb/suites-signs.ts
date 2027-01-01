
import type { Business, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import type { BuildOpts } from '../build.ts';
import type { Item } from '../furnish.ts';
import { faceOf, leavesOf } from '../gen/wayfinding.ts';
import { clamp, segDist } from '../geom.ts';
import { isCirculation, normKind, tenantKind } from '../kinds.ts';
import type { Finish } from '../looks/stage.ts';
import type { Mesher, UV } from '../mesher.ts';
import { floorLabel, groundFloor, type Cut, type Door, type PRoom, type Plan, type Wall } from '../plan.ts';
import { firmName, shortName, suiteIn, suitesOn } from './suites.ts';

type G = CanvasRenderingContext2D;
const SANS = '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif', SERIF = 'Georgia, "Liberation Serif", "Times New Roman", serif';
const css = (h: number) => `#${h.toString(16).padStart(6, '0')}`;
const hex = (s?: string) => (typeof s === 'string' && /^#?[0-9a-f]{6}$/i.test(s) ? parseInt(s.replace('#', ''), 16) : undefined);
const mix = (a: number, b: number, t: number) => [16, 8, 0].reduce((c, s) => c | (Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s), 0);
const lum = (c: number) => { const f = (s: number) => { const v = ((c >> s) & 255) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(16) + 0.7152 * f(8) + 0.0722 * f(0); };
export const contrast = (a: number, b: number) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const chroma = (c: number) => { const v = [16, 8, 0].map((s) => (c >> s) & 255); return Math.max(...v) - Math.min(...v); };
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 99991, 7);

const HOUSE = [0x1f3a5f, 0x24504a, 0x7a2e2a, 0x3d4450, 0x5a3460, 0x8a4b1f, 0x2f5d3a, 0x27496d];
const PAPER = 0xf6f5f1, INK = 0x1d232b, FRAME = 0x2c3036, STEEL = 0xa9adb2;

function legible(c: number, bg: number, want = 4.5) {
  const to = lum(bg) > 0.3 ? 0x000000 : 0xffffff;
  for (let k = 0; k <= 1; k += 0.1) { const m = mix(c, to, k); if (contrast(m, bg) >= want) return m; }
  return to;
}

export interface Livery { bg: number; fg: number; accent: number;   wall: number; font: string }
export function livery(t: Business): Livery {
  const own = HOUSE[hash(t.id) % HOUSE.length], s = t.sign ?? {};
  const bg = hex(s.background) ?? own, fg0 = hex(s.color) ?? (lum(bg) > 0.3 ? INK : PAPER), fg = legible(fg0, bg);
  const vivid = [hex(s.accent), fg0, bg].find((c) => c !== undefined && chroma(c) > 50 && lum(c) < 0.8);
  const accent = vivid ?? (hex(s.background) === undefined ? mix(own, 0xffffff, 0.45) : lum(bg) > 0.3 ? mix(fg, 0xffffff, 0.25) : mix(bg, 0xffffff, 0.4));
  let wall = vivid ?? (lum(bg) < 0.3 && hex(s.background) !== undefined ? bg : own);
  wall = legible(mix(wall, 0x30343a, 0.18), PAPER, 5);
  return { bg, fg, accent, wall, font: s.font === 'serif' ? SERIF : SANS };
}

const fill = (g: G, c: number | string, x: number, y: number, w: number, h: number) => { g.fillStyle = typeof c === 'number' ? css(c) : c; g.fillRect(x, y, w, h); };
const width = (g: G, s: string, size: number, weight: number, font: string) => { g.font = `${weight} ${size}px ${font}`; return g.measureText(s).width || 1; };
function text(g: G, s: string, x: number, y: number, max: number, size: number, c: number | string, weight = 600, align: CanvasTextAlign = 'left', font = SANS) {
  const k = Math.min(1, max / width(g, s, size, weight, font));
  g.font = `${weight} ${size * k}px ${font}`;
  g.fillStyle = typeof c === 'number' ? css(c) : c; g.textAlign = align; g.textBaseline = 'middle';
  g.fillText(s, x, y + size * k * 0.05);
}
function block(g: G, s: string, x: number, y: number, max: number, size: number, c: number, weight: number, align: CanvasTextAlign, font: string, split = 0.72) {
  const one = Math.min(size, (size * max) / width(g, s, size, weight, font)), w = s.split(' ');
  let best: [string, string] | undefined, bw = Infinity;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), m = Math.max(width(g, a, size, weight, font), width(g, b, size, weight, font));
    if (m < bw) { bw = m; best = [a, b]; }
  }
  const two = Math.min(size * split, (size * max) / bw);
  if (!best || one >= two * 1.05) { text(g, s, x, y, max, one, c, weight, align, font); return; }
  text(g, best[0], x, y - two * 0.58, max, two, c, weight, align, font);
  text(g, best[1], x, y + two * 0.58, max, two, c, weight, align, font);
}

const plaque = (name: string, sub: string, L: Livery) => (g: G, w: number, h: number) => {
  fill(g, L.bg, -4, -4, w + 8, h + 8);
  fill(g, L.accent, -4, -4, h * 0.12 + 4, h + 8);
  const x = h * 0.26, max = w - x - h * 0.14;
  block(g, name, x, sub ? h * 0.39 : h * 0.5, max, h * 0.4, L.fg, 700, 'left', L.font, sub ? 0.6 : 0.72);
  if (sub) text(g, sub, x, h * 0.84, max, h * 0.16, mix(L.fg, L.bg, 0.25), 500);
};
const banner = (name: string, L: Livery, bg = L.bg, fg = L.fg) => (g: G, w: number, h: number) => {
  fill(g, bg, -4, -4, w + 8, h + 8);
  fill(g, L.accent === bg ? fg : L.accent, w * 0.38, h * 0.84, w * 0.24, h * 0.05);
  text(g, name, w / 2, h * 0.45, w * 0.9, h * 0.52, fg, 700, 'center', L.font);
};

export interface Entry { name: string; where: string; color: number }
const directory = (title: string, head: string, rows: Entry[], cols: number) => (g: G, w: number, h: number) => {
  fill(g, INK, -4, -4, w + 8, h + 8);
  const top = Math.min(h * 0.24, w * 0.17), pad = w * 0.04;
  fill(g, 0x2a323d, -4, -4, w + 8, top + 4);
  fill(g, 0xc8a45a, -4, top, w + 8, top * 0.05);
  text(g, head.toUpperCase(), pad, top * 0.3, w - pad * 2, top * 0.2, 0xd9bd80, 700);
  text(g, title, pad, top * 0.66, w - pad * 2, top * 0.36, PAPER, 700);
  const per = Math.ceil(rows.length / cols), y0 = top + top * 0.25, rh = (h - y0 - top * 0.2) / per;
  const cw = (w - pad * 2 - pad * (cols - 1)) / cols;
  rows.forEach((r, i) => {
    const x = pad + Math.floor(i / per) * (cw + pad), y = y0 + ((i % per) + 0.5) * rh, side = cw * 0.2;
    fill(g, legible(r.color, INK, 3), x, y - rh * 0.3, rh * 0.22, rh * 0.6);
    text(g, r.name, x + rh * 0.5, y, cw - side - rh * 0.8, rh * 0.58, PAPER, 600);
    text(g, r.where, x + cw, y, side, rh * 0.52, 0xc8d0dc, 600, 'right');
    fill(g, 'rgba(255,255,255,.12)', x, y + rh / 2, cw, Math.max(0.6, rh * 0.03));
  });
};

const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const off = (a: XZ, n: XZ, k: number): XZ => [a[0] + n[0] * k, a[1] + n[1] * k];
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const into = (d: Door, i: number): XZ => (d.a === i ? d.n : [-d.n[0], -d.n[1]]);
const along = (w: Wall, p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;
const hall = (r: PRoom | undefined) => !!r && isCirculation(r.kind) && !r.src.unit;

export interface Hung { kind: 'plaque' | 'over' | 'hung' | 'inside' | 'directory'; at: XZ; n: XZ; y: number; w: number; h: number; room: number; of?: number; ceil?: number; rows?: Entry[]; cols?: number; title?: string }

function depths(plan: Plan) {
  const d = new Map<number, number>(), q: number[] = [];
  for (const r of plan.rooms) if (hall(r)) { d.set(r.i, 0); q.push(r.i); }
  for (let i = 0; i < q.length; i++) for (const o of plan.rooms[q[i]].doors) {
    if (o.b < 0) continue;
    const j = across(o, q[i]);
    if (!d.has(j)) { d.set(j, d.get(q[i])! + 1); q.push(j); }
  }
  return d;
}

const floorNo = (f: InteriorFloor) => (f.level < 0 ? 'B' : String(f.level + 1));

export function roster(L: InteriorLayout, find: (id: string) => Business | undefined) {
  const best = new Map<string, { name: string; f: InteriorFloor; num: string; color: number; rank: number }>();
  for (const f of L.floors) for (const r of f.rooms) {
    if (!r.tenant || r.unit || r.home || /restroom|bath|kitchen|storage|stair|elev|corridor|void/.test(r.kind)) continue;
    const t = find(r.tenant);
    if (t ? !tenantKind(t) : !/[A-Z ]/.test(r.tenant)) continue;
    const id = t?.id ?? r.tenant, name = firmName(t?.name ?? r.tenant);
    const rank = (r.name === (t?.name ?? r.tenant) ? 2 : 0) + (isCirculation(normKind(r.kind, L.kind)) ? 0 : 1);
    if ((best.get(id)?.rank ?? -1) >= rank) continue;
    best.set(id, { name, f, num: r.number ? String(r.number) : '', color: t ? livery(t).wall : 0x8a94a6, rank });
  }
  return [...best.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function layoutSigns(plan: Plan, L: InteriorLayout, find: (id: string) => Business | undefined, taken: { at: XZ; r: number; y0: number; y1: number }[] = [], fin?: Finish[]): Hung[] {
  if (!L.floors.some((f) => suitesOn(f).some((s) => s.fresh))) return [];
  const out: Hung[] = [], held = taken.slice();
  const items = new Map<number, Item[]>();
  for (const it of plan.items) if (it.h >= 0.12) (items.get(it.room) ?? items.set(it.room, []).get(it.room)!).push(it);
  const leaves = new Map<number, { a: XZ; b: XZ; top: number }[]>();
  for (const d of plan.doors) for (const l of leavesOf(plan, d)) (leaves.get(d.a) ?? leaves.set(d.a, []).get(d.a)!).push(l);

  const busy = (ri: number, a: XZ, b: XZ, y0: number, y1: number, pad: number, deep = pad) => {
    if (held.some((q) => q.y0 < y1 && q.y1 > y0 && segDist(q.at[0], q.at[1], a, b).d < q.r + 0.08 + Math.max(0, deep - pad))) return true;
    const len = dist(a, b) || 1e-6, ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, hl = len / 2 + pad;
    for (const l of leaves.get(ri) ?? []) if (y0 < l.top) for (let k = 0; k <= 6; k++) {
      const x = l.a[0] + ((l.b[0] - l.a[0]) * k) / 6 - mx, z = l.a[1] + ((l.b[1] - l.a[1]) * k) / 6 - mz;
      if (Math.abs(x * ux + z * uz) < hl + 0.1 && Math.abs(z * ux - x * uz) < deep + 0.1) return true;
    }
    for (const it of items.get(ri) ?? []) {
      const x = it.x - mx, z = it.z - mz;
      if (it.y > y1 || it.y + it.h < y0 || Math.hypot(x, z) > Math.hypot(it.w, it.d) / 2 + Math.hypot(hl, deep)) continue;
      const c = Math.cos(it.yaw), s = Math.sin(it.yaw), p = Math.abs(c * ux - s * uz), q = Math.abs(s * ux + c * uz), hw = it.w / 2, hd = it.d / 2;
      if (Math.abs(x * ux + z * uz) < hl + hw * p + hd * q && Math.abs(z * ux - x * uz) < deep + hw * q + hd * p
        && Math.abs(x * c - z * s) < hw + hl * p + deep * q && Math.abs(x * s + z * c) < hd + hl * q + deep * p) return true;
    }
    return false;
  };
  const covered = (ri: number, w: Wall, t0: number, t1: number, y0: number, y1: number, pad: number, reach: number) => {
    const f = faceOf(plan, w, ri), m = (reach - 0.1) / 2;
    return busy(ri, f.at(t0, m), f.at(t1, m), y0, y1, pad, (reach + 0.1) / 2);
  };
  const plain = (r: PRoom) => !r.look?.bays && !r.look?.classic && r.src.space?.place?.enclosed !== 'glass' && !r.src.space?.features?.some((q) => /glass_walls|mural|signage_wall|living_wall/.test(q.feature));
  const solid = (w: Wall, t0: number, t1: number, y0: number, y1: number, pad: number) => t0 >= 0.18 && t1 <= w.len - 0.18 && !w.gap
    && !w.cuts.some((c) => c.t0 < t1 + pad && c.t1 > t0 - pad && c.y0 < y1 + 0.1 && c.y1 > y0 - 0.1);
  const fits = (r: PRoom, w: Wall, t: number, sw: number, y: number, sh: number, pad = 0.2, reach = 0.25) => {
    if (y + sh > r.h - 0.08 || !solid(w, t - sw / 2, t + sw / 2, y, y + sh, pad)) return false;
    const f = faceOf(plan, w, r.i);
    return plan.roomAt(...f.at(t, 0.5)) === r.i && !covered(r.i, w, t - sw / 2, t + sw / 2, y - 0.1, y + sh + 0.08, 0.15, reach + 0.12);
  };
  const hang = (h: Hung) => { out.push(h); held.push({ at: h.at, r: h.w / 2, y0: h.y, y1: h.y + h.h }); };
  const onWall = (kind: Hung['kind'], r: PRoom, w: Wall, t: number, y: number, sw: number, sh: number, more: Partial<Hung> = {}) => {
    const f = faceOf(plan, w, r.i);
    hang({ kind, at: f.at(t), n: f.n, y, w: sw, h: sh, room: r.i, ...more });
  };
  const wallOf = (r: PRoom, d: Door): { w: Wall; c: Cut } | undefined => {
    for (const w of [d.wall, ...r.walls]) {
      if (w.left !== r.i && w.right !== r.i) continue;
      if (segDist(d.at[0], d.at[1], w.a, w.b).d > (d.gap || 0) + 0.3) continue;
      const t = along(w, d.at), c = w.cuts.find((q) => q.kind !== 'window' && t > q.t0 - 0.05 && t < q.t1 + 0.05);
      if (c) return { w, c };
    }
  };
  const view = (p: XZ, n: XZ, ri: number, max: number) => { let k = 0.25; while (k < max && plan.roomAt(...off(p, n, k)) === ri) k += 0.25; return k; };

  const deep = depths(plan);
  for (const r of plan.rooms) {
    const s = suiteIn(r.src);
    if (!s || !r.reached) continue;
    const d = r.doors.filter((q) => q.b >= 0 && q.kind !== 'exit' && plan.rooms[across(q, r.i)].reached)
      .sort((p, q) => (deep.get(across(p, r.i)) ?? 99) - (deep.get(across(q, r.i)) ?? 99) || q.w - p.w)[0];
    if (!d) continue;
    const o = plan.rooms[across(d, r.i)], at = wallOf(o, d);
    if (at && plain(o)) {
      const { w, c } = at, mid = (c.t0 + c.t1) / 2, cw = c.t1 - c.t0, big = r.area > 100;
      let sw = big ? 1.0 : 0.8, sh = big ? 0.4 : 0.34, y = 1.38, side: number | undefined;
      for (const [k, lift, gap] of [[1, 0, 0.28], [0.75, 0, 0.2], [0.75, 0.5, 0.2]]) {
        const w1 = sw * k, h1 = sh * k;
        side = [c.t1 + gap + w1 / 2, c.t0 - gap - w1 / 2].find((t) => fits(o, w, t, w1, y + lift, h1, gap - 0.08));
        if (side !== undefined) { sw = w1; sh = h1; y += lift; break; }
      }
      const lid = Math.min(o.h, r.h), over = Math.min(0.36, lid - c.y1 - 0.16), ow = clamp(cw, 1.3, 2.4);
      if (side !== undefined) onWall('plaque', o, w, side, y, sw, sh, { of: r.i });
      else if (over >= 0.24 && !w.gap && mid - ow / 2 > 0.15 && mid + ow / 2 < w.len - 0.15 && !w.cuts.some((q) => q !== c && q.t0 < mid + ow / 2 + 0.1 && q.t1 > mid - ow / 2 - 0.1 && q.y1 > c.y1) && !covered(o.i, w, mid - ow / 2, mid + ow / 2, c.y1 + 0.1, c.y1 + 0.1 + over, 0.05, 0.2))
        onWall('over', o, w, mid, c.y1 + 0.1, ow, over, { of: r.i });
      else if (c.kind === 'open' && lid >= 2.9 && cw >= 1.8) {
        const f = faceOf(plan, w, o.i), hw = Math.min(2.4, cw - 0.4), hh = 0.36, hy = Math.min(2.35, lid - hh - 0.15);
        if (!busy(o.i, f.at(mid - hw / 2, 0.1), f.at(mid + hw / 2, 0.1), hy, lid, 0.05)) hang({ kind: 'hung', at: f.at(mid, 0.12), n: f.n, y: hy, w: hw, h: hh, room: o.i, of: r.i, ceil: lid });
      }
    }

    if (r.area < 24 || r.look || !plain(r) || (fin && fin[r.i].ceil === 'sky')) continue;
    const n = into(d, r.i), sw = clamp(Math.sqrt(r.area) * 0.22, 1.5, 3.2), sh = sw / 4.5;
    let best: { w: Wall; t: number; y: number } | undefined, bs = -Infinity;
    for (const w of r.walls) {
      if (w.len < sw + 1 || w === d.wall || w.left < 0 || w.right < 0) continue;
      const f = faceOf(plan, w, r.i), facing = -(f.n[0] * n[0] + f.n[1] * n[1]);
      for (const k of [0.5, 0.35, 0.65, 0.22, 0.78]) {
        const t = clamp(k * w.len, sw / 2 + 0.5, w.len - sw / 2 - 0.5);
        for (const y of [1.75, 2.15]) {
          const top = Math.min(y, r.h - sh - 0.3);
          if (top < 1.5 || !fits(r, w, t, sw, top, sh, 0.4, 0.3)) continue;
          const p = f.at(t), far = view(p, f.n, r.i, 8);
          if (far < 2.5) continue;
          const sc = facing * 3 + Math.min(far, 6) * 0.4 - Math.abs(k - 0.5) * 2 - (top - 1.75) * 2 - Math.max(0, 4 - dist(p, d.at));
          if (sc > bs) { bs = sc; best = { w, t, y: top }; }
          break;
        }
      }
    }
    if (best) onWall('inside', r, best.w, best.t, best.y, sw, sh, { of: r.i });
  }

  const ground = groundFloor(L) === plan.floor, all = roster(L, find);
  const list = ground ? all : all.filter((e) => e.f === plan.floor);
  if (list.length >= (ground ? 3 : 2) && (ground || suitesOn(plan.floor).some((s) => s.fresh))) {
    const exits = plan.exits.filter((e) => !/service|loading/.test(e.out.kind ?? '')).sort((a, b) => +!!b.out.main - +!!a.out.main || +hall(plan.rooms[b.door.a]) - +hall(plan.rooms[a.door.a]));
    const lift = plan.links.find((l) => l.kind === 'elevator') ?? plan.links[0];
    const from: XZ | undefined = ground ? exits[0] && (exits[0].land ?? exits[0].spot) : lift?.spot;
    if (from) {
      const many = L.floors.length > 1;
      const rows = list.slice(0, 60).map((e): Entry => ({ name: e.name.length > 30 ? shortName({ name: e.name } as Business, 30) : e.name, where: ground && many ? floorNo(e.f) : e.num, color: e.color }));
      const cols = rows.length > 36 ? 3 : rows.length > 14 ? 2 : 1, per = Math.ceil(rows.length / cols);
      const rh = per > 14 ? 0.062 : per > 8 ? 0.075 : 0.095, cw = cols > 1 ? 0.62 : 0.95;
      for (const k of [1, 0.8]) {
        const sw = (cw * cols + 0.15) * k, sh = clamp(per * rh * k + sw * 0.17 * 1.45, 0.45, 1.75), y = clamp(1.55 - sh / 2, 0.75, 1.2);
        let best: { r: PRoom; w: Wall; t: number } | undefined, bs = Infinity;
        for (const r of plan.rooms) {
          if (!hall(r) || !r.reached || !plain(r)) continue;
          for (const w of r.walls) {
            if (w.len < sw + 0.8 || segDist(from[0], from[1], w.a, w.b).d > 16) continue;
            const f = faceOf(plan, w, r.i), steps = Math.max(1, Math.floor((w.len - sw - 0.8) / 0.5));
            for (let i = 0; i <= steps; i++) {
              const t = sw / 2 + 0.4 + ((w.len - sw - 0.8) * i) / steps, p = f.at(t), far = dist(p, from);
              if (far > 16 || far < 1.2) continue;
              const face = (f.n[0] * (from[0] - p[0]) + f.n[1] * (from[1] - p[1])) / far;
              const sc = Math.abs(far - 3.5) - face * 2.5 - (r.kind === 'lobby' ? 3 : 0);
              if (sc >= bs || !fits(r, w, t, sw, y, sh, 0.35, 0.4) || view(p, f.n, r.i, 2) < 1.75) continue;
              if (plan.links.some((l) => dist(l.spot, p) < 1.6)) continue;
              if (busy(r.i, f.at(t - sw / 2, 0.6), f.at(t + sw / 2, 0.6), 0.3, 1.8, 0.2, 0.3)) continue;
              bs = sc; best = { r, w, t };
            }
          }
        }
        if (best) { onWall('directory', best.r, best.w, best.t, y, sw, sh, { rows, cols, title: ground ? (many ? 'Tenant directory  |  Floor' : 'Tenant directory') : `${floorLabel(plan.floor)} · Tenants` }); break; }
      }
    }
  }
  return out;
}

const face = (M: Mesher, uv: UV, w: number, h: number, y: number, z: number, back = false) =>
  back ? M.quad('sign', 0xffffff, [-w / 2, y, z], [w, 0, 0], [0, h, 0], uv) : M.quad('sign', 0xffffff, [w / 2, y, -z], [-w, 0, 0], [0, h, 0], uv);

export function dressSuites(o: BuildOpts, M: Mesher, fin: Finish[]) {
  try {
    const { plan, layout, atlas } = o;
    if (!layout.floors.some((f) => suitesOn(f).length)) return;
    const S = M.bufs.get('sign')?.pos ?? [], taken = [];
    for (let i = 0; i + 11 < S.length; i += 12) taken.push({ at: [(S[i] + S[i + 6]) / 2, (S[i + 2] + S[i + 8]) / 2] as XZ, r: Math.hypot(S[i + 6] - S[i], S[i + 8] - S[i + 2]) / 2, y0: Math.min(S[i + 1], S[i + 7]), y1: Math.max(S[i + 1], S[i + 7]) });
    for (const h of o.homes ?? []) taken.push({ at: h.at, r: 1, y0: 0, y1: 2.4 });
    const px = (m: number) => Math.round(m * 320);
    for (const h of layoutSigns(plan, layout, o.tenant, taken, fin)) {
      M.place(h.at[0], 0, h.at[1], yawFromDir(h.n[0], h.n[1]));
      const W = px(h.w), H = px(h.h);
      if (h.kind === 'directory') {
        const uv = atlas.add(`suite|dir|${layout.id}|${plan.index}`, W, H, directory(layout.name || 'Directory', h.title!, h.rows!, h.cols!));
        M.box('metal', FRAME, 0, h.y - 0.04, -0.03, h.w + 0.08, h.h + 0.08, 0.06);
        face(M, uv, h.w, h.h, h.y, 0.064);
        continue;
      }
      const r = plan.rooms[h.of!], s = suiteIn(r.src)!, L = livery(s.t), name = firmName(s.t.name), key = `suite|${h.kind}|${s.t.id}`;
      if (h.kind === 'plaque') {
        const sub = r.src.number ? `Suite ${r.src.number}` : '';
        M.box('metal', STEEL, 0, h.y - 0.012, -0.012, h.w + 0.024, h.h + 0.024, 0.024);
        face(M, atlas.add(key, W, H, plaque(name, sub, L)), h.w, h.h, h.y, 0.028);
      } else if (h.kind === 'over') {
        M.box('metal', FRAME, 0, h.y - 0.015, -0.02, h.w + 0.03, h.h + 0.03, 0.04);
        face(M, atlas.add(key, W, H, banner(name, L)), h.w, h.h, h.y, 0.044);
      } else if (h.kind === 'hung') {
        const uv = atlas.add(key, W, H, banner(name, L));
        M.box('metal', FRAME, 0, h.y - 0.02, 0, h.w + 0.04, h.h + 0.04, 0.06);
        for (const k of [-0.36, 0.36]) M.box('metal', STEEL, k * h.w, h.y + h.h, 0, 0.018, h.ceil! - h.y - h.h, 0.018, 'tb');
        face(M, uv, h.w, h.h, h.y, 0.034); face(M, uv, h.w, h.h, h.y, 0.034, true);
      } else {
        const uv = atlas.add(key, W, H, banner(name, { ...L, accent: legible(L.accent, L.wall, 2.5) }, L.wall, PAPER));
        M.box('metal', FRAME, 0, h.y - 0.015, -0.02, h.w + 0.03, h.h + 0.03, 0.04);
        face(M, uv, h.w, h.h, h.y, 0.044);
      }
    }
  } catch (err) { console.warn('[interiors] could not hang suite signs', err); }
  M.place();
}
