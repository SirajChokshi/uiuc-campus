
import type * as THREE from 'three/webgpu';
import type { BuildingScope } from '../../materials/api.ts';
import { lookOf } from '../ewperf/reentry-look.ts';
import { facesShown, showFaces } from '../gen/wayfinding-build.ts';
import type { Mat } from '../mesher.ts';
import type { Plan } from '../plan.ts';
import type { Surfaces } from '../surfaces.ts';
import { v2Floor } from '../v2/run.ts';
import { glowModels } from '../v2/glow.ts';
import { mirrors } from '../v2/tpl-home-mirror-draw.ts';

type Use = (keys: Iterable<string | undefined>, first?: Iterable<string | undefined>, gently?: boolean) => Promise<unknown>;
type Light = Parameters<Surfaces['setLight']>;
interface Models { add(keys: Iterable<string | undefined>): Promise<unknown>; models: ReadonlyMap<string, unknown> }
interface Floor { kit?: readonly string[]; built: { group: THREE.Object3D }; atlas: { tex: THREE.Texture }; plan: Plan; defaults?: Plan['items'] }
interface Kept {
  keys: Set<string>; light?: Light; sign?: THREE.Texture; faces?: (THREE.Texture | undefined)[];
  live?: Floor; sky?: THREE.Color; here?: unknown; plan?: Plan; aside?: boolean; lent?: boolean; gen?: boolean;
}
type Open = { cache: Map<Mat, THREE.Material>; here: unknown };
const FACES = ['wayfinding', 'wayfinding-near'];
const modelsOf = (l: Floor) => [...(l.kit ?? []), ...l.plan.items.flatMap((it) => (it.model ? [it.model] : [])), ...(l.defaults ?? []).flatMap((it) => (it.model ? [it.model] : [])), ...glowModels(l.plan)];
const lights = new WeakMap<THREE.Texture, Light>();
const matsOf = (l: Floor) => {
  const out = new Set<THREE.Material>();
  l.built.group.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const q of Array.isArray(m) ? m : [m]) out.add(q); });
  return out;
};

export class Share<F extends object> {
  private surf: Surfaces;
  private use: Use;
  private lib: Models;
  private setLight: Surfaces['setLight'];
  private setSign: Surfaces['setSign'];
  private floors = new Map<F, Kept>();
  private shown: F | null = null;
  private building: F | null = null;
  private added = new Set<string>();
  private loose = new Set<string>();
  private pinned: F | null = null;
  private names = new Map<object, F>();

  constructor(surf: Surfaces, use: Use, lib: Models) {
    this.surf = surf; this.use = use; this.lib = lib;
    this.setLight = surf.setLight.bind(surf);
    this.setSign = surf.setSign.bind(surf);
    const release = surf.release.bind(surf), adopt = surf.adopt.bind(surf), forget = surf.forget.bind(surf), add = lib.add.bind(lib);
    lib.add = (keys) => {
      for (const k of keys) if (k) {
        if (this.floors.size) this.added.add(k);
        this.loose.add(k);
      }
      return add(keys);
    };
    surf.setLight = (...a: Light) => {
      lights.set(a[0], a);
      for (const [f, q] of this.floors) if (q.live?.built.group.userData.light === a[0]) {
        q.light = a;
        if (this.pinned && this.pinned !== f) return;
        if (this.pinned === f) { this.put(a); return; }
        break;
      }
      const k = this.building && this.floors.get(this.building);
      if (!k || this.floors.size < 2) { if (k) k.light = a; return this.setLight(...a); }
      if (k.light && k.light[0] !== a[0]) k.light[0].dispose();
      k.light = a;
      if (k.aside && this.pinned) return;
      this.put(a);
      this.shown = this.building;
    };
    surf.setSign = (t) => {
      const k = this.building && this.floors.get(this.building);
      if (k) k.sign = t;
      if (k?.aside && this.pinned) return;
      this.setSign(t);
    };
    surf.adopt = (scope?: BuildingScope) => {
      if (this.floors.size > 1) { scope?.release(); return; }
      adopt(scope);
    };
    surf.forget = () => {
      if (this.floors.size < 2) { forget(); return; }
      const cache = (surf as unknown as Open).cache, keep = new Set<THREE.Material>();
      for (const [f, k] of this.floors) if (f !== this.building && k.live) for (const m of matsOf(k.live)) keep.add(m);
      for (const [n, m] of cache) if (!keep.has(m)) { m.dispose(); cache.delete(n); }
    };
    surf.release = () => {
      if (this.floors.size > 1) return;
      release();
    };
  }

  private put(a: Light) {
    const l = this.surf.light, was = l.value;
    l.value = a[0];
    this.setLight(...a);
    if (was !== a[0]) for (const t of [a[0], a[0].userData.gain, a[0].userData.glow] as (THREE.Texture | undefined)[]) if (t) t.needsUpdate = true;
  }

  private ownFaces(l: Floor) { return facesShown(this.surf).map((t, i) => (l.built.group.getObjectByName(FACES[i]) ? t : undefined)); }
  private note(k: Kept) {
    if (!k.live) return;
    const faces = this.ownFaces(k.live);
    k.faces = k.faces ? k.faces.map((t, i) => t ?? faces[i]) : faces;
    k.sky = this.surf.sky.value.clone();
    k.here = (this.surf as unknown as Open).here;
  }

  name(key: object, f: F) { this.names.set(key, f); }
  add(f: F, aside = false) {
    const s = this.shown && this.floors.get(this.shown);
    if (s) { this.note(s); this.gather(s); }
    this.floors.set(f, { keys: new Set(), aside, gen: aside });
    this.building = f;
    this.shown ??= f;
  }
  planned(f: F, plan: Plan) { const k = this.floors.get(f); if (k) k.plan = plan; }
  holds(f: F) { return this.floors.has(f); }
  of(l: Floor) { for (const [f, k] of this.floors) if (k.live === l) return f; return null; }
  pin(f: F | null) {
    this.pinned = f;
    if (f) this.show(f, true);
  }
  hold() {
    const k = this.pinned && this.floors.get(this.pinned);
    if (!k) return;
    const now = facesShown(this.surf);
    if (k.faces?.some((t, i) => t && t !== now[i]) || (k.light && this.surf.light.value !== k.light[0])) this.show(this.pinned!, true);
  }
  built(f: F, l: Floor, whole = false) {
    const k = this.floors.get(f);
    if (!k) return;
    k.live = l;
    k.plan = l.plan;
    const own = lights.get(l.built.group.userData.light);
    if (own) k.light = own;
    k.faces = this.ownFaces(l);
    this.note(k);
    if (!k.light) {
      const o = lookOf(this.surf, l.built.group), [ox, oz, c, s] = o.xf, [x0, z0, w, h] = o.ext;
      k.light = [o.light, ox, oz, c, s, x0, z0, 1 / w, 1 / h, o.y];
    }
    k.sign = l.atlas.tex;
    if (whole) for (const q of modelsOf(l)) k.keys.add(q);
    this.gather(k);
    if (this.building === f) this.building = null;
    if (k.aside && this.pinned) this.show(this.pinned, true);
  }
  private gather(k: Kept) {
    if (k.live) for (const q of modelsOf(k.live)) if (this.added.has(q) || this.lib.models.has(q) || this.loose.has(q)) k.keys.add(q);
    if (k.plan) for (const q of [...k.plan.items.flatMap((it) => (it.model ? [it.model] : [])), ...glowModels(k.plan)]) if (this.added.has(q) || this.lib.models.has(q)) k.keys.add(q);
  }
  models(key: object): Use {
    return (keys, first, gently) => {
      const f = this.names.get(key), k = f && this.floors.get(f);
      if (!k) return this.floors.size ? this.use(this.all(), []) : this.use(keys, first, gently);
      k.keys = new Set([...keys].filter((q): q is string => !!q));
      if (this.pinned && !k.keys.size) { this.gather(k); }
      return this.use(this.all(), first, gently);
    };
  }
  all(keys: Iterable<string | undefined> = []): Set<string> {
    const out = new Set([...keys].filter((q): q is string => !!q));
    for (const k of this.floors.values()) {
      this.gather(k);
      for (const q of k.keys) out.add(q);
    }
    if (this.building) for (const q of this.added) out.add(q);
    if (this.floors.size) {
      const held = (this.lib as unknown as { held?: ReadonlySet<string> }).held;
      for (const q of this.loose) if (this.lib.models.has(q) || held?.has(q)) out.add(q); else this.loose.delete(q);
    }
    return out;
  }
  show(f: F, force = false) {
    const k = this.floors.get(f);
    if (!k || (this.building && this.pinned !== f) || (this.pinned && this.pinned !== f) || (this.shown === f && !force)) return;
    const s = this.shown && this.floors.get(this.shown);
    if (s && s !== k) this.note(s);
    this.shown = f;
    if (k.light) this.put(k.light);
    if (k.sign) this.setSign(k.sign);
    if (k.faces) showFaces(this.surf, k.faces);
    if (k.sky) this.surf.sky.value.copy(k.sky);
    (this.surf as unknown as Open).here = k.here;
    if (k.live && v2Floor(k.live.plan)) mirrors(k.live.plan, this.surf);
  }
  lend(l: Floor): F {
    const f = this.of(l);
    if (f) { const k = this.floors.get(f)!; if (!k.gen) k.lent = true; k.gen = true; this.gather(k); return f; }
    const key = {} as F, was = this.building;
    this.add(key);
    this.built(key, l, true);
    this.floors.get(key)!.gen = true;
    this.building = was;
    return key;
  }
  adopt(f: F, l: Floor) {
    const was = this.of(l), k = was && this.floors.get(was);
    if (!was || !k) { this.add(f); this.built(f, l, true); return; }
    this.floors.delete(was);
    this.floors.set(f, k);
    k.lent = true;
    if (this.pinned === was) this.pinned = f;
    if (this.shown === was) this.shown = f;
    for (const [n, q] of this.names) if (q === was) this.names.set(n, f);
  }
  give(f: F) {
    const k = this.floors.get(f);
    if (!k) return;
    k.gen = false;
    if (k.lent) { k.lent = false; return; }
    this.drop(f);
  }
  drop(f: F) {
    const k = this.floors.get(f);
    if (!k) return;
    if (k.lent) { k.lent = false; return; }
    const other = [...this.floors.keys()].find((q) => q !== f);
    for (const q of this.floors.values()) if (q !== k) this.gather(q);
    const gone = k.live ? modelsOf(k.live) : [];
    if (this.pinned === f) this.pinned = other ?? null;
    const built = this.building === f;
    if (built) this.building = null;
    this.floors.delete(f);
    for (const [n, q] of this.names) if (q === f) this.names.delete(n);
    if (other) {
      if (this.shown === f || built) { this.shown = null; this.show(this.pinned ?? other, true); }
      if (k.light && k.light[0] !== this.surf.light.value) k.light[0].dispose();
      const mine = this.all();
      for (const q of this.added) if (!mine.has(q)) this.added.delete(q);
      const left = new Set([...this.floors.values()].flatMap((q) => (q.live ? modelsOf(q.live) : [])));
      for (const q of gone) if (!left.has(q)) this.loose.delete(q);
    } else { this.shown = null; this.added.clear(); this.loose.clear(); }
  }
  keep(fn: () => void, f: F) {
    if (this.floors.get(f)?.lent) { this.drop(f); fn(); return; }
    if (!this.floors.has(f) || this.floors.size < 2) { this.drop(f); fn(); return; }
    this.drop(f);
    const release = this.surf.release;
    this.surf.release = () => {};
    try { fn(); } finally { this.surf.release = release; }
  }
}

const shares = new WeakMap<object, Share<object>>();
export function shareOf(owner: object, surf: Surfaces, use: Use, lib: Models) {
  let s = shares.get(owner);
  if (!s) shares.set(owner, (s = new Share<object>(surf, use, lib)));
  return s;
}
