// gwmirror: steadier reflections on still water that break up with the water's own ripples.
// wpond2 bent its half-resolution trace with long sine waves of its own and, over low turf, jumped its lookup
// far along the ray, which smeared the image. Rays that slipped past under crowns left bright gaps.
// Here the trace follows the level mirror, a missed ray that ends behind scenery takes that scenery, and every
// water pixel shifts its lookup by the normal of the surface under it.
// c-wland-lake switches it live, together with gwbody; ?gwmirror=0 leaves it out.
import { fl } from '../shade-gpu.js';

export const SWITCH = 'c-wland-lake';
export const GW = {
  bend: 0.6,   // share of the surface's eased tilt that shows in the mirror
  across: 0.4, // share of its sideways part
};

const swap = (src, a, b) => {
  if (typeof a === 'string' ? !src.includes(a) : !a.test(src)) throw new Error(`gwmirror: no place for ${String(a).slice(0, 50)}`);
  return src.replace(a, typeof b === 'function' ? b : () => b);
};
const cut = (src, from, to, b) => {
  const i = src.indexOf(from), j = src.indexOf(to, i);
  if (i < 0 || j < 0) throw new Error(`gwmirror: no place for ${from.slice(0, 50)}`);
  return src.slice(0, i) + b + src.slice(j);
};

/** wpond2's trace along the level mirror, with gaps under crowns closed. */
export function gwTrace(src) {
  let s = cut(src, '  // The G-buffer\'s normal is too coarse', '  let day = dayK();', '  let Rv = reflect(I, up);\n');
  // Water a little further off lends its plane, for lookups shifted beside reeds.
  s = swap(s, 'let o = vec2i(max(span * 0.5, vec2f(1.0)));', 'let o = vec2i(max(span * 1.5, vec2f(2.0)));');
  s = swap(s, 'var spare = -1.0; var spareZ = 0.0;', 'var spare = -1.0; var spareZ = 0.0; var under = -1.0; var underZ = 0.0;');
  s = swap(s, '      let thick = zs * 0.06 + 0.6;\n', `      let thick = zs * 0.06 + 0.6;
      if (under < 0.0 && zs > d0 * 0.9 && !isWet(textureLoad(g0, clamp(vec2i(fold(a + seg * t) * shU.size.xy), vec2i(0), hiP), 0))) { under = t; underZ = zs; }
`);
  s = swap(s, '  if (hit < 0.0 && spare >= 0.0) { hit = spare; hz = spareZ; }', `  if (hit < 0.0 && spare >= 0.0) { hit = spare; hz = spareZ; }
  var soft = 0.0;
  if (hit < 0.0 && Rv.z < 0.0 && dw < 0.0) {
    // Where the ray ends behind scenery it met something the march missed.
    let fe = toUV(vp + Rv * 3000.0);
    let ze = zUV(clamp(fold(fe), vec2f(0.002), vec2f(0.998)));
    if (ze < SKY && ze > d0 && fe.y > 0.0 && fe.y < 1.0) {
      let te = max(saturate((1.0 / ze - w0) / dw), under); let zm = zUV(fold(a + seg * te));
      if (zm < SKY && zm > d0 * 0.9) { hit = te; hz = zm; } else if (under >= 0.0) { hit = under; hz = underZ; }
      soft = 0.004;
    }
  }`);
  s = swap(s, /let rad = (clamp\([^;]*);/, (_, r) => `let rad = max(soft, ${r});`);
  // Five taps over the lobe, the bright ones weighed down, in place of three.
  s = swap(s, '    let o = vec2f(0.0, rad);\n    var c = tap(q) * 0.4 + tap(q + o) * 0.3 + tap(q - o) * 0.3;', `    var sum = vec4f(0.0);
    for (var k = -2; k <= 2; k++) {
      let f = f32(k) * 0.5; let v = tap(q + vec2f(f * span.x * shU.size.z, f * rad));
      let w = (1.0 - 0.5 * abs(f)) / (1.0 + shLum(v) * 0.5);
      sum += vec4f(v * w, w);
    }
    var c = sum.rgb / sum.w;`);
  // The jump past low turf drew streaks.
  s = cut(s, '      let kb = turf', '    }\n    c = tame(', '');
  return s;
}

/** The lighting code with the shifted lookup. A negative limit in wpond2U marks a frame this trace drew. */
export function join(code) {
  const s = swap(swap(code, 'min(uv * wpond2U.k.xy, wpond2U.k.zw)', 'min(max(uv, vec2f(0.0)) * wpond2U.k.xy, abs(wpond2U.k.zw))'),
    // Just past the frame the edge of the mirror holds.
    'if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(0.0); }', 'let m = select(0.0, 0.05, wpond2U.k.z < 0.0);\n  if (any(uv < vec2f(-m)) || any(uv > vec2f(1.0 + m))) { return vec4f(0.0); }');
  return swap(s, /fn wpond2Arm\(p: vec3f\) \{ wpond2Got = wpond2Seen\(p\);([^\n]*?)\}(?=\n)/, (_, rest) => `fn wpond2Arm(p: vec3f) { if (wpond2U.k.z < 0.0) { return; } wpond2Got = wpond2Seen(p);${rest}}
fn gwmArm(s: Surf) {
  if (wpond2U.k.z >= 0.0) { return; }
  let rel = s.pos - shU.eye.xyz; let d = max(length(rel), 1e-3); let I = rel / d;
  let al = I.xz / max(length(I.xz), 1e-3); let t = s.n.xz * ${fl(2 * GW.bend)};
  let ta = dot(t, al); let g = clamp(-I.y, 0.05, 0.95);
  // The point of the water whose level mirror shows what this facet's ray reaches.
  let run = d * sqrt(1.0 - g * g) * (g / max(g - ta, g * 0.5) - 1.0);
  let o = al * run + (t - al * ta) * (d * ${fl(GW.across)});
  wpond2Got = wpond2Seen(s.pos + vec3f(o.x, 0.0, o.y));${rest}}`);
}

/** Adds this mirror after wland's plugins. `M` is wpond2's trace or null, `C` wland's cost switches. */
export function install(app, ctx, plugs, M, C) {
  const host = plugs.find((p) => p.name === 'wland');
  if (!M?.parts || !host || ctx.Q.get('gwmirror') === '0') return;
  const { G, device } = ctx, sw = app.switch?.(SWITCH) ?? { on: true };
  const { ubuf, U, code, mid: swapMid } = M.parts();
  let src;
  try { src = gwTrace(code()); } catch (e) { console.warn(e.message); return; }
  const k4 = new Float32Array(4);
  let P = null, D = null, joined = false, mine = false, sent = false;
  const { setup, resize, begin, mid, stats } = host;
  Object.assign(host, {
    setup(...a) { setup(...a); P = G.pass('gwmirror-trace', src, ['rgba16float']); },
    resize(...a) { resize(...a); const { T, list } = M.parts(); D = G.draw(P, T, list); },
    begin(...a) {
      const r = begin(...a);
      if (mine && U[16] > 0) { k4.set(U.subarray(16, 20)); k4[2] = -k4[2]; device.queue.writeBuffer(ubuf, 64, k4); sent = true; }
      else if (sent) { if (U[16] <= 0) device.queue.writeBuffer(ubuf, 64, U, 16, 4); sent = false; }
      mine = false;
      return r;
    },
    mid(enc, f) {
      const st = M.stats();
      if (!joined || !sw.on || !D || !st.on) return mid(enc, f);
      swapMid(M.mid, D)(enc, f); mine = true;
      return undefined;
    },
    stats: () => ({ ...stats(), mirror: { ...M.stats(), gwmirror: joined && sw.on } }),
  });
  plugs.push({
    name: 'gwmirror', scenery: true, sw: { on: true },
    // After every surface hook has shaped the water.
    hooks: { surface: `if (wlandIsWater(s) && ${C.on('water')}) { gwmArm(s); }\nreturn s;` },
    patch(c) {
      try { const r = join(c); joined = true; return r; } catch (e) { console.warn(e.message); joined = false; return `${c}\nfn gwmArm(s: Surf) {}\n`; }
    },
  });
}
