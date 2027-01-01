
import { sizer } from './first4-size.js';

const GROW = 1.08, TAG = /\/\/fams:([\d,]+);/;

export function guardTwins(d, codeOf, info) {
  const make = d.createRenderPipelineAsync, solid = [];
  info.untwinned = 0;
  const read = (desc) => {
    const code = codeOf(desc.fragment.module), m = code && TAG.exec(code);
    return m ? { code, fams: m[1].split(','), size: () => sizer(code)('slOpaque') } : null;
  };
  d.createRenderPipelineAsync = function (desc) {
    const e = desc?.fragment?.entryPoint;
    if (e === 'slOpaque') { const S = read(desc); if (S) solid.push(S); }
    else if (e === 'ufEq' && desc.vertex?.module === desc.fragment.module) {
      const C = read(desc), S = C && solid.find((S) => C.fams.every((f) => S.fams.includes(f)));
      if (S && S.fams.length > C.fams.length && S.size() > GROW * C.size()) {
        info.untwinned++;
        const module = d.createShaderModule({ label: desc.label ?? '', code: C.code.replace(TAG, '') });
        return make.call(this, { ...desc, vertex: { ...desc.vertex, module }, fragment: { ...desc.fragment, module } });
      }
    }
    return make.call(this, desc);
  };
}
