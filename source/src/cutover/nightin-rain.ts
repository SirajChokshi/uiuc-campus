import * as THREE from 'three/webgpu';
import { indoorView } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import type { Feature, Host } from '../modules/render/features.ts';
import rainfall from '../modules/render/features/rainfall/index.ts';
import { PRESETS } from '../modules/render/weather.ts';
import type { Any } from './api.ts';
import { Prepared } from './nightin-ahead.ts';




const FALL = 'c-r-wet-fall';
const REACH = 60, MOST = 32;
const ROW = 7;
const PATIENCE = 600, WAIT = 3000;

type Each = (x: number, y: number, z: number, range: number, r: number, g: number, b: number) => void;
const inflate = async (b: Uint8Array) => new Uint8Array(await new Response(new Blob([b as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
const lit = (c: number, s: number) => (c / 255) * (s / 16) ** 2 * 1.2;

export class BakedLamps {
  private tiles = new Map<string, Float32Array | null>();
  private size = 256;
  private M: Any = null;
  private file: Uint8Array | null = null;
  rev = 0;

  static async load(get: (p: string) => Promise<Response>): Promise<BakedLamps | null> {
    const M = await (await get('lamps.json')).json();
    if (M?.version !== 1 && !(M?.version === 2 && M.at)) return null;
    const b = new Uint8Array(await (await get(M.file ?? 'lamps.bin')).arrayBuffer()), L = new BakedLamps();
    if (M.version === 2) { L.M = M; L.file = b; L.size = M.tile ?? 256; return L; }
    const F = new Float32Array(b.buffer, 0, (b.byteLength >> 4) * 4), by = new Map<string, number[]>();
    for (let i = 0; i < F.length; i += 4) {
      const k = `${Math.floor(F[i] / L.size)}_${Math.floor(F[i + 2] / L.size)}`, o = i * 4 + 12, s = b[o + 3];
      let t = by.get(k); if (!t) by.set(k, (t = []));
      t.push(F[i], F[i + 1], F[i + 2], 22, lit(b[o], s), lit(b[o + 1], s), lit(b[o + 2], s));
    }
    for (const [k, t] of by) L.tiles.set(k, Float32Array.from(t));
    L.rev++;
    return L;
  }

  private async unpack(k: string, i: number, j: number) {
    const at = this.M.at[k];
    if (!at) return;
    this.tiles.set(k, null);
    try {
      const b = await inflate(this.file!.subarray(at[0], at[0] + at[1])), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
      const n = v.getUint16(0, true), out = new Float32Array(n * ROW);
      for (let q = 0; q < n; q++) {
        const o = 4 + q * 16, s = b[o + 9];
        out.set([i * this.size + v.getUint16(o, true) / 256, v.getInt16(o + 4, true) / 100, j * this.size + v.getUint16(o + 2, true) / 256,
          b[o + 10] || 22, lit(b[o + 6], s), lit(b[o + 7], s), lit(b[o + 8], s)], q * ROW);
      }
      this.tiles.set(k, out); this.rev++;
    } catch {   }
  }

  near(x: number, z: number, r: number, each: Each) {
    const S = this.size;
    for (let i = Math.floor((x - r) / S); i <= Math.floor((x + r) / S); i++) for (let j = Math.floor((z - r) / S); j <= Math.floor((z + r) / S); j++) {
      const k = `${i}_${j}`;
      if (this.M && !this.tiles.has(k)) { void this.unpack(k, i, j); continue; }
      const T = this.tiles.get(k);
      if (!T) continue;
      for (let q = 0; q < T.length; q += ROW) {
        const dx = T[q] - x, dz = T[q + 2] - z;
        if (dx * dx + dz * dz <= r * r) each(T[q], T[q + 1], T[q + 2], T[q + 3], T[q + 4], T[q + 5], T[q + 6]);
      }
    }
  }
}

export class IndoorRain {
  readonly stats: { frames: number; lamps: number; fine: boolean; waited: number; shader: Prepared['stats'] };
  private ctx: Ctx;
  private env: Any;
  private app: Any;
  private rain: THREE.Mesh | null = null;
  private twin: THREE.Mesh | null = null;
  private fx: Feature | null = null;
  private tried = false;
  private ahead: Prepared;
  private baked: BakedLamps | null = null;
  private asked = false;
  private near: number[] = [];
  private at = [1e9, 1e9, -1];
  private pos = Array.from({ length: MOST }, () => new THREE.Vector4());
  private col = Array.from({ length: MOST }, () => new THREE.Vector4());
  private n = 0;
  private list = { pos: this.pos, col: this.col, count: () => this.n };
  private held: Any = null;
  private shown = false;
  private look = 0;
  private since = 0;
  private hooked: unknown = null;

  constructor(ctx: Ctx, env: Any, app: Any) {
    this.ctx = ctx; this.env = env; this.app = app; this.ahead = new Prepared(ctx, env);
    this.stats = { frames: 0, lamps: 0, fine: false, waited: 0, shader: this.ahead.stats };
  }

  private fall(): Any {
    const L = this.app.envlink;
    if (!L?.active || !L.claims?.includes('env.rain') || typeof this.app.switch !== 'function') return null;
    const s = this.app.switch(FALL);
    return s?.on && s.fns?.length && this.app.switch('c-r-wet-all')?.on !== false ? s : null;
  }

  private find() {
    if (this.rain?.parent !== this.ctx.scene) this.rain = (this.ctx.scene.children.find((o) => o.name === 'env.rain') as THREE.Mesh) ?? null;
  }

  private make() {
    this.tried = true;
    const h: Host = this.env.host, spec = (this.ctx.config.params.get('fx') ?? '').split(',');
    if (!this.rain || spec.includes('none') || spec.includes('-rainfall') || !(rainfall.on ?? []).includes(h.quality)) return;
    if (this.env.fx?.names?.includes('rainfall')) return;
    const src = this.rain, twin = new THREE.Mesh(src.geometry, src.material);
    twin.name = 'nightin.rain'; twin.frustumCulled = false; twin.renderOrder = src.renderOrder; twin.visible = false;
    const scene = { getObjectByName: (n: string) => (n === 'env.rain' ? twin : this.ctx.scene.getObjectByName(n)) };
    const ctx = Object.create(this.ctx, { scene: { value: scene } });
    const shared = Object.create(h.shared, { lamps: { value: this.list } });
    const fx = rainfall.create(Object.create(h, { ctx: { value: ctx }, shared: { value: shared } }));
    if (!fx) return;
    fx.start?.();
    if (twin.geometry === src.geometry) return;
    this.ctx.scene.add(twin);
    this.twin = twin; this.fx = fx; this.stats.fine = true;
  }

  private mesh() {
    this.find();
    if (!this.rain) return null;
    if (!this.tried) this.make();
    return this.twin ?? this.rain;
  }

  private coming() {
    const m = this.env.model;
    return this.env.host.state.weather.rain > 0 || (PRESETS[m?.weather as keyof typeof PRESETS]?.rain ?? 0) > 0;
  }

  prepare(): Promise<void> | undefined {
    if (!this.ahead.usable || !this.coming()) return undefined;
    const m = this.mesh();
    if (!m) return undefined;
    if (this.twin && this.env.host.state.night > 0.15) {
      this.load();
      const e = this.ctx.camera.matrixWorld.elements;
      this.baked?.near(e[12], e[14], REACH, () => {});
    }
    return this.ahead.prepare(m);
  }

  tick(dt: number) {
    if (!this.ahead.usable) return;
    const arrive = indoorView.arrive;
    if (arrive && arrive !== this.hooked) {
      this.hooked = indoorView.arrive = () => {
        const first = arrive(), mine = () => {
          let job: Promise<void> | undefined;
          try { job = this.prepare(); } catch { return undefined; }
          return job && Promise.race([job, new Promise<void>((ok) => setTimeout(ok, PATIENCE))]);
        };
        return first ? first.then(mine, mine) : mine();
      };
    }
    if ((this.look -= dt) > 0) return;
    this.look = 0.5;
    if (!this.env.within && this.env.indoor?.ahead?.over === false) return;
    void this.prepare();
  }

  private load() {
    if (this.asked) return;
    this.asked = true;
    BakedLamps.load((p) => Promise.resolve().then(() => this.app.get(`ultra/r-wet/${p}`))).then((b) => { this.baked = b; }, () => {});
  }

  private lamps() {
    const st = this.env.host.state, level = Math.min(1, Math.max(0, st.lampLevel ?? 0));
    let n = 0;
    const put: Each = (x, y, z, range, r, g, b) => {
      if (n < MOST) { this.pos[n].set(x, y, z, range); this.col[n++].set(r, g, b, 0); }
    };
    if (st.night > 0.15) {
      const M = this.app.envlink?.lamps;
      for (let i = 0; i < (M?.count ?? 0); i++) {
        const l = M.list[i];
        if (l?.kind === 'lamp' && l.pos && l.color) put(l.pos[0], l.pos[1], l.pos[2], l.range, l.color[0] * 1.2, l.color[1] * 1.2, l.color[2] * 1.2);
      }
      this.load();
      if (this.baked && level > 0.01) {
        const e = this.ctx.camera.matrixWorld.elements, x = e[12], z = e[14];
        if (Math.hypot(x - this.at[0], z - this.at[1]) > 4 || this.at[2] !== this.baked.rev) {
          this.at[0] = x; this.at[1] = z; this.at[2] = this.baked.rev;
          const all: number[][] = [];
          this.baked.near(x, z, REACH, (...a) => all.push(a));
          all.sort((a, b) => Math.hypot(a[0] - x, a[2] - z) - Math.hypot(b[0] - x, b[2] - z));
          this.near = all.slice(0, MOST).flat();
        }
        const A = this.near;
        for (let i = 0; i < A.length; i += ROW) put(A[i], A[i + 1], A[i + 2], A[i + 3], A[i + 4] * level, A[i + 5] * level, A[i + 6] * level);
      }
    }
    this.n = this.stats.lamps = n;
  }

  get holding() { return !!this.held; }

  begin() {
    if (this.held || !(this.env.host.state.weather.rain > 0.01)) return;
    const sw = this.fall();
    if (!sw) return;
    const m = this.mesh();
    if (!m) return;
    if (this.ahead.usable) {
      void this.ahead.prepare(m);
      if (!this.ahead.ready) {
        const now = performance.now();
        this.since ||= now;
        if (now - this.since < WAIT) { this.stats.waited++; return; }
      } else this.since = 0;
    }
    if (this.twin && this.fx) {
      const g = this.twin.geometry as THREE.InstancedBufferGeometry, f = this.env.frame;
      g.instanceCount = (this.rain!.geometry as THREE.InstancedBufferGeometry).instanceCount;
      this.twin.visible = this.rain!.visible;
      if (this.twin.visible) this.lamps();
      this.fx.update?.(f.dt);
      this.fx.preRender?.(f);
    } else if (m.layers.mask === 0) { m.layers.mask = 1; this.shown = true; }
    sw.on = false;
    this.held = sw;
    this.stats.frames++;
  }

  end() {
    if (!this.held) return;
    this.held.on = true; this.held = null;
    if (this.shown) { this.rain!.layers.mask = 0; this.shown = false; }
    if (this.twin) this.twin.visible = false;
  }
}
