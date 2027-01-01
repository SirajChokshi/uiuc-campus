

const blank = (src) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
const HEAD = /(?:@\w+(?:\s*\([^)]*\))?\s*)*(\w+)(?:\s*<[^>]*>)?\s*(\w*)/y;
const ID = /(?<![.\w])([A-Za-z_]\w*)(\s*\()?/g;

function declarations(src) {
  const t = blank(src), out = new Map();
  let i = 0;
  while (i < t.length) {
    while (i < t.length && (t.charCodeAt(i) <= 32 || t[i] === ';')) i++;
    if (i >= t.length) break;
    HEAD.lastIndex = i;
    const head = HEAD.exec(t);
    if (!head) return null;
    const kind = head[1];
    let end;
    if (kind === 'fn' || kind === 'struct') {
      end = t.indexOf('{', i);
      if (end < 0) return null;
      for (let d = 1; d && ++end < t.length;) { const c = t.charCodeAt(end); if (c === 123) d++; else if (c === 125) d--; }
      end++;
    } else {
      end = t.indexOf(';', i);
      if (end < 0) return null;
      end++;
    }
    const text = t.slice(i, end);
    if (kind === 'enable' || kind === 'requires' || kind === 'diagnostic') out.set(`${kind}${i}`, { name: '', kind, text });
    else if (head[2] && kind !== 'const_assert') out.set(head[2], { name: head[2], kind, text });
    i = end;
  }
  return out;
}

const SITE = /let vis = shLit \* (\w+)\(at, geo, depth, px(, false)?\);/;

export function lend(src, extra, base) {
  const site = SITE.exec(src);
  if (!site) return null;
  const D = declarations(src);
  if (!D?.has(site[1])) return null;
  const call = `${site[1]}(pos, shU.sun.xyz, depth, px${site[2] ?? ''})`;
  const keep = new Set(), todo = [site[1], 'shU'];
  while (todo.length) {
    const n = todo.pop(), d = D.get(n);
    if (!d || keep.has(n)) continue;
    keep.add(n);
    const refs = d.kind === 'struct' ? d.text.replace(/\w+\s*:/g, ' ') : d.text;
    for (const [, k, open] of refs.matchAll(ID)) {
      const o = D.get(k);
      if (o && !keep.has(k) && (open || o.kind !== 'fn')) todo.push(k);
    }
  }
  const known = new Map([...base.map(([name, , entry]) => [name, { entry }]), ...extra.map((e) => [/(\w+)\s*:/.exec(e.decl)[1], { entry: e.entry, res: e.resource }])]);
  const bindings = [];
  let body = '', lead = '';
  for (const d of D.values()) {
    if (!d.name) { if (d.kind !== 'diagnostic') lead += d.text + '\n'; continue; }
    if (!keep.has(d.name)) continue;
    let t = d.text;
    if (/@group/.test(t) && d.kind === 'var') {
      const k = known.get(d.name);
      if (!k || k.entry.storageTexture || k.entry.buffer?.type === 'storage') return null;
      bindings.push({ name: d.name, decl: t.replace(/@\w+\s*\([^)]*\)\s*/g, '').replace(/;\s*$/, ''), ...k });
      continue;
    }
    if (d.name === 'rTodShade') t = 'fn rTodShade(v: f32) -> f32 { return v; }';
    if (d.kind === 'fn' && d.name.startsWith('leafDap')) t = t.replace(/if \(d < enter\) \{ return vec2f\(0\.0\); \}/, '$& moverSunTop = max(moverSunTop, d - enter);')
      .replace(/let foot = ([^;]+);/, 'let foot = max($1, moverSunFoot);');
    body += t + '\n';
  }
  if (/\b(dpdx|dpdy|fwidth|discard|textureSample)\b/.test(body)) return null;
  const entry = `var<private> moverSunTop: f32 = -1.0;\nvar<private> moverSunFoot: f32 = 0.0;\nfn moverSun(pos: vec3f, depth: f32, px: vec2f) -> f32 { moverSunTop = -1.0; return ${call}; }\n`;
  return {
    bindings,
    code: (main, first) => lead + bindings.map((b, i) => `@group(0) @binding(${first + i}) ${b.decl};\n`).join('') + body + entry + main,
  };
}
