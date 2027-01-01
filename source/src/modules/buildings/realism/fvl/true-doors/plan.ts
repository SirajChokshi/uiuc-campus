import { fitShade, fitStoop, hoodOf, panesNear, recessFrame, awningLayer } from '../../../fixes/clearance.ts';
import { boardOver as fitOver } from '../../../fixes/sign-room.ts';
import { underEaves } from '../../../lead-facades/eave-hoods.ts';
import { housePortico } from '../../../lead-facades/houseportico.ts';
import { sharedPorch } from '../../../lead-facades/shared-porch.ts';
import { shopTransom } from '../../../lead-facades/storesteps.ts';
import { porchFit, porchSpan } from '../../../fixes/porch-fit.ts';
import { isBrick, isStone, pt2, shade, SURF as S, type Surf } from '../../../mesh.ts';
import { inMass, type Door, type Model } from '../../../model.ts';
import { guessLabel } from '../../../named.ts';
import { inGlazing } from '../../../fixes/toolkit-doors.ts';
import { MODE, parseColor } from '../../../style.ts';
import { aroundOf, type Around } from './around.ts';
import { factsFor, type Facts, type Frame, type Leaf, type Matter } from './facts.ts';

interface Rect { s0: number; s1: number; y0: number; y1: number }
const meets = (a: Rect, b: Rect) => a.s0 < b.s1 && a.s1 > b.s0 && a.y0 < b.y1 && a.y1 > b.y0;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export const stockLeaves = (w: number) => (w < 1.5 ? 1 : Math.max(2, 2 * Math.round(w / 2.2)));
const stockHood = (o: Door) => o.kind === 'stoop' && ['house', 'shed', 'apartment', 'dorm'].includes(o.wall.style.arch);

export interface Plan {
  f: Facts;
  leaf: Leaf; color: number; n: number; units: number;
  own: boolean;
  a: number; b: number; y: number; top: number;
  A: number; Z: number;
  side: number;
  spring: number; rise: number; curved: boolean;
  frame?: { kind: Frame; w: number; d: number; surf: Surf; head: number; crown: number; arch: number; pointed: boolean; lid: number; onTop: boolean };
  cover?: { hw: number; y: number; d: number; surf: Surf };
  jamb: boolean;
  bare: boolean;
  half: number; peak: number;
  around?: Around;
}

const LIME = 0xcfc6b0, PALE_STONE = 0xddd6c6;
const light = (c: number) => (0.3 * (c >> 16) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255)) / 255;
function matterOf(o: Door, what: Matter | undefined, tint: number | undefined): Surf {
  const st = o.wall.style, t = st.trim, wall = st.ground?.wall ?? st.wall;
  const given = st.trimGiven && !isBrick(t.s) && t.s !== S.metal && t.s !== S.wood && t.s !== S.wood_slat;
  let f: Surf;
  switch (what) {
    case 'stone': f = { c: given ? t.c : isStone(wall.s) ? shade(wall.c, 1.08) : LIME, s: S.dressed }; break;
    case 'brick': f = isBrick(wall.s) ? wall : { c: 0x8a4a3a, s: S.brick }; break;
    case 'concrete': f = { c: 0xb5b0a6, s: S.concrete }; break;
    case 'metal': f = { c: 0x34373a, s: S.metal }; break;
    case 'wood': f = { c: 0x8a6244, s: S.wood }; break;
    case 'shingle': f = { c: st.roof.c, s: S.shingle }; break;
    case undefined: f = st.arch === 'house' ? { c: t.s === S.metal && !st.trimGiven ? 0xe4e0d6 : t.c, s: S.plain } : t.s === S.metal && !st.trimGiven ? { c: LIME, s: S.dressed } : t; break;
    default: { const never: never = what; void never; f = t; }
  }
  if (what === 'stone' && tint === PALE_STONE && given && light(t.c) > 0.68) return f;
  return tint === undefined ? f : { c: tint, s: f.s };
}

const CAMPUS = /academic|research|library|dorm|residence_hall|administrative|dining|universit|athletic|arena/i;
const POSTED = new Set<string>(['georgian', 'classical', 'gothic', 'modern', 'midcentury', 'brutalist', 'dorm', 'arena']);

function boardOver(M: Model, o: Door): number | undefined {
  const st = o.wall.style, q = M.masses[o.mass], top = o.ground + o.rise + o.h;
  if (!o.main || !(o.kind === 'recess' || ((o.kind === 'flush' || (o.kind === 'stoop' && o.src.treatment === 'stoop' && st.arch !== 'house')) && q.y1 > top + 1.3))) return undefined;
  const docs = Array.isArray(M.b.signs) ? M.b.signs : [];
  const doc = docs.find((g) => typeof g?.text === 'string' && !/monument|campus_post|pole|roof|blade|banner|plaque/.test(g.style ?? '') && !g.side && !g.at && !g.mount && ![g.width, g.height, g.mountHeight, g.along, g.part].some(Number.isFinite));
  if (!doc) {
    const label = guessLabel(M.b.name, M.b.kind);
    if (docs.length || !label || st.feat.has('no_sign') || st.arch === 'shed' || st.arch === 'house' || M.named || inGlazing(o)) return undefined;
    if (M.shops.length && (st.arch === 'storefront' || st.arch === 'strip' || st.arch === 'tower')) return undefined;
    if (CAMPUS.test(M.b.kind ?? '') && POSTED.has(st.arch)) return undefined;
    const w = Math.min(Math.max(o.w + 1.5, 4), 2 * Math.min(o.s, o.wall.e.len - o.s));
    if (o.kind === 'recess' && !fitOver(M, o, { s: o.s, y: top + recessFrame(M, o) + 0.4, w, h: 0.65 }, top + 0.45, q.y1 - st.cornice, label.length * 0.22)) return undefined;
  }
  return o.kind === 'recess' ? recessFrame(M, o) + 0.05 : 0.38;
}

function roomAround(M: Model, o: Door) {
  const w = o.wall.arc?.wall ?? o.wall, st = o.wall.style, q = M.masses[o.mass], e = o.wall.e, seat = o.seat ?? 0;
  const y = o.ground + o.rise, top = y + o.h, a = o.s - o.w / 2, b = o.s + o.w / 2;
  const door: Rect = { s0: a, s1: b, y0: y, y1: top };
  const busy: Rect[] = [];
  const add = (k: Rect, x = 0.1, lo = x, hi = x) => busy.push({ s0: k.s0 - x, s1: k.s1 + x, y0: k.y0 - lo, y1: k.y1 + hi });
  let left = 1.2, right = 1.2, ceiling = q.y1 - Math.max(0.2, st.cornice * 1.2 + 0.1), clear = 9;
  const none = { left: 0, right: 0, up: (_: number) => 0, clear: 0 };
  if (o.kind === 'store' || o.kind === 'arch' || o.kind === 'surround' || o.kind === 'vestibule') return none;
  const r = w.runs.find((k) => o.s >= k.s0 && o.s <= k.s1);
  if (!r || r.hide > o.ground + 0.3) return none;
  clear = r.clear;
  let lo = Math.max(r.s0, 0) + 0.08, hi = Math.min(r.s1, w.e.len) - 0.08;
  if (o.room) { lo = Math.max(lo, o.room[0] + 0.05); hi = Math.min(hi, o.room[1] - 0.05); }
  if (o.wall.arc) { const k = clamp(o.wall.arc.R * 0.12, 0.25, 0.6); lo = Math.max(lo, a - k); hi = Math.min(hi, b + k); }
  const zone = st.ground && y + 1 < q.y0 + st.ground.h ? st.ground : undefined, win = zone?.win ?? st.win;
  const glassy = (zone?.glass ?? st.glass) !== undefined || win.mode === MODE.curtain || win.mode === MODE.store || win.mode === MODE.ribbon;
  if (glassy && !o.seat) return { ...none, clear };
  fitStoop(M, o);
  for (const p of panesNear(M, o, { s0: a - 1.5, s1: b + 1.5, y0: y, y1: top + 2.5 })) if (!meets(p, { s0: a + 0.05, s1: b - 0.05, y0: y + 0.1, y1: top - 0.1 })) add(p, 0.1, p.lip + 0.05, 0.15);
  for (const k of M.doors ?? []) if (k !== o && (k.wall.arc?.wall ?? k.wall) === w) {
    const gap = Math.max(0.15, (Math.abs(k.s - o.s) - (k.w + o.w) / 2) / 2);
    add({ s0: k.s - k.w / 2, s1: k.s + k.w / 2, y0: -1e4, y1: k.ground + k.rise + k.h + 1 }, gap, 0, 0);
  }
  for (const [s0, s1] of w.taken) add({ s0, s1, y0: -1e4, y1: 1e4 }, 0.2);
  const fit = w.fit;
  if (fit) {
    for (const p of fit.panels) {
      const holds = p.s0 <= a + 0.05 && p.s1 >= b - 0.05 && p.y0 <= y + 0.5 && p.y1 >= top - 0.05;
      if (Math.abs(p.depth - seat) > 0.05) { if (!holds || !seat) add(p, 0.06); else { lo = Math.max(lo, p.s0); hi = Math.min(hi, p.s1); ceiling = Math.min(ceiling, p.y1); } continue; }
      if (p.win || p.glass !== undefined) { if (holds || meets(p, door)) return { ...none, clear }; add(p, 0.06); }
      else if (holds && seat) { lo = Math.max(lo, p.s0 + 0.03); hi = Math.min(hi, p.s1 - 0.03); ceiling = Math.min(ceiling, p.y1 - 0.03); }
    }
    for (const k of fit.bands) {
      if (k.s1 - k.s0 < o.w + 5 && k.s0 < o.s && k.s1 > o.s && k.y0 < top + 1.2 && k.y1 > y) return { ...none, clear };
      if (k.depth > 0.12 && k.y0 >= top - 0.1) add(k, 0.04);
    }
    for (const k of fit.balconies) add({ s0: k.s0, s1: k.s1, y0: k.y - Math.max(0.3, k.thick || 0), y1: k.y + k.h }, 0.1);
    for (const k of fit.shades) add({ s0: k.s0, s1: k.s1, y0: k.y - 0.1, y1: k.y + k.fascia + 0.6 }, 0.1);
    for (const k of fit.portals) add({ s0: k.s0, s1: k.s1, y0: -1e4, y1: k.top + 0.5 }, 0.3);
    for (const k of fit.bows) add(k, 0.1);
    for (const k of fit.cuts) if (!k.coat && !meets(k, door)) add(k, 0.08);
  }
  for (const k of M.columns ?? []) {
    if (k.wall !== w || k.path || !k.at.length) continue;
    if (k.out < 1) for (const s of k.at) add({ s0: s - k.r, s1: s + k.r, y0: -1e4, y1: 1e4 }, 0.12);
    else if (!k.door && o.s > k.at[0] - 1 && o.s < k.at[k.at.length - 1] + 1) ceiling = Math.min(ceiling, k.y0 + k.h - 0.1);
  }
  for (const [i, Q] of M.masses.entries()) {
    if (i === o.mass || Q.y1 < y + 1) continue;
    const [x, z] = pt2(e, o.s, seat + 0.6);
    if (inMass(Q, x, z)) { if (Q.y0 < top) return none; ceiling = Math.min(ceiling, Q.y0 - 0.05); clear = Math.min(clear, Q.y0 - top < 1.5 ? 0 : clear); continue; }
    if (Q.y0 > top + 0.5) continue;
    for (let t = 0.2; t <= 1.2; t += 0.25) {
      const [lx, lz] = pt2(e, a - t, seat + 0.4), [rx, rz] = pt2(e, b + t, seat + 0.4);
      if (inMass(Q, lx, lz)) lo = Math.max(lo, a - t + 0.25);
      if (inMass(Q, rx, rz)) hi = Math.min(hi, b + t - 0.25);
    }
  }
  switch (o.kind) {
    case 'canopy': ceiling = Math.min(ceiling, hoodOf(M, o).cy - 0.02); break;
    case 'awning': ceiling = Math.min(ceiling, top); break;
    case 'porch': {
      const G = sharedPorch(M, o), [pa, pb] = G?.span ?? porchSpan(o, r);
      ceiling = Math.min(ceiling, (G?.fit ?? porchFit(M, o, pa, pb)).ceiling - 0.25);
      lo = Math.max(lo, pa + 0.2); hi = Math.min(hi, pb - 0.2);
      break;
    }
    case 'portico': {
      const k = o.cols, hp = housePortico(o), avail = q.y1 - y;
      if (k?.arc) return none;
      const ch = k ? Math.max(k.h, o.h + 0.2) : hp ? hp.ch : avail < o.h + 1.6 ? o.h + 0.1 : Math.max(o.h + 0.5, Math.min(avail - 1.2, o.span > 9 ? 8 : o.h + 1.2));
      ceiling = Math.min(ceiling, y + ch - 0.05);
      lo = Math.max(lo, k ? k.at[0] : o.s - o.span / 2 + 0.1); hi = Math.min(hi, k ? k.at[k.at.length - 1] : o.s + o.span / 2 - 0.1);
      break;
    }
  }
  if (o.shade) ceiling = Math.min(ceiling, fitShade(M, o).y - 0.02);
  const board = boardOver(M, o);
  if (board !== undefined) ceiling = Math.min(ceiling, top + board);
  left = Math.min(left, a - lo); right = Math.min(right, hi - b);
  for (const k of busy) if (k.y1 > y + 0.3 && k.y0 < top - 0.15) {
    if (k.s0 >= o.s) right = Math.min(right, k.s0 - b); else if (k.s1 <= o.s) left = Math.min(left, a - k.s1); else left = right = 0;
  }
  const up = (hw: number) => {
    let u = ceiling - top;
    for (const k of busy) if (k.s0 < o.s + hw && k.s1 > o.s - hw && k.y1 > top) u = Math.min(u, k.y0 - top);
    return Math.max(0, u);
  };
  return { left: Math.max(0, left), right: Math.max(0, right), up, clear };
}

function colorOf(o: Door, leaf: Leaf, f: Facts) {
  if (f.color !== undefined) return f.color;
  const woody = (l: string) => l === 'wood' || l === 'glazed_wood';
  if (leaf === o.leaf || (woody(leaf) && woody(o.leaf)) || parseColor(o.src.doorColor) !== undefined) return o.color;
  return leaf === 'metal' ? 0x5d6266 : leaf === 'glass' ? 0x3a3d40 : o.wall.style.arch === 'house' ? o.wall.style.doorColor : 0x5a3c28;
}

function lay(M: Model, o: Door, f: Facts): Plan {
  const st = o.wall.style, y = o.ground + o.rise, head = y + o.h, a0 = o.s - o.w / 2, b0 = o.s + o.w / 2;
  const leaf = f.leaf ?? (o.leaf as Leaf), stock = stockLeaves(o.w);
  let n = f.leaves ?? stock, units = f.units ?? 1;
  if (f.leaves && (o.w / n < 0.5 || (!f.sides && o.w / n > (n === 1 ? 1.9 : 2.05)))) { n = stock; units = 1; }
  const P: Plan = { f, leaf, color: colorOf(o, leaf, f), n, units, own: false, a: a0, b: b0, y, top: head, A: a0, Z: b0, side: 0, spring: head, rise: 0, curved: false, jamb: false, bare: false, half: o.w / 2, peak: head };
  const hood = stockHood(o) ? underEaves(M, o, fitStoop(M, o)) : null;
  P.bare = stockHood(o) && !!(f.cover || (f.frame && f.frame !== 'lintel'));
  const outside = !!(f.sides || f.transom || f.frame || f.cover) && o.kind !== 'vestibule';
  const R = outside ? roomAround(M, o) : { left: 0, right: 0, up: () => 0, clear: 0 };
  const open = o.kind === 'flush' || o.kind === 'stoop', deep = o.kind === 'recess';
  const pw = deep ? recessFrame(M, o) : 0;
  let up = (hw: number) => R.up(hw);
  if (hood && !P.bare) { const u = up; up = (hw) => Math.min(u(hw), hood.gap); }
  const kind = f.frame && (open || deep || o.kind === 'porch' || o.kind === 'portico' || (o.kind === 'canopy' && f.frame !== 'arch' && f.frame !== 'classic')) ? f.frame : undefined;
  const home = st.arch === 'house';
  let fw = !kind || kind === 'lintel' ? 0 : deep ? pw : clamp((kind === 'frame' ? 0.24 : kind === 'arch' ? 0.3 : 0.32) * (home ? 0.75 : 1) * (f.heavy ? 1.35 : 1), 0.16, 0.5);
  const keep = fw || 0.12;
  const both = Math.min(R.left, R.right);

  if (f.sides && o.kind !== 'vestibule') {
    const k = f.sides, want = f.narrow ? 0.28 : 0.4;
    const least = f.leaves ? n * (n === 1 ? 0.8 : 0.68) : 0.85;
    const spare = (o.w - least) / k;
    const out = !open || o.ramp || o.wall.arc ? 0 : (k === 1 ? R.left : both) - keep;
    if (spare >= 0.25) {
      P.side = Math.min(spare, Math.max(want, f.leaves ? (o.w - n * 1.05) / k : want));
      if (!f.leaves) P.n = stockLeaves(o.w - P.side * k);
    } else if (out >= 0.25) P.side = Math.min(want, out);
    else { const core = f.leaves && n > 1 ? n * 0.62 : 0.72; if (o.w - core >= 0.18 * k - 1e-6) { P.side = Math.min(want, (o.w - core) / k); if (!f.leaves) P.n = stockLeaves(o.w - P.side * k); } }
    if (P.side) {
      if (spare >= 0.25 || out < 0.25) { P.a = a0 + P.side; if (k === 2) P.b = b0 - P.side; }
      else { P.A = a0 - P.side; if (k === 2) P.Z = b0 + P.side; P.jamb = true; }
    }
  }
  const W = P.Z - P.A, reach = Math.max(o.s - P.A, P.Z - o.s);
  const beside = Math.min(R.left - (a0 - P.A), R.right - (P.Z - b0));
  const stockW = o.kind === 'portico' ? (housePortico(o) ? 0.15 : 0.3) : 0.12, stockD = o.kind === 'portico' ? (housePortico(o) ? 0.12 : 0.25) : 0.2;
  if (kind && !deep && kind !== 'lintel') fw = Math.min(Math.max(fw, open ? 0 : stockW + 0.02), Math.max(beside, open ? 0.13 : stockW + 0.02));
  const lid = !kind ? 0.12 : kind === 'classic' ? (f.head ? 0.6 : 0.3) : kind === 'lintel' ? 0.22 : Math.max(0.18, fw);
  const free = deep ? 0 : up(reach + (fw || 0.1));

  const had = o.kind === 'arch' || o.kind === 'surround' || o.kind === 'vestibule' || (o.kind === 'store' && shopTransom(o) > 0) || (o.kind === 'canopy' && o.w > 2.5);
  if (f.transom && !had) {
    const curved = f.transom !== 'flat';
    const want = f.transom === 'fan' ? Math.min(W / 2, 1.2) : f.transom === 'seg' ? clamp(W * 0.25, 0.4, 0.8) : f.high ? 0.8 : 0.45;
    const least = curved ? Math.min(0.45, want) : 0.3;
    const inner = o.h - 2.05, over = open ? free - lid : 0;
    if (inner >= (curved ? least : f.high ? 0.6 : 0.35)) { P.rise = Math.min(want, inner); P.top = P.spring = head - P.rise; }
    else if (over >= least) { P.rise = Math.min(want, over); P.spring = head; P.jamb = true; }
    else if (inner >= 0.25) { P.rise = Math.min(want, inner); P.top = P.spring = head - P.rise; }
    P.curved = curved && P.rise >= 0.35;
  }
  let sunk = 0;
  if (kind && open && !o.wall.arc && (!P.rise || P.spring < head)) {
    const need = kind === 'classic' ? (f.head ? 0.7 : 0.3) : f.arch ? Math.min(W * 0.25, 0.6) + 0.2 : 0.2;
    const spare = P.top - y - 2.05;
    if (free < need && spare >= 0.12 && (free + spare >= Math.min(need, 0.45) || free < 0.12)) {
      sunk = Math.min(spare, need - free);
      P.top -= sunk; P.spring -= sunk;
    }
  }
  const crown = P.spring + P.rise;
  P.peak = sunk ? crown : Math.max(head, crown);
  P.half = reach;

  if (kind) {
    const surf = matterOf(o, f.matter, f.tint);
    const room = deep ? up(reach + fw) : Math.max(0, head + free - P.peak);
    const onTop = P.curved && (P.spring >= head || sunk > 0);
    let d = deep ? o.depth + 0.04 : kind === 'portal' ? 0.45 : kind === 'frame' || kind === 'lintel' ? 0.21 : 0.28;
    if (!open && !deep) d = stockD + 0.03;
    let arch = 0, pointed = false;
    if ((kind === 'arch' || kind === 'gothic') && f.arch) {
      const r = W / 2, want = f.arch === 'round' ? r : f.arch === 'seg' ? r * 0.45 : r * 1.3;
      if (onTop) arch = P.rise;
      else {
        arch = Math.min(want, room - fw - (deep ? pw : 0));
        pointed = f.arch === 'pointed' && arch > r;
        if (arch < Math.min(0.3, want)) arch = 0;
      }
    }
    const fits = deep || (open ? room >= 0.12 || !!o.wall.arc : room >= stockW + 0.02);
    if (fits && (fw >= 0.12 || kind === 'lintel') && !(kind === 'lintel' && !deep && room < 0.15) && !(kind === 'arch' && !arch && !deep && !open)) {
      const h = deep ? pw : clamp(f.head ? room - 0.3 : room, Math.max(f.head ? 0.22 : 0.13, open ? 0 : stockW + 0.02), kind === 'classic' ? (home ? 0.32 : 0.45) : kind === 'lintel' ? 0.28 : Math.max(0.18, fw));
      let ped = 0;
      if (kind === 'classic' && f.head) {
        const hw = reach + fw, want = Math.min(hw * (f.head === 'seg' ? 0.36 : 0.42), 1);
        ped = Math.min(want, (deep ? room - pw : room - h) - 0.03);
        if (ped < 0.22) ped = 0;
      }
      P.frame = { kind: kind === 'arch' && !arch ? 'frame' : kind, w: fw, d, surf, head: h, crown: ped, arch, pointed, lid: sunk ? crown : Math.max(head, crown), onTop };
      P.jamb = true;
      P.half = reach + (fw || 0.15);
      P.peak = deep ? head + pw + arch + ped : onTop && arch ? crown + fw : P.peak + (arch ? arch + fw : h) + ped;
    }
  }
  if (sunk && !P.frame) { P.top += sunk; P.spring += sunk; sunk = 0; P.peak = Math.max(head, P.spring + P.rise); }
  if (P.jamb && !P.frame) { P.half = reach + 0.12; P.peak = Math.max(head, crown) + 0.12; }

  if (f.cover && (open || deep) && !o.shade && R.clear >= 1.5) {
    const hw = Math.min(P.half + (f.cover === 'curved' ? 0.15 : 0.3), o.w / 2 + both), base = f.cover === 'curved' && P.frame?.arch ? P.peak - P.frame.arch * 0.6 : P.peak + 0.05, need = f.cover === 'flat' ? 0.2 : f.cover === 'curved' ? P.peak - base + 0.2 : 0.6;
    if (head + up(hw) - base >= need) {
      P.cover = { hw, y: base, d: Math.min(1.2, Math.max(0.8, deep ? o.depth + 0.5 : 1)), surf: matterOf(o, f.coverMatter ?? (f.cover === 'curved' ? f.matter : 'metal'), f.coverTint) };
      P.peak = base + need;
    }
  }
  P.own = leaf !== o.leaf || P.n !== stock || P.color !== o.color || P.side > 0 || P.rise > 0 || sunk > 0 || units > 1 || (!!f.face && f.face !== 'panel') || (!!f.lit && f.lit !== 'half') || (leaf === 'metal' && !!f.lit);
  return P;
}

const plans = new WeakMap<Door, Plan>();
export function planFor(M: Model, o: Door): Plan | undefined {
  const f = factsFor(M, o);
  if (!f || o.leaf === 'open' || o.leaf === 'overhead' || o.kind === 'garage') return undefined;
  let p = plans.get(o);
  if (!p) {
    if (!awningLayer(M)) return undefined;
    p = lay(M, o, f);
    p.around = aroundOf(M, o, p);
    plans.set(o, p);
  }
  return p;
}
