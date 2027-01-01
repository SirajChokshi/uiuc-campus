

import { read, reach } from '../ultra/ufast-wgsl.js';
import { squash, redefine, edit } from './lean-wgsl.js';

const TOD = /^\s*return (rTodShade)\((\w+)\(([^()]*)\)\);\s*$/;
const SOFT = /\((\w+_ANGLE) \* \(1\.0 \+ shU\.env\[\d+\]\.y\)\)/g;

const BARE = /^\s*return (\w+Tod)\(([^()]*)\);\s*$/;

export function wrapped(M, name) {
  const t = M.fns.get(name)?.text ?? '', m = TOD.exec(t);
  if (m) return M.fns.has(m[2]) && M.fns.has(m[1]) ? { term: m[1], inner: m[2] } : null;
  const b = BARE.exec(t);
  return b && M.fns.has(b[1]) ? { term: '', inner: b[1] } : null;
}

export const reads = (src) => /shU\.env\[/.test(src);

export function atHome(src) {
  const M = read(src), map = {};
  for (const f of M.fns.values()) {
    if (!f.params.length && f.ret === 'bool' && /^return shU\.env\[\d+\]\.[xyzw] > 0(\.0|\.5)?;$/.test(squash(f.text))) map[f.name] = `fn ${f.name}() -> bool { return false; }`;
    const w = wrapped(M, f.name);
    if (w?.term) map[f.name] = `fn ${f.name}(${f.args}) -> f32 { return ${w.inner}(${TOD.exec(f.text)[3]}); }`;
  }
  return redefine(src, map).replace(SOFT, '$1')
    .replace(/shU\.env\[\d+\]\.[xyzw] >= 1\.0 \|\| /g, '')
    .replace(/ \* \(1\.0 - shU\.env\[\d+\]\.[xyzw]\)/g, '');
}

export function forClass(src, fams) {
  if (!fams.includes(3) && /fn rnLampMark\(s: Surf, g: vec4f\) -> vec4f \{\s*let fam = s\.family & 255u;\s*if \(fam != 3u\) \{ return g; \}/.test(src)) {
    return edit(src, 'light', (b) => b.replace(/if \(?rnOn\(\)\)? \{\s*uG1 = rnLampMark\(s, uG1\);\s*\}/, ''))[0];
  }
  return src;
}

export function unfit(M, out) {
  const env = new Set();
  const memo = new Map();
  const dep = (n) => {
    if (memo.has(n)) return memo.get(n);
    memo.set(n, false);
    const f = M.fns.get(n);
    const v = !!f && (/shU\.env\b/.test(f.text) || [...f.calls].some(dep));
    memo.set(n, v); return v;
  };
  for (const n of reach(M, ['surface', 'light'])) if (dep(n)) env.add(n);
  if (!env.size) return '';
  if (/shU\.env\b/.test(M.fns.get('shEval').text)) return 'shEval reads the environment';
  const O = read(out), kept = reach(O, ['lnFs']);

  const lost = new Set(), seen = new Set(), todo = ['surface', 'light'];
  const w = kept.has('lnSun') && wrapped(M, 'rshShadow');
  while (todo.length) {
    const n = todo.pop();
    if (seen.has(n) || !env.has(n) && n !== 'surface' && n !== 'light') continue;
    seen.add(n);
    const f = M.fns.get(n);
    if (/shU\.env\b/.test(f.text) && !kept.has(n)) lost.add(n);
    if (w && n === w.inner) continue;
    if (n === 'reflRadiance' && !kept.has('reflLook')) continue;
    if (n === 'shEval') { for (const c of f.calls) if (c !== 'shAround' && c !== 'shLeaves') todo.push(c); continue; }
    todo.push(...f.calls);
  }
  if (lost.size) return `${[...lost][0]} reads the environment`;
  return '';
}
