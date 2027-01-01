import * as THREE from 'three/webgpu';
import type { V3 } from '../../core/physics.ts';
import { T, If, Loop, vec3, max, saturate, type N } from './tsl.ts';
import { LampHandover } from './lamp-handover.ts';
import { FadingHandover } from './lightpop/removed.ts';
import { BIN_LIGHTS, LightBins, eachBit } from './light-bins.ts';
import { lampGate } from './indoor-lamps.ts';
import { SteadyChoice } from './lightpop/steady.ts';
import { knee2 } from './nearfalloff.ts';
import { DOWNLIGHT_GAIN, downlightMark, lampDirection, lampFalloff, viewUp } from './storefronts/downlight.ts';
import { smooth } from './weather.ts';
import type { LampSource } from './lamp-grid.ts';

export interface Lamp { x: number; y: number; z: number; color: THREE.Color; power: number; range: number; indoors: boolean; score: number; slot: number;
  share: number; rev: number;
  knee: number; down?: boolean }

const SPARSE = 0.15, DENSE = 0.45;
interface Slot { light: THREE.PointLight; lamp: Lamp | null; fade: number;
  lit?: THREE.Vector4; power?: number; gone?: boolean }
const ROOM = new WeakSet<Lamp>();

type Ground = (x: number, z: number, y: number) => number;

const CELL = 64;
const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);
interface HomeHook { pick(table: N, i: N, v: N): void; frame(slots: { lamp: Lamp | null }[], cam: THREE.Camera, inside: boolean): void }

export function lampPower(intensity: number | undefined, range: number) {
  const ref = Math.max(1, range / 3);
  let e = 1.1;
  if (intensity !== undefined && Number.isFinite(intensity)) {
    if (intensity <= 0) return 0;
    e = 0.32 * Math.log2(1 + intensity * 2.5);
  }
  return e * ref * ref;
}

export class LampPool {
  private cells = new Map<number, Set<Lamp>>();
  private slots: Slot[];
  private pos: THREE.Vector4[];
  private table: THREE.Vector4[];
  private col: THREE.Vector4[];
  private bins: LightBins | null;
  private count: N = T.uniform(0, 'int').setGroup(T.renderGroup);
  private ground?: Ground;
  private timer = 0;
  private cand: Lamp[] = [];
  private steady = new SteadyChoice();
  private homes: HomeHook | null = null;
  private fwd = new THREE.Vector3();
  private outdoor = 0;
  readonly node: N;
  readonly soft: N;
  size = 0;
  busy = 0;
  private rev = 0;
  private inner: Slot[] = [];
  private innerAt = 0;
  private innerCount: N = T.uniform(0, 'int').setGroup(T.renderGroup);
  private total: N = T.uniform(0, 'int').setGroup(T.renderGroup);
  private split: N = T.uniform(new THREE.Vector2()).setGroup(T.renderGroup);
  private innerBins: LightBins | null = null;
  private innerPos: THREE.Vector4[] = [];
  private innerTimer = 0;
  private adding = false;
  private picking = false;
  linger = false;
  private crossing = 0;
  private handover = new LampHandover();
  private fading: FadingHandover | null = null;
  fadeRemoved() { this.handover = this.fading = new FadingHandover(this.slots); }

  constructor(scene: THREE.Scene, n: number, cull = false, ground?: Ground) {
    this.ground = ground;
    this.slots = Array.from({ length: n }, () => {
      const light = new THREE.PointLight(0xffffff, 0, 20, 2);
      light.name = 'env.lamp';
      light.userData.envLamp = true;
      scene.add(light);
      return { light, lamp: null, fade: 0 };
    });
    this.pos = this.slots.map(() => new THREE.Vector4());
    const pool = this;
    this.col = this.slots.map(() => new THREE.Vector4());
    const inner = Math.min(n, BIN_LIGHTS);
    const binned = cull && n <= BIN_LIGHTS;
    const table = binned || inner ? [...this.pos, ...Array.from({ length: binned ? LightBins.ROWS : 0 }, () => new THREE.Vector4())] : this.pos;
    const bins = (this.bins = binned ? new LightBins(table, n) : null);
    const at = (this.innerAt = table.length);
    for (let i = 0; i < inner; i++) { const q = new THREE.Vector4(); table.push(q); this.innerPos.push(q); this.inner.push({ light: new THREE.PointLight(0xffffff, 0, 20, 2), lamp: null, fade: 0 }); }
    while (this.col.length < at + inner) this.col.push(new THREE.Vector4());
    let innerBins: LightBins | null = null;
    if (binned && inner) { for (let i = 0; i < LightBins.ROWS; i++) table.push(new THREE.Vector4()); innerBins = this.innerBins = new LightBins(table, at + inner); }
    this.table = table;
    const P = T.uniformArray(table, 'vec4').setGroup(T.renderGroup), C = T.uniformArray(this.col, 'vec4').setGroup(T.renderGroup);
    const count = this.count, more = this.innerCount, split = this.split;
    this.node = new (class extends THREE.LightingNode {
      setup(builder: N) {
        const { lightingModel, reflectedLight } = builder.context;
        const surf = builder.context.positionView || T.positionView;
        const diff = vec3(0).toVar('lampDiffuse'), spec = vec3(0).toVar('lampSpecular');
        const inside = inner ? builder.context.envInside : null, gate = lampGate(builder);
        const up = viewUp().toVar();
        const each = (i: N) => {
          const p = P.element(i).toVar();
          const v = p.xyz.sub(surf).toVar();
          pool.homes?.pick(C, i, v);
          const d2 = T.dot(v, v).toVar();
          If(gate ? gate(d2.lessThan(p.w.mul(p.w)), v) : d2.lessThan(p.w.mul(p.w)), () => {
            const d = T.sqrt(d2);
            const fall = saturate(d.div(p.w).pow(4).oneMinus()), clip = (this as N).clip, w = clip ? clip.shade(C, i, v, fall) : fall;

            const c = C.element(i).toVar();
            const att = w.mul(w).mul(lampFalloff(c.w, v, d, d2, up));
            lightingModel.direct({ lightDirection: lampDirection(c.w, v, d, up).toVar(), lightColor: c.xyz.mul(att).toVar(), lightNode: { light: {}, shadowNode: null }, reflectedLight: { directDiffuse: diff, directSpecular: spec } }, builder);
          });
        };
        if (inside) {
          const own = split.x.greaterThan(0).and(inside.greaterThan(0.5));
          if (bins) {
            const mask = T.uint(0).toVar(), shift = T.int(0).toVar();
            If(own, () => {
              If(more.greaterThan(0), () => { mask.assign(innerBins!.at(P, surf)); shift.assign(at); });
            }).ElseIf(count.greaterThan(0), () => { mask.assign(bins.at(P, surf)); });
            eachBit(mask, (i: N) => each(i.add(shift)));
          } else {
            const from = T.int(0).toVar(), to = T.int(count).toVar();
            If(own, () => { from.assign(n); to.assign(more.add(n)); });
            Loop({ start: from, end: to, type: 'int', name: 'lamp' }, ({ lamp }: N) => each(lamp));
          }
        } else if (bins) If(count.greaterThan(0), () => eachBit(bins.at(P, surf), each));
        else Loop(count, ({ i }: N) => each(i));
        reflectedLight.directDiffuse.addAssign(diff);
        reflectedLight.directSpecular.addAssign(spec);
        return undefined as N;
      }
    })();
    this.node.countNode = inner ? this.total : count;
    this.soft = new (class extends THREE.LightingNode {
      setup(builder: N) {
        const R = builder.context.reflectedLight, surf = builder.context.positionView || T.positionView;
        const n = T.vec3(T.normalView).toVar(), v = T.vec3(T.positionViewDirection).toVar();
        const diff = T.float(0).toVar(), spec = T.float(0).toVar();
        const rough = T.max(T.roughness, 0.2), a = rough.mul(rough).toVar(), a2 = a.mul(a).toVar();
        const shiny = rough.lessThan(0.6).or(T.metalness.greaterThan(0.5)).toVar();
        const each = (i: N) => {
          const p = P.element(i).toVar(), to = p.xyz.sub(surf).toVar(), d2 = T.dot(to, to).toVar();
          T.If(d2.lessThan(p.w.mul(p.w)), () => {
            const c = C.element(i).toVar(), q = d2.div(p.w.mul(p.w)), w = q.mul(q).oneMinus(), l = to.mul(T.inverseSqrt(T.max(d2, 1e-6))).toVar();
            const nl = T.saturate(T.dot(n, l));
            const e = T.luminance(c.xyz).mul(w.mul(w)).mul(nl).div(T.max(d2, 0.6).add(T.max(c.w, 0))).toVar();
            diff.addAssign(e);
            T.If(shiny, () => {
              const nh = T.saturate(T.dot(n, T.normalize(l.add(v)))), g = nh.mul(nh).mul(a2.sub(1)).add(1);
              spec.addAssign(e.mul(a2).div(g.mul(g)));
            });
          });
        };
        if (bins) T.If(count.greaterThan(0), () => eachBit(bins.at(P, surf), each));
        else T.Loop(count, ({ i }: N) => each(i));
        R.directDiffuse.addAssign(T.diffuseContribution.mul(diff.mul(0.96 / Math.PI)));
        const nv = T.saturate(T.dot(n, v)).toVar(), f0 = T.specularColorBlended;
        const grazing = nv.oneMinus(), g2 = grazing.mul(grazing);
        const F = T.mix(f0, T.vec3(T.specularF90), g2.mul(g2).mul(grazing).mul(rough.oneMinus()));
        R.directSpecular.addAssign(F.mul(spec.mul(0.5 / Math.PI)).div(T.mix(nv.add(0.7), 2, a)));
        return undefined as N;
      }
    })();
    this.soft.countNode = count;
  }

  fixed() {
    return {
      revision: () => this.rev,
      around: (x: number, z: number, r: number, each: (l: Lamp) => void) => {
        for (const l of this.around(x, z, r + 120)) if (l.power > 0 && !l.indoors && !ROOM.has(l) && Math.hypot(l.x - x, l.z - z) < l.range + r) each(l);
      },
      power: (l: Lamp) => { if (l.rev !== this.rev) { l.rev = this.rev; l.share = 1 - 0.45 * this.crowding(l.x, l.z, 35); } return l.power * l.share; },
      knee: (l: Lamp) => this.kneeOf(l),
    };
  }

  addInner(at: V3, color?: THREE.ColorRepresentation, intensity?: number, range?: number) {
    this.adding = true;
    try { return this.add(at, color, intensity, range); } finally { this.adding = false; }
  }

  add(at: V3, color: THREE.ColorRepresentation = 0xffc890, intensity?: number, range = 22, indoors = false, down = false) {
    range = Math.min(Math.max(range || 22, 1), 120);
    const lamp: Lamp = { x: at.x, y: at.y, z: at.z, color: new THREE.Color(color), power: lampPower(intensity, range), range, indoors, score: 0, slot: -1, share: 1, rev: -1, knee: -1, down };
    const k = key(Math.floor(at.x / CELL), Math.floor(at.z / CELL));
    let cell = this.cells.get(k);
    if (!cell) this.cells.set(k, (cell = new Set()));
    cell.add(lamp);
    const room = this.adding;
    if (room) ROOM.add(lamp);
    this.size++; this.rev++;
    if (this.count.value > 0 && !room) this.handover.came(lamp);
    this.timer = Math.min(this.timer, 0.05);
    if (room) this.innerTimer = 0;
    const off = () => {
      if (!cell.delete(lamp)) return;
      this.full.delete(off);
      this.size--; this.rev++;
      if (!cell.size) this.cells.delete(k);
      if (lamp.slot >= 0 && !room && (this.linger || this.crossing > 0)) { this.slots[lamp.slot].gone = true; lamp.score = Infinity; }
      else if (lamp.slot >= 0) { if (room) this.free(this.inner[lamp.slot]); else this.handover.left(lamp); }
    };
    this.full.set(off, [lamp, lamp.power]);
    return off;
  }

  private full = new WeakMap<() => void, [Lamp, number]>();
  dim(off: () => void, share: number) {
    const e = this.full.get(off);
    if (e) e[0].power = e[1] * Math.min(1, Math.max(0, share || 0));
  }

  source(): LampSource {
    return {
      revision: () => this.rev,
      level: () => this.outdoor,
      around: (x, z, r, each) => {
        for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
          for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
            const cell = this.cells.get(key(i, j));
            if (cell) for (const l of cell) if (l.power > 0 && !l.indoors && !ROOM.has(l)) each(l);
          }
      },
      shareOf: (l) => { if (l.rev !== this.rev) { l.rev = this.rev; l.share = 1 - 0.45 * this.crowding(l.x, l.z, 35); } return l.share; },
      kneeOf: (l) => this.kneeOf(l),
      live: (each) => { for (const s of this.slots) if (s.lamp && !s.lamp.indoors) each(s.lamp, smooth(0, 1, s.fade)); },
    };
  }

  *around(x: number, z: number, r: number): Generator<Lamp> {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const cell = this.cells.get(key(i, j)); if (cell) yield* cell; }
  }

  private crowding(x: number, z: number, r: number) {
    let sum = 0;
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const cell = this.cells.get(key(i, j));
        if (!cell) continue;
        for (const l of cell) {
          const d = Math.hypot(l.x - x, l.z - z);
          if (d < r && !l.indoors && !ROOM.has(l)) sum += (1 - smooth(r / 2, r, d)) * Math.min(l.power, 200);
        }
      }
    return smooth(SPARSE, DENSE, sum / (0.6 * r * r));
  }

  private alive = (l: Lamp) => !!this.cells.get(key(Math.floor(l.x / CELL), Math.floor(l.z / CELL)))?.has(l);
  private pass = (old: Lamp, heir: Lamp | null) => {
    const s = this.slots[old.slot];
    if (!heir) { if (!this.fading?.keep(old)) this.free(s); return; }
    heir.slot = old.slot; heir.score = old.score; heir.share = old.share; old.slot = -1; s.lamp = heir;
    s.light.position.set(heir.x, heir.y, heir.z); s.light.color.copy(heir.color); s.light.distance = heir.range;
  };

  private free(s: Slot) { if (s.lamp) s.lamp.slot = -1; s.lamp = null; s.fade = 0; s.light.intensity = 0; s.gone = false; s.lit = undefined; }

  cross(seconds: number) { this.crossing = seconds; this.timer = 0; }

  updateInner(dt: number, cam: THREE.Camera, inside: ((l: Lamp) => boolean) | null, snap: boolean) {
    if (!this.inner.length) return;
    this.split.value.set(inside ? 1 : 0, 0);
    if (!inside) {
      for (const s of this.inner) if (s.lamp) this.free(s);
      this.innerCount.value = 0; this.total.value = this.count.value; this.innerTimer = 0;
      return;
    }
    if (!this.innerCount.value) snap = true;
    if ((this.innerTimer -= dt) <= 0 || snap) { this.innerTimer = 0.2; const busy = this.busy; this.picking = true; this.assign(cam, inside, snap); this.picking = false; this.busy = busy; }
    let n = 0;
    for (const s of this.inner) {
      const l = s.lamp;
      if (!l) continue;
      const keep = l.score < Infinity;
      s.fade = snap ? (keep ? 1 : 0) : Math.min(1, Math.max(0, s.fade + (keep ? dt : -dt) * 2.5));
      if (!keep && s.fade === 0) { this.free(s); this.innerTimer = 0; continue; }
      this.table[this.innerAt + n].set(l.x, l.y, l.z, 1).applyMatrix4(cam.matrixWorldInverse);
      this.table[this.innerAt + n].w = l.range;
      const c = l.color, g = l.power * smooth(0, 1, s.fade) * 1.2;
      this.col[this.innerAt + n++].set(c.r * g, c.g * g, c.b * g, Math.max(1, l.range / 3) ** 2 * 0.7);
    }
    this.innerCount.value = n;
    this.total.value = this.count.value + n;
    this.innerBins?.fill(this.innerPos, n);
  }

  update(dt: number, cam: THREE.Camera, level: number, inside: ((l: Lamp) => boolean) | null, snap: boolean) {
    this.fading?.frame(snap || !!inside); this.handover.settle(this.alive, this.pass);
    this.homes?.frame(this.slots, cam, !!inside);
    const on = inside ? 1 : level;
    this.timer -= dt;
    this.outdoor = inside ? 0 : level;
    if (snap) this.crossing = 0;
    const crossing = this.crossing > 0;
    this.steady.follow(cam.position, dt, snap);
    if (crossing) this.crossing = Math.max(0, this.crossing - dt);
    if (on <= 0.001) { for (const s of this.slots) if (s.lamp) { if (crossing) s.lamp.score = Infinity; else this.free(s); } this.timer = 0; this.busy = 0; }
    else if (this.timer <= 0 || snap) { this.timer = 0.2; this.assign(cam, inside, snap); }
    let n = 0;
    for (const s of this.slots) {
      const l = s.lamp;
      if (!l) continue;
      const keep = l.score < Infinity && !s.gone;
      s.fade = snap ? (keep ? 1 : 0) : Math.min(1, Math.max(0, s.fade + (!(this.steady.on && !crossing && !inside) ? (keep ? dt : -dt) * 2.5 : keep ? dt * this.steady.rise(l) : -dt * this.steady.drop(l))));
      if (!keep && s.fade === 0) { this.free(s); this.timer = 0; continue; }
      if (!keep && crossing && s.lit) {
        s.light.intensity = s.power! * smooth(0, 1, s.fade);
        this.pos[n].set(l.x, l.y, l.z, 1).applyMatrix4(cam.matrixWorldInverse);
        this.pos[n].w = l.range;
        const k = smooth(0, 1, s.fade);
        this.col[n++].set(s.lit.x * k, s.lit.y * k, s.lit.z * k, s.lit.w);
        continue;
      }
      s.light.intensity = l.power * on * smooth(0, 1, s.fade);
      this.pos[n].set(l.x, l.y, l.z, 1).applyMatrix4(cam.matrixWorldInverse);
      this.pos[n].w = l.range;
      const c = s.light.color, I = s.light.intensity;
      const ref2 = Math.max(1, l.range / 3) ** 2, down = l.down && !inside;
      const soft = down ? downlightMark(ref2) : inside ? ref2 * 0.7 : -this.kneeOf(l), g = I * (inside ? 1.2 : l.share) * (down ? DOWNLIGHT_GAIN : 1);
      this.col[n++].set(c.r * g, c.g * g, c.b * g, soft);
      if (this.linger || crossing) {
        const k = 1 / Math.max(smooth(0, 1, s.fade), 1e-3);
        (s.lit ??= new THREE.Vector4()).set(c.r * g * k, c.g * g * k, c.b * g * k, soft); s.power = l.power * on;
      } else s.lit = undefined;
    }
    this.count.value = n;
    this.total.value = n + this.innerCount.value;
    this.bins?.fill(this.pos, n);
  }

  street(off: () => void): { lamp: Lamp; live: number } | null {
    const l = this.full.get(off)?.[0];
    if (!l || l.indoors || ROOM.has(l)) return null;
    if (l.rev !== this.rev) { l.rev = this.rev; l.share = 1 - 0.45 * this.crowding(l.x, l.z, 35); }
    this.kneeOf(l);
    return { lamp: l, live: l.slot >= 0 ? smooth(0, 1, this.slots[l.slot].fade) : 0 };
  }

  private kneeOf(l: Lamp) {
    if (l.knee < 0) l.knee = knee2(l.range, this.ground ? l.y - this.ground(l.x, l.z, l.y) : Infinity);
    return l.knee;
  }

  clipWith<C extends { shade(table: N, i: N, v: N, w: N): N }>(make: (slots: readonly { lamp: Lamp | null }[], table: THREE.Vector4[]) => C): C { return (this.node.clip = make(this.slots, this.col)); }

  private assign(cam: THREE.Camera, inside: ((l: Lamp) => boolean) | null, snap: boolean) {
    const p = cam.position, f = cam.getWorldDirection(this.fwd), R = inside ? 40 : 110, cand = this.cand;
    this.busy = inside ? 0 : this.crowding(p.x + f.x * 10, p.z + f.z * 10, 35);
    const inner = this.picking, slots = inner ? this.inner : this.slots;
    cand.length = 0;
    if (inside) { if (!inner) this.steady.on = false; } else this.steady.begin(p, f, snap);
    for (let i = Math.floor((p.x - R) / CELL); i <= Math.floor((p.x + R) / CELL); i++)
      for (let j = Math.floor((p.z - R) / CELL); j <= Math.floor((p.z + R) / CELL); j++) {
        const cell = this.cells.get(key(i, j));
        if (!cell) continue;
        for (const l of cell) {
          if (l.power <= 0 || ROOM.has(l) !== inner || (inside ? !inside(l) : l.indoors)) continue;
          const dx = l.x - p.x, dy = l.y - p.y, dz = l.z - p.z, d = Math.hypot(dx, dy, dz);
          if (d > R + l.range) continue;
          const behind = dx * f.x + dy * f.y + dz * f.z < -l.range * 0.6;
          l.score = inside ? Math.max(0, d - l.range * 0.5) * (behind ? 1.8 : 1) * (l.slot >= 0 ? 0.85 : 1) + Math.abs(dy) * 3 : this.steady.score(l);
          cand.push(l);
        }
      }
    cand.sort((a, b) => a.score - b.score);
    cand.length = Math.min(cand.length, slots.length);
    const want = new Set(cand);
    for (const s of slots) if (s.lamp && !want.has(s.lamp)) { if (snap) this.free(s); else s.lamp.score = Infinity; }
    let free = 0;
    for (const l of cand) {
      if (l.slot >= 0) continue;
      while (free < slots.length && slots[free].lamp) free++;
      if (free === slots.length) break;
      const s = slots[free];
      s.lamp = l; s.fade = 0; l.slot = free;
      s.light.position.set(l.x, l.y, l.z);
      s.light.color.copy(l.color);
      s.light.distance = l.range;
    }
    if (!inside) for (const s of slots) {
      const l = s.lamp;
      if (l && l.rev !== this.rev && !s.gone) { l.rev = this.rev; l.share = 1 - 0.45 * this.crowding(l.x, l.z, 35); }
    }
  }

  shapeHomes<H extends HomeHook>(make: (table: THREE.Vector4[]) => H): H { const h = make(this.col); this.homes = h; return h; }
}
