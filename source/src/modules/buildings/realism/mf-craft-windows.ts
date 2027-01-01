
import { SURF, mixc, type Surf } from '../mesh.ts';
import type { Model, Wall } from '../model.ts';
import type { Edge } from '../poly.ts';
import type { MassSite } from '../sites/_api.ts';
import { TRIM } from '../style.ts';
import { ALL, B, L, R, T } from './facades-mesh.ts';
import { barsW, claim, noise, paint, rowFor, type Box } from './mf-craft-windows-core.ts';
import { blinds, cooler, slats, spans, type CoolerOpts } from './mf-craft-windows-fit.ts';
import { CASING, hostOf, look, member, on, outside, pane, prepare, type Grid, type Host, type Job, type Kind, type Fill, type Light, type Look, type Spec, type WindowOpts } from './mf-craft-windows-job.ts';
import { mullioned } from './mf-craft-windows-stone.ts';
import { shaped } from './mf-craft-windows-tracery.ts';
import { surround } from './mf-parts-window.ts';
import type { KitWall, Rect } from './mf-site-kit.ts';

export { on, type Fill, type Grid, type Host, type Kind, type Light, type Look, type Spec, type WindowOpts } from './mf-craft-windows-job.ts';
export { tracery, oculus, type TraceryOpts, type OculusOpts, type Shape, type Pattern } from './mf-craft-windows-tracery.ts';
export { mullionWindow, type Heads } from './mf-craft-windows-stone.ts';
export type { CoolerOpts } from './mf-craft-windows-fit.ts';

const FILLS: Record<Exclude<Fill, 'glass'>, Surf> = { panel: paint(0xd6d4cc), frosted: paint(0xb9bdb8), louvre: paint(0x77797a, SURF.louver), spandrel: paint(0x3a4448, SURF.glass) };


interface Cell { r: Box; l: Light }
interface Bar { up: boolean; at: number; a: number; b: number; w: number; major: boolean }

const specs = (v: number | Spec[] | undefined): Light[] => (v === undefined ? [] : typeof v === 'number' ? Array.from({ length: Math.max(1, Math.round(v)) }, () => ({})) : v.map((s) => (typeof s === 'number' ? { share: s } : s)));
const inherit = (p: Light, c: Light): Light => ({ kind: p.kind, grid: p.grid, upper: p.upper, lower: p.lower, rail: p.rail, fill: p.fill, fillSurf: p.fillSurf, blinds: p.blinds, ajar: p.ajar, ...c });
const band = (v: number | Light): Light => (typeof v === 'number' ? { size: v } : { size: 0.5, ...v });

function layout(r: Box, root: Light, bar: number, wrapped: boolean) {
  const cells: Cell[] = [], bars: Bar[] = [], units: Cell[] = [];
  const walk = (b: Box, l: Light, depth: number, main: boolean) => {
    const across = l.across !== undefined, kids = specs(across ? l.across : l.stack);
    if (!kids.length || depth > 4) { cells.push({ r: b, l }); return; }
    if (l.ac) units.push({ r: b, l: { ac: l.ac } });
    const major = l.stone ?? main, w = l.bar ?? (major ? bar : Math.min(bar, 0.05)), lo = across ? b.s0 : b.y0, len = (across ? b.s1 : b.y1) - lo;
    const free = len - w * (kids.length - 1);
    let fixed = 0, shares = 0;
    for (const k of kids) if (k.size) fixed += k.size; else shares += k.share ?? 1;
    const squeeze = fixed > free * (shares ? 0.9 : 1) || !shares ? (free * (shares ? 0.9 : 1)) / (fixed || 1) : 1, rest = free - fixed * squeeze;
    let t = lo;
    kids.forEach((k, i) => {
      const d = k.size ? k.size * squeeze : (rest * (k.share ?? 1)) / shares, e = i === kids.length - 1 ? lo + len : t + d;
      const c = inherit(l, k);
      if (k.fill && k.fill !== 'glass') { c.grid = k.grid; c.kind = k.kind ?? 'fixed'; }
      walk(across ? { s0: t, s1: e, y0: b.y0, y1: b.y1 } : { s0: b.s0, s1: b.s1, y0: t, y1: e }, c, depth + 1, major && !across && l === root && wrapped);
      if (i < kids.length - 1) bars.push({ up: across, at: e + w / 2, a: across ? b.y0 : b.s0, b: across ? b.y1 : b.s1, w, major });
      t = e + w;
    });
  };
  walk(r, root, 0, true);
  return { cells, bars, units };
}


export function window(h: KitWall | Host, at: Rect & { o?: number }, o: WindowOpts = {}): boolean {
  const ok = prepare(h, at, o, (j) => {
    const from = j.P.m.ni;
    draw(j);
    claim(j.P.m, from);
  }, isSquare(o));
  if (ok && o.surround) {
    const host = hostOf(h);
    if (host.kit) surround(host.kit, { ...at, o: o.o ?? at.o }, { sill: false, over: o.over, ...o.surround });
  }
  return ok;
}

const isSquare = (o: WindowOpts) => !o.heads && !(o.shape && o.shape !== 'rect') && !o.pattern && !o.blind;

function draw(j: Job) {
  if (j.o.heads) mullioned(j); else if (isSquare(j.o)) square(j); else shaped(j);
}

export function fineBlind(h: KitWall | Host, r: Rect & { o?: number }, o: { drop?: number; surf?: Look; o?: number; over?: boolean } = {}): boolean {
  return prepare(h, r, { mount: 'face', o: o.o, over: o.over }, (j) => {
    const from = j.P.m.ni;
    slats(j.P, j.r, -0.004, o.drop ?? 0.6, look(o.surf, paint(0xd8d2c4)));
    claim(j.P.m, from);
  });
}

export const refit = (h: KitWall | Host, at: Rect & { o?: number }, o: WindowOpts = {}) => window(h, at, { ...o, mount: 'refit' });

function rootOf(o: WindowOpts, kind: Kind): Light {
  const main: Light = { kind: o.kind ?? kind, grid: o.grid, upper: o.upper, lower: o.lower, rail: o.rail, fill: o.fill, fillSurf: o.fillSurf, across: o.lights ?? o.across, stack: o.stack, bar: o.bar };
  if (o.transom === undefined && o.low === undefined) return main;
  const plainBand = (v: number | Light): Light => ({ kind: 'fixed', ...band(v) });
  return { stack: [...(o.low !== undefined ? [plainBand(o.low)] : []), main, ...(o.transom !== undefined ? [plainBand(o.transom)] : [])], bar: o.bar };
}

function square(j: Job) {
  const { P, r, o, g, f, fw, ao } = j, W = r.s1 - r.s0, H = r.y1 - r.y0, q = P.tier;
  const kind: Kind = o.lights !== undefined || o.stack || o.stone || H < W * 1.05 ? 'fixed' : 'hung';
  const root = rootOf(o, kind);
  const inner: Box = { s0: r.s0 + fw, s1: r.s1 - fw, y0: r.y0 + fw, y1: r.y1 - fw };
  const { cells, bars, units } = layout(inner, root, j.mw, o.transom !== undefined || o.low !== undefined);
  fittings(j, cells, units.length > 0);

  if (q < 2 || j.flat) { distant(j, cells, bars); if (q) for (const c of units) fit(j, c); return; }

  const sp = j.refit ? 0 : o.splay ?? 0, shut = Math.max(0.45, 0.78 - j.depth * 0.6);
  P.use(j.reveal);
  if (sp > 0) P.ring(r.s0 - sp, r.s1 + sp, r.y0, r.y1 + sp, 0, sp, g, true, 0.95, shut + 0.1, ALL, 0.75, 0, sp);
  else if (j.refit) { if (j.kept !== ALL) P.ring(r.s0, r.s1, r.y0, r.y1, 0, 0, g, true, 0.85, Math.max(0.55, 0.8 - j.depth * 0.5), ALL & ~j.kept, 0.7); }
  else if (j.lap) {
    const l = j.lap, foot = j.cased & B ? l : 0;
    const shallow = j.depth <= 0.2;
    if (shallow) P.framing = 1;
    P.ring(r.s0 + l, r.s1 - l, r.y0 + foot, r.y1 - l, CASING, 0, g, true, 1, shallow ? 0.9 : shut, j.cased, shallow ? 1 : 0.8);
    P.framing = 0;
    if (!foot) P.ring(r.s0 + l, r.s1 - l, r.y0, r.y1 - l, 0, 0, g, true, 0.92, shut, B, 0.7);
  } else P.ring(r.s0, r.s1, r.y0, r.y1, 0, 0, g, true, 0.92, shut, o.joined ? B | T : ALL, 0.7);
  if (o.panelled && q === 3 && j.depth > 0.18) panels(j);

  const glazed = cells.filter((c) => (c.l.fill ?? 'glass') === 'glass');
  const sheets = glazed.flatMap((c) => sashes(c));
  const gridded = sheets.some((s) => s.grid[0] * s.grid[1] > 1), model = !!o.modelled && q === 3;
  if (glazed.length && (!gridded || model)) pane(j, r);
  else if (gridded) {
    for (const c of glazed) for (const s of sashes(c)) pane(j, grow(s, c.r, r), s.grid, cells.length === 1 && sashes(c).length === 1);
  }
  for (const { r: c, s } of fills(cells)) {
    const b = grow({ r: c, grid: [1, 1] }, c, r);
    P.use(s).front(b.s0, b.s1, b.y0, b.y1, g + 0.002, ao, ao * 0.9);
  }
  if (q === 3) for (const c of cells) if (c.l.fill === 'panel' && c.r.s1 - c.r.s0 > 0.3 && c.r.y1 - c.r.y0 > 0.3) P.use(look(c.l.fillSurf, FILLS.panel), 0.96).block(c.r.s0 + 0.06, c.r.s1 - 0.06, c.r.y0 + 0.06, c.r.y1 - 0.06, g, g + 0.012, 0, ao);

  member(j);
  if (fw) P.frame(r.s0, r.s1, r.y0, r.y1, fw, f, g, ao, ALL, fw, q === 3);

  for (const b of bars) {
    if (j.stone && b.major) stoneBar(j, b);
    else {
      member(j);
      if (b.up) P.upright(b.at, b.w, b.a, b.b, b.major ? f : f - 0.008, g, ao);
      else P.level(b.at, b.w, b.a, b.b, b.major ? f - 0.004 : f - 0.01, g, ao);
    }
  }
  for (const c of cells) sash(j, c, model);
  hang(j, cells);
  if (q === 3) for (const c of cells) fit(j, c);
  else {
    let run: Cell | undefined;
    for (const c of cells) {
      if (c.l.ac || o.blindKind === 'vertical' || o.blindKind === 'fine') { if (run) fit(j, run); run = undefined; fit(j, c); continue; }
      if (!c.l.blinds || (c.l.fill ?? 'glass') !== 'glass') continue;
      if (run && Math.abs(run.r.y1 - c.r.y1) < 1e-6 && Math.abs(run.r.y0 - c.r.y0) < 1e-6 && c.r.s0 - run.r.s1 < 0.16) { run.r.s1 = c.r.s1; continue; }
      if (run) fit(j, run);
      run = { r: { ...c.r }, l: c.l };
    }
    if (run) fit(j, run);
  }
  for (const c of units) fit(j, c);
  outside(j);
}

interface Sash { r: Box; grid: Grid }
function sashes(c: Cell): Sash[] {
  const { r, l } = c, grid = l.grid ?? [1, 1];
  if (l.kind === 'hung') { const y = r.y0 + (r.y1 - r.y0) * (l.rail ?? 0.5); return [{ r: { ...r, y1: y }, grid: l.lower ?? grid }, { r: { ...r, y0: y }, grid: l.upper ?? grid }]; }
  if (l.kind === 'slide') { const x = r.s0 + (r.s1 - r.s0) * (l.rail ?? 0.5); return [{ r: { ...r, s1: x }, grid: l.lower ?? grid }, { r: { ...r, s0: x }, grid: l.upper ?? grid }]; }
  return [{ r, grid }];
}
function grow(s: Sash, c: Box, r: Box): Box {
  const e = 0.08, pad = (v: number, edge: number, lim: number, d: number) => (Math.abs(v - edge) > 1e-6 ? v : d < 0 ? Math.max(lim, v - e) : Math.min(lim, v + e));
  return { s0: pad(s.r.s0, c.s0, r.s0, -1), s1: pad(s.r.s1, c.s1, r.s1, 1), y0: pad(s.r.y0, c.y0, r.y0, -1), y1: pad(s.r.y1, c.y1, r.y1, 1) };
}

function stoneBar(j: Job, b: Bar) {
  const { P, g, r } = j, h = b.w / 2, o = Math.max(j.f, -Math.min(0.06, j.depth * 0.25)), c = Math.min(0.035, h * 0.6), a0 = b.up ? Math.max(r.y0, b.a - (b.a - r.y0 < 0.1 ? 0.1 : 0)) : b.a, a1 = b.up ? Math.min(r.y1, b.b + (r.y1 - b.b < 0.1 ? 0.1 : 0)) : b.b;
  P.use(j.stone!);
  const lo = Math.max(r.y0, a0), hi = Math.min(r.y1, a1), s = b.at;
  if (b.up) {
    if (P.tier < 3) { P.post(s, b.w, lo, hi, o, g, 0.95); return; }
    P.front(s - h + c, s + h - c, lo, hi, o, 1);
    P.quad([s - h, lo, o - c, s - h, hi, o - c, s - h + c, hi, o, s - h + c, lo, o], -1, 0, 1, 0.92);
    P.quad([s + h, lo, o - c, s + h, hi, o - c, s + h - c, hi, o, s + h - c, lo, o], 1, 0, 1, 0.92);
    P.quad([s - h, lo, o - c, s - h, hi, o - c, s - h, hi, g, s - h, lo, g], -1, 0, 0, 0.8, 0.55);
    P.quad([s + h, lo, o - c, s + h, hi, o - c, s + h, hi, g, s + h, lo, g], 1, 0, 0, 0.8, 0.55);
    return;
  }
  const x0 = b.a - r.s0 < 0.1 ? r.s0 : b.a, x1 = r.s1 - b.b < 0.1 ? r.s1 : b.b, t = o - 0.006;
  if (P.tier < 3) { P.rail(s, b.w, x0, x1, t, g, 0.95); return; }
  P.run(x0, x1, [[g, s - h], [t - c, s - h], [t, s - h + c], [t, s + h - c], [g, s + h + 0.01]], false, 0.97);
}

function sash(j: Job, c: Cell, model: boolean) {
  const { P, g, f, ao } = j, { r, l } = c, q = P.tier, W = r.s1 - r.s0, H = r.y1 - r.y0;
  if ((l.fill ?? 'glass') !== 'glass') return;
  const sw = Math.min(Math.max(0.028, j.fw * 0.8), W * 0.1, H * 0.1), up = f - 0.012, dn = g + (f - g) * 0.45, S = sashes(c);
  member(j);
  if (l.kind === 'hung') {
    const y = S[0].r.y1;
    if (q === 3) {
      P.frame(r.s0, r.s1, y - sw / 2, r.y1, sw, up, dn, ao, ALL, sw, true);
      P.quad([r.s0, y - sw / 2, up, r.s1, y - sw / 2, up, r.s1, y - sw / 2, dn, r.s0, y - sw / 2, dn], 0, -1, 0, ao * 0.55);
      P.frame(r.s0, r.s1, r.y0, y - sw / 2, sw, dn, g, ao * 0.95, L | R | B, sw * 1.3, true);
    } else P.front(r.s0, r.s1, y - sw * 0.6, y + sw * 0.6, f, ao);
  } else if (l.kind === 'slide') {
    const x = S[0].r.s1;
    if (q === 3) {
      P.frame(x - sw / 2, r.s1, r.y0, r.y1, sw, up, dn, ao, ALL, sw, true);
      P.quad([x - sw / 2, r.y0, up, x - sw / 2, r.y1, up, x - sw / 2, r.y1, dn, x - sw / 2, r.y0, dn], -1, 0, 0, ao * 0.6);
      P.frame(r.s0, x - sw / 2, r.y0, r.y1, sw, dn, g, ao * 0.95, L | B | T, sw, true);
    } else P.front(x - sw * 0.6, x + sw * 0.6, r.y0, r.y1, f, ao);
  } else if ((l.kind === 'casement' || l.kind === 'awning') && !l.ajar && q === 3) P.frame(r.s0, r.s1, r.y0, r.y1, sw * 0.85, dn, g, ao * 0.95, ALL, sw, false);
  if (l.ajar && (l.kind === 'awning' || l.kind === 'casement')) ajar(j, r, l.kind === 'awning', sw);
  if (model) {
    member(j, j.bars);
    for (const s of S) {
      const [nx, ny] = s.grid, w = s.r.s1 - s.r.s0, h = s.r.y1 - s.r.y0;
      for (let i = 1; i < nx; i++) P.post(s.r.s0 + (w * i) / nx, j.muntin * 1.2, s.r.y0, s.r.y1, g + 0.015, g, ao, true);
      for (let i = 1; i < ny; i++) P.rail(s.r.y0 + (h * i) / ny, j.muntin * 1.2, s.r.s0, s.r.s1, g + 0.013, g, ao, true);
    }
  }
}

function ajar(j: Job, r: Box, top: boolean, sw: number) {
  const { P, f } = j, W = r.s1 - r.s0, H = r.y1 - r.y0, reach = Math.min(0.3, (top ? H : W) * 0.35);
  const at = (u: number, v: number): [number, number, number] => (top ? [r.s0 + u * W, r.y0 + v * H + (1 - v) * reach * 0.15, f + (1 - v) * reach] : [r.s0 + u * (W - reach * 0.15), r.y0 + v * H, f + u * reach]);
  const face = (u0: number, v0: number, u1: number, v1: number, d = 0) => { const p = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)]; P.quad(p.flatMap(([s, y, o]) => [s, y, o + d]), top ? 0 : -0.3, top ? 0.3 : 0, 1, 0.95); };
  P.use(paint(0x15181a)).front(r.s0, r.s1, r.y0, r.y1, j.g + 0.004);
  P.use(paint(mixc(j.glass.tint, 0x8a98a0, 0.45), SURF.glass)); face(0, 0, 1, 1);
  P.use(j.frame);
  const a = sw / W, b = sw / H;
  face(0, 0, 1, b, 0.006); face(0, 1 - b, 1, 1, 0.006); face(0, b, a, 1 - b, 0.006); face(1 - a, b, 1, 1 - b, 0.006);
}

function panels(j: Job) {
  const { P, r, f } = j, H = r.y1 - r.y0, n = Math.max(1, Math.round(H / 0.8)), p = H / n, a = f + 0.04, b = -0.04;
  if (b - a < 0.06) return;
  P.use(j.reveal, 0.82);
  for (let i = 0; i < n; i++) for (const [x, k] of [[r.s0 + j.lap + 0.003, 1], [r.s1 - j.lap - 0.003, -1]]) {
    const y0 = r.y0 + i * p + 0.06, y1 = y0 + p - 0.12;
    P.quad([x, y0, a, x, y0, b, x, y1, b, x, y1, a], k, 0, 0, 0.75);
  }
}

function fittings(j: Job, cells: Cell[], held: boolean) {
  const { o, seed } = j, open = cells.filter((c) => (c.l.fill ?? 'glass') === 'glass');
  if (!open.length) return;
  if (o.ac && !held && !cells.some((c) => c.l.ac)) {
    const spec = typeof o.ac === 'object' ? o.ac : {}, chance = typeof o.ac === 'number' ? o.ac : spec.chance ?? 1;
    if (noise(seed, 1) < chance) {
      const foot = Math.min(...open.map((c) => c.r.y0)), row = open.filter((c) => c.r.y0 < foot + 0.01);
      const c = row[Math.min(row.length - 1, spec.at ?? Math.floor(noise(seed, 2) * row.length))];
      c.l = { ...c.l, ac: spec };
    }
  }
  const share = o.blinds === true ? 0.5 : o.blinds || 0;
  if (share > 0 && noise(seed, 3) < share) {
    const drop = 0.25 + noise(seed, 4) * 0.7;
    open.forEach((c, i) => { if (c.l.blinds === undefined) c.l = { ...c.l, blinds: Math.max(0.1, Math.min(1, drop + (noise(seed, 5, i) - 0.5) * 0.5)) }; });
  }
  if (o.ajar) open.forEach((c, i) => { if (c.l.ajar === undefined && !c.l.ac && noise(seed, 6, i) < o.ajar!) c.l = { ...c.l, ajar: true }; });
}

function fit(j: Job, c: Cell) {
  const { P, g, f, o } = j, l = c.l;
  let r = c.r;
  if (l.ac) {
    const spec: CoolerOpts = { ...(typeof o.ac === 'object' ? o.ac : {}), ...(typeof l.ac === 'object' ? l.ac : {}) };
    if (l.kind === 'slide' && spec.side === undefined) spec.side = -1;
    const top = cooler(P, r, g, f, spec);
    if (P.tier >= 2 && top < r.y1 - 0.05) member(j).level(top + 0.02, 0.04, r.s0, r.s1, f - 0.01, g, j.ao);
    r = { ...r, y0: top + 0.04 };
  }
  if (l.blinds && o.blindKind !== 'fine' && (l.fill ?? 'glass') === 'glass' && r.y1 - r.y0 > 0.1) blinds(P, r, g, l.blinds, look(o.blindSurf, paint(0xd8d2c4)), j.ao * 0.85, vanes(j, l.kind === 'slide' ? 1 : 0));
}

function hang(j: Job, cells: Cell[]) {
  const { P, o } = j, glazed = cells.filter((c) => (c.l.fill ?? 'glass') === 'glass'), drawn = glazed.filter((c) => c.l.blinds);
  if (o.blindKind !== 'fine' || !drawn.length || P.tier === 0) return;
  const drop = drawn.reduce((t, c) => t + c.l.blinds!, 0) / drawn.length, surf = look(o.blindSurf, paint(0xd8d2c4));
  const open = glazed.filter((c) => c.l.blinds !== 0), solid = cells.filter((c) => !open.includes(c)).map((c) => c.r);
  for (const r of spans(open.map((c) => c.r), solid)) {
    let d = drop;
    for (const c of open) {
      if (!c.l.ac || c.r.s0 >= r.s1 || c.r.s1 <= r.s0 || c.r.y0 >= r.y1 || c.r.y1 <= r.y0) continue;
      const unit: CoolerOpts = { ...(typeof o.ac === 'object' ? o.ac : {}), ...(typeof c.l.ac === 'object' ? c.l.ac : {}) };
      d = Math.min(d, (r.y1 - c.r.y0 - (unit.fill || (unit.h ?? 0.34) + 0.025) - 0.05) / (r.y1 - r.y0));
    }
    slats(P, r, j.g, d, surf, j.ao * 0.85, P.tier >= 2 && !j.flat ? Math.min(0.02, j.fw) : 0);
  }
}

const vanes = (j: Job, side: number) => (j.o.blindKind !== 'vertical' ? 0 : side || (noise(j.seed, 7) < 0.5 ? -1 : 1));

function fills(cells: Cell[]) {
  const out: { r: Box; s: Surf }[] = [];
  for (const c of cells) {
    const fill = c.l.fill ?? 'glass';
    if (fill === 'glass') continue;
    const s = look(c.l.fillSurf, FILLS[fill]), last = out[out.length - 1];
    if (last && last.s.c === s.c && last.s.s === s.s && Math.abs(last.r.y0 - c.r.y0) < 1e-6 && Math.abs(last.r.y1 - c.r.y1) < 1e-6 && c.r.s0 - last.r.s1 < 0.16) last.r.s1 = c.r.s1;
    else out.push({ r: { ...c.r }, s });
  }
  return out;
}

function distant(j: Job, cells: Cell[], bars: Bar[]) {
  const { P, r, g, f, o } = j, q = P.tier, glazed = cells.filter((c) => (c.l.fill ?? 'glass') === 'glass');
  const cols = new Set(bars.filter((b) => b.up).map((b) => Math.round(b.at * 20))).size + 1, rows = new Set(bars.filter((b) => !b.up).map((b) => Math.round(b.at * 20))).size + 1;
  const even = (up: boolean, n: number, lo: number, len: number) => bars.filter((b) => b.up === up).every((b) => { const t = ((b.at - lo) / len) * n; return Math.abs(t - Math.round(t)) * (len / n) < 0.06; });
  const first = glazed[0], grid = first?.l.grid ?? [1, 1], hung = first?.l.kind === 'hung';
  const drawn = q >= 1 && !(o.joined && q === 1) && !(even(true, cols, r.s0, r.s1 - r.s0) && even(false, rows, r.y0, r.y1 - r.y0) && !j.stone);
  const keep = q >= 1 && (drawn || (j.flat && q >= 2));
  if (glazed.length) {
    const nx = (keep ? 1 : cols) * (q ? grid[0] : 1), ny = (keep ? 1 : rows) * (q ? grid[1] * (hung ? 2 : 1) : 1);
    const many = nx * ny > 1, fw = grid[0] * grid[1] > 1 && q ? barsW(j.muntin * 1.3, nx, ny) : Math.max(0.03, j.fw / 1.2);
    const row = rowFor(j.host.k.kit, { ...j.glass, frame: grid[0] * grid[1] > 1 ? j.bars.c : j.frame.c, w: r.s1 - r.s0, h: r.y1 - r.y0, depth: Math.min(0.3, j.depth), bits: hung && rows === 1 ? TRIM.rail : 0, cols: many ? nx : 1, rows: ny, frameW: fw, trim: j.reveal.c });
    if (row.id) P.glaze(row, r, j.reveal, j.cell, j.storey).front(r.s0, r.s1, r.y0, r.y1, g);
    else P.use(paint(0x2a3236, SURF.glass)).front(r.s0, r.s1, r.y0, r.y1, g);
  }
  if (q === 0) { if (!glazed.length) P.use(look(cells[0]?.l.fillSurf, FILLS.panel)).front(r.s0, r.s1, r.y0, r.y1, g); return; }
  const close = q >= 2, strips = fills(cells);
  for (const { r: b, s } of strips) P.use(s, 0.92).front(b.s0, b.s1, b.y0, b.y1, g + 0.008);
  if (keep) {
    const seen = new Set<number>();
    for (const b of bars) {
      if (!close) {
        const key = Math.round(b.at * 10) * 2 + (b.up ? 1 : 0);
        if (!b.major || seen.has(key) || seen.size >= 3) continue;
        if (!b.up && strips.some((t) => Math.abs(t.r.y1 - b.at) < 0.1 || Math.abs(t.r.y0 - b.at) < 0.1)) continue;
        seen.add(key);
      }
      P.use(j.stone && b.major ? j.stone : j.frame);
      if (b.up) P.front(b.at - b.w / 2, b.at + b.w / 2, b.a, b.b, f); else P.front(b.a, b.b, b.at - b.w / 2, b.at + b.w / 2, f);
    }
  }
  hang(j, cells);
  if (close) { for (const c of cells) fit(j, c); }
  else {
    for (const c of cells) if (c.l.ac) fit(j, c);
    const drawnBlinds = glazed.filter((c) => c.l.blinds);
    if (drawnBlinds.length && o.blindKind !== 'fine') {
      const b = { s0: Math.min(...glazed.map((c) => c.r.s0)), s1: Math.max(...glazed.map((c) => c.r.s1)), y0: Math.min(...glazed.map((c) => c.r.y0)), y1: Math.max(...glazed.map((c) => c.r.y1)) };
      blinds(P, b, g, drawnBlinds[0].l.blinds!, look(o.blindSurf, paint(0xd8d2c4)), j.ao * 0.85, vanes(j, 0));
    }
  }
  outside(j);
}


export const centred = (s: number, y0: number, w: number, h: number): Rect => ({ s0: s - w / 2, s1: s + w / 2, y0, y1: y0 + h });

export interface Bay { w: number; h: number;   sill?: number;   gap?: number; o?: WindowOpts }

export function rhythm(h: KitWall | Host, s0: number, s1: number, floors: number[], bays: Bay[], o: WindowOpts = {}): number {
  const host = hostOf(h);
  if (host.k.col || !bays.length) return 0;
  const run: { b: Bay; at: number }[] = [];
  let t = 0;
  for (let i = 0; i < 400; i++) {
    const b = bays[i % bays.length];
    if (t + b.w > s1 - s0 + 1e-6) break;
    run.push({ b, at: t }); t += b.w + (b.gap ?? 1.2);
  }
  if (!run.length) return 0;
  t -= run[run.length - 1].b.gap ?? 1.2;
  const start = s0 + (s1 - s0 - t) / 2;
  let n = 0;
  for (const y of floors) for (const { b, at } of run) {
    const r = centred(start + at + b.w / 2, y + (b.sill ?? 0.9), b.w, b.h);
    if (host.kit && !o.over && !host.kit.isClear(r.s0 - 0.1, r.s1 + 0.1, r.y0 - 0.1, r.y1 + 0.1)) continue;
    if (window(h, r, b.o ? { ...o, ...b.o } : o)) n++;
  }
  return n;
}

interface Placed { e: Edge; wall?: Wall; r: Box; o: WindowOpts; cut: boolean }
const placed = new WeakMap<object, Map<number, Placed[]>>();

export function place(model: Model, at: Wall | Edge, r: Rect, o: WindowOpts = {}, mass?: number): boolean {
  const D = model.detail!;
  const wall = 'e' in at ? at : undefined, e = 'e' in at ? at.e : at;
  const mi = mass ?? (wall ? D.findIndex((d) => d.walls.includes(wall)) : D.findIndex((d) => d.style.arch !== 'canopy'));
  if (mi < 0) return false;
  let all = placed.get(D);
  if (!all) placed.set(D, (all = new Map()));
  const q = model.masses[mi], sp = o.splay ?? 0, y0 = r.y0 + model.base, y1 = r.y1 + model.base + sp;
  const cut = !!wall && !wall.arc && (o.mount ?? 'cut') === 'cut' && !o.o && y1 <= q.y1 + 1e-3 && r.s0 - sp >= -1e-3 && r.s1 + sp <= e.len + 1e-3;
  if (cut) (wall!.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).cuts.push({ s0: r.s0 - sp, s1: r.s1 + sp, y0, y1 });
  const list = all.get(mi) ?? [];
  list.push({ e, wall, r: { s0: r.s0, s1: r.s1, y0: r.y0, y1: r.y1 }, o, cut });
  all.set(mi, list);
  return true;
}

export function drawPlaced(k: MassSite) {
  if (k.col) return;
  for (const p of placed.get(k.model.detail!)?.get(k.index) ?? []) {
    const host = on(k, p.wall ?? p.e);
    if (!p.cut) { window(host, p.r, p.o); continue; }
    prepare(host, p.r, { ...p.o, mount: 'open' }, (j) => {
      const from = k.m.ni;
      draw(j);
      claim(k.m, from);
    }, isSquare(p.o), true);
  }
}
