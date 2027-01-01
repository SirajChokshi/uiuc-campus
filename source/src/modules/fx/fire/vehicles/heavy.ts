import type { Car } from '../../../vehicles/vehicle.ts';
import { worksOf, type Works } from '../../../vehicles/wreck/smoke/heavy.ts';
import { fitBudget } from './budget.ts';
import { engineEnd } from './end.ts';
import type { Pane } from './hull.ts';
import { Kit, clamp, type Fit } from './kit.ts';

function works(f: Fit): Works {
  const { v, H, rep } = f, had = (rep as { own?: { heavyWorks?: Works } } | null)?.own?.heavyWorks;
  if (had) return had;
  if ((v as Car).spec?.l > 0) return worksOf(v as Car);
  const l = v.size.z, seat = v.seat?.z ?? -l / 3, rear = engineEnd(v) > 0, cabOver = !rear && (v.kind === 'firetruck' || seat - H.nose < 1.75);
  const front = H.wheels[0].z, back = H.wheels[H.wheels.length - 1].z;
  return {
    rear, cabOver, electric: !!v.object.userData.electric, face: rear ? H.stern : H.nose, engine: rear ? H.stern - 0.8 : cabOver ? H.nose + 1 : (H.nose + seat - 0.8) / 2 + 0.2,
    tank: rear ? back - 1.5 : clamp(seat + 1.6, front + 1, back - 1), tankHalf: 0.6, tankX: v.size.x * 0.42, front, back, drive: back, gain: 1, split: new Float32Array(2), splitAt: -Infinity, splitSide: 0,
  };
}

function engine(k: Kit, w: Works, first: number, bus: boolean) {
  const { H, v } = k.f, hw = Math.min(v.size.x, 2.6) / 2, end = w.rear ? 1 : -1;
  const face = w.rear ? H.stern : clamp(w.face, H.nose, H.nose + 1);
  const low = w.rear ? 0.75 : Math.max(0.6, H.belt - 0.9), high = w.rear ? Math.min(1.5, H.belt + 0.2) : Math.max(low + 0.3, H.belt - 0.1);
  const hood = !w.rear && !w.cabOver && H.cowl - face > 0.5, y = (low + high) / 2, half = hw * (w.rear ? 0.75 : 0.55);
  if (bus && w.rear) {
    k.licks(k.face('grille', 1, 0, y + 0.15, hw * 1.4, high - low, 0, 1.3, 1, 1), 0);
    k.licks(k.side('seam', -1, y + 0.25, face - 0.6, 0.6, 0.5, 0.03, 0.8, 1, 0.8), 0.3).low = true;
    return;
  }
  k.licks(k.face('grille', end, 0, y + 0.1, hood ? half * 2 : hw * 1.5, high - low, 0, 1.3, 1, 1), hood ? 0.6 : 0);
  if (hood) {
    const lip = face + 0.15, cowl = H.cowl - 0.06, l = cowl - lip;
    k.run(first * half, cowl, -first * half, cowl, 0.05, 0.5, 1.3);
    k.run(first * half, cowl, first * half, lip, 0.1, 0.5, 1.2, first);
    k.run(-first * half, cowl, -first * half, lip, 0.5, 0.85, 1.2, -first);
    k.area('bay', 0, lip + l * 0.5, half * 2.1, l * 1.05, 0, 1.1, 1, 1);
    return;
  }
  for (const s of [first, -first]) {
    const vent = w.rear ? (s < 0 ? 1 : 0.7) : 0.7;
    corner(k, end, s, y + 0.2, face, s === first ? 0.15 : 0.3);
    k.licks(k.side('seam', s, y + 0.15, face - end * 0.9, 1.1, 0.6, 0.02, s === first ? 1.1 : 0.8, vent, 0.9), s === first ? 0.4 : 0.6);
  }
}

function corner(k: Kit, end: number, s: number, y: number, face: number, lick: number) {
  const x = k.flank(s, y, face - end * 0.3) - s * 0.08, z = face - end * 0.12;
  k.licks(k.raw('seam', x, y, z, { width: 0.9, length: 1, shape: 'opening', yaw: Math.PI / 4, out: { x: s * 0.65, y: 0.4, z: end * 0.65 }, catches: 0, height: 1.2 }, s, 0.5, 0.8), lick);
}

const UNEVEN = [1, 0.85, 0.9, 0.7, 0.95, 0.75];
const HATCHES = [0.1, 0.4, 0.7];

function cells(k: Kit, w: Works, first: number, bus: boolean) {
  const { H, v } = k.f, a = w.front + 0.8, b = w.back - 0.8;
  const end = w.rear ? 1 : -1, face = w.rear ? H.stern : H.nose, hw = v.size.x / 2;
  k.licks(k.face('grille', end, 0, 1.15, v.size.x * 0.6, 0.7, 0, 1.1, 1, 1), 0);
  for (const s of [first, -first]) {
    if (!bus) corner(k, end, s, 1.2, face, s === first ? 0.15 : 0.3);
    if (!bus || s === first) k.licks(k.side('seam', s, 1.2, face - end * 0.6, 0.6, 0.5, 0.03, 0.8, 0.8, 0.8), 0.4).low = bus;
    const d = s === first ? 0.2 : 0.6, t = w.rear ? 1 - d : d;
    const j = k.jet(s, a + (b - a) * t, 0.4 + d * 0.5, 2, 1, 0.8);
    j.width = 0.6;
    k.licks(j, s === first ? 0.7 : 0.9);
  }
  if (bus) k.area('bay', 0, H.nose + (H.stern - H.nose) * 0.32, v.size.x * 0.7, 1.6, w.rear ? 0.7 : 0.4, 1, 1, 1);
}

function tanks(k: Kit, w: Works, first: number, bus: boolean, at: (z: number) => number) {
  for (const s of [-1, 1]) {
    const split = w.split[s < 0 ? 0 : 1] > 0;
    if (bus && !split && s !== first) continue;
    const y = k.f.H.sill + 0.25;
    const p = bus ? k.side('tank', s, y, w.tank, 0.8, 0.4, split ? 0 : Math.min(0.9, at(w.tank) + 0.2), 0.8, 0, 0.6) : k.side('tank', s, y, w.tank, w.tankHalf * 2.4, 0.5, split ? 0 : at(w.tank) + (s === first ? 0.05 : 0.1), 1, 0, 1);
    if (split || !bus) k.raw('pool', p.rest.x + s * 0.5, 0.03, w.tank, { width: split ? 1.2 : 0.9, length: split ? 2.6 : 1.8, shape: 'area', catches: split ? 0.05 : 0.75, height: 0.8 }, s, 0, 0.8);
  }
}

export function heavyPatches(f: Fit, bus: boolean, electric: boolean) {
  const k = new Kit(f), { H, v } = f, w = works(f), hw = v.size.x / 2, first = f.bias < 0 ? -1 : 1;
  const len = H.stern - H.nose, from = w.rear ? H.stern : H.nose;
  const reach = (z: number) => clamp(Math.abs(z - from) / len);
  const at = (z: number) => 0.05 + reach(z) * 0.85;
  if (electric) cells(k, w, first, bus); else { engine(k, w, first, bus); tanks(k, w, first, bus, at); }
  if (bus) {
    const a = H.brow + 0.2, l = H.tail - 0.2 - a, along = (t: number) => (w.rear ? a + l * (1 - t) : a + t * l);
    for (const p of H.panes) if (p.nz) k.window({ ...p, width: p.width * 0.8, height: p.height * 0.9 }, at(p.z), 1, 1);
    if (w.rear && !H.panes.some((p) => p.nz > 0)) k.face('window', 1, 0, H.belt + 0.7, hw * 1.2, 0.8, 0.05, 1, 0, 1);
    const lit: Pane[] = [];
    for (const s of [first, -first]) {
      const list = H.windows(s).sort((p, q) => reach(p.z) - reach(q.z));
      if (!list.length) for (let i = 0; i < 6; i++) list.push({ x: s * hw, y: H.belt + 0.6, z: along((i + 0.5) / 6), width: 1.2, height: 1, slope: 0, nx: s, nz: 0, win: 4 });
      for (const p of list.slice(0, 6)) lit.push(p);
    }
    lit.sort((p, q) => reach(p.z) - reach(q.z));
    let last = 0;
    lit.forEach((p, i) => {
      const top = p.y + p.height / 2, h = Math.min(1.2, p.height), u = UNEVEN[i % UNEVEN.length];
      last = Math.max(last + 0.01, at(p.z));
      const win = k.side('window', p.nx, top - h / 2, p.z, Math.min(1.3, p.width * 0.9), h * 0.9, last, 1 + u * 0.4, 0, 1);
      win.most = u;
      win.back = w.rear ? 1 : -1;
    });
    for (const t of HATCHES) {
      const z = along(t);
      k.area('roof', 0.15 * first, z, hw * 1.2, 1.8, at(z) + 0.03, 1.2, 0, 1, 0.06);
    }
    for (const t of [0.15, 0.4]) k.seats(H.belt + 0.1, along(t), hw * 1.4, 2.5, at(along(t)));
    for (const [wh, s] of [[H.wheels[w.rear ? H.wheels.length - 1 : 0], first], [H.wheels[w.rear ? 0 : H.wheels.length - 1], -first]] as const) {
      k.arch({ ...wh, x: s * Math.abs(wh.x) }, Math.min(0.9, at(wh.z) + 0.25), 0.8, 0.5);
    }
    for (const p of f.out) {
      if (p.shape !== 'opening' || (p.part !== 'window' && p.part !== 'grille' && p.part !== 'seam')) continue;
      const x = p.side ? p.at.x - p.side * 0.4 : p.at.x, z = p.side ? p.at.z : p.at.z + (p.at.z > 0 ? -0.5 : 0.5);
      p.above = Math.max(p.length / 2, k.top(x, z, H.roof) - p.at.y);
    }
    fitBudget(f.out, (p) => p.part === 'grille' || p.part === 'tank' || p.part === 'pool' || p.part === 'window' || p.part === 'roof');
    return;
  }
  for (const wh of H.wheels) {
    const d = Math.abs(wh.z - w.engine) / len;
    k.arch(wh, 0.08 + d * 0.7 + (d > 0.3 ? 0.15 : 0) + k.lead(wh.x < 0 ? -1 : 1), 1, 0.7);
  }
  const seat = v.seat?.z ?? H.brow + 0.5;
  const cabEnd = clamp(H.deck < H.stern - 1 ? H.deck : seat + (v.kind === 'firetruck' ? 1.6 : 0.9), H.brow + 0.6, H.stern - 1.5);
  const screen = H.panes.find((p) => p.nz < 0);
  if (screen) k.window(screen, 0.1, 1.1, 1);
  for (const s of [first, -first]) {
    const door = H.panes.find((q) => q.nx === s);
    if (door) k.side('window', s, door.y, (H.brow + cabEnd) / 2, Math.max(0.8, (cabEnd - H.brow) * 0.9), door.height * 0.8, 0.15 + k.lead(s), 1.1, 0, 1);
  }
  k.seats(H.belt - 0.1, (H.brow + cabEnd) / 2, hw * 1.2, (cabEnd - H.brow) * 0.8, 0.12);
  const load = H.stern - 0.2 - cabEnd, n = clamp(Math.round(load / 2.2), 2, 4), l = load / n;
  for (let i = 0; i < n; i++) {
    const z = cabEnd + 0.1 + l * (i + 0.5), t = 0.32 + (0.4 * i) / n;
    k.area('rear', 0, z, hw * 1.5, l * 1.1, t, 0.9, 0, 1);
    const top = k.top(0, z, H.roof), y = clamp(H.sill + (top - H.sill) * 0.65, 1, 2.6);
    for (const s of [first, -first]) k.side('rear', s, y, z, l, 0.5, t + 0.03 + k.lead(s), 1, 0, 0.8);
  }
  const back = k.top(0, H.stern - 0.4, H.roof);
  k.face('rear', 1, 0, (H.sill + back) / 2 + 0.2, hw * 1.5, Math.min(1.4, (back - H.sill) * 0.6), 0.8, 1, 0, 1);
  fitBudget(f.out, (p) => p.part === 'grille' || p.part === 'bay' || p.part === 'tank' || p.part === 'pool' || p.part === 'window' || (p.part === 'rear' && p.shape === 'area'));
}
