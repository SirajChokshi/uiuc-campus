// A depth-prepassed cutout pipeline runs the same fragment code as the opaque pipeline of its materials. On Metal
// culling and depth testing live outside the pipeline state, so when both use one entry point of one module the
// second costs nothing on first use. Here the cutout pipeline takes the opaque pipeline's module when that module
// covers all of its material families and is barely larger.

import { tagFams } from './ultra/ufast-wgsl.js';

const GROW = 0.05; // most extra code the cutout side may carry
const TAG = /\/\/fams:([\d,]+);/;
const body = (code, name) => {
  const m = new RegExp(`@fragment\\s+fn\\s+${name}\\s*(\\((?:[^()]|\\([^()]*\\))*\\)\\s*->[^{]*)\\{([\\s\\S]*?)\\n\\}`).exec(code);
  return m && (m[1] + m[2]).replace(/\s+/g, ' ');
};
/** Whether ufEq does exactly what slOpaque does. */
export function same(code) {
  const o = body(code, 'slOpaque'), e = body(code, 'ufEq');
  if (!o || !e) return false;
  const flat = e.replace(/let s = (slSurf\([^;]*\)); return (.*)\(s, o\.clip\.xy\)/, 'return $2($1, o.clip.xy)');
  return flat === o;
}
const live = (code) => code.length;

export function twinCuts(app, codeOf, info) {
  const d = app.device, make = d.createRenderPipelineAsync, solid = [], held = [];
  tagFams.on = true;
  info.twins = 0;
  const read = (desc) => {
    const f = desc?.fragment;
    if (!f || desc.vertex?.module !== f.module || f.constants || desc.vertex.constants) return null;
    const code = codeOf(desc), m = code && TAG.exec(code);
    if (!m) return null;
    // Everything around the specialized code must agree.
    const frame = JSON.stringify([desc.fragment.targets, desc.depthStencil?.format, desc.multisample, desc.vertex.entryPoint, code.slice(m.index + m[0].length), /b$/.test(desc.label ?? '')]);
    return { desc, code, fams: m[1].split(',').map(Number), frame };
  };
  const size = (fams) => app.ufast?.info?.groups?.find((g) => { const l = g.fams.split(',').map(Number); return fams.every((x) => l.includes(x)); })?.size;
  const flush = () => {
    for (const h of held.splice(0)) {
      const C = h.C;
      let pick = null;
      for (const S of solid) {
        if (S.frame !== C.frame || S.desc.layout !== C.desc.layout || !C.fams.every((x) => S.fams.includes(x))) continue;
        if (S.fams.length !== C.fams.length && (live(S.code) - live(C.code)) > GROW * (size(S.fams) ?? 20000)) continue;
        pick = S; break;
      }
      let desc = C.desc;
      if (pick && same(pick.code)) {
        const mod = pick.desc.fragment.module;
        desc = { ...desc, vertex: { ...desc.vertex, module: mod }, fragment: { ...desc.fragment, module: mod, entryPoint: 'slOpaque' } };
        info.twins++;
      }
      try { make.call(d, desc).then(h.ok, h.no); } catch (e) { h.no(e); }
    }
  };
  d.createRenderPipelineAsync = function (desc) {
    const e = desc?.fragment?.entryPoint;
    if (e === 'slOpaque') { const S = read(desc); if (S) solid.push(S); }
    else if (e === 'ufEq') {
      const C = read(desc);
      if (C) return new Promise((ok, no) => { if (!held.length) setTimeout(flush, 0); held.push({ C, ok, no }); });
    }
    return make.call(this, desc);
  };
}
