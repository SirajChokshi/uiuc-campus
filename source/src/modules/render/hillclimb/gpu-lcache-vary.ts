import * as THREE from 'three/webgpu';
import type { N } from '../tsl.ts';

export const MOST = 16;

const STRUCT = /struct VaryingsStruct \{\n([^}]*)\n\};\nvar<private> varyings : VaryingsStruct;/;
const FRAGMENT = /@fragment\nfn main\( ([\s\S]*?) \) -> (\w+) \{\n/;
const SLOT = /^@location\( (\d+) \)( @interpolate\([^)]*\))? (\w+) : ([\w<>]+)$/;
const BUILTIN = /^(?:@invariant )?@builtin\( (\w+) \) (\w+) : (.+)$/;
const COUNTED = /^(front_facing|sample_index|sample_mask|primitive_index)$/;
const RETURN = '\treturn varyings;';

interface Varying { at: number; how: string; name: string; type: string; kind: string; width: number }
interface Pack { how: string; kind: string; used: number; parts: { v: Varying; from: number; width: number; src: number }[] }

const list = (s: string) => s.split(',\n').map((x) => x.trim()).filter(Boolean);

function parse(s: string): Varying | null {
  const m = SLOT.exec(s);
  if (!m) return null;
  const t = /^(?:vec([234])<)?(f32|i32|u32)>?$/.exec(m[4]);
  return { at: +m[1], how: m[2] ?? '', name: m[3], type: m[4], kind: t ? t[2] : '', width: t ? +(t[1] ?? 1) : 4 };
}

const lanes = (from: number, n: number) => 'xyzw'.slice(from, from + n);
const zero = (kind: string, n: number) => (n === 1 ? `${kind}( 0 )` : `vec${n}<${kind}>( 0 )`);

export function packVaryings(vs: string, fs: string, most = MOST): { vs: string; fs: string } | null {
  if (most === MOST && !vs.includes('@location( 12 )')) return null;
  const S = STRUCT.exec(vs), F = FRAGMENT.exec(fs);
  if (!S || !F || !vs.includes(RETURN)) return null;
  const out: Varying[] = [], rest: string[] = [], plain: string[] = [];
  for (const x of list(S[1])) {
    const v = parse(x);
    if (v) { out.push(v); plain.push(`${v.name} : ${v.type}`); continue; }
    const b = BUILTIN.exec(x);
    if (!b) return null;
    rest.push(x); plain.push(`${b[2]} : ${b[3]}`);
  }
  const taken = list(F[1]).filter((x) => COUNTED.test(BUILTIN.exec(x)?.[1] ?? '')).length;
  const room = most - taken;
  if (out.length <= room) return null;

  const kept = new Set(out), packs: Pack[] = [];
  const narrow = out.filter((v) => v.kind && v.width < 4).sort((a, b) => a.width - b.width || a.at - b.at);
  const count = () => kept.size + packs.length;
  for (const v of narrow) {
    if (!kept.has(v)) continue;
    let p = packs.find((q) => q.how === v.how && q.kind === v.kind && q.used + v.width <= 4);
    if (!p) {
      if (count() <= room) continue;
      const mate = narrow.find((w) => w !== v && kept.has(w) && w.how === v.how && w.kind === v.kind && w.width + v.width <= 4);
      if (!mate) continue;
      packs.push((p = { how: v.how, kind: v.kind, used: 0, parts: [] }));
      p.parts.push({ v, from: 0, width: v.width, src: 0 }); p.used = v.width; kept.delete(v);
      p.parts.push({ v: mate, from: p.used, width: mate.width, src: 0 }); p.used += mate.width; kept.delete(mate);
      continue;
    }
    if (count() <= room) break;
    p.parts.push({ v, from: p.used, width: v.width, src: 0 }); p.used += v.width; kept.delete(v);
  }
  while (count() > room) {
    const hosts = narrow.filter((v) => kept.has(v));
    let done = false;
    for (const v of hosts) {
      const same = (q: { how: string; kind: string }) => q.how === v.how && q.kind === v.kind;
      const open = packs.filter((q) => same(q) && q.used < 4), more = hosts.filter((w) => w !== v && same(w));
      if (open.reduce((n, q) => n + 4 - q.used, 0) + more.reduce((n, w) => n + 4 - w.width, 0) < v.width) continue;
      kept.delete(v);
      let src = 0;
      const fill = (q: Pack) => { const k = Math.min(4 - q.used, v.width - src); if (k <= 0) return; q.parts.push({ v, from: q.used, width: k, src }); q.used += k; src += k; };
      open.forEach(fill);
      for (const w of more) {
        if (src >= v.width) break;
        const q: Pack = { how: w.how, kind: w.kind, used: w.width, parts: [{ v: w, from: 0, width: w.width, src: 0 }] };
        packs.push(q); kept.delete(w); fill(q);
      }
      done = true; break;
    }
    if (!done) return null;
  }

  const decl: string[] = [], put: string[] = [], get: string[] = [], own: string[] = [];
  let i = 0;
  const slot = (how: string, name: string, type: string) => decl.push(`@location( ${i++} )${how} ${name} : ${type}`);
  for (const v of out) if (kept.has(v)) { slot(v.how, v.name, v.type); put.push(`varyings.${v.name} = lcIn.${v.name};`); }
  const back = new Map<Varying, string[]>();
  packs.forEach((p, k) => {
    const name = `lcPack${k}`;
    slot(p.how, name, `vec4<${p.kind}>`);
    const parts = p.parts.map(({ v, width, src }) => (width === v.width ? `lcIn.${v.name}` : `lcIn.${v.name}.${lanes(src, width)}`));
    if (p.used < 4) parts.push(zero(p.kind, 4 - p.used));
    put.push(`varyings.${name} = vec4<${p.kind}>( ${parts.join(', ')} );`);
    for (const { v, from, width } of p.parts) { const l = back.get(v) ?? []; l.push(`${name}.${lanes(from, width)}`); back.set(v, l); }
  });
  for (const [v, l] of back) { own.push(`var<private> ${v.name} : ${v.type};`); get.push(`${v.name} = ${l.length === 1 ? l[0] : `${v.type}( ${l.join(', ')} )`};`); }
  for (const x of rest) { const b = BUILTIN.exec(x)!; put.push(`varyings.${b[2]} = lcIn.${b[2]};`); }
  const lines = (a: string[]) => a.map((x) => `\t${x}\n`).join('');
  const io = (a: string[]) => a.join(',\n\t');
  const builtins = list(F[1]).filter((x) => !parse(x));

  return {
    vs: vs.replace(STRUCT, '').replace(/\bvaryings\./g, 'lcIn.')
      .replace('// varyings\n', () => `// varyings\nstruct LcVaryings {\n\t${io(plain)}\n};\nvar<private> lcIn : LcVaryings;\nstruct VaryingsStruct {\n\t${io([...decl, ...rest])}\n};\nvar<private> varyings : VaryingsStruct;`)
      .replace(RETURN, () => `${lines(put)}${RETURN}`),
    fs: fs.replace(FRAGMENT, (_, _m, r) => `${own.join('\n')}\n\n@fragment\nfn main( ${io([...decl, ...builtins])} ) -> ${r} {\n${lines(get)}`),
  };
}

export const packed = { shaders: 0 };
let hooked = false;

export function keepVaryings() {
  const P = (THREE as N).WGSLNodeBuilder?.prototype;
  if (hooked || typeof P?.buildCode !== 'function') return;
  hooked = true;
  const build = P.buildCode;
  P.buildCode = function (...a: N[]) {
    const r = build.apply(this, a);
    if (this.varyings?.length > MOST - 4 && typeof this.vertexShader === 'string' && typeof this.fragmentShader === 'string') {
      const made = packVaryings(this.vertexShader, this.fragmentShader);
      if (made) { this.vertexShader = made.vs; this.fragmentShader = made.fs; packed.shaders++; }
    }
    return r;
  };
}
