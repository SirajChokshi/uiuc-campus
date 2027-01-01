import * as THREE from 'three/webgpu';
import { inPolygon } from '../core/geo.ts';
import { byHeight } from '../modules/interiors/hero-stacked.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import type { LampSpec } from './doorlight-lamps.ts';


type V3 = { x: number; y: number; z: number };
type Clear = (ax: number, y: number, az: number, bx: number, bz: number) => boolean;

export interface Occupy {
  inside: Any;
  floor: Any;
  heroGrade?: Any | null;
  authoredSurvey?: Any | null;
  roomGrade?: { bias: number; adapt: number } | null;
  grade?: Any | null;
  survey?: Any | null;
  at?: V3;
  lamps?: LampSpec[];
  gone?: (() => void)[] | (() => (() => void)[]);
  ambient?: THREE.Vector3 | null;
  leak?: number;
  clear?: Clear;
  within?(run: () => void): void;
  follow?(): void;
}

export function heroOf(ctx: Ctx, key: unknown, at?: V3): Any | null {
  const all = (ctx.services.interiors as Any)?.heroes;
  if (!key || typeof all?.get !== 'function') return null;
  if (typeof key === 'string') {
    const h = all.get(key) ?? null, many: Any[] = all.of?.(key) ?? [];
    if (many.length < 2 || h?.here) return h;
    const p = at ?? ctx.services.player?.position;
    const far = (q: Any) => (p ? Math.min(Infinity, ...q.spec.exits.map((x: Any) => Math.hypot(x.at.at[0] - p.x, x.at.at[1] - p.z))) : 0);
    return many.filter((q) => q.got).sort((a, b) => far(a) - far(b))[0] ?? h;
  }
  if ((key as Any).spec && (key as Any).walkIn) return key;
  for (const h of all.values()) if (h.got && h.got.group === key) return h;
  return null;
}

const roomIn = (l: Any, x: number, z: number, y?: number) => {
  const all = l.rooms.filter((r: Any) => x >= r.box.x0 && x <= r.box.x1 && z >= r.box.z0 && z <= r.box.z1 && inPolygon(r.room.polygon, x, z));
  return all.length > 1 && Number.isFinite(y) ? byHeight(all, y!) : all[0] ?? null;
};

function standing<T>(h: Any, here: Any, run: () => T): T {
  const was = h.here;
  h.here = was ?? here;
  try { return run(); } finally { h.here = was; }
}

function surveyOf(I: Any, h: Any, inside: Any): Any {
  const hero = I.hero, was = I.inside;
  I.hero = h; I.inside = inside;
  try { return I.authoredSurvey ?? null; } finally { I.hero = hero; I.inside = was; }
}

const freshen = (load: Any, on: boolean) => {
  const pool = load.parts?.live;
  if (pool?.shares) { for (const s of pool.shares) if (s.light) s.light.fresh = on; } else if (load.light) load.light.fresh = on;
};

const lookup = <T>(m: WeakMap<object, T>, o: object): T => { for (let q = o; q; q = Object.getPrototypeOf(q)) { const v = m.get(q); if (v) return v; } return m.get(o)!; };
const stands = new WeakMap<object, { h: Any; here: Any }>();
const STAND: PropertyDescriptor = { get(this: object) { const s = lookup(stands, this); return standing(s.h, s.here, () => s.h.grade ?? null); }, enumerable: true, configurable: true };
const winged = new WeakMap<object, { load: Any; lamps: LampSpec[]; moves: unknown; lit: () => LampSpec[] }>();
const LAMPS: PropertyDescriptor = { get(this: object) { const w = lookup(winged, this); if (w.moves !== w.load.parts.moves) { w.moves = w.load.parts.moves; w.lamps = w.lit(); } return w.lamps; }, enumerable: true, configurable: true };
const fills = new WeakMap<object, { o: Any; more: Any; given: Record<string, unknown> }>();
const filled = new Map<string, PropertyDescriptor>();
const fillOf = (k: string) => {
  let d = filled.get(k);
  if (!d) filled.set(k, (d = { get(this: object) { const f = lookup(fills, this); return f.o[k] ?? f.given[k]; }, enumerable: true }));
  return d;
};
const fromMore = (k: string): PropertyDescriptor => ({ get(this: object) { return lookup(fills, this).more[k]; }, enumerable: true });
const GRADE = fromMore('heroGrade'), AMBIENT = fromMore('ambient'), LEAK = fromMore('leak');

export function placeOf(ctx: Ctx, h: Any, at?: V3, level?: number): (Occupy & { hero: Any; settle(): void }) | null {
  const load = h?.got, s = h?.spec, I: Any = ctx.services.interiors;
  if (!load || !s?.levels?.length) return null;
  const p = at ?? ctx.services.player.position;
  const far = (q: Any) => Math.hypot(q.at.at[0] - p.x, q.at.at[1] - p.z) + Math.abs(q.at.y - p.y) * 2;
  const exit: Any = h.here ? null : [...s.exits].sort((a: Any, b: Any) => far(a) - far(b))[0];
  const n = level ?? h.here?.l.level ?? exit?.inside.level ?? s.spawn.level;
  const l: Any = s.levels.find((q: Any) => q.level === n) ?? s.levels[0];
  let spot: V3 = { x: p.x, y: l.y, z: p.z }, r = roomIn(l, p.x, p.z, at || h.here ? p.y : exit?.inside.y);
  if (!r) {
    const q = exit && exit.inside.level === l.level ? exit.inside : l.rooms[0]?.spot ?? s.spawn;
    r = roomIn(l, q.at[0], q.at[1], q.y);
    if (!at || Math.hypot(q.at[0] - p.x, q.at[1] - p.z) > 3) spot = { x: q.at[0], y: l.y, z: q.at[1] };
  }
  const here = { l, r };
  const height = r && r.h > l.h + 0.5 ? Math.max(l.h, r.y + r.h - l.y) : l.h;
  const b = ctx.geo.buildings.get(s.b.id) ?? s.b, group = new THREE.Group();
  group.name = 'custom'; group.userData.shell = true;
  const inside = { building: b, interior: s.layout, level: l.level, room: r?.room ?? null };
  const env: Any = ctx.services.env, night = (env?.night ?? 0) >= 0.5;
  const d = (q: Any) => Math.hypot(q.at.x - spot.x, q.at.z - spot.z);
  const by = (L: Any[]) => L.filter((q) => q.level === l.level && (!load.parts?.winged || load.parts.owns(q))).sort((a, c) => d(a) - d(c));
  const amb = new THREE.Vector3(), walls = new Map<number, Walls>();
  let wait = 0, first = true;
  const lit = () => [...by(s.lamps ?? []).slice(0, 400), ...by(s.afterDark?.lamps ?? []).filter((q) => !q.when || (q.when === 'night') === night).slice(0, 200)];
  const lamps = lit(), moves = load.parts?.moves;

  const out: Occupy & { hero: Any; settle(): void } = {
    hero: h, inside, floor: { level: l.level, floorY: l.y, height, rooms: [], group }, at: spot,
    heroGrade: null,
    authoredSurvey: surveyOf(I, h, inside),
    lamps,
    ambient: null, leak: load.baked ? 0 : 1,
    within: (run) => standing(h, here, run),
    clear: (ax, y, az, bx, bz) => {
      const k = Math.round(y * 10);
      let w = walls.get(k);
      if (!w) walls.set(k, (w = new Walls(load, y)));
      return w.clear(ax, az, bx, bz);
    },
    follow: () => {
      if (h.got !== load || h.here) return;
      load.panes?.update();
      const L = load.light, R = env?.room;
      if (!L || !R) return;
      if (wait-- > 0) { L.rig?.show?.(); return; }
      wait = 10;
      const pl = ctx.services.player?.position, from = pl && Math.abs(pl.y - l.y) < 1.5 && roomIn(l, pl.x, pl.z) ? pl : spot;
      if (first) { first = false; freshen(load, true); }
      const a: THREE.Vector3 = R.ambient.value, day: THREE.Vector3 = R.day.value, leak = R.sunLeak.value;
      const ax = a.x, ay = a.y, az = a.z, dx = day.x, dy = day.y, dz = day.z;
      a.set(-1, -1, -1);
      try {
        L.update(l, from);
        out.leak = R.sunLeak.value > 0 ? 1 : 0;
        if (a.x >= 0) out.ambient = amb.copy(a);
      } finally { a.set(ax, ay, az); day.set(dx, dy, dz); R.sunLeak.value = leak; }
    },
    settle: () => { if (h.got === load) { freshen(load, false); first = false; wait = 0; } },
  };
  stands.set(out, { h, here });
  Object.defineProperty(out, 'heroGrade', STAND);
  if (load.parts?.winged) {
    winged.set(out, { load, lamps, moves, lit });
    Object.defineProperty(out, 'lamps', LAMPS);
  }
  return out;
}

export function complete(ctx: Ctx, o: Occupy, at?: V3, roots: unknown[] = []): Occupy & { settle?(): void } {
  const survey = o.authoredSurvey !== undefined ? o.authoredSurvey : o.survey;
  const grade = o.heroGrade !== undefined ? o.heroGrade : o.grade;
  if (o.lamps && o.clear && survey !== undefined) return o;
  const id = o.inside?.building?.id, named = survey?.id ?? grade?.id ?? (o as Any).id;
  const h = o.floor?.rooms?.length || !id ? null : (named && heroOf(ctx, named)) || roots.map((r) => heroOf(ctx, r)).find((q) => q?.spec.b.id === id) || heroOf(ctx, id, o.at ?? at);
  const more = h && placeOf(ctx, h, o.at ?? at, o.floor?.level ?? o.inside?.level);
  if (!more) return o;
  const out: Any = Object.create(o);
  const given: Record<string, unknown> = {};
  fills.set(out, { o, more, given });
  const fill = (k: string, v: unknown) => { if (v !== undefined) { given[k] = v; Object.defineProperty(out, k, fillOf(k)); } };
  if (survey === undefined) fill('authoredSurvey', more.authoredSurvey);
  if (grade === undefined) Object.defineProperty(out, 'heroGrade', GRADE);
  for (const k of ['at', 'lamps', 'clear', 'within'] as const) fill(k, more[k]);
  fill('settle', more.settle);
  if (o.ambient === undefined && o.leak === undefined && !o.follow) {
    fill('follow', more.follow);
    Object.defineProperty(out, 'ambient', AMBIENT);
    Object.defineProperty(out, 'leak', LEAK);
  }
  return out;
}

const CELL = 2;
class Walls {
  private cells = new Map<number, number[]>();
  private seg: number[] = [];
  private boxes: { c: V3; s: V3; yaw: number }[] = [];

  constructor(load: Any, y: number) {
    this.cut(load.v, load.i, y);
    const boxes = [...(load.boxes ?? [])];
    for (const k of load.parts?.solids?.values?.() ?? []) { this.cut(k.mesh.v, k.mesh.i, y); boxes.push(...k.boxes); }
    this.boxes = boxes.filter((b) => Math.abs(b.c.y - y) <= b.s.y / 2);
  }
  private cut(v: Float32Array, i: Uint32Array, y: number) {
    if (!v || !i) return;
    const o = [0, 0, 0, 0];
    for (let k = 0; k + 2 < i.length; k += 3) {
      const a = i[k] * 3, A = v[a + 1] > y, b = i[k + 1] * 3, B = v[b + 1] > y, c = i[k + 2] * 3, C = v[c + 1] > y;
      if (A === B && B === C) continue;
      let n = 0;
      const edge = (p: number, q: number) => { const t = (y - v[p + 1]) / (v[q + 1] - v[p + 1]); o[n++] = v[p] + (v[q] - v[p]) * t; o[n++] = v[p + 2] + (v[q + 2] - v[p + 2]) * t; };
      if (A !== B) edge(a, b); if (B !== C) edge(b, c); if (C !== A) edge(a, c);
      const id = this.seg.length; this.seg.push(o[0], o[1], o[2], o[3]);
      this.each(o[0], o[1], o[2], o[3], (key) => { const l = this.cells.get(key); if (l) l.push(id); else this.cells.set(key, [id]); });
    }
  }
  private each(ax: number, az: number, bx: number, bz: number, f: (key: number) => void) {
    for (let x = Math.floor(Math.min(ax, bx) / CELL); x <= Math.floor(Math.max(ax, bx) / CELL); x++)
      for (let z = Math.floor(Math.min(az, bz) / CELL); z <= Math.floor(Math.max(az, bz) / CELL); z++) f((x + 32768) * 65536 + z + 32768);
  }
  clear(ax: number, az: number, bx: number, bz: number) {
    const S = this.seg, side = (px: number, pz: number, qx: number, qz: number, x: number, z: number) => (qx - px) * (z - pz) - (qz - pz) * (x - px);
    let free = true;
    this.each(ax, az, bx, bz, (key) => {
      if (!free) return;
      for (const id of this.cells.get(key) ?? []) {
        const cx = S[id], cz = S[id + 1], dx = S[id + 2], dz = S[id + 3];
        if (side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) <= 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) <= 0) { free = false; return; }
      }
    });
    if (!free) return false;
    for (const b of this.boxes) {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      for (let t = 0; t <= 4; t++) {
        const x = ax + ((bx - ax) * t) / 4 - b.c.x, z = az + ((bz - az) * t) / 4 - b.c.z;
        if (Math.abs(x * c - z * s) <= b.s.x / 2 && Math.abs(x * s + z * c) <= b.s.z / 2) return false;
      }
    }
    return true;
  }
}
