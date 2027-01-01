// Lets the shadow lookups follow strength and softness from a row of shU.env. A zero row changes nothing.
import { followWGSL } from './r-tod-leaf-dapple.js';

/** Index of the brace closing the body that opens at or after `from`. */
function close(code, from) {
  let d = 0;
  for (let i = code.indexOf('{', from); i < code.length; i++) {
    if (code[i] === '{') d++;
    else if (code[i] === '}' && --d === 0) return i;
  }
  return -1;
}

/** Routes fn `name` through `rTodShade`. */
function wrap(code, name) {
  const re = new RegExp(`fn ${name}\\(([^)]*)\\) -> f32 \\{`), m = re.exec(code);
  if (!m) return code;
  const end = close(code, m.index);
  if (end < 0) return code;
  const args = m[1].split(',').map((a) => a.split(':')[0].trim()).join(', ');
  return code.slice(0, m.index) + `fn ${name}Tod(${m[1]}) -> f32 {` + code.slice(m.index + m[0].length, end + 1)
    + `\nfn ${name}(${m[1]}) -> f32 { return rTodShade(${name}Tod(${args})); }\n` + code.slice(end + 1);
}

export const shadeWGSL = (row) => /* wgsl */`
/** Shadow strength: x of the row is the share taken away. */
fn rTodShade(v: f32) -> f32 { return v + (1.0 - v) * ${row}.x; }
`;

/** `row`: x share of strength removed, y extra softness. */
export function patchShade(code, row) {
  for (const k of ['RSH_ANGLE', 'SH_ANGLE']) {
    const def = new RegExp(`const ${k} = [^;]*;`).exec(code);
    if (!def) continue;
    const at = def.index + def[0].length;
    code = code.slice(0, at) + code.slice(at).replace(new RegExp(`\\b${k}\\b`, 'g'), `(${k} * (1.0 + ${row}.y))`);
  }
  for (const n of ['rshShadow', 'rshVis', 'shadeLeafQuick', 'shadeQuick', 'shShadow', 'shVis']) code = wrap(code, n);
  return code;
}

/** Fades the baked dapple by z of the row. */
export function patchDapple(code, row, L) {
  const own = followWGSL(code, row, L); if (own) return own;
  return code.replace('if (depth > reach || shU.light.w < 0.5 ||', `if (${row}.z >= 1.0 || depth > reach || shU.light.w < 0.5 ||`)
    .replace('let w = 1.0 - smoothstep(reach * 0.9, reach, depth);', `let w = (1.0 - smoothstep(reach * 0.9, reach, depth)) * (1.0 - ${row}.z);`);
}

/** Fades screen-space contact shadows by w of the row and skips their march once gone. */
export function patchContact(code, row) {
  const gone = `${row}.w`, keep = `(1.0 - ${gone})`;
  return code
    // The baseline's pass. r-shadow matches its condition to drop this march, so the facing it tests is what closes.
    .replace('let L = dirV(shU.sun.xyz); let ndl = dot(n, L);', `let L = dirV(shU.sun.xyz); let ndl = select(dot(n, L), -1.0, ${gone} >= 1.0);`)
    .replace(/out\.y = (h\.x[^;]*);/, `out.y = $1 * ${keep};`)
    // r-shadow's own pass.
    .replace('|| shU.light.w < 0.5) { return none; }', `|| shU.light.w < 0.5 || ${gone} >= 1.0) { return none; }`)
    .replace(/(hit \*= \(1\.0 - smoothstep\([^;]*);/, `$1 * ${keep};`);
}
