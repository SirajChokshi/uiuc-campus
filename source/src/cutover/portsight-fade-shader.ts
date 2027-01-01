
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Any } from './api.ts';

const T: Any = TSL, W: Any = THREE;

export function fadeCode(t: number, arriving: boolean) {
  const q = Math.round(Math.min(1, Math.max(0, t)) * 4096) / 4096;
  return arriving ? q - 1 : q;
}

export function fadeKind(m: Any): 'dissolve' | 'blend' | 'switch' {
  if (!m || m.fragmentNode || m.outputNode || m.colorWrite === false || m.isShaderMaterial || m.isRawShaderMaterial || m.userData?.popfade === false) return 'switch';
  if (m.transparent && m.blending === THREE.NormalBlending && !m.alphaToCoverage && !(m.transmission > 0) && !m.transmissionNode && !m.backdropNode) return 'blend';
  return 'dissolve';
}

export const fadeShare = (code: Any): Any => T.abs(code).oneMinus();

export function fadeMask(code: Any): Any {
  const p = T.floor(T.screenCoordinate.xy);
  const cell = (q: Any) => { const c = T.fract(q.mul(0.5)).mul(2); return T.fract(c.x.mul(0.5).add(c.y.mul(0.75))); };
  const n = cell(p).add(cell(T.floor(p.mul(0.5))).mul(0.25)).add(cell(T.floor(p.mul(0.25))).mul(0.0625)).add(0.5 / 64);
  return n.greaterThanEqual(code).and(n.lessThan(T.float(code).add(1)));
}

const VERTEX = /@vertex\nfn main\( ([\s\S]*?) \) -> VaryingsStruct \{\n/;
const FRAGMENT = /@fragment\nfn main\( ([\s\S]*?) \) -> (\w+) \{\n/;
const OBJECT = /(struct objectStruct \{\n[^}]*?)\n(\};\n@binding\( \d+ \) @group\( \d+ \)\nvar<uniform> object : objectStruct;)/;
const GRAIN = `fn popfadeCell( p : vec2<u32> ) -> u32 { let x = p.x & 1u; let y = p.y & 1u; return ( ( x ^ y ) << 1u ) | y; }
fn popfadeKeeps( at : vec2<f32>, code : f32 ) -> bool {
	let p = vec2<u32>( floor( at ) );
	let n = ( f32( popfadeCell( p ) * 16u + popfadeCell( p >> vec2<u32>( 1u ) ) * 4u + popfadeCell( p >> vec2<u32>( 2u ) ) ) + 0.5 ) / 64.0;
	return n >= code && n < code + 1.0;
}
`;

export function spliceCode(vs: string, fs: string, blend: boolean, premultiplied = false): string | null {
  const decl = OBJECT.exec(vs)?.[0] ?? OBJECT.exec(fs)?.[0], f = FRAGMENT.exec(fs);
  if (!decl || !VERTEX.test(vs) || !f || vs.includes('popfade') || fs.includes('popfade')) return null;
  if (!OBJECT.test(fs)) {
    if (!fs.includes('\n// uniforms\n')) return null;
    fs = fs.replace('\n// uniforms\n', () => `\n// uniforms\n${decl}\n`);
  }
  fs = fs.replace(OBJECT, '$1,\n\tpopfade : f32\n$2');
  if (blend) {
    const out = new RegExp(`struct ${f[2]} \\{[^}]*?@location\\( 0 \\) (\\w+)\\s*:\\s*vec4<f32>`).exec(fs), end = fs.lastIndexOf('\treturn output;');
    if (!out || end < 0) return null;
    const share = '( 1.0 - abs( object.popfade ) )', c = `output.${out[1]}`;
    return fs.slice(0, end) + `\t${premultiplied ? `${c} = ${c} * ${share};` : `${c} = vec4<f32>( ${c}.rgb, ${c}.a * ${share} );`}\n` + fs.slice(end);
  }
  let at = /@builtin\( position \) (\w+)/.exec(f[1])?.[1], more = '';
  if (!at) { at = 'popfadeAt'; more = `${f[1].trim() ? ',\n\t' : ''}@builtin( position ) ${at} : vec4<f32>`; }
  return fs.replace(FRAGMENT, (_, m, r) => `${GRAIN}\n@fragment\nfn main( ${m}${more} ) -> ${r} {\n\tif ( ! popfadeKeeps( ${at}.xy, object.popfade ) ) { discard; }\n`);
}

let ref: Any = null;

export function splice(st: Any, blend: boolean, premultiplied: boolean): Any {
  if (typeof st?.vertexShader !== 'string' || typeof st.fragmentShader !== 'string' || !Array.isArray(st.bindings) || !Array.isArray(st.nodeAttributes) || !st.observer || !W.NodeUniform) return null;
  const gi = st.bindings.findIndex((g: Any) => g.name === 'object');
  const group = st.bindings[gi], bi = group?.bindings.findIndex((b: Any) => b.isNodeUniformsGroup && Array.isArray(b.uniforms)) ?? -1;
  if (bi < 0 || group.bindings[0].groupNode?.shared === true || group.bindings[bi].groupNode?.updateType !== 'object') return null;
  const fs = spliceCode(st.vertexShader, st.fragmentShader, blend, premultiplied);
  if (!fs) return null;
  if (!ref) {
    ref = T.reference('_fadeCode', 'float');
    ref.updateReference({ object: { _fadeCode: 0 } });
    ref.updateValue();
    ref.updateReference({ object: null });
  }
  const nodeUniform = new W.NodeUniform('popfade', 'float', ref.node);
  const u = { name: 'popfade', value: 0, boundary: 4, itemSize: 1, offset: 0, index: -1, isNumberUniform: true, nodeUniform, getValue: () => nodeUniform.value, getType: () => 'float' };
  const ub = group.bindings[bi].clone();
  ub.uniforms = [...ub.uniforms, u];
  const bindings = st.bindings.slice();
  bindings[gi] = Object.assign(Object.create(Object.getPrototypeOf(group)), group, { bindings: group.bindings.map((b: Any, i: number) => (i === bi ? ub : b)) });
  const watch = Object.create(st.observer);
  watch.hasNode = true;
  return new st.constructor(st.vertexShader, fs, st.computeShader, st.nodeAttributes, bindings, [...st.updateNodes, ref], st.updateBeforeNodes, st.updateAfterNodes, watch, st.hardwareClipping, st.transforms);
}
