
import type { XZ } from '../../../core/data.ts';
import { itemRect } from '../furnish.ts';
import { clamp, inset } from '../geom.ts';
import type { Mat, Mesher } from '../mesher.ts';
import { Frame, type Dir, type Room } from './tpl-leisure-tpl-kit.ts';

const NAVY = 0x24407a, BLUE = 0x2f5596, ORANGE = 0xe0601c, TAN = 0xc8a880, STEEL = 0xa8acb0, DARK = 0x2a2c30, WOOD = 0xc89a60, PAD = 0.2;

const GEAR = {
  beam: [1.0, 1.25, 5], bars: [1.4, 2.0, 3.5], uneven: [3.6, 2.5, 2.2], highbar: [2.6, 2.8, 0.4], rings: [3.4, 5.6, 1.2], pommel: [1.6, 1.3, 0.6], vault: [0.95, 1.35, 1.2],
} as const;
type Gear = keyof typeof GEAR;

export function gymnastics(R: Room, F0: Frame) {
  const F = F0.D >= F0.W ? F0 : new Frame(R.r.inner, F0.t);
  const surface = (name: string, u: number, v: number, w: number, d: number, h: number) => {
    const it = R.put(F, R.own(name, w, h, d), u, v, 0, { solid: h > 0.5 });
    return R.holds(itemRect(it)) ? R.add(it) : null;
  };
  const gear = (g: Gear, u: number, v: number, f: Dir = 0) => {
    const [w, h, d] = GEAR[g];
    if (h > R.r.h - 0.3) return null;
    return R.add(R.put(F, R.own(g, w, h, d), u, v, f, { solid: true }));
  };
  const station = (g: Gear, u: number, v: number, w: number, d: number) => {
    const q = F.box(u - w / 2, v - d / 2, u + w / 2, v + d / 2);
    if (!R.free(q, 1.4)) return false;
    surface('landing', u, v, w, d, PAD);
    gear(g, u, v);
    R.taken.push(q);
    return true;
  };

  const edge = 2.5;
  const claim = (w: number, d: number, right: boolean, gap = 1): [number, number] | null => {
    for (let a = edge + w / 2; a <= F.W - edge - w / 2; a += 1) for (let v = edge + d / 2; v <= F.D - edge - d / 2; v += 1) {
      const u = right ? F.W - a : a, q = F.box(u - w / 2, v - d / 2, u + w / 2, v + d / 2);
      if (R.free(q, gap)) { R.taken.push(q); return [u, v]; }
    }
    return null;
  };
  const fl = clamp(Math.min(F.W - 8, F.D * 0.36), 6, 14), sp = claim(fl, fl, false);
  if (sp) surface('spring', sp[0], sp[1], fl, fl, 0.08);
  const run = clamp(F.D * 0.4, 10, 18);
  for (let i = 0; i < (F.W > 24 ? 2 : 1); i++) {
    const at = claim(3, run + 7, true, 0.8);
    if (!at) break;
    const [u, c] = at, v0 = c - (run + 7) / 2;
    surface('runway', u, v0 + run / 2, 1.0, run, 0.04);
    gear('vault', u, v0 + run + 1.2, 0);
    surface('landing', u, v0 + run + 4.6, 3, 5, 0.3);
  }
  if (F.D > 30 && F.W > 20) {
    const u = F.W - edge - 3, v = F.D - edge - 4, q = F.box(u - 3, v - 4, u + 3, v + 4);
    if (R.free(q, 1)) { surface('pit', u, v, 6, 8, 0.7); R.taken.push(q); }
  }
  const list: [Gear, number, number][] = [['uneven', 4.4, 6.5], ['beam', 2.8, 7.5], ['rings', 4.4, 5.5], ['bars', 3, 6], ['highbar', 4.4, 6.5], ['pommel', 3.4, 3.4]];
  const fit = list.filter(([g]) => GEAR[g][1] <= R.r.h - 0.3);
  let k = 0, placed = 0;
  for (let v = edge + 3.8; v < F.D - edge - 2 && placed < 16; v += 1.5) for (let u = edge + 2.2; u < F.W - edge - 1.5; u += 1.5) {
    if (!fit.length) break;
    const [g, w, d] = fit[k % fit.length];
    if (station(g, u, v, w, d)) { k++; placed++; }
  }
  for (let i = 0; i < 4; i++) {
    const at: XZ = F.at(i % 2 ? F.W : 0, F.D * (0.3 + i * 0.15));
    R.against(R.m('acad_bench_corridor', 'bench'), at, { front: 0.8, gap: 0.5, windows: true });
  }
  for (const [u, v] of [[1.6, F.D - 2], [F.W / 2, F.D - 1.5], [F.W / 2, 1.5]]) {
    const q = F.box(u - 1, v - 0.8, u + 1, v + 0.8);
    if (R.free(inset(q, -0.3))) { R.add(R.put(F, R.own('stack', 2, 1.0, 1.5), u, v, 0, { solid: true })); }
  }
  R.against(R.m('com_dumbbell_rack', 'weights', 'dumbbell_rack'), F.at(F.W * 0.6, F.D), { front: 1, gap: 0.4 });
  R.against(R.m('com_cable_machine', 'squat_rack', 'weight_machine'), F.at(F.W * 0.3, F.D), { front: 1, gap: 0.4 });
}

const top = (M: Mesher, m: Mat, c: number, x: number, y: number, z: number, w: number, d: number) => M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]);
const post = (M: Mesher, x: number, z: number, h: number, r = 0.03) => M.cyl('metal', STEEL, x, 0, z, r * 1.6, h, r * 1.6, 8);
const guys = (M: Mesher, x: number, y: number, z: number, reach: number) => { for (const s of [-1, 1]) M.rod('metal', DARK, [x, y, z], [x + Math.sign(x) * 0.5, 0, z + s * reach], 0.02); };
const ring = (M: Mesher, x: number, y: number, z: number) => { for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, b = ((i + 1) / 8) * Math.PI * 2; M.rod('wood', WOOD, [x, y + Math.sin(a) * 0.11, z + Math.cos(a) * 0.11], [x, y + Math.sin(b) * 0.11, z + Math.cos(b) * 0.11], 0.025); } };

export function drawGymnastics(M: Mesher, name: string, w: number, h: number, d: number, low: boolean) {
  const hw = w / 2, hd = d / 2;
  switch (name) {
    case 'spring':
      M.box('fabric', NAVY, 0, 0, 0, w, h, d, 'b');
      top(M, 'fabric', 0xf0f0ec, 0, h + 0.004, 0, w - 1.8, d - 1.8); top(M, 'fabric', BLUE, 0, h + 0.008, 0, w - 2, d - 2);
      top(M, 'fabric', ORANGE, 0, h + 0.012, 0, 2.4, 2.4); top(M, 'fabric', BLUE, 0, h + 0.016, 0, 2.1, 2.1);
      break;
    case 'landing':
      M.soft('fabric', NAVY, 0, 0, 0, w, h, d, 0.05);
      top(M, 'fabric', BLUE, 0, h + 0.004, 0, w - 0.2, d - 0.2);
      if (!low) for (let z = -hd + 2; z < hd - 0.5; z += 2) top(M, 'fabric', NAVY, 0, h + 0.008, z, w - 0.2, 0.04);
      break;
    case 'runway':
      M.box('fabric', BLUE, 0, 0, 0, w, h, d, 'b');
      for (const s of [-1, 1]) top(M, 'fabric', 0xf0f0ec, s * (hw - 0.08), h + 0.004, 0, 0.05, d);
      break;
    case 'pit':
      for (const s of [-1, 1]) { M.soft('fabric', NAVY, s * (hw - 0.3), 0, 0, 0.6, h, d, 0.08); M.soft('fabric', NAVY, 0, 0, s * (hd - 0.3), w - 1.2, h, 0.6, 0.08); }
      M.box('fabric', ORANGE, 0, 0, 0, w - 1.2, h - 0.25, d - 1.2, 'b');
      if (!low) for (let i = 0; i < 70; i++) {
        const x = (((i * 0.618) % 1) - 0.5) * (w - 1.6), z = (((i * 0.377 + i * i * 0.013) % 1) - 0.5) * (d - 1.6);
        M.box('fabric', i % 3 ? ORANGE : NAVY, x, h - 0.3, z, 0.24, 0.14 + (i % 4) * 0.04, 0.24, 'b');
      }
      break;
    case 'stack':
      for (let i = 0; i < 5; i++) M.soft('fabric', i % 2 ? BLUE : NAVY, 0, i * 0.2, 0, w, 0.2, d, 0.04);
      break;
    case 'beam':
      M.soft('fabric', TAN, 0, h - 0.2, 0, 0.16, 0.2, d, 0.03);
      for (const s of [-1, 1]) { post(M, 0, s * (hd - 0.9), h - 0.16, 0.045); M.box('metal', NAVY, 0, PAD, s * (hd - 0.9), 1.1, 0.08, 0.14); }
      break;
    case 'bars':
      for (const s of [-1, 1]) {
        M.rod('wood', WOOD, [s * 0.26, h, -hd], [s * 0.26, h, hd], 0.06);
        for (const t of [-1, 1]) { post(M, s * 0.26, t * (hd - 0.6), h); M.box('metal', NAVY, 0, PAD, t * (hd - 0.6), 1.3, 0.1, 0.16); }
      }
      break;
    case 'uneven':
      for (const [z, y] of [[-0.7, 1.7], [0.7, h]]) {
        M.rod('wood', WOOD, [-1.2, y, z], [1.2, y, z], 0.06);
        for (const s of [-1, 1]) { post(M, s * 1.2, z, y, 0.04); if (!low) guys(M, s * 1.2, y, z, 2.4); }
      }
      break;
    case 'highbar':
      M.rod('metal', STEEL, [-1.2, h, 0], [1.2, h, 0], 0.05);
      for (const s of [-1, 1]) { post(M, s * 1.2, 0, h, 0.04); if (!low) guys(M, s * 1.2, h, 0, 3); }
      break;
    case 'rings':
      for (const s of [-1, 1]) { post(M, s * 1.5, 0, h, 0.06); M.box('metal', NAVY, s * 1.5, PAD, 0, 0.2, 0.12, 1.2); if (!low) guys(M, s * 1.5, h, 0, 2.3); }
      M.rod('metal', STEEL, [-1.5, h, 0], [1.5, h, 0], 0.1);
      for (const s of [-1, 1]) { M.rod('fabric', DARK, [s * 0.25, h, 0], [s * 0.25, 2.9, 0], 0.045); ring(M, s * 0.25, 2.8, 0); }
      break;
    case 'pommel':
      M.soft('fabric', TAN, 0, h - 0.45, 0, w, 0.32, 0.36, 0.12);
      for (const s of [-1, 1]) { post(M, s * 0.45, 0, h - 0.45, 0.05); M.box('metal', NAVY, s * 0.45, PAD, 0, 0.14, 0.08, 0.9); ring(M, s * 0.22, h - 0.1, 0); }
      break;
    case 'vault':
      post(M, 0, -0.1, h - 0.3, 0.08); M.box('metal', NAVY, 0, 0, 0, 0.9, 0.08, 1.1);
      M.soft('fabric', TAN, 0, h - 0.3, -0.15, w, 0.3, d * 0.75, 0.12); M.soft('fabric', TAN, 0, h - 0.5, 0.4, w * 0.6, 0.4, 0.45, 0.15);
      M.box('paint', NAVY, 0, 0, hd + 0.7, 0.6, 0.18, 1.2, 'b');
      break;
  }
}
