import { SURF } from '../mesh.ts';
import { deck, footing } from './fvl/porch-kit/base.ts';
import { joinery } from './fvl/porch-kit/finish.ts';
import { gable, hip } from './fvl/porch-kit/gable.ts';
import { turnOf, type Cornice, type Look } from './fvl/porch-kit/look.ts';
import { NO_TOP, wrap, type Pt } from './fvl/porch-kit/mesh.ts';
import { balustrade, bracket, column, newel, pier, spandrel, type Baluster, type Bracket, type Column } from './fvl/porch-kit/parts.ts';
import { gableRoof, hipRoof, vaultOn } from './mf-craft-entry2-canopy.ts';
import { L, MAT, R, T, boardsOf, clamp, coatOf, emit, fin, frameOf, groundAt, masonry, paint, roofFor, type Common, type EntryFrame, type Finish, type Host, type P2, type Pen, type Sides, type Surf } from './mf-craft-entry2-core.ts';
import { guardOn, wallOn } from './mf-craft-rails-guard.ts';
import { columnOn } from './mf-parts-entry.ts';

export type Post = Column | 'ionic' | 'steel' | 'round' | 'masonry';
export type Guard = Baluster | 'picket' | 'scroll' | 'bars' | 'bench' | 'none';
export type PorchRoof = 'hip' | 'gable' | 'vault' | 'shed' | 'flat' | 'none';

const LOOKS: Record<string, Look> = {
  classic: { column: 'tuscan', baluster: 'square', bracket: 'none', cornice: 'crown' },
  victorian: { column: 'turned', baluster: 'turned', bracket: 'scroll', cornice: 'crown', head: 'frieze' },
  craftsman: { column: 'tapered', baluster: 'slat', bracket: 'knee', cornice: 'eave' },
  foursquare: { column: 'boxed', baluster: 'square', bracket: 'none', cornice: 'crown' },
  plain: { column: 'plain', baluster: 'square', bracket: 'none', cornice: 'board' },
};
export type PorchStyle = 'classic' | 'victorian' | 'craftsman' | 'foursquare' | 'plain';

export interface PorchOpts extends Common {
  width?: number; span?: [number, number];
  depth?: number;
    height?: number;
  style?: PorchStyle;
  post?: Post;
    postW?: number;
    posts?: number | number[];
    bay?: number;
  pair?: boolean;
  postSurf?: Finish;
    piers?: number; pierSurf?: Finish;
  guard?: Guard; guardSurf?: Finish;
    sides?: Sides;
  bracket?: Bracket;
    head?: 'arch' | 'frieze' | 'none';
    beam?: number;
  cornice?: Cornice;
  roof?: PorchRoof; rise?: number; eave?: number; roofSurf?: Finish;
    gablet?: number;
    archRise?: number;
  floor?: Finish; ceiling?: Finish;
  skirt?: 'boards' | 'masonry' | 'none'; skirtSurf?: Finish;
    gap?: [number, number];
  ground?: number;
}

export interface PorchFit { s0: number; s1: number; floor: number; depth: number; beam: number; top: number; posts: number[]; line: number; gap: [number, number] }

export interface PorchPlan { fit: PorchFit; look: Look; post: Post; r: number; pier: number; guard: Guard; roof: PorchRoof; H: number; rise: number; eave: number; ground: number; wood: Surf; style: PorchStyle }

function styleOf(f: EntryFrame): PorchStyle {
  const s = (f.k.model.b.style ?? '').toLowerCase();
  if (/craft|bungalow|prairie/.test(s)) return 'craftsman';
  if (/queen|vict|italian|gothic|empire|eastlake/.test(s)) return 'victorian';
  if (/colonial|georgian|classic|federal/.test(s) || f.style.arch === 'georgian' || f.style.arch === 'classical') return 'classic';
  if (/foursquare/.test(s)) return 'foursquare';
  return f.style.arch === 'house' && (f.k.model.b.yearBuilt ?? 0) < 1950 ? 'foursquare' : 'plain';
}
const RADIUS: Record<Post, number> = { tuscan: 0.12, turned: 0.08, boxed: 0.11, chamfered: 0.08, tapered: 0.14, plain: 0.07, ionic: 0.16, steel: 0.05, round: 0.07, masonry: 0.2 };

export function planPorch(f: EntryFrame, a: number, b: number, floor: number, o: PorchOpts): PorchPlan {
  const style = o.style ?? styleOf(f), base = LOOKS[style];
  const look: Look = { ...base, bracket: o.bracket ?? base.bracket, cornice: o.cornice ?? base.cornice, pair: o.pair ?? false, head: o.head === 'none' ? undefined : o.head ?? base.head };
  const post = o.post ?? look.column, D = Math.max(0.6, o.depth ?? 2.2), clear = o.height ?? 2.6;
  const r = o.postW ? o.postW / 2 : Math.max(RADIUS[post], post === 'tuscan' || post === 'ionic' ? clear / 20 : 0);
  const pr = o.piers ?? (post === 'tapered' && !o.post ? 0.85 : 0), foot = pr ? Math.max(0.22, r + 0.08) : r;
  const inset = foot + 0.05 + (look.pair ? r * 1.5 : 0), line = D - foot - 0.05;
  const gap = o.gap ?? [(a + b) / 2 - 0.8, (a + b) / 2 + 0.8];
  let posts: number[];
  if (Array.isArray(o.posts)) posts = [...o.posts].sort((p, q) => p - q);
  else {
    const p = a + inset, q = b - inset, n = Math.max(2, o.posts ?? Math.ceil((q - p) / (o.bay ?? 3)) + 1);
    posts = Array.from({ length: n }, (_, i) => p + ((q - p) * i) / (n - 1));
    posts = posts.map((s, i) => (i && i < n - 1 && s > gap[0] - foot && s < gap[1] + foot ? (s < (gap[0] + gap[1]) / 2 ? gap[0] - foot : gap[1] + foot) : s)).filter((s, i, l) => !i || s - l[i - 1] > foot * 2.5);
  }
  const roof = o.roof ?? (b - a < 3.6 ? 'gable' : 'hip'), H = o.beam ?? clamp(r * 2.2, 0.2, 0.7);
  const rise = o.rise ?? (roof === 'gable' ? (b - a) * 0.25 : roof === 'vault' ? (b - a) * 0.24 : roof === 'flat' || roof === 'none' ? 0 : clamp(D * 0.35, 0.4, 1.1));
  const t = f.style.trim, wood = fin(o.surf, joinery(t) ? t : paint(t.s === SURF.dressed && f.style.trimGiven ? t.c : 0xe4e0d6));
  const y = floor + clear;
  return { fit: { s0: a, s1: b, floor, depth: D, beam: y, top: y + H + rise, posts, line, gap }, look, post, r, pier: pr, guard: o.guard ?? (floor - (o.ground ?? groundAt(f, (a + b) / 2, D)) > 0.45 ? look.baluster : 'none'),
    roof, H, rise, eave: o.eave ?? (look.cornice === 'eave' ? 0.3 : 0.2), ground: o.ground ?? groundAt(f, (a + b) / 2, D), wood, style };
}

const isKit = (p: Post): p is Column => p === 'tuscan' || p === 'turned' || p === 'boxed' || p === 'chamfered' || p === 'tapered' || p === 'plain';
const isBaluster = (k: Guard): k is Baluster => k === 'square' || k === 'turned' || k === 'slat' || k === 'banded' || k === 'wall';

function postOn(g: Pen, P: PorchPlan, s: number, y0: number, y1: number, surf: Surf) {
  const { r, post } = P, z = P.fit.line;
  if (isKit(post) && g.hi) { column(g.latheKit(surf).frame(s, z), post, y0, y1, r, g.close); g.m.style = 0; return; }
  g.use(surf);
  if (post === 'ionic' && g.hi) { columnOn(g, s, z, y0, y1, r, 'ionic'); return; }
  if (post === 'round' || post === 'tuscan' || post === 'ionic' || post === 'turned') {
    if (g.lod > 1) { g.front(s - r, s + r, y0, y1, z + r); return; }
    g.lathe(s, z, [[r, y0], [r * (post === 'round' ? 1 : 0.88), y1]], 12); return;
  }
  if (g.lod > 1) { g.front(s - r, s + r, y0, y1, z + r); return; }
  g.solidBox(s - r, s + r, y0, y1, z - r, z + r, 3);
}

type Seg = [number, number, number, number, boolean];
function guards(P: PorchPlan, o: PorchOpts): Seg[] {
  const { posts, line, gap } = P.fit, out: Seg[] = [], k = (P.pier ? Math.max(0.22, P.r + 0.08) : P.r) + (P.look.pair ? P.r * 1.5 : 0) - 0.01, sides = o.sides ?? 'both';
  if (P.guard === 'none' || posts.length < 2) return out;
  const first = posts[0], last = posts[posts.length - 1];
  if (sides === 'both' || sides === 'left') out.push([first, 0, first, line - k, false]);
  if (sides === 'both' || sides === 'right') out.push([last, 0, last, line - k, false]);
  if (P.guard === 'bench') return out;
  for (let i = 0; i < posts.length - 1; i++) {
    const p = posts[i] + k, q = posts[i + 1] - k;
    if (q <= gap[0] || p >= gap[1]) { if (q - p > 0.15) out.push([p, line, q, line, false]); continue; }
    if (gap[0] - p > 0.3) out.push([p, line, gap[0] - 0.06, line, true]);
    if (q - gap[1] > 0.3) out.push([q, line, gap[1] + 0.06, line, true]);
  }
  return out;
}

export function porchOn(g: Pen, f: EntryFrame, P: PorchPlan, o: PorchOpts) {
  const { s0: a, s1: b, floor: y, depth: D, beam: cy, posts, line } = P.fit, { look, r, wood, ground } = P;
  const postS = fin(o.postSurf, P.post === 'steel' || P.post === 'round' ? MAT.iron : P.post === 'masonry' ? (masonry(f.style.wall) ? f.style.wall : MAT.stone) : wood);
  const coat = coatOf(wood), kitFloor = footing(look, turnOf(f.k.model), f.style.plinth, y - ground);
  const deckS = fin(o.floor, kitFloor.floor.f), plinth = fin(o.skirtSurf, masonry(f.style.plinth) ? f.style.plinth : masonry(f.style.wall) ? f.style.wall : MAT.concrete);
  const skirt = o.skirt ?? (masonry(plinth) && masonry(f.style.wall) ? 'masonry' : kitFloor.skirt);
  const roofed = P.roof !== 'none';
  if (roofed && g.hi) g.dim = (_s, h, z) => 1 - 0.35 * (1 - clamp(z / D, 0, 1)) - 0.12 * Math.max(0, 1 - (cy - h) / 0.6);

  if (skirt !== 'none') {
    if (g.hi && joinery(deckS)) deck(g.latheKit(), a, b, D, ground, y, plinth, skirt, coat, boardsOf(deckS), g.close);
    else {
      g.use(deckS).flat(a, b, y, 0, D, 1, 0.75, 1);
      g.use(plinth).block(a, b, ground - 1, y, 0, D, 0, 1, L | R, 0.85);
    }
    g.m.style = g.m.bay = 0;
  }

  if (roofed) {
    const pierS = fin(o.pierSurf, plinth), pr = Math.max(0.22, r + 0.08);
    for (const s of posts) {
      if (P.pier) {
        if (g.hi) pier(g.latheKit().frame(s, line), y, y + P.pier, pr, pierS);
        else if (g.lod < 2) g.use(pierS).solidBox(s - pr, s + pr, y, y + P.pier, line - pr, line + pr, 1);
      }
      for (const d of look.pair ? [-1.5 * r, 1.5 * r] : [0]) postOn(g, P, s + d, y + P.pier, cy, postS);
    }
    if (g.hi && posts.length > 1) {
      const neck = (look.pair ? r * 2.4 : r) - 0.005, room = cy - y;
      for (let i = 0; i < posts.length - 1; i++) {
        const p = posts[i] + neck, len = posts[i + 1] - neck - p;
        if (len < 0.8) continue;
        if (look.head && room > 2.3) spandrel(g.latheKit(wood).frame(p, line), look.head, len, cy, look.head === 'arch' ? clamp(len * 0.16, 0.18, Math.max(0.18, Math.min(0.4, room - 2.1))) : 0.22, g.close);
        else if (look.bracket !== 'none' && len > 1.2) for (const [x, d] of [[p, 1], [p + len, -1]]) bracket(g.latheKit(wood).frame(x, line, d, 0), look.bracket, cy, clamp(room - 2, 0.3, 0.5), g.close);
      }
      g.m.style = 0;
    }
    roofOn(g, f, P, o);
  }
  g.dim = null;

  if (g.lod > 1) return;
  const gs = fin(o.guardSurf, isBaluster(P.guard) || P.guard === 'bench' ? wood : MAT.iron);
  for (const [p, u, q, v, free] of guards(P, o)) {
    const len = Math.hypot(q - p, v - u), ds = (q - p) / len, dz = (v - u) / len;
    if (len < 0.15) continue;
    if (P.guard === 'bench') { bench(g, p, u, v, p < (a + b) / 2 ? 1 : -1, y, gs); continue; }
    if (isBaluster(P.guard)) {
      if (g.hi) {
        const K = g.latheKit(gs).frame(p, u, ds, dz);
        balustrade(K, P.guard, len, y, g.close, plinth);
        if (free && P.guard !== 'wall') newel(g.latheKit(gs).frame(q, v), isKit(P.post) ? P.post : 'plain', y, g.close);
        g.m.style = 0;
      } else if (P.guard === 'wall') g.use(plinth).bar([p, y + 0.4, u], [q, y + 0.4, v], 0.18, 0.8);
      else { g.use(gs).bar([p, y + 0.9, u], [q, y + 0.9, v], 0.09); g.bar([p, y + 0.14, u], [q, y + 0.14, v], 0.06); }
    } else if (P.guard !== 'none') guardOn(g.metal(), [[p, y, u], [q, y, v]], { kind: P.guard, surf: gs, h: 0.95, ends: free ? 'post' : 'butt' });
  }
}

function bench(g: Pen, s: number, u: number, v: number, k: number, y: number, surf: Surf) {
  const w = 0.34, h = y + 0.46, p = Math.min(s, s + k * w), q = Math.max(s, s + k * w);
  g.wood(surf, 3).solidBox(p, q, h - 0.045, h, u, v + 0.04, 0, 1, 0.008);
  g.bar([s, y + 0.92, u], [s, y + 0.92, v + 0.08], 0.05, 0.06);
  const n = g.close ? 8 : 4, end: P2[] = [[s, y], [s + k * 0.07, y]];
  for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI / 2; end.push([s + k * (w - 0.01 - (w - 0.08) * Math.cos(t)), y + 0.02 + 0.33 * Math.sin(t)]); }
  end.push([s + k * (w - 0.01), h - 0.045], [s, h - 0.045]);
  g.use(surf);
  for (const z of [u + 0.05, v - 0.08]) g.slab(end, z, z + 0.05, true);
}

function roofOn(g: Pen, f: EntryFrame, P: PorchPlan, o: PorchOpts) {
  const { s0: a, s1: b, depth: D, beam: cy, line, posts } = P.fit, { H, rise, eave: e, wood, look, r } = P;
  const roof = fin(o.roofSurf, roofFor(f)), ceil = fin(o.ceiling, wood), top = cy + H;
  const lid = (p: number, q: number, d: number, h: number) => (joinery(ceil) ? g.boards(ceil, 3) : g.use(ceil)).soffit(p, q, h, 0, d, 0.65, 0.9);
  if (P.roof === 'vault') {
    const half = posts.length > 1 ? (posts[posts.length - 1] - posts[0]) / 2 - r * 2.6 : (b - a) / 2 - 0.2;
    vaultOn(g, a - e * 0.6, b + e * 0.6, D + e * 0.5, cy, H, rise, e * 0.5, half, Math.min(o.archRise ?? Math.min(half, (H + rise) * 0.55), H + rise * 0.7), roof, wood, ceil);
    return;
  }
  if (!g.hi) {
    g.use(wood).block(a - e, b + e, cy, top, 0, D + e, 0, 1, L | R | (P.roof === 'flat' ? T : 0), 0.85);
    lid(a - e, b + e, D + e, cy);
  } else {
    const K = g.latheKit(wood), at = (x: number, t: number, k = 1): Pt => [x, cy + t * H, k];
    const sec: Pt[] = look.cornice === 'crown' ? [at(0.02, 0, 0.95), at(0.02, 0.5, 0.7), at(e * 0.4, 0.62, 0.85), at(e, 0.78, 0.95), at(e, 1)]
      : look.cornice === 'eave' ? [at(0.02, 0, 0.95), at(0.02, 0.5, 0.55), at(e, 0.55, 0.8), at(e, 1)] : [at(0.02, 0, 0.95), at(0.02, 0.6, 0.7), at(e, 0.62, 0.95), at(e, 1)];
    wrap(K, a, b, D, sec);
    const k = Math.min(0.2, r * 1.2), p = a + k * 2, q = b - k * 2, z = line - k, up = cy + Math.min(0.12, H * 0.5);
    K.quad([a - 0.02, cy, z, b + 0.02, cy, z, b + 0.02, cy, D + 0.02, a - 0.02, cy, D + 0.02], 0, -1, 0, 0.9);
    K.quad([a - 0.02, cy, 0, p, cy, 0, p, cy, z, a - 0.02, cy, z], 0, -1, 0, 0.8, 0.9); K.quad([q, cy, 0, b + 0.02, cy, 0, b + 0.02, cy, z, q, cy, z], 0, -1, 0, 0.8, 0.9);
    K.quad([p, cy, z, q, cy, z, q, up, z, p, up, z], 0, 0, -1, 0.8, 0.65);
    K.quad([p, cy, 0, p, cy, z, p, up, z, p, up, 0], 1, 0, 0, 0.75); K.quad([q, cy, 0, q, cy, z, q, up, z, q, up, 0], -1, 0, 0, 0.75);
    if (look.cornice === 'eave' && g.close) {
      const n = Math.max(1, Math.round((b - a) / 0.6));
      for (let i = 0; i <= n; i++) { const s = a + 0.1 + ((b - a - 0.2) * i) / n; K.box(s - 0.03, s + 0.03, cy + H * 0.15, cy + H * 0.53, D + 0.02, D + e - 0.03, NO_TOP, 0.75, 0.6); }
    }
    g.m.style = 0;
    lid(p, q, z, up);
  }
  const coat = coatOf(wood);
  switch (P.roof) {
    case 'hip':
      if (g.hi) hip(g.latheKit(), a, b, D, e + 0.03, top, rise, roof); else hipRoof(g, a - e, b + e, D + e, top, rise, roof);
      if (o.gablet && g.lod < 2) {
        const c = (P.fit.gap[0] + P.fit.gap[1]) / 2, w = o.gablet / 2;
        gable(g.latheKit(), { a: c - w, b: c + w, y: top, d: D + e - 0.1, h: Math.max(rise, w * 0.6), roof }, look.cornice, coat, f.style.wall, g.close);
      }
      break;
    case 'gable':
      if (g.lod < 2) gable(g.latheKit(), { a: a - e + 0.06, b: b + e - 0.06, y: top, d: D + e - 0.12, h: rise, roof }, look.cornice, coat, f.style.wall, g.close);
      else { gableRoof(g, a - e, b + e, D + e, top, rise, roof, wood); g.use(wood).face([[a - e, top, D + e], [b + e, top, D + e], [(a + b) / 2, top + rise, D + e]], [0, 0, 1]); }
      break;
    case 'shed':
      g.cover(roof, [[a - e - 0.03, top, D + e + 0.03], [b + e + 0.03, top, D + e + 0.03], [b + e + 0.03, top + rise, 0], [a - e - 0.03, top + rise, 0]]);
      g.use(wood);
      for (const [x, d] of [[a - e, -1], [b + e, 1]]) g.face([[x, top, 0], [x, top, D + e], [x, top + rise, 0]], [d, 0, 0]);
      break;
    case 'flat': if (g.hi) g.use(f.style.deck.s === SURF.membrane ? f.style.deck : wood).flat(a - e, b + e, top, 0, D + e); break;
    case 'none': break;
    default: { const never: never = P.roof; return never; }
  }
  g.m.style = g.m.bay = 0;
}

export function porchSolid(g: Pen, P: PorchPlan, o: PorchOpts) {
  const { s0: a, s1: b, floor: y, depth: D, beam: cy, posts, line } = P.fit;
  if (o.skirt !== 'none') g.solid(a, b, P.ground - 0.6, y, 0, D);
  if (P.roof !== 'none') {
    const k = P.pier ? Math.max(0.22, P.r + 0.08) : P.r + (P.look.pair ? P.r * 1.5 : 0);
    for (const s of posts) g.solid(s - k, s + k, y, cy, line - k, line + k);
  }
  for (const [p, u, q, v] of guards(P, o)) {
    if (P.guard === 'bench') { const w = p < (a + b) / 2 ? 0.36 : -0.36; g.solid(Math.min(p, p + w), Math.max(p, p + w), y, y + 0.9, u, v); }
    else wallOn(g.metal(), [[p, y, u], [q, y, v]], 0.95);
  }
}

export function entryPorch(h: Host, s0: number, s1: number, floor: number, o: PorchOpts = {}): PorchFit {
  const f = frameOf(h), P = planPorch(f, s0, s1, floor, o);
  emit(f, o, (g) => porchOn(g, f, P, o), (g) => porchSolid(g, P, o));
  return P.fit;
}
