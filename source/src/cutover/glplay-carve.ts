
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Any } from './api.ts';
import { PASS, type GlCore, type GlDraw, type N } from './gl-api.ts';
import type { Volume } from './inlight-volume.ts';

const T: N = TSL;
const SIDE = 512;

function grid(n: number) {
  const t = new THREE.DataTexture(new Float32Array(n * n * 4), n, n, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

export class Carve {
  private gl: GlCore;
  private tex = grid(SIDE);
  private at: N = T.uniform(new THREE.Vector4(0, 0, 1, 0)).setGroup(T.renderGroup);
  private size: N = T.uniform(new THREE.Vector4(0, 0, 0, 0)).setGroup(T.renderGroup);
  private keep: N;
  private held = new Map<Any, N>();
  on = false;

  constructor(gl: GlCore) {
    this.gl = gl;
    const cell = (p: N) => {
      const g = T.floor(p.xz.sub(this.at.xy).mul(this.at.z));
      const inside = g.x.greaterThanEqual(0).and(g.y.greaterThanEqual(0)).and(g.x.lessThan(this.size.x)).and(g.y.lessThan(this.size.y));
      return { inside, v: T.textureLoad(this.tex, T.ivec2(T.clamp(g, T.vec2(0), T.vec2(SIDE - 1)))) };
    };
    this.keep = T.Fn(() => {
      const p = T.positionWorld, { inside, v } = cell(p);
      return inside.and(v.z.greaterThan(0)).and(p.y.greaterThanEqual(v.x)).and(p.y.lessThanEqual(v.y)).not();
    })();
    const make = gl.material;
    gl.material = (d: GlDraw) => { const m = make(d); if (this.on) this.dress(m, d); return m; };
  }

  private dress(m: Any, d: GlDraw) {
    if (!m?.isNodeMaterial || d.pass >= PASS.shadow || this.held.has(m)) return;
    this.held.set(m, m.maskNode ?? null);
    const both = (a: N, b: N) => (a ? T.bool(a).and(b) : b);
    m.maskNode = both(m.maskNode, this.keep);
    m.needsUpdate = true;
  }

  private each(f: (m: Any, d: GlDraw) => void) {
    this.gl.root.traverse((o: Any) => { if (o.isMesh && o.userData.glDraw && o.material) f(o.material, o.userData.glDraw); });
  }

  set(V: Volume | null) {
    this.gl.carve(V);
    if (!V) {
      if (!this.on) return;
      this.on = false;
      for (const [m, h] of this.held) { m.maskNode = h; m.needsUpdate = true; }
      this.held.clear();
      return;
    }
    const w = Math.min(V.w, SIDE), h = Math.min(V.h, SIDE), out = this.tex.image.data as Float32Array;
    for (let j = 0; j < h; j++) out.set(V.data.subarray(j * V.w * 4, (j * V.w + w) * 4), j * SIDE * 4);
    this.tex.needsUpdate = true;
    this.at.value.set(V.x0, V.z0, 1 / V.cell, 0);
    this.size.value.set(w, h, 0, 0);
    this.on = true;
    this.refresh();
  }

  refresh() { if (this.on) this.each((m, d) => this.dress(m, d)); }

  dispose() { this.set(null); this.tex.dispose(); }
}
