import type { XZ } from '../../core/data.ts';
import type { ChunkBuild } from './build.ts';
import type { Controls } from './controls.ts';
import { OUT, SIDES, type Crest, type Garden, type GardenSide } from './garden-site.ts';
import { normalOf, SURF, type Builder, type Frame, type P3, type Paint } from './mesh.ts';
import { font, icon, shortName, signAspect } from './paint.ts';
import { extraStyle, type Style } from './style.ts';
import { clamp, lerp, luma, mixHex, mulberry, readableOn, shade } from './util.ts';

interface Grounds {
  cb: ChunkBuild; b: Builder; st: Style; near: boolean; filled: Set<string>;
  local(at: [number, number]): [number, number];
  turn(yaw?: number): number;
  gy(u: number, d: number): number;
  block(u: number, v: number, d: number, su: number, sv: number, sd: number): void;
  lamp(u: number, v: number, d: number, color: string, intensity?: number): void;
  stringLights(a: P3, c: P3): void;
}

const IRON: Paint = { c: '#1d1f22', rough: 0.5, metal: 0.5, surf: SURF.metal };
const STONE: Paint = { c: '#b9b0a0', rough: 0.9, surf: SURF.stone };
const CHROME: Paint = { c: '#b4b8bd', rough: 0.4, metal: 0.55, surf: SURF.metal };
const POST: Paint = { c: '#eeeeea', rough: 0.5, metal: 0.2, surf: SURF.metal };
const wood = (c: string): Paint => ({ c, rough: 0.75, surf: SURF.wood });
const FRAME = wood('#3a3029'), SEAT = wood('#86603e'), FLOOR = '#8d8880';
const TURN: Record<GardenSide, number> = { front: 0, left: Math.PI / 2, right: -Math.PI / 2, back: Math.PI };
const INSET = 0.3, VALANCE = 0.62;

type Rect = [number, number, number, number];
const meets = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

function facing(b: Builder, p: Paint, n: P3, a: P3, c: P3, d: P3, e?: P3) {
  const m = normalOf(a, c, d), flip = m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0;
  if (e) { if (flip) b.face(p, a, e, d, c); else b.face(p, a, c, d, e); }
  else if (flip) b.tri(p, a, d, c); else b.tri(p, a, c, d);
}

export function garden(s: Grounds, p: NonNullable<Controls['patio']>, g: Garden) {
  const [u, d] = s.local(p.at);
  s.b.with(s.b.f.sub(u, s.gy(u, d), d, s.turn(p.yaw)), () => new Plot(s, p, g).build());
}

class Plot {
  s: Grounds; b: Builder; g: Garden; F: Frame; hw: number; hd: number; near: boolean;
  ceiling: number; eave: number; hem: number;
  back = 0;
  cover: string; ink: string; gates: { side: GardenSide; x: number; w: number }[] = [];
  kept: Rect[] = []; columns: [number, number][]; ways: [number, number][] = []; piers = new Set<string>();

  constructor(s: Grounds, p: NonNullable<Controls['patio']>, g: Garden) {
    this.s = s; this.b = s.b; this.g = g; this.F = s.b.f; this.hw = p.w / 2; this.hd = p.d / 2; this.near = s.near;
    const F = this.F, st = s.st;
    this.cover = g.coverColor ?? (luma(st.accent) < 0.5 ? st.accent : '#e4ddcc');
    this.ink = g.textColor ?? readableOn(this.cover);
    this.ceiling = g.under - F.oy - 0.03;
    if (g.fall && g.fall.dir[0] * F.nx + g.fall.dir[1] * F.nz > 0.95) this.back = g.fall.rise;
    this.eave = Math.max(g.top - F.oy - this.back, this.ceiling + VALANCE);
    this.hem = Math.min(this.eave - VALANCE, this.ceiling);
    this.columns = corners(g.ring).map((q) => this.toLocal(q));
  }

  toLocal([x, z]: XZ): [number, number] { const F = this.F; return [(x - F.ox) * F.tx + (z - F.oz) * F.tz, (x - F.ox) * F.nx + (z - F.oz) * F.nz]; }
  ground(x: number, z: number) { return this.b.with(this.F, () => this.s.gy(x, z)); }
  floor(x: number, z: number) { return this.ground(clamp(x, -this.hw, this.hw), clamp(z, -this.hd, this.hd)) + 0.1; }
  len(k: GardenSide) { return (OUT[k][1] ? this.hw : this.hd) * 2; }
  depthOut(k: GardenSide) { return OUT[k][1] ? this.hd : this.hw; }
  on(k: GardenSide, x: number, out = 0): [number, number] { const [ou, od] = OUT[k], r = this.depthOut(k) + out; return [od * x + ou * r, -ou * x + od * r]; }
  within<T>(k: GardenSide, out: number, fn: () => T) { const [x, z] = this.on(k, 0, out); return this.b.with(this.F.sub(x, 0, z, TURN[k]), fn); }
  floorOn(k: GardenSide, x: number, out: number) { const [a, c] = this.on(k, x, out); return this.floor(a, c); }
  rect(k: GardenSide, x0: number, x1: number, o0: number, o1: number): Rect { const [a, c] = this.on(k, x0, o0), [e, h] = this.on(k, x1, o1); return [Math.min(a, e), Math.min(c, h), Math.max(a, e), Math.max(c, h)]; }
  closed(k: GardenSide) { return !this.g.walled.includes(k); }

  build() {
    this.lay();
    this.pave();
    for (const k of SIDES) if (this.closed(k)) { if (this.near) this.fence(k); else this.farFence(k); }
    this.roof();
    this.furnish();
    if (this.near) {
      const n = this.hw * 2 > 12 ? 2 : 1;
      for (let i = 0; i < n; i++) this.s.lamp(n > 1 ? (i ? 4 : -4) : 0, this.ceiling - 0.6, 0.5, '#ffc98a', 1.8);
    }
  }

  lay() {
    const g = this.g, first = SIDES.find((k) => this.closed(k));
    for (const q of g.gates ?? (first ? [{ side: first, at: 0.5, w: 2.4 }] : [])) {
      const L = this.len(q.side), w = Math.min(q.w, Math.max(1.6, L - 2.4));
      if (!this.closed(q.side) || L < 3) continue;
      this.gates.push({ side: q.side, w, x: clamp((q.at - 0.5) * L, -L / 2 + w / 2 + 1, L / 2 - w / 2 - 1) });
    }
    for (const q of this.gates) this.kept.push(this.rect(q.side, q.x - q.w / 2 + 0.2, q.x + q.w / 2 - 0.2, -this.depthOut(q.side) * 2, 1));
    for (const [x, z] of this.columns) this.kept.push([x - 0.35, z - 0.35, x + 0.35, z + 0.35]);
    for (const t of g.taken) { const [x, z] = this.toLocal(t.at); this.kept.push([x - t.r, z - t.r, x + t.r, z + t.r]); }
    for (const d of g.doors) {
      const [x, z] = this.toLocal(d.at); this.ways.push([x, z]);
      const [ox, oz] = this.toLocal([d.at[0] + d.out[0] * 3, d.at[1] + d.out[1] * 3]);
      this.kept.push([Math.min(x, ox) - 1.2, Math.min(z, oz) - 1.2, Math.max(x, ox) + 1.2, Math.max(z, oz) + 1.2]);
    }
  }

  pave() {
    const { b, hw, hd } = this, top: Paint = { c: FLOOR, rough: 0.9, surf: SURF.stone }, edge: Paint = { c: shade(FLOOR, -0.25), rough: 0.9 };
    const step = this.near ? 1.5 : 5, nu = Math.max(1, Math.round((hw * 2) / step)), nd = Math.max(1, Math.round((hd * 2) / step));
    const at = (i: number, j: number): P3 => { const x = lerp(-hw, hw, i / nu), z = lerp(-hd, hd, j / nd); return [x, this.floor(x, z), z]; };
    const down = (p: P3): P3 => [p[0], Math.min(p[1], this.ground(p[0], p[2])) - 0.4, p[2]];
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nd; j++) b.face(top, at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j));
      const a = at(i, nd), c = at(i + 1, nd), e = at(i + 1, 0), h = at(i, 0);
      b.face(edge, down(a), down(c), c, a); b.face(edge, down(e), down(h), h, e);
    }
    for (let j = 0; j < nd; j++) {
      const a = at(0, j), c = at(0, j + 1), e = at(nu, j + 1), h = at(nu, j);
      b.face(edge, down(a), down(c), c, a); b.face(edge, down(e), down(h), h, e);
    }
  }

  spans(k: GardenSide): [number, number][] {
    const h = this.len(k) / 2 - INSET, out: [number, number][] = [];
    let a = -h;
    for (const q of this.gates.filter((q) => q.side === k).sort((m, n) => m.x - n.x)) { if (q.x - q.w / 2 > a) out.push([a, q.x - q.w / 2]); a = q.x + q.w / 2; }
    if (a < h) out.push([a, h]);
    return out;
  }

  farFence(k: GardenSide) {
    const p: Paint = { c: mixHex('#2a2a2c', FLOOR, 0.3), rough: 0.8 }, h = this.g.enclosureH * 0.6;
    this.within(k, -INSET, () => { for (const [a, e] of this.spans(k)) { const y0 = this.floorOn(k, a, -INSET), y1 = this.floorOn(k, e, -INSET); this.b.face(p, [a, y0, 0], [e, y1, 0], [e, y1 + h, 0], [a, y0 + h, 0]); } });
  }

  fence(k: GardenSide) {
    const { b, g } = this, H = g.enclosureH, y = (x: number) => this.floorOn(k, x, -INSET);
    const pier: Paint = { c: g.pierColor, rough: 0.9, surf: SURF.brick }, wall: Paint = { c: g.wallColor, rough: 0.9, surf: SURF.plain };
    this.within(k, -INSET, () => {
      const post = (x: number, tall: number) => {
        const [wx, wz] = this.on(k, x, -INSET), key = `${wx.toFixed(1)},${wz.toFixed(1)}`;
        if (this.piers.has(key)) return;
        this.piers.add(key);
        const f = y(x), r = tall > H ? 0.24 : 0.2;
        b.box(STONE, x - r - 0.02, f - 0.5, -r - 0.02, x + r + 0.02, f + tall * 0.3, r + 0.02, 'd');
        b.box(pier, x - r, f + tall * 0.3, -r, x + r, f + tall, r, 'td');
        b.box(STONE, x - r - 0.05, f + tall, -r - 0.05, x + r + 0.05, f + tall + 0.1, r + 0.05, '');
      };
      for (const [a, e] of this.spans(k)) {
        const n = Math.max(1, Math.round((e - a) / 4.2)), ends = this.len(k) / 2 - INSET - 0.01;
        for (let i = 0; i <= n; i++) { const x = lerp(a, e, i / n); post(x, (i === 0 || i === n) && Math.abs(x) < ends ? H + 0.35 : H); }
        for (let i = 0; i < n; i++) {
          const x0 = lerp(a, e, i / n), x1 = lerp(a, e, (i + 1) / n), y0 = y(x0), y1 = y(x1), t = 0.11;
          const A: P3 = [x0, y0 - 0.5, t], B: P3 = [x1, y1 - 0.5, t], C: P3 = [x1, y1 + 0.22, t], D: P3 = [x0, y0 + 0.22, t];
          const z = (q: P3): P3 => [q[0], q[1], -t];
          b.face(wall, A, B, C, D); b.face(wall, z(B), z(A), z(D), z(C)); b.face(wall, D, C, z(C), z(D));
          for (const v of [0.34, H - 0.22]) b.beam(IRON, [x0, y0 + v, 0], [x1, y1 + v, 0], 0.05);
          const m = Math.round((x1 - x0) / 0.2);
          for (let j = 1; j < m; j++) {
            const x = lerp(x0, x1, j / m), f = lerp(y0, y1, j / m);
            b.box(IRON, x - 0.013, f + 0.22, -0.013, x + 0.013, f + H - 0.05, 0.013, 'd');
          }
          this.s.block((x0 + x1) / 2, (y0 + y1) / 2 + H / 2 - 0.1, 0, x1 - x0 + 0.3, H + 0.4, 0.35);
        }
      }
      for (const q of this.gates) if (q.side === k) for (const sg of [-1, 1]) {
        const x = q.x + sg * (q.w / 2 - 0.05), f = y(x), w = Math.min(1.1, q.w / 2);
        this.kept.push(this.rect(k, x - 0.15, x + 0.15, -INSET - w, -INSET));
        for (const v of [0.2, H - 0.2]) b.beam(IRON, [x, f + v, -0.25], [x, f + v, -0.25 - w], 0.05);
        for (let j = 0; j <= 6; j++) b.box(IRON, x - 0.016, f + 0.1, -0.25 - (w * j) / 6 - 0.016, x + 0.016, f + H - 0.05, -0.25 - (w * j) / 6 + 0.016, 'd');
      }
    });
  }

  lettering() {
    const { g, hw, hd } = this, cb = this.s.cb;
    const st = extraStyle(this.s.st, { text: g.text ?? shortName(this.s.st).toUpperCase(), bg: this.cover, fg: this.ink, font: g.font, icon: 'none', sub: '' });
    const text = st.text.replace(/\n/g, ' '), aspect = Math.max(1, signAspect(st, false) - 0.8) * 1.45;
    const cap = Math.min(0.3, Math.min(hw * 1.6, Math.max(hd * 1.2, 4)) / aspect), w = cap * aspect, W = w + 0.2, H = cap + 0.12;
    const t = cb.atlas.add(W, H, this.ink, (c, X, Y) => {
      c.font = font(st.font, 100);
      const m = c.measureText(text), tall = m.actualBoundingBoxAscent || 70, k = Math.min(((Y * cap) / H) / tall, ((X * w) / W) / Math.max(1, m.width));
      c.font = font(st.font, 100 * k); c.fillStyle = this.ink; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      c.fillText(text, X / 2, Y / 2 + (tall * k) / 2);
    }, 2);
    t.cut = true;
    return { w, print: (u: number, v: number, d: number) => cb.sign(t, (q) => q.quad([u - W / 2, v - H / 2, d], [u + W / 2, v - H / 2, d], [u + W / 2, v + H / 2, d], [u - W / 2, v + H / 2, d]), [0.9, 0.03, 2]) };
  }

  roof() {
    const { b, g, hw, hd, eave, hem, near, back, ceiling } = this;
    const A: Paint = { c: shade(this.cover, -0.05), rough: 0.9, surf: SURF.fabric, glow: 0.05 };
    const under: Paint = { ...A, c: shade(this.cover, -0.35), glow: 0.3 }, trim: Paint = { c: this.ink, rough: 0.8, glow: 0.1 };
    const skin = (n: P3, a: P3, c: P3, d: P3, e?: P3) => { facing(b, A, n, a, c, d, e); if (near) facing(b, under, [-n[0], -n[1], -n[2]], a, c, d, e); };
    const rise = g.rise ?? clamp(hw * 0.5, 1.2, 4), base = (z: number) => eave + back * (0.5 - z / (hd * 2));
    const P = (x: number, z: number, up = 0): P3 => [x, base(z) + up, z];
    for (const sg of [-1, 1]) {
      skin([sg, 1, 0], P(sg * hw, hd), P(0, hd, rise), P(0, -hd, rise), P(sg * hw, -hd));
      skin([0, 0, sg], P(-hw, sg * hd), P(hw, sg * hd), P(0, sg * hd, rise));
    }
    facing(b, under, [0, -1, 0], [-hw, ceiling, hd], [hw, ceiling, hd], [hw, ceiling, -hd], [-hw, ceiling, -hd]);
    if (near) this.s.block(0, ceiling + 0.15, 0, hw * 2, 0.3, hd * 2);

    const ink = this.lettering();
    for (const k of SIDES) {
      const L = this.len(k), h = L / 2, crown = (x: number) => base(this.on(k, x)[1]);
      this.within(k, 0, () => {
        const wall = (z: number): [P3, P3, P3, P3] => [[-h, hem, z], [h, hem, z], [h, crown(h), z], [-h, crown(-h), z]];
        facing(b, A, [0, 0, 1], ...wall(0)); facing(b, under, [0, 0, -1], ...wall(-0.01));
        if (k === 'back' || !this.closed(k)) return;
        b.box(trim, -h, hem + 0.04, 0, h, hem + 0.065, 0.008, 'blrtd');
        if (eave - hem > 0.6) b.box(trim, -h, hem + 0.58, 0, h, hem + 0.6, 0.008, 'blrtd');
        const count = g.repeat ? Math.max(k === 'front' ? 1 : 0, Math.floor((L - 0.6) / (ink.w + (k === 'front' ? Math.max(1.3, ink.w * 0.6) : 2.5)))) : k === 'front' ? 1 : 0;
        for (let i = 0; i < count; i++) ink.print(lerp(-h, h, (i + 0.5) / count), hem + 0.32, 0.014);
      });
    }

    const pi = 0.75, taken = new Set<string>();
    if (!near) for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(POST, sx * (hw - pi) - 0.1, -0.5, sz * (hd - pi) - 0.1, sx * (hw - pi) + 0.1, ceiling, sz * (hd - pi) + 0.1, 'td');
    g.crests.forEach((c, i) => {
      const m = g.crests.length, gap = Math.min(rise * 0.85, (hw * 1.3) / m), size = Math.min(rise * 0.6, m > 1 ? gap * 1.05 : rise), x = (i - (m - 1) / 2) * gap * 1.2;
      const mid = eave + rise * 0.36, w = size * 0.44;
      this.s.cb.sign(crest(this.s.cb, this.s.st, c, size), (q) => q.quad([x - w, mid - size / 2, hd + 0.02], [x + w, mid - size / 2, hd + 0.02], [x + w, mid + size / 2, hd + 0.02], [x - w, mid + size / 2, hd + 0.02]), [0.55, 0.02, luma(c.bg) > 0.3 ? 0.12 : 0.4]);
    });
    if (!near) return;
    for (const k of SIDES) {
      const row = this.len(k) / 2 - pi, n = Math.max(1, Math.round((row * 2) / 5.5));
      for (let i = 0; i <= n; i++) {
        let x = lerp(-row, row, i / n);
        const gate = this.gates.find((q) => q.side === k && Math.abs(q.x - x) < q.w / 2 + 0.5);
        if (gate) x = gate.x + (x < gate.x ? -1 : 1) * (gate.w / 2 + 0.7);
        const [px, pz] = this.on(k, x, -pi), key = `${px.toFixed(1)},${pz.toFixed(1)}`;
        if (taken.has(key) || !this.clearFor(px, pz) || g.taken.some((t) => { const [a, c] = this.toLocal(t.at); return Math.hypot(a - px, c - pz) < 0.6; })) continue;
        taken.add(key);
        const f = this.floor(px, pz);
        b.box(POST, px - 0.1, f - 0.3, pz - 0.1, px + 0.1, ceiling, pz + 0.1, 'td');
        this.s.block(px, f + 1.5, pz, 0.24, 3, 0.24);
        this.kept.push([px - 0.3, pz - 0.3, px + 0.3, pz + 0.3]);
      }
    }
    for (const [x, z] of this.columns) b.box(POST, x - 0.2, this.floor(x, z) - 0.3, z - 0.2, x + 0.2, ceiling, z + 0.2, 'td');

    const beamY = ceiling - 0.08, n = Math.max(1, Math.round((hd * 2) / 2.6)), ribs: number[] = [];
    for (const k of SIDES) { const h = this.len(k) / 2 - pi, [a, c] = this.on(k, -h, -pi), [e, f] = this.on(k, h, -pi); b.beam(FRAME, [a, beamY, c], [e, beamY, f], 0.16); }
    for (let i = 1; i < n; i++) {
      const z = lerp(-hd + pi, hd - pi, i / n);
      ribs.push(z);
      b.beam(FRAME, [-hw + pi, beamY, z], [hw - pi, beamY, z], 0.14);
    }
    const x = hw - 0.8, z = hd - 0.8, y = Math.max(2.5, Math.min(beamY - 0.12, hem + 0.1));
    if (x < 1 || z < 0.8) return;
    const rows = ribs.length ? ribs : [0], m = Math.max(1, Math.round((x * 2) / 6));
    for (const r of [z - 0.1, ...rows, ...(rows.length < 2 ? [-z + 0.1] : [])]) for (let i = 0; i < m; i++) this.s.stringLights([lerp(-x, x, i / m), y, r], [lerp(-x, x, (i + 1) / m), y, i % 2 ? r : r - 0.5]);
  }

  clearFor(x: number, z: number) { return !this.ways.some(([a, c]) => Math.hypot(a - x, c - z) < 1.8) && !this.columns.some(([a, c]) => Math.hypot(a - x, c - z) < 1.5); }
  free(r: Rect) { return r[0] > -this.hw + 0.5 && r[2] < this.hw - 0.5 && r[1] > -this.hd + 0.5 && r[3] < this.hd - 0.5 && !this.kept.some((q) => meets(q, r)); }

  furnish() {
    if (this.g.bar) this.bar();
    if (this.s.filled.has('seating')) return;
    const su = 2, sd = 1.5, W = this.hw * 2 - 2, D = this.hd * 2 - 2;
    let nu = clamp(Math.floor((W + 0.9) / (su + 0.9)), 1, 10), nd = clamp(Math.floor((D + 1) / (sd + 1)), 1, 6);
    while (nu * nd > 24) { if (nu > nd) nu--; else nd--; }
    const r = mulberry(this.s.st.seed ^ 0x51ed);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nd; j++) {
      const z = -this.hd + 1 + (D * (j + 0.5)) / nd, x0 = -this.hw + 1 + (W * (i + 0.5)) / nu;
      const foot = (x: number, pad = 0): Rect => [x - su / 2 - pad, z - sd / 2 - pad, x + su / 2 + pad, z + sd / 2 + pad];
      const x = [0, 0.5, -0.5, 1, -1].map((o) => x0 + o).find((q) => this.free(foot(q)));
      if (x === undefined) continue;
      this.kept.push(foot(x, 0.35));
      const y = this.floor(x, z);
      this.b.with(this.F.sub(x, y, z, (r() - 0.5) * 0.12), () => this.table());
      if (this.near) this.s.block(x, y + 0.45, z, su * 0.95, 0.9, sd * 0.95);
    }
  }

  table() {
    const b = this.b;
    if (!this.near) { b.box(SEAT, -0.8, 0.4, -0.45, 0.8, 0.78, 0.45, 'd'); return; }
    for (let i = 0; i < 4; i++) b.box(SEAT, -1, 0.72, -0.4 + i * 0.2, 1, 0.77, -0.215 + i * 0.2, '');
    for (const s of [-1, 1]) {
      b.box(SEAT, -1, 0.42, s * 0.62 - 0.13, 1, 0.47, s * 0.62 + 0.13, '');
      for (const x of [-0.7, 0.7]) { b.beam(SEAT, [x, -0.2, s * 0.7], [x, 0.73, s * 0.2], 0.08); if (s > 0) b.box(IRON, x - 0.03, 0.36, -0.72, x + 0.03, 0.42, 0.72, ''); }
    }
  }

  bar() {
    const deep = 2.3, o0 = -1.1 - deep, o1 = -1.1;
    for (const L of [5.4, 4.2]) for (const k of ['back', 'right', 'left'] as GardenSide[]) {
      const half = this.len(k) / 2;
      for (let i = 0; i <= 12; i++) {
        const x = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.3;
        if (Math.abs(x) + L / 2 > half - 1) continue;
        const r = this.rect(k, x - L / 2, x + L / 2, o0, o1);
        if (!this.free(r)) continue;
        this.kept.push(this.rect(k, x - L / 2 - 0.5, x + L / 2 + 0.5, o0 - 1.2, o1));
        const [cx, cz] = this.on(k, x, (o0 + o1) / 2), y = Math.max(this.floor(r[0], r[1]), this.floor(r[2], r[3]), this.floor(cx, cz));
        this.b.with(this.F.sub(cx, y, cz, TURN[k] + Math.PI), () => this.trailer(L, deep));
        return;
      }
    }
  }

  trailer(L: number, deep: number) {
    const b = this.b, h = L / 2 - 0.7, f = deep / 2 - 0.1, tall = 2.55, e = 0.65;
    const sec = (k: number): [number, number][] => {
      const lo = lerp(0.45, 1.3, k), hi = lerp(tall, 1.5, k), w = lerp(f, f * 0.7, k), c = Math.min(0.55, (hi - lo) / 2.2);
      return [[-w, lo], [w, lo], [w, hi - c], [w - c * 0.3, hi - c * 0.3], [w - c, hi], [-w + c, hi], [-w + c * 0.3, hi - c * 0.3], [-w, hi - c]];
    };
    b.prismU(CHROME, -h, h, sec(0));
    for (const s of [-1, 1]) {
      const steps = [0, 0.4, 0.8];
      steps.forEach((k, i) => {
        const A = sec(k), B = sec(steps[i + 1] ?? 1.05), x0 = s * (h + (e * i) / 3), x1 = s * (h + (e * (i + 1)) / 3);
        A.forEach((q, j) => { const m = (j + 1) % A.length, o = A[m], n: P3 = [s, (q[1] + o[1]) / 2 - 1.4, (q[0] + o[0]) / 2]; facing(b, CHROME, n, [x0, q[1], q[0]], [x0, o[1], o[0]], [x1, B[m][1], B[m][0]], [x1, B[j][1], B[j][0]]); });
        if (i === 2) for (let j = 1; j + 1 < B.length; j++) facing(b, CHROME, [s, 0, 0], [x1, B[0][1], B[0][0]], [x1, B[j][1], B[j][0]], [x1, B[j + 1][1], B[j + 1][0]]);
      });
      for (const z of [-f + 0.08, f - 0.2]) b.box(IRON, -0.35, -0.3, z, 0.35, 0.55, z + 0.14, 'd');
    }
    b.box({ c: this.cover, rough: 0.5 }, -h, 0.75, f - 0.01, h, 0.87, f + 0.012, 'b');
    b.box({ c: '#ffcf8a', glow: 1.6, day: 0.25, rough: 0.4 }, -h + 0.3, 1.2, f - 0.01, h - 0.3, 1.95, f + 0.012, 'b');
    b.box(wood('#5a3f2a'), -h + 0.2, 1.12, f, h - 0.2, 1.18, f + 0.35, '');
    if (!this.near) return;
    this.s.block(0, 1.2, 0, L, 2.6, deep);
    for (let x = -h + 0.5, i = 0; x < h - 0.45; x += 0.22, i++) b.box({ c: ['#3d5a2e', '#7a4a1a', '#5a1e22'][i % 3], rough: 0.3 }, x, 1.5, f + 0.012, x + 0.08, 1.78, f + 0.05, 'bd');
  }
}

function corners(ring: XZ[]): XZ[] {
  const n = ring.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = ring[i], c = ring[(i + 1) % n]; area += a[0] * c[1] - c[0] * a[1]; }
  const sg = area > 0 ? 1 : -1;
  const inward = (a: XZ, c: XZ): XZ => { const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1; return [(-dz / l) * sg, (dx / l) * sg]; };
  return ring.map((p, i) => {
    const m = inward(ring[(i + n - 1) % n], p), o = inward(p, ring[(i + 1) % n]), k = 0.6 / Math.max(0.3, 1 + m[0] * o[0] + m[1] * o[1]);
    return [p[0] + (m[0] + o[0]) * k, p[1] + (m[1] + o[1]) * k];
  });
}

function crest(cb: ChunkBuild, st: Style, c: Crest, size: number) {
  const fg = c.fg ?? readableOn(c.bg), rim = readableOn(c.bg), text = (c.text ?? '').toUpperCase();
  const pic = extraStyle({ ...st, icon: st.icon === 'none' ? 'star' : st.icon }, { icon: c.icon }).icon;
  const t = cb.atlas.add(size * 0.88, size, c.bg, (x, W, H) => {
    const path = (m: number) => {
      x.beginPath(); x.moveTo(W * m, H * (0.08 + m * 0.6)); x.quadraticCurveTo(W / 2, H * (m * 0.6 - 0.03), W * (1 - m), H * (0.08 + m * 0.6));
      x.quadraticCurveTo(W * (1 - m), H * 0.7, W / 2, H * (0.99 - m)); x.quadraticCurveTo(W * m, H * 0.7, W * m, H * (0.08 + m * 0.6)); x.closePath();
    };
    path(0.01); x.fillStyle = shade(c.bg, -0.4); x.fill();
    path(0.04); x.fillStyle = c.bg; x.fill();
    path(0.08); x.lineWidth = W * 0.025; x.strokeStyle = rim; x.stroke();
    x.fillStyle = rim; x.textAlign = 'center'; x.textBaseline = 'middle';
    if (text) { x.font = font('classic', Math.round(H * 0.11)); x.fillText(text, W / 2, H * 0.22, W * 0.74); }
    icon(x, pic === 'none' ? 'star' : pic, W / 2, H * (text ? 0.52 : 0.45), W * 0.46, fg, c.bg, text[0] ?? 'A');
  }, 1.8);
  t.cut = true;
  return t;
}
