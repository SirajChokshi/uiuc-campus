
import * as THREE from 'three/webgpu';
import { unhush } from '../../../../core/popin/cost-ready.ts';
import type { Piece } from '../../authored.ts';
import type { Choice, Standins } from '../../crowds/close.ts';
import { timeNow } from './clock.ts';
import { kitLevel } from '../../kit/assemble.ts';
import type { Cover, Covers } from '../../popin/cost-cover.ts';
import type { Drawable, Member, Roster } from '../../roster.ts';
import { arrivals } from '../../popin/misc.ts';
import { isAboard } from './aboard.ts';
import { fadingOwn } from './held.ts';
import { gone } from './pose.ts';
import { swapStats } from './stats.ts';

const KEPT = 0.5;

interface CoverState { of: Member | null; full: Choice | null; body: THREE.Object3D | null; frame: number; wait?: unknown; asked?: unknown; forget?(): void;
  pick(G: Covers, m: Member, next: Choice, body: THREE.Object3D, holder: THREE.Object3D, ...r: unknown[]): Choice | null;
  whole?(m: Member, next: Choice, body: THREE.Object3D, holder: THREE.Object3D, now: number, of: (l: number) => THREE.Object3D | undefined, ...r: unknown[]): Choice | null;
  batched(G: Covers, m: Member, seen: boolean, ...r: unknown[]): void }
interface Pool { free: Map<string, THREE.Group[]>; busy: THREE.Group[]; parent: THREE.Object3D; R: Roster;
  begin?(...r: unknown[]): void; place?(key: string, list: Drawable[], m: Member, ...r: unknown[]): THREE.Group;
  show(m: Member, c: Choice, ...r: unknown[]): unknown; whole?(m: Member, c: Choice, ...r: unknown[]): unknown; showWhole?(m: Member, c: Choice, ...r: unknown[]): unknown; keep?(g: THREE.Object3D | null, m: Member, c: Choice, ...r: unknown[]): THREE.Group; pinned?: Set<THREE.Group>; dispose(...r: unknown[]): void;
  wore?: WeakMap<THREE.Group, object>; last?: WeakMap<object, Map<number, THREE.Group>> }
interface Pace { frames: number; drew(o: object): boolean; refused?(o: object): boolean; broke?(o: object): boolean }
interface Fading { _fade?: { warm?: unknown; cross?: unknown; root?: object } | null }
interface Crossing { yield(o: object): void }
export interface Crosses { X?: Crossing | null; of?: WeakMap<object, { x: unknown; fresh?: boolean; was: Choice | null; now: Choice | null }> }

export interface MeshHost {
  object: THREE.Object3D; groups: Map<number, THREE.Group>; shown?: THREE.Group; dead: boolean; m: Member; R: Roster; item?: THREE.Group;
  level(level: number, p: Piece[]): THREE.Group; dressed?: Map<number, Piece[]>;
}
interface Drawn { g: THREE.Group; c: Choice; by: Member; at: number; kit: Member['kit']; left: () => boolean; owns: () => boolean; drop: () => void }

const drawn = new Map<object, Drawn>(), hosts = new WeakMap<object, MeshHost>(), by = new WeakMap<object, Member>(), dead = new WeakSet<object>();
let covers: Covers | null = null, crosses: Crosses | null = null;
export const meshCovers = (G: Covers | null, X: Crosses | null = null) => { covers = G; crosses = X; };
export function sweepMeshes() {
  if (!drawn.size && !items.size) { swapStats.donors = 0; return; }
  const now = timeNow();
  for (const [k, d] of drawn) if (now - d.at > KEPT || now < d.at) drawn.delete(k);
  for (const [k, d] of items) if (now - d.at > KEPT || now < d.at) items.delete(k);
  swapStats.donors = drawn.size + items.size;
}
export const leaving = (m: Member) => { const c = crosses?.of?.get(m.id ?? m); return !!c?.x && !!c.was; };
const fadesOut = (m: Member, ch: Choice) => { const c = crosses?.of?.get(m.id ?? m); return !!c && (!!c.x || !!c.fresh) && c.was?.level === ch.level && c.now?.level !== ch.level; };
const crossable = (g: THREE.Object3D) => (g.children as Fading[]).every((o) => !o._fade || (!!crosses?.X && (!!o._fade.warm || !!o._fade.cross)));
export function keeps(who: object, m: Member) {
  if (!arrivals.size) return false;
  if ((arrivals as { keeps?(who: object): boolean }).keeps?.(who)) return true;
  const a = arrivals.of(m) as { driverOnly?: unknown } | null;
  return a ? !!a.driverOnly : !!(m as { popFade?: number }).popFade;
}
function whole(o: THREE.Object3D) {
  const f = (o as Fading)._fade;
  if (f && !f.warm && !f.cross && !fadingOwn.has(o) && !fadingOwn.has(o.parent!)) return true;
  for (let i = 0; i < o.children.length; i++) if (whole(o.children[i])) return true;
  return false;
}
export const dissolvesWhole = (h: MeshHost) => !!h.object && whole(h.object);
function owned(h: MeshHost) {
  if (isAboard(h.m) || keeps(h, h.m) || dissolvesWhole(h)) return true;
  for (const g of h.groups.values()) if (!crossable(g)) return true;
  return !!h.item && !crossable(h.item);
}
function uncross(g: THREE.Object3D) { for (const o of g.children as Fading[]) if (o._fade) crosses?.X?.yield(o); }

const paceOf = (G: Covers | null) => (G?.pace() ?? null) as Pace | null;
const ready = (g: THREE.Object3D, p: Pace) => g.children.length > 0 && g.children.every((o) => !o.visible || (p.drew(o) && !p.refused?.(o) && !p.broke?.(o) && (o as THREE.Mesh).count !== 0));
const plain = (o: THREE.Object3D) => (o as THREE.Mesh).isMesh && o.visible && !!(o as THREE.Mesh).geometry.userData.shared && !o.userData.doorFade && (o as THREE.Mesh).count !== 0;

function alike(a: THREE.Object3D, b: THREE.Object3D) {
  if (a.children.length !== b.children.length || !a.children.length) return false;
  for (let i = 0; i < a.children.length; i++) {
    const x = a.children[i] as THREE.Mesh, y = b.children[i] as THREE.Mesh;
    if (!plain(x) || !y.isMesh || x.material !== y.material || x.geometry.attributes.position !== y.geometry.attributes.position) return false;
  }
  return true;
}

function exchange(a: THREE.Object3D, b: THREE.Object3D) {
  if (!crossable(a) || !crossable(b)) return false;
  uncross(a); uncross(b);
  const A = a.children.slice() as THREE.Mesh[], B = b.children.slice() as THREE.Mesh[];
  a.clear(); b.clear();
  for (let i = 0; i < A.length; i++) {
    const x = A[i], y = B[i], g = x.geometry, slot = x.userData.slot, visible = y.visible;
    unhush(y);
    x.geometry = y.geometry; y.geometry = g;
    x.userData.slot = y.userData.slot; y.userData.slot = slot;
    x.visible = visible; y.visible = true;
    x.castShadow = y.castShadow = false;
    b.add(x); a.add(y);
  }
  return true;
}

function forget(m: Member) { if (drawn.size && m.id && drawn.get(m.id)?.by === m) drawn.delete(m.id); }

function donor(m: Member, now: number) {
  const d = m.id && drawn.get(m.id);
  if (!d || d.by === m || !d.left()) return null;
  drawn.delete(m.id!);
  if (now - d.at > KEPT || d.by.model !== m.model || (d.kit !== m.kit && d.kit !== m.id!.form.kit) || d.by.look.parts !== m.look.parts || m.model!.lods.get(d.c.level) !== d.c.pieces || !d.owns()) return null;
  return d;
}

export function hostOf(cover: Cover, h: MeshHost) { if (hosts.get(cover) !== h) hosts.set(cover, h); }

function take(cover: CoverState, G: Covers | null, m: Member, next: Choice, body: THREE.Object3D, frame: number) {
  const h = hosts.get(cover), p = paceOf(G);
  if (!h || !p || h.m !== m || !m.id || (cover.of === m && cover.full)) return;
  if (isAboard(m) || dissolvesWhole(h)) { drawn.delete(m.id); return; }
  if (owned(h)) { if (drawn.get(m.id)?.by !== m) drawn.delete(m.id); return; }
  const d = donor(m, timeNow());
  if (!d || isAboard(d.by) || !ready(d.g, p) || !crossable(d.g)) return;
  const to = d.c.level === next.level ? body : h.level(d.c.level, d.c.pieces);
  if (!ready(to, p)) {
    if (!alike(d.g, to) || !exchange(d.g, to)) return;
    d.drop();
  }
  if (h.dressed instanceof Map) h.dressed.set(d.c.level, d.c.pieces);
  cover.of = m; cover.full = d.c; cover.body = to; cover.frame = frame;
  if ('wait' in cover) cover.wait = null;
  if ('asked' in cover) cover.asked = undefined;
  swapStats.meshes++;
}

function noted(cover: CoverState, m: Member, c: Choice | null) {
  const h = hosts.get(cover), g = cover.body as THREE.Group | null;
  if (!h || !m.id) return;
  if (isAboard(m) || dissolvesWhole(h)) { drawn.delete(m.id); return; }
  if (!c || !g || h.groups.get(c.level) !== g || owned(h)) { forget(m); return; }
  const o = drawn.get(m.id);
  if (o && o.by === m && o.g === g) { o.c = c; o.at = timeNow(); o.kit = m.kit; return; }
  by.set(g, m);
  const o2: Drawn = { g, c, by: m, at: timeNow(), kit: m.kit, left: () => h.dead || h.m !== m || !h.object.parent || !h.object.visible,
    owns: () => by.get(g) === m && (h.dead || h.m !== m || h.groups.get(o2.c.level) === g) && !owned(h),
    drop: () => { by.delete(g); if (h.m === m && !h.dead) { cover.full = cover.body = null; } } };
  drawn.set(m.id, o2);
}

const joined = new WeakSet<object>();
export function handMeshes(C: typeof Cover, S: typeof Standins) {
  if (joined.has(C)) return;
  joined.add(C);
  const c = C.prototype as unknown as CoverState, pick = c.pick, whole = c.whole, batched = c.batched;
  c.pick = function (G, m, next, body, holder, ...more) {
    covers = G;
    take(this, G, m, next, body, paceOf(G)?.frames ?? 0);
    const r = pick.call(this, G, m, next, body, holder, ...more);
    noted(this, m, r);
    return r;
  };
  if (whole) c.whole = function (m, next, body, holder, now, of, ...x) {
    take(this, covers, m, next, body, now);
    const r = whole.call(this, m, next, body, holder, now, of, ...x);
    noted(this, m, r);
    return r;
  };
  c.batched = function (G, m, seen, ...more) {
    covers = G;
    if (m.id && arrivals.size && arrivals.of(m)) dropMeshes(m.id);
    else forget(m);
    batched.call(this, G, m, seen, ...more);
  };
  const s = S.prototype as unknown as Pool, dispose = s.dispose, keep = s.keep, begin = s.begin, place = s.place;
  if (begin && place) {
    s.begin = function (...x) { rounds.set(this, (rounds.get(this) ?? 1) + 1); return begin.apply(this, x); };
    s.place = function (key, list, m, ...x) {
      const free = this.free.get(key), p = paceOf(covers);
      if (!p || (this.wore && x[4])) return place.call(this, key, list, m, ...x);
      const i = free?.length ? pickFree(this, free, key, list, m, p) : -1;
      let g: THREE.Group;
      if (free?.length && i < 0) {
        const kept = free.splice(0);
        try { g = place.call(this, key, list, m, ...x); } finally { free.push(...kept); }
      } else {
        if (free && i >= 0 && i < free.length - 1) free.push(free.splice(i, 1)[0]);
        g = place.call(this, key, list, m, ...x);
      }
      claim(this, g, m);
      return g;
    };
  }
  for (const name of ['show', 'whole', 'showWhole'] as const) {
    const f = s[name];
    if (!f) continue;
    s[name] = function (m: Member, ch: Choice, ...r: unknown[]) {
      if (m.id && !leavingPool && !isAboard(m)) receive(this, m);
      const n = this.busy.length, out = f.call(this, m, ch, ...r);
      const g = out === false ? undefined : this.busy[n];
      if (out === false && this.busy[n]) by.delete(this.busy[n]);
      const h = g && this.busy[n + 1];
      if (h?.name.startsWith('h:')) handItem(m, h, null);
      if (leavingPool || isAboard(m)) { if (g) by.delete(g); if (m.id) drawn.delete(m.id); }
      else if (g && m.id) pooled(this, g, m, ch);
      else if (out !== false) forget(m);
      return out;
    };
  }
  if (keep) s.keep = function (g, m, ch, ...r) {
    const held = !!g && !!this.pinned?.has(g as THREE.Group), n = this.busy.length;
    leavingPool = fadesOut(m, ch);
    let out: THREE.Group;
    try { out = keep.call(this, g, m, ch, ...r); } finally { leavingPool = false; }
    if (isAboard(m)) { by.delete(out); if (m.id) drawn.delete(m.id); }
    else if (held && m.id && !fadesOut(m, ch)) pooled(this, out, m, ch);
    else if (held && fadesOut(m, ch) && by.get(out) === m) { by.delete(out); forget(m); }
    const h = held ? this.busy[n + 1] : undefined;
    if (h?.name.startsWith('h:')) handItem(m, h, null);
    return out;
  };
  s.dispose = function (...x) { dead.add(this); for (const [k, d] of drawn) if (!d.owns()) drawn.delete(k); return dispose.apply(this, x); };
}

let leavingPool = false;
const rounds = new WeakMap<object, number>(), claims = new WeakMap<object, { m: Member; round: number }>(), mine = new WeakMap<object, Map<string, THREE.Group>>();
const owns = (g: object, m: Member) => { const c = claims.get(g); return !!c && (c.m === m || (!!m.id && c.m.id === m.id)); };
function ownFree(pool: Pool, m: Member, key: string) {
  const g = mine.get(m.id ?? m)?.get(key);
  return g && owns(g, m) && pool.free.get(key)?.includes(g) ? g : undefined;
}
function claim(pool: Pool, g: THREE.Group, m: Member) {
  const who = m.id ?? m;
  let o = mine.get(who);
  if (!o) mine.set(who, (o = new Map()));
  o.set(g.name, g);
  claims.set(g, { m, round: rounds.get(pool) ?? 1 });
}
function claimed(pool: Pool, g: THREE.Group, m: Member) {
  const c = claims.get(g);
  return !!c && !owns(g, m) && !gone(c.m) && c.round >= (rounds.get(pool) ?? 1) - 1;
}
function pickFree(pool: Pool, free: THREE.Group[], key: string, list: Drawable[], m: Member, p: Pace) {
  const own = ownFree(pool, m, key);
  if (own) return free.indexOf(own);
  let spare = -1;
  for (let i = free.length - 1; i >= 0; i--) {
    const g = free[i];
    if (claimed(pool, g, m)) continue;
    if ((g.children[0] as THREE.Mesh).material === list[0].material && ready(g, p)) return i;
    if (spare < 0) spare = i;
  }
  if (spare >= 0) return spare;
  for (let i = free.length - 1; i >= 0; i--) if (!ready(free[i], p)) return i;
  return -1;
}
function pooled(pool: Pool, g: THREE.Group, m: Member, ch: Choice) {
  const o = drawn.get(m.id!);
  if (o && o.by === m && o.g === g && by.get(g) === m) { o.c = ch; o.at = timeNow(); o.kit = m.kit; return; }
  by.set(g, m);
  drawn.set(m.id!, { g, c: ch, by: m, at: timeNow(), kit: m.kit, left: () => gone(m),
    owns: () => !dead.has(pool) && by.get(g) === m && (pool.busy.includes(g) || !!pool.pinned?.has(g) || !!pool.free.get(g.name)?.includes(g)),
    drop: () => { by.delete(g); claims.delete(g); } });
}

function receive(pool: Pool, m: Member) {
  const p = paceOf(covers);
  if (!p || !drawn.has(m.id!)) return;
  const d = donor(m, timeNow());
  if (!d || isAboard(d.by) || !ready(d.g, p) || !crossable(d.g)) return;
  const kit = kitLevel(d.c.pieces), list: Drawable[] = kit ? pool.R.wornModel(m, d.c.level, d.c.pieces) : pool.R.singleModel(m.model!, d.c.level, d.c.pieces);
  const key = kit ? `${m.model!.id}:${d.c.level}:${list.length}` : `${m.model!.id}:${d.c.level}`;
  let free = pool.free.get(key);
  if (!free) pool.free.set(key, (free = []));
  const own = pool.last?.get(m.id!)?.get(d.c.level) ?? ownFree(pool, m, key);
  let i = own && (own.children[0] as THREE.Mesh).material === list[0].material ? free.indexOf(own) : -1;
  if (!pool.wore && pool.place && (i < 0 || !ready(free[i], p))) {
    let k = free.length - 1;
    while (k >= 0 && (claimed(pool, free[k], m) || !ready(free[k], p) || (free[k].children[0] as THREE.Mesh).material !== list[0].material)) k--;
    if (k < 0) k = i;
    if (k < 0) {
      k = free.length - 1;
      while (k >= 0 && (claimed(pool, free[k], m) || !alike(d.g, free[k]))) k--;
    }
    i = k;
  } else if (i < 0) {
    i = free.length - 1;
    while (i >= 0 && ((free[i].children[0] as THREE.Mesh).material !== list[0].material || (pool.wore?.get(free[i]) && pool.wore.get(free[i]) !== m.id))) i--;
  }
  let g = free[i];
  if (g && ready(g, p)) { free.splice(i, 1); free.push(g); }
  else {
    if (!g) {
      g = new THREE.Group(); g.name = key; g.visible = false;
      for (const l of list) { const o = new THREE.Mesh(l.geometry, l.material); o.receiveShadow = true; g.add(o); }
      pool.parent.add(g);
      free.push(g); i = free.length - 1;
    }
    if (!alike(d.g, g) || !exchange(d.g, g)) return;
    d.drop();
    free.splice(i, 1); free.push(g);
  }
  if (pool.wore && pool.last) {
    let l = pool.last.get(m.id!);
    if (!l) pool.last.set(m.id!, (l = new Map()));
    pool.wore.set(g, m.id!); l.set(d.c.level, g);
    g.userData.pieces = d.c.pieces;
    if (kit) {
      g.children.forEach((o, k) => { (o as THREE.Mesh).geometry = list[k].geometry; });
      g.userData.list = list; g.userData.thin = false;
    }
  }
  by.delete(g);
  claim(pool, g, m);
  swapStats.meshes++;
}

const items = new Map<object, { g: THREE.Group; by: Member; at: number; left: () => boolean }>();
export function handItem(m: Member, g: THREE.Group, left: (() => boolean) | null) {
  if (!m.id) return;
  if (isAboard(m)) { items.delete(m.id); return; }
  const was = items.get(m.id), now = timeNow(), p = paceOf(covers);
  if (was && was.by !== m && was.g !== g && was.g.name === g.name && by.get(was.g) === was.by && now - was.at <= KEPT && !isAboard(was.by) && was.left() && p && !ready(g, p) && ready(was.g, p) && alike(was.g, g) && exchange(was.g, g)) claims.delete(was.g);
  by.set(g, m);
  if (was && was.by === m && was.g === g) was.at = now;
  else items.set(m.id, { g, by: m, at: now, left: left ?? (() => gone(m)) });
}
export function dropMeshes(who: object) { drawn.delete(who); items.delete(who); }
export function handOwnItem(cover: Cover) {
  const h = hosts.get(cover);
  if (!h) return;
  if (isAboard(h.m) || dissolvesWhole(h) || (arrivals.size && arrivals.of(h.m) && !h.shown)) { if (h.m.id) dropMeshes(h.m.id); return; }
  if (!h.item) return;
  const m = h.m;
  if (owned(h)) { if (m.id && items.get(m.id)?.by === m) items.delete(m.id); return; }
  const was = m.id && items.get(m.id);
  if (was && was.by === m && was.g === h.item) { was.at = timeNow(); return; }
  handItem(m, h.item, () => (h.dead || h.m !== m || !h.object.parent || !h.object.visible) && !owned(h));
}
