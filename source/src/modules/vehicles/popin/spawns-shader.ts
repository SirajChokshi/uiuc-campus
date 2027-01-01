

type Any = any;

export const GRIME = 8;
const STEPS = 64;

export const carry = (grime: number, share: number) => Math.min(1, Math.max(0, grime)) + 2 * (1 + Math.round(Math.min(1, Math.max(0, share)) * STEPS));
export const carried = (v: number) => (Math.floor(v / 2) - 1) / STEPS;

const WGSL = `fn carCell( p : vec2<u32> ) -> u32 { let x = p.x & 1u; let y = p.y & 1u; return ( ( x ^ y ) << 1u ) | y; }
fn carKeeps( at : vec2<f32>, n : f32 ) -> bool {
  let p = vec2<u32>( floor( at ) );
  return f32( carCell( p ) * 16u + carCell( p >> vec2<u32>( 1u ) ) * 4u + carCell( p >> vec2<u32>( 2u ) ) ) + 0.5 < n - 1.0;
}
`;
const GLSL = `int carCell( ivec2 p ) { int x = p.x & 1; int y = p.y & 1; return ( ( x ^ y ) << 1 ) | y; }
bool carKeeps( vec2 at, float n ) {
  ivec2 p = ivec2( floor( at ) );
  return float( carCell( p ) * 16 + carCell( p >> 1 ) * 4 + carCell( p >> 2 ) ) + 0.5 < n - 1.0;
}
`;

const FRAGMENT = /@fragment\nfn main\( ([\s\S]*?) \) -> (\w+) \{\n/;
const IN = 'carCarried';

const FED = /^\t(?:varyings\.)?(nodeVarying\d+) = vec4(?:<f32>)?\( nodeVar\d+\.w, nodeVar\d+(?:\.x)?, nodeVar\d+\.x, .+ \);$/gm;

export function lookIn(vs: string): string | null {
  const found = new Set([...vs.matchAll(FED)].map((m) => m[1]));
  return found.size === 1 ? [...found][0] : null;
}

export function dissolveCode(fs: string, look: string): string | null {
  const f = FRAGMENT.exec(fs);
  if (f) {
    const slot = new RegExp(`\\b${look} : vec4<f32>`);
    if (!slot.test(f[1])) return null;
    let at = /@builtin\( position \) (\w+)/.exec(f[1])?.[1], list = f[1].replace(slot, `${IN} : vec4<f32>`);
    if (!at) { at = 'carAt'; list += `,\n\t@builtin( position ) ${at} : vec4<f32>`; }
    return fs.slice(0, f.index) + `var<private> ${look} : vec4<f32>;\n${WGSL}\n@fragment\nfn main( ${list} ) -> ${f[2]} {\n` +
    	`\tlet carN = floor( ${IN}.z * 0.5 );\n\tif ( ! carKeeps( ${at}.xy, carN ) ) { discard; }\n\t${look} = vec4<f32>( ${IN}.xy, ${IN}.z - carN * 2.0, ${IN}.w );\n` +
    	fs.slice(f.index + f[0].length);
  }
  const decl = `in vec4 ${look};`, named = new RegExp(`\\b${look}\\b`, 'g'), main = '\nvoid main() {\n';
  if (!fs.includes(decl) || !fs.includes(main)) return null;
  const [head, tail] = fs.split(decl), copy = (c: string) => c.replace(named, 'carLook');
  return `${copy(head)}${decl}\nvec4 carLook;${copy(tail)}`.replace(main, `\n${GLSL}${main}` +
    `\tfloat carN = floor( ${look}.z * 0.5 );\n\tif ( ! carKeeps( gl_FragCoord.xy, carN ) ) discard;\n\tcarLook = vec4( ${look}.xy, ${look}.z - carN * 2.0, ${look}.w );\n`);
}

const made = new WeakMap<object, Any>();

export function dissolving(st: Any): Any {
  let v = made.get(st);
  if (v !== undefined) return v;
  const look = typeof st.vertexShader === 'string' && typeof st.fragmentShader === 'string' ? lookIn(st.vertexShader) : null;
  const fs = look ? dissolveCode(st.fragmentShader, look) : null;
  v = fs && new st.constructor(st.vertexShader, fs, st.computeShader, st.nodeAttributes, st.bindings, st.updateNodes, st.updateBeforeNodes, st.updateAfterNodes, st.observer, st.hardwareClipping, st.transforms);
  if (v) v.usedTimes = 1;
  made.set(st, v);
  return v;
}
