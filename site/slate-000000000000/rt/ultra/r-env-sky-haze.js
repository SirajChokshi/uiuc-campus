// Warm haze in front of scenery under a low sun: sunlight scattered forward in the air near the ground, strongest
// looking toward the sun. One blended pass over the lit image, drawn only while it shows. ?renvhaze=<k> scales it.
import { smooth, lum } from './r-env-model.js';
import { solvedKey } from './r-env-low.js';

export const HAZE = {
  /** Extinction per metre at full strength, and the metres over which it sets in. */
  density: 0.0028, onset: 100,
  /** Most of a pixel the haze may take. */
  most: 0.4,
  /** Radiance of the haze away from the sun and toward it, per unit of sunlight. */
  side: 0.004, toward: 0.07,
  /** Share of the sunlight's colour kept. */
  chroma: 0.5,
  /** Scale height in metres. */
  height: 60,
};

const f = (v) => (Number.isInteger(v) ? `${v}.0` : `${v}`);
const WGSL = (COMMON) => COMMON + /* wgsl */`
struct HzU { sun: vec4f, glow: vec4f, side: vec4f };   // sun.w strength; glow.w density
@group(0) @binding(0) var<uniform> shU: ShU;
@group(0) @binding(1) var<uniform> hz: HzU;
@group(0) @binding(2) var hzZ: texture_depth_2d;
@fragment fn fs(i: FsIn) -> @location(0) vec4f {
  let z = textureLoad(hzZ, vec2i(i.pos.xy), 0);
  if (z >= 0.99999) { discard; }
  let d = shU.proj.w / (z + shU.proj.z);
  let v = vec3f((i.uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0)) / shU.proj.xy * d, -d);
  let rel = (shU.toWorld * vec4f(v, 0.0)).xyz; let dist = length(rel); let dir = rel / max(dist, 1e-3);
  let len = dist * dist / (dist + ${f(HAZE.onset)});
  let rise = max(rel.y, 0.0) / ${f(HAZE.height)};
  let path = select(len, len * (1.0 - exp(-rise)) / max(rise, 1e-3), rise > 1e-3);
  let a = min(1.0 - exp(-path * hz.glow.w), ${f(HAZE.most)}) * hz.sun.w;
  let c = saturate(dot(dir, hz.sun.xyz)); let c2 = c * c; let c4 = c2 * c2; let c8 = c4 * c4;
  let lobe = 0.35 * c2 + 0.4 * c8 + 0.6 * c8 * c8 * c8;
  return vec4f((hz.side.rgb + hz.glow.rgb * lobe) * a, a);
}`;

export function haze(ctx) {
  const { G, device, COMMON, Q } = ctx, E = ctx.shared.rEnv;
  const k = Number.isFinite(parseFloat(Q.get('renvhaze'))) ? +Q.get('renvhaze') : 1;
  const blend = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
  const P = G.pass('renv-haze', WGSL(COMMON), [{ format: 'rgba16float', blend }]);
  const U = new Float32Array(12), buf = G.uniform(48);
  let D = null, on = false, owed = false;
  const paint = (enc, view) => { D.desc.colorAttachments[0].view = view; G.run(enc, D); };
  // Inside the game, cars and people join the image and its depth in the `hdr` hooks. Haze waits for them there.
  const app = ctx.app, H = app?.hooks;
  if (H?.run && H.has) {
    const run = H.run;
    H.run = function (k, enc, f, target, ...rest) {
      const r = run.call(this, k, enc, f, target, ...rest);
      if (k === 'hdr' && owed && target?.view) { owed = false; paint(enc, target.view); }
      return r;
    };
  }
  return {
    /** Follows the state. `share` is how far the live sky has taken over. */
    fill(share) {
      const deg = E.sunElev, K = solvedKey(E), l = lum(K);
      // Morning air holds more moisture.
      const am = 1 + 0.8 * smooth(13, 9, E.hour);
      const w = k > 0 && !E.moon ? share * smooth(22, 11, deg) * smooth(-0.5, 2.5, deg) * (1 - E.deck) * Math.min(1, E.direct) : 0;
      on = w > 0.01 && l > 0.05;
      if (k > 0 && E.moon && E.rnOpen?.haze(U)) { on = true; U[3] *= share; U[7] *= k; device.queue.writeBuffer(buf, 0, U); return; }
      if (!on) return;
      const s = Math.min(l, 6.5);
      U[0] = E.sunDir[0]; U[1] = E.sunDir[1]; U[2] = E.sunDir[2]; U[3] = Math.min(1, w);
      for (let i = 0; i < 3; i++) {
        const c = (1 + (K[i] / l - 1) * HAZE.chroma) * s;
        U[4 + i] = c * HAZE.toward; U[8 + i] = c * HAZE.side + E.skyColor[i] * 0.3;
      }
      U[7] = HAZE.density * am * k;
      device.queue.writeBuffer(buf, 0, U);
    },
    off() { on = false; },
    resize(T) { D = G.draw(P, T.out, [ctx.ubuf, buf, T.depth], { load: true }); },
    draw(enc, view) {
      owed = false;
      if (!on || !D) return;
      if (H?.has?.('hdr') && !app.only) owed = true;
      else paint(enc, view);
    },
    get on() { return on; },
  };
}
