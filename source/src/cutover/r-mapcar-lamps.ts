import * as THREE from 'three/webgpu';
import { outlook } from '../core/outlook.ts';
import type { Ctx } from '../core/types.ts';
import { lampsOf as nearLamps } from '../modules/render/beamnear.ts';
import { BeamLevel, isHeadlamp, mountBeam, skewBeam } from '../modules/render/headlamps.ts';
import { LENGTH, surroundOf, type Surround } from '../modules/vehicles/beams.ts';
import { poolShare } from '../modules/vehicles/lightfade.ts';
import { BIT } from '../modules/vehicles/material.ts';
import { sideGain, sideOn, sideWiden } from '../modules/vehicles/rendering/beamside.ts';
import { easing } from '../modules/vehicles/rendering/emergency.ts';
import { lightMask } from '../modules/vehicles/view.ts';
import { strobes } from '../modules/police/r-mapcar-lamps.ts';
import { cut, type Any } from './api.ts';
import { into, uniform } from './compose-gpu.ts';
import { M_BEAM, M_POINT, M_SPOT, MoverLamps } from './r-mapcar-lamps-movers.ts';
import { BEACON, BEAM, lampsCode, OWN, ROWS, SEARCH, TAIL } from './r-mapcar-lamps-wgsl.ts';
import { BeamShade } from './steady-nnight-shade.ts';




const STRIDE = ROWS * 4, MOST = 24, NEAR = 0.1;
const HIGH = { beams: 10, tails: 6, beacons: 6, movers: 6, far: 140 };
const LOW = { beams: 5, tails: 3, beacons: 3, movers: 3, far: 80 };
const RED = [1, 0.025, 0.015], BLUE = [0.03, 0.16, 1], AMBER = [1, 0.5, 0.04], WHITE = [0.9, 0.95, 1], WARM = [1, 0.92, 0.78], STOP = [1, 0.02, 0.012];
const TAKEN = ['own', 'head', 'tail', 'emergency', 'search'];
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

interface Laid { car: Any; x: number; y: number; z: number; fx: number; fy: number; fz: number; back: number; len: number; gain: number; reach: number; dist: number; s: Float32Array; score: number }
interface Pick { v: Any; d: number; mask: number }
interface Held { fade: number; seen: number }
const byScore = (a: Laid, b: Laid) => a.score - b.score, byDist = (a: Pick, b: Pick) => a.d - b.d;

export const duskShare = (night: number) => Math.min(1, Math.max(0, (night - 0.35) / 0.45));

const v3 = () => new THREE.Vector3();

export class MapcarLamps {
  on = true;
  tune = {
    gain: 1,
    own: 1.6, beam: 4, tail: 4, beacon: 7, day: 1.2, search: 2.8,
    movers: 1, lit: 6, litDay: 1.2, litBeam: 1.6, litSearch: 2.2,
    wash: 0.75, floor: 0.04, road: 12,
    halo: 1.5,
  };
  readonly stats = { lights: 0, movers: 0, frames: 0, ms: 0, tier: 'high' };
  private ctx: Ctx; private C: Any; private E: Any; private env: Any; private dev: GPUDevice;
  private low: boolean; private lim: typeof HIGH;
  private movers: MoverLamps;
  private S = new Float32Array(MOST * STRIDE); private U = new Float32Array(28);
  private sb: GPUBuffer; private ub: GPUBuffer;
  private pipe!: GPURenderPipeline; private layout!: GPUBindGroupLayout;
  private group: GPUBindGroup | null = null; private bound: Any[] = [];
  private desc: GPURenderPassDescriptor = { label: 'mapcar.lamps', colorAttachments: [into(null!)] };
  private n = 0; private nm = 0; private box = new Float64Array(24);
  private eye = v3(); private vp = new THREE.Matrix4(); private view = new THREE.Matrix4(); private m = new THREE.Matrix4(); private shift = new THREE.Matrix4();
  private p = v3(); private fw = v3(); private up = v3(); private rt = v3(); private k4 = new THREE.Vector4();
  private level = new BeamLevel();
  private fleet: Any = null; private around: Surround;
  private laid: Laid[] = []; private order: Laid[] = []; private nLaid = 0;
  private picks: Pick[] = []; private nPicks = 0;
  private held = new Map<number, Held>(); private frame = 0; private dt = 0; private last = -1; private snap = true;
  private live = false; private dusk = 0; private idle = 0;

  constructor(ctx: Ctx, C: Any, E: Any, low: boolean) {
    this.ctx = ctx; this.C = C; this.E = E; this.env = ctx.services.env; this.dev = E.app.device;
    this.low = low; this.lim = low ? LOW : HIGH; this.stats.tier = low ? 'low' : 'high';
    this.sb = this.dev.createBuffer({ label: 'mapcar.lamps', size: this.S.byteLength, usage: 0x88 });
    this.ub = uniform(this.dev, this.U.byteLength);
    this.around = surroundOf(ctx);
    this.movers = new MoverLamps(() => ctx.services.vehicles?.current, () => this.env.night ?? 0, this.lim.movers);
  }

  async open(code = lampsCode(this.E.lighting?.gbufWGSL ?? this.C.X.GBUF_WGSL, this.low)) {
    const d = this.dev;
    const tex = (binding: number, sampleType: GPUTextureSampleType): GPUBindGroupLayoutEntry => ({ binding, visibility: 2, texture: { sampleType } });
    this.layout = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: 3, buffer: {} }, { binding: 1, visibility: 3, buffer: { type: 'read-only-storage' } }, tex(2, 'depth'), tex(3, 'unfilterable-float'), tex(4, 'unfilterable-float')] });
    const module = d.createShaderModule({ label: 'mapcar.lamps', code });
    const blend: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } };
    this.pipe = await d.createRenderPipelineAsync({ label: 'mapcar.lamps', layout: d.createPipelineLayout({ bindGroupLayouts: [this.layout] }), vertex: { module, entryPoint: 'vs' }, primitive: { topology: 'triangle-strip' }, fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend }] } });
    this.group = null;
  }

  install() {
    const O = this.env.movers.outside, C = this.C, hdr = C.hdr.bind(C);
    O.lights = this.movers.node;
    C.hdr = (h: Any) => {
      let on = false;
      try { on = this.gather(h); } catch (e) { this.fail(e); }
      hdr(h);
      if (on && this.n && C.on) this.draw(h);
    };
    cut.notes.mapcarLamps = this.stats;
  }

  private fail(e: unknown) {
    console.warn('mapcar-lamps: off', e);
    (cut.notes.errors ??= []).push(`mapcar-lamps: ${e}`);
    this.on = false; this.take(false); this.movers.begin(this.view); this.movers.end(); this.movers.beam.set(null);
  }

  private take(on: boolean) {
    const V: Any = this.ctx.services.vehicles, view = V?.view;
    if (view && this.fleet !== view) this.hook(view);
    const N = this.E.app.rNight;
    if (N) N.taken = on ? new Set(TAKEN) : null;
    this.live = on; strobes.taken = on;
    const head: THREE.SpotLight | undefined = this.fleet?.head;
    if (head && isHeadlamp(head)) { head.userData.envLamp = on; head.userData.shaped = on; }
  }

  private hook(view: Any) {
    this.fleet = view;
    const B = view.beams, G = view.glows;
    if (B) {
      const begin = B.begin.bind(B), add = B.add.bind(B), flush = B.flush.bind(B);
      B.begin = (bodies: Any, eye: Any) => { this.nLaid = 0; begin(bodies, eye); };
      B.add = (car: Any, base: THREE.Matrix4, nose: number, width: number, length: number, gain: number, dist: number) => {
        const ok = add(car, base, nose, width, length, gain, dist);
        if (ok && this.live) this.lay(car, base, nose, length, gain, dist, B.last);
        return ok;
      };
      B.flush = () => { flush(); if (this.live) B.mesh.visible = false; };
    }
    if (G) {
      const pool = G.pool.bind(G), flare = G.flare.bind(G);
      G.pool = (...a: Any[]) => { if (!this.live) pool(...a); };
      G.flare = (p: Any, q: Any, size: number, r: number, g: number, b: number) => {
        if (!this.live) return flare(p, q, size, r, g, b);
        const k = 1 + (this.tune.halo - 1) * this.dusk;
        flare(p, q, size * (1 + 0.25 * this.dusk), r * k, g * k, b * k);
      };
    }
  }

  private lay(car: Any, base: THREE.Matrix4, nose: number, len: number, gain: number, dist: number, last: Any) {
    const e = base.elements, l = Math.hypot(e[8], e[9], e[10]) || 1;
    const L = (this.laid[this.nLaid++] ??= { s: new Float32Array(8) } as Laid);
    L.car = car; L.fx = -e[8] / l; L.fy = -e[9] / l; L.fz = -e[10] / l;
    L.x = e[12] + L.fx * nose; L.y = e[13] + L.fy * nose; L.z = e[14] + L.fz * nose;
    L.back = last.back; L.len = len; L.gain = gain; L.reach = last.reach < len ? last.reach : 1e4; L.dist = dist;
    for (let i = 0; i < 2; i++) { const s = last.shades[i]; L.s[i * 4] = s.at; L.s[i * 4 + 1] = s.lo; L.s[i * 4 + 2] = s.hi; L.s[i * 4 + 3] = s.depth; }
    L.score = dist;
  }

  private ease(id: number, want = true) {
    let h = this.held.get(id);
    if (!h) { if (!want) return 0; this.held.set(id, (h = { fade: this.snap ? 1 : 0, seen: 0 })); }
    h.seen = this.frame;
    h.fade = this.snap ? +want : Math.min(1, Math.max(0, h.fade + (want ? this.dt : -this.dt) / 0.35));
    if (!want && h.fade <= 0) { this.held.delete(id); return 0; }
    return smooth(0, 1, h.fade);
  }

  tick() { if (this.live && (!this.C.on || (this.env.indoors && ++this.idle > 30))) { this.take(false); this.movers.begin(this.view); this.movers.end(); this.movers.beam.set(null); this.snap = true; } }

  private gather(h: Any): boolean {
    this.n = 0; this.nm = 0; this.idle = 0;
    const want = this.on && this.C.on;
    if (want !== this.live || !this.fleet) this.take(want);
    if (!this.live) { if (this.stats.movers || this.stats.lights) { this.movers.begin(this.view); this.movers.end(); this.movers.beam.set(null); this.stats.movers = this.stats.lights = 0; } return false; }
    const t0 = performance.now(), ctx = this.ctx, now = ctx.time, night: number = this.env.night ?? 0;
    const V: Any = ctx.services.vehicles, P: Any = ctx.services.police;
    this.dusk = smooth(0.2, 0.8, night);
    const search = P?.chopper?.craft?.light;
    const lit = !!search && search.on > 0;
    let any = night > 0.2 || lit;
    if (!any && V?.all) for (const v of V.all) if (v.siren && v.spec?.emergency) { any = true; break; }
    if (!any) {
      if (this.stats.movers || this.stats.lights || this.frame) { this.movers.begin(this.view); this.movers.end(); this.movers.beam.set(null); this.stats.movers = this.stats.lights = 0; this.held.clear(); this.frame = 0; }
      this.snap = true;
      return false;
    }
    this.dt = this.last < 0 ? 0 : Math.min(0.1, Math.max(0, now - this.last)); this.last = now;
    if (h.cut) this.snap = true;
    this.frame++;
    const f = this.E.app.frame;
    this.eye.setFromMatrixPosition(ctx.camera.matrixWorld);
    this.view.fromArray(f.view);
    this.vp.multiplyMatrices(this.m.fromArray(f.proj), this.view).multiply(this.shift.makeTranslation(this.eye.x, this.eye.y, this.eye.z));
    this.movers.begin(this.view);
    this.movers.beam.set(null);

    if (lit) this.search(P.chopper.craft, search, night);
    if (V?.all) this.cars(V, now, night);
    this.movers.end();
    this.snap = false;
    if (this.frame % 120 === 0) for (const [id, s] of this.held) if (this.frame - s.seen > 60) this.held.delete(id);
    this.stats.lights = this.n; this.stats.movers = this.nm;
    this.stats.frames++; this.stats.ms += performance.now() - t0;
    return true;
  }

  private cars(V: Any, now: number, night: number) {
    const mine = V.current ?? null, E = this.eye, lim = this.lim, dark = night > 0.2;
    const head: THREE.SpotLight | undefined = this.fleet?.head;
    if (mine && head && head.intensity > 0) this.own(mine, head, night);

    this.nPicks = 0;
    for (const v of V.all) {
      const siren = v.siren && v.spec.emergency;
      if (!siren && !(dark && v.driver !== 'none')) continue;
      if (v.sheltered || v.flooded || v.object.visible === false || (v !== mine && outlook.life !== null && !outlook.life.draws(v))) continue;
      const d = Math.hypot(v.position.x - E.x, v.position.z - E.z);
      if (d > (siren ? lim.far : 75)) continue;
      const mask = lightMask(v, now);
      if (!siren && !(mask & (BIT.tail | BIT.brake | BIT.emA | BIT.emB))) continue;
      const k = (this.picks[this.nPicks++] ??= { v, d: 0, mask: 0 });
      k.v = v; k.d = d; k.mask = mask;
    }
    this.picks.length = this.nPicks;
    this.picks.sort(byDist);
    let beacons = 0, tails = 0;
    for (const k of this.picks) {
      const v = k.v, siren = !!(v.siren && v.spec.emergency);
      if (siren || (v.model.work && dark)) this.beacon(v, k.mask, k.d, night, beacons++ < lim.beacons);
    }
    if (!dark) return;
    for (let pass = 0; pass < 2; pass++) for (const k of this.picks) {
      if (k.v.spec.two || !(k.mask & (BIT.tail | BIT.brake)) || !(k.mask & BIT.brake) !== !!pass) continue;
      if (this.tail(k.v, k.mask, k.d, night, tails < lim.tails)) tails++;
    }

    const rise = duskShare(night);
    if (rise <= 0) return;
    const order = this.order; order.length = 0;
    for (let i = 0; i < this.nLaid; i++) {
      const L = this.laid[i];
      if (L.car === mine || L.dist >= lim.far) continue;
      L.score = Math.hypot(L.x + L.fx * 8 - E.x, L.z + L.fz * 8 - E.z) * (this.held.has(L.car.id * 4) ? 0.8 : 1);
      order.push(L);
    }
    order.sort(byScore);
    let n = 0;
    for (const L of order) if (this.beam(L, rise * (1 - smooth(lim.far * 0.7, lim.far, L.dist)), n < lim.beams)) n++;
    order.length = 0;
  }


  private row(kind: number, x: number, y: number, z: number, reach: number, c: ArrayLike<number>, k: number) {
    const S = this.S, o = this.n * STRIDE;
    S.fill(0, o, o + STRIDE);
    S[o] = x - this.eye.x; S[o + 1] = y - this.eye.y; S[o + 2] = z - this.eye.z; S[o + 3] = reach;
    S[o + 4] = c[0] * k; S[o + 5] = c[1] * k; S[o + 6] = c[2] * k; S[o + 7] = kind;
    return o;
  }
  private put(o: number, r: number, a: number, b: number, c: number, d: number) { const i = o + r * 4, S = this.S; S[i] = a; S[i + 1] = b; S[i + 2] = c; S[i + 3] = d; }

  private cover(o: number, cx: number, cy: number, cz: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, ex: number, ey: number, ez: number) {
    const e = this.vp.elements, B = this.box;
    let x0 = 1, y0 = 1, x1 = -1, y1 = -1, behind = 0;
    for (let i = 0; i < 8; i++) {
      const s = i & 1 ? 1 : -1, t = i & 2 ? 1 : -1, u = i & 4 ? 1 : -1;
      const x = cx + ax * s + bx * t + ex * u, y = cy + ay * s + by * t + ey * u, z = cz + az * s + bz * t + ez * u;
      B[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; B[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; B[i * 3 + 2] = e[3] * x + e[7] * y + e[11] * z + e[15];
      if (B[i * 3 + 2] < NEAR) behind++;
    }
    if (behind === 8) return false;
    const take = (x: number, y: number, w: number) => { x /= w; y /= w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
    for (let i = 0; i < 8; i++) {
      const a = i * 3, wa = B[a + 2];
      if (wa >= NEAR) take(B[a], B[a + 1], wa);
      if (!behind) continue;
      for (let k = 1; k < 8; k <<= 1) {
        if (i & k) continue;
        const b = (i | k) * 3, wb = B[b + 2];
        if ((wa >= NEAR) === (wb >= NEAR)) continue;
        const t = (NEAR - wa) / (wb - wa);
        take(B[a] + (B[b] - B[a]) * t, B[a + 1] + (B[b + 1] - B[a + 1]) * t, NEAR);
      }
    }
    x0 = Math.max(-1, x0); y0 = Math.max(-1, y0); x1 = Math.min(1, x1); y1 = Math.min(1, y1);
    if (x0 >= x1 || y0 >= y1) return false;
    this.put(o, 4, x0, y0, x1, y1);
    this.n++;
    return true;
  }
  private along(o: number, F: THREE.Vector3, U: THREE.Vector3, a0: number, a1: number, w: number, l0: number, l1: number) {
    const S = this.S, R = this.rt.crossVectors(F, U), a = (a0 + a1) / 2, ha = (a1 - a0) / 2, l = (l0 + l1) / 2, hl = (l1 - l0) / 2;
    return this.cover(o, S[o] + F.x * a + U.x * l, S[o + 1] + F.y * a + U.y * l, S[o + 2] + F.z * a + U.z * l, F.x * ha, F.y * ha, F.z * ha, R.x * w, R.y * w, R.z * w, U.x * hl, U.y * hl, U.z * hl);
  }

  private mover(kind: number, x: number, y: number, z: number, reach: number, c: ArrayLike<number>, k: number, dx: number, dy: number, dz: number, w: number) {
    if (this.movers.full || k <= 0.001) return;
    k *= this.tune.movers;
    this.movers.add(kind, x, y, z, reach, c[0] * k, c[1] * k, c[2] * k, dx, dy, dz, w); this.nm++;
  }

  private col = [0, 0, 0];
  private own(car: Any, H: THREE.SpotLight, night: number) {
    this.movers.beam.set(H);
    const at = this.p.copy(H.position), F = this.fw.subVectors(H.target.position, at), U = this.up;
    if (F.lengthSq() < 1e-6) return;
    F.normalize();
    car.object.updateWorldMatrix(true, false);
    if (!mountBeam(car, at, F, U)) return;
    const level = this.level.of(car, H, night);
    if (level <= 0.001) return;
    const two = car.kind === 'bike' || car.kind === 'scooter';
    nearLamps(car.size, two, this.k4);
    if (H.userData.aim) skewBeam(car, H.userData.aim, at, F, U);
    this.col[0] = H.color.r; this.col[1] = H.color.g; this.col[2] = H.color.b;
    const o = this.row(OWN, at.x, at.y, at.z, 75, this.col, level * this.tune.own);
    const fl = Math.hypot(F.x, F.z) || 1, fx = F.x / fl, fz = F.z / fl;
    this.put(o, 2, F.x, F.y, F.z, 0); this.put(o, 3, U.x, U.y, U.z, 0); this.put(o, 5, this.k4.x, this.k4.y, 0, 0);
    this.shade(o, car, at.x + fx, at.y - 1.7, at.z + fz, fx, fz);
    this.along(o, F, U, 0.5, 72, 36, -16, 14);
  }

  private found: { at: number; lo: number; hi: number; depth: number }[] = [];
  private steady: BeamShade | null = null;
  private shade(o: number, car: Any, x: number, y: number, z: number, fx: number, fz: number) {
    if ((this.steady ??= new BeamShade(this.E.app)).on) return this.steady.cast(this.S, o, (this.ctx.services.vehicles as Any).all, car, this.low ? undefined : this.around.people, x, y, z, fx, fz, this.ctx.time, this.snap);
    const S = this.S, out = this.found, rx = -fz, rz = fx, back = 4;
    let n = 0;
    const add = (at: number, lo: number, hi: number, depth: number) => { const s = (out[n++] ??= { at: 0, lo: 0, hi: 0, depth: 0 }); s.at = at; s.lo = lo; s.hi = hi; s.depth = depth; };
    for (const b of (this.ctx.services.vehicles as Any).all) {
      if (b === car || b.sheltered || b.size.z < 2.5) continue;
      const dx = b.position.x - x, dz = b.position.z - z, al = dx * fx + dz * fz, hl = b.size.z / 2, hw = b.size.x / 2;
      if (al < 0 || al > 45 || Math.abs(b.position.y - y) > 3) continue;
      const ac = dx * rx + dz * rz;
      if (Math.abs(ac) > hl + (al + back) * 0.6) continue;
      const ox = -Math.sin(b.yaw), oz = -Math.cos(b.yaw), ua = ox * fx + oz * fz, uc = ox * rx + oz * rz;
      let at = Infinity, lo = Infinity, hi = -Infinity;
      for (let i = 0; i < 4; i++) {
        const p = i & 1 ? hl : -hl, q = i & 2 ? hw : -hw, a = al + ua * p - uc * q, c = ac + uc * p + ua * q, k = c / (Math.max(a, 0) + back);
        at = Math.min(at, a); lo = Math.min(lo, k); hi = Math.max(hi, k);
      }
      add(Math.max(0, at) + 0.8, lo, hi, 0.85);
    }
    if (!this.low) for (const p of this.around.people?.(x + fx * 15, z + fz * 15, 16) ?? []) {
      const dx = p.position.x - x, dz = p.position.z - z, al = dx * fx + dz * fz;
      if (al < 1 || al > 30 || Math.abs(p.position.y - y) > 2.5) continue;
      const k = (dx * rx + dz * rz) / (al + back), w = 0.3 / (al + back) + 0.02;
      if (Math.abs(k) < 0.6) add(al + 0.2, k - w, k + w, 0.55);
    }
    for (let i = 0; i < 2; i++) {
      let best = -1, rank = Infinity;
      for (let j = 0; j < n; j++) { const s = out[j], r = s.at + (s.depth < 0.8 ? 40 : 0); if (s.depth && r < rank) { rank = r; best = j; } }
      const j = o + 24 + i * 4;
      if (best < 0) { S[j] = 1e4; S[j + 3] = 0; continue; }
      const s = out[best]; S[j] = s.at; S[j + 1] = s.lo; S[j + 2] = s.hi; S[j + 3] = s.depth; s.depth = 0;
    }
  }

  private beam(L: Laid, fade: number, want: boolean) {
    if (this.n >= MOST) return false;
    const F = this.fw.set(L.fx, L.fy, L.fz), U = this.up.set(0, 1, 0).addScaledVector(F, -F.y).normalize();
    const id = L.car.id * 4, end = Math.min(L.len, L.reach + 3);
    const o = this.row(BEAM, L.x, L.y, L.z, L.len + 6, WARM, 1);
    this.put(o, 2, F.x, F.y, F.z, L.reach); this.put(o, 3, U.x, U.y, U.z, 0);
    this.S.set(L.s, o + 24);
    const seen = sideOn(this.eye, L.x, L.y, L.z, L.fx, L.fz, L.len), more = sideWiden(seen, L.len);
    const wide = (end + L.back) * 0.34 + more;
    if (!this.along(o, F, U, -0.5, end, wide, -1.5, 3)) return false;
    const e = this.ease(id, want);
    if (e <= 0) { this.n--; return false; }
    const k = L.gain * fade * e;
    this.put(o, 5, L.back, L.len, k * sideGain(seen) * this.tune.beam * (L.len < LENGTH ? 0.8 : 1), more);
    if (L.dist < 50) this.mover(M_BEAM, L.x, L.y + 0.8, L.z, Math.min(L.len, L.reach + 2), WARM, this.tune.litBeam * k, F.x, F.y, F.z, L.back * 0.6);
    return want;
  }

  private frameOf(v: Any, rear: boolean) {
    v.object.updateMatrix();
    const m = this.m.copy(v.object.matrix);
    if (rear && v.trailer) m.multiply(v.trailer.matrix(this.shift));
    return m;
  }

  private tail(v: Any, mask: number, d: number, night: number, want: boolean) {
    const share = poolShare(night, d);
    if (share <= 0 || this.n >= MOST) return false;
    const dents = this.fleet?.dents?.get(v), works = dents ? dents.share(false) : 1;
    if (!works) return false;
    const M = v.model, m = this.frameOf(v, true), e = m.elements, brake = !!(mask & BIT.brake);
    const F = this.fw.set(e[8], e[9], e[10]).normalize(), U = this.up.set(e[4], e[5], e[6]).normalize();
    const p = this.p.set(0, 0, M.tail[2]).applyMatrix4(m);
    const o = this.row(TAIL, p.x, p.y, p.z, 5, STOP, 1);
    this.put(o, 2, F.x, F.y, F.z, 0); this.put(o, 3, U.x, U.y, U.z, 0);
    const w = v.spec.w * 0.5 + 1.0, l = brake ? 2.0 : 1.6;
    this.put(o, 5, w, l, 0, 0);
    if (!this.along(o, F, U, -0.8, l * 1.5, w, -1.6, 1.6)) return false;
    const k = this.ease(v.id * 4 + 1, want) * this.tune.tail * night * share * works * (brake ? 1 : 0.22);
    if (k <= 0) { this.n--; return false; }
    for (let i = 0; i < 3; i++) this.S[o + 4 + i] *= k;
    return want;
  }

  private beacon(v: Any, mask: number, d: number, night: number, want: boolean) {
    const fade = (1 - smooth(this.lim.far * 0.7, this.lim.far, d)) * this.ease(v.id * 4 + 2, want);
    if (!(mask & (BIT.emA | BIT.emB)) || this.n >= MOST || fade <= 0) return;
    const M = v.model, work = M.work, left = !!(mask & BIT.emA), side = left ? -1 : 1;
    const c = work ? (work.color === 'white' ? WHITE : AMBER) : !left && v.kind === 'police' ? BLUE : RED;
    const m = this.frameOf(v, false), e = m.elements;
    const R = this.fw.set(e[0] * side, 0, e[2] * side).normalize();
    const high = Math.max(1.2, M.beacon?.[1] ?? v.size.y);
    const z = (M.beacon?.[2] ?? 0) * (v.size.z > 6 ? 0.5 : 1);
    const p = this.p.set(side * 0.6, Math.min(high, 2.6) + 0.4, z).applyMatrix4(m);
    const big = Math.min(1.3, Math.max(1, v.size.z / 5)), reach = (work ? 9 : 14) * big, half = (work ? 2.2 : 3.2) * big;
    const T = this.tune, k = (work ? 0.3 * night : 1) * fade;
    const dark = smooth(0.1, 0.8, night), gain = (T.day + (T.beacon - T.day) * dark) * (work ? 1 : (0.1 + night * (0.3 - 0.2 * easing(night))) / (0.1 + night * 0.3));
    const o = this.row(BEACON, p.x, p.y, p.z, reach, c, (gain * k) / big);
    this.put(o, 2, R.x, 0, R.z, 0); this.put(o, 5, Math.min(high, 2.6) + 0.4, half * 1.2, 2.2 * big, 0);
    const S = this.S;
    this.cover(o, S[o], S[o + 1] + 1, S[o + 2], reach, 0, 0, 0, 7, 0, 0, 0, reach);
    const off = v.size.x * 0.5 + 0.8, own = 1 / (big * big * big);
    if (d < 60) this.mover(M_POINT, p.x + R.x * off, p.y, p.z + R.z * off, reach, c, (T.litDay + (T.lit - T.litDay) * dark) * k * own, R.x, 0, R.z, half * 1.3);
  }

  private search(craft: Any, L: Any, night: number) {
    const a = craft.lamp ?? L.beam?.position, b = L.end;
    if (!a || !b) return;
    const F = this.fw.subVectors(b, a), len = F.length();
    if (len < 2) return;
    F.divideScalar(len);
    const cutAt = L.cut ?? 1, r = 5 * cutAt * 1.05, cone = Math.cos(Math.atan(r / len));
    const k = L.on * (0.35 + 0.65 * smooth(0.1, 0.8, night));
    const o = this.row(SEARCH, a.x, a.y, a.z, len + 14, WHITE, this.tune.search * k);
    this.put(o, 2, F.x, F.y, F.z, cone); this.put(o, 5, len, 0, 0, 0);
    const U = this.up.set(0, 1, 0);
    if (Math.abs(F.y) > 0.95) U.set(1, 0, 0);
    U.addScaledVector(F, -U.dot(F)).normalize();
    const w = r * 1.3 + 1;
    this.along(o, F, U, Math.max(0, len - 25), len + 14, w, -w, w);
    this.mover(M_SPOT, a.x, a.y, a.z, len + 14, WHITE, this.tune.litSearch * k, F.x, F.y, F.z, cone);
  }

  private draw(h: Any) {
    const U = this.U, T = this.tune, night: number = this.env.night ?? 0, N = this.E.app.rNight;
    this.m.copy(this.vp).invert().toArray(U, 0);
    U[16] = h.width; U[17] = h.height; U[18] = 1 / h.width; U[19] = 1 / h.height;
    U[20] = T.gain * this.C.light.gain; U[21] = night; U[22] = 0.6 * smooth(0.3, 1, night); U[23] = T.road;
    U[24] = N?.on ? 1 : 0; U[25] = T.floor; U[26] = T.wash; U[27] = 0;
    const Q = this.dev.queue;
    Q.writeBuffer(this.ub, 0, U); Q.writeBuffer(this.sb, 0, this.S, 0, this.n * STRIDE);
    const g0 = h.gbuf[0], g1 = h.gbuf[1], B = this.bound;
    if (!this.group || B[0] !== h.depth || B[1] !== g0 || B[2] !== g1) {
      this.bound = [h.depth, g0, g1];
      this.group = this.dev.createBindGroup({ layout: this.layout, entries: [{ buffer: this.ub }, { buffer: this.sb }, h.depth, g0, g1].map((resource, binding) => ({ binding, resource })) });
    }
    (this.desc.colorAttachments as GPURenderPassColorAttachment[])[0].view = h.color;
    const e: GPURenderPassEncoder = h.enc.beginRenderPass(this.desc);
    e.setPipeline(this.pipe); e.setBindGroup(0, this.group); e.draw(4, this.n); e.end();
  }
}

export async function mapcarLamps(ctx: Ctx) {
  const C: Any = (globalThis as Any).__compose, E: Any = cut.engine, q = ctx.config.params;
  if (!C?.hdr || !E?.app?.shade?.slots?.[1] || q.get('mapcar-lamps') === '0') return null;
  if (E.app.rNight && !E.app.rNight.takes) return null;
  const eng = new URLSearchParams(q.get('eng') ?? '');
  const low = (q.get('tier.mapcar-lamps') ?? q.get('mapcar-lamps') ?? q.get('tier') ?? eng.get('tier')) === 'low';
  try {
    const L = new MapcarLamps(ctx, C, E, low);
    await L.open();
    L.install();
    (globalThis as Any).__mapcarLamps = L;
    return L;
  } catch (e) { console.warn('mapcar-lamps: left to r-night', e); return null; }
}
