

const ENTRY = /@fragment\s+fn\s+(\w+)\s*(\((?:[^()]|\([^()]*\))*\)\s*->[^{]*)\{/g;

export function entries(code) {
  const out = new Map();
  for (const m of code.matchAll(ENTRY)) {
    let i = m.index + m[0].length, depth = 1;
    const from = i;
    for (; i < code.length && depth; i++) { if (code[i] === '{') depth++; else if (code[i] === '}') depth--; }
    out.set(m[1], `${m[2]}{${code.slice(from, i)}`.replace(/\s+/g, ' '));
  }
  return out;
}

export function twins(d, codeOf, info) {
  const make = d.createRenderPipelineAsync, seen = new Map(), parsed = new WeakMap();
  let on = true;
  info.twins = 0;
  d.createRenderPipelineAsync = function (desc) {
    const f = desc?.fragment, code = on && f?.entryPoint ? codeOf(f.module) : null;
    if (!code) return make.call(this, desc);
    let E = parsed.get(f.module);
    if (!E) parsed.set(f.module, (E = entries(code)));
    const body = E.get(f.entryPoint);
    if (body === undefined) return make.call(this, desc);
    const key = E.size === 1 ? code.replace(new RegExp(`(@fragment\\s+fn\\s+)${f.entryPoint}\\b`), '$1_') : f.module;
    let per = seen.get(key);
    if (!per) seen.set(key, (per = new Map()));
    const t = per.get(body);
    if (!t) { per.set(body, { module: f.module, entryPoint: f.entryPoint }); return make.call(this, desc); }
    if (t.module === f.module && t.entryPoint === f.entryPoint) return make.call(this, desc);
    info.twins++;
    const vertex = desc.vertex?.module === f.module && t.module !== f.module ? { ...desc.vertex, module: t.module } : desc.vertex;
    return make.call(this, { ...desc, vertex, fragment: { ...f, ...t } });
  };
  return () => { on = false; seen.clear(); };
}
