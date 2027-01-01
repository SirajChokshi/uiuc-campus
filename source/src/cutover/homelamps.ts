import * as THREE from 'three/webgpu';
import { homeLampMarks } from '../core/homelamps-marks.ts';
import type { Ctx } from '../core/types.ts';
import type { HomeLamps } from '../modules/render/api.ts';
import { HomeLampShape } from '../modules/render/features/homelamps/shape.ts';
import { LampPool, type Lamp } from '../modules/render/lamps.ts';
import { BIN_LIGHTS, LightBins, eachBit } from '../modules/render/light-bins.ts';
import { eased } from '../modules/render/nearfalloff.ts';
import { T, If, vec3, max, saturate, type N } from '../modules/render/tsl.ts';
import { smooth } from '../modules/render/weather.ts';
import { cut, type Any } from './api.ts';
import { crowdWithStreet } from './homelamps-crowd.ts';
import { HomeLampShadows } from './homelamps-shadows.ts';




const REACH = 110;

function table(rows: THREE.Vector4[], beside?: N): N {
  if (!beside?.isArrayBufferNode || !Array.isArray(beside.array) || beside.bufferCount) return T.uniformArray(rows, 'vec4').setGroup(T.renderGroup);
  const base = T.int(beside.array.length);
  beside.array.push(...rows);
  return { element: (i: N) => beside.element(i.add(base)) };
}

interface Held { of: Lamp; off: () => void; mine: Lamp }

export class HomeLampLight {
  readonly stats = { lamps: 0, lit: 0, casting: 0, shaded: 0 };
  readonly node: N;
  private ctx: Ctx;
  private env: Any;
  private main: Any;
  private pool: Any;
  private held: Held[] = [];
  private seen = 0;
  private rev = -1;
  private crowd: (l: Lamp) => void;
  private rows: THREE.Vector4[];
  private shape: HomeLampShape | null = null;
  private at: number;
  private spots: THREE.Vector4[];
  private bins: LightBins;
  private count: N = T.uniform(0, 'int').setGroup(T.renderGroup);
  private shadows: HomeLampShadows | null = null;
  private idle = true;
  private last = -1;
  private drew: number | undefined;
  private told = { pos: [] as THREE.Vector4[], col: [] as THREE.Vector4[], count: () => this.count.value as number };

  static attach(ctx: Ctx, env: Any): HomeLampLight | null {
    const r: Any = ctx.renderer, main = env?.host?.lamps;
    if (!env?.movers || !Array.isArray(main?.slots) || !main.slots.length || typeof main.street !== 'function') return null;
    const lights = r.lighting?.getNode?.(ctx.scene);
    if (typeof lights?.setupLightsNode !== 'function') return null;
    const L = new HomeLampLight(ctx, env, lights._dataNodes?.get('PointLight')?.decaysNode);
    const list = lights.setupLightsNode;
    lights.setupLightsNode = function (b: N) {
      const model = b.context.lightingModel;
      if (!model || (Object.hasOwn(model, 'direct') && Object.hasOwn(model, 'indirect'))) return list.call(this, b);
      return [...list.call(this, b), L.node];
    };

    const slim = env.renderSlim, paint = env.movers.paint;
    env.renderSlim = function (m: Any) {
      const cam = ctx.camera;
      cam.updateMatrixWorld();
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      L.frame(env.frameDt ?? 0, !!(env.snap || env.snapLamps || env.frame?.index === 0), true);
      return slim.call(this, m);
    };
    env.movers.paint = function (over: boolean) {
      if (env.within) L.frame(0, false, false);
      paint.call(this, over);
      L.shade();
    };
    const shared = env.host.shared;
    if (!('lamps' in shared)) Object.defineProperty(shared, 'lamps', { configurable: true, enumerable: false, get: () => (env.within ? undefined : L.told), set(v) { Object.defineProperty(shared, 'lamps', { configurable: true, enumerable: true, writable: true, value: v }); } });
    cut.notes.homelamps = L.stats;
    (globalThis as Any).__homelamps = L;
    return L;
  }

  constructor(ctx: Ctx, env: Any, beside?: N) {
    this.ctx = ctx; this.env = env; this.main = env.host.lamps;
    const n = Math.min(BIN_LIGHTS, this.main.slots.length);
    const pool = (this.pool = new LampPool(new THREE.Scene(), n, false, this.main.ground));
    this.crowd = crowdWithStreet(this.main);
    const rows = (this.rows = Array.from({ length: n }, () => new THREE.Vector4()));
    if (typeof env.openHomeLamps === 'function') this.shape = new HomeLampShape(rows);
    this.at = rows.length;
    this.spots = Array.from({ length: n }, () => new THREE.Vector4());
    rows.push(...this.spots, ...Array.from({ length: LightBins.ROWS }, () => new THREE.Vector4()));
    for (let i = 0; i < n; i++) { this.told.pos.push(new THREE.Vector4()); this.told.col.push(rows[i]); }
    const bins = (this.bins = new LightBins(rows, rows.length - LightBins.ROWS));
    const A = table(rows, beside), count = this.count, shape = this.shape, at = T.int(this.at);
    this.node = new (class extends THREE.LightingNode {
      setup(b: N) {
        const { lightingModel, reflectedLight } = b.context;
        const surf = b.context.positionView || T.positionView;
        const diff = vec3(0).toVar('homeLampDiffuse'), spec = vec3(0).toVar('homeLampSpecular');
        If(count.greaterThan(0), () => eachBit(bins.at(A, surf), (i: N) => {
          const p = A.element(i.add(at)).toVar(), v = p.xyz.sub(surf).toVar();
          shape?.pick(A, i, v);
          const d2 = T.dot(v, v).toVar();
          If(d2.lessThan(p.w.mul(p.w)), () => {
            const d = T.sqrt(d2), w = saturate(d.div(p.w).pow(4).oneMinus()), c = A.element(i).toVar();
            const att = w.mul(w).div(max(eased(d2, max(c.w.negate(), 0)), 0.6));
            lightingModel.direct({ lightDirection: v.div(max(d, 1e-3)).toVar(), lightColor: c.xyz.mul(att).toVar(), lightNode: { light: {}, shadowNode: null }, reflectedLight: { directDiffuse: diff, directSpecular: spec } }, b);
          });
        }));
        reflectedLight.directDiffuse.addAssign(diff);
        reflectedLight.directSpecular.addAssign(spec);
        return undefined as N;
      }
    })();
    this.node.countNode = count;
    shape?.wrap(this.node);
    pool.shapeHomes(() => ({ pick() {}, frame: (slots: Any, cam: THREE.Camera) => shape?.frame(slots, cam, false) }));
  }

  private gather() {
    for (; this.seen < homeLampMarks.length; this.seen++) {
      const of: Lamp | undefined = this.main.full?.get(homeLampMarks[this.seen])?.[0];
      if (!of || of.indoors) continue;
      this.crowd(of);
      const off = this.pool.add(of, of.color, 1, of.range);
      this.held.push({ of, off, mine: this.pool.full.get(off)[0] });
    }
    this.stats.lamps = this.held.length;
    const rev = this.main.rev;
    for (const h of this.held) {
      h.mine.power = h.of.power;
      if (rev === this.rev) continue;
      if (h.of.rev !== rev) { h.of.rev = rev; h.of.share = 1 - 0.45 * this.main.crowding(h.of.x, h.of.z, 35); }
      h.mine.share = h.of.share; h.mine.rev = this.pool.rev;
      h.mine.knee = this.main.kneeOf(h.of);
    }
    this.rev = rev;
  }

  private near(p: THREE.Vector3) {
    for (const { mine: l } of this.held) if (Math.abs(l.x - p.x) < REACH + l.range && Math.abs(l.z - p.z) < REACH + l.range) return true;
    return false;
  }

  frame(dt: number, snap: boolean, own: boolean) {
    const { ctx, env, pool } = this, cam = ctx.camera, now = ctx.time;
    const gap = this.last < 0 ? 0 : now - this.last;
    this.last = now;
    if (!own) { if (this.drew !== undefined && this.drew === env.frame?.index) return; dt = Math.min(0.1, Math.max(0, gap)); snap = gap > 1 || gap < 0; }
    else if (gap > 1) snap = true;
    this.drew = env.frame?.index;
    if (ctx.config.capture) snap = true;
    this.gather();
    const level = Math.min(1, Math.max(0, env.lampLevel ?? 0));
    if (level <= 0.001 || !this.near(cam.position)) {
      if (!this.idle) { pool.update(0, cam, 0, null, true); this.count.value = this.stats.lit = 0; this.idle = true; if (own) this.cast(dt, true); }
      return;
    }
    if (this.idle) snap = true;
    this.idle = false;
    pool.update(dt, cam, level, null, snap);
    const n: number = pool.count.value;
    for (let i = 0; i < n; i++) { this.spots[i].copy(pool.pos[i]); this.rows[i].copy(pool.col[i]); }
    let i = 0;
    for (const s of pool.slots) if (s.lamp) this.told.pos[i++].set(s.lamp.x, s.lamp.y, s.lamp.z, s.lamp.range);
    this.bins.fill(this.spots, n);
    this.count.value = this.stats.lit = n;
    const reg: HomeLamps | undefined = env.homeLamps ?? env.host.shared.homeLamps;
    if (this.shape && reg) {
      this.shape.list = reg.list; this.shape.rev = reg.rev;
      this.shape.fill(smooth(0.05, -0.03, env.sunDirection.y));
    }
    if (own) this.cast(dt, snap);
  }

  private cast(dt: number, snap: boolean) {
    const use = this.env.lampShadows?.use, host = this.env.host;
    if (!use) return;
    const was = host.lamps;
    host.lamps = this.pool;
    try { use.frame(dt, snap); } finally { host.lamps = was; }
  }

  shade() {
    const use = this.env.lampShadows?.use;
    this.stats.casting = use?.casting ?? 0;
    if (!this.stats.casting || !this.count.value) return;
    this.shadows ??= new HomeLampShadows(this.ctx.renderer, this.env.movers.target, use);
    this.shadows.draw(this.ctx.camera);
    this.stats.shaded++;
  }
}
