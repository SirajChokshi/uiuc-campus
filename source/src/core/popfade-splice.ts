import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { FADE_SECONDS } from './popfade-shader.ts';

type Any = any;
const T: Any = TSL, W: Any = THREE;

const BUFFERS = 8, ATTRIBUTES = 16, VARYINGS = 16;

const VARYING = /struct VaryingsStruct \{\n([^}]*)\n\};/;
const VERTEX = /@vertex\nfn main\( ([\s\S]*?) \) -> VaryingsStruct \{\n/;
const FRAGMENT = /@fragment\nfn main\( ([\s\S]*?) \) -> (\w+) \{\n/;
const OBJECT = /(struct objectStruct \{\n[^}]*?)\n(\};\n@binding\( \d+ \) @group\( \d+ \)\nvar<uniform> object : objectStruct;)/;
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

export function varyingsUsed(vs: string, fs: string) {
  const v = VARYING.exec(vs), f = FRAGMENT.exec(fs);
  if (!v || !f) return Infinity;
  const taken = count(f[1], /@builtin\s*\(\s*(front_facing|sample_index|sample_mask|primitive_index)\s*\)/g);
  return Math.max(count(v[1], /@location\s*\(/g), count(f[1], /@location\s*\(/g) + taken);
}

export function hasRoom(st: Any, attrs: Any[]) {
  const bufs = new Set(attrs.map((a) => a.data ?? a)).size;
  if (bufs >= BUFFERS || attrs.length >= ATTRIBUTES || (st.nodeAttributes?.length ?? 0) >= ATTRIBUTES) return false;
  if (!String(st.vertexShader).includes('@vertex')) return true;
  return varyingsUsed(st.vertexShader, st.fragmentShader) < VARYINGS;
}

const GRAIN = `fn popfadeCell( p : vec2<u32> ) -> u32 { let x = p.x & 1u; let y = p.y & 1u; return ( ( x ^ y ) << 1u ) | y; }
fn popfadeKeeps( at : vec2<f32>, code : f32 ) -> bool {
	let p = vec2<u32>( floor( at ) );
	let n = ( f32( popfadeCell( p ) * 16u + popfadeCell( p >> vec2<u32>( 1u ) ) * 4u + popfadeCell( p >> vec2<u32>( 2u ) ) ) + 0.5 ) / 64.0;
	return n >= code && n < code + 1.0;
}
`;
const TIMED = `fn popfadeTimed( stamp : f32, clock : f32 ) -> f32 {
	let t = floor( clamp( ( clock - abs( stamp ) ) / ${FADE_SECONDS.toFixed(4)}, 0.0, 1.0 ) * 4096.0 ) / 4096.0;
	return select( select( 0.0, t, stamp < 0.0 ), t - 1.0, stamp > 0.0 );
}
`;

const add = (list: string, more: string[]) => [list, ...more].filter((s) => s.trim() !== '').join(',\n\t');
const withUniform = (code: string, decl: string) => (OBJECT.test(code) ? code : code.replace('\n// uniforms\n', () => `\n// uniforms\n${decl}\n`)).replace(OBJECT, '$1,\n\tpopfade : f32\n$2');

export interface Splice { copies: boolean; blend: boolean; premultiplied?: boolean }

export function spliceCode(vs: string, fs: string, o: Splice): { vs: string; fs: string } | null {
  const decl = OBJECT.exec(vs)?.[0] ?? OBJECT.exec(fs)?.[0];
  const v = VERTEX.exec(vs), f = FRAGMENT.exec(fs), io = VARYING.exec(vs);
  if (!decl || !v || !f || !io || vs.includes('popfade')) return null;
  fs = withUniform(fs, decl);

  let code = 'object.popfade';
  const more: string[] = [];
  if (o.copies) {
    const a = count(v[1], /@location\s*\(/g), l = count(io[1], /@location\s*\(/g);
    const slot = `@location( ${l} ) @interpolate( flat ) popfadeCode : f32`;
    if (!vs.includes('\treturn varyings;')) return null;
    vs = withUniform(vs, decl)
      .replace(VARYING, (_, m) => `struct VaryingsStruct {\n${add(m.replace(/^\t/, ''), [slot]).replace(/^/, '\t')}\n};`)
      .replace(VERTEX, (_, m) => `${TIMED}\n@vertex\nfn main( ${add(m, [`@location( ${a} ) popfadeStamp : f32`])} ) -> VaryingsStruct {\n`)
      .replace('\treturn varyings;', '\tvaryings.popfadeCode = popfadeTimed( popfadeStamp, object.popfade );\n\treturn varyings;');
    more.push(slot);
    code = 'popfadeCode';
  }

  if (o.blend) {
    const out = new RegExp(`struct ${f[2]} \\{[^}]*?@location\\( 0 \\) (\\w+)\\s*:\\s*vec4<f32>`).exec(fs);
    const end = fs.lastIndexOf('\treturn output;');
    if (!out || end < 0) return null;
    const share = `( 1.0 - abs( ${code} ) )`, c = `output.${out[1]}`;
    const scale = o.premultiplied ? `${c} = ${c} * ${share};` : `${c} = vec4<f32>( ${c}.rgb, ${c}.a * ${share} );`;
    fs = fs.slice(0, end) + `\t${scale}\n` + fs.slice(end);
    fs = fs.replace(FRAGMENT, (_, m, r) => `@fragment\nfn main( ${add(m, more)} ) -> ${r} {\n`);
  } else {
    let at = /@builtin\( position \) (\w+)/.exec(f[1])?.[1];
    if (!at) { at = 'popfadeAt'; more.push(`@builtin( position ) ${at} : vec4<f32>`); }
    fs = fs.replace(FRAGMENT, (_, m, r) => `${GRAIN}\n@fragment\nfn main( ${add(m, more)} ) -> ${r} {\n\tif ( ! popfadeKeeps( ${at}.xy, ${code} ) ) { discard; }\n`);
  }
  return { vs, fs };
}

let ref: Any = null, holder: Any = null;
function inputs() {
  if (ref) return;
  ref = T.reference('_fadeCode', 'float');
  ref.updateReference({ object: { _fadeCode: 0 } });
  ref.updateValue();
  ref.updateReference({ object: null });
  const some = new THREE.BufferAttribute(new Float32Array(1), 1), a = T.referenceAttribute('_fadeCopies', 'float');
  a.getNodeType = () => 'float';
  holder = a.setup({ object: { _fadeCopies: some } });
  holder.attribute = some;
}

export function splice(st: Any, o: Splice): Any {
  if (typeof st?.vertexShader !== 'string' || typeof st.fragmentShader !== 'string' || !Array.isArray(st.bindings) || !Array.isArray(st.nodeAttributes) || !st.observer || !W.NodeUniform) return null;
  const gi = st.bindings.findIndex((g: Any) => g.name === 'object');
  const group = st.bindings[gi], bi = group?.bindings.findIndex((b: Any) => b.isNodeUniformsGroup && Array.isArray(b.uniforms)) ?? -1;
  if (bi < 0 || group.bindings[0].groupNode?.shared === true || group.bindings[bi].groupNode?.updateType !== 'object') return null;
  if (o.copies && count(VERTEX.exec(st.vertexShader)?.[1] ?? '', /@location\s*\(/g) !== st.nodeAttributes.length) return null;
  const made = spliceCode(st.vertexShader, st.fragmentShader, o);
  if (!made) return null;
  inputs();

  const nodeUniform = new W.NodeUniform('popfade', 'float', ref.node);
  const u = { name: 'popfade', value: 0, boundary: 4, itemSize: 1, offset: 0, index: -1, isNumberUniform: true, nodeUniform, getValue: () => nodeUniform.value, getType: () => 'float' };
  const ub = group.bindings[bi].clone();
  ub.uniforms = [...ub.uniforms, u];
  const bindings = st.bindings.slice();
  bindings[gi] = Object.assign(Object.create(Object.getPrototypeOf(group)), group, { bindings: group.bindings.map((b: Any, i: number) => (i === bi ? ub : b)) });
  const attrs = o.copies ? [...st.nodeAttributes, { isNodeAttribute: true, name: 'popfadeStamp', type: 'float', node: holder }] : st.nodeAttributes;
  const watch = Object.create(st.observer);
  watch.hasNode = true;
  return new st.constructor(made.vs, made.fs, st.computeShader, attrs, bindings, [...st.updateNodes, ref], st.updateBeforeNodes, st.updateAfterNodes, watch, st.hardwareClipping, st.transforms);
}
