import { SURF as S, type MeshBuf } from '../../../mesh.ts';
import type { Model } from '../../../model.ts';
import { CLAD, LIFT, MOST, PANEL, SEEDS, STRIDE, cladCode, cladTag } from './clad-tag.ts';
import { layTimberSlatted } from '../cladding/slat-fit.ts';

export function panelKind(name: unknown): number {
  if (typeof name !== 'string') return 0;
  const k = name.toLowerCase();
  if (/rib|corrug|transluc|solar|stone|lime|wood|precast|concrete|seam|plank|glass|acoustic/.test(k)) return 0;
  if (/fib(er|re)_?cement_panel/.test(k)) return 2;
  return /metal_?panel|composite|rainscreen|alumin|^acm/.test(k) ? 1 : 0;
}

const hex = (c: string | undefined) => (c && /^#?[0-9a-f]{6}$/i.test(c) ? parseInt(c.replace('#', ''), 16) : -1);
const dist = (a: number, b: number) => Math.hypot((a >> 16) - (b >> 16), ((a >> 8) & 255) - ((b >> 8) & 255), (a & 255) - (b & 255));
const peak = (c: number) => Math.max((c >> 16) & 255, (c >> 8) & 255, c & 255) / 255;

const SKIP = new Set(['polygon', 'provenance', 'signs', 'at', 'points', 'roof', 'entrances', 'balconies', 'canopies', 'columns']);
function walls(v: unknown, f: (material: string, color: string) => void, up = '') {
  if (Array.isArray(v)) { for (const x of v) walls(x, f, up); return; }
  if (!v || typeof v !== 'object') return;
  const o = v as Record<string, unknown>, m = typeof o.material === 'string' && o.material ? o.material : up;
  if (typeof o.color === 'string') f(m, o.color);
  for (const k in o) { const x = o[k]; if (x && typeof x === 'object' && !SKIP.has(k)) walls(x, f, k === 'accent' ? '' : m); }
}

export interface Cladding { main: number; panels: { c: number; kind: number }[]; others: number[] }
const seen = new WeakMap<object, Cladding | null>();

export function recorded(m: Pick<Model, 'b' | 'arch'>): Cladding | null {
  const had = seen.get(m.b);
  if (had !== undefined) return had;
  let out: Cladding | null = null;
  const y = m.b.yearBuilt ?? 0, tall = m.arch === 'tower' || m.arch === 'modern';
  if ((y > 1700 ? y >= 1985 : tall) && m.arch !== 'canopy' && m.arch !== 'parking') {
    const r: Cladding = { main: panelKind(m.b.facade?.material), panels: [], others: [] };
    walls(m.b, (n, col) => {
      const kind = panelKind(n), c = hex(col);
      if (c < 0) return;
      if (kind) r.panels.push({ c, kind }); else if (!/glass|glaz/.test(n)) r.others.push(c);
    });
    if (r.main || r.panels.length) out = r;
  }
  seen.set(m.b, out);
  return out;
}

export function cladFor(r: Cladding, c: number, whole: boolean): number {
  let best = Infinity, kind = 0, rival = Infinity;
  for (const p of r.panels) { const d = dist(c, p.c); if (d < best) { best = d; kind = p.kind; } }
  for (const o of r.others) rival = Math.min(rival, dist(c, o));
  const dark = peak(c) < 0.3;
  if (best < (dark ? 6 : 16) && best + 4 < rival) return kind;
  if (whole && peak(c) > 0.32 && !(rival < 10 && rival < best)) return r.main;
  return 0;
}

interface Face { v0: number; v1: number; c: number; style: number; nx: number; nz: number; x0: number; x1: number; y0: number; y1: number; o: number; area: number; up: number; kind: number }
interface Seam { nx: number; nz: number; x0: number; x1: number; y0: number; y1: number; o: number }

const THIN = 0.07;

function collect(buf: MeshBuf, i0: number, top: number) {
  const { f, c, idx } = buf, faces: Face[] = [], seams: Seam[] = [];
  let real = 0, v0 = -1, v1 = -1, area = 0;
  const close = () => {
    if (v0 < 0) return;
    const a = v0 * 10, s = c[v0 * 4 + 3], style = f[a + 9], l = Math.hypot(f[a + 3], f[a + 4], f[a + 5]) || 1;
    const from = v0, to = v1 + 1, A = area;
    v0 = -1; area = 0;
    if (Math.abs(f[a + 4] / l) > 0.2 || style < 0 || A < 1e-4) return;
    if (s !== S.plain) { real += A; return; }
    const h = Math.hypot(f[a + 3], f[a + 5]) || 1, nx = f[a + 3] / h, nz = f[a + 5] / h;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = a; i < to * 10; i += 10) {
      const x = f[i] * nz - f[i + 2] * nx, y = f[i + 1];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const o = f[a] * nx + f[a + 2] * nz, W = x1 - x0, H = y1 - y0;
    if (y0 > top) return;
    if (Math.min(W, H) < THIN) { if (Math.max(W, H) > 0.8) seams.push({ nx, nz, x0, x1, y0, y1, o }); return; }
    if (A < W * H * 0.9) return;
    faces.push({ v0: from, v1: to, c: (c[from * 4] << 16) | (c[from * 4 + 1] << 8) | c[from * 4 + 2], style, nx, nz, x0, x1, y0, y1, o, area: A, up: faces.length, kind: 0 });
  };
  for (let k = i0; k + 2 < buf.ni; k += 3) {
    const p = idx[k], s = c[p * 4 + 3];
    if (s !== S.plain && s !== S.panel && s !== S.panel_composite) { close(); continue; }
    const q = idx[k + 1], r = idx[k + 2], lo = Math.min(p, q, r), hi = Math.max(p, q, r);
    if (v0 >= 0 && (lo > v1 || hi < v0)) close();
    if (v0 < 0) { v0 = lo; v1 = hi; } else { if (lo < v0) v0 = lo; if (hi > v1) v1 = hi; }
    const A = p * 10, B = q * 10, C = r * 10, ux = f[B] - f[A], uy = f[B + 1] - f[A + 1], uz = f[B + 2] - f[A + 2], wx = f[C] - f[A], wy = f[C + 1] - f[A + 1], wz = f[C + 2] - f[A + 2];
    area += 0.5 * Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
  }
  close();
  return { faces, seams, real };
}

const planeKey = (q: { nx: number; nz: number }) => Math.round(Math.atan2(q.nz, q.nx) * 40);
const root = (F: Face[], i: number): number => { while (F[i].up !== i) i = F[i].up = F[F[i].up].up; return i; };
const count = (len: number, want: number) => Math.max(1, Math.min(MOST, Math.round(len / want)));

export function pitchOf(at: number[]): { k: number; o: number } | undefined {
  at.sort((a, b) => a - b);
  const u: number[] = [];
  for (const x of at) if (!u.length || x - u[u.length - 1] > 0.15) u.push(x);
  if (u.length < 3) return undefined;
  const gaps = u.slice(1).map((x, i) => x - u[i]).sort((a, b) => a - b), k0 = gaps[gaps.length >> 1];
  if (k0 < 0.5 || k0 > 6) return undefined;
  const k = (u[u.length - 1] - u[0]) / Math.max(1, Math.round((u[u.length - 1] - u[0]) / k0));
  let hit = 0;
  for (const x of u) { const t = (x - u[0]) / k; if (Math.abs(t - Math.round(t)) * k < 0.06) hit++; }
  return hit >= u.length * 0.85 ? { k, o: u[0] } : undefined;
}

export function layCladding(m: Model, buf: MeshBuf, i0: number): number {
  if (!m.site || m.site.failed) return 0;
  layTimberSlatted(m, buf, i0);
  const r = recorded(m);
  if (!r) return 0;
  let top = -Infinity;
  for (const q of m.masses) top = Math.max(top, q.y1);
  const { faces, seams, real } = collect(buf, i0, top + 0.5);
  if (!faces.length) return 0;
  let plain = 0;
  for (const q of faces) plain += q.area;
  const whole = r.main > 0 && real < plain * 0.5;
  const memo = new Map<number, number>(), F: Face[] = [];
  for (const q of faces) {
    let k = memo.get(q.c);
    if (k === undefined) memo.set(q.c, (k = cladFor(r, q.c, whole)));
    if (k) { q.kind = k; q.up = F.length; F.push(q); }
  }
  if (!F.length) return 0;

  const byDir = new Map<number, number[]>();
  F.forEach((q, i) => { if (q.style) return; const k = planeKey(q), l = byDir.get(k); if (l) l.push(i); else byDir.set(k, [i]); });
  const seamsBy = new Map<number, Seam[]>();
  for (const s of seams) { const k = planeKey(s), l = seamsBy.get(k); if (l) l.push(s); else seamsBy.set(k, [s]); }
  for (const l of byDir.values()) {
    l.sort((a, b) => F[a].x0 - F[b].x0);
    for (let i = 0; i < l.length; i++) {
      const A = F[l[i]];
      for (let j = i + 1, n = 0; j < l.length && n < 48; j++) {
        const B = F[l[j]];
        if (B.x0 > A.x1 + 0.01) break;
        n++;
        if (A.c !== B.c || Math.abs(A.o - B.o) > 0.01) continue;
        const ox = Math.min(A.x1, B.x1) - B.x0, oy = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
        if (oy < -0.01 || Math.max(ox, oy) < 0.05) continue;
        F[root(F, l[j])].up = root(F, l[i]);
      }
    }
  }
  const groups = new Map<number, Face[]>();
  const f = buf.f;
  let done = 0;
  F.forEach((q, i) => {
    if (q.style) {
      if (q.kind === 1 && q.style < LIFT && Number.isInteger(q.style) && Math.min(q.x1 - q.x0, q.y1 - q.y0) > 0.5) { const id = q.style + LIFT; for (let v = q.v0; v < q.v1; v++) f[v * 10 + 9] = id; done += q.area; }
      return;
    }
    const g = root(F, i), l = groups.get(g); if (l) l.push(q); else groups.set(g, [q]);
  });
  for (const g of groups.values()) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, area = 0;
    for (const q of g) { x0 = Math.min(x0, q.x0); x1 = Math.max(x1, q.x1); y0 = Math.min(y0, q.y0); y1 = Math.max(y1, q.y1); area += q.area; }
    const W = x1 - x0, H = y1 - y0, q = g[0];
    if (Math.min(W, H) < 0.45 || area < 0.6) continue;
    const xs: number[] = [], ys: number[] = [];
    for (const s of seamsBy.get(planeKey(q)) ?? []) {
      if (s.o < q.o - 0.01 || s.o > q.o + 0.08) continue;
      const mx = (s.x0 + s.x1) / 2, my = (s.y0 + s.y1) / 2;
      if (mx > x0 + 0.3 && mx < x1 - 0.3 && my > y0 + 0.3 && my < y1 - 0.3) { if (s.x1 - s.x0 < s.y1 - s.y0) xs.push(mx); else ys.push(my); }
    }
    const matte = q.kind === 2;
    const broad = Math.min(W, H) > 4 && area > 40 ? 1.5 : 1;
    let nx = count(W, PANEL[0] * broad), ny = count(H, PANEL[1] * broad), sx = (nx * PANEL[0]) / W, sy = (ny * PANEL[1]) / H, ox = x0, oy = y0;
    let kind: number = matte ? CLAD.matte : CLAD.panels;
    if (xs.length + ys.length > 1 || !(sx > 0.55 && sx < 2 && sy > 0.55 && sy < 2)) {
      const px = pitchOf(xs), py = pitchOf(ys);
      kind = matte ? CLAD.skinMatte : CLAD.skin;
      if ((px || py) && (!xs.length || px) && (!ys.length || py)) {
        const kx = px?.k ?? W, ky = py?.k ?? H;
        ox = px ? px.o - Math.ceil((px.o - x0) / kx - 0.02) * kx : x0; oy = py ? py.o - Math.ceil((py.o - y0) / ky - 0.02) * ky : y0;
        nx = Math.max(1, Math.ceil((x1 - ox) / kx - 0.02)); ny = Math.max(1, Math.ceil((y1 - oy) / ky - 0.02));
        sx = PANEL[0] / kx; sy = PANEL[1] / ky;
      } else { nx = ny = 1; sx = PANEL[0] / W; sy = PANEL[1] / H; }
      if (nx > MOST || ny > MOST || (nx * ny === 1 && area > 16)) { kind = matte ? CLAD.evenMatte : CLAD.even; nx = ny = 1; ox = x0; oy = y0; sx = PANEL[0] / W; sy = PANEL[1] / H; }
    }
    const tag = cladTag(cladCode(kind, nx, ny));
    const seed = ((((Math.round(x0 * 3) * 7 + Math.round(y0 * 3) * 13 + Math.round(q.o * 5) * 3) % SEEDS) + SEEDS) % SEEDS) * STRIDE;
    for (const p of g) for (let v = p.v0; v < p.v1; v++) {
      const i = v * 10;
      f[i + 6] = seed + (f[i] * p.nz - f[i + 2] * p.nx - ox) * sx; f[i + 7] = (f[i + 1] - oy) * sy; f[i + 9] = tag;
    }
    done += area;
  }
  return done;
}
