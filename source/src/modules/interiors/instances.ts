import * as THREE from 'three/webgpu';
import { planDraw } from './ewperf/indraw-plan.ts';
import { Dyer } from './fix/eateries-dye.ts';
import type { Made } from './fix/eateries-draw.ts';
import type { Item } from './furnish.ts';
import type { Library, Lod, Model, Part } from './library.ts';
import { uniformPart } from './seamless/uniform-models.ts';
import { Screens, worthOf } from './popin/cull-steady.ts';
import type { Sight } from './sight.ts';
import { screenFor } from './v2/tpl-academic-screens.ts';

interface Draw { im: THREE.InstancedMesh; local: THREE.Matrix4[] }
interface Placed { it?: Item; mx: THREE.Matrix4; ball: THREE.Sphere; room: number; r: number; d: number; dye?: THREE.Color }
interface ModelSet { m: Model; at: Placed[]; lods: (Draw[] | undefined)[];   from: (Part[] | undefined)[]; near: number;   dressed: boolean; dyed?: string;   want?: number; got?: number }
export interface Redress { has(it: Item): boolean; look(m: THREE.Material, key: string): THREE.Material }

const weight = new WeakMap<Part[], number>();
function trisOf(parts: Part[]) {
  let n = weight.get(parts);
  if (n === undefined) { n = 0; for (const p of parts) n += (p.geo.index?.count ?? p.geo.attributes.position?.count ?? 0) / 3; weight.set(parts, n); }
  return n;
}
const levelAt = (L: Lod[], d: number) => { for (let i = 0; i < L.length - 1; i++) if (d <= L[i].until) return i; return L.length - 1; };

export class Instances {
  readonly group = new THREE.Group();
  private sets: ModelSet[] = [];
  private out = new THREE.Matrix4();
  private view = new THREE.Matrix4();
  private wide = new THREE.Matrix4();
  private at = new THREE.Vector3();
  private frustum = new THREE.Frustum();
  private eye = new THREE.Vector3(Infinity, 0, 0);
  private fwd = new THREE.Vector3();
  private f2 = new THREE.Vector3();
  private far: number; private lib: Library; private sight: Sight; private version = -1;

  private pending: Map<string, Item[]>;
  seen = new Set<Lod>(); quiet = false;
  asks?: [Model, number][];
  private moved = new Map<Item, { m: Model; a: Placed }>();
  private dyer: Dyer | null = null;
  thrift = false;
  held: Set<Item> | null = null;
  private hide: ((x: number, y: number, z: number) => boolean) | null = null;
  leaveOut(hide: ((x: number, y: number, z: number) => boolean) | null) { this.hide = hide; this.version = -1; if (this.cam) this.update(this.cam); }
  private cam: THREE.Camera | null = null;
  refresh() { this.version = -1; }
  private screens: Screens | null = null;
  private look: (m: THREE.Material, common: THREE.Material) => THREE.Material;
  private redress?: Redress;
  constructor(items: Map<string, Item[]>, far: number, lib: Library, sight: Sight, look: (m: THREE.Material, common: THREE.Material) => THREE.Material = (_m, common) => common, redress?: Redress) {
    this.look = look; this.redress = redress;
    this.far = far; this.lib = lib; this.sight = sight; this.group.name = 'furniture-models';
    Object.assign(this.group, { detailOf: this });
    this.pending = new Map(items);
    this.adopt();
  }
  private adopt() {
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (const [key, list] of this.pending) {
      const m = this.lib.models.get(key);
      if (!m) continue;
      this.pending.delete(key); this.version = -1;
      const [w, h, d] = m.c.def.size;
      const at = list.map((it) => ({
        it,
        mx: new THREE.Matrix4().compose(new THREE.Vector3(it.x, it.y, it.z), q.setFromAxisAngle(up, it.yaw), new THREE.Vector3(it.w / w, it.h / h, it.d / d)),
        ball: new THREE.Sphere(new THREE.Vector3(it.x, it.y + it.h / 2, it.z), Math.hypot(it.w, it.h, it.d) / 2 + 1.5), room: it.room, r: Math.hypot(it.w, it.h, it.d) / 2, d: 0,
      }));
      const dyed = list.some((it: Made) => it.dye !== undefined) ? list[0].kind : undefined;
      if (dyed !== undefined) { const D = (this.dyer ??= new Dyer()); (at as Placed[]).forEach((a, i) => (a.dye = D.color((list[i] as Made).dye))); }
      const R = this.redress, mine = R ? at.filter((_, i) => R.has(list[i])) : [];
      const rest = mine.length ? at.filter((_, i) => !R!.has(list[i])) : at;
      if (rest.length) this.sets.push({ m, at: rest, lods: [], from: [], near: 0, dressed: false, dyed });
      if (mine.length) this.sets.push({ m, at: mine, lods: [], from: [], near: 0, dressed: true });
    }
  }

  unbind(keys: Set<string>): Set<string> {
    const out = new Set(keys);
    for (const it of this.moved.keys()) if (it.model) out.delete(it.model);
    this.sets = this.sets.filter((s) => {
      const k = s.m.c?.key;
      if (!k || !out.has(k)) return true;
      s.lods.forEach((_, i) => this.forget(s, i));
      const list = this.pending.get(k) ?? [];
      for (const a of s.at) if (a.it) list.push(a.it);
      this.pending.set(k, list);
      return false;
    });
    if (this.asks) this.asks = this.asks.filter(([m]) => !out.has(m.c?.key));
    this.version = -1;
    return out;
  }

  shift(it: Item, x: number, z: number, yaw: number) {
    let f = this.moved.get(it);
    if (!f) {
      const taken = new Set([...this.moved.values()].map((q) => q.a));
      for (const s of this.sets) {
        const a = s.at.find((q) => q.room === it.room && q.mx.elements[12] === it.x && q.mx.elements[13] === it.y && q.mx.elements[14] === it.z && !taken.has(q));
        if (a) { this.moved.set(it, (f = { m: s.m, a })); break; }
      }
      if (!f) return false;
    }
    const { a } = f, [w, h, d] = f.m.c.def.size, s = this.sets.find((q) => q.m === f!.m && q.at.includes(a));
    const was = a.mx.clone();
    a.mx.makeRotationY(yaw).scale(this.at.set(it.w / w, it.h / h, it.d / d)).setPosition(x, it.y, z);
    a.ball.center.set(x, it.y + it.h / 2, z);
    for (const ds of s?.lods ?? []) for (const { im, local } of ds ?? []) {
      if (!im.count) continue;
      const A = im.instanceMatrix.array, E = this.out.multiplyMatrices(was, local[0]).elements, n = local.length;
      for (let i = 0; i < im.count; i += n) {
        const o = i * 16;
        if (A[o + 12] !== Math.fround(E[12]) || A[o + 14] !== Math.fround(E[14]) || A[o + 13] !== Math.fround(E[13]) || A[o] !== Math.fround(E[0])) continue;
        for (let k = 0; k < n; k++) im.setMatrixAt(i + k, this.out.multiplyMatrices(a.mx, local[k]));
        im.instanceMatrix.needsUpdate = true;
        break;
      }
    }
    return true;
  }

  private forget(s: ModelSet, i: number) {
    for (const { im } of s.lods[i] ?? []) { im.dispose(); im.removeFromParent(); }
    s.lods[i] = s.from[i] = undefined;
  }

  private draws(s: ModelSet, i: number) {
    s.from[i] = s.m.lods[i].parts;
    if (s.lods[i]) return s.lods[i]!;
    const by = new Map<THREE.BufferGeometry, Part[]>();
    for (const p of s.m.lods[i].parts) by.set(p.geo, [...(by.get(p.geo) ?? []), p]);
    return (s.lods[i] = [...by].map(([geo, parts]) => {
      const src = parts[0].mat, worn = s.dressed && !Array.isArray(src) ? this.redress!.look(src, s.m.c.key) : src;
      const one = Array.isArray(src) || worn !== src ? null : uniformPart(geo, src);
      const im = new THREE.InstancedMesh(one?.geo ?? geo, Array.isArray(src) ? src : screenFor(s.m.c?.e?.id ?? '', geo, one ? this.look(src, one.mat) : worn as THREE.Material), s.at.length * parts.length);
      im.count = 0; im.frustumCulled = false; im.matrixAutoUpdate = false;
      const dye = s.dyed !== undefined ? this.dyer!.material(s.m.lods[i].parts, parts[0], s.dyed, s.m.c.e.extra?.tint_default) : null;
      if (dye) { im.material = dye; im.setColorAt(0, s.at[0].dye!); im.instanceColor!.setUsage(THREE.DynamicDrawUsage); }
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      planDraw(im);
      this.group.add(im);
      return { im, local: parts.map((p) => p.m) };
    }));
  }

  update(cam: THREE.Camera) {
    this.cam = cam;
    if (this.pending.size) this.adopt();
    if (!this.sets.length) return;
    this.group.updateWorldMatrix(true, false);
    const inv = this.out.copy(this.group.matrixWorld).invert(), eye = cam.getWorldPosition(this.at).applyMatrix4(inv);
    cam.getWorldDirection(this.f2);
    if (this.version === this.lib.version && eye.distanceTo(this.eye) < 0.4 && this.f2.dot(this.fwd) > 0.99) return;
    if (this.version !== this.lib.version) for (const s of this.sets) s.m.lods.forEach((l, i) => { if (s.lods[i] && s.from[i] !== l.parts) this.forget(s, i); });
    this.version = this.lib.version;
    this.eye.copy(eye); this.fwd.copy(this.f2);
    cam.updateMatrixWorld();
    this.wide.copy(cam.projectionMatrix); this.wide.elements[0] *= 0.75; this.wide.elements[5] *= 0.75;
    this.frustum.setFromProjectionMatrix(this.view.multiplyMatrices(this.wide, cam.matrixWorldInverse).multiply(this.group.matrixWorld), cam.coordinateSystem);
    const seen = this.sight.from(eye.x, eye.z, this.far), T = this.thrift, hide = this.hide, at = new THREE.Vector3();
    const hidden = (a: Placed) => { if (!hide) return false; at.copy(a.ball.center).applyMatrix4(this.group.matrixWorld); return hide(at.x, at.y, at.z); };
    const gap = (a: Placed) => (this.held?.has(a.it!) || (seen && !seen[a.room]) || !this.frustum.intersectsSphere(a.ball) ? Infinity : Math.max(0, a.ball.center.distanceTo(eye) - (a.ball.radius - 1.5)));
    for (const s of this.sets) {
      for (const l of s.lods) l?.forEach((d) => (d.im.count = 0));
      s.near = Infinity;
      for (const a of s.at) {
        a.d = hidden(a) ? Infinity : gap(a);
        if (T && a.d < Infinity && seen && !this.sight.shows(a.room, a.ball.center.x, a.ball.center.z, a.r + 0.6)) a.d = Infinity;
        s.near = Math.min(s.near, a.d);
      }
    }
    let calls = 0, spent = 0, drawn = 0;
    const most = this.lib.fineCalls * 2200, crowd = this.lib.fineCalls * 0.5;
    const showing = new Set<Lod>(), ask: [ModelSet, number][] = [];
    const st = this.lib.steady; st.look(eye, this.f2);
    const walls = st.armed && this.sight.floor ? (this.screens ??= new Screens(this.sight.floor)) : null; walls?.from(eye.x, eye.z);
    for (const s of this.sets.sort((a, b) => a.near - b.near)) {
      const L = s.m.lods, last = L.length - 1;
      if (s.near > this.far) break;
      let min = 0, k = 1, reach = this.far;
      const cost = Math.max(1, L[0].parts.length || L[last].parts.length);
      if (T) {
        const r = s.at[0].r, busy = drawn > crowd;
        reach = Math.min(reach, Math.max(busy ? 6 : 10, r * (busy ? 22 : 40)));
        if (s.near > reach) continue;
        k = Math.min(1.8, Math.max(1, 0.9 / Math.max(r, 0.3))) * (spent > most ? 2.5 : spent > most * 0.6 ? 1.5 : 1.15);
      }
      if (last > 0) {
        if (s.near * k <= L[0].until) { if (calls + cost <= this.lib.fineCalls) calls += cost; else min = 1; }
      }
      if (T) drawn += cost;
      const one = T && drawn > crowd && s.near > 4 ? Math.max(min, levelAt(L, s.near * k)) : -1;
      for (const a of s.at) {
        const d = a.d;
        if (d > reach) continue;
        let i = one >= 0 ? one : Math.max(min, levelAt(L, d * k));
        if (L[i].state === 'idle') ask.push([s, i]);
        if (walls && i < last) { const c = a.ball.center; st.want(L[i], worthOf(a.r, d, walls.sees(a, a.room, c.x, c.z, a.r))); }
        if (d === s.near) s.want = i;
        while (!L[i].parts.length && i < last) i++;
        if (d === s.near) s.got = i;
        if (i < last) showing.add(L[i]);
        if (walls && i < last && d === s.near && i > s.want!) st.stand(L[i], L[s.want!]);
        if (T) spent += trisOf(L[i].parts);
        for (const w of this.draws(s, i)) for (const l of w.local) { if (w.im.instanceColor) w.im.setColorAt(w.im.count, a.dye!); w.im.setMatrixAt(w.im.count++, this.out.multiplyMatrices(a.mx, l)); }
      }
    }
    this.seen = showing;
    if (!this.quiet) this.lib.show(showing);
    if (this.asks) this.asks = ask.map(([s, i]) => [s.m, i]);
    else for (const [s, i] of ask) this.lib.refine(s.m, i);
    for (const s of this.sets) for (const l of s.lods) l?.forEach(({ im }) => { im.visible = im.count > 0; if (im.count) im.instanceMatrix.needsUpdate = true; if (im.count && im.instanceColor) im.instanceColor.needsUpdate = true; });
  }

  dispose() {
    this.dyer?.dispose();
    for (const s of this.sets) for (const l of s.lods) l?.forEach((d) => d.im.dispose());
    this.group.removeFromParent();
  }
}
