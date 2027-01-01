import type * as THREE from 'three/webgpu';
import { pacingOf, type Pacing } from '../../../../core/pipelines.ts';
import { drawnLater, type LaterDraw } from '../../../../core/later-passes.ts';
import { fireOf, type FirePatch } from '../api.ts';
import { seeded } from '../noise.ts';
import type { FireLayer, FireWorld } from '../layer.ts';
import { idle, showBlank, warmable } from './blank.ts';
import { HullsAhead } from './hulls.ts';
import { LampWarm, engineLamps, type EngineLamps } from './lamp.ts';
import { isFireMesh } from './names.ts';

type Any = any;

const PATIENCE = 600;
const LOOK = 30;
const AGAIN = 3;
const FLUSH = 2000;

type Side = 'out' | 'in';

interface Entry { mesh: Any; layer: FireLayer | null; done: Set<Side>; tries: Record<Side, number>; material: Any; version: number; again: number; booted: Set<Side> }

export interface WarmStats { ready: number; left: number; draws: number; textures: number; lamp: boolean; gaveUp: string[]; side: Side; ms: number; warmed: string[]; hulls: HullsAhead['stats'] }

const SHAPES = ['area', 'seam', 'opening', 'jet', 'point'] as const;
const PATCHES: FirePatch[] = Array.from({ length: 30 }, (_, i) => ({
  at: { x: (i % 3 - 1) * 0.6, y: 0.4 + (i % 2) * 0.4, z: Math.floor(i / 3) * 0.4 - 2 }, width: 0.8, length: 0.8, shape: SHAPES[i % SHAPES.length], catches: (i % 6) * 0.1,
}));
const STEPS = 16, LONGEST = 40;

const versionOf = (m: Any) => (Array.isArray(m) ? m.reduce((s: number, x: Any) => s + (x.version ?? 0), 0) : m?.version ?? 0);

export class FireWarm {
  readonly stats: WarmStats = { ready: 0, left: 0, draws: 0, textures: 0, lamp: false, gaveUp: [], side: 'out', ms: 0, warmed: [], hulls: { read: 0, ms: 0, worst: 0 } };
  private hulls = new HullsAhead();
  private w: FireWorld;
  private layers: readonly FireLayer[] = [];
  private entries = new Map<Any, Entry>();
  private lamp: LampWarm;
  private pace: (r: object) => Pick<Pacing, 'pacing' | 'drew'> | undefined;
  private sent = new Map<THREE.Texture, number>();
  private preparing: Promise<unknown>[] = [];
  private prepared = false;
  private announced = false;
  private flushing = false;
  private flushed = false;
  private look = 0;
  private inside = false;
  private ran = false;
  private missed = 0;
  private wrapper: (() => void) | null = null;
  private inner: (() => void) | null = null;
  private began = 0;
  private rehearsed = false;

  constructor(w: FireWorld, engine: () => EngineLamps | null = engineLamps, pace: (r: object) => Pick<Pacing, 'pacing' | 'drew'> | undefined = pacingOf) {
    this.w = w;
    this.lamp = new LampWarm(engine);
    this.pace = pace;
    this.stats.hulls = this.hulls.stats;
    const cut = (globalThis as Any).__cut;
    if (cut?.notes) cut.notes.fireWarm = this.stats;
  }

  join(layers: readonly FireLayer[], self: FireLayer) {
    this.layers = layers.filter((l) => l !== self);
    for (const l of this.layers) {
      if (!l.prepare) continue;
      const prepare = l.prepare;
      l.prepare = (w) => {
        const p = Promise.resolve().then(() => prepare.call(l, w));
        this.preparing.push(p.catch(() => {}));
        return p;
      };
    }
    this.scan();
  }

  async prepare() {
    await Promise.resolve();
    await Promise.all(this.preparing);
    this.prepared = true;
    this.scan();
    this.announce();
    this.rehearse();
  }

  sync() {
    if (!this.prepared) return;
    if (this.look-- <= 0) { this.look = LOOK; this.scan(); }
    this.rehearse();
    this.hook();
    this.tell();
    if (this.flushed || this.stats.draws > 0) this.hulls.step(this.w);
  }

  private rehearse() {
    if (this.rehearsed) return;
    this.rehearsed = true;
    const w = this.w, core: Any = fireOf(w.ctx);
    if (!core || core.world !== w || w.fires.length || w.stats.drawCalls || w.stats.spawnedFire || w.stats.spawnedSmoke) return;
    const lamp = w.lamp, st = { ...w.stats }, cam = w.ctx.camera, rand = w.rand, serial = core.serial, layers = core.layers.slice();
    const eye = { ...w.cam }, time = w.time;
    const was = lamp && { parent: lamp.parent, intensity: lamp.intensity, distance: lamp.distance, visible: lamp.visible, color: lamp.color.clone(), pos: lamp.position.clone() };
    cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const e = cam.matrixWorld.elements, x = e[12] - e[8] * 8, y = e[13] - e[9] * 8, z = e[14] - e[10] * 8;
    const at = { x, y, z };
    try {
      core.layers.splice(0, core.layers.length, ...layers.filter((l: FireLayer) => l.meshes?.length || l.drivesLamp));
      w.rand = seeded(11);
      w.cam.x = e[12]; w.cam.y = e[13]; w.cam.z = e[14];
      const car = core.burn({ fuel: 'vehicle', pose: { x, y, z, yaw: 0 }, patches: PATCHES, age: 2, floor: y, douse: 0.5, steam: 0.3, clear: 0.5 });
      const fresh = core.burn({ fuel: 'vehicle', pose: { x: x + 2, y, z, yaw: 0.5 }, patches: PATCHES, floor: y, spread: 0.3 });
      fresh.snap?.(); fresh.flare(0.4);
      core.burst(at, { floor: y });
      core.smoke(at, { floor: y });
      const began = performance.now();
      for (let i = 0; i < STEPS && (i < 3 || performance.now() - began < LONGEST); i++) {
        if (i === 6) { car.flare(0.5); core.burst(at, { floor: y, fuel: 'vehicle' }); core.smoke(at, { floor: y, steam: 1 }); }
        fresh.spread = Math.min(1, 0.3 + i * 0.05);
        w.time = time + i / 30;
        core.step(1 / 30); core.sync();
      }
    } catch (err) {
      console.warn('[fire] rehearsal failed', err);
    } finally {
      core.clear();
      core.step(0);
      core.sync();
      core.layers.splice(0, core.layers.length, ...layers);
      Object.assign(w.stats, st);
      Object.assign(w.cam, eye);
      w.time = time;
      w.rand = rand; core.serial = serial;
      if (lamp && was) {
        lamp.intensity = was.intensity; lamp.distance = was.distance; lamp.visible = was.visible;
        lamp.color.copy(was.color); lamp.position.copy(was.pos);
        if (!was.parent) lamp.removeFromParent(); else if (lamp.parent !== was.parent) was.parent.add(lamp);
      }
    }
  }

  private get side(): Side {
    const env: Any = this.w.ctx.services?.env;
    return env?.housed ? 'in' : 'out';
  }

  private scan() {
    const owners = new Map<Any, FireLayer>();
    for (const l of this.layers) for (const m of l.meshes ?? []) owners.set(m, l);
    for (const o of this.w.root.children) if (isFireMesh(o.name) && !owners.has(o)) owners.set(o, null as unknown as FireLayer);
    for (const [m, l] of owners) {
      const e = this.entries.get(m);
      if (!e) {
        if (warmable(m)) this.entries.set(m, { mesh: m, layer: l, done: new Set(), tries: { out: 0, in: 0 }, material: m.material, version: versionOf(m.material), again: 0, booted: new Set() });
      } else if (e.material !== m.material || e.version !== versionOf(m.material)) {
        e.material = m.material; e.version = versionOf(m.material);
        if (++e.again > AGAIN) continue;
        e.done.clear(); e.booted.clear(); e.tries.out = e.tries.in = 0;
      }
    }
    for (const m of this.entries.keys()) if (!owners.has(m)) this.entries.delete(m);
  }

  private announce() {
    if (this.announced) return;
    this.announced = true;
    const passes = new Set<LaterDraw>();
    for (const { mesh } of this.entries.values()) for (const mat of [mesh.material].flat()) {
      for (const v of Object.values<Any>(mat)) {
        if (!v?.isNode) continue;
        try { v.traverse((n: Any) => { if (n.isRTTNode) passes.add(n); }); } catch {   }
      }
    }
    if (passes.size) drawnLater(...passes);
  }

  private upload() {
    const r: Any = this.w.ctx.renderer;
    if (typeof r?.initTexture !== 'function') return;
    const send = (t: Any) => {
      if (!t?.isTexture || t.isRenderTargetTexture || t.isFramebufferTexture || t.isDepthTexture || this.sent.get(t) === t.version) return;
      if (t.version === 0 && t.image?.data) t.needsUpdate = true;
      this.sent.set(t, t.version);
      try { r.initTexture(t); this.stats.textures++; } catch {   }
    };
    send(this.w.noise);
    for (const l of this.layers) for (const t of l.textures ?? []) send(t);
  }

  private waiting(side: Side) {
    const out: Entry[] = [];
    for (const e of this.entries.values()) if (!e.done.has(side) && e.tries[side] < PATIENCE) out.push(e);
    return out;
  }

  private get pending() { return this.waiting(this.side).length > 0 || !this.lamp.ready; }

  private hook() {
    const ctx = this.w.ctx;
    if (typeof ctx.render !== 'function') return;
    const ran = this.ran;
    this.ran = false;
    if (!this.pending) {
      if (this.wrapper && ctx.render === this.wrapper && this.inner) { ctx.render = this.inner; this.wrapper = this.inner = null; }
      return;
    }
    if (this.wrapper && ctx.render === this.wrapper) return;
    if (this.wrapper && ran) { this.missed = 0; return; }
    if (this.wrapper && this.missed++ < 1) return;
    const inner = (this.inner = ctx.render);
    this.missed = 0;
    ctx.render = () => this.around(inner);
    this.wrapper = ctx.render;
  }

  private around(draw: () => void) {
    this.ran = true;
    if (this.inside || !this.pending) { draw(); return; }
    this.inside = true;
    this.began ||= performance.now();
    const side = this.side, ctx = this.w.ctx, pace = this.pace(ctx.renderer), paced = !!pace?.pacing;
    const backs: (() => void)[] = [], shown: { e: Entry; drew: boolean; asked: boolean }[] = [];
    try {
      this.upload();
      let once = false;
      for (const e of this.waiting(side)) {
        const m = e.mesh;
        if (!this.attached(m)) { e.tries[side]++; continue; }
        const before = !!pace?.pacing && pace.drew(m);
        if (before && e.done.size === 0 && !idle(m)) { e.done.add(side); continue; }
        if (before && e.done.size > 0) { if (once) continue; once = true; }
        const rec = { e, drew: false, asked: false };
        if (idle(m)) {
          try { backs.push(showBlank(m, e.layer?.blank ? (x) => e.layer!.blank!(x) : undefined)); } catch (err) {
            e.tries[side] = PATIENCE;
            console.warn('[fire] could not warm', m.name, err);
            continue;
          }
        }
        backs.push(this.watch(m, rec));
        shown.push(rec);
      }
      this.lamp.around(this.w, draw, () => this.skipped() && !shown.some((x) => x.asked));
    } finally {
      for (let i = backs.length - 1; i >= 0; i--) backs[i]();
      this.inside = false;
    }
    if (shown.length && !shown.some((x) => x.asked) && this.skipped()) return;
    this.stats.draws++;
    const now = this.side;
    for (const { e, drew, asked } of shown) {
      const m = e.mesh, ready = !pace || (pace.pacing && pace.drew(m));
      const known = !asked && ready && e.done.size === 0 && (!pace || paced) && this.built(m);
      if (ready && (drew || known)) e.done.add(now);
      else { e.tries[now]++; if (drew && pace) e.booted.add(now); }
      e.material = m.material; e.version = versionOf(m.material);
    }
    this.tell();
  }

  private skipped() { return !!(globalThis as Any).__previewCompat?.dirty; }

  private built(m: Any) {
    const r: Any = this.w.ctx.renderer, all = r?._objects?._renderObjects;
    if (!(all instanceof Set) || typeof r._pipelines?.isReady !== 'function') return true;
    for (const ro of all) if (ro.object === m && r._pipelines.isReady(ro)) return true;
    return false;
  }

  private attached(m: Any) {
    const scene = this.w.ctx.scene;
    for (let o = m.parent; o; o = o.parent) {
      if (!o.visible) return false;
      if (o === scene) return true;
    }
    return false;
  }

  private watch(m: Any, rec: { drew: boolean; asked: boolean }) {
    const before = m.onBeforeRender, after = m.onAfterRender, cam = this.w.ctx.camera;
    let calls = 0;
    const b = function (this: Any, r: Any, ...a: Any[]) { calls = r.info?.render?.drawCalls ?? 0; return before.call(this, r, ...a); };
    const f = function (this: Any, r: Any, s: Any, c: Any, ...a: Any[]) {
      if (c === cam) {
        rec.asked = true;
        if ((r.info?.render?.drawCalls ?? 0) > calls) rec.drew = true;
      }
      return after.call(this, r, s, c, ...a);
    };
    m.onBeforeRender = b; m.onAfterRender = f;
    return () => {
      if (m.onBeforeRender === b) m.onBeforeRender = before;
      if (m.onAfterRender === f) m.onAfterRender = after;
    };
  }

  private tell() {
    const side = this.side, st = this.stats, pace = this.pace(this.w.ctx.renderer);
    if (pace?.pacing) for (const e of this.entries.values()) {
      if (!e.booted.size || !pace.drew(e.mesh)) continue;
      for (const b of e.booted) e.done.add(b);
      e.booted.clear();
    }
    let ready = 0;
    st.gaveUp.length = st.warmed.length = 0;
    for (const e of this.entries.values()) {
      if (e.done.has(side)) { ready++; st.warmed.push(e.mesh.name); }
      else if (e.tries[side] >= PATIENCE) st.gaveUp.push(e.mesh.name);
    }
    st.ready = ready; st.left = this.entries.size - ready; st.lamp = this.lamp.ready; st.side = side;
    if (this.pending) { this.flushed = false; this.w.stats.warm = false; return; }
    if (!this.flushed) this.flush();
    this.w.stats.warm = this.flushed && st.left === 0;
  }

  private flush() {
    if (this.flushing) return;
    const done = () => {
      if (!this.flushing) return;
      this.flushing = false;
      if (this.pending) return;
      this.flushed = true;
      this.stats.ms = this.began ? Math.round(performance.now() - this.began) : 0;
      this.w.stats.warm = this.stats.left === 0;
    };
    this.flushing = true;
    const q = (this.w.ctx.renderer as Any)?.backend?.device?.queue;
    if (typeof q?.onSubmittedWorkDone !== 'function') { done(); return; }
    const t = setTimeout(done, FLUSH);
    const end = () => { clearTimeout(t); done(); };
    try { q.onSubmittedWorkDone().then(end, end); } catch { end(); }
  }
}
