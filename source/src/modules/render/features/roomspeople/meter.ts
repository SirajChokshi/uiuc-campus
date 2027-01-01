import * as THREE from 'three/webgpu';
import type { Graph } from '../../features.ts';
import { T, Fn, Loop, float, vec2, vec3, vec4, mix, max, min, clamp, smoothstep, abs, texture, uv, select, uf, u3, type N } from '../../tsl.ts';
import { LOOK } from './model.ts';

const COLS = 24, ROWS = 12, TAPS = 3, SLOTS = 3;
export const u4 = (x = 0, y = 0, z = 0, w = 0): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);
const lum = (c: N): N => T.luminance(c);

function target(name: string, w: number, h: number) {
  const t = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  t.texture.name = name;
  return t;
}
function quad(name: string, node: N) {
  const m = new THREE.NodeMaterial();
  m.name = name; m.fragmentNode = node; m.depthTest = m.depthWrite = false; m.blending = THREE.NoBlending;
  return new THREE.QuadMesh(m);
}
const slot = (i: number): N => vec2((i + 0.5) / SLOTS, 0.5);

export class Surround {
  private out = target('roomspeople.surround', SLOTS, 1);
  private work = target('roomspeople.work', SLOTS, 1);
  private tiles = target('roomspeople.tiles', COLS * 2, ROWS);
  private node: N = texture(this.out.texture);
  private passes: [THREE.RenderTarget, THREE.QuadMesh][] = [];
  private state = {};
  private live = uf(0);
  private at = u3();
  private field = u3(1, 1, 1);
  private pace = u4();
  private a = u4(); private b = u4(); private c = u4();

  read(i: 0 | 1): N { return mix(vec3(1), this.node.sample(slot(i)).level(0).rgb, this.live); }
  forget() { this.live.value = 0; }

  get ready() { return this.passes.length > 0; }

  build(g: Graph) {
    const I = g.buf.indirect, A = g.buf.albedo;
    if (!I || !A || this.ready) return;
    const off = (i: number, n: number) => ((i + 0.5) / TAPS - 0.5) / n;
    const gather = quad('roomspeople.tiles', Fn(() => {
      const second = T.step(0.5, uv().x).toVar(), mid = vec2(uv().x.mul(2).sub(second), uv().y).toVar();
      const scale = float(1).div(max(lum(this.field), 0.02)).toVar(), acc = vec4(0).toVar();
      for (let j = 0; j < TAPS; j++) for (let i = 0; i < TAPS; i++) {
        const st = g.S.snap(mid.add(vec2(off(i, COLS), off(j, ROWS)))).toVar();
        const L = T.safeHalfFloat(I.sample(st).level(0)).toVar(), B = A.sample(st).level(0).toVar();
        const ok = T.step(0.25, L.a).mul(T.step(L.a, 0.75)).mul(T.step(B.a, 0.5)).mul(T.step(0.03, lum(B.rgb)));
        const d = T.length(g.S.world(g.S.at(st)).sub(this.at)).div(7).toVar();
        const w = ok.mul(float(1).div(d.mul(d).add(1)).mul(0.85).add(0.15));
        const rel = L.rgb.mul(scale).toVar();
        const held = rel.mul(min(float(1), float(3).div(max(lum(rel), 1e-3))));
        acc.addAssign(vec4(mix(held, B.rgb, second), 1).mul(w));
      }
      return acc.div(TAPS * TAPS);
    })());

    const tiles: N = texture(this.tiles.texture), past: N = texture(this.out.texture);
    const solve = quad('roomspeople.work', Fn(() => {
      const L = vec4(0).toVar(), B = vec3(0).toVar();
      Loop(COLS * ROWS, ({ i }: N) => {
        const k = float(i).toVar(), row = T.floor(k.add(0.5).div(COLS)).toVar();
        const st = vec2(k.sub(row.mul(COLS)).add(0.5).div(COLS * 2), row.add(0.5).div(ROWS)).toVar();
        L.addAssign(tiles.sample(st).level(0));
        B.addAssign(tiles.sample(st.add(vec2(0.5, 0))).level(0).rgb);
      });
      const cover = L.a.div(COLS * ROWS).toVar(), trust = smoothstep(0.03, 0.12, cover).toVar();
      const shown = L.rgb.div(max(L.a, 1e-3)).toVar(), alb = max(lum(B).div(max(L.a, 1e-3)), 0.02).toVar();
      const seen = max(lum(shown), 1e-3).toVar(), level = seen.div(alb).toVar();
      const { a, b, c } = this;
      const fix = clamp(T.log2(level).mul(a.x), a.y.negate(), a.y).toVar();
      const lean = clamp(T.log2(alb.div(a.z)).mul(a.w), b.x.negate(), c.x).toVar();
      const room = smoothstep(c.y.mul(0.5), c.y.mul(1.3), lum(this.field).mul(T.exp2(fix))).oneMinus();
      const stops = fix.add(min(lean, 0)).add(max(lean, 0).mul(room)).mul(trust).toVar();
      const gain = T.exp2(stops).toVar();

      const own = this.field.div(max(lum(this.field), 1e-4)).toVar();
      const stray = shown.div(seen).sub(1).toVar();
      const wide = max(max(abs(stray.x), abs(stray.y)), abs(stray.z));
      const around = stray.mul(min(float(1), b.w.div(max(wide, 1e-3)))).add(1).toVar();
      const tint = (share: N): N => clamp(mix(own, around, share.mul(trust)).div(max(own, 0.2)), 0.5, 2).mul(gain);

      const which = T.floor(uv().x.mul(SLOTS)).toVar();
      const goal = select(which.lessThan(0.5), tint(b.y), tint(b.z)).toVar();
      const old = past.sample(uv()).level(0).toVar();
      const kept = mix(old.rgb, goal, trust).toVar();
      const now = select(this.pace.y.greaterThan(0.5), goal, mix(old.rgb, kept, this.pace.x));
      return select(which.greaterThan(1.5), vec4(level, seen, alb, cover), vec4(now, 1));
    })());
    const copy = quad('roomspeople.copy', texture(this.work.texture, uv()));
    this.passes = [[this.tiles, gather], [this.work, solve], [this.out, copy]];
  }

  draw(r: THREE.WebGPURenderer, x: number, y: number, z: number, field: Float32Array, dt: number, snap: boolean) {
    if (!this.ready) return;
    this.at.value.set(x, y, z);
    this.field.value.set(Math.max(field[0], 1e-3), Math.max(field[1], 1e-3), Math.max(field[2], 1e-3));
    this.pace.value.set(1 - Math.exp(-Math.max(0, dt) / LOOK.settle), snap || !this.live.value ? 1 : 0, 0, 0);
    this.a.value.set(LOOK.follow, LOOK.followMost, LOOK.usual, LOOK.seat);
    this.c.value.set(LOOK.seatUp, LOOK.liftUntil, 0, 0);
    this.b.value.set(LOOK.seatDown, LOOK.tintKey, LOOK.tintFill, LOOK.tintMost);
    const R = THREE.RendererUtils as N;
    R.resetRendererState(r, this.state);
    for (const [t, q] of this.passes) { r.setRenderTarget(t); q.render(r); }
    R.restoreRendererState(r, this.state);
    this.live.value = 1;
  }

  async inspect(r: THREE.WebGPURenderer) {
    const px = (await r.readRenderTargetPixelsAsync(this.out, 0, 0, SLOTS, 1)) as Uint16Array | Float32Array;
    return Array.from(px.subarray(0, SLOTS * 4), (v) => +(px instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(v) : v).toFixed(3));
  }
}
