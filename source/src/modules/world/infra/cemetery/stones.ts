
import { capOf, type Kit } from '../kit.ts';

export type Form = 'tablet' | 'gable' | 'upright' | 'companion' | 'slant' | 'marker' | 'obelisk' | 'pedestal' | 'column' | 'cross';

export const FORMS: Record<Form, { w: number; h: number; d: number; tall?: boolean }> = {
  tablet: { w: 0.56, h: 0.95, d: 0.12 },
  gable: { w: 0.62, h: 1.3, d: 0.16 },
  upright: { w: 0.76, h: 0.86, d: 0.2 },
  companion: { w: 1.3, h: 0.9, d: 0.24 },
  slant: { w: 0.7, h: 0.46, d: 0.32 },
  marker: { w: 0.6, h: 0.2, d: 0.34 },
  obelisk: { w: 0.5, h: 3.2, d: 0.5, tall: true },
  pedestal: { w: 0.62, h: 2.3, d: 0.62, tall: true },
  column: { w: 0.56, h: 2.7, d: 0.56, tall: true },
  cross: { w: 0.3, h: 1.9, d: 0.24, tall: true },
};

type V = [number, number, number];
type P2 = [number, number];

export interface Shape { pos: number[]; nor: number[]; uv: number[]; tone: number[]; plinth: number[]; idx: number[] }

const FOOT = -0.25, GRAIN = 2.5;
const minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

class Mould {
  s: Shape = { pos: [], nor: [], uv: [], tone: [], plinth: [], idx: [] };
  tone = 1; plinth = 0;

  put(p: V, n: V) {
    const s = this.s, top = Math.abs(n[1]) > 0.75;
    s.pos.push(p[0], p[1], p[2]); s.nor.push(n[0], n[1], n[2]);
    s.uv.push(p[0] + p[2] * 0.7, top ? p[2] - p[0] * 0.3 : p[1]);
    s.tone.push(this.tone * (0.7 + 0.3 * Math.min(1, Math.max(0, (p[1] + 0.2) / 0.6)))); s.plinth.push(this.plinth);
    return s.tone.length - 1;
  }
  tri(a: number, b: number, c: number) {
    const s = this.s, at = (i: number): V => [s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]];
    const n = cross(minus(at(b), at(a)), minus(at(c), at(a)));
    if (Math.hypot(n[0], n[1], n[2]) < 1e-9) return;
    if (n[0] * s.nor[a * 3] + n[1] * s.nor[a * 3 + 1] + n[2] * s.nor[a * 3 + 2] < 0) s.idx.push(a, c, b); else s.idx.push(a, b, c);
  }
  face(p: V[], inside: V) {
    let n: V = [0, 0, 0];
    for (let i = 1; i < p.length - 1; i++) { const c = cross(minus(p[i], p[0]), minus(p[i + 1], p[0])); n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]]; }
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-9) return;
    const o = minus(p[0], inside), k = (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0 ? -1 : 1) / l;
    n = [n[0] * k, n[1] * k, n[2] * k];
    const ids = p.map((q) => this.put(q, n));
    for (let i = 1; i < ids.length - 1; i++) this.tri(ids[0], ids[i], ids[i + 1]);
  }
  on(plinth: boolean, tone = 1) { this.plinth = plinth ? 1 : 0; this.tone = tone; return this; }

  stack(y0: number, y1: number, a: P2, b: P2 = a, top = true) {
    const c: V = [0, (y0 + y1) / 2, 0], ring = (h: P2, y: number): V[] => [[-h[0], y, -h[1]], [h[0], y, -h[1]], [h[0], y, h[1]], [-h[0], y, h[1]]];
    const lo = ring(a, y0), hi = ring(b, y1);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.face(b[0] > 0 ? [lo[i], lo[j], hi[j], hi[i]] : [lo[i], lo[j], [0, y1, 0]], b[0] > a[0] + 0.005 ? [0, y1 + 5, 0] : c);
    }
    if (top && b[0] > 0) this.face(hi, [0, y0 - 1, 0]);
  }

  slab(cut: P2[], t: number, smooth = true, r = 0.018) {
    const N = cut.slice(1).map((q, i): V => { const dx = q[0] - cut[i][0], dy = q[1] - cut[i][1], l = Math.hypot(dx, dy); return [-dy / l, dx / l, 0]; });
    const unit = (n: V): V => { const l = Math.hypot(n[0], n[1], n[2]); return [n[0] / l, n[1] / l, n[2] / l]; };
    const joint = cut.map((_, i) => (i === 0 ? N[0] : i === N.length ? N[i - 1] : unit([N[i - 1][0] + N[i][0], N[i - 1][1] + N[i][1], 0])));
    const inner = cut.map(([x, y], i): P2 => [x - joint[i][0] * r, i === 0 || i === N.length ? y : y - joint[i][1] * r]);
    const tris = capOf(inner), edge = t - r;
    const blend = (n: V, m?: V): V => (smooth && m && n[0] * m[0] + n[1] * m[1] > 0.6 ? unit([n[0] + m[0], n[1] + m[1], 0]) : n);
    const band = (a: V, b: V, c: V, d: V, n0: V, n1: V) => { const i = this.put(a, n0), j = this.put(b, n1), k = this.put(c, n1), l = this.put(d, n0); this.tri(i, j, k); this.tri(i, k, l); };
    const at = (q: P2, z: number): V => [q[0], q[1], z];
    for (const g of [1, -1]) {
      const f = inner.map((q) => this.put(at(q, g * t), [0, 0, g]));
      for (const [i, j, k] of tris) this.tri(f[i], f[j], f[k]);
    }
    for (let i = 0; i < N.length; i++) {
      const n0 = blend(N[i], N[i - 1]), n1 = blend(N[i], N[i + 1]);
      band(at(cut[i], edge), at(cut[i + 1], edge), at(cut[i + 1], -edge), at(cut[i], -edge), n0, n1);
      if (r > 0) for (const g of [1, -1]) band(at(inner[i], g * t), at(inner[i + 1], g * t), at(cut[i + 1], g * edge), at(cut[i], g * edge), unit([n0[0], n0[1], g]), unit([n1[0], n1[1], g]));
    }
  }

  turn(cut: P2[], seg = 10) {
    for (let i = 0; i < cut.length - 1; i++) {
      const [r0, y0] = cut[i], [r1, y1] = cut[i + 1], l = Math.hypot(r1 - r0, y1 - y0), o = (y1 - y0) / l, u = (r0 - r1) / l;
      let pa = -1, pb = -1;
      for (let k = 0; k <= seg; k++) {
        const c = Math.cos((k / seg) * 2 * Math.PI), z = Math.sin((k / seg) * 2 * Math.PI), n: V = [c * o, u, z * o];
        const a = this.put([c * r0, y0, z * r0], n), b = this.put([c * r1, y1, z * r1], n);
        if (k) { this.tri(pa, a, b); this.tri(pa, b, pb); }
        pa = a; pb = b;
      }
    }
  }
  field(w: number, y0: number, y1: number, t: number) {
    const was = this.tone; this.tone = was * 0.9;
    for (const g of [1, -1]) this.face([[-w, y0, g * (t + 0.004)], [w, y0, g * (t + 0.004)], [w, y1, g * (t + 0.004)], [-w, y1, g * (t + 0.004)]], [0, (y0 + y1) / 2, 0]);
    this.tone = was;
  }
}

function arch(w: number, h: number, y0: number, rise: number, seg = 8): P2[] {
  const out: P2[] = [[-w / 2, y0]];
  for (let i = 0; i <= seg; i++) { const a = Math.PI * (1 - i / seg); out.push([(Math.cos(a) * w) / 2, h - rise + Math.sin(a) * rise]); }
  out.push([w / 2, y0]);
  return out;
}
const sq = (h: number): P2 => [h, h];

function model(form: Form, m: Mould) {
  const { w, h, d } = FORMS[form], x = w / 2, t = d / 2;
  switch (form) {
    case 'tablet':
      m.slab(arch(w, h, FOOT, x * 0.8), t);
      return;
    case 'gable':
      m.on(true).stack(FOOT, 0.22, [x + 0.06, t + 0.07]);
      m.on(false).slab([[-x, 0.22], [-x, h - 0.34], [-x + 0.07, h - 0.34], [0, h], [x - 0.07, h - 0.34], [x, h - 0.34], [x, 0.22]], t, false);
      return;
    case 'upright':
    case 'companion':
      m.on(true).stack(FOOT, 0.18, [x + 0.09, t + 0.09]);
      m.on(false).slab(arch(w, h, 0.18, form === 'upright' ? 0.1 : 0.08, 6), t);
      m.field(x * 0.84, 0.27, h - 0.15, t);
      return;
    case 'slant': {
      const a: V = [-x, FOOT, t], b: V = [x, FOOT, t], c: V = [x, h * 0.3, t], e: V = [-x, h * 0.3, t];
      const f: V = [-x, h, -t * 0.3], g: V = [x, h, -t * 0.3], i: V = [-x, h, -t], j: V = [x, h, -t], k: V = [-x, FOOT, -t], l: V = [x, FOOT, -t], o: V = [0, 0.05, -0.03];
      m.face([a, b, c, e], o); m.on(false, 0.88).face([e, c, g, f], o); m.on(false).face([f, g, j, i], o);
      m.face([i, j, l, k], o); m.face([a, e, f, i, k], o); m.face([b, c, g, j, l], o);
      return;
    }
    case 'marker':
      m.stack(FOOT, h, [x, t], [x - 0.03, t - 0.03]);
      return;
    case 'obelisk':
      m.on(true).stack(FOOT, 0.45, sq(x * 1.75));
      m.on(false).stack(0.45, 0.62, sq(x * 1.45), sq(x * 1.3), false);
      m.stack(0.62, 1.2, sq(x * 1.3), sq(x * 1.3), false); m.field(x * 0.95, 0.72, 1.12, x * 1.3);
      m.stack(1.2, 1.32, sq(x * 1.3), sq(x), false);
      m.stack(1.32, h - 0.4, sq(x), sq(x * 0.68), false); m.stack(h - 0.4, h, sq(x * 0.68), sq(0));
      return;
    case 'pedestal':
      m.on(true).stack(FOOT, 0.5, sq(x * 1.4));
      m.on(false).stack(0.5, 0.7, sq(x * 1.15), sq(x), false);
      m.stack(0.7, 1.62, sq(x), sq(x * 0.96), false); m.field(x * 0.66, 0.88, 1.46, x);
      m.stack(1.6, 1.7, sq(x * 0.96), sq(x * 1.18), false); m.stack(1.7, 1.82, sq(x * 1.18));
      m.stack(1.82, 2.0, sq(x * 0.9), sq(x * 0.7), false);
      m.turn([[x * 0.7, 2.0], [x * 0.9, 2.12], [x * 0.6, 2.24], [0, h]], 8);
      return;
    case 'column':
      m.on(true).stack(FOOT, 0.55, sq(x * 1.45));
      m.on(false).stack(0.55, 0.95, sq(x * 1.15));
      m.field(x * 0.8, 0.63, 0.88, x * 1.15);
      m.turn([[x * 0.95, 0.93], [x * 0.8, 1.05], [x * 0.7, h - 0.55], [x * 0.95, h - 0.42], [x * 0.95, h - 0.32], [x * 0.4, h - 0.3], [x * 0.7, h - 0.12], [0, h]]);
      return;
    case 'cross':
      m.on(true).stack(FOOT, 0.4, [x * 2.6, t * 2.4]);
      m.on(false).stack(0.4, h, [x * 0.7, t * 0.7]);
      m.stack(h - 0.62, h - 0.42, [0.48, t * 0.66]);
      m.face([[-0.48, h - 0.62, -t * 0.66], [0.48, h - 0.62, -t * 0.66], [0.48, h - 0.62, t * 0.66], [-0.48, h - 0.62, t * 0.66]], [0, h, 0]);
      return;
    default: { const never: never = form; throw never; }
  }
}

function sketch(form: Form, m: Mould) {
  const { w, h, d, tall } = FORMS[form], x = w / 2, t = d / 2;
  if (form === 'cross') { m.on(true).stack(FOOT, 0.4, [x * 2.6, t * 2.4], undefined, false); m.on(false).stack(0.4, h, [x * 0.7, t * 0.7], undefined, false); m.stack(h - 0.62, h - 0.42, [0.48, t * 0.66], undefined, false); return; }
  if (tall) { m.on(true).stack(FOOT, 0.5, sq(x * 1.5), undefined, false); m.on(false).stack(0.5, h * 0.97, sq(x * 1.05), sq(x * 0.55), false); return; }
  if (form === 'slant' || form === 'marker') { m.stack(FOOT, h * 0.85, [x, t], [x, t * 0.8]); return; }
  const rise = form === 'tablet' || form === 'gable' ? 0.24 : 0.1, y0 = form === 'tablet' ? FOOT : 0.18;
  if (y0 > 0) m.on(true).stack(FOOT, y0, [x + 0.08, t + 0.08]);
  m.on(false).slab(form === 'gable' || form === 'tablet' ? [[-x, y0], [-x, h - rise], [0, h], [x, h - rise], [x, y0]] : [[-x, y0], [-x, h - rise / 2], [x, h - rise / 2], [x, y0]], t, false, 0);
}

const made = new Map<string, Shape>();
export function shapeOf(form: Form, far = false): Shape {
  const key = far ? `${form}:far` : form;
  let s = made.get(key);
  if (!s) { const m = new Mould(); (far ? sketch : model)(form, m); made.set(key, (s = m.s)); }
  return s;
}

export interface Stance { x: number; y: number; z: number; yaw: number; form: Form;   sw: number; sh: number; sd: number;   lx: number; lz: number; stone: number; foot: number; wear: number }

export function stamp(k: Kit, s: Stance, surface: number, rgb: (tint: number) => number[], far = false) {
  const S = shapeOf(s.form, far), c = Math.cos(s.yaw), n = Math.sin(s.yaw), i0 = k.n;
  const tint = [rgb(s.stone), rgb(s.foot)], code = surface * 8 + Math.round(s.wear * 7), u0 = (s.x * 0.37) % 7, v0 = (s.z * 0.53) % 7;
  for (let i = 0; i < S.tone.length; i++) {
    const a = i * 3, y = S.pos[a + 1] * s.sh, up = Math.max(0, y), px = S.pos[a] * s.sw + up * s.lx, pz = S.pos[a + 2] * s.sd + up * s.lz;
    k.pos.push(s.x + px * c + pz * n, s.y + y, s.z - px * n + pz * c);
    const nx = S.nor[a], nz = S.nor[a + 2];
    k.nor.push(Math.round((nx * c + nz * n) * 127), Math.round(S.nor[a + 1] * 127), Math.round((nz * c - nx * n) * 127));
    k.uv.push(u0 + S.uv[i * 2] * s.sw * GRAIN, v0 + S.uv[i * 2 + 1] * s.sh * GRAIN);
    const q = tint[S.plinth[i]], t = S.tone[i];
    k.col.push(Math.min(255, q[0] * t), Math.min(255, q[1] * t), Math.min(255, q[2] * t), code);
  }
  for (const i of S.idx) k.idx.push(i0 + i);
}
