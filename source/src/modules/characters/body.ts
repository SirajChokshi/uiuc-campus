export interface BodyMeta {
  bones: string[]; parent: number[]; joints: number[];
  count: number; nface: number; nfaces: number;
  eyes: number[]; mouth: number[]; nose: number[]; chin: number[]; ear: number[]; top: number; foot: number[];
  torsoY: number[]; torso: number[][]; torsoF: number[][]; torsoH: number[][];
  lods: number[]; mscale: number[]; fscale: number;
}

export interface Body {
  meta: BodyMeta;
  pos: Float32Array; nrm: Float32Array; clothNrm: Float32Array;
  skin: Uint8Array;
  mask: Uint8Array;
  morphs: Float32Array[];
  faces: Float32Array[];
  lods: Uint16Array[];
}

export async function loadBody(url: string): Promise<Body> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`characters: ${url} ${r.status}`);
  let buf = await r.arrayBuffer();
  const head = new Uint8Array(buf, 0, 2);
  if (head[0] === 0x1f && head[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return parseBody(buf);
}

export function parseBody(buf: ArrayBuffer): Body {
  const jl = new DataView(buf).getUint32(0, true);
  const meta: BodyMeta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, jl)));
  let o = 4 + jl;
  const take = (n: number) => { const s = buf.slice(o, o + n); o += n; return s; };
  const f = (a: Int8Array | Int16Array, s: number) => Float32Array.from(a, (v) => v * s);
  const n = meta.count * 3;
  const pos = f(new Int16Array(take(n * 2)), 1 / 8000);
  const nrm = f(new Int8Array(take(n)), 1 / 127), clothNrm = f(new Int8Array(take(n)), 1 / 127);
  const skin = new Uint8Array(take(n)), mask = new Uint8Array(take(meta.count * 4));
  const morphs = meta.mscale.map((s) => f(new Int8Array(take(n)), s / 127));
  const faces = Array.from({ length: meta.nfaces }, () => f(new Int8Array(take(meta.nface * 3)), meta.fscale / 127));
  const lods = meta.lods.map((t) => new Uint16Array(take(t * 6)));
  return { meta, pos, nrm, clothNrm, skin, mask, morphs, faces, lods };
}
