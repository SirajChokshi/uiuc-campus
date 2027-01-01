// instreet `lamps`: street lamp light is gathered on half of r-night's half-resolution texels each frame, in a
// checkerboard that alternates, and the texels between take it from neighbours on the same surface. r-night's own
// pass then brings it up over full-resolution albedo as before. Weaker lamps of a cell hand their share to the
// stronger ones somewhat nearer, with the gains baked for that.
import { isFull, variant, bindLike, run, swap } from './instreet-pass.js';

const LOD = /let t1 = smoothstep\(([\d.]+), ([\d.]+), away\); let t2 = smoothstep\(([\d.]+), ([\d.]+), away\);/;
const AT = 'let px = min(vec2i(i.pos.xy) * 2, vec2i(shU.size.xy) - 1);';
const f1 = (x) => (+x).toFixed(1);

/** r-night's gather shader with covered pixels left early and weaker lamps merged nearer. */
export function tuned(code, k = 0.7) {
  if (!code.includes('struct RnHalf') || !/@binding\(2\)/.test(code) || /@binding\((?:[6-9]|\d\d)\)/.test(code)) throw new Error('unknown lamp pass');
  let s = code;
  // Covered pixels and sky-less gaps leave before any lamp is looked up.
  s = swap(s, 'fn rnShade(px: vec2i, depth: f32) -> vec4f {', 'fn rnShade(px: vec2i, depth: f32) -> vec4f {\n  if (textureLoad(rnG0, px, 0).w <= 0.0) { return vec4f(-1.0); }');
  const m = LOD.exec(s);
  if (m && k < 1) s = s.replace(LOD, () => `let t1 = smoothstep(${f1(m[1] * k)}, ${f1(m[2] * k)}, away); let t2 = smoothstep(${f1(m[3] * k)}, ${f1(m[4] * k)}, away);`);
  return s;
}

/** The gather pass on one half of its texels, packed into a target half as wide. */
export function gatherCode(code) {
  return '@group(0) @binding(6) var<uniform> isPhase: vec4f;\n' + swap(code, AT, 'let isQ = vec2i(i.pos.xy); let isH = (vec2i(shU.size.xy) + 1) / 2; let isC = min(vec2i(isQ.x * 2 + ((isQ.y + i32(isPhase.x)) & 1), isQ.y), isH - 1); let px = min(isC * 2, vec2i(shU.size.xy) - 1);');
}

/** Fills the texels left out. Where no neighbour lies on the same surface, as on thin poles and edges, the light
 * is gathered there and then. */
export function fillCode(code) {
  const fs = /@fragment\s+fn\s+fs\(i: FsIn\)\s*->\s*RnHalf\s*\{/;
  if (!fs.test(code) || !code.includes('fn rnDepth(') || !code.includes('fn uUnoct(') || !code.includes(AT)) throw new Error('unknown lamp pass');
  if (code.includes('fn rnKey(')) return keyedFill(code, fs);
  // Later versions mark texels without highlights by a negative depth.
  const signed = /select\(-(\w+), \1,/.test(code.slice(code.search(fs)));
  if (!signed && !code.includes('min(depth, 5000.0)')) throw new Error('unknown lamp output');
  const out = (D, S) => (signed ? `{ let o = ${S}; return RnHalf(vec4f(${D}, select(-depth, depth, max(max(o.r, o.g), o.b) > 0.0)), vec4f(o, 0.0)); }` : `return RnHalf(vec4f(${D}, depth), vec4f(${S}, 0.0));`);
  const tap = (dx, dy) => `{
    let q = c + vec2i(${dx}, ${dy});
    if (all(q >= vec2i(0)) && all(q < H)) {
      let s = vec2i(q.x >> 1u, q.y); let t = textureLoad(isD, s, 0);
      let e = abs(${signed ? 'abs(t.a)' : 't.a'} - depth) / tol;
      if (e < 2.0) {
        var w = 1.0 / (1.0 + e * e * 4.0);
        let f = saturate(dot(uUnoct(textureLoad(rnG0, min(q * 2, top), 0).xy), n));
        w *= f * f * f * f + 0.02;
        accD += t.rgb * w; accS += textureLoad(isS, s, 0).rgb * w; sum += w;
      }
    }
  }`;
  return /* wgsl */`@group(0) @binding(6) var<uniform> isPhase: vec4f;
@group(0) @binding(7) var isD: texture_2d<f32>;
@group(0) @binding(8) var isS: texture_2d<f32>;
` + code.replace(fs, 'fn isFresh(i: FsIn) -> RnHalf {') + /* wgsl */`
@fragment fn fs(i: FsIn) -> RnHalf {
  let c = vec2i(i.pos.xy); let ph = i32(isPhase.x);
  let top = vec2i(shU.size.xy) - 1; let H = (top + 2) / 2;
  if (((c.x + c.y + ph) & 1) == 0) { let s = vec2i(c.x >> 1u, c.y); return RnHalf(textureLoad(isD, s, 0), textureLoad(isS, s, 0)); }
  let px = min(c * 2, top);
  let z = textureLoad(rnDep, px, 0);
  if (z >= 0.99999) { return RnHalf(vec4f(0.0, 0.0, 0.0, 6000.0), vec4f(0.0)); }
  let depth = min(rnDepth(z), 5000.0);
  let ga = textureLoad(rnG0, px, 0);
  if (ga.w <= 0.0) { return RnHalf(vec4f(0.0, 0.0, 0.0, ${signed ? '-' : ''}depth), vec4f(0.0)); }
  let n = uUnoct(ga.xy);
  let tol = depth * select(0.04, 0.12, u32(round(ga.w * 255.0)) == 4u) + 0.05;
  var accD = vec3f(0.0); var accS = vec3f(0.0); var sum = 0.0;
  ${tap(-1, 0)}
  ${tap(1, 0)}
  ${tap(0, -1)}
  ${tap(0, 1)}
  if (sum > 0.1) { ${out('accD / sum', 'accS / sum')} }
  return isFresh(i);
}`;
}

/** The same for r-night passes that describe their alpha themselves, with or without a target for highlights. */
function keyedFill(code, fs) {
  const two = /struct RnHalf\s*\{[^}]*@location\(1\)/.test(code);
  const half = (D, A, S) => `RnHalf(vec4f(${D}, ${A})${two ? `, vec4f(${S}, 0.0)` : ''})`;
  const tap = (dx, dy) => `{
    let q = c + vec2i(${dx}, ${dy});
    if (all(q >= vec2i(0)) && all(q < H)) {
      let s = vec2i(q.x >> 1u, q.y); let t = textureLoad(isD, s, 0);
      let w = rnNear(t.a, key);
      if (w > 0.0) { accD += t.rgb * w; ${two ? 'accS += textureLoad(isS, s, 0).rgb * w; ' : ''}sum += w; }
    }
  }`;
  return `@group(0) @binding(6) var<uniform> isPhase: vec4f;
@group(0) @binding(7) var isD: texture_2d<f32>;
${two ? '@group(0) @binding(8) var isS: texture_2d<f32>;\n' : ''}` + code.replace(fs, 'fn isFresh(i: FsIn) -> RnHalf {') + /* wgsl */`
@fragment fn fs(i: FsIn) -> RnHalf {
  let c = vec2i(i.pos.xy); let ph = i32(isPhase.x);
  let top = vec2i(shU.size.xy) - 1; let H = (top + 2) / 2;
  if (((c.x + c.y + ph) & 1) == 0) { let s = vec2i(c.x >> 1u, c.y); return RnHalf(textureLoad(isD, s, 0)${two ? ', textureLoad(isS, s, 0)' : ''}); }
  let px = min(c * 2, top);
  let z = textureLoad(rnDep, px, 0);
  if (z >= 0.99999) { return ${half('vec3f(0.0)', 'RN_SKY', 'vec3f(0.0)')}; }
  let key = rnKey(px, rnDepth(z));
  if (textureLoad(rnG0, px, 0).w <= 0.0) { return ${half('vec3f(0.0)', 'key.a', 'vec3f(0.0)')}; }
  var accD = vec3f(0.0); ${two ? 'var accS = vec3f(0.0); ' : ''}var sum = 0.0;
  ${tap(-1, 0)}
  ${tap(1, 0)}
  ${tap(0, -1)}
  ${tap(0, 1)}
  if (sum > 0.1) { return ${half('accD / sum', 'key.a', 'accS / sum')}; }
  return isFresh(i);
}`;
}

export function lamps(S, W) {
  const { d } = S;
  const alts = new Map(), U = new Float32Array(4), ub = d.createBuffer({ label: 'instreet-lamps', size: 16, usage: 0x48 });
  let T = null, bound = new WeakMap(), phase = 0, n = 0;
  const add = (R) => {
    if (R.label !== 'rn-lamps' || !isFull(R)) return;
    const out = R.desc.fragment.targets;
    if (out[0].blend || !(out.length === 2 || (out.length === 1 && R.code.includes('fn rnKey(')))) return;
    // The variants draw with R's own targets, so the gathered half must have the same formats.
    const formats = out.map((t) => t.format);
    let job;
    try { const c = tuned(R.code, S.tune.lamps); job = Promise.all([variant(W, R, 'instreet-lamps', gatherCode(c)), variant(W, R, 'instreet-lamps-fill', fillCode(c))]); } catch (e) { job = Promise.reject(e); }
    S.job('lamps', job.then(([a, b]) => alts.set(R.pipe, { a, b, formats })));
  };
  for (const R of W.made) add(R);
  W.on.push(add);
  const free = () => { if (T) for (const t of T.all) t.destroy(); T = null; bound = new WeakMap(); };
  const fit = (w, h, formats) => {
    if (T && T.w === w && T.h === h && T.formats.join() === formats.join()) return T;
    free();
    const size = [Math.ceil(Math.ceil(w / 2) / 2), Math.ceil(h / 2)];
    const all = formats.map((format) => d.createTexture({ label: 'instreet-lamps', size, format, usage: 0x14 }));
    const v = all.map((t) => t.createView());
    return (T = { w, h, formats, all, v, desc: { label: 'instreet-lamps', colorAttachments: v.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })) } });
  };
  return {
    resize: free,
    draw(enc, D) {
      const V = alts.get(D.pipe);
      if (!V) return false;
      const { w, h } = S.ctx.shade.targets, t = fit(w, h, V.formats);
      let g = bound.get(D.group);
      if (!g) {
        const rec = W.groups.get(D.group);
        if (!rec) return false;
        const ph = { binding: 6, resource: { buffer: ub } };
        g = [bindLike(d, V.a, rec.entries, [ph]), bindLike(d, V.b, rec.entries, [ph, ...t.v.map((resource, i) => ({ binding: 7 + i, resource }))])];
        bound.set(D.group, g);
      }
      phase ^= 1; U[0] = phase; d.queue.writeBuffer(ub, 0, U);
      run(enc, V.a.pipe, g[0], t.desc);
      run(enc, V.b.pipe, g[1], D.desc);
      n++;
      return true;
    },
    get frames() { return n; },
    get passes() { return alts.size; },
  };
}
