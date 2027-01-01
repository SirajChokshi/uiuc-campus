// Shorter forms of the lighting lookups: sun visibility, air, reflections and ambient light.
// Each recognizes the composed code it stands in for and returns null otherwise.

import { read, reach, rewrite } from '../ultra/ufast-wgsl.js';
import { fl, v3, squash, inner, chain, never } from './lean-wgsl.js';
import { wrapped } from './lean-env.js';
import { gridLook } from './lean-refl.js';
import { numbers } from './lean-shape.js';

// ---------------------------------------------------------------- sun

const disc = (n, turn) => {
  const P = Array.from({ length: n }, (_, i) => { const r = Math.sqrt((i + 0.5) / n), a = i * 2.399963 + turn; return [r * Math.cos(a), r * Math.sin(a)]; });
  const W = P.map(([x, y]) => Math.exp(-2.2 * (x * x + y * y))), sum = W.reduce((a, b) => a + b);
  return P.map(([x, y], i) => [x * 1.25, y * 1.25, W[i] / sum]);
};
const kernel = (name, n, turned) => `const ${name}K = array<vec3f, ${n}>(${disc(n, 0.3).map((p) => v3(p)).join(', ')});
fn ${name}(r: RshR, k: vec2f${turned ? ', m: mat2x2f' : ''}) -> f32 {
  var s = 0.0;
  for (var i = 0; i < ${n}; i++) { let t = ${name}K[i]; s += rshTap(r, ${turned ? '(m * t.xy)' : 't.xy'} * k) * t.z; }
  return s;
}`;

/**
 * r-shadow's contact-hardening filter in shorter form: one cascade per pixel, five gate taps, one or two caster
 * reads, 8 and 12 kernel taps. Defines lnSun with the signature of shShadow.
 */
export function leanSun(M, temporal) {
  const tod = wrapped(M, 'rshShadow');
  const f = M.fns.get('shadeSurface'), g = M.fns.get(tod ? tod.inner : 'rshShadow');
  // Another lane's lookup (gc-sun) stands in front of the filter: leave it be.
  if (!f || !g || M.fns.has('shadeSurfaceWas') || /^\s*(if[^{]*\{\s*)?return \w+\(c, pos/.test(f.text) || !['rshTap', 'rshPen', 'rshSmall', 'rshHolds', 'shadeReceiver', 'shadeCascade', 'shadeLeaf'].every((n) => M.fns.has(n))) return null;
  const t = squash(f.text), u = squash(g.text);
  const far = /if \(?c >= (\d+)(?: \|\| (?:!\(?true\)?|false))+\)? \{ return rshSmall\(r, clamp\(rshPen\(20\.0\), lo, max\(lo, texel \* ([\d.]+)\)\) \* uvM \* 1\.1\); \}/.exec(t);
  const hi = /let hi = max\(lo, min\(texel \* select\(([\d.]+), ([\d.]+), c == 0\), rshPen\(40\.0\)\)\);/.exec(t);
  const nc = /if \(?first >= (\d+)\)?/.exec(u)?.[1];
  const gate = /^(if [^{]*\{ return 1\.0; \})/.exec(u)?.[1];
  if (!far || !hi || !nc || !gate || !/let lo = max\(mix\(least, ahead/.test(t)) return null;
  const last = +nc - 1;
  return /* wgsl */`
${kernel('lnMid', 8, false)}
${kernel('lnWide', 12, true)}
fn lnGap(r: RshR, o: vec2f, size: vec2f, range: f32) -> f32 {
  return min(r.z + min(dot(r.g, o), r.lim) - textureLoad(shCsm, clamp(vec2i((r.st + o) * size), vec2i(0), vec2i(size) - 1), r.c, 0) * range, 100.0);
}
${tod?.term ? `fn lnSun(pos: vec3f, nrm: vec3f, depth: f32, px: vec2f, leaf: bool) -> f32 { return ${tod.term}(lnSunRaw(pos, nrm, depth, px, leaf)); }\n` : ''}fn ${tod?.term ? 'lnSunRaw' : 'lnSun'}(pos: vec3f, nrm: vec3f, depth: f32, px: vec2f, leaf: bool) -> f32 {
  ${gate}
  if (leaf) { return shadeLeaf(pos, depth); }
  var c = shadeCascade(pos, depth);
  if (c >= ${nc}) { return 1.0; }
  var D = shU.csm[c * 4 + 3];
  var fade = 0.0;
  // Across a cascade seam each pixel takes one side; the temporal resolve blends them.
  let seam = smoothstep(D.y, D.x, depth);
  if (seam > 0.0) {
    if (c == ${last}) { fade = seam; }
    else if (seam > ${temporal ? 'fract(shIgn(px) + shU.misc.y * 0.618034)' : '0.5'} && rshHolds(c + 1, pos)) { c++; D = shU.csm[c * 4 + 3]; }
  }
  let texel = D.z;
  let uvM = ${tod?.term ? 'vec2f(length(shU.csm[c * 4].xyz), length(shU.csm[c * 4 + 1].xyz))' : 'vec2f(1.0) / (texel * vec2f(textureDimensions(shCsm)))'};
  let r = shadeReceiver(c, pos, nrm, uvM);
  let least = texel * 0.9;
  let ahead = max(least, shU.csm[min(c + 1, ${last}) * 4 + 3].z * 0.72);
  let lo = max(mix(least, ahead, smoothstep(D.y * 0.8, D.y, depth)), min(depth * shU.eye.w * 0.5, texel * 3.0));
  if (c >= ${far[1]}) { return saturate(fade + (1.0 - fade) * rshSmall(r, clamp(rshPen(20.0), lo, max(lo, texel * ${far[2]})) * uvM * 1.1)); }
  let hi = max(lo, min(texel * select(${hi[1]}, ${hi[2]}, c == 0), rshPen(40.0)));
  let hu = max(hi, texel * 3.0) * uvM;
  let oa = vec2f(0.8, 0.33) * hu; let ob = vec2f(-0.33, 0.8) * hu;
  let g0 = rshTap(r, vec2f(0.0));
  let g = vec4f(rshTap(r, oa), rshTap(r, -oa), rshTap(r, ob), rshTap(r, -ob));
  let sum = g0 + g.x + g.y + g.z + g.w;
  if (sum <= 0.004) { return 0.0; }
  if (sum >= 4.996) { return 1.0; }
  // Caster distance at the centre, or at the darkest outer tap.
  var o = vec2f(0.0);
  if (g0 > 0.5) {
    let m = min(min(g.x, g.y), min(g.z, g.w));
    o = select(select(select(-ob, ob, g.z == m), -oa, g.y == m), oa, g.x == m);
  }
  let gap = max(lnGap(r, o, vec2f(textureDimensions(shCsm)), D.w), 0.0);
  let rad = clamp(rshPen(gap), lo, hi);
  let rt = rad / texel; let kk = rad * uvM;
  if (rt < 1.6) { return rshSmall(r, kk * 1.15); }
  if (rt < 5.0) { return lnMid(r, kk); }
  let turn = (shIgn(px) - 0.5) * (0.6 + saturate((rt - 5.0) * 0.25) * 1.0);
  let ca = cos(turn); let sa = sin(turn);
  return lnWide(r, kk, mat2x2f(ca, sa, -sa, ca));
}
`;
}

// ---------------------------------------------------------------- air

/**
 * r-sky's air without work where it can't show: under the distance at which it hides 0.15% of the light it is
 * skipped, and beyond that transmittance is worked out once. Defines lnAir(col, v, dist).
 */
export function leanAir(M) {
  const th = squash(M.fns.get('shThrough')?.text ?? '');
  const m = /^let q = dist \* dist; let len = dist \* q \/ \(q \+ ([\d.e+]+)\); return exp\(-([\d.e-]+) \* shPath\(shU\.eye\.y - shU\.sun\.w, v\.y, len, ([\d.]+)\)\);$/.exec(th);
  if (!m) return null;
  let name = inner(M, 'shAir');
  const c = chain(M, name);
  if (c) { if (c.length !== 1) return null; name = c[0].f; }
  else { const w = /^\s*return (\w+)\(col, v, dist, col, v, dist, tr\);\s*$/.exec(M.fns.get(name)?.text ?? ''); if (w) name = w[1]; }
  const a = squash(M.fns.get(name)?.text ?? '');
  const k = /^let d = v \/ max\(dist, 1e-4\); let az = atan2\(d\.z, d\.x \+ 1e-6\) \/ 6\.2831853 \+ 0\.5; let el = sqrt\(asin\(saturate\(d\.y\)\) \/ 1\.5707963\); let c = textureSampleLevel\(shAirT, shWrap, (vec2f\(az, el[^;]*\)), 0\.0\)\.rgb; let tr = shThrough\(v, dist\); return col \* tr \+ c \* \(1\.0 - tr\);$/.exec(a);
  if (!k) return null;
  const q0 = +m[1], ext = +m[2], H = +m[3];
  let near = 0;
  for (let d = 10; d < 2000; d += 5) { if (ext * d * d * d / (d * d + q0) > 0.0015) break; near = d; }
  return /* wgsl */`
fn lnAir(col: vec3f, v: vec3f, dist: f32) -> vec3f {
  if (dist < ${fl(near)}) { return col; }
  let q = dist * dist;
  // Mean density along the path, from its middle.
  let h = max(shU.eye.y - shU.sun.w, 0.0) + 0.5 * max(v.y, -max(shU.eye.y - shU.sun.w, 0.0));
  let tr = exp(-${fl(ext)} * dist * q / (q + ${fl(q0)}) * exp(-h * ${fl(1 / H)}));
  let d = v / dist;
  let az = atan2(d.z, d.x + 1e-6) * 0.15915494 + 0.5;
  let y = saturate(d.y);
  let el = sqrt(y * (1.0 + y * y * (0.1667 + 0.2 * y * y)) * 0.63661977);
  let c = textureSampleLevel(shAirT, shWrap, ${k[1]}, 0.0).rgb;
  return mix(c, col, tr);
}
`;
}

// ---------------------------------------------------------------- reflections

const sizeOf = (M, root) => { let n = 0; for (const f of reach(M, [root])) n += M.fns.get(f).text.length; return n; };

/**
 * r-refl's lookup for surfaces that aren't glass. The corridor's `reflLite` is a short function of its own. Where
 * `reflLite` only forwards to the shared tracer, the district grid gets a short lookup written for it; any other
 * shared tracer is left alone, so that the saving is reported missing.
 * Returns { call, code } or null. `call` may read `k`, the hook's weight.
 */
export function leanRefl(M) {
  const L = M.fns.get('reflLite');
  if (!L || !M.fns.has('reflEither')) return null;
  const fwd = /^return (\w+)\(p, R, rough, spread, select\((\d)u, (\d)u, fast\)\);$/.exec(squash(L.text));
  if (fwd) {
    // The short lookup stands in for reflRadiance only while that adds nothing to the tracer's result.
    const T = (n) => squash(M.fns.get(n)?.text ?? '');
    if (T('reflRadiance') !== 'return reflTrace(p, R, rough, shU.eye.w).rad;' || T('reflTrace') !== 'return reflStatic(p, R, rough, spread);' || T('reflStatic') !== 'return reflEither(p, R, rough, spread, false);') return null;
    const code = M.fns.get(fwd[1])?.params.at(-1)?.name === 'mode' ? gridLook(M) : null;
    return code ? { call: 'lnLook(s.pos, R, rough, cover)', code, cover: true } : null;
  }
  if (L.calls.has('reflEither') || L.calls.has('reflStatic') || L.calls.has('reflTrace')) return null;
  if (sizeOf(M, 'reflLite') > 0.7 * sizeOf(M, 'reflEither')) return null;
  return { call: 'reflLite(s.pos, R, rough, shU.eye.w, false).rad', code: '' };
}

/** The body of a reflection hook with the short lookup in place of the full one, or null. */
export function liteHook(text, R) {
  const full = 'reflRadiance(s.pos, R, rough)';
  if (!text.includes(full)) return null;
  if (!R.cover) return text.replace(full, R.call);
  // The hook has found the cover already and returns where there is none.
  const m = /let k = ([^;]*\* )reflCover\(s\.pos\);(\s*if \(?k <= 0\.0\)? \{\s*return base;\s*\})/.exec(text);
  if (!m) return null;
  return text.replace(m[0], `let cover = reflCover(s.pos); let k = ${m[1]}cover;${m[2]}`).replace(full, R.call);
}

// ---------------------------------------------------------------- ambient

/**
 * gi's lookup for the stock path, read straight: no fallback, no hide term, and on level ground one face.
 * Returns { amb, rad } statements or null.
 */
export function leanAmb(M, S, fams, level, metal) {
  if (!/^giStock\(s, s\.pos, n, diff, 1\.0, /.test(S.amb) || !S.needsEnv || S.ambient.length) return null;
  const T = (n) => squash(M.fns.get(n)?.text ?? '');
  const st = T('giStock'), lit = T('giLit');
  let ne = T('giNeedsEnv'), rf = T('giReflect'), split = null;
  // gi's full term, alone or blended in beyond a district's baked streets: matte lobes take the same broad term.
  const wide = /^if \(giHanded\(s\.pos\) >= 1\.0\) \{ return giHandNeeds\(s, rough\); \} return giFullNeeds\(s, rough\);$/.test(ne);
  const full = wide ? 'giFull' : 'gi';
  const mt = /^let f = s\.family & 255u; return rough > ([\d.]+) && s\.metal < 0\.5( && f != \d+u)*;$/.exec(T('giIsMatte'));
  if (mt && /^let cover = giIn \* giU\.m\.z; if \(giIsMatte\(s, rough\)\) \{ return mix\(base, giBroad\(R, rough\), cover\); \}/.test(T(full + 'Reflect'))
    && /^if \((false \|\| )?(giKeeps\(s\) \|\| )?giIn \* giU\.m\.z < 1\.0\) \{ return true; \} if \(giIsMatte\(s, rough\)\) \{ return false; \}/.test(T(full + 'Needs'))
    && (!wide || /return mix\(r, giHandReflect\(s, R, rough, base\), k\);$/.test(rf))) {
    split = { cut: mt[1], handed: wide && T('giHanded') !== 'return 0.0;' };
    if (wide) { ne = T('giHandNeeds'); rf = T('giHandReflect'); } else { ne = 'return giKeeps(s) || giIn * giU.m.z < 1.0;'; rf = 'var r = giBroad(R, rough); return mix(base, r, giIn * giU.m.z);'; }
  }
  const h = S.reflect[0] && squash(M.fns.get(S.reflect[0].f).text);
  if (!h || !/^(let fam = s\.family & 255u; )?var r = giReflect\(s, R, rough, base\); return r;$/.test(h)) return null;
  if (!/^(let f = s\.family & 255u; )?var r = giBroad\(R, rough\); return mix\(base, r, giIn \* giU\.m\.z\);$/.test(rf)) return null;
  if (!/^return (false \|\| )?(giKeeps\(s\) \|\| )?giIn \* giU\.m\.z < 1\.0;$/.test(ne)) return null;
  if (/giKeeps/.test(ne) && !never(M, 'giKeeps', fams)) return null;
  const w = /var walls = false;(.*?)var hide = giLit\(p, n, g, walls\);(.*?)\{ hide = 0\.0; \} return ShAmb\(giLast\.rgb \* SH_PI, hide\);$/.exec(st);
  const cut = /^giLocate\(p, g, walls\); giLast = giRead\(n, (.*?)\); giN = n;/.exec(lit);
  if (!w || !cut || /giWas/.test(st)) return null;
  const walls = w[1].trim(), chained = /giChain\(s, p, n, g\)/.test(w[2]);
  if (w[2].trim() && !/^giLast = vec4f\(giLast\.rgb \* giChain\(s, p, n, g\), giLast\.a\);$/.test(w[2].trim())) return null;
  const ch = squash(M.fns.get('giChain')?.text ?? '');
  const flatChain = !chained || /^let f = s\.family & 255u; let dist = distance\(p, shU\.eye\.xyz\); var r = vec3f\(1\.0\); giNear = 1\.0; return r;$/.test(ch);
  // Whatever else giLit does to the light would be lost here.
  if (!numbers(lit.slice(cut[0].length), 'return saturate(1.0 - giLast.a) * 0.95 * giIn;')) return null;
  const B = numbers(T('giBroad'), 'let k = clamp(giAround(R) / max(giAround(giN), 1e-4), 0.6, 1.6); return giLast.rgb * mix(k, 1.0, smoothstep(0.8, 0.95, rough));');
  if (!B) return null;
  const c = /^select\(([\d.]+), ([\d.]+), true\)$/.exec(cut[1])?.[2] ?? cut[1];
  // Level ground faces up; its bumps never lean far enough to weigh a side face.
  const read1 = level && /select\(vec3f\(-0\.5\), vec3f\(0\.5\), n >= vec3f\(0\.0\)\)/.test(M.fns.get('giAxes')?.text ?? '') && M.fns.has('giDone') ? 'giDone(giFace(2.0), n)' : `giRead(n, ${c})`;
  const env = 'textureSampleLevel(shEnv, shLin, R, rough * 5.0).rgb';
  const broad = `rad = amb * mix(clamp(giAround(R) / max(giAround(n), ${B[0]}), ${B[1]}, ${B[2]}), ${B[3]}, smoothstep(${B[4]}, ${B[5]}, rough));
  let cover = giIn * giU.m.z;
  if (cover < 1.0) { rad = mix(${env}, rad, cover); }`;
  const other = `giLast = vec4f(amb, giA); giN = n; rad = vec3f(0.0); if (giNeedsEnv(s, rough)) { rad = ${env}; } rad = giReflect(s, R, rough, rad);`;
  return {
    split: !!split,
    amb: `let f = fam; var walls = false; ${walls}
  giLocate(s.pos, geo, walls);
  ${split ? `let giR = ${read1}; let giA = giR.a; var amb = giR.rgb;` : `var amb = ${read1}.rgb;`}${!flatChain ? '\n  amb *= giChain(s, s.pos, n, geo);' : ''}`,
    rad: split ? `var rad: vec3f;
  if (rough > ${split.cut}${metal ? ' && metal < 0.5' : ''}${split.handed ? ' || giHanded(s.pos) >= 1.0' : ''}) { ${broad} } else { ${other} }` : `var ${broad}`,
  };
}

// ---------------------------------------------------------------- in place, for pipelines that keep their own lighting

const LOOP = /var reflCoat = vec3f\(0\.0\);\s*(reflWeak = [^;]+;)\s*for \(var reflI = 0; reflI < select\(1, 2, fam == 7u\); reflI\+\+\) \{[\s\S]*?(refl[BV]) = (\w+)\(s, reflR, reflG, \2\);[\s\S]*?reflCoat = \2;\s*\}\s*\}/;

/** Whether the first turn of r-refl's loop only calls the hook on R, rough and rad. */
export function plainLoop(t) {
  const s = squash(t).replace(/\/\/[^\n]*/g, '');
  return /^var reflCoat = vec3f\(0\.0\); reflWeak = [^;]+; for \(var reflI = 0; reflI < select\(1, 2, fam == 7u\); reflI\+\+\) \{ var reflR = R; var reflG = rough; var (refl[BV]) = rad; if \(?reflI == 1\)? \{ [^{}]*\} \1 = \w+\(s, reflR, reflG, \1\); if \(?reflI == 0\)? \{ rad = \1; reflWeak = false; \} else \{ reflCoat = \1; \} \}$/.test(s);
}

/**
 * The cheaper lookups inside a composed group shader. `fams` are the families it draws.
 * o: { sun, air, lite, temporal }. Returns { src, notes } or null.
 */
export function inPlace(src, fams, o) {
  const leafy = fams.length > 0 && fams.every((f) => f === 3);
  const notes = [], lost = [], B = new Map(); let extra = '';
  const M = read(src);
  const live = reach(M, ['surface', 'light']);
  const get = (n) => B.get(n) ?? M.fns.get(n)?.text;
  const ev = get('shEval');
  if (ev === undefined) return null;

  if (o.sun && !leafy && live.has('rshShadow')) {
    const s = leanSun(M, o.temporal);
    // lnSun applies r-tod's strength itself.
    if (s) { B.set('rshShadow', 'return lnSun(pos, nrm, depth, px, leaf);\n'); extra += s; notes.push('sun'); }
    else if (M.fns.has('shadeSurface')) lost.push('sun');
  }
  if (o.air && live.has('shAir')) {
    const a = leanAir(M);
    if (a) {
      B.set('shAir', 'return lnAir(col, v, dist);\n'); extra += a; notes.push('air');
      // Transmittance worked out up front is held through all the lighting; only the glossy tag reads it now.
      const t = ev.replace('let tr = shThrough(rel, dist);', '').replace(/(shAir\([^;]*?), rel, dist, tr\)/g, '$1, rel, dist, 1.0)').replace(/\* tr;/g, '* shThrough(rel, dist);');
      if (!/(?<![.\w])tr\b/.test(t)) B.set('shEval', t);
    } else lost.push('air');
  }
  if (o.lite && !leafy && !fams.includes(7) && LOOP.test(ev) && plainLoop(LOOP.exec(ev)[0])) {
    // The loop serves car lacquer; scenery runs it once.
    let t = get('shEval').replace(LOOP, '$1 rad = $3(s, R, rough, rad); reflWeak = false;');
    if (/\breflCoat\b/.test(t)) t = 'let reflCoat = vec3f(0.0);\n' + t;
    // Solid groups without glass or lighting of their own take the lighter lookup.
    const R = leanRefl(M);
    const own = /return (?!ShOut)\w+\(s, rel/.test(ev) || fams.some((f) => f === 1 || (f === 2 && R?.cover) || f === 4 || f === 33 || (f >= 97 && f <= 100));
    const c = !own && R && chain(M, 'uHook_reflect');
    const h = c && c.find((h) => M.fns.get(h.f).text.includes('reflRadiance(s.pos, R, rough)'));
    const body = h && liteHook(M.fns.get(h.f).text, R);
    if (body) {
      const f = M.fns.get(h.f), u = M.fns.get('uHook_reflect');
      extra += R.code + `fn lnHook(${f.args}) -> vec3f {${body}}\nfn lnReflect(${u.args}) -> vec3f {${u.text.replace(`${h.f}(`, 'lnHook(')}}\n`;
      t = t.replace('rad = uHook_reflect(s, R, rough, rad); reflWeak = false;', 'rad = lnReflect(s, R, rough, rad); reflWeak = false;');
      notes.push('lite');
    } else { notes.push('unroll'); if (!own && !R && live.has('reflRadiance')) lost.push('refl'); }
    B.set('shEval', t);
  }
  if (!notes.length) return { src: null, notes, lost };
  // The mark after the family tag keeps the twinning layer from pairing rewritten and original pipelines.
  return { src: rewrite(M, B).replace(/(\/\/fams:[\d,]+;)/, '$1//lean') + '\n' + extra, notes, lost };
}
