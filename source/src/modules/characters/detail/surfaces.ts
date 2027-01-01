import { Box3, MathUtils, Vector3, type BufferAttribute, type BufferGeometry, type InterleavedBufferAttribute, type Material } from 'three/webgpu';

type Attr = BufferAttribute | InterleavedBufferAttribute;
export const HARD = 5, EYE = 8;

export interface Read {
  kind: string;
  S: Uint8Array;
  eyes: boolean;
  scan: boolean;
  shell: boolean;
}

const HAIR_NAME = /hair|brow|lash|beard|strand/i;

export function readSurface(g: BufferGeometry, src: BufferGeometry, m: Material | undefined, hints?: unknown): Read {
  const n = g.attributes.position.count, S = new Uint8Array(n), A = src.attributes._surf as Attr | undefined;
  const given = A?.itemSize === 4 && A.count === n ? A : undefined;
  const name = m?.name ?? '', x = m?.userData ?? {}, cut = !!m && (m.alphaTest > 0 || m.transparent);
  const hint = hints && typeof hints === 'object' && Object.hasOwn(hints, name) ? (hints as Record<string, unknown>)[name] : x.role;
  const out: Read = { kind: 'body', S, eyes: false, scan: false, shell: false };
  const told = g.userData.surf as string | undefined;
  const layer = typeof x.surface === 'string' && /^(cornea|wet|shade)$/.test(x.surface) ? x.surface : !given && cut && /cornea/i.test(name) ? 'cornea' : '';
  if (layer && (m!.transparent || told === 'layer')) { out.kind = 'layer'; out.shell = layer === 'cornea'; return out; }
  const cards = told ? told === 'hair' : cut && (HAIR_NAME.test(name) || /^(hair|cards|fringe|lashes)$/.test(String(x.surface ?? hint ?? '')));
  if (cards) {
    out.kind = 'hair';
    if (given) for (let i = 0; i < n; i++) S[i] = given.getX(i) > 0.5 ? 1 : 0;
    else {
      const D = g.attributes.aSurf as Attr | undefined, flow = told === 'hair' && D?.itemSize === 4 && D.count === n, brow = /^(eye)?(brow|lash)/i.test(name);
      for (let i = 0; i < n; i++) S[i] = flow ? (D.getX(i) || D.getY(i) || D.getZ(i) ? 1 : 0) : brow ? 0 : 1;
    }
    return out;
  }
  if (!given) return out;
  const said = x.surface ?? hint;
  out.scan = said ? said === 'scan' : /scan|photogram/i.test(name);
  for (let i = 0; i < n; i++) { S[i] = Math.min(9, Math.round((given.getX(i) * 255) / 16)); if (S[i] === EYE) out.eyes = true; }
  return out;
}

export const triangles = (geo: BufferGeometry): ArrayLike<number> => geo.index?.array ?? Uint32Array.from({ length: geo.attributes.position.count }, (_, i) => i);

export function islands(idx: ArrayLike<number>, n: number) {
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (let t = 0; t + 2 < idx.length; t += 3) { const a = find(idx[t]); up[find(idx[t + 1])] = a; up[find(idx[t + 2])] = a; }
  return Int32Array.from({ length: n }, (_, i) => find(i));
}

export interface EyeFrame {
  c: Vector3;
  r: number;
}
export function fitEye(b: Box3): EyeFrame {
  const size = b.getSize(new Vector3()), c = b.getCenter(new Vector3()), r = MathUtils.clamp(Math.max(size.x, size.y) / 2, 0.009, 0.02);
  if (size.z < r * 1.8) c.z = b.min.z + r;
  return { c, r };
}
