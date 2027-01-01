import * as THREE from 'three/webgpu';
import type { Host } from '../../features.ts';
import { EVEN } from './even.ts';
import { LEAD } from './fades.ts';
import { T, Fn, If, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, exp, pow, normalize, texture, uf, u3, type N } from '../../tsl.ts';

const u4 = (x = 0, y = 0, z = 0, w = 0) => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup) as N;
const PI = Math.PI;
const EDGE = 0.07;

export function blank() {
  const t = new THREE.DataTexture(new Uint16Array(16).fill(0x3c00), 2, 2, THREE.RGBAFormat, THREE.HalfFloatType);
  t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export interface Slot {
  sky: N;
  map: N;
  shape: N;
  clear: N;
}

const makeSlot = (): Slot => ({ sky: texture(blank()), map: u4(), shape: u4(0.5, 0.5, 0, 1), clear: u4(0.4, 1, 0.5, 0.5) });

const viewRay = () => {
  const p = T.cameraProjectionMatrixInverse.mul(vec4(T.screenUV.x.mul(2).sub(1), T.screenUV.y.mul(-2).add(1), 0.5, 1));
  return normalize(T.cameraWorldMatrix.mul(vec4(normalize(p.xyz.div(p.w)), 0)).xyz);
};

function lookup(s: Slot, az: N, el: N): N {
  const near = pow(max(T.cos(az.sub(s.map.w)), 1e-4), 2).mul(s.map.z);
  const g = s.shape.x, q = mix(g, s.shape.y, near).toVar();
  const low = el.mul(q.div(g)), high = q.add(el.sub(g).mul(float(PI / 2).sub(q).div(float(PI / 2).sub(g))));
  const e = T.select(el.lessThan(g), low, high);
  return vec2(az.mul(0.5 / PI).add(0.5).add(s.map.x), e.div(PI).add(0.5).sub(s.map.y).div(float(1).sub(s.map.y)));
}

function bicubic(s: Slot, st: N): N {
  const px = s.clear.zw, pos = st.div(px).toVar(), c = T.floor(pos.sub(0.5)).add(0.5).toVar(), f = pos.sub(c).toVar();
  const w0 = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)).toVar();
  const w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1);
  const w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5));
  const w3 = f.mul(f).mul(f.mul(0.5).sub(0.5)).toVar();
  const w12 = w1.add(w2).toVar();
  const t0 = c.sub(1).mul(px).toVar(), t3 = c.add(2).mul(px).toVar(), t12 = c.add(w2.div(w12)).mul(px).toVar();
  const tap = (x: N, y: N, w: N) => s.sky.sample(vec2(x, y)).level(0).mul(w);
  const sum = tap(t12.x, t0.y, w12.x.mul(w0.y)).add(tap(t0.x, t12.y, w0.x.mul(w12.y))).add(tap(t12.x, t12.y, w12.x.mul(w12.y)))
    .add(tap(t3.x, t12.y, w3.x.mul(w12.y))).add(tap(t12.x, t3.y, w12.x.mul(w3.y)));
  const total = w12.x.mul(w0.y.add(w12.y).add(w3.y)).add(w0.x.add(w3.x).mul(w12.y));
  return max(sum.div(total), vec4(0));
}

const lumi = (c: N) => max(T.luminance(c), 1e-5);

export class Dome {
  readonly slots = [makeSlot(), makeSlot()];
  readonly show = uf(0);
  private covered = uf(0);
  private attached = false;
  readonly open = uf(1);
  readonly warm = u3(1, 1, 1);
  readonly look = u4(0.88, 1.08, 0.2, 0.78);
  readonly tone = u4(1.25, 2.4, 0.32, 1.15);
  readonly glowLit = u3(1, 1, 1);
  readonly glowShade = u3(1, 1, 1);
  readonly dusk = u4(0, 0, 1.7, 0.8);
  readonly floor = uf(0.2);
  readonly thin = uf(0);
  readonly lead = u4(-1, 0);
  readonly deck = uf(0);
  readonly wet = u4(0, 0, 1.1, 1.6);
  private sky: Host['sky'];
  private fine: boolean;

  constructor(h: Host) {
    this.sky = h.sky;
    this.fine = h.quality === 'ultra';
  }

  private evening(q: N, blue: N, air: N, la: N, d: N, toward: N): N {
    const k = this.dusk;
    const lit = smoothstep(0.8, 3.6, q).toVar();

    const back = smoothstep(0.6, 1, toward).mul(float(0.35)).mul(k.y.oneMinus()).toVar();
    const face = mix(mix(lit, smoothstep(0.5, 2.6, q), k.y), smoothstep(1.4, 4.5, q), back).toVar();
    const body = mix(mix(k.w, float(0.95), k.y), k.z, face).mul(pow(q.div(1.8).clamp(0.35, 3), mix(float(0.6), float(0.4), k.y)));
    const hue = mix(this.glowShade, this.glowLit, saturate(face.mul(1.3).add(0.08)));
    const cloud = mix(hue, air.div(la), mix(mix(mix(float(0.3), float(0.5), k.y), float(0.08), face), float(0.55), smoothstep(0.02, 0.2, d.y).oneMinus()));
    const level = mix(la, max(la, this.floor), face.mul(0.8));
    return mix(cloud.mul(level).mul(body), air.mul(mix(float(1), q, 0.4)), mix(blue, float(1), this.thin));
  }

  private deckBase(d: N, air: N): N {
    return mix(air, mix(this.sky.u.cloudAmbient, air, exp(max(d.y, 0).mul(-9)).mul(0.7)), this.deck);
  }

  private grey(s: Slot, t: N, ref: N, air: N, d: N): N {
    const l = lumi(t).toVar(), q = l.div(max(ref, 0.05)).clamp(0.3, 3).toVar();
    const u = this.sky.u, up = smoothstep(0.0, 0.2, d.y).toVar(), wet = this.wet.x;
    const reach = smoothstep(0.01, 0.12, d.y);
    const lit = u.cloudAmbient.mul(mix(float(1.35), this.wet.z, wet)).add(vec3(T.luminance(u.cloudSun)).mul(smoothstep(0.05, 0.5, u.sunDir.y).mul(0.3)));
    const base = mix(this.deckBase(d, air), mix(air, lit, this.deck), up);
    const k = s.shape.w.mul(mix(float(1), float(0.6), smoothstep(1, 1.6, q).mul(u.gloom.add(0.3).min(1))));
    const stops = T.log2(q).mul(k).toVar();
    const relief = T.log2(q).mul(s.shape.w).mul(this.wet.w).toVar();
    const soft = (x: N) => x.div(x.abs().mul(0.4).add(1));
    stops.assign(mix(soft(stops.mul(1.25)), soft(relief), wet));
    const own = mix(vec3(1), t.div(l).clamp(0.8, 1.25), up.mul(0.3));
    const cool = mix(vec3(1), vec3(0.93, 1, 1.1), wet.mul(smoothstep(0.3, -1, stops)).mul(this.wet.y.mul(0.5).add(0.5)));
    return base.mul(own).mul(cool).mul(T.exp2(stops.mul(reach)));
  }

  private carried(s: Slot, t: N, ref: N, air: N, deep: N, d: N, toward: N): N {
    const r = max(ref, 0.05).toVar(), l = lumi(t).toVar(), la = lumi(air).toVar();
    const q = l.div(r).clamp(0.25, 20).toVar(), tone = max(mix(vec3(1), air.div(la), mix(float(1), this.look.y, deep)), 0).toVar();
    const full = max(s.clear.y.mul(pow(s.clear.x.div(r), 0.45)), 0.4).toVar();
    const lit = smoothstep(0.8, 2.5, q).toVar();
    const blue = smoothstep(full.mul(0.2), full, t.b.sub(t.r).div(l)).mul(smoothstep(1.4, 3.2, q).oneMinus()).mul(mix(0.5, 1, smoothstep(0.5, 0.85, q))).toVar();
    const own = t.div(l).clamp(0.8, 1.3);
    const white = mix(mix(vec3(1), this.warm, lit.mul(0.7)), own, this.look.z);
    const p = pow(q, s.shape.w).toVar(), over = max(p.sub(1), 0).toVar(), under = min(p.sub(1), 0).toVar();
    const lifted = over.add(under.mul(EVEN.shade)).add(1).mul(mix(float(1), mix(this.look.w, this.tone.w, lit), deep));
    const open = max(over.sub(EVEN.calm), 0).mul(EVEN.wisp).add(under.mul(EVEN.dim)).add(1);
    const level = mix(lifted, open, blue).toVar();
    const shade = mix(this.tone.z, 0.05, lit).toVar();
    const hue = mix(white, tone, max(min(mix(shade, 1, blue), pow(max(level, 1), -EVEN.thin)), shade));
    const day = hue.mul(la).mul(level).mul(mix(float(1), this.look.x, deep)).toVar();
    If(this.dusk.x.greaterThan(0.001), () => { day.assign(mix(day, this.evening(q, blue, air, la, d, toward), this.dusk.x)); });
    return { col: day, clear: blue };
  }

  private photo(d: N, air: N) {
    const az = T.atan(d.z, d.x.add(1e-6)).toVar(), el = T.asin(d.y.clamp(0.004, 1)).toVar();
    const sum = vec4(0).toVar(), clear = float(0).toVar(), parts: N[] = [];
    const sun = this.sky.u.sunDir;
    const toward = saturate(T.cos(az.sub(T.atan(sun.z, sun.x.add(1e-6)))).mul(0.5).add(0.5)).toVar();
    const deep = smoothstep(0.03, 0.3, d.y).toVar();
    for (const s of this.slots) {
      const c = vec4(0).toVar();
      parts.push(c);
      If(s.shape.z.greaterThan(0.001), () => {
        const st = lookup(s, az, el).toVar();
        const px = (this.fine ? bicubic(s, st) : s.sky.sample(st).level(0)).toVar();
        If(s.clear.y.lessThan(0.01), () => { c.assign(vec4(this.grey(s, px.rgb, px.a, air, d), 0)); })
          .Else(() => { const k = this.carried(s, px.rgb, px.a, air, deep, d, toward); c.assign(vec4(k.col, k.clear)); });
        sum.addAssign(vec4(c.rgb.mul(s.shape.z), s.shape.z));
        clear.addAssign(c.a.mul(s.shape.z));
      });
    }
    If(this.lead.x.greaterThan(-0.5), () => {
      const second = this.lead.x.greaterThan(0.5), [a, b] = parts;
      const into = T.select(second, b, a).toVar(), from = T.select(second, a, b).toVar();
      const x = smoothstep(0, 1, this.lead.y.mul(1 + LEAD).sub(into.a.add(from.a.oneMinus()).mul(LEAD / 2))).toVar();
      const m = mix(from, into, x).toVar();
      sum.assign(vec4(m.rgb.mul(sum.w), sum.w)); clear.assign(m.a.mul(sum.w));
    });
    const col = sum.rgb.div(max(sum.w, 1e-4)).toVar();
    const l = lumi(col).toVar(), excess = max(l.sub(this.tone.x), 0).toVar();
    col.mulAssign(min(l, this.tone.x).add(excess.div(excess.div(this.tone.y).add(1))).div(l));
    return { col, share: saturate(sum.w).toVar(), clear: clear.div(max(sum.w, 1e-4)).toVar() };
  }

  private shade(d: N, out: N) {
    const sky = this.sky as N, u = this.sky.u;
    const air = vec3(sky.air(normalize(vec3(d.x, max(d.y, 0.001), d.z)), false)).toVar();
    const p = this.photo(d, air), tint = vec3(sky.fogTint(d)).toVar(), edge = smoothstep(0.0, EDGE, d.y).toVar();
    const col = mix(this.deckBase(d, air), p.col, edge).toVar(), behind = col.toVar(), lit = col.toVar();
    sky.celestial(d, lit);

    col.assign(mix(col, lit, mix(smoothstep(0.3, 0.8, p.clear), this.open, smoothstep(0.95, 0.97, saturate(dot(d, u.sunDir))))));
    col.addAssign(u.flash.mul(pow(saturate(dot(d, u.flashDir)), 8).mul(3).add(0.25)).mul(this.deck).mul(lumi(p.col).div(lumi(air)).clamp(0.5, 1.5)));
    const path = min(u.fogHeight, 120).div(max(d.y, 0.0).add(0.03));
    const f = saturate(exp(u.fogDensity.mul(path).mul(exp(max(T.cameraPosition.y.sub(u.fogBase), 0).div(u.fogHeight).negate())).negate()).oneMinus());
    const skyFog = mix(mix(behind, tint, 0.35), tint, smoothstep(0.001, 0.008, u.fogDensity));
    col.assign(mix(col, skyFog, f));
    col.assign(mix(col, tint, smoothstep(0, 0.012, d.y).oneMinus().mul(0.6)));
    out.assign(T.select(this.covered.greaterThan(0.5), col, mix(out, col, p.share)));
  }

  get hides() { return this.covered.value > 0.5; }
  hide(on: boolean) { this.covered.value = on && this.attached ? 1 : 0; }

  attach() {
    const mat = this.sky.mesh.material as N;
    if (!mat?.fragmentNode) return;
    const cur = mat.fragmentNode;
    mat.fragmentNode = Fn(() => {
      const d = viewRay().toVar(), out = vec3(0).toVar();
      If(this.covered.lessThan(0.5).or(d.y.lessThanEqual(0)), () => { out.assign(vec4(cur).rgb); });
      If(this.show.greaterThan(0.001).and(d.y.greaterThan(0)), () => { this.shade(d, out); });
      return vec4(out, 1);
    })();
    mat.needsUpdate = true;
    this.attached = true;
  }
}
