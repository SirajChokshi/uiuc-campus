import type { Mesh } from './mesh.ts';
import { isPlanter } from './planters.ts';
import { plainYard } from './showcase/yard.ts';
import type { Barrier, Item, PedHead, SignalPole, Span } from './props.ts';
import { L } from './surfaces.ts';
import { lampHeight } from './survey.ts';
import { bulbOf, finishOf, fixturesOf, isBackless, isShare, isWave, paintOf, stuffOf, surveyed, yes } from './traits.ts';
import type { Terrain } from './terrain.ts';
import { clamp, dist, hash2, lerp, rng } from './util.ts';

export interface SignQuad { key: string; c: number[] }

export interface Lens { x: number; y: number; z: number; yaw: number; c: number; phase: number; slot: number }

const DARK = 0x2b2e30, GALV = 0x9a9ea2, BLACK = 0x1e2022;

export const LAMP: Record<string, { at: [number, number, number]; color: number; power: number; range: number }> = {
  lamp: { at: [0, 8.1, -2.3], color: 0xffd9a8, power: 6, range: 24 },
  post_lamp: { at: [0, 3.9, 0], color: 0xffd29a, power: 3, range: 15 },
  floodlight: { at: [0, 15, -10], color: 0xf0f4ff, power: 20, range: 45 },
  bike_shelter: { at: [0, 2.6, 0], color: 0xfff1dc, power: 2, range: 10 },
  lot_lamp: { at: [0, 9, 0], color: 0xe8eeff, power: 8, range: 28 },
  emergency_phone: { at: [0, 3.0, 0], color: 0x3060ff, power: 1, range: 7 },
};

export const bannerAt = (top: number): [y: number, h: number] => (top >= 6 ? [Math.min(top * 0.48, 3.6), 1.6] : [Math.max(1.9, top - 2.6), 1.2]);
const NOMINAL: Record<string, number> = { lamp: 8.2, lot_lamp: 9.2, post_lamp: 4.3 };
const poleH = (it: Item) => {
  const n = NOMINAL[it.kind] ?? 4, h = it.src && surveyed(it.src.tags) ? lampHeight(it.src) : 0;
  return it.low ? 1 : h ? clamp(h, n * 0.7, n * 1.5) : n;
};
const mastH = (it: Item) => {
  const n = fixturesOf(it.src?.tags);
  return it.src?.height && it.src.height > 8 ? it.src.height : n && n < 10 ? 13 : n > 25 ? 24 : 18;
};
export function glowOf(it: Item) {
  const l = LAMP[it.kind];
  if (!l) return undefined;
  const t = it.src?.tags;
  if (!(NOMINAL[it.kind] || it.kind === 'floodlight') || !surveyed(t)) return l;
  const color = bulbOf(t) ?? l.color;
  if (it.low) return { at: [0, 1.1, 0] as [number, number, number], color, power: 0.8, range: 7 };
  const k = it.kind === 'floodlight' ? mastH(it) / 18 : poleH(it) / NOMINAL[it.kind];
  return { at: [l.at[0], l.at[1] * k, l.at[2]] as [number, number, number], color, power: l.power, range: l.range * clamp(k, 0.8, 1.25) };
}

export function colliderOf(it: Item): number[] | null {
  switch (it.kind) {
    case 'lamp': case 'lot_lamp': return [0.18, 6];
    case 'floodlight': return [0.35, 10];
    case 'post_lamp': return it.low ? [0.12, 1] : [0.14, 4];
    case 'flagpole': return [0.14, 4];
    case 'bike_repair': return [0.3, 1.4, 0.2];
    case 'bench': return [1.8, 0.85, 0.6];
    case 'hydrant': return [0.18, 0.8];
    case 'bike_rack': return isShare(it.src) ? null : [(it.size ?? 4) * 0.9, 0.9, 0.7];
    case 'emergency_phone': return [0.35, 3, 0.35];
    case 'bin': return yes(it.src?.tags?.dual) ? [1.3, 1, 0.6] : [0.32, 1];
    case 'bollard': return [0.12, 1];
    case 'mailbox': return [0.55, 1.3, 0.55];
    case 'picnic': return [1.8, 0.8, 1.5];
    case 'fountain': return [it.size ?? 3, 0.6];
    case 'statue': return [1.4, 3, 1.4];
    case 'cabinet': return [1.2, 1.4, 0.6];
    case 'charger': return [0.4, 1.5, 0.25];
    case 'drinking': return [0.25, 1];
    case 'utility_pole': return [0.16, 10];
    case 'sculpture': return [0.9, 2.5];
    case 'dumpster': return [1.9, 1.4, 1.3];
    case 'kiosk': return [0.5, 2];
    case 'crossbuck': return [0.3, 4];
    case 'transit_kiosk': return [1, 2, 0.35];
    case 'notice_board': case 'building_sign': return [1.5, 1.7, 0.2];
    case 'jet': case 'asset': case 'manhole': case 'lawn_chair': return null;
    default: return [0.06, 3];
  }
}

function quad(m: Mesh, out: SignQuad[], key: string, x: number, y: number, z: number, w: number, h: number, back = false) {
  const s = back ? 1 : -1;
  out.push({ key, c: [...m.P(x - (s * w) / 2, y - h / 2, z), ...m.P(x + (s * w) / 2, y - h / 2, z), ...m.P(x + (s * w) / 2, y + h / 2, z), ...m.P(x - (s * w) / 2, y + h / 2, z)] });
}
function look(m: Mesh, mat = '', fallback: number, paint?: number) {
  const f = mat.split(';')[0];
  if (paint !== undefined) return m.solid(paint);
  if (/stone|granite|concrete|marble/.test(f)) return m.use(L.cast, 0xffffff, 1, 0);
  return m.metal(/bronze/.test(f) ? 0x5c4a34 : /rust/.test(f) ? 0x7a4a30 : /steel|iron|alumin/.test(f) ? (/cast/.test(f) ? DARK : 0xa8acb0) : fallback);
}
function post(m: Mesh, h: number) { m.metal(GALV); m.box(0, 0, 0.03, 0.06, h, 0.05); }
function plate(m: Mesh, out: SignQuad[], key: string, y: number, w: number, h: number, shape: 'rect' | 'oct' | 'diamond' | 'tri' = 'rect') {
  quad(m, out, key, 0, y, -0.012, w, h);
  m.metal(0x8c9094);
  const z = 0;
  if (shape === 'rect') { m.box(0, y - h / 2, z, w, h, 0.015, true); return; }
  const pts = shape === 'oct' ? Array.from({ length: 8 }, (_, i) => [Math.cos((i + 0.5) * 0.7854) * w * 0.54, Math.sin((i + 0.5) * 0.7854) * h * 0.54])
    : shape === 'diamond' ? [[0, -h / 2], [w / 2, 0], [0, h / 2], [-w / 2, 0]] : [[0, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const c = m.P(0, y, z), nx = m.sn, nz = m.cs, i0 = m.v(c[0], c[1], c[2], nx, 0, nz, 0, 0);
  for (const [a, b] of pts) { const p = m.P(a, y + b, z); m.v(p[0], p[1], p[2], nx, 0, nz, 0, 0); }
  for (let i = 0; i < pts.length; i++) m.idx.push(i0, i0 + 1 + i, i0 + 1 + ((i + 1) % pts.length));
}

const FINISH = { bare: 0x9a9ea2, black: 0x2a2c2e, green: 0x24402e };
function lampLook(m: Mesh, it: Item, paint: number, glow: number) {
  const t = it.src?.tags, told = surveyed(t), f = told ? finishOf(t) ?? (t!.lamp_use && it.kind === 'lamp' ? 'black' : undefined) : undefined, h = poleH(it);
  if (told && yes(t!.banner) && !it.low) {
    const [y, bh] = bannerAt(h);
    m.solid(0xe84a27).box(0, y, 0.45, 0.03, bh * 0.25, 0.62, true); m.solid(0x16264a).box(0, y + bh * 0.25, 0.45, 0.03, bh * 0.75, 0.62);
  }
  return { h, body: f ? FINISH[f] : paint, glow: (told && bulbOf(t)) || glow };
}

export function buildItem(m: Mesh, out: SignQuad[], it: Item, lod: number) {
  m.frame(it.x, it.y - 0.03, it.z, it.yaw);
  const lo = lod > 0, seg = lo ? 4 : 8;
  switch (it.kind) {
    case 'lamp': {
      const { h, body, glow } = lampLook(m, it, 0x6d7175, 0xffe2b8);
      if (!lo) m.use(L.concrete, 0xffffff, 1, 0).cyl(0, -0.2, 0, 0.3, 0.28, 0.7, 8);
      m.metal(body);
      m.cyl(0, 0, 0, 0.13, 0.07, h, seg, false);
      m.rod(0, h - 0.3, 0, 0, h + 0.15, -2.0, 0.05, 4);
      m.box(0, h + 0.05, -2.3, 0.32, 0.14, 0.75, true);
      m.use(L.glow, glow, 1, 0); m.box(0, h, -2.3, 0.26, 0.06, 0.6, true);
      return;
    }
    case 'lot_lamp': {
      const { h, body, glow } = lampLook(m, it, 0x4a4440, 0xf0f4ff);
      m.use(L.concrete, 0xffffff, 1, 0); m.cyl(0, -0.2, 0, 0.35, 0.35, 1, seg);
      m.metal(body); m.box(0, 0.8, 0, 0.16, h - 0.8, 0.16);
      for (const s of [-1, 1]) { m.metal(body); m.box(0, h - 0.1, s * 0.5, 0.45, 0.14, 0.8, true); m.use(L.glow, glow, 1, 0); m.box(0, h - 0.14, s * 0.55, 0.38, 0.05, 0.6, true); }
      return;
    }
    case 'post_lamp': {
      const { h, body, glow } = lampLook(m, it, BLACK, 0xffdcae), y = h - 0.68;
      m.metal(body);
      if (it.low) {
        if (lo) return;
        m.cyl(0, -0.1, 0, 0.1, 0.1, 0.95, seg, false); m.cyl(0, 1.02, 0, 0.12, 0.1, 0.06, seg);
        m.use(L.glow, glow, 1, 0); m.cyl(0, 0.85, 0, 0.09, 0.09, 0.17, seg, false);
        return;
      }
      m.cyl(0, -0.1, 0, 0.16, 0.12, 0.8, seg); m.cyl(0, 0.7, 0, 0.07, 0.055, y - 0.72, seg, false);
      if (!lo) m.cyl(0, y - 0.12, 0, 0.08, 0.16, 0.15, seg, false);
      m.use(L.glow, glow, 1, 0); m.cyl(0, y, 0, 0.15, 0.24, 0.3, seg, false); m.cyl(0, y + 0.3, 0, 0.24, 0.1, 0.32, seg);
      m.metal(body); m.cyl(0, y + 0.6, 0, 0.12, 0.01, 0.12, seg, false);
      return;
    }
    case 'utility_pole': {
      m.solid(0x5b4a3a); m.cyl(0, -0.3, 0, 0.16, 0.11, WIRE_H + 0.9, lo ? 4 : 7);
      m.box(0, WIRE_H - 0.2, -0.16, 2.3, 0.11, 0.09, true);
      if (lo) return;
      m.solid(0xb8b4ac); for (const x of WIRES) m.box(x, WIRE_H - 0.1, -0.16, 0.07, 0.14, 0.07);
      m.metal(0x55585a); for (const s of [-1, 1]) m.rod(s * 0.1, WIRE_H - 0.8, -0.16, s * 0.65, WIRE_H - 0.2, -0.16, 0.02, 3);
      if (it.size) { m.metal(0x8d9296).cyl(0.45, 7, 0, 0.28, 0.28, 0.95, 10); m.box(0.25, 7.6, 0, 0.3, 0.08, 0.1, true); }
      return;
    }
    case 'floodlight': {
      const h = mastH(it), n = fixturesOf(it.src?.tags), rows = n > 20 ? 3 : 2;
      if (!lo) m.use(L.concrete, 0xffffff, 1, 0).cyl(0, -0.3, 0, 0.5, 0.45, 1, 8);
      m.metal(GALV); m.cyl(0, 0, 0, 0.28, 0.13, h + 1, seg, false);
      for (const y of n > 20 ? [h - 2.4, h - 1.2, h] : [h - 1.2, h]) {
        m.metal(GALV); m.box(0, y, -0.3, 4, 0.12, 0.12, !lo);
        if (lo) { m.metal(DARK).box(0, y + 0.1, -0.4, 3.8, 0.6, 0.3, true); m.use(L.glow, 0xf4f6ff, 1, 0); m.faceTo(m.P(-1.8, y + 0.1, -0.57), m.P(1.8, y + 0.1, -0.57), m.P(1.8, y + 0.7, -0.57), m.P(-1.8, y + 0.7, -0.57), -m.sn, 0, -m.cs); continue; }
        for (let i = -1.5; i <= 1.5; i++) {
          m.metal(DARK).box(i, y + 0.1, -0.4, 0.65, 0.6, 0.3, true);
          m.use(L.glow, 0xf4f6ff, 1, 0); m.box(i, y + 0.15, -0.56, 0.55, 0.5, 0.03, true);
        }
      }
      return;
    }
    default: if (lo) return;
  }
  const v = hash2(it.x * 10, it.z * 10), tags = it.src?.tags, paint = paintOf(tags), stuff = stuffOf(tags);
  if (it.yard && it.kind === 'asset') return plainYard(m, it.yard);
  switch (it.kind) {
    case 'bench': {
      const bare = isBackless(tags);
      if (stuff === 'stone') { m.use(L.concrete, paint ?? 0xffffff, 1, 0); m.box(0, 0.32, 0, 1.8, 0.14, 0.55, true); for (const s of [-0.6, 0.6]) m.box(s, 0, 0, 0.25, 0.32, 0.45); if (!bare) m.box(0, 0.46, 0.22, 1.8, 0.4, 0.1); return; }
      m.metal(BLACK);
      for (const s of [-0.75, 0.75]) { m.box(s, 0, -0.2, 0.06, 0.45, 0.06); m.box(s, 0, 0.2, 0.06, bare ? 0.45 : 0.9, 0.06); if (!bare) m.box(s, 0.62, 0, 0.06, 0.04, 0.46); m.box(s, 0.4, 0, 0.06, 0.05, 0.46); }
      if (paint !== undefined) m.solid(paint); else if (stuff ? stuff === 'wood' : v < 0.5) m.use(L.wood, 0xffffff, 1, 0); else m.metal(0x26302a);
      for (let i = 0; i < 4; i++) m.box(0, 0.44, -0.2 + i * 0.12, 1.8, 0.04, 0.1, true);
      if (!bare) for (let i = 0; i < 3; i++) m.box(0, 0.56 + i * 0.12, 0.24 + i * 0.02, 1.8, 0.09, 0.04, true);
      return;
    }
    case 'hydrant':
      m.solid(paint ?? (v < 0.75 ? 0xe0b020 : 0xb8281e));
      m.cyl(0, 0, 0, 0.15, 0.15, 0.1, 8); m.cyl(0, 0.1, 0, 0.11, 0.11, 0.5, 8); m.cyl(0, 0.58, 0, 0.14, 0.14, 0.05, 8); m.cyl(0, 0.63, 0, 0.12, 0.04, 0.13, 8);
      m.rod(-0.2, 0.45, 0, 0.2, 0.45, 0, 0.05); m.rod(0, 0.42, 0, 0, 0.42, -0.22, 0.07);
      m.metal(0x777777); m.cyl(0, 0.75, 0, 0.03, 0.03, 0.05, 5);
      return;
    case 'bike_repair':
      m.solid(0xc8321e); m.box(0, 0, 0, 0.22, 1.35, 0.16);
      m.metal(BLACK); m.box(0, 1.3, 0, 1.1, 0.07, 0.07, true); for (const s of [-0.5, 0.5]) m.box(s, 1.37, 0, 0.06, 0.16, 0.1);
      m.metal(0xb8bcc0); for (const s of [-0.08, 0, 0.08]) m.box(s, 0.62 + Math.abs(s), -0.1, 0.025, 0.45, 0.025);
      m.solid(0xe0b020); m.cyl(0.5, 0, 0, 0.06, 0.06, 0.8, 8); m.cyl(0.5, 0, 0, 0.14, 0.14, 0.04, 8);
      m.metal(BLACK); m.box(0.5, 0.95, 0, 0.3, 0.04, 0.04, true); m.box(0.5, 0.8, 0, 0.03, 0.15, 0.03);
      return;
    case 'bike_rack': {
      const n = it.size ?? 4; m.metal(paint ?? 0x55595c);
      if (isShare(it.src)) {
        m.solid(0xe8e8e0);
        for (const s of [-1, 1]) { m.box(0, 0.03, s, 3.4, 0.02, 0.1); m.box(s * 1.7, 0.03, 0, 0.1, 0.02, 2.1); }
        m.metal(GALV).box(1.6, 0, 0.9, 0.06, 2, 0.06); m.solid(0xc8321e).box(1.6, 1.5, 0.86, 0.5, 0.5, 0.03, true);
        return;
      }
      if (isWave(tags)) {
        const x0 = (-n * 0.45);
        for (let i = 0; i <= n * 2; i++) { const x = x0 + i * 0.45; m.rod(x, i && i < n * 2 ? 0.15 : 0, 0, x, 0.75, 0, 0.03); if (i < n * 2) { const y = i % 2 ? 0.15 : 0.75; m.rod(x, y, 0, x + 0.45, y, 0, 0.03); } }
        return;
      }
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 0.9;
        m.rod(x, 0, -0.3, x, 0.75, -0.3, 0.03); m.rod(x, 0, 0.3, x, 0.75, 0.3, 0.03);
        m.rod(x, 0.75, -0.3, x, 0.88, -0.18, 0.03); m.rod(x, 0.88, -0.18, x, 0.88, 0.18, 0.03); m.rod(x, 0.88, 0.18, x, 0.75, 0.3, 0.03);
      }
      return;
    }
    case 'emergency_phone':
      m.solid(0x1d3f8a); m.box(0, 0, 0, 0.3, 2.75, 0.3);
      m.metal(0xb0b4b8); m.box(0, 1.1, -0.155, 0.22, 0.4, 0.02);
      m.solid(0xd02020); m.box(0, 1.25, -0.17, 0.08, 0.08, 0.02);
      m.use(L.glow_always, 0x2a60ff, 1, 0); m.cyl(0, 2.75, 0, 0.16, 0.13, 0.35, 10);
      quad(m, out, 'emergency', 0, 2.2, -0.155, 0.28, 0.9); quad(m, out, 'emergency', 0, 2.2, 0.155, 0.28, 0.9, true);
      return;
    case 'stop_sign': post(m, 2.6); plate(m, out, 'stop', 2.45, 0.76, 0.76, 'oct'); return;
    case 'yield_sign': post(m, 2.5); plate(m, out, 'yield', 2.4, 0.9, 0.78, 'tri'); return;
    case 'speed_sign': post(m, 2.7); plate(m, out, `speed:${it.text?.[0] ?? 25}`, 2.4, 0.6, 0.76); return;
    case 'oneway_sign': post(m, 2.7); plate(m, out, 'oneway', 2.6, 0.9, 0.3); return;
    case 'ped_sign':
      if (it.beacon) {
        m.metal(BLACK); m.cyl(0, 0, 0, 0.07, 0.06, 3.6, 6);
        m.box(0, 2.15, -0.12, 0.75, 0.16, 0.12, true); plate(m, out, 'ped', 2.95, 0.9, 0.9, 'diamond');
        m.solid(0xd8b020).box(0, 1.05, -0.09, 0.12, 0.18, 0.06);
        return;
      }
      post(m, 2.7); plate(m, out, 'ped', 2.5, 0.9, 0.9, 'diamond'); return;
    case 'street_sign': {
      post(m, 3.1);
      const blade = (name: string, y: number, yaw: number) => {
        m.frame(it.x, it.y, it.z, yaw); m.solid(0x0d5a36); m.box(0, y - 0.11, 0, 1.3, 0.22, 0.02, true);
        quad(m, out, `name:${name}`, 0, y, -0.014, 1.3, 0.22); quad(m, out, `name:${name}`, 0, y, 0.014, 1.3, 0.22, true);
      };
      blade(it.text?.[0] ?? '', 3.0, it.yaw);
      if (it.text?.[1]) blade(it.text[1], 3.24, it.yaw2 ?? it.yaw + Math.PI / 2);
      return;
    }
    case 'crossbuck':
      m.metal(GALV); m.cyl(0, 0, 0, 0.06, 0.06, 3.6, 6);
      for (const s of [-1, 1]) {
        m.solid(0xf0f0f0); m.rod(-0.6 * s, 2.9, -0.08, 0.6 * s, 3.7, -0.08, 0.09, 4);
        m.metal(BLACK); m.rod(0, 2.4, 0, s * 0.4, 2.4, 0, 0.04); m.rod(s * 0.4, 2.4, 0.05, s * 0.4, 2.4, -0.15, 0.2, 10);
        m.solid(0x500808); m.rod(s * 0.4, 2.4, -0.15, s * 0.4, 2.4, -0.16, 0.13, 10);
      }
      return;
    case 'bin': if (yes(tags?.dual)) { for (const k of [-0.36, 0.36]) { m.metal(k < 0 ? 0x2e3a32 : 0x2458a0).cyl(k, 0, 0, 0.28, 0.32, 0.9, 10); m.metal(BLACK).cyl(k, 0.9, 0, 0.33, 0.2, 0.12, 10); } return; }
      if (stuff === 'stone') m.use(L.concrete, 0xffffff, 1, 0); else m.metal(paint ?? (it.src?.kind === 'recycling' ? 0x2458a0 : 0x2e3a32)); m.cyl(0, 0, 0, 0.28, 0.32, 0.9, 10); m.metal(BLACK); m.cyl(0, 0.9, 0, 0.33, 0.2, 0.12, 10); return;
    case 'bollard': if (paint !== undefined) m.solid(paint); else m.metal(DARK); m.cyl(0, 0, 0, 0.1, 0.1, 0.95, 8); m.solid(0xd8d8d8); m.cyl(0, 0.8, 0, 0.105, 0.105, 0.06, 8, false); return;
    case 'mailbox': m.solid(0x1f4a8c); m.box(0, 0.2, 0, 0.52, 0.9, 0.55, true); m.rod(-0.26, 1.1, 0, 0.26, 1.1, 0, 0.27, 10); for (const a of [-0.2, 0.2]) for (const b of [-0.2, 0.2]) m.box(a, 0, b, 0.06, 0.2, 0.06); return;
    case 'meter': m.metal(DARK); m.cyl(0, 0, 0, 0.04, 0.04, 1.1, 6); m.box(0, 1.1, 0, 0.18, 0.28, 0.14, true); return;
    case 'picnic':
      if (paint !== undefined) m.solid(paint); else if (stuff === 'stone') m.use(L.concrete, 0xffffff, 1, 0); else if (stuff === 'metal') m.metal(DARK); else m.use(L.wood);
      m.box(0, 0.72, 0, 1.8, 0.05, 0.75, true); for (const s of [-0.6, 0.6]) m.box(0, 0.43, s, 1.8, 0.05, 0.28, true);
      m.metal(DARK); for (const s of [-0.7, 0.7]) { m.box(s, 0.38, 0, 0.06, 0.05, 1.5); m.rod(s, 0, -0.6, s, 0.72, -0.2, 0.03); m.rod(s, 0, 0.6, s, 0.72, 0.2, 0.03); }
      return;
    case 'fountain': {
      const r = Math.min(Math.max(it.size ?? 3, 1.2), 15);
      m.use(L.cast, 0xffffff, 1, 0); m.cyl(0, -0.3, 0, r, r, 0.85, 24, false);
      for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.2832, b = ((i + 1) / 24) * 6.2832, p = (t: number, k: number, y: number) => m.P(Math.cos(t) * k, y, Math.sin(t) * k); m.faceTo(p(a, r, 0.55), p(b, r, 0.55), p(b, r - 0.35, 0.55), p(a, r - 0.35, 0.55), 0, 1, 0); const q = p(a, 1, 0); m.faceTo(p(a, r - 0.35, 0.3), p(b, r - 0.35, 0.3), p(b, r - 0.35, 0.55), p(a, r - 0.35, 0.55), m.ox - q[0], 0, m.oz - q[2]); }
      m.cyl(0, 0.3, 0, r * 0.15, r * 0.1, 1.2, 12); m.cyl(0, 1.4, 0, r * 0.12, r * 0.35, 0.3, 16); m.cyl(0, 1.7, 0, 0.15, 0.08, 0.7, 8);
      m.use(L.metal, 0x3d6f86, 1, 0); m.cyl(0, 0.4, 0, r - 0.35, r - 0.35, 0.02, 24);
      return;
    }
    case 'statue': m.use(L.cast, 0xffffff, 1, 0); m.box(0, -0.2, 0, 1.6, 0.5, 1.6); m.box(0, 0.3, 0, 1.1, 1.2, 1.1); look(m, tags?.material, 0x5a5040); m.cyl(0, 1.5, 0, 0.3, 0.25, 1.4, 8); m.cyl(0, 2.95, 0, 0.13, 0.12, 0.28, 8); return;
    case 'sculpture': {
      const R = rng(v * 1e9), h = (it.size && it.size > 1.5 ? Math.min(it.size, 8) : 2.2 + R() * 1.6), kind = Math.floor(R() * 3);
      m.use(L.concrete, 0xffffff, 1, 0); m.box(0, -0.2, 0, 2, 0.5, 2);
      look(m, tags?.material, [0x7a4a30, 0xa8acb0, 0x3c4a44, 0x8c2a20][Math.floor(R() * 4)], paint);
      if (kind === 0) for (let i = 0; i < 4; i++) m.rod((R() - 0.5) * 1.4, 0.3, (R() - 0.5) * 1.4, (R() - 0.5) * 1.2, 0.3 + h * (0.6 + R() * 0.4), (R() - 0.5) * 1.2, 0.12, 4);
      else if (kind === 1) { for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI, b = ((i + 1) / 10) * Math.PI; m.rod(Math.cos(a) * 0.8, 0.3 + Math.sin(a) * h, 0, Math.cos(b) * 0.8, 0.3 + Math.sin(b) * h, 0, 0.16, 6); } }
      else for (let i = 0; i < 6; i++) { m.frame(it.x, it.y - 0.03, it.z, it.yaw + i * 0.22); m.box(0, 0.3 + (i * h) / 6, 0, 1 - i * 0.08, h / 6, 0.5, true); }
      return;
    }
    case 'jet': {
      const k = it.size ?? 1;
      m.solid(0xcfe0ea); m.cyl(0, 0, 0, 0.04 * k, 0.12 * k, 2.2 * k, 6, false);
      m.solid(0xb4cad6);
      for (let i = 0; i < 10; i++) { const a = i * 0.628, c = Math.cos(a), s = Math.sin(a); m.rod(0, 2.1 * k, 0, c * 0.6 * k, 1.7 * k, s * 0.6 * k, 0.015, 3); m.rod(c * 0.6 * k, 1.7 * k, s * 0.6 * k, c * 0.95 * k, 0, s * 0.95 * k, 0.015, 3); }
      return;
    }
    case 'dumpster':
      m.metal(v < 0.6 ? 0x2f5a3c : 0x24406a); m.box(0, 0.1, 0, 1.85, 1.15, 1.2, true);
      for (const s of [-1, 1]) { m.box(s * 0.98, 0.6, 0, 0.1, 0.2, 0.9, true); m.solid(0x1c1c1c).box(s * 0.46, 1.25, 0, 0.9, 0.08, 1.25); m.metal(v < 0.6 ? 0x2f5a3c : 0x24406a); }
      return;
    case 'flagpole': { const h = it.size && it.size > 4 ? it.size : 10; m.metal(0xc8c8c8); m.cyl(0, 0, 0, 0.09, 0.04, h, 8); m.solid(0x1c2c5c); m.box(0.9, h - 1.3, 0, 1.8, 1.1, 0.02, true); return; }
    case 'drinking': m.metal(0x4a6a58); m.cyl(0, 0, 0, 0.15, 0.13, 0.85, 8); m.metal(0xb0b0b0); m.cyl(0, 0.85, 0, 0.15, 0.25, 0.12, 10); return;
    case 'cabinet': m.solid(0x8a9088); m.box(0, 0, 0, 1.2, 1.4, 0.6); return;
    case 'charger': m.solid(0xd8dad6); m.box(0, 0, 0, 0.36, 1.5, 0.22); m.solid(0x202428); m.box(0, 1.05, -0.11, 0.26, 0.3, 0.02); m.solid(0x2f9a5a); m.box(0, 0.9, -0.115, 0.3, 0.05, 0.02); return;
  }
}

const WIRE_H = 10, WIRES = [-1, 0, 1];

const PLAIN_POLE = [...WIRES.map((w) => [w, WIRE_H, 0]), [0, 6.6, 0]];

function wireEnds(p: Item, pts: number[][], nx: number, nz: number) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), top = Math.max(...pts.map((q) => q[1]));
  const w = pts.map(([x, y, z]) => { const dx = x * c + z * s, dz = z * c - x * s; return { at: [p.x + dx, p.y + y, p.z + dz], o: dx * nx + dz * nz }; });
  return { upper: w.filter((q) => q.at[1] - p.y > top - 1).sort((u, v) => u.o - v.o), lower: w.filter((q) => q.at[1] - p.y <= top - 1).sort((u, v) => v.at[1] - u.at[1]) };
}

export function buildSpan(m: Mesh, { a, b }: Span, lod: number, model: (p: Item) => number[][] | undefined = () => undefined) {
  const high = !!(a.wires && b.wires), l = Math.hypot(b.x - a.x, b.z - a.z), sag = l * (high ? 0.025 : 0.015), n = high ? (lod ? 4 : 10) : lod ? 2 : 6, th = high ? 0.03 : 0.015;
  const px = (-(b.z - a.z) / l) * th, pz = ((b.x - a.x) / l) * th;
  const P1 = wireEnds(a, a.wires ?? model(a) ?? PLAIN_POLE, px, pz), P2 = wireEnds(b, b.wires ?? model(b) ?? PLAIN_POLE, px, pz);
  m.solid(high ? 0x3a3c3e : 0x1a1a1a);
  const pair = (u: { at: number[] }[], v: { at: number[] }[]) => Array.from({ length: Math.min(u.length, v.length) }, (_, i) => [u[i].at, v[i].at]);
  const all = (e: typeof P1) => [...e.upper, ...e.lower];
  let lines = high ? pair(all(P1), all(P2)) : [...pair(P1.upper, P2.upper), ...pair(P1.lower, P2.lower)];
  if (lod && !high) lines = [lines[0], lines[lines.length - 1]];
  for (const [A, B] of lines) {
    const P = (i: number) => { const u = i / n; return [lerp(A[0], B[0], u), lerp(A[1], B[1], u) - 4 * sag * u * (1 - u), lerp(A[2], B[2], u)]; };
    for (let i = 0; i < n; i++) {
      const p = P(i), q = P(i + 1);
      const v = (c: number[], s: number) => [c[0] + px * s, c[1] + th * s, c[2] + pz * s];
      m.face(v(p, -1), v(q, -1), v(q, 1), v(p, 1)); m.face(v(p, 1), v(q, 1), v(q, -1), v(p, -1));
    }
  }
}

const POLE = 0x2c2e30;

export function buildPole(m: Mesh, out: SignQuad[], lenses: Lens[], p: SignalPole, lod: number) {
  m.frame(p.x, p.y - 0.05, p.z, p.yaw);
  const H = 6.3, seg = lod ? 4 : 8, paint = p.more?.paint ?? POLE;
  if (p.more?.post) {
    const z = p.more.mount ? -(p.more.mount + 0.25) : 0;
    if (!lod && !p.more.mount) m.use(L.concrete, 0xffffff, 1, 0).cyl(0, -0.3, 0, 0.28, 0.26, 0.5, 8);
    if (!p.more.mount) m.metal(paint).cyl(0, 0, 0, 0.1, 0.07, 2.8, seg); else m.metal(POLE).box(0, 3.35, z / 2, 0.1, 0.1, -z, true);
    head(m, lenses, p, 0, 3.4, z, lod);
    return;
  }
  if (!lod) { m.use(L.concrete, 0xffffff, 1, 0); m.cyl(0, -0.3, 0, 0.4, 0.38, 0.6, 8); }
  m.metal(paint);
  m.cyl(0, 0, 0, 0.2, 0.14, p.more?.lamp ? 8.6 : H + 0.6, seg);
  if (p.more?.lamp) {
    m.rod(0, 8.4, 0, 2, 8.8, 0, 0.05, 4); m.box(2.3, 8.72, 0, 0.75, 0.14, 0.32, true);
    m.use(L.glow, bulbOf(p.more.lamp.tags) ?? 0xffe2b8, 1, 0); m.box(2.3, 8.67, 0, 0.6, 0.06, 0.26, true);
    m.metal(paint);
  }
  m.tube(m.P(0, H, 0), m.P(p.arm, H + 0.4, 0), 0.13, seg, 0.06);
  if (!lod) m.rod(0, H - 0.8, 0, 1.2, H + 0.05, 0, 0.05, 4);
  for (const d of p.heads) {
    head(m, lenses, p, d, H + (0.4 * d) / p.arm - 0.2, -0.3, lod);
  }
  if (!lod && p.name) {
    const free = Math.min(...p.heads) > 3.1, x = free ? 1.6 : Math.min(2, p.arm / 2), y = free ? H - 0.2 : H + 0.3 + (0.4 * x) / p.arm;
    m.solid(0x0d5a36); m.box(x, y, -0.16, 2.0, 0.4, 0.02, true);
    quad(m, out, `name:${p.name}`, x, y + 0.2, -0.175, 2.0, 0.4);
  }
}

function head(m: Mesh, lenses: Lens[], p: SignalPole, d: number, Y: number, z: number, lod: number) {
  m.solid(p.more?.paint !== undefined && p.more.src.tags?.colour === 'yellow' ? 0xd8b020 : 0x1c1c1c); m.box(d, Y - 0.66, z, 0.48, 1.32, 0.26, true);
  for (let s = 0; s < 3; s++) {
    const ly = Y + 0.42 - s * 0.42, q = m.P(d, ly, z - 0.15);
    if (!lod) { m.solid(0x111111).box(d, ly + 0.2, z - 0.23, 0.42, 0.03, 0.2, true); for (const k of [-1, 1]) m.box(d + k * 0.21, ly - 0.02, z - 0.2, 0.02, 0.24, 0.15); }
    lenses.push({ x: q[0], y: q[1], z: q[2], yaw: p.yaw, c: p.c.i, phase: p.phase, slot: s });
  }
}
export function beaconLenses(it: Item, lenses: Lens[]) {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
  for (const k of [0, 1]) { const x = k ? 0.24 : -0.24, z = -0.2; lenses.push({ x: it.x + x * c + z * s, y: it.y + 2.2, z: it.z - x * s + z * c, yaw: it.yaw, c: 0, phase: k, slot: 4 }); }
}

export function buildPed(m: Mesh, lenses: Lens[], p: PedHead, postOnly = false) {
  m.frame(p.x, p.y - 0.05, p.z, p.yaw);
  const o = p.more?.mount ? p.more.mount - 0.06 : 0, lift = p.more?.mount ? -0.15 : 0;
  if (!p.more?.mount) { m.metal(p.more?.paint ?? POLE); m.cyl(0, 0, 0, 0.06, 0.06, p.more?.button ? 1.35 : 3, 6); }
  if (postOnly) return;
  if (p.more?.button || !p.more?.mount) m.solid(0xd8b020).box(0, 1.05, -0.08 - o, 0.12, 0.18, 0.06);
  if (p.more?.button) return;
  m.solid(0x181818); m.box(0, 2.5 + lift, -0.15 - o, 0.45, 0.45, 0.2, true);
  const q = m.P(0, 2.725 + lift, -0.26 - o);
  lenses.push({ x: q[0], y: q[1], z: q[2], yaw: p.yaw, c: p.c.i, phase: p.phase, slot: 3 });
}

export function buildBarrier(m: Mesh, t: Terrain, b: Barrier) {
  for (let i = 0; i < b.pts.length - 1; i++) {
    const a = b.pts[i], c = b.pts[i + 1], l = dist(a, c);
    if (l < 0.05) continue;
    const dx = (c[0] - a[0]) / l, dz = (c[1] - a[1]) / l, yaw = Math.atan2(-dx, -dz);
    const n = Math.max(1, Math.ceil(l / (b.kind === 'wall' ? 4 : 2.5))), sl = l / n;
    for (let k = 0; k < n; k++) {
      const x = a[0] + dx * sl * (k + 0.5), z = a[1] + dz * sl * (k + 0.5);
      m.frame(x, t.at(x, z), z, yaw);
      switch (b.kind) {
        case 'wall': m.use(L.brick, 0xffffff, 1, 0); m.box(0, -0.4, 0, 0.35, b.h + 0.4, sl + 0.05); m.use(L.cast, 0xffffff, 1, 0); m.box(0, b.h, 0, 0.45, 0.08, sl + 0.05); break;
        case 'curbwall':
          m.use(L.concrete, 0xffffff, 0.95, 0);
          if (!isPlanter(b) && b.tags?.fence_type !== 'railing') { m.box(0, -0.4, 0, 0.3, b.h + 0.4, sl + 0.05); break; }
          m.box(0, -0.4, 0, 0.18, 0.6, sl + 0.05);
          m.metal(BLACK);
          m.box(0, b.h - 0.04, 0, 0.04, 0.04, sl, true); m.box(0, 0.26, 0, 0.03, 0.03, sl, true);
          for (let q = 0; q < sl; q += 0.2) m.box(0, 0.2, -sl / 2 + q, 0.025, b.h - 0.22, 0.025);
          break;
        case 'wood':
          if (/weathered/.test(b.tags?.fence_type ?? '')) {
            const rows = Math.round(b.h / 0.2), bh = b.h / rows;
            m.use(L.wood, 0xa8d0ff, 0.7, 0); m.box(0, -0.3, 0, 0.03, b.h + 0.3, sl);
            m.use(L.wood, 0xa8d0ff, 0.95, 0); m.box(0, -0.3, sl / 2, 0.12, b.h + 0.3, 0.12); m.box(0, b.h, 0, 0.18, 0.05, sl + 0.02, true);
            for (let r = 0; r < rows; r++) {
              m.use(L.wood, 0xa8d0ff, 1.05 + hash2(Math.round(x * 4), r, 7) * 0.3, 0);
              const u0 = m.uv.length;
              m.box(0, r * bh, 0, 0.06, bh - 0.02, sl, true);
              for (let u = u0; u < m.uv.length; u += 2) { const t = m.uv[u]; m.uv[u] = m.uv[u + 1] + r * 0.37; m.uv[u + 1] = t / 3 + k * 0.61; }
            }
            break;
          }
          m.use(L.wood, 0xffffff, 1, 0); m.box(0, -0.3, sl / 2, 0.1, b.h + 0.3, 0.1);
          if (b.h > 1.4) m.box(0, -0.2, 0, 0.04, b.h + 0.2, sl); else for (const f of [0.4, 0.85]) m.box(0, b.h * f, 0, 0.04, 0.1, sl, true);
          break;
        case 'guard': m.metal(GALV); m.box(0, 0, sl / 2, 0.12, b.h, 0.12); m.box(0.08, b.h - 0.35, 0, 0.06, 0.32, sl, true); break;
        default:
          m.metal(b.kind === 'chain' ? GALV : BLACK);
          m.box(0, -0.2, sl / 2, 0.07, b.h + 0.2, 0.07);
          m.box(0, b.h - 0.1, 0, 0.04, 0.04, sl); m.box(0, 0.15, 0, 0.04, 0.04, sl);
          for (let q = 0; q < sl; q += b.kind === 'chain' ? 0.5 : 0.25) m.box(0, 0.1, -sl / 2 + q, 0.02, b.h - 0.15, 0.02);
      }
    }
  }
}
