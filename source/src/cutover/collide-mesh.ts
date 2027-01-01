
import { Reader, Writer } from './collide-bytes.ts';

const STEPS = 1000;
const q = (v: number) => Math.round(v * STEPS) || 0;

function weld(pos: ArrayLike<number>, idx: ArrayLike<number>) {
  const seen = new Map<string, number>(), out: number[] = [], tri = new Uint32Array(idx.length), at = new Int32Array(pos.length / 3).fill(-1);
  for (let k = 0; k < idx.length; k++) {
    const v = idx[k];
    if (at[v] < 0) {
      const x = q(pos[v * 3]), y = q(pos[v * 3 + 1]), z = q(pos[v * 3 + 2]), key = `${x},${y},${z}`;
      let n = seen.get(key);
      if (n === undefined) { seen.set(key, (n = out.length / 3)); out.push(x, y, z); }
      at[v] = n;
    }
    tri[k] = at[v];
  }
  return { v: Int32Array.from(out), idx: tri };
}

const STEPPED = 0, TABLED = 1;

function stepped(v: Int32Array, x: number, y: number, z: number) {
  const P = new Writer(), H = new Writer();
  for (let i = 0; i < v.length; i += 3) { P.s(v[i] - x); H.s(v[i + 1] - y); P.s(v[i + 2] - z); x = v[i]; y = v[i + 1]; z = v[i + 2]; }
  return [P.done(), H.done()];
}

function tabled(v: Int32Array, x: number, y: number, z: number) {
  const P = new Writer(), H = new Writer(), A = new Writer(), B = new Writer(), plan = new Map<number, number>(), high = new Map<number, number>();
  for (let i = 0; i < v.length; i += 3) {
    const key = (v[i] + 2 ** 25) * 2 ** 26 + (v[i + 2] + 2 ** 25);
    let a = plan.get(key);
    if (a === undefined) { plan.set(key, plan.size); A.u(0); P.s(v[i] - x); P.s(v[i + 2] - z); x = v[i]; z = v[i + 2]; } else A.u(plan.size - a);
    a = high.get(v[i + 1]);
    if (a === undefined) { high.set(v[i + 1], high.size); B.u(0); H.s(v[i + 1] - y); y = v[i + 1]; } else B.u(high.size - a);
  }
  return [P.done(), H.done(), A.done(), B.done()];
}
const size = (l: Uint8Array[]) => l.reduce((n, b) => n + b.length, 0);

export function writeMesh(pos: ArrayLike<number>, idx0: ArrayLike<number>, from: readonly [number, number, number]) {
  const { v, idx } = weld(pos, idx0);
  if (!idx.length) return null;
  const I = new Writer();
  let next = 0;
  for (let k = 0; k < idx.length; k++) { I.u(next - idx[k]); if (idx[k] === next) next++; }
  const one = stepped(v, ...from), two = tabled(v, ...from), mode = size(two.slice(0, 2)) + size(two.slice(2)) * 0.5 < size(one) ? TABLED : STEPPED;
  const w = new Writer();
  w.u(v.length / 3); w.u(idx.length / 3); w.u(mode); w.bytes(I.done());
  for (const b of mode === TABLED ? two : one) w.bytes(b);
  const e = v.length - 3;
  return { bytes: w.done(), end: [v[e], v[e + 1], v[e + 2]] as [number, number, number] };
}

export function readMesh(r: Reader, x: number, y: number, z: number) {
  const nv = r.u(), nt = r.u(), mode = r.u(), I = new Reader(r.bytes()), P = new Reader(r.bytes()), H = new Reader(r.bytes());
  if (nt * 3 > I.b.length || nv > nt * 3 || (mode !== STEPPED && mode !== TABLED)) throw new RangeError('cell data is damaged');
  const idx = new Uint32Array(nt * 3), pos = new Float32Array(nv * 3);
  let next = 0, ex = x, ey = y, ez = z;
  for (let k = 0; k < idx.length; k++) {
    const n = next - I.u();
    if (n < 0 || n >= nv) throw new RangeError('cell data is damaged');
    idx[k] = n; if (n === next) next++;
  }
  const put = (i: number, a: number, b: number, c: number) => { pos[i] = (ex = a) / STEPS; pos[i + 1] = (ey = b) / STEPS; pos[i + 2] = (ez = c) / STEPS; };
  if (mode === STEPPED) for (let i = 0; i < pos.length; i += 3) { x += P.s(); y += H.s(); z += P.s(); put(i, x, y, z); }
  else {
    const A = new Reader(r.bytes()), B = new Reader(r.bytes()), plan = new Int32Array(nv * 2), high = new Int32Array(nv);
    let np = 0, nh = 0;
    for (let i = 0; i < pos.length; i += 3) {
      let a = A.u(), b = B.u();
      if (!a) { x += P.s(); z += P.s(); plan[np * 2] = x; plan[np * 2 + 1] = z; a = np++; } else a = np - a;
      if (!b) { y += H.s(); high[nh] = y; b = nh++; } else b = nh - b;
      put(i, plan[a * 2], high[b], plan[a * 2 + 1]);
    }
  }
  return { pos, idx, x: ex, y: ey, z: ez };
}
