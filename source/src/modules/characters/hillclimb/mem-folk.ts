
import type * as THREE from 'three/webgpu';
import { codeLater, coding, startCoding } from '../../../core/slim/geometry.ts';
import type { Piece } from '../authored.ts';

type Attr = THREE.BufferAttribute & { data?: THREE.InterleavedBuffer; isInstancedBufferAttribute?: boolean; isStorageBufferAttribute?: boolean };

const PLAIN = new Set(['position', 'normal']);
const EARLY = new Set(['uv', 'color', 'aSurf', 'aDetail', 'csA']);
const SOURCE = ['position', 'normal', 'skinIndex', 'skinWeight', '_surf'];

let state: 'off' | 'waiting' | 'on' = 'off';
let waiting: (() => void)[] = [];
const offered = new WeakSet<object>();

function offer(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined, drawn: boolean) {
  const a = attr as Attr | undefined;
  if (!a) return;
  const b = (a.data ?? a) as Attr;
  if (offered.has(b) || b.isInstancedBufferAttribute || b.isStorageBufferAttribute) return;
  offered.add(b);
  const arr = b.array;
  if (!ArrayBuffer.isView(arr)) return;
  if (drawn && !a.data && !a.normalized && !(arr instanceof Float32Array)) return;
  codeLater(b, (a.data ? a.data.stride : a.itemSize) * arr.BYTES_PER_ELEMENT);
}

function when(f: () => void) {
  if (state === 'on') f(); else if (state === 'waiting') waiting.push(f);
}

export function notePeople() { if (state === 'off') state = 'waiting'; }

export function codePeople(r: THREE.WebGPURenderer) {
  startCoding(r);
  const list = waiting;
  waiting = [];
  state = coding() ? 'on' : 'off';
  if (state === 'on') for (const f of list) f();
}

export function loadedPeople(source: THREE.Object3D, pieces: readonly Piece[]) {
  when(() => {
    for (const { geometry: g } of pieces) for (const k of EARLY) offer(g.attributes[k], true);
    source.traverse((o) => { const A = (o as THREE.Mesh).geometry?.attributes; if (A) for (const k of SOURCE) offer(A[k], false); });
  });
}

export function drawnPeople(pieces: readonly Piece[]) {
  when(() => { for (const { geometry: g } of pieces) for (const k in g.attributes) if (!PLAIN.has(k)) offer(g.attributes[k], true); });
}
