// Indoor variants of the shaders gc-lean generates. Each edit recognizes the code it changes and leaves other code be.

import { read, reach } from '../ultra/ufast-wgsl.js';
import { edit, prune, squash } from './lean-wgsl.js';

function close(t, i) {
  for (let d = 1; i < t.length; i++) { if (t[i] === '{') d++; else if (t[i] === '}' && !--d) return i; }
  return -1;
}
/** Replaces the `if (...) { ... }` block whose head matches re, when it has no else. */
function cutIf(t, re, put = '') {
  const m = re.exec(t);
  if (!m) return t;
  const a = m.index + m[0].length, b = close(t, a);
  if (b < 0 || /^\s*else/.test(t.slice(b + 1))) return t;
  return t.slice(0, m.index) + put + t.slice(b + 1);
}

/** Brings a reach in to `to` metres, never further out than the source has it. */
const nearer = (t, re, name, to) => t.replace(re, (m, _, hi) => (+hi > to ? `let ${name} = ${to.toFixed(1)};` : m));

const SPLIT = /var rad: vec3f;\s*if \(rough > ([\d.]+)( && metal < 0\.5)?\) \{ (rad = amb \* [\s\S]*?\}) \} else \{ giLast = vec4f\(amb, giA\); giN = n; rad = vec3f\(0\.0\); if \(giNeedsEnv\(s, rough\)\) \{ rad = ([^;]*); \} rad = giReflect\(s, R, rough, rad\); \}/;
const TRACE = /\n\s*rad = (lnRefl\d+)\(s, R, rough, rad\);/;
const FULL = /let f = giRead\(R, ([\d.]+)\); let seen = select\(f\.a, 0\.0, R\.y < 0\.0\); let v = mix\(smoothstep\(0\.1, 0\.8, seen\), seen, saturate\(rough \* 1\.5\)\) \* smoothstep\(0\.0, 0\.1, R\.y\); let held = seen \* saturate\(R\.y \* 0\.5 \+ 0\.5\); let occ = clamp\(\(f\.rgb - giOpen\(R\) \* giU\.k\.rgb \* held \* 0\.8\) \/ max\(1\.0 - held, 0\.4\), f\.rgb \* 0\.3, f\.rgb \* 1\.5\); var r = mix\(mix\(occ, f\.rgb, v\), f\.rgb, smoothstep\(0\.35, 0\.8, rough\)\);/;
/** The same term in gi's low tier, which reads no face of its own. */
const CHEAP = /\{ return mix\(base, mix\(giLast\.rgb, base, giLast\.a \* [\d.]+\), cover\); \}$/;

/** gi's full reflection term, read straight from one face of the volume. */
const ONE = 'fn isOne(n: vec3f) -> vec4f { return giDone(giFace(giAxes(n).x), n); }\n';
const GLOSS = `fn isGloss(R: vec3f, rough: f32) -> vec3f {
  let f = isOne(R);
  let seen = select(f.a, 0.0, R.y < 0.0);
  let v = mix(smoothstep(0.1, 0.8, seen), seen, saturate(rough * 1.5)) * smoothstep(0.0, 0.1, R.y);
  let held = seen * saturate(R.y * 0.5 + 0.5);
  let occ = clamp((f.rgb - giOpen(R) * giU.k.rgb * held * 0.8) / max(1.0 - held, 0.4), f.rgb * 0.3, f.rgb * 1.5);
  return mix(mix(occ, f.rgb, v), f.rgb, smoothstep(0.35, 0.8, rough));
}
`;

const TAP = `let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2];
  if (dot(C.xyz, C.xyz) < 0.5) { return 1.0; }
  let ndl = -dot(nrm, C.xyz); let f = nrm * select(1.0, -1.0, ndl < 0.0); let an = abs(ndl); let slope = sqrt(saturate(1.0 - an * an));
  let p = pos - C.xyz * (D.z * (0.35 + 0.45 * min(slope / max(an, 0.02), 6.0)) + 0.002) + f * (D.z * (0.25 + 0.6 * slope));
  let st = vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w); let z = (dot(C.xyz, p) + C.w) / D.w;
  return saturate(fade + (1.0 - fade) * textureSampleCompareLevel(shCsm, shCmp, st, c, z));
`;

/**
 * o: { refl, sun, amb, surf, strong }. Returns { src, notes, size } or null when nothing applied.
 */
export function indoor(src, name, o) {
  const notes = [];
  let M = read(src), extra = '';
  const E = (fn, note, f) => { const [s, ch] = edit(src, fn, f); if (ch) { src = s; if (!notes.includes(note)) notes.push(note); } return ch; };
  const ev = M.fns.get('lnEval')?.text;
  if (!ev) return null;
  const ground = name === 'ground';

  // ---- reflections
  if (o.refl) {
    const full = squash(M.fns.get('giFullReflect')?.text ?? '');
    const handed = squash(M.fns.get('giHanded')?.text ?? '');
    const known = FULL.test(full) && handed === 'return 0.0;';
    const one = ['giDone', 'giFace', 'giAxes'].every((n) => M.fns.has(n));
    if (one) extra += ONE;
    const sp = SPLIT.exec(ev), tr = TRACE.exec(ev);
    if (sp && known && one) {
      const [, , metal, broad, env] = sp;
      const gloss = `rad = isGloss(R, rough); let cover = giIn * giU.m.z; if (cover < 1.0) { rad = mix(${env}, rad, cover); }`;
      let body;
      if (!metal) body = `var rad: vec3f;\n  { ${broad} }`;
      else body = `var rad: vec3f;\n  if (${o.strong ? 'metal < 0.5' : 'rough > 0.25 && metal < 0.5'}) { ${broad} } else { ${gloss} }`;
      if (body.includes('isGloss')) extra += GLOSS;
      E('lnEval', 'refl', (b) => b.replace(sp[0], body));
      // Seen through a window, gi's term stands in for the traced street.
      if (tr) E('lnEval', 'refl', (b) => b.replace(tr[0], ''));
    } else if (sp && handed === 'return 0.0;' && CHEAP.test(full)) {
      const [, , metal, broad] = sp, own = sp[0].slice(sp[0].lastIndexOf('{ giLast') + 2, -2);
      const body = !metal ? `var rad: vec3f;\n  { ${broad} }` : `var rad: vec3f;\n  if (${o.strong ? 'metal < 0.5' : 'rough > 0.25 && metal < 0.5'}) { ${broad} } else { ${own} }`;
      E('lnEval', 'refl', (b) => b.replace(sp[0], body));
      if (tr) E('lnEval', 'refl', (b) => b.replace(tr[0], ''));
    }
  }

  // ---- sun. Lawn shares the ground class's lookup and belongs to another lane.
  if (o.sun && !ground) {
    for (const fn of ['leafDapOne', 'leafDapUnder']) {
      E(fn, 'dapple', (b) => {
        const m = /\{\s*let rr = max\(H\.z \* 2\.0, 0\.05\);/.exec(b);
        if (!m || !/var other = select\(1\.0, 0\.0, z0 > back \+ 0\.8 && z0 < dp - bias\);\s*$/.test(b.slice(0, m.index))) return b;
        const end = close(b, m.index + 1);
        if (end < 0 || !/other = mix\(1\.0, lit \/ max\(seen, 1\.0\), saturate\(seen \* 0\.5\)\);\s*$/.test(b.slice(m.index, end))) return b;
        let t = b.slice(0, m.index) + b.slice(end + 1);
        t = nearer(t, /let reach = select\(([\d.]+), ([\d.]+), high\);/, 'reach', o.strong ? 30 : 45);
        return t;
      });
    }
    // One cascade, without dithering across seams.
    for (const fn of ['lnSunRaw', 'lnSun']) E(fn, 'sun', (b) => b.replace(/else if \(seam > [^\n]*?rshHolds\(c \+ 1, pos\)\) \{ c\+\+; D = shU\.csm\[c \* 4 \+ 3\]; \}/, ''));
    // Strong: one filtered tap. Without `let texel` gc-sun leaves this lookup as it is.
    if (o.strong) for (const fn of ['lnSunRaw', 'lnSun']) E(fn, 'tap', (b) => { const i = b.indexOf('let texel = D.z;'); return i < 0 ? b : b.slice(0, i) + TAP; });
  }

  // ---- ambient
  if (o.amb) {
    E('lnEval', 'amb', (b) => b.replace(/giRead\(n, ([\d.]+)\)/, (m, c) => (o.strong && extra ? 'isOne(n)' : +c < 0.3 ? 'giRead(n, 0.3)' : m)));
    if (o.strong) E('lnEval', 'amb', (b) => b.replace(/\n\s*amb \*= giChain\(s, s\.pos, n, geo\);/, '')
      .replace(/rad = amb \* mix\(clamp\(giAround\(R\)[^;]*;/, 'rad = amb;')
      .replace(/let gv = 0\.5 \/ max\(nl \* sqrt[^;]*;/, 'let gv = 0.25 / max(mix(2.0 * nl * nv, nl + nv, a), 1e-4);'));
  }

  // ---- surface detail
  if (o.surf) {
    E('matHeroSurface', 'surf', (b) => {
      let t = cutIf(b, /if \(?dist < [\d.]+ && facing < [\d.]+\)? \{/);
      t = cutIf(t, /if \(?high && layer <= 1 && look\.x > 0\.3\)? \{/);
      t = nearer(t, /let reach = select\(([\d.]+), ([\d.]+), high\);/, 'reach', o.strong ? 15 : 30);
      if (o.strong) t = nearer(t, /let far = select\(([\d.]+), ([\d.]+), high\);/, 'far', 60);
      return t;
    });
    E('matRoadGround', 'surf', (b) => {
      let t = b.replace(/if \(F\.c\.px > 0\.002\) \{ big = [^\n]*\} \}/, '');
      // The second, coarser grain layer; the first carries its share.
      t = t.replace(/let b = roadT\(roadL_ASPH, [^;]*\)\.z;\s*a = roadG\(\(t\.xy \* 2\.0 - 1\.0\) \* near, 1\.0 \+ \(\(t\.z \* t\.z \* 2\.0 - 1\.0\) \* ([\d.]+) \+ \(b \* b \* 2\.0 - 1\.0\) \* ([\d.]+)\) \* near,/,
        (_, x, y) => `a = roadG((t.xy * 2.0 - 1.0) * near, 1.0 + (t.z * t.z * 2.0 - 1.0) * ${Math.hypot(+x, +y).toFixed(3)} * near,`);
      return t;
    });
    E('matWalkSlab', 'surf', (b) => {
      let t = cutIf(b, /if \(?hi && fp < [\d.]+\)? \{/);
      t = t.replace('if (dist < 60.0) {', `if (dist < ${o.strong ? '20.0' : '35.0'}) {`).replace('dist < 50.0) {', `dist < ${o.strong ? '15.0' : '30.0'}) {`);
      return t;
    });
    E('matRoadStamps', 'surf', (b) => nearer(b, /let reach = select\(([\d.]+), ([\d.]+), true\);/, 'reach', o.strong ? 25 : 40));
    E('roadStamps', 'surf', (b) => nearer(b, /let reach = select\(([\d.]+), ([\d.]+), true\);/, 'reach', o.strong ? 25 : 40));
    if (o.strong) {
      E('lnEval', 'surf', (b) => b.replace(/let kcoat = [^;]*;/, 'let kcoat = 0.0;').replace(/let ksheen = [^;]*;/, 'let ksheen = 0.0;'));
      E('matWallShade', 'surf', (b) => b.replace(/let pj = vec2f\([^;]*;\s*let patch_ = [^;]*;/, 'let patch_ = 0.0;'));
      E('lnFs', 'surf', (b) => (name === 'hero' || name === 'plain' || name === 'props' ? b.replace(/\n\s*if \(o\.tex\.y != SL_NONE\) \{ let xy = lnTex\(o\.tex\.y[^\n]*/, '') : b));
    }
  }

  if (!notes.length) return null;
  // Outside the strong setting lnSun keeps its shape, so that gc-sun still joins it.
  const P = prune(src + '\n' + extra, ['lnVs', 'lnFs']).src;
  M = read(P); let size = 0;
  for (const n of reach(M, ['surface', 'light'])) size += M.fns.get(n).text.length;
  return { src: P, notes, size };
}
