// A short lookup into r-refl's district grid (r-refl-src-world.js), for surfaces that aren't glass.
// It walks the same cells in one flat loop, keeps only the nearest slab of a cell and reads at most two texels.
// Away from the baked light each texel is relit from the relight map with the mean sun response of its side.

import { fl, squash } from './lean-wgsl.js';

const NUM = '(-?[\\d.]+(?:e-?\\d+)?)';
const STEPS = 10;

/** Constants of the composed grid tracer, or null when its code has another shape. */
function layout(M) {
  const T = (n) => squash((M.fns.get(n)?.text ?? '').replace(/\/\/[^\n]*/g, ''));
  const get = (t, re) => { const m = new RegExp(re.replaceAll('#', NUM)).exec(t); if (!m) throw new Error('grid'); return m.slice(1).map(Number); };
  const cell = T('reflCell'), meet = T('reflMeet'), look = T('reflLook'), rel = T('reflRelight'), slot = T('reflSlot');
  if (!['reflRow', 'reflTap', 'reflMoved', 'reflDim', 'reflSky', 'reflGroundAt'].every((n) => M.fns.has(n))) return null;
  try {
    const [shift] = get(cell, 'reflSlot\\(c >> vec2u\\((\\d+)u\\)\\)');
    const [mask] = get(cell, 'let l = c & vec2i\\((\\d+)\\);');
    const [per, side, words] = get(cell, 'return \\(s \\* (\\d+) \\+ l\\.y \\* (\\d+) \\+ l\\.x\\) \\* (\\d+);');
    const [win] = get(slot, 'return q\\.y \\* (\\d+) \\+ q\\.x;');
    if (words !== 13 || !/let at = ci \+ 1 \+ d \* 3;/.test(meet) || !/let face = ca \+ select\(0\.0, REFL_C, sg < 0\.0\);/.test(meet)) return null;
    if (!/r\.layer = i32\(w0 & 255u\);/.test(meet) || !/r\.org = vec2f\(f32\(\(\(w0 >> 8u\) & 31u\) \* 8u\), f32\(\(\(w0 >> 13u\) & 31u\) \* 8u\)\);/.test(meet)) return null;
    const [colW, lastCol] = get(meet, 'var col = clamp\\(i32\\(\\(ob \\+ db \\* t - cb\\) / #\\), 0, (\\d+)\\);');
    const [depthQ] = get(meet, 't = \\(face \\+ sg \\* reflByte\\(w1, col\\) \\* # - oa\\) \\* k;');
    const [topQ] = get(meet, 'let top = reflByte\\(w2, col\\) \\* #;');
    const [cpx] = get(meet, 'r\\.size = vec2f\\(nk \\* #, rows\\);');
    const [px] = get(meet, 'r\\.uv = vec2f\\(\\(ob \\+ db \\* t - cb\\) \\* # - k0');
    const [high] = get(look, 'if \\(p\\.y \\+ R\\.y \\* t0 - g > # && R\\.y > 0\\.0\\)');
    const [gn] = get(look, 'k\\.size = vec2f\\(#\\); k\\.kind = 4;');
    const [tile, gm] = get(look, 'k\\.uv = \\(q - vec2f\\(gc >> vec2u\\(\\d+u\\)\\) \\* #\\) \\* #;');
    const [gfoot] = get(look, 'foot = \\(eye \\+ blur \\* tg \\* 2\\.0\\) \\* #;');
    const [wfoot] = get(look, 'foot = \\(eye \\+ blur \\* k\\.t\\) \\* #;');
    const [map] = get(rel, 'let mp = reflB\\[(\\d+) \\+ layer\\]; let j = mp >> 8u;');
    const [aux, auxK, auxHi] = get(rel, 'let o = vec2f\\(f32\\(j & 3u\\), f32\\(j >> 2u\\)\\) \\* # \\+ clamp\\(at \\* #, vec2f\\(0\\.5\\), vec2f\\(#\\)\\);');
    const [inv] = get(rel, 'textureSampleLevel\\(reflT, shLin, o \\* #, i32\\(mp & 255u\\), max\\(0\\.0, log2\\(max\\(foot, #\\)\\) - #\\)\\)');
    const [auxA] = get(rel, 'let amb = max\\(x\\.b \\* x\\.b \\* #, 0\\.15\\);');
    const [ground] = get(rel, 'var resp = #;');
    const [range] = get(rel, 'c\\.a \\* reflU\\.k\\.g / #, 1e-3\\)');
    const [leaf] = get(rel, 'resp = #; n0 = 1\\.0;');
    const [wall] = get(rel, 'resp = # \\* \\(1\\.0 - 0\\.7 \\* glass\\);');
    const [sunY] = get(rel, '/ \\(reflU\\.l\\.rgb \\* #\\);');
    return { shift, mask, per, side, win, colW, lastCol, depthQ, topQ, cpx, px, high, gn, tile, gm, gfoot, wfoot, map, aux, auxK, auxHi, inv, auxA, ground, range, leaf, wall, sunY };
  } catch { return null; }
}

// ---------------------------------------------------------------- relighting edits by other plugins

/** Fingerprint of the reflRelight body that reads r-refl's field of shadows (wenv2-shade.js). */
const FIELD_RELIT = '67c2b819';

const NIGHT = '1.0 - smoothstep(0.03, 0.25, shLum(shU.amb.rgb) / shLum(reflU.a.rgb))';
const relightText = (M) => squash((M.fns.get('reflRelight')?.text ?? '').replace(/\/\/[^\n]*/g, ''));
/** Fingerprints of the reflRelight bodies lnRelit stands in for, numbers aside. */
const KNOWN_RELIT = new Set(['2fb85a35', '5f5fee3d', 'f2bac2cf']);
const print = (t) => { let h = 2166136261; for (const ch of t.replace(/(?<![\w.])\d+(?:\.\d+)?(?:e-?\d+)?/g, '#').replace(/[\s()]/g, '')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0).toString(16); };

/**
 * What lnRelit must carry from reflRelight: r-tod's ambient from the relit volume, its blend and its window level.
 * Null when reflRelight holds anything else unrecognized.
 */
function relit(M) {
  let t = relightText(M);
  const R = { amb: (e) => e, gain: (e) => e, night: NIGHT };
  const row = /var r = c\.rgb \* mix\(vec3f\(1\.0\), e1 \/ e0, select\((shU\.env\[\d+\])\.x, 1\.0, \1\.x < 0\.0\)\);/.exec(t);
  if (row) {
    const A = row[1];
    const a1 = /let a1 = rTodAmb\((amb \* \(0\.75 \* shU\.amb\.rgb \+ 0\.25 \* reflU\.a\.rgb \* min\(bounce, vec3f\(2\.0\)\)\)), a0, q \+ n \* 1\.5, n, fast\);/.exec(t);
    const nt = `let night = select(select(${A}.z, ${NIGHT}, ${A}.x < 0.0), reflU.n.x, reflU.n.x >= 0.0);`;
    if (!a1 || !t.includes(nt) || !M.fns.has('rTodAmb')) return null;
    t = t.replace(a1[0], `let a1 = ${a1[1]};`).replace(row[0], 'var r = c.rgb * (e1 / e0);').replace(nt, `let night = select(${NIGHT}, reflU.n.x, reflU.n.x >= 0.0);`);
    R.amb = (e) => `rTodAmb(${e}, a0, q + n * 1.5, n, false)`;
    R.gain = (e) => `mix(vec3f(1.0), ${e}, select(${A}.x, 1.0, ${A}.x < 0.0))`;
    R.night = `select(${A}.z, ${NIGHT}, ${A}.x < 0.0)`;
  }
  const id = print(t); R.field = id === FIELD_RELIT;
  if (R.field) { const gain = R.gain; R.gain = () => gain('gain'); }
  return R.field || KNOWN_RELIT.has(id) ? R : null;
}

// ---------------------------------------------------------------- relighting supplied by r-refl

/** Version of the contract under which r-refl supplies its own short relighting. r-refl reads this export. */
export const LEAN_RELIT = 1;
const OWN = 'reflLeanRelit', OWN_ARGS = 'vec4f,i32,vec2f,vec3f,vec3f,bool';

/**
 * r-refl's own short relighting as lnRelit, or null when the shader has none of this version.
 * r-refl owns its body and answers for carrying what other plugins change in reflRelight.
 */
function own(M) {
  const g = M.fns.get(OWN);
  if (!g || g.ret !== 'vec3f' || g.params.map((p) => p.type.replace(/\s/g, '')).join() !== OWN_ARGS) return null;
  return `fn lnRelit(c: vec4f, layer: i32, at: vec2f, q: vec3f, n: vec3f, leafy: bool) -> vec3f { return ${OWN}(c, layer, at, q, n, leafy); }`;
}

/** Defines `lnLook(p, R, rough, cover) -> vec3f` for points whose reflCover is above zero, or returns null. */
export function gridLook(M) {
  if (M.fns.has('reflCard')) return gridLook2(M);
  const K = layout(M), RL = K && relit(M);
  if (!RL) return null;
  const f = Object.fromEntries(Object.entries(K).map(([k, v]) => [k, fl(v)]));
  return /* wgsl */`
fn lnSlot(c: vec2i) -> i32 {
  let t = c >> vec2u(${K.shift}u); let q = t & vec2i(${K.win - 1}); let s = q.y * ${K.win} + q.x;
  return select(-1, s, all(t >= vec2i(reflU.w.xy)) && all(t <= vec2i(reflU.w.zw)) && reflGroundAt(s) > 0.5);
}
fn lnCell(s: i32, c: vec2i) -> i32 { let l = c & vec2i(${K.mask}); return (s * ${K.per} + l.y * ${K.side} + l.x) * 13; }
// r-refl's relighting, reduced: sun share and ambient from the relight map, walls square to their slab, mean sunlight.
fn lnRelit(c: vec4f, layer: i32, at: vec2f, q: vec3f, n: vec3f, leafy: bool) -> vec3f {
  let mp = reflB[${K.map} + layer]; let j = mp >> 8u;
  let o = vec2f(f32(j & 3u), f32(j >> 2u)) * ${f.aux} + clamp(at * ${f.auxK}, vec2f(0.5), vec2f(${f.auxHi}));
  let x = textureSampleLevel(reflT, shLin, o * ${f.inv}, i32(mp & 255u), 0.0).rgb;
  let L = shU.sun.xyz; let amb = max(x.b * ${f.auxA}, 0.15);
  let a0 = reflU.a.rgb * amb; let l0 = reflU.l.rgb * 0.31831;
  let d = vec2f(dot(n, REFL_SUN0), dot(n, L));
  let nl = select(max(d, vec2f(0.0)), vec2f(1.0, saturate(1.0 + 0.6 * (d.y - d.x))), leafy);
  let glass = select(sqrt(x.g), 0.0, n.y > 0.5);
  let resp = select(select(${f.wall} * (1.0 - 0.7 * glass), ${f.leaf}, leafy), ${f.ground}, n.y > 0.5);
  let sh = min(sqrt(x.r), 0.9); let r0 = sh / (1.0 - sh) * shLum(a0) / shLum(l0);
  let e0 = a0 + l0 * r0;
  let a1 = ${RL.amb(`amb * (0.75 * shU.amb.rgb + 0.25 * reflU.a.rgb * min(shU.light.rgb * (max(L.y, 0.0) * ${fl(1 / K.sunY)}) / reflU.l.rgb, vec3f(2.0)))`)};
  let away = smoothstep(0.9995, 0.94, dot(L, REFL_SUN0));
  let alb = max(shLum(c.rgb) / max(c.a * reflU.k.g * ${fl(1 / K.range)} * shLum(e0), 1e-6), 1e-3);
  let r1 = mix(r0 * min(nl.y / max(nl.x, 0.1), 2.0), nl.y * resp, away) * mix(1.0, clamp(alb, 0.08, 0.45) / alb, 0.7 * away);
  let night = select(${RL.night}, reflU.n.x, reflU.n.x >= 0.0);
  return c.rgb * ${RL.gain('((a1 + shU.light.rgb * (0.31831 * r1)) / e0)')} + vec3f(0.019, 0.014, 0.009) * (glass * night * c.a);
}
fn lnLook(p: vec3f, R: vec3f, rough: f32, cover: f32) -> vec3f {
  let blur = max(rough * rough * 1.2, max(shU.eye.w, 0.002));
  let eye = distance(p, shU.eye.xyz) * blur;
  var c = vec2i(floor(p.xz / REFL_C));
  var s = lnSlot(c); var ci = lnCell(s, c);
  let tg = select(1e6, max(p.y - bitcast<f32>(reflB[ci]), 0.05) / max(-R.y, 1e-3), R.y < -1e-3);
  let up = step(vec2f(0.0), R.xz); let sg = up * 2.0 - 1.0;
  let inv = 1.0 / max(abs(R.xz), vec2f(1e-4));
  var tn = ((vec2f(c) + up) * REFL_C - p.xz) * sg * inv;
  let dir = vec2i(1, 3) - vec2i(up);
  let ax0 = select(1, 0, inv.x <= inv.y); let probes = select(1, 2, max(inv.x, inv.y) < 6.0);
  let dim = reflDim(); let moved = reflMoved();
  var acc = vec4f(0.0); var t0 = 0.0; var i = 0; var taps = 0;
  loop {
    var hit = 0u; var t = tg; var hn = vec3f(0.0, 1.0, 0.0); var at = vec2f(0.0);
    while (hit == 0u && i < ${STEPS} && taps < 2 && s >= 0 && t0 < tg) {
      let t1 = min(min(tn.x, tn.y), tg);
      let g = bitcast<f32>(reflB[ci]) - p.y; let o = p.xz - vec2f(c) * REFL_C;
      if (R.y > 0.0 && R.y * t0 - g > ${f.high}) { i = ${STEPS}; break; }
      for (var k = 0; k < probes; k++) {
        let ax = ax0 ^ k; let w = ci + 1 + dir[ax] * 3; let w0 = reflB[w];
        if (w0 == 0u) { continue; }
        let ob = o[1 - ax]; let db = R.xz[1 - ax]; let iv = inv[ax];
        let f0 = ((1.0 - up[ax]) * REFL_C - o[ax]) * sg[ax] * iv; let kv = ${f.depthQ} * iv;
        let w1 = reflB[w + 1];
        var sh = u32(clamp(i32((ob + db * clamp(f0 + 127.5 * kv, t0, t1)) * ${fl(1 / K.colW)}), 0, ${K.lastCol})) << 3u;
        sh = u32(clamp(i32((ob + db * clamp(f0 + f32((w1 >> sh) & 255u) * kv, t0, t1)) * ${fl(1 / K.colW)}), 0, ${K.lastCol})) << 3u;
        let top = f32((reflB[w + 2] >> sh) & 255u) * ${f.topQ};
        let h = f0 + f32((w1 >> sh) & 255u) * kv;
        let slack = min(0.6 * iv, 1.8); let hc = clamp(h, t0, t1); let y = R.y * hc - g;
        if (top > 0.0 && h >= max(1.2 * iv, t0 - slack) && h <= t1 + slack && y <= top + 0.5 && hc < t) {
          hit = w0; t = hc; at = vec2f((ob + db * hc) * ${f.px}, y);
          hn = select(vec3f(0.0, 0.0, -sg.y), vec3f(-sg.x, 0.0, 0.0), ax == 0);
        }
      }
      let m = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), tn.x < tn.y);
      c += vec2i(m * sg); tn += m * inv * REFL_C; t0 = t1; i++;
      s = lnSlot(c); ci = lnCell(s, c);
    }
    let down = hit == 0u;
    let b = vec4f((vec4u(hit) >> vec4u(8u, 13u, 18u, 23u)) & vec4u(31u, 31u, 31u, 3u));
    var layer = i32(hit & 255u); var org = b.xy * 8.0; var size = vec2f(f32(((hit >> 25u) & 3u) + 1u) * ${f.cpx}, b.z * 8.0);
    var uv = vec2f(at.x - b.w * ${f.cpx}, size.y - reflRow(at.y)); var foot = (eye + blur * t) * ${f.wfoot};
    if (down) {
      if (tg > 400.0) { break; }
      let q = p.xz + R.xz * tg; let gs = lnSlot(vec2i(floor(q / REFL_C)));
      if (gs < 0) { acc += vec4f(dim, 1.0) * (1.0 - acc.a); break; }
      layer = i32(reflGroundAt(gs)) - 1; size = vec2f(${f.gn}); uv = fract(q / ${f.tile}) * ${f.gn}; foot = (eye + blur * t * 2.0) * ${f.gfoot};
    }
    var v = reflTap(layer, org, uv, size, foot);
    if (moved && v.a > 0.02) { v = vec4f(lnRelit(v, layer, org + clamp(uv, vec2f(0.0), size), p + R * t, hn, (hit >> 31u) == 1u), v.a); }
    v = select(v * min(1.0 / max(v.a, 0.02), 1.0 + 0.8 * smoothstep(0.15, 0.55, v.a)), vec4f(max(v.rgb, dim * 0.25), 1.0), down);
    acc += v * (1.0 - acc.a); taps++;
    if (acc.a > 0.9) { acc /= acc.a; break; }
  }
  acc += vec4f(dim, 1.0) * ((1.0 - acc.a) * saturate(0.5 - R.y / (blur * 2.0)));
  var r = acc.rgb;
  if (acc.a < 0.99 || cover < 1.0) {
    let sky = reflSky(R, rough);
    r = mix(mix(dim, sky, smoothstep(-0.05, 0.12, R.y)), r + sky * (1.0 - acc.a), cover);
  }
  return max(r, shU.amb.rgb * 0.08);
}
`;
}

/**
 * The same for the grid's second revision (heroes-3): slabs with interpolated depth that may reach past their cell,
 * and trees as upright cards listed per cell. Relighting keeps r-refl's sun probes.
 */
function gridLook2(M) {
  const mine = own(M), RL = mine ? {} : relit(M);
  if (!RL) return null;
  const T = (n) => squash((M.fns.get(n)?.text ?? '').replace(/\/\/[^\n]*/g, ''));
  const get = (t, re) => { const m = new RegExp(re.replaceAll('#', NUM)).exec(t); if (!m) throw new Error('grid'); return m.slice(1).map(Number); };
  const need = (t, ...parts) => { for (const p of parts) if (!t.includes(p)) throw new Error('grid'); };
  const cell = T('reflCell'), meet = T('reflMeet'), look = T('reflLook'), rel = T('reflRelight'), card = T('reflCard'), dep = T('reflDepth');
  if (!['reflRow', 'reflTap', 'reflMoved', 'reflDim', 'reflSky', 'reflGroundAt', 'reflOpen', ...(mine ? [] : ['reflSunVis'])].every((n) => M.fns.has(n))) return null;
  let K, city;
  try {
    const [shift] = get(cell, 'reflSlot\\(c >> vec2u\\((\\d+)u\\)\\)');
    const [mask] = get(cell, 'let l = c & vec2i\\((\\d+)\\);');
    const [per, side, words] = get(cell, 'return s \\* (\\d+) \\+ \\(l\\.y \\* (\\d+) \\+ l\\.x\\) \\* (\\d+);');
    const [win] = get(T('reflSlot'), 'return q\\.y \\* (\\d+) \\+ q\\.x;');
    if (words !== 14) return null;
    need(meet, 'let at = ci + 1 + d * 3;', 'let face = ca + select(0.0, REFL_C, sg < 0.0);', 'r.layer = i32(w0 & 255u);',
      'r.org = vec2f(f32(((w0 >> 8u) & 31u) * 8u), f32(((w0 >> 13u) & 31u) * 8u));', 'let rows = f32(((w0 >> 18u) & 31u) * 8u); let k0 = f32((w0 >> 23u) & 3u); let nk = f32(((w0 >> 25u) & 3u) + 1u);');
    const [colW, lastCol] = get(meet, 'let col = clamp\\(i32\\(floor\\(u / #\\)\\), 0, (\\d+)\\);');
    const [topQ] = get(meet, 'let top = reflByte\\(w2, col\\) \\* #;');
    const [cpx] = get(meet, 'r\\.size = vec2f\\(nk \\* #, rows\\);');
    const [px] = get(meet, 'r\\.uv = vec2f\\(\\(ob \\+ db \\* t - cb\\) \\* # - k0');
    const [u0, u1] = get(meet, 'if \\(t < 1\\.2 \\* inv \\|\\| ub < # \\|\\| ub > # \\|\\| t > tg\\)');
    const [dSpan, dOff, dLo, dHi] = get(dep, 'let d = clamp\\(unpack4x8unorm\\(w\\) \\* # - #, vec4f\\(#\\), vec4f\\(#\\)\\);');
    const [high] = get(look, 'if \\(p\\.y \\+ R\\.y \\* t0 - g > # && R\\.y > 0\\.0\\)');
    const [gn] = get(look, 'k\\.size = vec2f\\(#\\); k\\.kind = 4;');
    const [tile] = get(look, 'k\\.uv = \\(q - vec2f\\(gc >> vec2u\\(\\d+u\\)\\) \\* #\\) \\* #;');
    const [gfoot] = get(look, 'foot = \\(eye \\+ blur \\* tg \\* 2\\.0\\) \\* #;');
    const [wfoot, least] = get(look, 'foot = max\\(\\(eye \\+ blur \\* k\\.t\\) \\* # \\* slant, #\\);');
    need(look, 'let list = reflB[ci + 13];', 'let n = (list >> ((e - 1u) * 10u)) & 1023u;', 'e < select(4u, 1u, list == 0u)');
    city = /let back = mix\(REFL_FLOOR \* open, (vec3f\([-\d., ]+\)) \* open, smoothstep\(-0\.06, 0\.0, R\.y\)\); acc \+= vec4f\(back, 1\.0\) \* \(\(1\.0 - acc\.a\) \* \(1\.0 - smoothstep\(0\.02, 0\.09 \+ blur, R\.y\)\)\);/.exec(look)?.[1];
    if (!city) return null;
    const [cards] = get(card, 'let i = base \\+ (\\d+) \\+ i32\\(n - 1u\\) \\* 4;');
    const [kSpan, kEdge] = get(card, 'let c = at \\+ unpack2x16unorm\\(reflB\\[i \\+ 1\\]\\) \\* # - #;');
    const [kpx, kpx2] = get(card, 'let px = select\\(#, #, \\(k0 & 67108864u\\) != 0u\\);');
    need(card, 'let size = vec2f(f32(((k0 >> 18u) & 15u) * 8u), f32(((k0 >> 22u) & 15u) * 8u));', 'let g = unpack4x8unorm(reflB[i + 3]) * 2.0;');
    let relK = {};
    if (!mine) {
      const [map] = get(rel, 'let mp = reflB\\[(\\d+) \\+ layer\\]; let j = mp >> 8u;');
      const [aux, auxK, auxHi] = get(rel, 'let o = vec2f\\(f32\\(j & 3u\\), f32\\(j >> 2u\\)\\) \\* # \\+ clamp\\(at \\* #, vec2f\\(0\\.5\\), vec2f\\(#\\)\\);');
      const [inv] = get(rel, 'textureSampleLevel\\(reflT, shLin, o \\* #, i32\\(mp & 255u\\)');
      const [auxA] = get(rel, 'let amb = max\\(x\\.b \\* x\\.b \\* #, 0\\.15\\);');
      const [ground] = get(rel, 'var resp = #;');
      const [range] = get(rel, 'c\\.a \\* reflU\\.k\\.g / #, 1e-3\\)');
      const [leaf] = get(rel, 'if \\(kind == 5\\) \\{ resp = #; n0 = 1\\.0; n1 = 1\\.0; glass = 0\\.0; \\}');
      const [wall] = get(rel, 'resp = # \\* \\(1\\.0 - 0\\.7 \\* glass\\);');
      const [sunY] = get(rel, '/ \\(reflU\\.l\\.rgb \\* #\\);');
      const [wallK, litG, back] = RL.field ? get(rel, 'fresh = n1 \\* select\\(resp \\* #, #, kind == 4\\) \\* reflSunVis\\(q \\+ n \\* select\\(#,') : [1, ground, 2];
      const [keep] = RL.field ? get(rel, 'let k0 = pow\\(shLum\\(e0\\) / la, #\\);') : [1];
      relK = { wallK, litG, back, keep, map, aux, auxK, auxHi, inv, auxA, ground, range, leaf, wall, sunY };
    }
    K = { shift, mask, per, side, win, colW, lastCol, topQ, cpx, px, u0, u1, dSpan, dOff, dLo, dHi, high, gn, tile, gfoot, wfoot, least, cards, kSpan, kEdge, kpx, kpx2, ...relK };
  } catch { return null; }
  const f = Object.fromEntries(Object.entries(K).map(([k, v]) => [k, fl(v)]));
  const col = (u) => `clamp(i32(floor((${u}) * ${fl(1 / K.colW)})), 0, ${K.lastCol})`;
  return /* wgsl */`
fn lnSlot(c: vec2i) -> i32 {
  let t = c >> vec2u(${K.shift}u); let q = t & vec2i(${K.win - 1}); let s = q.y * ${K.win} + q.x;
  return select(-1, s, all(t >= vec2i(reflU.w.xy)) && all(t <= vec2i(reflU.w.zw)) && reflGroundAt(s) > 0.5);
}
fn lnCell(s: i32, c: vec2i) -> i32 { let l = c & vec2i(${K.mask}); return s * ${K.per} + (l.y * ${K.side} + l.x) * 14; }
${mine ?? `fn lnRelit(c: vec4f, layer: i32, at: vec2f, q: vec3f, n: vec3f, leafy: bool) -> vec3f {
  let mp = reflB[${K.map} + layer]; let j = mp >> 8u;
  let o = vec2f(f32(j & 3u), f32(j >> 2u)) * ${f.aux} + clamp(at * ${f.auxK}, vec2f(0.5), vec2f(${f.auxHi}));
  let x = textureSampleLevel(reflT, shLin, o * ${f.inv}, i32(mp & 255u), 0.0).rgb;
  let L = shU.sun.xyz; let amb = max(x.b * ${f.auxA}, 0.15);
  let a0 = reflU.a.rgb * amb; let l0 = reflU.l.rgb * 0.31831;
  let d = vec2f(dot(n, REFL_SUN0), dot(n, L));
  let nl = select(max(d, vec2f(0.0)), vec2f(1.0, saturate(1.0 + 0.6 * (d.y - d.x))), leafy);
  let down = n.y > 0.5 && !leafy;
  let glass = select(sqrt(x.g), 0.0, down || leafy);
  let resp = select(select(${f.wall} * (1.0 - 0.7 * glass), ${f.leaf}, leafy), ${f.ground}, down);
  let la = shLum(a0); let per = la / shLum(l0);
  let y = max(shLum(c.rgb) / max(c.a * reflU.k.g * ${fl(1 / K.range)}, 1e-3), 1e-3);
  var sh = sqrt(x.r);
  if (down) { sh = clamp(mix(sh, min(saturate(1.0 - 0.25 * la / y), nl.x * 1.3 / (per + nl.x * 1.3)), 0.8), sh - 0.5, sh + 0.5); }
  sh = clamp(sh, 0.0, 0.9); let r0 = sh / (1.0 - sh) * per;
  let e0 = a0 + l0 * r0;
  let a1 = ${RL.amb(`amb * (0.75 * shU.amb.rgb + 0.25 * reflU.a.rgb * min(shU.light.rgb * (max(L.y, 0.0) * ${fl(1 / K.sunY)}) / reflU.l.rgb, vec3f(2.0)))`)};
  let away = smoothstep(0.9995, 0.94, dot(L, REFL_SUN0));
  let alb = max(y / max(shLum(e0), 1e-3), 1e-3);
  var fresh = nl.y * resp;
${RL.field ? `  if (away > 0.0 && fresh > 0.01 && shLum(shU.light.rgb) > 0.05 * shLum(a1)) { fresh = nl.y * select(resp * ${f.wallK}, ${f.litG}, down) * reflSunVis(q + n * select(${f.back}, 0.0, down), L, down); }` : `  if (away > 0.0 && fresh > 0.01 && shLum(shU.light.rgb) > 0.05 * shLum(a1)) { fresh = mix(fresh, nl.y * max(resp, min(resp * 1.4, 1.0)) * reflSunVis(q + n * 2.0, L), select(0.8, 0.5, down)); }`}
${RL.field ? `  let r1 = mix(r0 * min(nl.y / max(nl.x, 0.1), 2.0), fresh, away);
  let lb = max(shLum(a1), 1e-5); let ls = shLum(shU.light.rgb); let k0 = pow(shLum(e0) / max(la, 1e-5), ${f.keep}); let k1 = pow(1.0 + ls * 0.31831 * r1 / lb, ${f.keep});
  let tint = shU.light.rgb / max(ls, 1e-4) / (reflU.l.rgb / shLum(reflU.l.rgb));
  let gain = mix((a1 + shU.light.rgb * (0.31831 * r1)) / e0, (a1 / a0) * (k1 / k0) * mix(vec3f(1.0), tint, 1.0 - 1.0 / k1), away);` : `  let r1 = mix(r0 * min(nl.y / max(nl.x, 0.1), 2.0), fresh, away) * mix(1.0, clamp(alb, 0.08, 0.45) / alb, 0.7 * away);`}
  let night = select(${RL.night}, reflU.n.x, reflU.n.x >= 0.0);
  return c.rgb * ${RL.gain('((a1 + shU.light.rgb * (0.31831 * r1)) / e0)')} + vec3f(0.019, 0.014, 0.009) * (glass * night * c.a);
}`}
fn lnLook(p: vec3f, R: vec3f, rough: f32, cover: f32) -> vec3f {
  let blur = max(rough * rough * 1.2, max(shU.eye.w, 0.002));
  let eye = distance(p, shU.eye.xyz) * blur;
  var c = vec2i(floor(p.xz / REFL_C));
  var s = lnSlot(c); var ci = lnCell(s, c);
  let tg = select(1e6, max(p.y - bitcast<f32>(reflB[ci]), 0.05) / max(-R.y, 1e-3), R.y < -1e-3);
  let up = step(vec2f(0.0), R.xz); let sg = up * 2.0 - 1.0;
  let inv = 1.0 / max(abs(R.xz), vec2f(1e-4));
  var tn = ((vec2f(c) + up) * REFL_C - p.xz) * sg * inv;
  let dir = vec2i(1, 3) - vec2i(up);
  let ax0 = select(1, 0, inv.x <= inv.y); let probes = select(1, 2, max(inv.x, inv.y) < 6.0);
  let hh = 1.0 / max(dot(R.xz, R.xz), 1e-4); let fw = R.xz * sqrt(hh);
  let open = reflOpen(); let dim = REFL_FLOOR * open; let moved = reflMoved();
  var acc = vec4f(0.0); var t0 = 0.0; var i = 0; var taps = 0; var after = -1.0;
  loop {
    var hit = 0u; var t = tg; var hn = vec3f(0.0, 1.0, 0.0); var uv = vec2f(0.0); var size = vec2f(${f.gn}); var gain = 1.0; var slant = 1.0;
    while (hit == 0u && i < ${STEPS} && taps < 3 && s >= 0 && t0 < tg) {
      let t1 = min(min(tn.x, tn.y), tg);
      let g = bitcast<f32>(reflB[ci]) - p.y; let o = p.xz - vec2f(c) * REFL_C;
      if (R.y > 0.0 && R.y * t0 - g > ${f.high}) { i = ${STEPS}; break; }
      for (var k = 0; k < probes; k++) {
        let ax = ax0 ^ k; let w = ci + 1 + dir[ax] * 3; let w0 = reflB[w];
        if (w0 == 0u) { continue; }
        let ob = o[1 - ax]; let db = R.xz[1 - ax]; let iv = min(inv[ax], 1000.0);
        let f0 = ((1.0 - up[ax]) * REFL_C - o[ax]) * sg[ax] * iv;
        let dp = clamp(unpack4x8unorm(reflB[w + 1]) * ${f.dSpan} - ${f.dOff}, vec4f(${f.dLo}), vec4f(${f.dHi})) * iv + f0;
        let tm = dp[${col('ob + db * clamp(f0 + REFL_C * 0.5 * iv, t0, t1)')}];
        let col = ${col('ob + db * clamp(tm, t0 - 0.5 * iv, t1 + 0.5 * iv)')};
        let top = f32((reflB[w + 2] >> (u32(col) * 8u)) & 255u) * ${f.topQ};
        let h = dp[col]; let ub = ob + db * h; let y = R.y * h - g;
        if (top > 0.0 && h >= max(1.2 * iv, after + 0.01) && ub >= ${f.u0} && ub <= ${f.u1} && h < t && y <= top + 0.5) {
          hit = w0; t = h; gain = 1.0; slant = sqrt(min(iv, 5.0));
          size = vec2f(f32(((w0 >> 25u) & 3u) + 1u) * ${f.cpx}, f32(((w0 >> 18u) & 31u) * 8u));
          uv = vec2f(ub * ${f.px} - f32((w0 >> 23u) & 3u) * ${f.cpx}, size.y - reflRow(y));
          hn = select(vec3f(0.0, 0.0, -sg.y), vec3f(-sg.x, 0.0, 0.0), ax == 0);
        }
      }
      var list = reflB[ci + 13];
      let corner = vec2f(c >> vec2u(${K.shift}u)) * ${f.tile} - ${f.kEdge} - p.xz;
      for (var e = 0; e < 3 && (list & 1023u) != 0u; e++) {
        let ki = s * ${K.per} + ${K.cards - 4} + i32(list & 1023u) * 4; list >>= 10u;
        let kc = corner + unpack2x16unorm(reflB[ki + 1]) * ${f.kSpan};
        let h = dot(kc, R.xz) * hh;
        if (h < max(max(t0, 1.5), after + 0.01) || h >= min(t1, t)) { continue; }
        let k0 = reflB[ki];
        let kp = select(${f.kpx}, ${f.kpx2}, (k0 & 67108864u) != 0u);
        let ks = vec2f(vec2u(k0 >> 18u, k0 >> 22u) & vec2u(15u)) * 8.0;
        let ku = vec2f(dot(R.xz * h - kc, vec2f(-fw.y, fw.x)) * kp + ks.x * 0.5, ks.y - (p.y + R.y * h - bitcast<f32>(reflB[ki + 2])) * kp);
        if (any(ku < vec2f(0.0)) || any(ku >= ks)) { continue; }
        let kg = unpack4x8unorm(reflB[ki + 3]) * 2.0;
        gain = dot(fw * fw, mix(kg.yw, kg.xz, up));
        hit = k0 | 0x80000000u; t = h; uv = ku; size = ks; slant = 1.0; hn = vec3f(0.0, 1.0, 0.0);
      }
      // After a hit the same cell is searched again beyond it.
      if (hit != 0u) { after = t; break; }
      let m = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), tn.x < tn.y);
      c += vec2i(m * sg); tn += m * inv * REFL_C; t0 = t1; i++;
      s = lnSlot(c); ci = lnCell(s, c);
    }
    let down = hit == 0u;
    var layer = i32(hit & 255u); var org = vec2f(vec2u(hit >> 8u, hit >> 13u) & vec2u(31u)) * 8.0;
    var foot = max((eye + blur * t) * ${f.wfoot} * slant, ${f.least});
    if (down) {
      if (tg > 400.0) { break; }
      let q = p.xz + R.xz * tg; let gs = lnSlot(vec2i(floor(q / REFL_C)));
      if (gs < 0) { acc += vec4f(dim, 1.0) * (1.0 - acc.a); break; }
      layer = i32(reflGroundAt(gs)) - 1; uv = fract(q / ${f.tile}) * ${f.gn}; foot = (eye + blur * t * 2.0) * ${f.gfoot};
    }
    var v = reflTap(layer, org, uv, size, foot);
    v = vec4f(v.rgb * gain, v.a);
    if (moved && v.a > 0.02) { v = vec4f(lnRelit(v, layer, org + clamp(uv, vec2f(0.0), size), p + R * t, hn, (hit >> 31u) == 1u), v.a); }
    taps += select(2, 1, v.a < 0.5);
    v = select(v * min(1.0 / max(v.a, 0.02), 1.0 + 0.6 * smoothstep(0.2, 0.6, v.a)), vec4f(max(v.rgb, dim * 0.25), 1.0), down);
    acc += v * (1.0 - acc.a);
    if (acc.a > 0.9) { acc /= acc.a; break; }
  }
  acc += vec4f(mix(dim, ${city} * open, smoothstep(-0.06, 0.0, R.y)), 1.0) * ((1.0 - acc.a) * (1.0 - smoothstep(0.02, 0.09 + blur, R.y)));
  var r = acc.rgb;
  if (acc.a < 0.99 || cover < 1.0) {
    let sky = reflSky(R, rough);
    r = mix(mix(dim, sky, smoothstep(-0.05, 0.12, R.y)), r + sky * (1.0 - acc.a), cover);
  }
  return max(r, shU.amb.rgb * 0.08);
}
`;
}
