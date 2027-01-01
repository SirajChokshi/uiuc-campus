
import { SURF as S, type MeshBuf } from '../../../mesh.ts';
import type { Model } from '../../../model.ts';
import { carries, pinAt, pinned } from '../../mf-palette.ts';
import { layTimber, type Worn } from '../save-tex/timber-fit.ts';
import { KIND, SEED_STEP, TURNS, codeOf, get, isFinish, put, sizeOf, sizeStep, tagOf } from '../save-tex/timber-tag.ts';
import { SLAT_KIND, SLAT_PITCH } from './slats.ts';

const worn: Worn = (id, s, c) => {
  if (!carries(id, s)) return undefined;
  const to = pinned(id, s, c);
  if (to < 0) return undefined;
  const p = pinAt(to);
  return p ? { like: p.like, name: p.name } : { like: to, name: '' };
};

const dot = (f: Float32Array, i: number, a: readonly number[]) => f[i] * a[0] + f[i + 1] * a[1] + f[i + 2] * a[2];

function laidLevel(f: Float32Array, a: number, b: number, c: number, t: readonly number[], up: readonly number[]) {
  const x1 = dot(f, b, t) - dot(f, a, t), y1 = dot(f, b, up) - dot(f, a, up), u1 = f[b + 6] - f[a + 6];
  const x2 = dot(f, c, t) - dot(f, a, t), y2 = dot(f, c, up) - dot(f, a, up), u2 = f[c + 6] - f[a + 6];
  const det = x1 * y2 - x2 * y1;
  if (Math.abs(det) < 1e-6) return false;
  const gx = Math.abs((u1 * y2 - u2 * y1) / det), gy = Math.abs((u2 * x1 - u1 * x2) / det);
  return gy > gx * 4 && gy > 0.1;
}

interface Field { code: number; verts: number[]; level: boolean; n: number[]; t: number[]; b: number[]; ax: number[]; ay: number[]; o: number; u0: number; v0: number }

export function layTimberSlatted(m: Model, buf: MeshBuf, i0: number, of: Worn = worn): number {
  if (!m.site || m.site.failed) return 0;
  const { f, c, idx } = buf;
  let mine: Map<number, boolean> | undefined;
  const known = new Map<number, boolean>();
  for (let k = i0; k + 2 < buf.ni; k += 3) {
    const p = idx[k], s = c[p * 4 + 3];
    if ((s !== S.wood && s !== S.wood_slat && s !== S.siding) || f[p * 10 + 9] !== 0) continue;
    const col = (c[p * 4] << 16) | (c[p * 4 + 1] << 8) | c[p * 4 + 2], key = s * 16777216 + col;
    let slat = known.get(key);
    if (slat === undefined) known.set(key, (slat = (of(m.id, s, col)?.like ?? s) === S.wood_slat));
    if (!slat) continue;
    const q = idx[k + 1], r = idx[k + 2], a = p * 10, h = Math.hypot(f[a + 3], f[a + 5]);
    let level = false;
    if (h > 0.05 && Math.abs(f[a + 4]) < 0.3) {
      const n = [f[a + 3], f[a + 4], f[a + 5]], t = [n[2] / h, 0, -n[0] / h];
      level = laidLevel(f, a, q * 10, r * 10, t, [n[1] * t[2], n[2] * t[0] - n[0] * t[2], -n[1] * t[0]]);
    }
    mine ??= new Map();
    mine.set(p, level); mine.set(q, level); mine.set(r, level);
  }
  const done = layTimber(m, buf, i0, of);
  if (!mine || !done) return done;

  const frame = (i: number) => {
    const l = Math.hypot(f[i + 3], f[i + 4], f[i + 5]) || 1;
    const n = [f[i + 3] / l, f[i + 4] / l, f[i + 5] / l], h = Math.hypot(n[0], n[2]);
    const t = h > 0.05 ? [n[2] / h, 0, -n[0] / h] : [1, 0, 0];
    return { n, t, b: [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]] };
  };
  const axes = ({ t, b }: ReturnType<typeof frame>, turn: number) => {
    const cs = Math.cos((turn / TURNS) * Math.PI), sn = Math.sin((turn / TURNS) * Math.PI);
    return { ax: [0, 1, 2].map((k) => t[k] * cs + b[k] * sn), ay: [0, 1, 2].map((k) => b[k] * cs - t[k] * sn) };
  };
  const bins = new Map<string, Field[]>();
  for (const [v, level] of mine) {
    const i = v * 10, tag = f[i + 9];
    if (!isFinish(tag)) continue;
    const code = codeOf(tag);
    if (get(code, 'kind') !== KIND.boards) continue;
    const key = `${code}:${Math.round(f[i + 3] * 50)}:${Math.round(f[i + 4] * 50)}:${Math.round(f[i + 5] * 50)}`;
    let l = bins.get(key);
    if (!l) bins.set(key, (l = []));
    const fr = l[0] ?? (() => { const q = frame(i); return { ...q, ...axes(q, get(code, 'turn')) }; })();
    const o = dot(f, i, fr.n), v0 = f[i + 7] - dot(f, i, fr.ay), u0 = dot(f, i, fr.ax) - f[i + 6];
    let g = l.find((q) => Math.abs(q.o - o) < 0.03 && Math.abs(q.v0 - v0) < 0.01 && Math.abs(q.u0 - u0) < 0.5 + Math.abs(f[i + 6]) * 0.35);
    if (!g) l.push((g = { code, verts: [], level, n: fr.n, t: fr.t, b: fr.b, ax: fr.ax, ay: fr.ay, o, u0, v0 }));
    g.verts.push(v);
  }
  for (const l of bins.values()) for (const g of l) {
    const a = g.verts[0] * 10;
    const turn = Math.abs(g.n[1]) < 0.3 ? (g.level ? TURNS / 2 : 0) : get(g.code, 'turn');
    const { ax, ay } = axes(g, turn);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity;
    for (const v of g.verts) {
      const x = dot(f, v * 10, ax), y = dot(f, v * 10, ay);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y;
    }
    const w = x1 - x0, count = Math.max(1, Math.round(w / SLAT_PITCH)), size = sizeStep(w / count);
    let su = (count * sizeOf(size)) / Math.max(w, 1e-4);
    if (Math.abs(su - 1) > 0.3) su = 1;
    const lift = Math.floor(f[a + 7] / SEED_STEP) * SEED_STEP + 8 - y0;
    const tag = tagOf(put('kind', SLAT_KIND) | put('turn', turn) | put('size', size) | put('age', get(g.code, 'age')));
    for (const v of g.verts) {
      const i = v * 10;
      f[i + 6] = (dot(f, i, ax) - x0) * su;
      f[i + 7] = dot(f, i, ay) + lift;
      f[i + 9] = tag;
    }
  }
  return done;
}
