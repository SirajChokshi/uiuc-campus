
import type { BuildOpts, ChunkBuild } from '../build.ts';
import type { Controls } from '../controls.ts';
import type { Frontage } from '../layout.ts';
import { SURF, type Builder, type P3, type Paint } from '../mesh.ts';
import { drawNeon, fasciaBleed, font, type Tile } from '../paint.ts';
import { ROOM } from '../scenes.ts';
import { INTO, LEAF, outline, type Span } from '../solid.ts';
import type { Style } from '../style.ts';
import { clamp, luma, shade, type RGB } from '../util.ts';

type C2 = CanvasRenderingContext2D;
type Finish = [string, string];
type Range = [number, number];

export interface Measured {
  width: number;
  at?: number;
  wall: Finish;
  face?: number;
  zones?: { u: Range; wall: Finish; face?: number; v?: Range }[];
  door?: { h: number; top?: number; frame?: string; stile?: number;   side?: Range;
      recess?: { by: [number, number, number]; wall: Finish } };
  windows: { u: Range; v: Range; cols?: number | number[]; rails?: number[]; frame?: string; bar?: number; sill?: Finish; dim?: boolean;   open?: 'l' | 'r' }[];
  trim?: { at: number[]; wall: Finish }[];
  sign?: [number, number, number, number];
  awning?: { u: Range[]; top: number; fold: number; hem: number; depth: number; color: string; text?: string[] };
  hood?: { u: Range; v: number; depth: number; color: string };
  neon?: [number, number];
  crown?: boolean;
}

interface Host {
  cb: ChunkBuild; b: Builder; f: Frontage; st: Style; o: BuildOpts; ctl: Controls; near: boolean;
  room: number[]; bays: [number, number][]; shade: number[][]; hems: number[][]; filled: Set<string>;
  bandFace?: number; top: number; glassD: number; barsD: number;
  readonly bare: boolean;
  cell(): number[]; tint(): RGB; light(k?: number): [number, number];
  block(u: number, v: number, d: number, su: number, sv: number, sd: number): void;
  threshold(dL: number, dR: number, dd: number, low: number): void;
  spill(a: number, c: number): void;
  mainSign(c: number, v0: number, w: number, h: number, d: number, maxW: number): boolean;
  bareSign(u0: number, v0: number, u1: number, v1: number, d: number, lamps?: boolean): Tile;
  fascia(u0: number, v0: number, u1: number, v1: number, d: number, thick?: number, flush?: boolean, lamps?: boolean): void;
  sidewalk(W: number, dL: number, dR: number): void;
}

const GLASS = 0.27;
const STEEL: Paint = { c: '#a4a8ac', rough: 0.35, metal: 0.8, surf: SURF.metal };

function finish([m, c]: Finish): Paint {
  if (m === 'brick') return { c, rough: 0.9, surf: SURF.brick };
  if (m === 'stone') return { c, rough: 0.85, surf: SURF.stone };
  if (m === 'slats') return { c, rough: 0.6, metal: 0.2, surf: SURF.slats };
  if (m === 'metal') return { c, rough: 0.45, metal: 0.4, surf: SURF.panel };
  return { c, rough: 0.8, surf: SURF.plain };
}
const metal = (c: string): Paint => ({ c, rough: 0.4, metal: luma(c) > 0.25 ? 0.45 : 0.35, surf: SURF.metal });
const rect = (u0: number, v0: number, u1: number, v1: number, d: number) => (p: { quad(a: P3, b: P3, c: P3, d: P3): void }) => p.quad([u0, v0, d], [u1, v0, d], [u1, v1, d], [u0, v1, d]);

export function measuredOf(f: Frontage): Measured | undefined {
  const m = (f.detail as { measured?: Measured }).measured;
  return m && typeof m === 'object' && m.width > 1 && Array.isArray(m.wall) && Array.isArray(m.windows) && Math.abs(f.width - m.width) < 1 ? m : undefined;
}

export function measuredFront(s: Host, H: number, dL: number, dR: number, crown?: () => boolean): boolean {
  const { b, cb, f, st } = s, m = measuredOf(f);
  if (!m || f.carrier || (dR > dL) !== !!m.door) return false;
  const W = f.width, dc0 = (dL + dR) / 2, at = m.at;
  const U = (u: number) => clamp(at === undefined || !m.door ? (u * W) / m.width : u <= at ? (u * dc0) / at : dc0 + ((u - at) * (W - dc0)) / (m.width - at), 0, W);
  const low = Math.min(0, f.lowY - f.y) - 0.4, back = -(f.back ?? 0.1), face0 = m.face ?? 0.45;
  const zones = (m.zones ?? []).map((z) => ({ a: U(z.u[0]), c: U(z.u[1]), lo: z.v?.[0] ?? -9, hi: z.v?.[1] ?? 99, wall: z.wall, face: z.face ?? face0 }));
  const zoneAt = (u: number, v: number) => zones.find((z) => u >= z.a && u <= z.c && v >= z.lo && v <= z.hi) ?? { wall: m.wall, face: face0 };
  s.room = [-0.3, 0, W + 0.3, Math.max(3.2, ...m.windows.map((w) => w.v[1] + 0.3))];

  const holes: { a: number; c: number; lo: number; hi: number }[] = [];
  const door = m.door, side = door?.side ?? [0, 0], dd = GLASS - 0.05, dTop = door ? door.top ?? door.h : 0;
  const eL = dL - side[0], eR = dR + side[1], [rl, rr, rise] = door?.recess?.by ?? [0, 0, 0];
  if (door) holes.push({ a: eL - rl, c: eR + rr, lo: -9, hi: dTop + rise });
  const wins = m.windows.map((w) => ({ ...w, a: U(w.u[0]), c: U(w.u[1]), lo: w.v[0], hi: Math.min(w.v[1], H) }));
  holes.push(...wins);

  const cuts = (l: number[]) => [...new Set(l.map((x) => Math.round(x * 1000) / 1000))].sort((p, q) => p - q);
  const us = cuts([0, W, ...holes.flatMap((h) => [h.a, h.c]), ...zones.flatMap((z) => [z.a, z.c])]);
  const vs = cuts([low, H, ...[...holes, ...zones].flatMap((h) => [h.lo, h.hi]).filter((v) => v > low && v < H)]);
  const solid: Span[] = [];
  for (let i = 0; i + 1 < us.length; i++) {
    const a = us[i], c = us[i + 1], u = (a + c) / 2;
    let run: { z: { wall: Finish; face: number }; lo: number } | undefined;
    const close = (hi: number) => { if (run) b.box(finish(run.z.wall), a, run.lo, back, c, hi, run.z.face, run.lo === low ? 'bd' : 'b'); run = undefined; };
    for (let j = 0; j + 1 < vs.length; j++) {
      const v = (vs[j] + vs[j + 1]) / 2, open = holes.some((h) => u > h.a && u < h.c && v > h.lo && v < h.hi), z = open ? undefined : zoneAt(u, v);
      if (run && run.z.wall === z?.wall && run.z.face === z.face) continue;
      close(vs[j]);
      if (z) run = { z, lo: vs[j] };
    }
    close(H);
    solid.push({ u0: a, u1: c, d: zoneAt(u, 1.2).face });
  }
  const firm = (a: number, c: number, d: number) => { for (const q of solid) if ((q.u0 + q.u1) / 2 > a && (q.u0 + q.u1) / 2 < c) q.d = d; };

  for (const w of wins) {
    const fr = metal(w.frame ?? st.frame), t = w.bar ?? 0.035, out = GLASS + 0.07;
    const cols = Array.isArray(w.cols) ? w.cols : Array<number>(w.cols ?? 1).fill(1), sum = cols.reduce((p, q) => p + q, 0);
    cb.pane(w.a, w.lo, w.c, w.hi, GLASS, s.room, s.cell(), s.tint(), s.light(w.dim ? 0.3 : 1), ROOM.rz, st.seed, undefined, cols.length);
    b.box(fr, w.a, w.lo, GLASS, w.c, w.lo + 2 * t, out, 'blrd');
    b.box(fr, w.a, w.hi - 2 * t, GLASS, w.c, w.hi, out, 'blrt');
    b.box(fr, w.a, w.lo, GLASS, w.a + (w.open === 'l' ? t : 2 * t), w.hi, out + 0.005, 'bltd');
    b.box(fr, w.c - (w.open === 'r' ? t : 2 * t), w.lo, GLASS, w.c, w.hi, out + 0.005, 'brtd');
    let u = w.a;
    cols.forEach((q, i) => {
      const e = u + ((w.c - w.a) * q) / sum;
      if (i && s.near) b.box(fr, u - t, w.lo, GLASS, u + t, w.hi, out - 0.005, 'btd');
      if (s.near && w.lo < 1.5) s.bays.push([u, e]);
      u = e;
    });
    if (s.near) for (const r of w.rails ?? []) b.box(fr, w.a, r - t, GLASS, w.c, r + t, out - 0.01, 'blr');
    if (w.sill) b.box(finish(w.sill), w.a - 0.04, w.lo - 0.1, GLASS, w.c + 0.04, w.lo, zoneAt((w.a + w.c) / 2, w.lo - 0.05).face + 0.04);
    if (w.lo < 1.5) { firm(w.a, w.c, Math.max(out, w.lo > 0.3 ? zoneAt((w.a + w.c) / 2, w.lo / 2).face : out)); if (s.near) s.spill(w.a, w.c); }
  }

  if (door) {
    const fr = metal(door.frame ?? st.frame), t = door.stile ?? 0.08, dc = (dL + dR) / 2, pair = dR - dL > 1.6;
    cb.pane(eL, 0.04, eR, dTop, dd, s.room, s.cell(), s.tint(), s.light(0.75), ROOM.rz, st.seed);
    b.box(fr, eL, low, back, eR, 0, dd, 'b');
    if (door.recess) {
      const p = finish(door.recess.wall), o = dd + 0.16;
      if (rl) b.box(p, eL - rl, low, back, eL, dTop + rise, o, 'bld');
      if (rr) b.box(p, eR, low, back, eR + rr, dTop + rise, o, 'brd');
      if (rise) b.box(p, eL, dTop, back, eR, dTop + rise, o - 0.01, 'blrt');
    }
    if (side[0] || side[1] || door.recess) b.box({ c: '#8f8b84', rough: 0.9 }, eL - rl, low, dd, eR + rr, -0.005, zoneAt(dc, dTop + rise + 0.1).face, 'bd');
    s.threshold(dL, dR, dd, low);
    b.box(fr, eL, door.h - 0.05, dd, eR, dTop - door.h < 0.2 ? dTop : door.h + 0.05, dd + 0.1, 'blr');
    if (dTop - door.h >= 0.2) b.box(fr, eL, dTop - 0.06, dd, eR, dTop, dd + 0.1, 'blrt');
    for (const [a, c] of [[eL, eL + 0.06], [eR - 0.06, eR], ...(side[0] ? [[dL - 0.05, dL]] : []), ...(side[1] ? [[dR, dR + 0.05]] : [])]) b.box(fr, a, 0, dd, c, dTop, dd + 0.1, 'btd');
    if (side[0]) b.box(fr, eL, 0, dd, dL, 0.2, dd + 0.08, 'blrd');
    if (side[1]) b.box(fr, dR, 0, dd, eR, 0.2, dd + 0.08, 'blrd');
    if (s.near) {
      for (const [a, c] of pair ? [[dL + 0.03, dc], [dc, dR - 0.03]] : [[dL + 0.06, dR - 0.06]]) {
        b.box(fr, a, 0, dd, a + t, door.h, dd + 0.07, 'btd'); b.box(fr, c - t, 0, dd, c, door.h, dd + 0.07, 'btd');
        b.box(fr, a, door.h - 0.05 - t, dd, c, door.h - 0.05, dd + 0.07, 'blrt');
        b.box(fr, a, 0, dd, c, 0.24, dd + 0.07, 'blrd');
      }
      for (const x of pair ? [dc - 0.16, dc + 0.16] : [dR - 0.24]) b.box(STEEL, x - 0.018, 0.85, dd + 0.07, x + 0.018, 1.45, dd + 0.13);
      s.spill(dL, dR);
    }
    firm(eL, eR, dd + LEAF);
  }

  for (const { at: [u0, v0, u1, v1, d], wall } of m.trim ?? []) {
    b.box(finish(wall), U(u0), v0 <= 0 ? low : v0, back, U(u1), v1, d, v0 <= 0 ? 'bd' : 'b');
    if (v0 < 1.2) firm(U(u0), U(u1), d);
  }
  if (s.near) for (const q of outline(0, W, face0, solid)) s.block((q.u0 + q.u1) / 2, (low + H) / 2, (q.d - INTO) / 2, q.u1 - q.u0, H - low, q.d + INTO);

  if (m.crown) crown?.();
  if (m.sign) {
    const c = U(m.sign[0]), [, v, w, h] = m.sign, d = zoneAt(c, v + h / 2).face;
    s.bandFace = d;
    if (!s.mainSign(c, v, w, h, d, w)) {
      if (s.bare) s.bareSign(c - w / 2, v, c + w / 2, v + h, d, false);
      else s.fascia(c - w / 2, v, c + w / 2, v + h, d + 0.16, 0.16, false, false);
    }
  } else s.bandFace = face0;

  if (m.neon && s.near) {
    const u = U(m.neon[0]), v = m.neon[1];
    cb.sign(cb.atlas.add(0.7, 0.35, '#0b0b0e', (x, X, Y) => drawNeon(x, X, Y, st), 1.6), rect(u - 0.35, v, u + 0.35, v + 0.35, GLASS + 0.012), [2.2, 1.0, 0.2], 0.4);
  }

  for (const span of s.filled.has('awning') ? [] : m.awning?.u ?? []) {
    const { top, fold, hem, depth, color, text } = m.awning!, a = U(span[0]), c = U(span[1]), d0 = GLASS + 0.08, d1 = face0 + depth;
    const A: Paint = { c: color, rough: 0.95, surf: SURF.fabric, glow: 0.05 }, under: Paint = { c: shade(color, -0.45), rough: 0.95, surf: SURF.fabric, glow: 0.2 };
    b.face(A, [a, fold, d1], [c, fold, d1], [c, top, d0], [a, top, d0]);
    b.face(under, [c, fold - 0.015, d1], [a, fold - 0.015, d1], [a, top - 0.015, d0], [c, top - 0.015, d0]);
    b.face(A, [a, hem, d1], [c, hem, d1], [c, fold, d1], [a, fold, d1]);
    b.face(under, [c, hem, d1 - 0.01], [a, hem, d1 - 0.01], [a, fold, d1 - 0.01], [c, fold, d1 - 0.01]);
    b.face(A, [c, hem, d1], [c, hem, d0], [c, top, d0], [c, fold, d1]);
    b.face(A, [a, hem, d0], [a, hem, d1], [a, fold, d1], [a, top, d0]);
    s.shade.push([a, c, d1, top]); s.hems.push([a, c, hem]);
    if (text?.length) {
      const tile = cb.atlas.add(c - a, fold - hem, '#ffffff', (x: C2, X, Y) => {
        x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = font('geo', Y * 0.8);
        text.forEach((t, i) => x.fillText(t, (X * (i + 0.5)) / text.length, Y * 0.54, (X / text.length) * 0.85));
      }, 1.4);
      tile.cut = true;
      cb.sign(tile, rect(a, hem, c, fold, d1 + 0.008), [0.7, 0.03, 2]);
    }
  }
  if (m.hood && !s.filled.has('awning')) {
    const a = U(m.hood.u[0]), c = U(m.hood.u[1]), v = m.hood.v, d1 = face0 + m.hood.depth, p = metal(m.hood.color);
    b.box(p, a, v, face0 - 0.05, c, v + 0.06, d1);
    b.box(p, a, v, face0 - 0.05, c, v + 0.22, face0 + 0.04);
    if (s.near) b.beam(STEEL, [(a + c) / 2, v + 0.06, d1 - 0.1], [(a + c) / 2, Math.min(v + 1.6, f.top - 0.2), 0.02], 0.02);
    s.shade.push([a, c, d1, v]); s.hems.push([a, c, v]);
  }

  const first = wins[0], head = Math.max(dTop, ...wins.map((w) => w.hi));
  s.o.survey?.(f, {
    height: H, head, pier: Math.min(door ? eL : W, ...wins.map((w) => w.a)), door: door ? [dL, dR] : undefined, doorH: door?.h ?? 2.25,
    kick: first?.lo ?? 0, bay: first ? (first.c - first.a) / (Array.isArray(first.cols) ? first.cols.length : first.cols ?? 1) : 2, transom: first?.rails?.[0] ?? 0,
    runs: wins.filter((w) => w.lo < 1.5).map((w) => [w.a, w.c, 1]), look: 'classic', arch: f.arch ?? '', sign: st.sign, band: zoneAt(W / 2, H - 0.3).wall[0], wall: [m.wall[0]],
    colors: { frame: door?.frame ?? first?.frame ?? st.frame, wall: m.wall[1], base: m.wall[1], band: zoneAt(W / 2, H - 0.3).wall[1], sign: fasciaBleed(st), text: st.fg, accent: st.accent, awning: m.awning?.color ?? m.hood?.color },
  });
  s.top = H;
  cb.lamps.push({ at: { x: b.f.x(W / 2, 2), y: f.y + 2.4, z: b.f.z(W / 2, 2) }, color: st.warm ? '#ffc98a' : '#e2ecff', intensity: 1.1 + Math.min(W, 16) * 0.09, range: 8 + Math.min(W, 12) * 0.4, owner: f.index });
  if (s.near && door) s.sidewalk(W, dL, dR);
  return true;
}
