// The lean lighting core: one response for opaque scenery, built from what the composed shEval of a class holds.

import { squash, text, flat, body, chain, idle, inner, privs } from './lean-wgsl.js';
import { leanRefl, liteHook, leanAmb, plainLoop } from './lean-look.js';
import { response, bounce, terms, direct } from './lean-mat.js';
import { names, unwrap } from './lean-shape.js';

// Top-level statements of shEval the core stands in for.
const KNOWN = [
  /^(let|var) (fam|rel|dist|V|depth|tr|n|alb|blades|L|geo|at|rough|metal|ao|ndv|nl|cls|turf|f0d|f0|diff|dfg|dd|ds|E|amb|r2|R|rad|key|Fd|Fm|id|w|is|lobe|col|share|tag)\b/,
  /^if \(?max\(alb\.r/, /^if \(?nl > 0\.0\)? \{/, /^if \(?\(?fam == 6u/, /^if \(?fam == 7u\)? \{/, /^if \(?turf > 0\.001\)?/, /^if \(?lobe < 0\.64/,
  /^uWeight = w;$/, /^return ShOut\(shAir\(col, rel, dist, tr\), tag\);$/,
  /^matOn = /, /^var mk: MatK;$/, /^if \(?!?matOn\)? \{/, /^dd = uHook_direct\(/, /^ds = vec3f\(0\.0\);$/,
  /^amb\.irr = uHook_ambient\(/, /^rad = uHook_reflect\(/, /^if \(?giNeedsEnv\(s, rough\)\)? \{/,
  /^var reflCoat = /, /^reflWeak = /, /^for \(var reflI = 0;/,
  /^let leafPlT = /, /^var leafPlVis = 0\.0;$/,
  /^(?:if \(?fam == 2u && cls <= 1u\)? \{ )?turf = shGreen\(alb\) \* /, /^if \(?furnSheen > 0\.01\)? \{/,
];

const LAWN = /^\{ let lc = leafPlTurf\(s, n, V, dist, depth, blades, leafPlVis\); return ShOut\(shAir\((lc(?: [+*] [^;]*)?), rel, dist, tr\), shMatte\(SH_TURF, (leafPlShare(?: \* [^;]*)?)\)\); \}$/;
/** Whether an expression of the lawn exit reads only what the core has at hand. */
export const lawnReads = (M, e) => names(e).every((n) => ['lc', 's', 'n', 'V', 'dist', 'depth', 'rel', 'blades', 'shU', 'leafPlShare', 'true', 'false'].includes(n) || M.fns.has(n) || BUILTIN.has(n));
const BUILTIN = new Set(['mix', 'max', 'min', 'clamp', 'saturate', 'smoothstep', 'step', 'select', 'vec3f', 'vec2f', 'vec4f', 'f32', 'u32', 'dot', 'pow', 'abs', 'sqrt', 'exp', 'length', 'normalize']);
/** The lawn exit's colour and tag share as the core writes them. */
function lawnExit(M, t) {
  const m = LAWN.exec(t);
  if (!m || !lawnReads(M, m[1]) || !lawnReads(M, m[2])) throw new Error('lawn exit has another shape');
  const fold = (e) => unwrap(e.replace(/select\(([^,()]+), [^,()]+, blades\)/g, '$1').replace(/(?<![.\w])blades\b/g, 'false'));
  const col = fold(m[1]), k = fold(m[2]).replace(/^leafPlShare \* 1\.0$/, 'leafPlShare');
  return { col, share: k };
}
const lawnCol = (X, emis) => (X.col === 'lc + s.emis' ? (emis ? X.col : 'lc') : X.col);
const statements = (M) => {
  const L = body(M, 'shEval');
  if (!L) throw new Error('shEval not understood');
  return flat(L).map((s) => ({ s, t: squash(text(M, s)) }));
};
const FINAL = /^\s*var o = shEval\(s, px\);\s*o\.col = uHook_final\(s, px, o\.col\);/;
/** Whether lighting ends in a `final` hook. */
export const hasFinal = (M) => FINAL.test((M.fns.get('uLight') ?? M.fns.get('light'))?.text ?? '');
function checkLight(M) {
  const light = M.fns.get('uLight') ?? M.fns.get('light');
  if (!light || !/^\s*let o = shEval\(s, px\);\s*if \(shU\.amb\.w > 0\.5\) \{\s*return shTag\(o\.col, px, o\.tag\);\s*\}\s*return o\.col;\s*$/.test(light.text.replace(FINAL, 'let o = shEval(s, px);'))) throw new Error('light has another shape: ' + squash(light?.text ?? '').slice(0, 120));
}

/** Whether the specialized shEval always ends in the lawn lighting, discarding what it worked out before. */
export const isLawn = (M) => { const S = statements(M); return LAWN.test(S.at(-1)?.t ?? ''); };

/** The lawn exit of shEval and the sun lookup feeding it. */
export function surveyLawn(M) {
  const S = statements(M);
  if (!isLawn(M)) throw new Error('no lawn lighting');
  for (const { t } of S.slice(0, -1)) if (!KNOWN.some((k) => k.test(t)) || /^return /.test(t)) throw new Error(`shEval holds ${t.slice(0, 70)}`);
  const all = S.map((x) => x.t).join('\n');
  const vis = /if \(?nl > 0\.0\)? \{ let vis = shLit \* ([^;]*); leafPlVis = vis;/.exec(all);
  if (!vis || !/var blades = false;/.test(all) || !/let at = \(?s\.pos\)?;/.test(all) || !/var n = normalize\(s\.n\);/.test(all)) throw new Error('lawn lighting has another shape');
  // Nothing thrown away may leave state the lawn reads.
  const reads = privs(M, ['leafPlTurf']).w;
  for (const c of M.fns.get('shEval').calls) if (c !== 'leafPlTurf' && c !== vis[1].split('(')[0] && c !== 'shAir' && !c.startsWith('sh')) {
    const w = [...privs(M, [c]).w];
    if (w.some((p) => !reads.has(p))) throw new Error(`${c} leaves state before the lawn`);
  }
  checkLight(M);
  terms(S, true);
  return { vis: vis[1], lawn: true, exit: lawnExit(M, S.at(-1).t) };
}

/** What the specialized shEval of a class is made of, or throws naming what is unknown. */
const MIXED = /^if \(?leafPlT\)? (\{ let lc = .*)$/;
export function survey(M, mixed = false) {
  let S = statements(M), exit = null;
  if (mixed) {
    // Lawn and other ground in one class: lawn leaves early.
    const i = S.findIndex((x) => MIXED.test(x.t) && LAWN.test(MIXED.exec(x.t)[1]));
    const all = S.map((x) => x.t).join('\n');
    const gate = /let leafPlT = \(blades \|\| \(s\.family == 2u && (.+) && true\)\) && true;/.exec(all);
    if (i < 0 || !gate || !lawnReads(M, gate[1]) || !/let vis = shLit \* [^;]*; leafPlVis = vis;/.test(all) || !/var blades = false;/.test(all)) throw new Error('no shared lawn exit');
    exit = { ...lawnExit(M, MIXED.exec(S[i].t)[1]), gate: gate[1] };
    S = S.filter((_, k) => k !== i);
  }
  for (const { t } of S) if (!KNOWN.some((k) => k.test(t))) throw new Error(`shEval holds ${t.slice(0, 70)}`);
  const all = S.map((x) => x.t).join('\n');
  const get = (re, what) => { const m = re.exec(all); if (!m && what) throw new Error(`shEval lacks ${what}`); return m; };
  const vis = get(/let vis = shLit \* ([^;]*);/, 'vis');
  const amb = get(/(?:let|var) amb = ([^;]*);/, 'amb')[1];
  get(/let col = dd \+ ds \+ id \+ is \+ s\.emis;/, 'col');
  // Which part of the direct light the sunlight tag counts.
  const sh = get(/let share = shLum\(\(?(dd|dd \+ ds|select\(dd, dd \+ ds, (?:true|false)\))\)?\) \/ max\(shLum\(col\), 1e-4\);/, 'known sunlight share')[1];
  get(/var id = amb\.irr \* shBounce\(ao, diff\) \* diff \/ SH_PI \* \(1\.0 - Fd\);/, 'id');
  get(/var w = Fm \* shBounce\(shSpecOcc\(ndv, ao, rough\), f0\);/, 'w');
  get(/let R = normalize\(mix\(reflect\(-V, n\), n, r2 \* r2\)\);/, 'R');
  const env = 'textureSampleLevel(shEnv, shLin, R, rough * 5.0).rgb * (1.0 - amb.hide * 0.6)';
  if (!all.includes(env)) throw new Error('shEval lacks the environment read');
  const on = get(/matOn = ([^;]*);/);
  checkLight(M);
  const { rough } = terms(S);
  if (on) direct(S);
  const K = on ? response(M, S.filter((x) => /^if \(?matOn\)? \{/.test(x.t)).map((x) => x.t), all) : null;
  for (const { t } of S) {
    if (/^for \(var reflI/.test(t) && !plainLoop(`var reflCoat = vec3f(0.0); reflWeak = false; ${t}`)) throw new Error('reflection loop has another shape');
    if (/^if \(?!matOn/.test(t) && !/^if \(?!matOn\)? \{ dd = uHook_direct\(s, n, V, E, dd \+ ds\); ds = vec3f\(0\.0\); \}$/.test(t)) throw new Error(`shEval holds ${t.slice(0, 70)}`);
  }
  // Green ground: grass by colour takes the stock response and the turf terms.
  const gr = get(/(?:^|\n)(if \(?fam == 2u && cls <= 1u\)? \{ )?turf = (shGreen\(alb\) \* [^;]*);/);
  const green = gr ? (gr[1] ? `select(0.0, ${gr[2]}, cls <= 1u)` : gr[2]) : null;
  let turf = null;
  const lacquer = get(/(?:^|\n)(if \(?furnSheen > 0\.01\)? \{[^\n]*)/)?.[1] ?? null;
  if (lacquer && !/let cw = furnWeight\(ndv, ao\); let keep = 1\.0 - cw \* 0\.4; dd \*= keep; id \*= keep; is = is \* keep \+ rad \* cw;/.test(lacquer)) throw new Error('furniture lacquer has another shape');
  if (green && /\bcls\b/.test(green)) get(/let cls = \(?s\.param & 255u\)?;/, 'cls');
  if (green) {
    const dir = get(/if \(?turf > 0\.0\)? \{ let d = rel\.xz; let az = dot\(d \/ max\(length\(d\), 2\.0\), normalize\(L\.xz \+ vec2f\(1e-5, 0\.0\)\)\); let f = saturate\(az\); dd \+= dd \* \((vec3f\([^)]*\)) \* \(f \* f \* f \* ([\d.]+)\) \+ saturate\(-az\) \* ([\d.]+) - ([\d.]+)\) \* turf \* (?:select\(([\d.]+), 1\.0, blades\)|([\d.]+)); \}/, 'turf response');
    get(/if \(?turf > 0\.001\)? \{ let g = shGreens\(dd, id, alb, s\.pos, dist, turf, 0u\); dd \*= g; id \*= g; \}/, 'turf grade');
    get(/var tag = shMatte\(select\(SH_SOLID, SH_TURF, turf > 0\.5\), share\);/, 'turf tag');
    get(/mix\(0\.04, 0\.02, turf\)/, 'turf f0');
    turf = { of: green, tint: dir[1], fw: dir[2], back: dir[3], off: dir[4], k: dir[5] ?? dir[6] };
  }
  const hooks = (k) => {
    if (!all.includes(`uHook_${k}(`)) return [];
    const c = chain(M, `uHook_${k}`);
    if (!c) throw new Error(`uHook_${k} not understood`);
    return c.filter((h) => !idle(M, h.f));
  };
  return {
    vis: vis[1], amb, env, mat: on ? on[1] : null, K, rough, exit, turf, lacquer, mixed, wholeSun: sh === 'dd + ds' || sh.endsWith('true)'),
    lobes: !!on && !/mk = matResolve\(rough\); \{ mk\.coat = 0\.0; mk\.sheen = 0\.0; \}/.test(all),
    needsEnv: /giNeedsEnv\(s, rough\)/.test(all),
    weak: get(/reflWeak = ([^;]*);/)?.[1] ?? null,
    reflect: hooks('reflect'), direct: hooks('direct'), ambient: hooks('ambient'),
    glossy: /lobe < 0\.64/.test(all), weight: /uWeight = w;/.test(all),
  };
}

// ---------------------------------------------------------------- response

const isTrace = (M, h) => /\breflRadiance\(/.test(M.fns.get(h.f).text);
/** The roughness from which a reflection hook returns its input, if it opens with such a guard. */
const cutoff = (M, h) => { const m = /^\s*if \(?rough >= ([\d.]+)/.exec(M.fns.get(h.f).text); return m ? +m[1] : null; };

/**
 * Builds `lnEval` for one class.
 * o: { metal, gloss (may fall under the reflection cutoff), coat, sheen, emis, open (ao is 1),
 *      level (faces up), lite (one-tap reflections), amb (lean ambient), air, sun (lean sources or null) }
 * Returns { code, notes }.
 */
const HEAD = `let rel = s.pos - shU.eye.xyz; let dist = length(rel); let V = -rel / max(dist, 1e-4);
  let depth = -(shU.view[0].z * s.pos.x + shU.view[1].z * s.pos.y + shU.view[2].z * s.pos.z + shU.view[3].z);`;

/** Points the sun lookup at lnSun. */
function sunOf(M, S, o, notes, lost) {
  let vis = S.vis, extra = '';
  if (o.sun) {
    const name = /^(\w+)\(/.exec(vis)?.[1];
    const target = name && inner(M, name);
    if (target === 'rshShadow') vis = vis.replace(/^\w+\(/, 'lnSun(');
    else if (name && M.fns.get(name)?.calls.has('rshShadow')) {
      const f = M.fns.get(name);
      extra += `fn lnVis(${f.args}) -> f32 {${f.text.replace(/\brshShadow\(/g, 'lnSun(')}}\n`;
      vis = vis.replace(/^\w+\(/, 'lnVis(');
    }
    if (/^ln(Sun|Vis)\(/.test(vis)) {
      // Surfaces never take the leaf filter.
      extra += /true\)/.test(vis) ? o.sun : o.sun.replace('if (leaf) { return shadeLeaf(pos, depth); }', '');
      notes.push('sun');
    } else lost.push('sun');
  }
  return { vis, extra };
}

/** `lnEval` for lawn: the sun lookup and the lawn's own lighting, without the response shEval discards. */
export function lawn(M, S, o) {
  const notes = [], lost = [];
  const { vis, extra: sun } = sunOf(M, S, o, notes, lost);
  let extra = sun;
  if (o.air) { extra += o.air; notes.push('air'); }
  const air = (c) => (o.air ? `lnAir(${c}, rel, dist)` : `shAir(${c}, rel, dist, shThrough(rel, dist))`);
  const lit = privs(M, ['surface']).w.has('shLit');
  const code = /* wgsl */`${extra}
fn lnEval(s: Surf, px: vec2f) -> ShOut {
  ${HEAD}
  let n = normalize(s.n);
  ${o.emis ? `let alb = max(s.albedo, vec3f(0.0));
  if (max(alb.r, max(alb.g, alb.b)) <= 0.0 && max(s.emis.r, max(s.emis.g, s.emis.b)) > 0.0) { return ShOut(${air('s.emis')}, shMatte(SH_UNLIT, 0.0)); }` : ''}
  let geo = shGeo; let at = s.pos;
  var sv = 0.0;
  if (dot(n, shU.sun.xyz) > 0.0${lit ? ' && shLit > 0.0' : ''}) { sv = ${lit ? 'shLit * ' : ''}${vis}; }
  let lc = leafPlTurf(s, n, V, dist, depth, false, sv);
  return ShOut(${air(lawnCol(S.exit, o.emis))}, shMatte(SH_TURF, ${S.exit.share}));
}
`;
  return { code, notes, lost };
}

export function core(M, S, o) {
  const notes = [], lost = [];
  const wrote = privs(M, ['surface']).w;
  const call = (h, args, base) => `${h.f}(${[...args, base].join(', ')})`;

  // ---- sun
  let { vis, extra } = sunOf(M, S, o, notes, lost);
  const lit = wrote.has('shLit');

  // ---- class values
  const mat = !!S.mat, Q = S.K ?? { comp: '0.05', top: '60.0' };
  const F90 = `(1.0 - ${Q.g0} * saturate((rough - ${Q.g1}) * ${Q.g2})) * saturate(kf0 * ${Q.g3})`;
  let K = '';
  const coat = mat && S.lobes && o.coat, sheen = mat && S.lobes && o.sheen;
  const tf = S.turf && { ...S.turf, of: /\bcls\b/.test(S.turf.of) ? S.turf.of.replace(/\bcls\b/g, '(s.param & 255u)') : S.turf.of };
  if (tf && o.metal) throw new Error('metal on green ground');
  const stockF = `let ems = 1.0 - (dfg.x + dfg.y); let favg = kf0 + (1.0 - kf0) / 21.0; let fs1 = kf0 * dfg.x + dfg.y;`;
  if (tf && mat) {
    K = `let turf = ${tf.of}; let green = turf > 0.0;
  let kb = matB(matClass); let kc = matC(matClass);
  let kf0 = select(kb.x, mix(0.04, 0.02, turf), green); let kdiff = kb.z * ${Q.dk};
  let f90 = select(${F90}, 1.0, green);
  ${stockF}
  let F = select(kf0 * dfg.x + dfg.y * f90, fs1 + fs1 * favg / (1.0 - ems * favg) * ems, green);`;
    if (coat || sheen || wrote.has('matF0') || wrote.has('matCavity')) throw new Error('green ground with lobes');
  } else if (tf) {
    K = `let turf = ${tf.of}; let kf0 = mix(0.04, 0.02, turf); let f90 = 1.0;
  ${stockF}
  let F = fs1 + fs1 * favg / (1.0 - ems * favg) * ems;`;
  } else if (mat) {
    K = `let kb = matB(matClass); let kc = matC(matClass);
  let kf0 = ${wrote.has('matF0') ? 'select(kb.x, matF0, matF0 >= 0.0)' : 'kb.x'}; let kdiff = kb.z * ${Q.dk}; let kmicro = max(kc.z, ${Q.micro});
  let kcoat = ${!coat ? '0.0' : wrote.has('matCoat') ? `min(select(kc.x, matCoat, matCoat >= 0.0), ${Q.cmax})` : Q.cmax === '1.0' ? 'kc.x' : `min(kc.x, ${Q.cmax})`};
  let ksheen = ${!sheen ? '0.0' : wrote.has('matSheen') ? `min(select(kc.y, matSheen, matSheen >= 0.0), ${Q.smax})` : Q.smax === '1.0' ? 'kc.y' : `min(kc.y, ${Q.smax})`};
  let f90 = ${F90};
  let F = kf0 * dfg.x + dfg.y * f90;`;
  } else {
    K = `let kf0 = 0.04; let f90 = 1.0;
  let ems = 1.0 - (dfg.x + dfg.y); let favg = 0.04 + 0.96 / 21.0; let fs1 = 0.04 * dfg.x + dfg.y;
  let F = fs1 + fs1 * favg / (1.0 - ems * favg) * ems;`;
  }
  const cav = mat && wrote.has('matCavity');

  // ---- direct
  const spreadM = `(1.0 + kd * select(sl, sl / max(max(nl, nv), ${Q.lo}), sl > 0.0)) / (1.0 + ${Q.norm} * kd) * (1.0 - F)`, spreadS = `(1.0 - (kf0 + (1.0 - kf0) * fr))`;
  const spread = tf && mat ? `select(${spreadM}, ${spreadS}, green)` : mat ? spreadM : spreadS;
  const T = o.metal ? 'vec3f' : 'f32';
  const hooksD = !mat || tf ? S.direct : [];
  const lac = S.lacquer;
  if (lac && !o.metal) throw new Error('furniture lacquer needs the full response');
  const needE = hooksD.length > 0 || !!lac;
  const direct = /* wgsl */`
  var dd = vec3f(0.0);${o.metal ? ' var ds = vec3f(0.0);' : ''}${needE ? ' var E = vec3f(0.0);' : ''}
  if (nl > 0.0) {
    ${S.mixed ? 'let sv = sv0;' : lit ? `var sv = shLit; if (sv > 0.0) { sv *= ${vis}; }` : `let sv = ${vis};`}
    let e = nl * sv;
    ${needE ? 'E = shU.light.rgb * e;' : ''}
    if (e > 0.0) {
      let H = normalize(L + V); let nh = saturate(dot(n, H));
      let u = 1.0 - saturate(dot(V, H)); let u2 = u * u; let fr = u2 * u2 * u;
      let a = rough * rough; let a2 = a * a;
      let q = nh * nh * (a2 - 1.0) + 1.0;
      let gv = 0.5 / max(nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 1e-6);
      let lobeD = a2 / (SH_PI * q * q) * gv;
      let comp = 1.0 / max(dfg.x + dfg.y, ${Q.comp}) - 1.0;
      ${mat ? `let kd = saturate((rough - ${Q.d0}) * ${Q.d1}) * kdiff; let sl = dot(L, V) - nl * nv;` : ''}
      var dk = ${spread} * 0.31830989;
      var sk = (f0 + (g90 - f0) * fr) * lobeD * (f0 * comp + 1.0);
      ${sheen ? `if (ksheen > 0.0) { let w3 = 1.0 - nh; sh3 = sqrt(diff) * ((w3 * w3 * w3) * ${Q.sh} / (4.0 * (nl + nv - nl * nv) + ${Q.shd}) * ksheen); dk *= 1.0 - ${Q.shk} * ksheen; }` : ''}
      ${coat ? `if (kcoat > 0.0) {
        let ca = matCoatRough * matCoatRough; let c2 = max(ca * ca, 1e-4); let fc = (0.04 + 0.96 * fr) * kcoat;
        let cq = nh * nh * (c2 - 1.0) + 1.0;
        let cv = 0.5 / max(nl * sqrt(c2 + (1.0 - c2) * nv * nv) + nv * sqrt(c2 + (1.0 - c2) * nl * nl), 1e-6);
        sk = sk * (1.0 - fc) + fc * (c2 / (SH_PI * cq * cq)) * cv; dk *= 1.0 - fc;
      }` : ''}
      let E1 = shU.light.rgb * (e${cav ? ' * mix(1.0, saturate(nl + 2.0 * matCavity * matCavity - 1.0), kmicro)' : ''});
      dd = E1 * diff * dk;
${tf ? `      if (turf > 0.0) { let az = dot(rel.xz / max(length(rel.xz), 2.0), normalize(L.xz + vec2f(1e-5, 0.0))); let fw = saturate(az); dd += dd * (${tf.tint} * (fw * fw * fw * ${tf.fw}) + saturate(-az) * ${tf.back} - ${tf.off}) * (turf * ${tf.k}); }
` : ''}      ${o.metal ? `ds = E1 * min(sk, vec3f(${Q.top}));` : `dsc = E1 * min(sk, ${Q.top});`}
      ${sheen ? 'sh3 *= E1;' : ''}
    }
  }
  ${hooksD.length ? `${mat ? 'if (green) { ' : ''}dd = ${hooksD.reduce((b, h) => call(h, ['s', 'n', 'V', 'E'], b), `dd + ${o.metal ? 'ds' : 'dsc'}`)}; ${o.metal ? 'ds = vec3f(0.0);' : 'dsc = vec3f(0.0);'}${mat ? ' }' : ''}` : ''}`;

  // ---- ambient and reflection
  const A = o.amb ? leanAmb(M, S, o.fams, o.level, o.metal) : null;
  if (A) notes.push('amb'); else if (o.amb && /^giStock\(/.test(S.amb)) lost.push('amb');
  const amb = A ? A.amb : `var amb = ${S.amb};\n` + S.ambient.map((h) => `  amb.irr = ${call(h, ['s', 'n'], 'amb.irr')};`).join('\n');
  const irr = A ? '(amb * SH_PI)' : 'amb.irr';
  const hooks = S.reflect.filter((h, i) => { if (A && i === 0) return false; const c = cutoff(M, h); return o.gloss || !o.lite || c === null; });
  const lite = o.lite && hooks.some((h) => isTrace(M, h)) ? leanRefl(M) : null;
  if (hooks.length + (A ? 1 : 0) < S.reflect.length) notes.push('norefl');
  let refl = '';
  hooks.forEach((h, i) => {
    let f = h.f;
    const fn = M.fns.get(f);
    const short = lite && isTrace(M, h) && liteHook(fn.text, lite);
    if (short) {
      f = `lnRefl${i}`;
      extra += lite.code + `fn ${f}(${fn.args}) -> vec3f {${short}}\n`;
      notes.push('lite');
    }
    refl += `\n  rad = ${f}(s, R, rough, rad);`;
  });
  if (o.lite && !notes.includes('lite') && hooks.some((h) => isTrace(M, h))) lost.push('refl');
  const weak = S.weak && hooks.some((h) => isTrace(M, h)) && !notes.includes('lite');
  let envRead = A ? A.rad : S.needsEnv ? `var rad = vec3f(0.0); if (giNeedsEnv(s, rough)) { rad = ${S.env}; }` : `var rad = ${S.env};`;
  // Where the trace replaces gi's term whole, that term needn't be read.
  const tr = hooks.length === 1 && notes.includes('lite') && squash(M.fns.get(hooks[0].f).text);
  const whole = tr && /^if \(?rough >= [\d.]+(?: \|\| false)?( \|\| reflSkipped)?\)? \{ return base; \}(?: let fam = s\.family & 255u;)? let k = \(1\.0 - smoothstep\(([\d.]+), [\d.]+, rough\)\) \* reflCover\(s\.pos\); if \(?k <= 0\.0\)? \{ return base; \} return mix\(base, reflRadiance\(s\.pos, R, rough\), k\);$/.exec(tr);
  if (A?.split && whole) envRead = `var rad = vec3f(0.0);\n  if (!(rough <= ${whole[2]}${whole[1] ? ' && !reflSkipped' : ''} && reflCover(s.pos) >= 1.0)) { ${envRead.replace('var rad: vec3f;', '')} }`;

  // ---- indirect
  const occ = (v, c) => (o.open ? `${T}(1.0)` : `lnOcc(${v}, ${c})`), B = bounce(M);
  extra += o.open ? '' : o.metal ? `fn lnOcc(v: f32, c: vec3f) -> vec3f { return shBounce(v, c); }\nfn lnOccD(v: f32, c: vec3f) -> vec3f { return shBounce(v, c); }\n`
    : `fn lnOcc(v: f32, c: f32) -> f32 { return ${B ? `max(v, ((v * (c * ${B.a0} - ${B.a1}) + (c * -${B.b0} + ${B.b1})) * v + (c * ${B.c0} + ${B.c1})) * v)` : 'shBounce(v, vec3f(c)).x'}; }\nfn lnOccD(v: f32, c: vec3f) -> vec3f { return shBounce(v, c); }\n`;
  const Fm = o.metal ? `mix(vec3f(F), shDfg(alb, dfg), metal)` : 'F';
  const indirect = /* wgsl */`
  var id = ${A ? 'amb' : 'amb.irr * 0.31830989'} * ${o.open ? '' : 'lnOccD(ao, diff) * '}diff * (1.0 - F);
  var w = ${Fm}${o.open ? '' : ` * ${occ('shSpecOcc(ndv, ao, rough)', 'f0')}`};
  ${coat ? `if (kcoat > 0.0) { let u = 1.0 - ndv; let u2 = u * u; let fc = (0.04 + 0.96 * u2 * u2 * u) * kcoat * mix(1.0, ${Q.cf}, saturate(matCoatRough * ${Q.cr})); id *= 1.0 - fc; w = w * (1.0 - fc) + ${T}(fc * ao); }` : ''}
  ${sheen ? `if (ksheen > 0.0) { let u = 1.0 - ndv; id = id * (1.0 - ${Q.ik} * ksheen) + ${irr} * sqrt(diff) * (ao * ksheen * (${Q.i0} + ${Q.i1} * u * u) * 0.31830989); }` : ''}`;

  const spec = (o.metal ? 'ds' : 'dsc') + (sheen ? ' + sh3' : '');
  let post = tf ? `\n  if (turf > 0.001) { let g = shGreens(dd, id, alb, s.pos, dist, turf, 0u); dd *= g; id *= g; }` : '';
  const lobe = lac ? 'lobe' : 'rough';
  // Furniture's lacquer, as composed.
  if (lac) {
    const known = new Set(['if', 'else', 'let', 'var', 'cw', 'keep', 'ndv', 'ao', 'dd', 'id', 'is', 'ds', 'rad', 'w', 'E', 'n', 'V', 'Fm', 'lobe', 'vec3f', 'furnSheen', 'furnCoat', 'furnWeight', 'furnGlint', 'shLum', 'max', 'mix']);
    const odd = lac.replace(/\b\d[\w.]*|\.\w+/g, '').match(/[A-Za-z_]\w*/g).find((x) => !known.has(x));
    if (odd) throw new Error(`furniture lacquer reads ${odd}`);
    post += `\n  var is = rad * w; var lobe = rough;${/\bFm\b/.test(lac) ? ` let Fm = ${Fm};` : ''}${sheen ? ' ds += sh3;' : ''} ${lac}`;
  }
  const wl = o.metal ? 'shLum(w)' : 'w';
  const tag = S.glossy ? `
  if (${lobe} < 0.64 && shU.misc.w > 0.5 && depth < 240.0) {
    let k = ${wl} * (1.0 - smoothstep(0.48, 0.64, ${lobe})) * (1.0 - smoothstep(156.0, 240.0, depth)) * shThrough(rel, dist);
    let q = u32(sqrt(saturate(k)) * 15.0 + 0.5);
    if (q > 0u) { tag = 512u | u32(saturate((${lobe} - 0.05) / 0.57) * 7.0 + 0.5) | (q << 3u) | (u32(saturate(share) * 3.0 + 0.5) << 7u); }
  }` : '';
  if (o.air) { extra += o.air; notes.push('air'); }
  const air = (c) => (o.air ? `lnAir(${c}, rel, dist)` : `shAir(${c}, rel, dist, shThrough(rel, dist))`);

  const early = S.mixed ? `
  var sv0 = 0.0;
  if (dot(n, L) > 0.0${lit ? ' && shLit > 0.0' : ''}) { sv0 = ${lit ? 'shLit * ' : ''}${vis}; }
  if (${S.exit.gate}) { let lc = leafPlTurf(s, n, V, dist, depth, false, sv0); return ShOut(${air(lawnCol(S.exit, o.emis))}, shMatte(SH_TURF, ${S.exit.share})); }` : '';
  const code = /* wgsl */`${extra}
fn lnEval(s: Surf, px: vec2f) -> ShOut {
  let fam = s.family & 255u;
  ${HEAD}
  let n = normalize(s.n);
  let alb = max(s.albedo, vec3f(0.0));
  ${o.emis ? `if (max(alb.r, max(alb.g, alb.b)) <= 0.0 && max(s.emis.r, max(s.emis.g, s.emis.b)) > 0.0) { return ShOut(${air('s.emis')}, shMatte(SH_UNLIT, 0.0)); }` : ''}
  let L = shU.sun.xyz;
  let geo = shGeo; let at = s.pos;${early}
  let rough = clamp(s.rough, ${S.rough}, 1.0);
  let metal = ${o.metal ? 'saturate(s.metal)' : '0.0'};
  let ao = ${o.open ? '1.0' : 'saturate(s.ao)'};
  let ndv = saturate(dot(n, V)); let nv = max(ndv, 1e-3); let nl = saturate(dot(n, L));
  let dfg = textureSampleLevel(shDfgT, shLin, vec2f(rough, ndv), 0.0).rg;
  ${K}
  let diff = ${o.metal ? 'alb * (1.0 - metal)' : 'alb'};
  let f0 = ${o.metal ? 'mix(vec3f(kf0), alb, metal)' : 'kf0'}; let g90 = ${o.metal ? 'mix(f90, 1.0, metal)' : 'f90'};
  ${o.metal ? '' : 'var dsc = vec3f(0.0);'}${sheen ? ' var sh3 = vec3f(0.0);' : ''}
  ${direct}
  ${amb}
  let r2 = rough * rough;
  let R = normalize(mix(reflect(-V, n), n, r2 * r2));
  ${envRead}${weak ? `\n  reflWeak = ${S.weak};` : ''}${refl}${weak ? '\n  reflWeak = false;' : ''}
  ${indirect}${post}
  ${S.weight && o.weight ? `uWeight = vec3f(w);` : ''}
  let col = dd + ${lac ? 'ds' : spec} + id + ${lac ? 'is' : 'rad * w'}${o.emis ? ' + s.emis' : ''};
  let share = shLum(${S.wholeSun ? `dd + ${lac ? 'ds' : spec}` : 'dd'}) / max(shLum(col), 1e-4);
  var tag = shMatte(${tf ? 'select(SH_SOLID, SH_TURF, turf > 0.5)' : 'SH_SOLID'}, share);${tag}
  return ShOut(${air('col')}, tag);
}
`;
  return { code, notes, lost };
}
