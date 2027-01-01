


import type { Any } from './api.ts';

export const SIDE = 256;
export const HEAD = 20;
const SLOT = 11, MARK = 'var<storage, read> dpRoom:';

export const RESPONSE = { fill: 0.9, gloss: 0.6, rough: 0.5, rich: 1.25, deep: 0.6 };

const f = (v: number) => v.toFixed(3);

export const RELIGHT_WGSL =   `
@group(0) @binding(${SLOT}) var<storage, read> dpRoom: array<vec4f>;
fn dpLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn dpTexel(i: vec2i) -> vec2f {
  let t = vec2u(clamp(i, vec2i(0), vec2i(${SIDE - 1})));
  let k = t.y * ${SIDE}u + t.x;
  let w = bitcast<u32>(dpRoom[${HEAD / 4}u + (k >> 3u)][(k >> 1u) & 3u]);
  return unpack4x8unorm(select(w, w >> 16u, (k & 1u) == 1u)).xy;
}
fn dpFoot(xz: vec2f) -> vec2f {
  let m = dpRoom[0];
  let s = (xz - m.xy) * m.zw * ${SIDE}.0 - 0.5;
  let i = vec2i(floor(s)); let t = s - floor(s);
  return mix(mix(dpTexel(i), dpTexel(i + vec2i(1, 0)), t.x), mix(dpTexel(i + vec2i(0, 1)), dpTexel(i + vec2i(1, 1)), t.x), t.y);
}
/** InteriorVolume.light of render/interior.ts. */
fn dpLight(d: vec3f, p: vec3f, sharp: f32) -> vec3f {
  let a = dpRoom[2]; let b = dpRoom[3]; let e = dpRoom[4];
  let h = saturate((p.y - b.w) / e.z);
  let up = d.y * 0.5 + 0.5;
  let lean = d.x * 0.8 + d.z * 0.6;
  let bounce = mix(vec3f(0.5, 0.44, 0.38), vec3f(0.92, 0.9, 0.88), smoothstep(0.05, 0.5, up));
  let room = mix(bounce, vec3f(1.55, 1.55, 1.52), smoothstep(0.5, 1.0, up)) * (lean * 0.14 + 1.0);
  let panel = smoothstep(0.75, 0.9, d.y) * smoothstep(0.55, 0.8, 1.0 - abs(fract(p.x * 0.3 + d.x * 0.5) - 0.5) * 2.0) * 2.2;
  var day = vec3f(0.0);
  if (any(b.xyz > vec3f(0.0))) {
    let reach = dpFoot(p.xz + d.xz * 0.5).y;
    let face = max(dot(d.xz, e.xy), 0.0);
    let window = smoothstep(0.8, 0.95, face) * (1.0 - smoothstep(0.25, 0.4, abs(d.y - 0.1)));
    day = b.xyz * (face * 0.6 + up * 0.45 + 0.2 + window * sharp * 3.0) * reach * 1.5;
  }
  return a.xyz * (room + panel * sharp) * mix(0.86, 1.12, h) + day;
}
struct DpLit { c: vec3f, sun: f32 };
/** A street pixel at \`p\` facing \`n\`, seen along \`v\`. \`sun\` is the share of sunlight in \`c\`. */
fn dpRelight(c: vec3f, sun: f32, p: vec3f, n: vec3f, v: vec3f, g0: vec4f, g1: vec4f) -> DpLit {
  let s = dpRoom[1];
  let fam = u32(round(g0.w * 255.0)) - 1u;
  // People and vehicles keep their own light.
  if (fam == 6u || fam == 7u || (fam >= 80u && fam <= 95u)) { return DpLit(c, sun); }
  let q = p + n * 0.4;
  let m = dpRoom[0]; let st = (q.xz - m.xy) * m.zw;
  if (q.y < s.x || q.y > s.y || any(st <= vec2f(0.0)) || any(st >= vec2f(1.0))) { return DpLit(c, sun); }
  let inside = smoothstep(0.35, 0.65, dpFoot(q.xz).x) * s.z;
  if (inside <= 0.0) { return DpLit(c, sun); }
  // After dark the engine marks leaves in the metal channel.
  let metal = select(g1.a, 0.0, fam == 3u);
  var alb = g1.rgb * g1.rgb;
  var r = clamp(g0.z, 0.05, 1.0);
  if (fam >= 160u && fam <= 167u && metal < 0.5) {
    let l = dpLum(alb);
    alb = max(mix(vec3f(l), alb, ${f(RESPONSE.rich)}), vec3f(0.0)) * mix(${f(RESPONSE.deep)}, 1.0, smoothstep(0.03, 0.07, l));
    r = max(r, ${f(RESPONSE.rough)});
  }
  let nv = saturate(dot(n, v));
  let k = r * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let ab = vec2f(-1.04, 1.04) * (min(k.x * k.x, exp2(-9.28 * nv)) * k.x + k.y) + k.zw;
  let spec = (mix(vec3f(0.04), alb, metal) * ab.x + ab.y) * mix(${f(RESPONSE.gloss)}, 1.0, metal);
  let fill = (alb * (1.0 - metal) * (1.0 - spec) * dpLight(n, p, 0.0) + spec * dpLight(reflect(-v, n), p, 1.0 - r)) * s.w;
  let direct = c * sun * dpRoom[2].w;
  // After dark what is not sunlight is mostly lamps, which stay.
  let lit = direct + fill + c * (1.0 - sun) * dpRoom[4].w;
  return DpLit(min(mix(c, lit, inside), vec3f(6e4)), mix(sun, saturate(dpLum(direct) / max(dpLum(lit), 1e-5)), inside));
}
`;

const SUN = /let (sun = select\([^\n]*\n)/, END = 'if (solid) { alb = b.rgb * b.rgb; metal = b.a; }';
const HERE = 'u.toWorld * vec4f(p.xy * u.k.yz * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0)';
const MOVED = 'r.toWorld * vec4f(here * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0)';

export function relit(code: string): string {
  const at = code.includes(MOVED) ? MOVED : HERE;
  if (!SUN.test(code) || !code.includes('var g0:') || !code.includes(END) || !code.includes(at)) return code;
  return code.replace(SUN, 'var $1').replace(END, () => `${END}
  if (solid && a.w > 0.0 && dpRoom[1].z > 0.0) {
    let dpH = ${at}, d, 1.0); let dpE = ${at}, 0.0, 1.0); let dpP = dpH.xyz / dpH.w;
    let dpL = dpRelight(c, sun, dpP, unoct(a.xy), normalize(dpE.xyz / dpE.w - dpP), a, b);
    c = dpL.c; sun = dpL.sun;
  }`) + RELIGHT_WGSL;
}

export class RoomLight {
  readonly buf: GPUBuffer;
  readonly stats = { on: 0, frames: 0, footprints: 0 };
  strength = 1;
  private U = new Float32Array(HEAD);
  private sent = new Float32Array(HEAD).fill(NaN);
  private px = new Uint8Array(SIDE * SIDE * 2);
  private dev: GPUDevice;
  private of: Any = null;
  private version = -1;

  constructor(dev: GPUDevice) {
    this.dev = dev;
    this.buf = dev.createBuffer({ label: 'doorpatio.room', size: HEAD * 4 + SIDE * SIDE * 2, usage: 0x88 });
  }

  take(room: Any, night = 0) {
    const U = this.U;
    const w = room && room.on?.value > 0 && room.canvas?.width === SIDE && !(room.everywhere?.value > 0) ? this.strength * Math.min(1, room.on.value) : 0;
    U[6] = w;
    this.stats.on = w;
    if (w > 0) {
      this.stats.frames++;
      if (room !== this.of || room.tex.version !== this.version) {
        this.of = room; this.version = room.tex.version;
        const d: Uint8ClampedArray = room.canvas.getContext('2d').getImageData(0, 0, SIDE, SIDE).data;
        for (let i = 0, j = 0; j < this.px.length; i += 4, j += 2) { this.px[j] = d[i]; this.px[j + 1] = d[i + 1]; }
        this.dev.queue.writeBuffer(this.buf, HEAD * 4, this.px);
        this.stats.footprints++;
      }
      const o = room.origin.value, s = room.invSize.value, y = room.span.value, a = room.ambient.value, b = room.day.value, e = room.dayDir.value, t = room.storey.value;
      U[0] = o.x; U[1] = o.y; U[2] = s.x; U[3] = s.y; U[4] = y.x; U[5] = y.y; U[7] = RESPONSE.fill;
      U[8] = a.x; U[9] = a.y; U[10] = a.z; U[11] = Math.max(0, room.sunLeak.value);
      U[12] = b.x; U[13] = b.y; U[14] = b.z; U[15] = t.x;
      U[16] = e.x; U[17] = e.y; U[18] = Math.max(t.y, 0.1); U[19] = Math.min(1, Math.max(0, night));
    }
    let same = true;
    for (let i = 0; i < HEAD; i++) if (U[i] !== this.sent[i]) { same = false; this.sent[i] = U[i]; }
    if (!same) this.dev.queue.writeBuffer(this.buf, 0, U as Float32Array<ArrayBuffer>);
  }
}


export const roomLight: { now: RoomLight | null; follow: ((L: RoomLight) => void) | null } = { now: null, follow: null };
const marked = new WeakSet<object>();

export async function roomPass<P extends object>(dev: GPUDevice, code: string, make: (code: string) => Promise<P>): Promise<P> {
  const lit = roomLight.follow ? relit(code) : code;
  if (!lit.includes(MARK)) return make(code);
  try {
    const p = await make(lit);
    roomLight.now ??= new RoomLight(dev);
    marked.add(p);
    return p;
  } catch (e) { console.warn('[doorpatio] kept parts keep the street light', e); return make(code); }
}

export function roomBinds(p: object, list: Any[]): Any[] {
  if (!marked.has(p) || !roomLight.now) return list;
  const out = list.slice();
  out[SLOT] = roomLight.now.buf;
  return out;
}

export function roomDraw(p: object) {
  if (roomLight.now && marked.has(p)) roomLight.follow?.(roomLight.now);
}
