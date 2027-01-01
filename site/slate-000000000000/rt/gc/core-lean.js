// gc-core's vertex cuts for the pipelines gc-lean generates.
import { read, reach } from '../ultra/ufast-wgsl.js';
import { span, get, edit, swap } from './core-wgsl.js';
import { CALL, TAKE, PAST, movers, mixed, unmoved } from './core-vert.js';

const vary = (s, f) => s.replace(/struct LnO \{[^}]*\}/, f);
const drop = (s, name) => vary(s, (d) => d.replace(new RegExp(`, @location\\(\\d+\\) (?:@interpolate\\(flat\\) )?${name}: \\w+`), ''));
const retype = (s, name, was, now) => vary(s, (d) => swap(d, `${name}: ${was}`, `${name}: ${now}`));

function still(src) {
  unmoved(src);
  let s = swap(src, 'uMotion = uMotionOf(o.mA, o.mB);', '');
  s = swap(s, 'q.mA = o.uMvA; q.mB = o.uMvB;', '');
  s = swap(s, ' o.uMvA = uA; o.uMvB = uB;', '');
  s = drop(drop(s, 'mA'), 'mB').replace(/\s*@location\(\d+\) uMv[AB]: vec3f,/g, '');
  if (/\buMv[AB]\b|\b[oq]\.m[AB]\b/.test(s)) throw new Error('core: motion varyings read elsewhere');
  return s;
}

/** Whether code below the fragment entry may read field `f`. */
const reads = (t, f) => new RegExp(`\\.\\s*${f}\\b(?!\\s*=(?!=))`).test(t);

/** Flat varyings carry only the components something reads. */
function narrow(src) {
  const M = read(src);
  let below = '';
  for (const n of reach(M, ['lnFs'])) if (n !== 'lnFs') below += M.fns.get(n).text + '\n';
  // A surface or material built or copied whole could read anything.
  if (/\b(Surf|UMat)\s*\(/.test(below)) return src;
  let fs = get(src, 'lnFs'), vs = get(src, 'lnVs'), s = src;
  const own = fs.includes('uM.ok = true;');
  const need = (surf, mat) => (surf && reads(below, surf)) || (own && mat && reads(below, mat));

  // id: family and flags, extra, param, emission
  const ID = 'q.id = vec4u(mk.w, o.id.y, md.w, md.z);';
  if (vs.includes(ID) && !/\bo\.id\b(?!\.[xyzw]\b)/.test(fs)) {
    const cut = { x: ['', 'flags', 'mk.w'], y: ['extra', '', 'o.id.y'], z: ['param', '', 'md.w'], w: ['emis', 'emis', 'md.z'] };
    const zero = { x: 'uM.flags = o.id.x >> 8u;', y: 's.extra = o.id.y;', z: 's.param = o.id.z;', w: 'let em = unpack4x8unorm(o.id.w).rgb; let emc = em * em * 16.0;' };
    const none = { x: '', y: '', z: '', w: 'let emc = vec3f(0.0);' };
    for (const c of 'xyzw') if (!need(cut[c][0], cut[c][1])) fs = fs.replace(zero[c], none[c]);
    const used = [...'xyzw'].filter((c) => fs.includes(`o.id.${c}`));
    if (used.length < 4) {
      const T = used.length > 1 ? `vec${used.length}u` : 'u32';
      vs = vs.replace(ID, used.length ? `q.id = ${T}(${used.map((c) => cut[c][2]).join(', ')});` : '');
      fs = fs.replace(/\bo\.id\.([xyzw])\b/g, (_, c) => (used.length > 1 ? `o.id.${'xyzw'[used.indexOf(c)]}` : 'o.id'));
      s = used.length ? retype(s, 'id', 'vec4u', T) : drop(s, 'id');
    }
  }
  // pbr: roughness, metal, cutoff and an unused fourth
  const PBR = 'q.pbr = vec4f(bitcast<vec3f>(mk.xyz), 0.0);';
  if (vs.includes(PBR) && !/\bo\.pbr\b(?!\.[xyz]\b)/.test(fs)) {
    if (!need('', 'cutoff')) fs = fs.replace('uM.cutoff = o.pbr.z;', '');
    const T = fs.includes('o.pbr.z') ? 'vec3f' : 'vec2f';
    vs = vs.replace(PBR, `q.pbr = bitcast<${T}>(mk.${T === 'vec3f' ? 'xyz' : 'xy'});`);
    s = retype(s, 'pbr', 'vec4f', T);
  }
  if (own && vs.includes('q.sc = bitcast<vec2f>(md.xy);') && !need('', 'scale')) {
    fs = fs.replace('uM.scale = o.sc;', '');
    if (!/\bo\.sc\b/.test(fs)) { vs = vs.replace('q.sc = bitcast<vec2f>(md.xy);', ''); s = drop(s, 'sc'); }
  }
  // Texture slots the class never samples.
  const TEX = /q\.tex = vec4u\(([^;]*)\);/.exec(vs);
  if (TEX && !/\bo\.tex\b(?!\.[xyzw]\b)/.test(fs)) {
    const w = [...'xyzw'].map((c) => `lnPack(mt.${c})`), used = [...'xyzw'].filter((c) => fs.includes(`o.tex.${c}`));
    if (used.length && used.length < 4 && TEX[1] === w.join(', ')) {
      const T = used.length > 1 ? `vec${used.length}u` : 'u32';
      vs = vs.replace(TEX[0], `q.tex = ${T}(${used.map((c) => `lnPack(mt.${c})`).join(', ')});`);
      fs = fs.replace(/\bo\.tex\.([xyzw])\b/g, (_, c) => (used.length > 1 ? `o.tex.${'xyzw'[used.indexOf(c)]}` : 'o.tex'));
      s = retype(s, 'tex', 'vec4u', T);
    }
  }
  return edit(edit(s, 'lnVs', () => vs), 'lnFs', () => fs);
}

/** gc-lean has already removed the hooks its class never runs; what is left tells what can move. */
export function leanVertWGSL(src) {
  if (!span(src, 'lnVs') || !span(src, 'lnFs')) return src;
  let s = src;
  const vs = get(s, 'lnVs'), U = movers(s);
  const motion = vs.includes(CALL + PAST + TAKE), call = CALL + (motion ? PAST : '') + TAKE;
  if (U && vs.includes(call) && (motion || !/\buMvA\b/.test(vs))) {
    if (!U.tests.length) {
      s = edit(s, 'lnVs', (b) => swap(b.replace(call, ''), 'o.uv = mv.uv *', 'o.uv = bitcast<vec2f>(v.b.xy) *'));
      if (motion) s = still(s);
    } else s = mixed(s, 'lnVs', U.tests, U.hooks, motion, !U.wind, still);
  }
  return narrow(s);
}
