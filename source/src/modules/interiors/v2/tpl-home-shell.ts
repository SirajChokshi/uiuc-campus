import type { XZ } from '../../../core/data.ts';
import type { Look } from '../character.ts';
import { clamp } from '../geom.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import { shade, type CoreMat, type Mat } from '../mesher.ts';
import { HALF, type Cut, type PRoom, type Wall } from '../plan.ts';
import type { Tone } from './pass.ts';
import type { Scheme, Skin } from './tpl-home-style.ts';

export interface Patch { o: XZ; dir: XZ; n: XZ; a: number; b: number; y0: number; y1: number }
export interface Shell {   kept?: boolean; scheme: Scheme; feature?: Patch; splashes: Patch[];   vanity?: Patch }

const CORE: Record<string, [CoreMat, number]> = {
  paint: ['wall_paint', 0xe4e2dc], floor_tile: ['floor_tile', 0xb7b2a8], floor_terrazzo: ['floor_terrazzo', 0xc6bfb3], ceiling_tile: ['ceiling_tile', 0xdfddd6],
};
const SPARE: Record<string, [CoreMat, number]> = {
  carpet: ['floor_carpet', 0x8a8478], wood_plank: ['floor_wood', 0x8a6446], luxury_vinyl_plank: ['floor_wood', 0xab9070], marble: ['floor_terrazzo', 0xdad4c9],
  checker_tile: ['floor_tile', 0xa09c94], quarry_tile: ['floor_tile', 0x844838], wall_tile: ['floor_tile', 0xdcdddb], glazed_block: ['floor_tile', 0xdcdcdc],
  wallpaper: ['wall_paint', 0xd8d6d2], wainscot: ['paint', 0xe2e0dc], painted_block: ['wall_paint', 0xdcdcdc], wood_slat: ['wood', 0x947451], wood_panel: ['wood', 0xa57c58],
};
const spare = (s: Skin): [Mat, number] => { const [m, c] = CORE[s.m] ?? SPARE[s.m] ?? CORE.paint; return [m, s.c ?? c]; };

function viaFinish(r: PRoom, finishFor: Stage['finishFor'], role: 'floor' | 'wall', s: Skin): [Mat, number] {
  if (CORE[s.m]) return spare(s);
  const src = { ...r.src, finish: undefined, floorMaterial: undefined, wallMaterial: undefined, wallColor: undefined };
  const look: Look = role === 'floor' ? { floor: s.m, fc: s.c } : { wall: s.m, wc: s.c };
  const g = finishFor({ ...r, src }, look), m = role === 'floor' ? g.floor : g.wall;
  return m.startsWith('lib:') ? [m, role === 'floor' ? g.fc : g.wc] : spare(s);
}

function viaSurf(st: Stage, s: Skin): [Mat, number] {
  if (CORE[s.m]) return spare(s);
  const g = st.surf.surface(s.m, s.c !== undefined);
  return g ? [g.mat, g.tint ? s.c ?? spare(s)[1] : 0xffffff] : spare(s);
}

export function finishShell(r: PRoom, fin: Finish, finishFor: Stage['finishFor'], sc: Scheme): Finish {
  const [floor, fc] = viaFinish(r, finishFor, 'floor', sc.floor), [wall, wc] = viaFinish(r, finishFor, 'wall', sc.wall), [roof, rc] = spare(sc.ceil);
  const tiled = sc.ceil.m === 'ceiling_tile';
  return { floor, fc, wall, wc, ceil: tiled ? 'tile' : 'plain', roof, rc, trim: sc.trim, wainscot: undefined, lamp: sc.lamp, look: { trim: sc.trim, frame: sc.trim, lamp: sc.lamp }, turned: false, deep: false };
}

function lampRGB(w: number): [number, number, number] {
  const c: [number, number, number] = [1, 0.93 - w * 0.12, 0.86 - w * 0.3], k = 0.9 / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
  return [c[0] * k, c[1] * k, c[2] * k];
}
export function lightShell(tone: Tone, sc: Scheme): Tone {
  const [r, g, b] = lampRGB(sc.warm);
  return { col: tone.col.clone().setRGB(r, g, b), power: sc.power };
}

class Lining {
  st: Stage;
  constructor(st: Stage) { this.st = st; }
  flat([m, c]: [Mat, number], a: number, b: number, y0: number, y1: number, off: number, k0 = 1, k1 = k0) {
    if (b - a > 0.005 && y1 - y0 > 0.005) this.st.M.quad(m, c, [a, y0, off], [b - a, 0, 0], [0, y1 - y0, 0], undefined, k0, k1);
  }
  bar(m: Mat, c: number, a: number, b: number, y: number, h: number, d: number) {
    if (b - a > 0.01 && h > 0.005) this.st.M.box(m, c, (a + b) / 2, y, d / 2, b - a, h, d, y < 0.01 ? 'b' : '');
  }
}

const woody = (c: number) => (c >> 16) - (c & 255) > 30 && ((c >> 16) & 255) < 0xa0;
const trimMat = (c: number): Mat => (woody(c) ? 'wood' : 'paint');

function face(st: Stage, w: Wall, i: number) {
  const sg = w.left === i ? 1 : -1, off = w.left < 0 || w.right < 0 ? 0 : HALF, o = sg > 0 ? w.a : w.b;
  st.M.place(o[0] - w.dz * sg * off, 0, o[1] + w.dx * sg * off, Math.atan2(-w.dz * sg, w.dx * sg));
  return (t0: number, t1: number): [number, number] => (sg > 0 ? [t0, t1] : [w.len - t1, w.len - t0]);
}

function around(cuts: Cut[], a: number, b: number, y0: number, y1: number, fn: (a: number, b: number, y0: number, y1: number) => void) {
  let t = a;
  for (const c of cuts) {
    if (c.t1 <= t || c.t0 >= b || c.y1 <= y0 || c.y0 >= y1) continue;
    if (c.t0 > t) fn(t, c.t0, y0, y1);
    const p = Math.max(t, c.t0), q = Math.min(b, c.t1);
    if (c.y0 > y0) fn(p, q, y0, c.y0);
    if (c.y1 < y1) fn(p, q, c.y1, y1);
    t = q;
  }
  if (b > t) fn(t, b, y0, y1);
}

function onPatch(st: Stage, r: PRoom, p: Patch, fn: (a: number, b: number, y0: number, y1: number) => void) {
  st.M.place(p.o[0], 0, p.o[1], Math.atan2(-p.dir[1], p.dir[0]));
  const cuts: Cut[] = [];
  for (const w of new Set(r.walls)) {
    const sg = w.left === r.i ? 1 : -1;
    if (-w.dz * sg * p.n[0] + w.dx * sg * p.n[1] < 0.99) continue;
    const dx = w.a[0] - p.o[0], dz = w.a[1] - p.o[1];
    if (Math.abs(dx * p.n[0] + dz * p.n[1]) > 0.25) continue;
    const t0 = dx * p.dir[0] + dz * p.dir[1];
    for (const c of w.cuts) cuts.push(sg > 0 ? { ...c, t0: t0 + c.t0, t1: t0 + c.t1 } : { ...c, t0: t0 - c.t1, t1: t0 - c.t0 });
  }
  around(cuts.sort((x, y) => x.t0 - y.t0), p.a, p.b, p.y0, Math.min(p.y1, r.h), fn);
}

export function drawShell(st: Stage, r: PRoom, sh: Shell) {
  const sc = sh.scheme, F = new Lining(st), H = r.h, tm = trimMat(sc.trim);
  const dado = sc.dado && viaSurf(st, sc.dado.skin);
  for (const w of new Set(r.walls)) {
    const map = face(st, w, r.i);
    const cuts = w.cuts.map((c) => { const [t0, t1] = map(c.t0, c.t1); return { ...c, t0, t1 }; }).sort((x, y) => x.t0 - y.t0);
    if (sc.dado && dado) {
      const top = Math.min(sc.dado.top, H - 0.5), capM = sc.dado.stripe ? 'paint' : trimMat(sc.dado.cap);
      around(cuts, 0, w.len, 0, top, (a, b, y0, y1) => {
        F.flat(dado, a, b, y0, Math.min(y1, 0.5), 0.006, y0 < 0.01 ? 0.78 : 1, 1);
        F.flat(dado, a, b, Math.max(y0, 0.5), y1, 0.006);
        if (y0 < 0.01) F.bar(tm, sc.trim, a, b, 0, 0.12, 0.02);
        if (y1 >= top - 0.001) {
          if (sc.dado!.stripe !== undefined) F.flat(['paint', sc.dado!.stripe], a, b, top - 0.2, top - 0.1, 0.009);
          F.bar(capM, sc.dado!.cap, a, b, top - 0.02, 0.04, 0.022);
        }
      });
    }
    if (sc.crown && !st.low && H >= 2.5) around(cuts, 0, w.len, H - 0.1, H, (a, b) => {
      const c = tm === 'wood' ? sc.trim : 0xf0ece4;
      F.bar(tm, c, a, b, H - 0.1, 0.1, 0.04); F.bar(tm, shade(c, 0.95), a, b, H - 0.045, 0.045, 0.08);
    });
    if (!st.low && sc.casing) for (const c of cuts) {
      if (c.kind !== 'window' || c.y1 > H - 0.12) continue;
      const a = Math.max(0, c.t0 - 0.08), b = Math.min(w.len, c.t1 + 0.08);
      F.bar(tm, sc.trim, a, c.t0, c.y0, c.y1 - c.y0, 0.025); F.bar(tm, sc.trim, c.t1, b, c.y0, c.y1 - c.y0, 0.025);
      F.bar(tm, sc.trim, a, b, c.y1, 0.09, 0.03);
    }
  }
  if (sh.feature && sc.feature) {
    const skin = viaSurf(st, sc.feature), p = { ...sh.feature, y0: sc.dado ? sc.dado.top : 0, y1: H };
    onPatch(st, r, p, (a, b, y0, y1) => {
      F.flat(skin, a, b, y0, Math.min(y1, 0.6), 0.004, y0 < 0.01 ? 0.75 : 1, 1);
      F.flat(skin, a, b, Math.max(y0, 0.6), y1, 0.004);
      if (sc.panels && !st.low && b - a > 1 && y1 - y0 > 1.2) {
        const n = Math.max(1, Math.round((b - a) / 1.1)), step = (b - a) / n, c = shade(skin[1], 1.12), lo = Math.max(y0, 0.16) + 0.14, hi = y1 - 0.24;
        for (let i = 0; i < n; i++) {
          const l = a + i * step + 0.1, q = a + (i + 1) * step - 0.1;
          F.bar('paint', c, l, q, lo, 0.04, 0.015); F.bar('paint', c, l, q, hi, 0.04, 0.015);
          F.bar('paint', c, l, l + 0.04, lo, hi - lo, 0.015); F.bar('paint', c, q - 0.04, q, lo, hi - lo, 0.015);
        }
      }
    });
  }
  if (sc.splash && sh.splashes.length) {
    const skin = viaSurf(st, sc.splash);
    for (const p of sh.splashes) onPatch(st, r, p, (a, b, y0, y1) => F.flat(skin, a, b, y0, y1, 0.006));
  }
  st.M.place();

  const c = lampRGB(sc.warm), top = Math.max(...c), enc = (v: number) => { v /= top; return Math.round(255 * (1.055 * v ** (1 / 2.4) - 0.055)); };
  const hex = (enc(c[0]) << 16) | (enc(c[1]) << 8) | enc(c[2]);
  for (const l of st.lamps) if (l.room === r.i) { l.color = hex; l.power = 2 * clamp(sc.power, 0.8, 1.4); }
  const v = sh.vanity, l = v && r.area < 12 ? st.lamps.find((q) => q.room === r.i) : undefined;
  if (v && l) {
    const mid = (v.a + v.b) / 2, q = st.W(v.o[0] + v.dir[0] * mid + v.n[0] * 0.7, Math.min(2.2, H - 0.3), v.o[1] + v.dir[1] * mid + v.n[1] * 0.7);
    l.x = q.x; l.y = q.y; l.z = q.z; l.power *= 1.3;
  }
}
