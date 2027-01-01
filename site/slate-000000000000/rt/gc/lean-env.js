// Time of day and weather (r-env and the plugins around it) as far as the lean shaders are concerned.
// Lamps, wet surfaces and fog are screen passes over the G-buffer and the sunlight tag, which lean writes as ufast
// does. What reaches the scenery shader is r-tod's shadow strength, softness and dapple fade.

import { read, reach } from '../ultra/ufast-wgsl.js';
import { squash, redefine, edit } from './lean-wgsl.js';

const TOD = /^\s*return (rTodShade)\((\w+)\(([^()]*)\)\);\s*$/;
const SOFT = /\((\w+_ANGLE) \* \(1\.0 \+ shU\.env\[\d+\]\.y\)\)/g;

const BARE = /^\s*return (\w+Tod)\(([^()]*)\);\s*$/;

/** The function behind r-tod's wrapper and the wrapper's strength term ('' at home), or null. */
export function wrapped(M, name) {
  const t = M.fns.get(name)?.text ?? '', m = TOD.exec(t);
  if (m) return M.fns.has(m[2]) && M.fns.has(m[1]) ? { term: m[1], inner: m[2] } : null;
  const b = BARE.exec(t);
  return b && M.fns.has(b[1]) ? { term: '', inner: b[1] } : null;
}

/** Whether the composed shader reads the environment rows at all. */
export const reads = (src) => /shU\.env\[/.test(src);

/** The shader as it behaves at 15:45 clear, where every environment row that gates code is zero. */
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

/** Drops environment code that can't act on the families of a class. */
export function forClass(src, fams) {
  // r-night marks foliage in the G-buffer.
  if (!fams.includes(3) && /fn rnLampMark\(s: Surf, g: vec4f\) -> vec4f \{\s*let fam = s\.family & 255u;\s*if \(fam != 3u\) \{ return g; \}/.test(src)) {
    return edit(src, 'light', (b) => b.replace(/if \(?rnOn\(\)\)? \{\s*uG1 = rnLampMark\(s, uG1\);\s*\}/, ''))[0];
  }
  return src;
}

/**
 * Why a built lean shader can't be trusted away from 15:45, or ''. `M` is the class's composed shader, `out` the
 * lean one. Code lean carries over keeps its environment reads; code lean replaced must have had none.
 */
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
  // Every reader the composed class reaches must still be reached. Readers below the filter lnSun replaces are
  // covered by it, and those only the car lacquer or leaves reach don't apply.
  const lost = new Set(), seen = new Set(), todo = ['surface', 'light'];
  const w = kept.has('lnSun') && wrapped(M, 'rshShadow');
  while (todo.length) {
    const n = todo.pop();
    if (seen.has(n) || !env.has(n) && n !== 'surface' && n !== 'light') continue;
    seen.add(n);
    const f = M.fns.get(n);
    if (/shU\.env\b/.test(f.text) && !kept.has(n)) lost.add(n);
    if (w && n === w.inner) continue;
    // lnRelit carries r-tod's terms, and classes that never trace have no use for them.
    if (n === 'reflRadiance' && !kept.has('reflLook')) continue;
    if (n === 'shEval') { for (const c of f.calls) if (c !== 'shAround' && c !== 'shLeaves') todo.push(c); continue; }
    todo.push(...f.calls);
  }
  if (lost.size) return `${[...lost][0]} reads the environment`;
  return '';
}
