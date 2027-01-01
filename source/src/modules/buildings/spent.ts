import type { MeshBuf } from './mesh.ts';

const NONE_F = new Float32Array(0), NONE_C = new Uint8Array(0), NONE_I = new Uint32Array(0);
const held = new WeakMap<MeshBuf, (() => void)[]>();
export const spentStats = { waiting: 0 };

export function untilSpent(buf: MeshBuf, f: () => void) {
  spentStats.waiting++;
  const l = held.get(buf);
  if (l) l.push(f); else held.set(buf, [f]);
}

export function spend(buf: MeshBuf) {
  buf.f = NONE_F; buf.c = NONE_C; buf.idx = NONE_I; buf.nv = buf.ni = 0; buf.drips = null;
  reuse(buf);
}

export function reuse(buf: MeshBuf) {
  const l = held.get(buf);
  if (!l) return;
  spentStats.waiting -= l.length;
  for (const f of l) f();
  held.delete(buf);
}
