import * as THREE from 'three/webgpu';
import { FINISHES } from '../../../core/building-garden.ts';
import { HOOKS, T, type GroundShading, type N } from '../realism/ground-shader.ts';
import { FINISH_AT, FINISH_BAND } from './finish.ts';

const { If, float, vec2, vec3, mix, max, min, abs, fract, floor, step, smoothstep, saturate, length, dot, sign, mod, texture, clamp } = T;
const COUNT = Object.keys(FINISHES).length;
const rgb = (hex: number): N => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };
const h2 = (p: N): N => { const a = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973))); const b = a.add(dot(a, a.yzx.add(33.33))); return fract(b.xx.add(b.yz).mul(b.zy)); };
const pick3 = (t: N, a: N, b: N, c: N): N => mix(mix(a, b, saturate(t.mul(2))), c, saturate(t.mul(2).sub(1)));

function cells(p: N, jitter: number) {
  const i = floor(p).toVar(), f = fract(p).toVar();
  const d1 = float(8).toVar(), d2 = float(8).toVar(), off = vec2(0).toVar(), id = vec2(0).toVar();
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    const c = vec2(x, y), h = h2(i.add(c).add(512)).toVar(), o = c.add(h.sub(0.5).mul(jitter)).add(0.5).sub(f).toVar(), d = length(o).toVar();
    If(d.lessThan(d1), () => { d2.assign(d1); d1.assign(d); off.assign(o); id.assign(h); }).ElseIf(d.lessThan(d2), () => { d2.assign(d); });
  }
  return { d1, d2, off, id };
}

function finishShading(s: GroundShading) {
  const { color, roughness, ao, bump, height } = s;
  If(s.uv.x.lessThan(FINISH_AT).and(s.uv.x.greaterThan(FINISH_AT - COUNT * FINISH_BAND)), () => {
    const k = floor(float(FINISH_AT).sub(s.uv.x).div(FINISH_BAND)).toVar();
    const uv = vec2(s.uv.x.sub(float(FINISH_AT).sub(k.add(0.5).mul(FINISH_BAND))), s.uv.y.sub(256)).toVar();
    const px = max(length(abs(s.dx).add(abs(s.dy))).mul(0.7), 4e-4).toVar();
    const nz = (sc: number): N => texture(s.noise, uv.mul(sc)).grad(s.dx.mul(sc), s.dy.mul(sc)).toVar();
    const grit = nz(1.7), mottle = nz(0.31);
    const grain = clamp(height.sub(0.5).mul(0.8).add(1), 0.75, 1.25).toVar();
    const broad = s.mid.r.mul(0.14).add(0.93).mul(s.fine.g.mul(0.12).add(0.94)).toVar();

    const stones = (size: number, round: number, a: number, b: number, c: number, gap: number, rough: number) => {
      const mean = rgb(a).add(rgb(b)).add(rgb(c)).div(3).mul(0.82).toVar();
      const seen = smoothstep(size * 0.6, size * 0.2, px).toVar();
      const out = mean.mul(grain).mul(mottle.r.mul(0.2).add(0.9)).toVar();
      If(seen.greaterThan(0.01), () => {
        const q = uv.div(size).toVar(), i = floor(q).toVar(), f = fract(q).toVar();
        const top = float(0).toVar(), off = vec2(0).toVar(), id = vec2(0).toVar();
        for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
          const c0 = vec2(x, y), h = h2(i.add(c0).add(512)).toVar(), o = f.sub(c0.add(h.sub(0.5).mul(0.8)).add(0.5)).toVar();
          const an = h.x.mul(40), ax = vec2(T.cos(an), T.sin(an)).toVar(), r = fract(h.y.mul(13.1)).mul(0.4).add(0.5).toVar();
          const e = vec2(dot(o, ax), dot(o, vec2(ax.y.negate(), ax.x)).mul(fract(h.x.mul(5.3)).mul(0.5).add(1.1))).div(r).toVar();
          const d = mix(max(abs(e.x), abs(e.y)).mul(0.6).add(length(e).mul(0.5)), length(e), round);
          const z = saturate(float(1).sub(d.mul(d))).mul(h.y.mul(0.5).add(0.6)).toVar();
          If(z.greaterThan(top), () => { top.assign(z); off.assign(o.div(r)); id.assign(h); });
        }
        const body = smoothstep(0, 0.35, top).toVar();
        const tone = pick3(fract(id.x.mul(7.7)), rgb(a), rgb(b), rgb(c)).mul(fract(id.y.mul(3.9)).mul(0.5).add(0.75)).mul(grit.a.mul(0.3).add(0.85)).mul(grain.sub(1).mul(0.7).add(1)).mul(body.mul(0.35).add(0.7));
        out.assign(mix(out, mix(rgb(gap), tone, smoothstep(0.0, 0.12, top)), seen));
        bump.assign(mix(bump, off.mul(0.6 + round * 0.8).add(bump.mul(0.5)), seen));
        ao.assign(mix(ao, body.mul(0.35).add(0.65), seen));
        height.assign(mix(height, saturate(top), seen));
      });
      color.assign(out.mul(broad));
      roughness.assign(rough);
    };

    const unit = (e: N, side: N, id: N, tone: N, mean: N, joint: number, gap: number | N, size: number, rough = 0.85) => {
      const d = min(e.x, e.y).toVar(), w = max(float(joint), px.mul(0.5));
      const line = saturate(w.add(px.mul(0.5)).sub(d).div(px)).mul(float(joint).div(w)).toVar();
      const seen = smoothstep(size * 0.8, size * 0.3, px).toVar();
      const face = tone.mul(grain.sub(1).mul(0.6).add(1)).mul(grit.a.mul(0.16).add(0.92)).mul(smoothstep(0, size * 0.12 + 0.01, d).mul(0.15).add(0.85));
      color.assign(mix(mean, mix(face, typeof gap === 'number' ? rgb(gap) : gap, line.mul(0.9)), seen).mul(broad));
      const lip = vec2(smoothstep(joint + 0.012, joint, e.x), smoothstep(joint + 0.012, joint, e.y)).mul(side).mul(0.6);
      bump.assign(bump.mul(0.5).add(lip.add(id.sub(0.5).mul(0.06)).mul(seen)));
      ao.assign(float(1).sub(line.mul(seen).mul(0.5)));
      roughness.assign(rough);
    };
    const rect = (f: N, w: N | number, h: N | number): [N, N] => { const c = f.sub(0.5); return [float(0.5).sub(abs(c)).mul(vec2(w, h)).toVar(), sign(c).toVar()]; };

    If(k.lessThan(0.5), () => stones(0.02, 0.2, 0xc4bdae, 0xaaa294, 0xd0cabc, 0x8a8376, 0.95))
      .ElseIf(k.lessThan(1.5), () => stones(0.05, 1, 0xb8ab98, 0x86827c, 0x9a7460, 0x4e463e, 0.75))
      .ElseIf(k.lessThan(2.5), () => stones(0.03, 0.4, 0x55565a, 0x686664, 0x48494c, 0x2c2c2e, 0.85))
      .ElseIf(k.lessThan(3.5).or(k.greaterThan(10.5)), () => {
        const grey = step(10.5, k).toVar();
        const q = vec2(uv.x.add(uv.y), uv.y.sub(uv.x)).mul(0.7071 / 0.1).toVar(), c = floor(q).toVar(), f = fract(q).toVar();
        const m = mod(c.x.add(c.y).add(4096), 4).toVar(), flat = step(m, 1.5);
        const along = mix(vec2(f.x, f.y.add(m.sub(2)).mul(0.5)), vec2(f.x.add(m).mul(0.5), f.y), flat);
        const start = mix(c.sub(vec2(0, m.sub(2))), c.sub(vec2(m, 0)), flat);
        const id = h2(start.add(4096)).toVar(), [e, side] = rect(along, mix(0.1, 0.2, flat), mix(0.2, 0.1, flat));
        const tone = mix(pick3(id.x, rgb(0x7c3e2e), rgb(0x96503a), rgb(0x6a3a30)), pick3(id.x, rgb(0x7e7c78), rgb(0x96938c), rgb(0x6c6b6a)), grey);
        unit(e, side, id, tone.mul(id.y.mul(0.25).add(0.88)), mix(rgb(0x84503e), rgb(0x827f7a), grey), 0.004, mix(rgb(0x8a8070), rgb(0x4a4844), grey), 0.1);
      })
      .ElseIf(k.lessThan(4.5), () => {
        const q = uv.div(0.2).toVar(), c = floor(q).toVar(), f = fract(q).toVar(), turn = mod(c.x.add(c.y).add(4096), 2).toVar();
        const g = mix(f, f.yx, turn).toVar(), half = floor(g.y.mul(2)).toVar();
        const id = h2(c.mul(2).add(vec2(half, turn)).add(4096)).toVar(), [e0, s0] = rect(vec2(g.x, fract(g.y.mul(2))), 0.2, 0.1);
        const tone = mix(mix(rgb(0x9c8468), rgb(0x8e6c5c), step(0.5, id.x)), rgb(0x6a625c), step(0.85, id.x)).mul(id.y.mul(0.16).add(0.92));
        unit(mix(e0, e0.yx, turn), mix(s0, s0.yx, turn), id, tone, rgb(0x8e7866), 0.004, 0x6a6258, 0.1);
      })
      .ElseIf(k.lessThan(5.5), () => {
        const row = floor(uv.y.div(0.15)).toVar(), q = vec2(uv.x.div(0.3).add(mod(row.add(4096), 2).mul(0.5)), uv.y.div(0.15)).toVar();
        const id = h2(floor(q).add(4096)).toVar(), [e, side] = rect(fract(q), 0.3, 0.15);
        unit(e, side, id, pick3(id.x, rgb(0x7e7c78), rgb(0x96938c), rgb(0x6c6b6a)), rgb(0x827f7a), 0.004, 0x4a4844, 0.15);
      })
      .ElseIf(k.lessThan(6.5), () => {
        const size = 0.5, C = cells(uv.div(size).add(mottle.rg.sub(0.5).mul(0.25)), 0.9), d = C.d2.sub(C.d1).mul(size * 0.5).toVar();
        const seen = smoothstep(0.3, 0.1, px).toVar(), w = max(float(0.009), px.mul(0.5));
        const line = saturate(w.add(px.mul(0.5)).sub(d).div(px)).mul(float(0.009).div(w)).toVar();
        const tone = pick3(C.id.x, rgb(0x6e7478), rgb(0x8a8478), rgb(0x7a6e66)).mul(C.id.y.mul(0.2).add(0.9)).mul(mottle.g.mul(0.25).add(0.88)).mul(grain);
        color.assign(mix(rgb(0x74746e), mix(tone, rgb(0x55524a), line), seen).mul(broad));
        bump.assign(bump.mul(0.6).add(C.off.negate().mul(smoothstep(0.04, 0.01, d).mul(0.8))).add(C.id.sub(0.5).mul(0.08)));
        ao.assign(float(1).sub(line.mul(0.4))); roughness.assign(0.8);
      })
      .ElseIf(k.lessThan(7.5), () => {
        const q = uv.div(2.4).toVar(), id = h2(floor(q).add(4096)).toVar(), [e, side] = rect(fract(q), 2.4, 2.4);
        unit(e, side, id, rgb(0xa8a49a).mul(id.x.mul(0.12).add(0.94)).mul(mottle.r.mul(0.1).add(0.95)), rgb(0xa6a298), 0.006, 0x4a4640, 2.4);
      })
      .ElseIf(k.lessThan(8.5), () => {
        const q = vec2(uv.x.div(1.2), uv.y.div(2.4)).toVar(), c = floor(q).toVar(), id = h2(c.add(4096)).toVar(), [e, side] = rect(fract(q), 1.2, 2.4);
        unit(e, side, id, mix(rgb(0xa89478), rgb(0x5c5a58), mod(c.x.add(4096), 2)).mul(id.x.mul(0.08).add(0.96)).mul(mottle.r.mul(0.12).add(0.94)), rgb(0x857a6a), 0.006, 0x3a3632, 1.2);
      }).ElseIf(k.greaterThan(9.5), () => stones(0.032, 0.35, 0xc2b9a8, 0xa39c90, 0xb5a690, 0x6e675c, 0.92)).Else(() => {
        const q = uv.div(3).toVar(), id = h2(floor(q).add(4096)).toVar(), [e] = rect(fract(q), 3, 3), d = min(e.x, e.y).toVar();
        const sc = vec2(0.06, 2.5), streak = texture(s.noise, uv.add(id).mul(sc)).grad(s.dx.mul(sc), s.dy.mul(sc)).a;
        const w = max(float(0.0025), px.mul(0.5)), line = saturate(w.add(px.mul(0.5)).sub(d).div(px)).mul(float(0.0025).div(w)).toVar();
        const face = rgb(0xa6a39b).mul(id.x.mul(0.05).add(0.975)).mul(streak.mul(0.14).add(0.93)).mul(mottle.r.mul(0.06).add(0.97)).mul(grain.sub(1).mul(0.15).add(1));
        color.assign(mix(face, rgb(0x55524c), line.mul(0.8)).mul(broad.sub(1).mul(0.5).add(1)));
        bump.assign(vec2(0, streak.sub(0.5).mul(0.15)));
        ao.assign(float(1).sub(line.mul(0.3))); roughness.assign(0.85); height.assign(0.5);
      });
  });
}

export function withFinishes<G extends { input: { cover?: readonly { finish?: string }[] } }>(M: G) {
  if (M.input.cover?.some((c) => c.finish) && !HOOKS.includes(finishShading)) HOOKS.push(finishShading);
}
