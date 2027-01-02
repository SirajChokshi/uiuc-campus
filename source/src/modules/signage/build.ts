import { drawBed } from './terrainfix/props/bed.ts';
import { archOf, exactBaysOf, posterRects, type ExactPoster } from './storefronts/exact-bays.ts';
import { archAwning, capital as stoneCapital, exactLeaf, exactPoster, transomFace, transomPanel } from './storefronts/exact-bays-dress.ts';
import { paintRoom, urbanaViews, type RoomFace } from './storefronts/exact-bays-room.ts';
import { artApart } from './storefronts/art.ts';
import { nthDoor } from './storefronts/pick-door.ts';
import { vergeOf } from './terrainfix/props/live.ts';
import type { Walkways } from '../world/api.ts';
import { yawFromDir } from '../../core/geo.ts';
import type { V3 } from '../../core/physics.ts';
import { solidOf } from './ncol1/seating.ts';
import type { Cover, Shade, Survey } from './api.ts';
import { normalize } from './brands.ts';
import { bays, bladeU, type Controls } from './controls.ts';
import { AWNING_TYPE, boxesOf, depthOf, EXTRAS, heightOf, held, limits, modules, railRun, slotOf, strung, widthOf, type Face, type Fixture, type Fixtures, type FixtureType, type Pin, type Spot } from './fixtures.ts';
import { garden } from './garden.ts';
import { dressQuality } from './storefronts/quality-front.ts';
import { darkTowerColumns, darkTowerEntry, darkTowerEntryOf, takesLeftPier } from './storefronts/dark-tower-front.ts';
import { boardFace, fitBoard, fitPost } from './kit/board.ts';
import { surveyedDoor } from './kit/authored.ts';
import { keepMountSize, rebuilt, roomsBehind } from './kit/rebuilt.ts';
import { carriedDepth } from './kit/carried.ts';
import { clearOfCorner, showcase } from './kit/showcase.ts';
import { onSurface, ownsLamps, spillOf } from './kit/sign-light.ts';
import { across, chosenFor, fitAwning } from './kit/awning.ts';
import { namedAbove } from './kit/green-added.ts';
import { faceOf, glassOf, heightIn, paneAt, KitPlacer, noSpend, type Placed, type Surface } from './kit/place.ts';
import { doorstep, layMat } from './kit/threshold.ts';
import { lookOf, STRIPE, materialWords, sliceX, sliceY, type PartType, fitKit } from './kit/spec.ts';
import type { Carrier, Extra, Frontage } from './layout.ts';
import { NEAR_ONLY } from './near-only.ts';
import { Builder, col, cross, fan, Frame, norm, Soup, SURF, type P3, type Paint } from './mesh.ts';
import { Atlas, glassBacked, drawBare, drawBlade, drawChalk, drawFascia, drawGlassName, drawNeon, drawNumber, drawPoster, drawStrip, drawValance, drawVinyl, fasciaBleed, shortName, signAspect, tallLetters, type Tile } from './paint.ts';
import { loneSign } from './seat.ts';
import { paneRoom } from './exterior/shopproc-code.ts';
import { ROOM, sceneCell } from './scenes.ts';
import { bodyOf, INTO, leafOf, outline, type Span } from './solid.ts';
import { measuredFront } from './storefronts/measured-front.ts';
import { anchoredPane } from './storefronts/pane.ts';
import { greenWestAwnings, greenWestDress, greenWestGlazing, greenWestSign } from './storefronts/acc-green-west.ts';
import { FOOD, overridden, shopHeight, type Style } from './style.ts';
import { furnishForecourt } from './storefronts/dandy-hound.ts';
import { hangPanel } from './storefronts/village-roots.ts';
import { TRUCK, type Obstacle } from './trucks.ts';
import { parseColor, clamp, contrast, lerp, linear, luma, mixHex, mulberry, pick, range, readableOn, rgb, shade, type Rng, type RGB } from './util.ts';

const echoesName = (f: Frontage, st: Style) => { const t = normalize(st.text); return t.length >= 3 && [f.style.text, f.business.name ?? '', f.business.brand ?? ''].some((n) => normalize(n).includes(t)); };
const JOIN = 0.3;

export interface Collider { c: V3; s: V3; yaw: number; owner: number; id: string;   step?: true }
export interface Lamp { at: V3; color: string; intensity: number; range: number; owner: number;   authored?: boolean;   model?: object }

export interface BuildOpts {
  lod: number; density: number; ground: (x: number, z: number) => number; detail: number; obstacles: (f: Frontage) => Obstacle[];
  doorway?: (dL: number, dR: number, whole: Placed | undefined) => void;
  walkways?: Walkways;
  lawn?: (x: number, z: number) => boolean;
  paved?: number[];
  fixtures?: { list: Fixtures; cost: (f: Fixture, lod: number) => number };
  survey?: (f: Frontage, s: Survey) => void;
}
const FITTED = new Set(['awning', 'fascia', 'blade_sign', 'barber_pole', 'wall_lamp']);
export const propRadius = (kind: string, r?: number) => (/tree/.test(kind) ? 1.1 : /shelter|^stop$/.test(kind) ? 2.4 : /drinking/.test(kind) ? 0.7 : /fountain|statue/.test(kind) ? Math.min(r ?? 2.5, 8) : /bench|rack|planter|picnic|cabinet/.test(kind) ? 1.2 : Math.min(r ?? 0.45, 2.5) + 0.15);

const GLASS = 0.27, FRONT = 0.45;
 
const ROOM_BACK = 0.09, ROOM_FRONT = 0.25;

export const liveRadius = (kind: string, measured?: number) => (measured !== undefined && Number.isFinite(measured) && measured > 0 ? Math.max(Math.min(measured, 30) + 0.2, /tree/.test(kind) ? 1.1 : 0.5) : propRadius(kind));

const shopTop = (f: Frontage, c: Controls) => (c.bandless && !overridden(f.business, 'detail.h') ? Math.min(shopHeight(f), 3.5) : shopHeight(f));

const tallH = (st: Style, most: number, each = 0.36) => clamp(tallLetters(st).length * each, 1.5, st.stack ? Math.max(most, 7) : most);
const tallW = (st: Style, w = 0.55) => w * (st.stack?.cols ? 0.35 + 0.65 * st.stack.cols : 1);
const bladeSize = (st: Style, c: Controls, own: boolean): [('round' | 'rect' | 'tall'), number, number] => {
  const shape = st.blade === 'none' ? 'rect' : st.blade;
  const h = (own && c.h) || (shape === 'tall' ? tallH(st, 3.6, 0.4) : shape === 'round' ? 0.72 : 0.62);
  return [shape, (own && shape !== 'round' && c.w) || (shape === 'tall' ? tallW(st, own ? clamp(h / (tallLetters(st).length + 2) * 1.3, 0.55, 1.4) : 0.55) : shape === 'round' ? h : 0.95), h];
};

function fitCarried(k: Carrier, st: Style, c: Controls) {
  const a = signAspect(st), band = k.hi - k.lo;
  if (c.top && k.edge) {
    const [w, h] = c.w && c.h ? [Math.min(c.w, k.len), c.h] : sizeFor(st, c, clamp(a * 0.8, 1, Math.max(1, k.len - 0.2)), 0.8, k.len);
    return { mid: clamp(k.mid, w / 2, Math.max(w / 2, k.len - w / 2)), y: c.y !== undefined && k.y !== undefined ? k.y : k.hi, w, h };
  }
  const h0 = k.edge ? clamp(band - 0.1, 0.6, 1.3) : st.vertical === 'stacked' ? clamp(st.text.length * 0.5, 2, 6) : st.vertical ? 4 : st.mark ? 2.5 : clamp(0.8 + ((k.y ?? k.ground) - k.ground) * 0.04, 0.8, 2.4);
  const w0 = clamp(a * h0 * 1.05, st.vertical || st.mark ? 0.4 : Math.min(1.8, k.len), Math.max(0.6, Math.min(k.len - 0.2, 14)));
  const [w, h] = c.edge ? [Math.min(c.w ?? k.len, k.len), c.h ?? band] : sizeFor(st, c, w0, h0, Math.max(k.len, c.w ?? 0, 0.5));
  const mid = clamp(k.mid, w / 2, Math.max(w / 2, k.len - w / 2));
  let y = k.y ?? (k.edge ? (h <= band ? (k.lo + k.hi - h) / 2 : k.hi - h) : k.ground + 2.8);
  if (!k.edge && c.y === undefined && k.hi - h > k.ground) y = Math.min(y, k.hi - h - 0.1);
  return { mid, y, w, h };
}

function sizeFor(st: Style, c: Controls, w: number, h: number, maxW = Infinity): [number, number] {
  const a = signAspect(st);
  if (c.w && c.h) return [Math.min(c.w, maxW), c.h];
  if (c.w) { w = Math.min(c.w, maxW); return [w, st.vertical || st.mark ? w / a : clamp(w / a, 0.3, Math.max(h, 1.2))]; }
  h = c.h ?? h;
  return [Math.min(maxW, c.h ? Math.max(0.5, a * h * 1.05) : w), h];
}

const isShop = (f: Frontage) => f.mode === 'full' || f.mode === 'office';
const wallBlade = (f: Frontage) => f.mode === 'wall' && f.style.blade !== 'none' && (f.ctl?.mount === 'blade' || !!f.style.bladeSet);

export function coverOf(f: Frontage, list?: Fixtures, seated = true): Cover[] {
  const out: Cover[] = [], c = f.ctl ?? {};
  if (!f.building || f.mode === 'directory' || f.mode === 'kiosk') return out;
  const put = (l: Pick<Frontage, 'ox' | 'oz' | 'tx' | 'tz' | 'nx' | 'nz'>, u: number, width: number, bottom: number, top: number, text = f.style.text, d = 0) =>
    out.push({ text, center: [l.ox + l.tx * u + l.nx * d, l.oz + l.tz * u + l.nz * d], yaw: yawFromDir(l.nx, l.nz), width, bottom, top });
  const carried = (k: Carrier, st: Style, k0: Controls) => {
    const q = fitCarried(k, st, k0), box = k === f.carrier ? pins.find((p) => !p.at && p.fx.slots.includes('fascia')) : undefined;
    if (box) { const u = clearOfCorner(f, k, box.fx, q.mid, H && q.y < f.y + H - 0.1 ? FRONT : 0); if (u !== q.mid) { q.mid = u; q.w = Math.max(q.w, widthOf(box.fx)); } }
    put(k, q.mid, k0.mount === 'blade' ? 0.6 : q.w, q.y, q.y + q.h, st.text);
  };
  const pins = (list?.pins.get(f) ?? []).filter((p) => p.fx.wall && (p.fx.slots.includes('fascia') || p.fx.slots.includes('blade_sign')));
  const H = isShop(f) ? shopTop(f, c) : 0;
  for (const p of pins) {
    const dx = (p.at?.[0] ?? f.ox + f.tx * f.width / 2) - f.ox, dz = (p.at?.[1] ?? f.oz + f.tz * f.width / 2) - f.oz, h = heightOf(p.fx);
    const k = p.fx.kit;
    if (k?.type === 'storefront') {
      const v = f.y + (p.lift ?? 0), fitted = !!H && !!k.fit && !!fitKit(k, f.width, H, true);
      put(f, dx * f.tx + dz * f.tz, fitted ? f.width : k.w, v + (fitted ? 0 : Math.min(0, p.fx.min[1])), v + (fitted ? H : Math.max(k.h, h)));
      continue;
    }
    const v = p.y ?? (H ? Math.max(2.3, H - Math.max(h, 1.1)) : (f.carrier?.y ?? f.y + 2.6) - f.y) + (p.lift ?? 0);
    put(f, dx * f.tx + dz * f.tz, Math.max(0.6, widthOf(p.fx)), f.y + v + Math.min(0, p.fx.min[1]), f.y + v + h);
  }
  const hidden = c.mount === 'hidden';
  const model = H ? list?.pins.get(f)?.find((p) => p.fx.kit?.type === 'storefront' && !p.fx.kit.fit) : undefined;
  if (model && (model.lift ?? 0) + model.fx.kit!.h > H + 0.15) put(f, model.at ? (model.at[0] - f.ox) * f.tx + (model.at[1] - f.oz) * f.tz : f.width / 2, model.fx.kit!.w, f.y + H, f.y + (model.lift ?? 0) + model.fx.kit!.h);
  if (H) {
    put(f, f.width / 2, f.width, f.y, f.y + H + (f.style.sign === 'marquee' || c.mount === 'canopy' ? 0.9 : 0.1), hidden ? '' : f.style.text);
    if (list?.pins.get(f)?.some((p) => p.fx.kit?.type === 'storefront')) out[out.length - 1].modelled = true;
    const shade = f.building.canopies?.length ? shadeOf(f, list) : undefined;
    if (shade) out[out.length - 1].shade = shade;
    const tall = f.style.blade === 'tall' && !hidden && f.top > H + 1;
    if (tall || (c.mount === 'blade' && c.h)) { const v = f.y + (c.mount === 'blade' && c.y !== undefined ? c.y : H - 1); put(f, bladeU(c.bladeAt ?? (f.bladeLeft ? 'left' : 'right'), f.width, 0.25), 0.6, v, v + ((c.mount === 'blade' && c.h) || tallH(f.style, 3.2))); }
  } else if (!hidden && !f.post && !f.carrier && c.mount !== 'blade') {
    const upper = f.lowY === f.y && f.y - (f.building.baseY ?? f.y) > 2.5, h = c.h ?? 0.8, w = c.w ?? Math.min(f.width, 4), s = pins.length || !seated ? undefined : f.seat;
    const v = f.y + (upper ? clamp(f.top - h - 0.3, 0, 1.7) : clamp(f.top - h - 0.3, 0.8, FOOD.has(f.style.kind) || f.style.kind === 'housing' ? 2.6 : 1.5));
    if (s) put(f, f.width / 2 + s.du, s.w, s.y, s.y + s.h); else put(f, f.width / 2, w, v, v + h);
  }
  if (!hidden && wallBlade(f) && !(f.carrier && c.mount === 'blade')) { const [, , h] = bladeSize(f.style, c, c.mount === 'blade'), v = f.y + (c.mount === 'blade' ? c.y ?? 2.6 : 2.6); put(f, c.bladeAt !== undefined ? bladeU(c.bladeAt, f.width, 0.15) : f.width / 2, 0.6, v, v + h); }
  if (f.carrier && !hidden) carried(f.carrier, f.style, c);
  if (f.post && (!H || c.mount)) put(f, f.post[0], 3, f.y, f.y, f.style.text, f.post[1]);
  for (const x of f.extras ?? []) {
    const n = out.length;
    if (x.carrier) carried(x.carrier, x.style, x.ctl);
    else if (x.ctl.mount === 'blade') { const v = f.y + (x.ctl.y ?? Math.max(2.6, H)); put(f, x.u ?? 0, 0.6, v, v + bladeSize(x.style, x.ctl, true)[2], x.style.text); }
    else if (x.ctl.mount === 'window') put(f, x.u ?? f.width / 2, 0.1, f.y, f.y, x.style.text);
    if (out[n] && x.style.sub) out[n].also = x.style.sub;
  }
  if (f.style.sub && f.ctl?.mount !== 'hidden') { const k = out.find((o) => o.text === f.style.text); if (k) k.also = f.style.sub; }
  const st = f.style, hangs = st.blade !== 'none' && (H ? st.bladeSet || c.mount === 'blade' || (f.clear > 1.5 && f.width >= 3.2 && !f.carrier) : wallBlade(f));
  const beside = [hangs ? st.bladeText?.trim() : '', H && st.awning !== 'none' && st.cloth?.each ? st.cloth.style?.text : ''].filter((t): t is string => !!t && t !== st.text);
  const host = !hidden && beside.length ? out.find((o) => o.text === st.text) : undefined;
  if (host) host.beside = beside;
  return out;
}

function shadeOf(f: Frontage, list?: Fixtures): Shade | undefined {
  const cb = new ChunkBuild({ lod: 1, density: 20, ground: () => f.y, detail: 0, obstacles: () => [], fixtures: list && { list, cost: (x) => (x.oneOff ? 1 : 0) } });
  const hung = cb.add(f, 0).shade;
  if (!hung.length) return;
  let a = Math.min(...hung.map((q) => q[0])), b = Math.max(...hung.map((q) => q[1]));
  if (hung.reduce((n, q) => n + q[1] - q[0], 0) > f.width / 2) { a = Math.min(a, 0); b = Math.max(b, f.width); }
  const u = (a + b) / 2;
  return { center: [f.ox + f.tx * u, f.oz + f.tz * u], width: b - a, y: f.y + hung[0][3] };
}

const METAL_DARK: Paint = { c: '#232528', rough: 0.45, metal: 0.5, surf: SURF.metal };
const STEEL: Paint = { c: '#a4a8ac', rough: 0.35, metal: 0.8, surf: SURF.metal };
const CONCRETE: Paint = { c: '#8f8b84', rough: 0.9, surf: SURF.plain };
const WOOD = (c = '#7a5636'): Paint => ({ c, rough: 0.75, surf: SURF.wood });
const painted = (c: string, rough = 0.5): Paint => ({ c, rough, surf: SURF.plain, metal: 0.1 });
const fabric = (c: string, glow = 0): Paint => ({ c: shade(c, -0.08), rough: 0.95, surf: SURF.fabric, glow });
const hexOf = (p: Paint) => (typeof p.c === 'string' ? p.c : '#555555');

const SIGN_GLOW: Record<Style['sign'], [number, number, number]> = { channel: [1.7, 0.12, 0.08], lightbox: [1.3, 0.1, 0.6], painted: [0.8, 0, 0.35], neon: [2.4, 0.7, 0.3], halo: [1.5, 0.05, 0.1], letters: [0.9, 0, 0.4], marquee: [1.4, 0.08, 0.6] };

function glowOf(st: Style, kind = st.sign): [number, number, number] {
  const G = SIGN_GLOW[kind], bright = luma(kind === 'marquee' ? fasciaBleed(st) : st.bg), ink = kind === 'marquee' && fasciaBleed(st) === '#ece2c8' ? 0.01 : luma(st.fg);
  if (ink < bright) return [clamp(0.34 / Math.max(bright, 0.1), 0.36, kind === 'lightbox' || kind === 'marquee' ? 1.1 : 0.9) * (kind === 'lightbox' || kind === 'marquee' ? 1.3 : 1), Math.min(G[1], 0.1), 2];
  return [G[0] * lerp(1.5, 0.7, clamp((ink - 0.1) / 0.7, 0, 1)), G[1], G[2] * lerp(1.5, 0.45, clamp(bright / 0.7, 0, 1))];
}

const NIGHT: Partial<Record<Style['scene'], number>> = { shelves: 0.6, market: 0.75, boba: 0.6, fastfood: 0.65, griddle: 0.75, counter: 0.8, salon: 0.6, office: 0.62, lobby: 0.75, bakery: 0.65, laundry: 0.6, apparel: 0.65, flowers: 0.65, tech: 0.75, goods: 0.85, bar: 1.7, barber: 1.4, asian: 1.25, grill: 1.2, pizzeria: 1.1 };

const saturation = (c: string) => { const v = rgb(c); return (Math.max(...v) - Math.min(...v)) / 255; };
function masonry(material: string, color: string): Paint {
  if (/brick|masonry/.test(material)) return { c: color, rough: 0.9, surf: /paint/.test(material) ? SURF.plain : SURF.brick };
  if (/tile|terra/.test(material)) return { c: color, rough: 0.3, surf: SURF.tile };
  if (/stone|limestone|granite|block/.test(material) && !/paint/.test(material)) return { c: color, rough: 0.85, surf: SURF.stone };
  if (/concrete/.test(material)) return { c: color, rough: 0.9, surf: SURF.plain };
  if (/wood|siding/.test(material)) return WOOD(color);
  if (/metal|panel|steel|alum|cement/.test(material)) return { c: color, rough: 0.45, metal: 0.4, surf: SURF.panel };
  return { c: color, rough: 0.8, surf: SURF.plain };
}
function hostCladding(f: Frontage, material: string, color: string | undefined): Paint | undefined {
  const st = f.style, b = f.building;
  if (!b || st.wall || st.observed || st.chain || (f.detail.kind ?? f.business.storefront) !== 'whole_building' || (b.levels ?? 1) > 2 || !material || /glass|curtain/.test(material)) return;
  const c = parseColor(color) ?? FACADE[material];
  return c ? masonry(/corrugated/.test(material) ? 'metal' : material, c) : undefined;
}
const FACADE: Record<string, string> = { brick_red: '#8a4e3c', brick_brown: '#6e5040', brick_tan: '#b39a78', limestone: '#c4b89e', sandstone: '#b09a78', granite: '#7d7b78', concrete: '#a29e96', stucco: '#cfc6b4', metal_panel: '#6a6d70', siding: '#a8a090' };

export class ChunkBuild {
  b = new Builder();
  win = new Soup({ cell: 4, room: 4, glow: 3, color: 3 });
  halo = new Soup({ color: 3, glow: 3 });
  atlas: Atlas;
  owners: { id: number; signs: { t: Tile; emit: (s: Soup, uv: number[]) => void }[] }[] = [];
  colliders: Collider[] = [];
  lamps: Lamp[] = [];
  spots: Spot[] = [];
  spend = { copies: 0, tris: 0, models: new Set<Fixture>() };
  kitSpend = noSpend();
  private o: BuildOpts;
  private cur!: ChunkBuild['owners'][number];
  private slot = 0;
  private front?: Frontage;

  constructor(o: BuildOpts) { this.o = o; this.atlas = new Atlas(o.density); }

  add(f: Frontage, owner: number) {
    const b = this.b, frame = new Frame().set(f.ox, f.y, f.oz, f.tx, f.tz, f.nx, f.nz);
    this.slot = b.slot = f.index + 1; this.front = f;
    this.cur = { id: owner, signs: [] };
    this.owners.push(this.cur);
    b.begin(frame);
    const w0 = this.win.idx.length, h0 = this.halo.idx.length;
    const s = new Shop(this, f, this.o), p0 = this.spots.length;
    s.placeOwn();
    if (f.replacedPost) s.filled.add('post');
    const bare = s.ctl.mount === 'hidden' && f.mode !== 'full' && f.mode !== 'office' && !f.truck;
    const m = s.ctl.mount, lone = f.mode === 'directory' || f.mode === 'wall' || (f.mode === 'kiosk' && !f.truck && (f.width < 3.3 || m === 'monument' || m === 'pylon'));
    const gone = lone && !!this.o.fixtures?.list.namers(f).some((fx) => this.o.fixtures!.cost(fx, this.o.lod) > 0);
    if (gone) s.filled.add('fascia');
    const bladed = !bare && !gone && f.index >= 0 && wallBlade(f), onlyBlade = bladed && s.ctl.mount === 'blade';
    if (f.carrier && !bare && !onlyBlade) s.carried(f.carrier);
    if (bladed) s.wallBlade();
    if (f.index >= 0 && !bare) switch (f.mode) {
      case 'full': case 'office': s.shop(); s.seatHeld(); break;
      case 'wall': if (!onlyBlade) s.wallSign(); break;
      case 'directory': if (!gone) s.directory(); break;
      case 'kiosk': if (!gone) s.kiosk(); else if (s.pins.some((p) => slotOf(p.fx.type) === 'post')) s.kiosk(); break;
      default: { const never: never = f.mode; void never; }
    }
    if (f.post && gone) {
      if (s.filled.has('post')) s.postModel(...f.post, false);
      if (!f.carrier && !bare) s.fasciaOnly();
    } else if (f.post && !s.post(...f.post) && f.mode === 'wall') s.fasciaOnly();
    if (!bare) for (const x of f.extras ?? []) if (!s.covered(x)) s.extra(x);
    if (s.ctl.patio && s.ctl.garden) { if (!bare) garden(s, s.ctl.patio, s.ctl.garden); }
    else if (s.ctl.patio && this.o.lod === 0) s.terrace(s.ctl.patio);
    if (s.pins.length) s.placeRest();
    if (this.o.fixtures) for (let i = this.spots.length - 1; i >= p0; i--) if (this.o.fixtures.list.crowded(this.spots[i])) this.spots.splice(i, 1);
    b.end(owner); this.win.mark(owner, w0); this.halo.mark(owner, h0);
    return s;
  }

  sign(t: Tile, emit: (put: Putter) => void, glow: [number, number, number?], dim = 0.8, flicker = 0) {
    const f = this.b.f, slot = this.slot, b = this.b;
    this.cur.signs.push({ t, emit: (s, uv) => b.with(f, () => {
      const C = s.extra.get('color')!.data, G = s.extra.get('glow')!.data, K = s.extra.get('back')!.data, [r, g, bl] = col(t.bleed), share = glow[2] ?? 1;
      const e = () => { C.push(dim, dim, dim); G.push(glow[0], glow[1], slot, flicker); K.push(r, g, bl, share); };
      emit({ quad: (a, bb, c, d) => b.quad(s, a, bb, c, d, uv, e), strip: (a, bb, c, d, t0, t1) => b.quad(s, a, bb, c, d, [uv[0], lerp(uv[1], uv[3], t0), uv[2], lerp(uv[1], uv[3], t1)], e), disc: (o, A, B, r) => fan(b, s, o, A, B, r, 16, uv, e), corners: (a, bb, c, d, q) => { b.quad(s, a, bb, c, d, uv, e); const k = s.uv.length - 8; q.forEach(([m, n], i) => { s.uv[k + i * 2] = lerp(uv[0], uv[2], m); s.uv[k + i * 2 + 1] = lerp(uv[3], uv[1], n); }); } });
    }) });
  }

  finishSigns(): Soup[] {
    const soups = this.atlas.pages.map(() => new Soup({ color: 3, glow: 4, back: 4 }));
    for (const o of this.owners) {
      const starts = soups.map((s) => s.idx.length);
      for (const sg of o.signs) sg.emit(soups[sg.t.page], this.atlas.uv(sg.t));
      soups.forEach((s, i) => s.mark(o.id, starts[i]));
    }
    return soups;
  }

  pane(u0: number, v0: number, u1: number, v1: number, d: number, room: number[], cell: number[], tint: RGB, light: [number, number], depth: number, seed: number, _treat?: [number, number], lights = 1) {
    const [r0, b0, r1, b1] = room, w = this.win, ky = 2 / (b1 - b0), kx = depth > 0 ? ky * 0.9 : (2 * ROOM.rx) / (r1 - r0);
    const C = w.extra.get('cell')!.data, R = w.extra.get('room')!.data, G = w.extra.get('glow')!.data, K = w.extra.get('color')!.data;
    const off = depth > 0 ? ((seed >>> 5) % 97) / 37 : 0, gloss = 0.9 + ((seed >>> 9) % 5) * 0.06;
    const box = [(u0 - r0) * kx, (v0 - b0) * ky, (u1 - r0) * kx, (v1 - b0) * ky], inside = paneRoom(this.front, cell, room, depth, light[1]);
    const e = () => { C.push(box[0], box[1], box[2], box[3]); R.push((r1 - r0) * kx, depth > 0 ? lights : 0, off, gloss); G.push(light[0], inside, this.slot); K.push(tint[0], tint[1], tint[2]); };
    this.b.quad(w, [u0, v0, d], [u1, v0, d], [u1, v1, d], [u0, v1, d], box, e, [0, 0, 1]);
  }

  haloQuad(a: P3, bb: P3, c: P3, d: P3, color: string, k: number, spill: number) {
    const C = this.halo.extra.get('color')!.data, G = this.halo.extra.get('glow')!.data, [r, g, bl] = col(color);
    this.b.quad(this.halo, a, bb, c, d, [0, 0, 1, 1], () => { C.push(r, g, bl); G.push(k, spill, this.slot); });
  }
}
type Ink = [Style, number?, number?];
interface Putter { quad(a: P3, b: P3, c: P3, d: P3): void; strip(a: P3, b: P3, c: P3, d: P3, t0: number, t1: number): void; disc(o: P3, A: P3, B: P3, r: number): void; corners(a: P3, b: P3, c: P3, d: P3, q: [number, number][]): void }
const rectFace = (u0: number, v0: number, u1: number, v1: number, d: number) => (p: Putter) => p.quad([u0, v0, d], [u1, v0, d], [u1, v1, d], [u0, v1, d]);


class Shop {
  obstacles: Obstacle[] = [];
  cb: ChunkBuild; b: Builder; f: Frontage; st: Style; r: Rng; o: BuildOpts; near: boolean; taken: [number, number, number][] = []; room = [0, 0, 4, 3];
  ctl: Controls; named = false;
  look: number; treat?: [number, number]; bar = 0.035; prisms = false;
  constructor(cb: ChunkBuild, f: Frontage, o: BuildOpts) { this.cb = cb; this.b = cb.b; this.f = f; this.st = f.style; this.o = o; this.r = mulberry(f.style.seed ^ 0x5bd1e995); this.near = o.lod === 0; this.ctl = f.ctl ?? {};
    this.look = f.style.look ?? (f.style.seed >>> 11) % 6;
    if ((this.near || f.post) && f.mode !== 'directory') this.obstacles = o.obstacles(f);
  }

  gy(u: number, d: number) { return this.o.ground(this.b.f.x(u, d), this.b.f.z(u, d)) - this.b.f.oy; }

  pave(u0: number, u1: number, d0: number, d1: number) {
    const q = this.o.paved, f = this.b.f;
    if (q) q.push(f.x(u0, d0), f.z(u0, d0), f.x(u1, d0), f.z(u1, d0), f.x(u1, d1), f.z(u1, d1), f.x(u0, d1), f.z(u0, d1));
  }

  block(u: number, v: number, d: number, su: number, sv: number, sd: number) {
    const f = this.b.f;
    this.cb.colliders.push({ c: { x: f.x(u, d), y: f.oy + v, z: f.z(u, d) }, s: { x: su, y: sv, z: sd }, yaw: Math.atan2(-f.nx, -f.nz), owner: this.f.index, id: this.f.id });
  }

  glowCol() { const s = this.st; return s.sign === 'lightbox' || s.sign === 'marquee' || luma(s.fg) < luma(s.bg) ? mixHex(luma(s.bg) > 0.2 ? s.bg : s.fg, '#fff1d6', 0.4) : s.sign === 'painted' || s.sign === 'letters' ? '#ffd49a' : mixHex(s.fg, '#fff1d6', 0.25); }

  fascia(u0: number, v0: number, u1: number, v1: number, d: number, thick = 0.1, flush = false, lamps = true) {
    const st = this.st, lit = glowOf(st);
    if (hangPanel(this, u0, v0, u1, v1, d, thick, lit)) return;
    const housing = painted(st.sign === 'lightbox' ? '#2b2c2e' : shade(fasciaBleed(st), -0.35), 0.45);
    if (!flush) this.b.box(housing, u0 - 0.03, v0 - 0.03, d - thick, u1 + 0.03, v1 + 0.03, d, 'bf');
    if (this.near && (st.sign === 'lightbox' || st.sign === 'painted')) {
      const t = 0.045;
      this.b.box(housing, u0 - 0.04, v1, d - 0.02, u1 + 0.04, v1 + t, d + 0.025, 'b'); this.b.box(housing, u0 - 0.04, v0 - t, d - 0.02, u1 + 0.04, v0, d + 0.025, 'b');
      this.b.box(housing, u0 - t, v0, d - 0.02, u0, v1, d + 0.025, 'btd'); this.b.box(housing, u1, v0, d - 0.02, u1 + t, v1, d + 0.025, 'btd');
    }
    const w = u1 - u0, h = v1 - v0;
    const tile = this.cb.atlas.add(w, h, fasciaBleed(st), (c, W, H) => drawFascia(c, W, H, st));
    const flick = st.sign === 'neon' && this.r() < 0.5 ? 1 + this.r() * 10 : 0;
    this.cb.sign(tile, rectFace(u0, v0, u1, v1, d + 0.004), lit, 0.8, flick);
    this.aroundSign(u0, v0, u1, v1, d, thick, lamps);
  }

  aroundSign(u0: number, v0: number, u1: number, v1: number, d: number, thick: number, lamps: boolean) {
    const st = this.st, dark = glowOf(st)[2] > 1, w = u1 - u0, h = v1 - v0;
    if (this.near && !dark && (st.sign === 'neon' || st.sign === 'halo' || st.sign === 'lightbox' || st.sign === 'channel')) {
      const ex = h * 0.9;
      this.cb.haloQuad([u0 - ex, v1 + ex, d + 0.08], [u1 + ex, v1 + ex, d + 0.08], [u1 + ex, v0 - ex, d + 0.08], [u0 - ex, v0 - ex, d + 0.08], this.glowCol(), st.sign === 'neon' ? 0.3 : 0.1, 0);
    }
    if (lamps && this.near && (this.has(/gooseneck/) || st.sign === 'painted' || st.sign === 'letters' || (dark && st.sign !== 'lightbox' && st.sign !== 'marquee')) && v1 + 0.35 < this.f.top + 0.2 && w > 1.8 && this.f.mode !== 'kiosk') {
      const n = Math.max(1, Math.round(w / 2.2));
      for (let i = 0; i < n; i++) this.gooseneck(u0 + (w * (i + 0.5)) / n, v1, d - thick, d);
    }
  }

  get bare() { return this.st.backing === false; }

  bareSign(u0: number, v0: number, u1: number, v1: number, d: number, lamps = true) {
    const st = this.st, w = u1 - u0, h = v1 - v0, G = SIGN_GLOW[st.sign], flat = st.sign === 'painted' || st.sign === 'lightbox';
    const out = flat ? 0.012 : clamp(Math.min(w, h) * 0.08, 0.03, 0.12);
    const apart = this.f.detail.exactBays ? artApart(st, w, h) : undefined;
    const tile = this.cb.atlas.add(w, h, st.fg, (c, W, H) => drawBare(c, W, H, st), this.near ? 2 : 1.4);
    tile.cut = true;
    const n = flat ? 0 : this.near ? 3 : 1, sag = out * 0.5;
    for (let i = n; i >= 1; i--) { const k = i / n; this.cb.sign(tile, rectFace(u0 + sag * 0.4 * k, v0 - sag * k, u1 + sag * 0.4 * k, v1 - sag * k, d + 0.008 + out * (1 - k)), [0.15, 0, 2], 0.28); }
    const lit = st.sign === 'neon' || st.sign === 'channel' || st.sign === 'halo';
    const glow: [number, number, number] = [lit ? glowOf({ ...st, bg: '#000000' })[0] : Math.max(G[0] * 0.6, 0.5), G[1], 2];
    if (apart) {
      const face = this.cb.atlas.add(w, h, st.fg, (c, W, H) => { drawBare(c, W, H, st); c.clearRect(apart.u0 * W, (1 - apart.v1) * H, (apart.u1 - apart.u0) * W, (apart.v1 - apart.v0) * H); }, this.near ? 2 : 1.4);
      face.cut = true;
      this.cb.sign(face, rectFace(u0, v0, u1, v1, d + 0.01 + out), glow);
      const seal = this.cb.atlas.add((apart.u1 - apart.u0) * w, (apart.v1 - apart.v0) * h, '#ffffff', apart.draw, this.near ? 3 : 2);
      seal.cut = true;
      this.cb.sign(seal, rectFace(u0 + apart.u0 * w, v0 + apart.v0 * h, u0 + apart.u1 * w, v0 + apart.v1 * h, d + 0.012 + out), [apart.night, G[1] * 0.5, 2]);
    } else this.cb.sign(tile, rectFace(u0, v0, u1, v1, d + 0.01 + out), glow);
    if (this.near && st.sign === 'neon') { const ex = h * 0.9; this.cb.haloQuad([u0 - ex, v1 + ex, d + 0.12], [u1 + ex, v1 + ex, d + 0.12], [u1 + ex, v0 - ex, d + 0.12], [u0 - ex, v0 - ex, d + 0.12], this.glowCol(), 0.3, 0); }
    if (lamps && this.near && this.has(/gooseneck/) && v1 + 0.35 < this.f.top + 0.2) {
      const k = Math.max(1, Math.round(w / 2.2));
      for (let i = 0; i < k; i++) this.gooseneck(u0 + (w * (i + 0.5)) / k, v1, d, d + out);
    }
    return tile;
  }

  gooseneck(u: number, v1: number, d0: number, d: number) {
    if (this.filled.has('wall_lamp')) return;
    const fx = this.fx('wall_lamp');
    if (fx && this.put(fx, u, v1 + 0.04, d0)) return;
    this.b.beam(METAL_DARK, [u, v1 + 0.08, d0], [u, v1 + 0.3, d + 0.25], 0.03);
    this.b.beam(METAL_DARK, [u, v1 + 0.3, d + 0.25], [u, v1 + 0.22, d + 0.5], 0.03);
    this.b.cyl(METAL_DARK, u, d + 0.5, v1 + 0.12, v1 + 0.24, 0.13, 0.04, 8);
    this.b.disc({ c: '#ffe2b0', glow: 4 }, [u, v1 + 0.115, d + 0.5], [1, 0, 0], [0, 0, 1], 0.1, 8);
  }

  cell(scene = this.st.scene) { return sceneCell(scene, scene === this.st.scene ? this.f.variant ?? this.st.rooms?.[0] ?? this.st.seed >>> 7 : 0); }

  tint(): RGB {
    const st = this.st, k = this.look / 5;
    const base = linear(st.warm ? mixHex('#fff0dc', '#ffdcb0', k) : mixHex('#f2f4f8', '#dfe9ff', k)), brand = linear(mixHex(st.chain && st.livery ? st.livery.fg : st.accent, '#ffffff', 0.5));
    return [0, 1, 2].map((i) => lerp(base[i], brand[i], 0.16) * (0.9 + ((st.seed >>> 13) % 7) * 0.03)) as RGB;
  }
  light(k = 1): [number, number] { return [(NIGHT[this.st.scene] ?? 0.9) * k, 0.19 * (0.6 + 0.4 * k)]; }

  glazing(u0: number, u1: number, v0: number, v1: number, frame: Paint, transom: number, bay: number, d = GLASS) {
    const w = u1 - u0; if (w < 0.3) return [];
    const n = Math.max(1, Math.round(w / bay)), bw = w / n, bays: [number, number][] = [], t = this.bar;
    this.cb.pane(u0, v0, u1, v1, d, this.room, this.cell(), this.tint(), this.light(), ROOM.rz, this.st.seed, this.treat, n);
    if (this.near) {
      for (let k = 0; k < n; k++) bays.push([u0 + k * bw, u0 + (k + 1) * bw]);
      for (let i = 1; i < n; i++) this.b.box(frame, u0 + i * bw - t, v0, GLASS, u0 + i * bw + t, v1, GLASS + 0.08, 'btd');
      if (transom > v0 + 0.5 && transom < v1 - 0.2) {
        this.b.box(frame, u0, transom - t, GLASS, u1, transom + t, GLASS + 0.07, 'blr');
        if (this.prisms) for (let i = 0; i < n * 3; i++) if (i % 3) this.b.box(frame, u0 + (i * bw) / 3 - 0.012, transom, GLASS, u0 + (i * bw) / 3 + 0.012, v1, GLASS + 0.03, 'btdlr');
      }
    } else if (d < GLASS && transom > v0 + 0.5 && transom < v1 - 0.2) this.b.box(frame, u0, transom - t, GLASS, u1, transom + t, GLASS + 0.07, 'blr');
    return bays;
  }

  has(re: RegExp) { for (const e of this.st.extras ?? []) if (re.test(e)) return true; return false; }

  shop() {
    const { b, f, st, r, look } = this, W = f.width, office = f.mode === 'office', ctl = this.ctl;
    const bare = !!ctl.bandless, H = shopTop(f, ctl);
    const onBand = !f.carrier && !['monument', 'pylon', 'awning', 'window', 'door', 'blade'].includes(ctl.mount ?? '');
    const aspect = f.carrier ? 5 : signAspect(st), cramped = !bare && aspect * 0.7 > W - 0.5, wrap = ctl.wrap;
    const signH = (onBand && ctl.h && Math.min(ctl.h, H - 2.5)) || clamp(H * (W > 12 ? 0.25 : cramped ? 0.26 : 0.23), 0.62, W > 14 ? 1.3 : 1.05);
    const ext = (d: number) => W + (wrap?.r ?? 0) * d;
    let head = H - signH - 0.16;
    if (wrap) head = wrap.head;
    else if (ctl.squat) head = H - 0.5;
    else if (head < 2.3) head = Math.min(2.3, H - 0.62);
    else if (f.height !== undefined && !ctl.sized && head < 2.45 && st.awning !== 'none' && f.clear + 0.6 > 0.9) head = 2.45;
    const asked = ctl.y !== undefined && onBand && !ctl.squat && !wrap ? clamp(this.gy(W / 2, 0.8) + ctl.y, 2.4, H - 0.5) : undefined;
    if (bare) head = H - (ctl.squat ? 0.12 : 0.2); else if (asked !== undefined) head = asked - 0.07;
    const exact = !wrap && !f.side ? exactBaysOf(f.detail.exactBays, W) : undefined;
    if (exact?.head) head = Math.min(exact.head, H - 0.6);
    const lift = exact?.lift ?? 0, over = exact?.signGap ?? (lift ? 0.1 : 0);
    const sH = bare ? 0.7 : asked !== undefined ? Math.min(signH, H - head - 0.14) : onBand && ctl.h ? Math.min(ctl.h, H - head - 0.14) : H - head - 0.14 - lift - over, sv = bare ? Math.max(2.3, head - 0.9) : head + 0.07 + lift + over;
    const low = Math.min(0, f.lowY - f.y) - 0.4, back = -(f.back ?? 0.1);
    const L = this.o.fixtures, kits = L && st.scene !== 'garage' && back > -1 && (!wrap || this.shell) && L.list.kitted(f) ? new KitPlacer(L, f, this.o.lod, b.f, this.cb.spots, this.cb.kitSpend) : undefined;
    const colors = { frame: st.frame, wall: st.wall?.color ?? st.frame, base: st.base ?? st.frame, band: fasciaBleed(st), awning: st.awningColor, sign: fasciaBleed(st), text: st.fg, accent: st.accent };
    if (kits) kits.colors = colors;
    const whole = this.whole = kits?.whole(this.shell, this.shell?.at ? this.local(this.shell.at)[0] : undefined, W, H, f.door);
    if (whole) {
      for (const s of whole.fx.slots) this.filled.add(s);
      if (whole.fx.faces.length) this.filled.add('fascia');
      this.onTop = faceOf(whole, FRONT) - FRONT;
      this.fittedOn(whole);
    }

    let skipPier = false;
    const stone = !!exact && !exact.kitWindows, bays = exact;
    const capital = stone ? (..._q: unknown[]) => {} : stoneCapital;
    const gen = !whole, drawn: Pick<Builder, 'box'> = whole ? { box: () => {} } : b;
    const shell: Pick<Builder, 'box'> = stone ? { box: (...q) => { if (skipPier) { skipPier = false; return; } drawn.box(...q); } } : drawn;
    const signed = this.filled.has('fascia'), offBand = !!ctl.mount && ctl.mount !== 'wall';
    const garage = st.scene === 'garage', away = !!f.carrier || ctl.mount === 'hidden' || ((ctl.mount === 'monument' || ctl.mount === 'pylon') && (!!f.post || this.filled.has('post'))) || (signed && offBand && ctl.mount !== 'canopy'), marquee = st.sign === 'marquee' && (!office || !!st.marquee) && !away && (!ctl.mount || ctl.mount === 'wall');
    const traditional = (st.sign === 'painted' && !/metal|glass|panel/.test(st.wall?.material ?? '')) || this.has(/awning_per_bay/);
    const sleek = !traditional && (st.sign === 'halo' || office || ['tower', 'modern'].includes(f.arch ?? ''));
    this.bar = traditional ? 0.04 : [0.025, 0.035, 0.03, 0.045, 0.03, 0.035][look];
    const frame: Paint = traditional ? { ...WOOD(st.frame), rough: 0.55 } : luma(st.frame) > 0.25 ? { c: st.frame, rough: 0.35, metal: 0.6, surf: SURF.metal } : { c: st.frame, rough: 0.45, metal: 0.35, surf: SURF.metal };
    const fac0 = f.building?.facade, fac = fac0?.ground?.material ? { material: fac0.ground.material, color: fac0.ground.color } : fac0, facMat = String(fac?.material ?? ''), facCol = FACADE[facMat] && (parseColor(fac?.color) ?? FACADE[facMat]);
    const tones = [st.bg, st.accent, st.fg].filter((c) => luma(c) > 0.02 && luma(c) < 0.5), tone = tones[0] ?? '#3a3b3d';
    const deep = mixHex(tone, '#3b3a38', saturation(tone) > 0.45 ? 0.55 : 0.3);
    const clad = wrap ? undefined : hostCladding(f, facMat, fac?.color);
    const calm = st.observed || st.chain || clad ? 0 : look;
    const pier: Paint = clad ? clad : st.wall ? masonry(st.wall.material, st.wall.color) : ctl.entrance && facCol ? masonry(facMat, facCol) : traditional ? { ...WOOD(st.frame), rough: 0.6 }
      : facCol && look < 3 ? masonry(facMat, facCol)
      : look === 3 ? { c: '#b5ab98', rough: 0.85, surf: SURF.stone } : look === 4 ? { c: mixHex(deep, '#8a6444', 0.6), rough: 0.7, surf: SURF.slats } : look === 5 ? { c: deep, rough: 0.5, metal: 0.2, surf: SURF.panel }
      : facMat === 'glass' ? { c: '#3a3d41', rough: 0.45, metal: 0.4, surf: SURF.panel } : pick(r, [{ c: '#8a4b3a', rough: 0.9, surf: SURF.brick }, { c: '#6e6a64', rough: 0.8, surf: SURF.stone }] as Paint[]);
    const seamless = (st.sign === 'channel' || st.sign === 'halo' || st.sign === 'letters') && (!st.band || st.band === parseColor(f.business.sign?.background) || st.band === parseColor(f.detail.bg));
    const bandCol = seamless ? st.bg : st.sign === 'neon' && !st.band ? '#1a181c' : st.band;
    const masonryBand = !bandCol && st.sign === 'lightbox' && look % 2 === 0;
    const textured = seamless && calm >= 4 && !st.band;
    const chosen = st.bandWall && masonry(st.bandWall.material, st.bandWall.color ?? st.wall?.color ?? facCol ?? hexOf(pier));
    const band: Paint = chosen ? chosen : clad && !st.band && !traditional ? pier : this.bare && !overridden(f.business, 'detail.band') ? pier : textured ? { ...painted(shade(st.bg, -0.3), 0.6), surf: look === 4 ? SURF.slats : SURF.panel } : bandCol ? painted(bandCol, 0.6) : (st.sign === 'lightbox' && !masonryBand) || traditional ? painted(shade(fasciaBleed(st), -0.12)) : pier;
    const flush = seamless && !textured && band !== clad && st.backing === undefined;
    const pw = exact ? exact.pier : wrap && !f.side ? 0.12 : clamp(W * [0.045, 0.06, 0.035, 0.05, 0.04, 0.07][look], 0.2, W > 10 ? 0.55 : 0.4), inset = Math.min(0.3, W * 0.04);

    const noDoor = f.door < 0;
    const opens = f.side && !ctl.laid && !this.ctl.own ? '' : String(f.detail.openings ?? '');
    const doorW = noDoor ? 0 : exact ? exact.door[1] - exact.door[0] : f.doorWidth ?? (/D/.test(opens) || this.has(/double_door/) ? (W > 3.2 ? 1.9 : 1.12) : /d/.test(opens) ? 1.12 : W > 11 || (W > 6 && ['grocery', 'hotel', 'gym', 'bank', 'venue'].includes(st.kind)) ? 1.9 : 1.12);
    let dL = noDoor ? pw : clamp(f.door - doorW / 2, pw, Math.max(pw, W - pw - doorW));
    if (exact && !noDoor) dL = exact.door[0];
    else if (!noDoor && dL - pw < 0.7) dL = pw; else if (!noDoor && W - pw - (dL + doorW) < 0.7) dL = Math.max(pw, W - pw - doorW);
    const dR = dL + doorW;
    if (this.o.doorway) return this.o.doorway(dL, dR, whole);
    if (gen && !this.shell && !wrap && measuredFront(this, H, dL, dR, () => H + 0.1 <= f.top && !!kits?.put('cornice', 0, H, W, H + 0.2, { paint: { c: '#b8ae98', rough: 0.8, surf: SURF.plain }, like: materialWords(st.wall?.material, pier.surf), room: Math.min(f.top - H, f.height !== undefined ? 0.2 : 0.6) }))) return;

    const masonryOf = (paint: Paint, said?: string, fixed = false): Surface => ({ paint, said: said ?? (paint.surf === SURF.plain && (paint.rough ?? 0) >= 0.9 ? 'concrete' : undefined), fixed });
    const wallS = masonryOf(pier, st.wall?.material ?? (clad || (facCol && pier.c === facCol) ? facMat : undefined), !!st.wall);
    if (kits) kits.colors = { frame: hexOf(frame), wall: hexOf(pier), base: st.base ?? hexOf(frame), band: hexOf(band), awning: st.awningColor, sign: fasciaBleed(st), text: st.fg, accent: st.accent };
    const part = (t: PartType, a: number, v0: number, c: number, v1: number, s?: Surface, foot?: Paint) => {
      if (stone && t === 'pier' && (a === 0 || a === W - pw)) { skipPier = true; return undefined; }
      const q = gen ? kits?.put(t, a, v0, c, v1, s) : undefined;
      if (q && !foot && t === 'bulkhead' && showcase(q.fx.entry)) foot = s?.paint;
      if (q && foot && f.lowY < f.y - 0.02) b.box(foot, a, low, back, c, v0, Math.min(depthOf(q.fx), FRONT), 'bd');
      return q;
    };
    for (const a of [0, W - pw]) if ((a || exact || noDoor || !ctl.laid || !takesLeftPier(f, () => this.planBays(opens, pw, dL, dR, W))) && !part('pier', a, 0, a + pw, head, wallS, pier)) shell.box(pier, a, low, back, a ? ext(FRONT) : pw, head, FRONT, 'btd');
    if (exact?.arch && gen) capital(b, exact.arches[exact.arches.length - 1][1], W, head - 0.1, FRONT, wallS.paint);
    const proj = Math.min(f.clear + 0.6, 3), hem0 = Math.max(0.05, f.hemL ?? 0), hem1 = Math.min(W - Math.max(0.05, f.hemR ?? 0), (!f.side && ctl.awningEnd) || W);
    for (const p of this.pins) if (p.fx.partial) { const dc0 = noDoor ? W / 2 : (dL + dR) / 2, u = this.aim(p, dc0, 0)[0]; this.gaps.push([u - p.fx.max[0] - 0.15, u - p.fx.min[0] + 0.15]); }
    const onAwning = (ctl.mount === 'awning' || (!!wrap && ctl.mount === 'canopy' && !f.carrier)) && !garage && !signed, roofName = onAwning && this.filled.has('awning');
    if (roofName) this.named = true;
    const awning = st.awning !== 'none' && !greenWestAwnings(this) && (!this.filled.has('awning') || this.partial) && !garage && !marquee && (wrap ? !!wrap.depth : (onAwning && !roofName) || !!ctl.awningD || !!st.cloth || (proj > 0.9 && (head >= 2.45 || !!ctl.squat)));
    const canopyName = ctl.mount === 'canopy' && !f.carrier && !wrap, selfCarried = canopyName && !signed && !this.filled.has('awning');
    const entryOnly = awning && !selfCarried && !noDoor && (ctl.span ? ctl.span === 'door' : !wrap && (!!ctl.entrance || st.kind === 'hotel' || (st.awning === 'canopy' && !this.gaps.length && W > (st.observed ? 18 : 12))));
    const carried = canopyName || (!ctl.mount && entryOnly && st.awning === 'canopy' && st.kind === 'hotel' && !this.gaps.length);
    const onGlass = !(signed && offBand) && (ctl.mount === 'window' || ctl.mount === 'door' || (bare && (ctl.mount === 'awning' || ctl.mount === 'blade') && !(onAwning || (ctl.mount === 'blade' && st.blade !== 'none')))) && !carried;
    const onBlade = ctl.mount === 'blade' && st.blade !== 'none';
    const moved = away || carried || onAwning || onGlass || onBlade;
    const bandP = bare ? (traditional && !st.wall ? frame : pier) : !chosen && !wrap && (carried || (moved && !st.band)) ? pier : band;
    const bandK = stone ? undefined : part('fascia_band', 0, head, W, H, bandP === pier ? wallS : masonryOf(bandP, chosen ? st.bandWall!.material : undefined, !!chosen || !!(bandCol && st.observed) || st.chain));
    const bandD = whole ? faceOf(whole, FRONT + 0.04) : bandK ? faceOf(bandK) : FRONT + 0.04;
    this.bandFace = bare && !bandK && !whole && !stone ? FRONT : bandD;
    if (stone && exact) {
      for (const a of [0, W - pw]) shell.box(bandP, a, low, back, a + pw, head, FRONT + 0.04, 'btd');
      if (exact.arch && gen) stoneCapital(b, exact.arches[exact.arches.length - 1][1], W, archOf(head, lift).top, FRONT + 0.04, bandP);
    }
    if (bare && !stone) { if (!bandK) shell.box(bandP, 0, head, back, ext(FRONT), H, FRONT); }
    else if (!bandK) shell.box(bandP, 0, head, back, ext(FRONT + 0.04), H, FRONT + 0.04);
    if (back < -1) this.block(W / 2, H / 2, whole ? -1 : -1.2, W, H, 2.4);
    const trimRoll = r();
    const trim: Paint = traditional ? painted(shade(st.frame, 0.12)) : pier.surf === SURF.brick ? { c: '#b8ae98', rough: 0.8, surf: SURF.plain } : painted('#2e2f31');
    const crown = !bare && H + 0.1 <= f.top && (traditional || trimRoll < 0.5);
    const trimS: Surface | undefined = kits && { paint: trim, like: materialWords(wallS.said, pier.surf) };
    const crownK = kits && !bare && H + 0.1 <= f.top ? part('cornice', 0, H, W, H + 0.2, { ...trimS!, room: Math.min(f.top - H, f.height !== undefined ? 0.2 : 0.6) }) : undefined;
    this.crown = crownK ? { v: H, top: crownK.v1, d: depthOf(crownK.fx) } : gen && crown ? { v: H, top: H + 0.1, d: FRONT + (traditional ? 0.16 : 0.1) } : undefined;
    if (gen && crown && !crownK) {
      b.box(trim, 0, H, back, ext(FRONT + (traditional ? 0.16 : 0.1)), H + (f.storey || f.height ? 0.06 : 0.1), FRONT + (traditional ? 0.16 : 0.1));
      if (this.near && !bandK && !stone) b.box(trim, 0, head - 0.02, FRONT, ext(FRONT + 0.08), head + 0.04, FRONT + 0.08, 'bd');
      if (traditional && this.near && !bandK && !stone) for (const u of [0.04, W - 0.2]) b.box(trim, u, head + 0.1, FRONT, u + 0.16, H, FRONT + 0.14, 'bt');
    }

    if (gen) dressQuality(this, W, H);
    let blade: { u: number; v: number; h: number; shape: 'round' | 'rect' | 'tall' } | undefined;
    let lo = inset, hi = W - inset;
    const left = f.bladeLeft ?? (st.seed & 1) === 0;
    const hung = onBlade || !!st.bladeSet;
    if (st.blade !== 'none' && !this.filled.has('blade_sign') && !marquee && (!bare || hung || f.business.sign?.blade === true || this.has(/blade/)) && (hung || f.clear > 1.5 && W >= 3.2 && !carried && !(left ? f.hemL : f.hemR) && !(office && !st.sourced && !f.business.sign?.blade))) {
      const spot = (inset: number) => (typeof ctl.bladeAt === 'number' ? ctl.bladeAt : (left ? Math.max(inset, f.bladeIn ?? 0) : W - Math.max(inset, f.bladeIn ?? 0))), u = spot(0.14);
      if (st.blade === 'tall' && f.top > head + 2.1) {
        const h = (onBlade && ctl.h) || Math.min(tallH(st, 3.2), Math.max(1.5, f.top - head - 0.3));
        blade = { u: spot(0.25), v: onBlade && ctl.y !== undefined ? ctl.y : head + 0.05, h, shape: 'tall' };
      } else {
        const shape = st.blade === 'tall' ? 'rect' : st.blade;
        let h = (onBlade && ctl.h) || (shape === 'round' ? 0.72 : 0.62);
        let v = onBlade && ctl.y !== undefined ? ctl.y : bare && (h > 0.8 || awning) ? Math.max(head - (awning ? 0.05 : 0.6), 2.3) : !awning && head - 0.42 - h >= 2.1 ? head - 0.42 - h : clamp(sv + (sH - h) / 2, 2.2, Math.max(2.2, f.top - h - 0.2));
        if (!(onBlade && ctl.y !== undefined) && f.top < H + 1.5 && v + h > H - 0.12) { h = Math.min(h, Math.max(0.5, H - 0.12 - 2.1)); v = Math.max(2.0, Math.min(v, H - 0.12 - h)); }
        blade = { u, v, h, shape };
      }
      const model = onBlade ? undefined : this.bladeModel(blade.shape);
      if (model) { blade = { ...blade, u: spot(0.2), h: Math.min(heightOf(model), Math.max(1, f.top - 2.4)), v: awning && blade.v < sv ? sv : blade.v }; blade.v = Math.max(2.3, Math.min(blade.v, f.top - blade.h - 0.1)); }
      if (blade.v + blade.h + 0.35 > head && blade.v < H && (typeof ctl.bladeAt !== 'number' || blade.u < W / 3 || blade.u > (W * 2) / 3)) { if (left) lo = Math.max(lo, blade.u + 0.3); else hi = Math.min(hi, blade.u - 0.3); }
    }

    for (const p of this.own('blade_sign')) {
      const [u, v] = this.aim(p, ctl.bladeAt !== undefined ? bladeU(ctl.bladeAt, W, 0.25) : left ? 0.25 : W - 0.25, sv);
      this.hang(p, u, v);
      if (v < H && v + heightOf(p.fx) > head) { if (u < W / 3) lo = Math.max(lo, u + 0.35); else if (u > (W * 2) / 3) hi = Math.min(hi, u - 0.35); }
    }
    for (const p of this.own('wall_lamp')) this.hang(p, ...this.aim(p, W / 2, H));
    for (const p of this.own('barber_pole')) this.hang(p, ...this.aim(p, (dL + dR) / 2 < W / 2 ? W - pw / 2 : pw / 2, 1.35));
    const mine = this.pins.some((p) => p.fx.type === 'marquee');
    let behind: { c: number; v: number; w: number; h: number; draw: () => void } | undefined;
    if (marquee || mine) this.marquee(W, head, H, noDoor ? W / 2 : (dL + dR) / 2);
    else if (moved) { for (const p of this.own('fascia')) { const [u, v] = this.aim(p, W / 2, sv); this.hang(p, u, v); } }
    else {
      const avail = Math.max(0.8, hi - lo);
      let sw = clamp(aspect * sH * (W > 12 ? 1.12 : 1.05), Math.min(avail, 2.2), Math.min(avail, W > 18 ? 15 : 13));
      if ((traditional && W < 12) || sw > avail * 0.8) sw = avail;
      if (ctl.w) sw = Math.min(ctl.w, avail);
      const sc = clamp(exact?.signX ?? (W > 14 && !noDoor ? (dL + dR) / 2 : W / 2), lo + sw / 2, Math.max(lo + sw / 2, hi - sw / 2));
      const thick = flush ? 0.01 : st.sign === 'lightbox' ? 0.16 : st.sign === 'channel' || st.sign === 'halo' ? 0.05 : 0.08;
      const draw = () => {
        const model = this.mainSign(sc, sv, sw, sH, bandD, 2 * Math.min(sc - lo, hi - sc));
        if (!model && this.bare) this.bareSign(sc - sw / 2, sv, sc + sw / 2, sv + sH, bandD);
        else if (!model) this.fascia(sc - sw / 2, sv, sc + sw / 2, sv + sH, bandD + thick, thick, flush && bandD === FRONT + 0.04);
      };
      if (greenWestGlazing(f) && !this.filled.has('fascia')) behind = { c: sc, v: sv, w: sw, h: sH, draw };
      else if (awning && st.awning === 'canopy' && (ctl.awningD ?? 0) > 1.1 && !ctl.mount && ctl.y === undefined && !signed && gen && !wrap) behind = { c: sc, v: sv, w: sw, h: sH, draw };
      else draw();
    }

    this.room = [pw - 0.3, 0, W - pw + 0.3, Math.max(head + 0.25, 3.2)];
    if (!garage) this.cast = spillOf(f, L, this.o.lod);
    const dc = (dL + dR) / 2, doorH = Math.min(exact?.doorH ?? (head < 2.45 ? 2.15 : [2.25, 2.35, 2.3][look % 3]), head - 0.04);
    const doorS: Surface = { paint: frame, fixed: !!f.detail.frame };
    const doorK = noDoor || exact?.handle ? undefined : part(doorW > 1.6 ? 'double_door' : 'door', dL, 0, dR, doorH, doorS);
    let overK: Placed | undefined;
    let dd = exact?.handle ? GLASS : (traditional || look === 1 || look === 5) && !garage && back > -1 && f.arch !== 'parking' ? 0.12 : GLASS - 0.05;
    const k0 = whole?.fx.kit, own = whole && !noDoor && k0?.doorX !== undefined && surveyedDoor(whole.fx.entry.extra?.storefront) ? whole.u0 + whole.fit.at[0] - sliceX(k0, k0.doorX, whole.fit.sx) : undefined;
    const eL = own === undefined ? dL : own - 0.56, eR = own === undefined ? dR : own + 0.56;
    if (whole) { this.glaze(whole); if (!noDoor) this.threshold(eL, eR, dd, low); }
    else if (doorK) {
      dd = glassOf(doorK);
      b.box(frame, dL, low, back, dR, 0, dd, 'b');
      this.threshold(dL, dR, dd, low);
      this.glaze(doorK, 0.75);
      const over = (overK = head - doorH > 0.03 ? part('transom', dL, doorH, dR, head, doorS) : undefined);
      if (over) this.glaze(over, 0.75);
      else if (head - doorH > 0.03) {
        this.cb.pane(dL, doorH, dR, head, dd, this.room, this.cell(), this.tint(), this.light(0.75), ROOM.rz, st.seed);
        b.box(frame, dL, doorH, dd, dR, head - doorH < 0.3 ? head : doorH + 0.06, dd + 0.1, 'blr');
        for (const x of [dL, dR - 0.06]) b.box(frame, x, doorH, dd, x + 0.06, head, dd + 0.1, 'btd');
      }
      if (this.near) this.houseNumber(dc, doorH, head, over ? glassOf(over) : dd, frame, doorK.glass.length ? doorK.glass : [{ u0: dL + 0.12, u1: dR - 0.12, v0: 0.3, v1: doorH - 0.12, d: dd }], over);
    }
    else if (!noDoor) {
      this.cb.pane(dL, 0.04, dR, head, exact?.room ? ROOM_BACK : dd, this.room, this.cell(garage ? 'office' : st.scene), this.tint(), this.light(0.75), ROOM.rz, st.seed);
      b.box(frame, dL, low, back, dR, 0, dd, 'b');
      this.threshold(dL, dR, dd, low);
      for (const x of [dL, dR]) b.box(frame, x - 0.04, low, dd, x + 0.04, head, GLASS + 0.12, 'btd');
      if (dd < 0.2) b.box(frame, dL, head - 0.08, dd, dR, head, GLASS + 0.1, 'blrt');
      if (exact?.handle) {
        const free = exactLeaf(b, dL, dR, doorH, dd, frame, exact.handle, exact.doorRail);
        b.box(frame, dL, head - 0.08, dd, dR, head, GLASS + 0.1, 'blrt');
        if (exact.fill) this.exactTransom(dL, dR, doorH, head - 0.06, dd, exact.fill, exact.mark, 0, exact.suite);
        this.exactPosters(exact.doorPosters, free, dd + 0.012);
      } else this.door(dL, dR, doorH, head, dd, frame, traditional);
    }

    const kickRoll = r();
    const fixedKick = (exact?.kitWindows && !greenWestGlazing(f) ? exact.kick : undefined) ?? (this.has(/full_height/) || /(^| )f/.test(opens) ? 0.1 : this.has(/high_sill/) || (/(^| )w/.test(opens) && !/(^| )[gf]/.test(opens)) ? clamp(head - 1.5, 0.6, 0.9) : undefined);
    const gw = gen ? greenWestGlazing(f) : undefined;
    const kick = garage ? 0 : gw?.kick ?? fixedKick ?? (traditional || st.scene === 'bar' ? 0.6 : (!st.observed || !opens) ? [0.45, 0.12, 0.55, 0.35, 0.15, 0.5][look] : kickRoll < 0.6 ? 0.4 : 0.15);
    const bay = gw?.bay ?? (/(^| )f/.test(opens) ? 1.05 : traditional ? 1.5 : sleek ? [2.4, 2.0, 2.8][look % 3] : [1.9, 1.45, 2.3, 1.7, 2.1, 1.6][look]);
    const tr = gw?.tr ?? (traditional || ((head - doorH > 0.6) && (look !== 2 || bare)) ? doorH : 0);
    this.onDoor = ctl.mount === 'door';
    this.prisms = tr > 0 && !exact && (traditional || look === 5);
    this.treat = this.treatment(kick, head, office);
    const base: Paint = st.base ? masonry(st.wall && st.wall.color === st.base ? st.wall.material : 'paint', st.base) : traditional ? frame : kick < 0.3 ? frame
      : clad || look === 0 || look === 3 ? pier : look === 2 ? { c: deep, rough: 0.25, surf: SURF.tile } : look === 5 ? { ...WOOD(shade(deep, -0.1)), rough: 0.6 } : pier;
    const split = !garage && !this.has(/full_height|folding/);
    const plan = exact && !noDoor ? exact.plan : (ctl.laid || ctl.entryW !== undefined) && !noDoor ? this.planBays(opens, pw, dL, dR, W, f.doorNth) : ctl.laid ? this.planBays(opens, pw, -1, -1, W) : undefined;
    const runs = plan ? plan.map((q) => [q.a, q.c]) : (noDoor ? [[pw, W - pw]] : [[pw, dL], [dR, W - pw]]).filter(([a, c]) => c - a >= 0.3).flatMap(([a, c]) => {
      if (!split || c - a < 9.5) return [[a, c]];
      const n = Math.round((c - a) / 6.5), k = (c - a) / n;
      return Array.from({ length: n }, (_, i) => {
        if (i && !part('pier', a + i * k - 0.18, 0, a + i * k + 0.18, head, wallS, pier)) shell.box(pier, a + i * k - 0.18, low, -0.1, a + i * k + 0.18, head, FRONT - 0.03, 'btd');
        return [a + i * k + (i ? 0.18 : 0), a + (i + 1) * k - (i < n - 1 ? 0.18 : 0)];
      });
    });
    if (exact?.kitWindows) this.prisms = tr > 0 && (traditional || look === 5);
    const blank = plan ? -1 : !noDoor && /(^| )s/.test(opens) ? runs.findIndex(([a, c]) => c - a > 1.5 && (/^s/.test(opens) ? a < dL : c > dR)) : -1;
    if (exact?.kick !== undefined) this.treat = this.treatment(exact.kick, head, office);
    const kick0 = exact?.kick ?? kick, treat0 = this.treat;
    this.o.survey?.(f, { height: H, head, pier: pw, door: noDoor ? undefined : [dL, dR], doorH, kick: kick0, bay, transom: tr, runs: runs.map((q, i) => [q[0], q[1], plan?.[i].k === 's' || i === blank ? 0 : 1]), look: lookOf(f), arch: f.arch ?? '', sign: st.sign, band: materialWords(bandP === pier ? wallS.said : chosen ? st.bandWall!.material : undefined, bandP.surf)[0], wall: materialWords(wallS.said, pier.surf).slice(0, 2), colors: { frame: hexOf(frame), wall: hexOf(pier), base: hexOf(base), band: hexOf(bandP), sign: fasciaBleed(st), text: st.fg, accent: st.accent, awning: st.awning === 'none' ? undefined : st.awningColor } });
    let pane = 0;
    const solid: Span[] = noDoor ? [] : [{ u0: dL, u1: dR, d: leafOf(dd, doorK) }], firm = (u0: number, u1: number, d: number) => { solid.push({ u0, u1, d }); };
    for (const [ri, [a, c]] of (whole ? [] : runs).entries()) {
      const kind = plan?.[ri].k, kick = kind === 'w' ? clamp(head - 1.5, 0.6, 0.9) : kind === 'f' ? 0.1 : kind === 'g' && !fixedKick && exact?.kick === undefined ? Math.min(kick0, 0.45) : kick0;
      this.treat = kind === 'w' && treat0?.[0] === 1 ? undefined : treat0;
      if (stone && kind === 's' && !(garage && c - a > 2.6)) { b.box(bandP, a, low, back, c, head, FRONT + 0.04, 'btd'); firm(a, c, FRONT + 0.04); continue; }
      {
      const exact = stone ? bays : undefined;
      if (garage && c - a > 2.6) {
        const n = Math.max(1, Math.floor((c - a) / 3.6)), gw = (c - a) / n;
        for (let i = 0; i < n; i++) {
          const g0 = a + i * gw + 0.3, g1 = a + (i + 1) * gw - 0.3;
          b.box(pier, a + i * gw, low, back, g0, head, FRONT); b.box(pier, g1, low, back, a + (i + 1) * gw, head, FRONT);
          b.box(pier, g0, head - 0.35, back, g1, head, FRONT);
          this.cb.pane(g0, 0, g1, head - 0.35, GLASS, [g0, 0, g1, head - 0.35], sceneCell('garage'), [1, 1, 1], [0.1, 0.45], 0, st.seed);
        }
        b.box(pier, a, low, back, c, 0, GLASS);
        firm(a, c, GLASS + 0.08);
        continue;
      }
      if (ri === 0 && darkTowerEntryOf(f, plan)) { darkTowerEntry(this, plan, { head, doorH, low, back, face: FRONT, wall: pier, solid }); continue; }
      if (garage || ri === blank || kind === 's') { const k = part('blank_bay', a, 0, c, head, wallS, pier); if (!k) b.box(pier, a, low, back, c, head, FRONT - 0.04, 'btd'); firm(a, c, k ? bodyOf(k) : FRONT - 0.04); continue; }
      const g = Math.min(this.gy(a, 0.6), this.gy(c, 0.6));
      const foot = g < -0.2 && this.near ? 0 : low;
      if (foot === 0) b.box({ c: '#77736c', rough: 0.95 }, a, low, back, c, 0, GLASS + 0.14, 'blrd');
      const cap = kick >= 0.3 ? part('sill', a, kick, c, kick + 0.1, { paint: frame, like: trimS?.like }) : undefined, under = cap ? cap.v0 : kick;
      const baseK = kick >= 0.1 ? part('bulkhead', a, 0, c, under, base === pier ? wallS : masonryOf(base, st.base && st.wall?.color === st.base ? st.wall.material : undefined, !!st.base)) : undefined;
      if (!baseK) b.box(base, a, foot, back, c, Math.max(under, 0.02), GLASS + 0.12, back < -1 ? 'b' : 'blrd');
      const winK = kind === 'f' || exact ? undefined : part('window_bay', a, kick, c, head, { ...doorS, transom: tr > 0, bar: tr ? tr - kick : undefined });
      firm(a, c, Math.max(cap ? bodyOf(cap) : baseK ? bodyOf(baseK) : GLASS + 0.15, winK ? bodyOf(winK) : GLASS + 0.15));
      if (winK) {
        pane++;
        this.glaze(winK);
        this.glassD = glassOf(winK); this.barsD = faceOf(winK);
        const bar = winK.fx.kit!.bar;
        this.lintel = Math.min(this.lintel, bar === undefined ? tr || head : kick + heightIn(winK, bar));
        if (!cap && !baseK) b.box(frame, a, kick - 0.04, GLASS, c, kick, Math.max(GLASS + 0.15, this.barsD), 'blrd');
        const each = (c - a) / winK.fit.at.length;
        if (this.near && winK.glass.length) { for (let i = 0; i < winK.fit.at.length; i++) this.bays.push([a + i * each, a + (i + 1) * each]); this.spill(a, c); }
        continue;
      }
      b.box(frame, a, kick, GLASS, c, kick + 0.06, GLASS + 0.15, 'blrd');
      if ((traditional || (!st.base && look === 5)) && this.near && kick > 0.4 && !baseK) { const n = Math.max(1, Math.round((c - a) / 1.3)), k = (c - a) / n; for (let i = 0; i < n; i++) b.box(WOOD(shade(hexOf(base), 0.1)), a + i * k + 0.12, 0.1, GLASS + 0.12, a + (i + 1) * k - 0.12, kick - 0.1, GLASS + 0.145, 'b'); }
      b.box(frame, a, head - 0.08, GLASS, c, head, GLASS + 0.1, 'blrt');
      this.lintel = Math.min(this.lintel, tr || head);
      const lit = this.glazing(a, c, kick + 0.06, head - 0.08, frame, tr, bays ? c - a : bay, bays?.room ? ROOM_BACK : GLASS);
      if (!(bays?.kitWindows && kind === 'f')) this.bays.push(...lit);
      if (bays && tr) {
        const n = bays.lights[pane++];
        for (let i = 0; i < n; i++) {
          const x0 = a + ((c - a) * i) / n, x1 = x0 + (c - a) / n;
          if (bays.fill) this.exactTransom(x0, x1, tr, head - 0.06, GLASS, bays.fill, bays.mark, pane * 3 + i);
          if (i) b.box(frame, x0 - 0.03, tr, GLASS, x0 + 0.03, head - 0.06, GLASS + 0.08, 'btd');
        }
        for (const x of [a, c - 0.04]) b.box(frame, x, kick, GLASS, x + 0.04, head, GLASS + 0.1, 'btd');
      }
      if (this.near) this.spill(a, c);
      }
    }
    if (gen && !noDoor) darkTowerColumns(this, plan, pw, dL, head, low, FRONT);
    if (this.near && gen) {
      const from = -INTO;
      for (const q of outline(0, ext(FRONT), FRONT - 0.03, solid)) this.block((q.u0 + q.u1) / 2, (low + H) / 2, (from + q.d) / 2, q.u1 - q.u0, H - low, q.d - from);
    }
    if (onGlass) {
      const widest = (l: number[][]) => l.reduce<number[] | undefined>((m, q) => (!m || q[1] - q[0] > m[1] - m[0] ? q : m), undefined);
      const one = this.near ? widest(this.bays) : undefined, pane = garage || (ctl.mount === 'door' && !noDoor) ? undefined : one && one[1] - one[0] >= (ctl.w ?? 2) + 0.2 ? one : widest(runs.filter((_, i) => plan?.[i].k !== 's' && i !== blank));
      const pinned = !garage && !whole && anchoredPane(f, ctl, this.bays, () => runs.filter((_, i) => plan?.[i].k !== 's' && i !== blank), bay, Math.max(kick0, 0) + 0.2, Math.min(this.lintel, head) - 0.15);
      if (pinned) this.vinyl(pinned.mid, pinned.v, pinned.w, pinned.h, this.glassD + 0.014);
      else if (tr && bare && !garage && ctl.y !== undefined && ctl.y >= tr - 0.1 && head - tr > 0.5) {
        const hh = Math.min(ctl.h ?? 0.45, head - tr - 0.3), ww = Math.min(W - 2 * pw - 0.3, ctl.w ?? aspect * hh * 1.1);
        this.vinyl(W / 2, clamp(ctl.y, tr + 0.08, head - 0.24 - hh), ww, hh, this.barsD + 0.005);
      } else if (pane) this.glazeName(pane, pane === one ? this.glassD + 0.014 : this.barsD + 0.005, Math.max(kick, 0) + 0.2, (pane === one ? Math.min(this.lintel, head) : Math.min(tr || head, head)) - 0.15);
      else if (!noDoor) this.doorName(dL, dR, doorH, head, dd, traditional ? 0.13 : look % 2 ? 0.06 : 0.1, doorK, overK);
    }
    if (back < -1) b.box(pier, 0, low, back, W, H, 0, 'f');
    if (this.near && !noDoor) this.spill(eL, eR);
    if (exact?.room && !whole) {
      const [a, c] = exact.arches[0], near = this.near;
      for (const x of [a, c]) b.box(frame, x - 0.04, low, ROOM_BACK - 0.01, x + 0.04, head, GLASS + 0.09, 'btd');
      b.box(frame, a, head - 0.09, ROOM_BACK - 0.01, c, head, GLASS + 0.09, 'blrt');
      b.box(frame, a, low, ROOM_BACK - 0.01, c, 0, GLASS, 'bd');
      for (const x of exact.door) if (x > a + 0.01 && x < c - 0.01) b.box(frame, x - 0.03, 0, ROOM_BACK - 0.01, x + 0.03, head - 0.05, GLASS + 0.03, 'btd');
      const tile = this.cb.atlas.add(4.5, 4.5, '#f1eee8', paintRoom, near ? 1.2 : 1);
      const none = () => {}, room = (p: RoomFace, l: RoomFace) => urbanaViews(p, l, a, c, exact.door, head - 0.05, ROOM_FRONT, ROOM_BACK + 0.01, near);
      this.cb.sign(tile, (p) => room(p.corners, none), [0.55, 0.3, 2], 0.7);
      this.cb.sign(tile, (p) => room(none, p.corners), [1, 0.5, 2], 0.8);
    }
    if (exact?.posters) {
      if (!whole) exact.plan.filter((q) => q.k !== 's').forEach(({ a, c }, i) => this.exactPosters(exact.posters![i] ?? [], [a + 0.05, kick0 + 0.08, c - 0.05, (tr || head) - 0.06], GLASS + 0.012));
    } else if (this.near && this.bays.length && !whole) this.dress(this.bays, kick0, this.lintel < head ? this.lintel : head, office);
    if (this.near && gen && !noDoor && !this.filled.has('barber_pole') && (this.has(/barber_pole/) || (st.scene === 'barber' && st.kind === 'salon'))) this.barberPole(dc < W / 2 ? W - pw / 2 : pw / 2);
    this.cb.lamps.push({ at: { x: b.f.x(W / 2, 2), y: f.y + 2.4, z: b.f.z(W / 2, 2) }, color: garage ? '#dde8ff' : this.cast ?? (st.scene === 'bar' ? mixHex('#ffb36b', st.fg, 0.25) : st.warm ? '#ffc98a' : '#e2ecff'), intensity: 1.1 + Math.min(W, 16) * 0.09, range: 8 + Math.min(W, 12) * 0.4, owner: f.index });

    if (exact?.arch && !whole) {
      const { y, rise } = archOf(head, lift), depth = exact.awningDepth;
      for (const [a, c] of exact.arches) {
        archAwning(b, a, c, y, FRONT + 0.02, depth, rise, fabric(st.awningColor, 0.05), fabric(shade(st.awningColor, -0.45), 0.2), this.near ? 24 : 8, exact.awningSkirt);
        this.shade.push([a, c, FRONT + 0.02 + depth, y]); this.hems.push([a, c, y]);
      }
    }
    for (const p of exact?.arch ? [] : this.own('awning')) {
      const fx = p.fx, g = this.gy(W / 2, 1), def = fx.portal ? g : fx.type === 'canopy' ? head - 0.1 : Math.max(2.2, head + 0.02 + lift - heightOf(fx));
      if (fx.module && !p.at) { const v = this.aim(p, 0, def)[1]; this.span(fx, Math.max(pw - 0.05, hem0), Math.min(W - pw + 0.05, hem1), FRONT - 0.05 + this.onTop, () => v); this.shade.push([0, W, FRONT + depthOf(fx), head]); this.overhang(fx, 0, W, v); }
      else {
        const [u, v] = this.aim(p, (fx.portal || fx.type === 'canopy' || widthOf(fx) < W / 2) && !noDoor ? dc : W / 2, def);
        this.hang(p, u, v, v < H ? FRONT - 0.05 + this.onTop : undefined);
        this.shade.push([u - fx.max[0], u - fx.min[0], FRONT + depthOf(fx), fx.portal ? head : v + heightOf(fx) / 2]);
        this.overhang(fx, u - fx.max[0], u - fx.min[0], v);
      }
    }
    const fit = gw && { H, head, dL, dR, kick, tr, runs: runs.filter((_, i) => plan?.[i].k !== 's' && i !== blank), band: bandD, frame };
    if (fit) greenWestDress(this, fit);
    if (fit && behind) { if (!greenWestSign(this, fit)) behind.draw(); behind = undefined; }
    if (selfCarried) this.outward(() => {
      const w = Math.min(W - 0.3, ctl.span === 'full' || (ctl.top && !ctl.span) ? W : Math.max(ctl.w ? ctl.w + 0.3 : 0, Math.max(doorW, 1.6) + 2.8)), du = clamp(noDoor || ctl.span === 'full' ? W / 2 : dc, w / 2 + 0.1, Math.max(w / 2 + 0.1, W - w / 2 - 0.1));
      this.entryCanopy(du - w / 2, du + w / 2, clamp(asked !== undefined ? asked - 0.06 : head, 2.3, 6), Math.max(ctl.h ? ctl.h + 0.1 : sH, 0.6), ctl.awningD ?? Math.min(Math.max(f.clear - 0.8, 0.8), 1.8), true);
    }); else if (awning) {
      const dep = wrap?.depth ?? ctl.awningD ?? Math.min(Math.max(proj, onAwning || st.cloth ? 0.8 : 0), st.awning === 'canopy' ? 1.05 : sH < 0.75 && st.cloth?.on !== 'slope' && !(proj > 1.4 && st.cloth) ? 0.95 : 1.2), du = noDoor ? W / 2 : dc, half = Math.max(doorW, 1.6) / 2;
      const spans: number[][] = [];
      const aw = (a: number, c: number, d: number) => { spans.push([Math.max(a, hem0), Math.min(c, hem1), d]); };
      if (entryOnly) {
        const ext = st.kind === 'hotel' || this.has(/dropoff/) ? 1.4 : ctl.span === 'door' ? (onAwning ? Math.max(0.5, ((ctl.w ?? 3) - 2 * half) / 2) : 0.3) : 0.8;
        const a0 = Math.max(hem0, clamp(du - half - ext, 0.05, Math.max(0.05, W - 2))), a1 = Math.min(hem1, clamp(du + half + ext, Math.min(2, W - 0.05), W - 0.05));
        const d = ctl.awningD ? dep : st.kind === 'hotel' ? clamp(f.clear - 1.5, 1.1, 2) : ctl.span === 'door' ? dep : Math.min(proj, 1.5);
        if (carried) this.outward(() => this.entryCanopy(a0, a1, head, Math.max(sH, 0.75), d)); else aw(a0, a1, d);
      } else if (wrap) aw(wrap.runL ? 0.05 : 0.1, wrap.runR ? W - 0.05 : W - 0.1, dep);
      else if (ctl.span ? ctl.span === 'bays' : W > 16 || this.has(/awning_per_bay/) || (!!plan && plan.some((q) => q.k === 's'))) {
        const open = runs.filter((_, i) => plan?.[i].k !== 's');
        if (onAwning && !noDoor) aw(dL - 0.3, dR + 0.3, dep);
        for (const [a, c] of open) { const n = Math.max(1, Math.round((c - a) / (W > 16 ? 6 : 3.5))), k = (c - a) / n; for (let i = 0; i < n; i++) aw(a + i * k + 0.12, a + (i + 1) * k - 0.12, dep); }
        if (!noDoor && !onAwning) aw(dL - 0.05, dR + 0.05, dep);
      } else aw(pw - 0.05, W - pw + 0.05, dep);
      const asks = (f.extras ?? []).filter((x) => x.ctl.mount === 'awning' && !x.carrier && !this.covered(x));
      for (const x of asks) {
        const open = spans.filter((q) => q[1] - q[0] >= 1 && !q[3]), at = x.u ?? (open.find((q) => q[0] <= du && q[1] >= du) ? du : W / 2);
        const gap = (q: number[]) => Math.max(q[0] - at, at - q[1], 0);
        const q = open.reduce<number[] | undefined>((m, o) => (!m || gap(o) < gap(m) ? o : m), undefined);
        if (q) q[3] = asks.indexOf(x) + 1;
      }
      if (spans.length && !exact?.arch) this.outward(() => { for (const [a, c, d, k] of spans) this.awning(a, c, head + lift, d, onAwning, k ? asks[k - 1] : undefined); });
    }
    if (behind && !this.overCanopy(behind)) behind.draw();
    this.plate?.();
    if (blade) this.blade(blade.u, blade.v, blade.h, blade.shape, onBlade && blade.shape !== 'round' ? ctl.w : undefined, FRONT + this.onTop);
    this.top = H;

    if (this.near && !garage && !noDoor) this.sidewalk(W, eL, eR);
    else if (this.near && !garage && st.patio) this.furnishFront(W, NaN, NaN);
  }
  exactPosters(list: ExactPoster[], [u0, v0, u1, v1]: [number, number, number, number], d: number) {
    const st = this.st;
    posterRects(list, u0, v0, u1, v1).forEach(([a, l, c, t], k) => {
      const p = list[k], neon = p.art === 'neon', decal = p.art === 'hours';
      const tile = this.cb.atlas.add(c - a, t - l, p.bg, (q, X, Y) => exactPoster(q, X, Y, st, p), neon || decal ? 3 : 2);
      if (neon || decal) tile.cut = true;
      this.cb.sign(tile, rectFace(a, l, c, t, d + (neon ? 0.008 : 0.001 * k)), neon ? [1.3, 0.8, 2] : [0.5, 0.2, 2]);
    });
  }

  exactTransom(a: number, c: number, y0: number, y1: number, d: number, fill: string, mark = '#b8454c', seed = 0, suite?: string) {
    transomPanel(this.b, a, c, y0, y1, d, fill);
    const tile = this.cb.atlas.add(c - a, y1 - y0, fill, (q, X, Y) => transomFace(q, X, Y, fill, mark, seed, suite), 1.5);
    this.cb.sign(tile, rectFace(a, y0, c, y1, d + 0.014), [0.4, 0.15, 2]);
  }

  bays: [number, number][] = [];
  ink?: Style; mute = false; shell?: Pin; onTop = 0; glassD: number = GLASS; lintel = Infinity; barsD = GLASS + 0.08;

  outward(fn: () => void) { if (this.onTop) this.b.with(this.b.f.sub(0, 0, this.onTop), fn); else fn(); }

  glaze(q: Placed, k?: number) {
    const behind = q === this.whole && rebuilt(q.fx.entry) ? roomsBehind(q.glass, this.room, q.v0) : () => this.room;
    for (const g of q.glass) {
      const treat = k ? undefined : this.treat, room = behind(g);
      if (!g.yaw) { this.cb.pane(g.u0, g.v0, g.u1, g.v1, g.d, room, this.cell(), this.tint(), this.light(k), ROOM.rz, this.st.seed, treat); continue; }
      const h = (g.u1 - g.u0) / 2;
      this.b.with(this.b.f.sub((g.u0 + g.u1) / 2, 0, g.d, -g.yaw), () => this.cb.pane(-h, g.v0, h, g.v1, 0, [-h - 0.3, room[1], h + 0.3, room[3]], this.cell(), this.tint(), this.light(k), ROOM.rz, this.st.seed, treat));
    }
  }

  whole?: Placed;
  onShell({ style, ctl, carrier: k, u = this.f.width / 2 }: Extra, named: boolean) {
    const W = this.whole!, f = this.f;
    if (k) {
      if (!named) return false;
      if (echoesName(f, style)) return true;
      if (k.nx * f.nx + k.nz * f.nz < 0.9) return false;
      const q = fitCarried(k, style, ctl), [cu, cd] = this.local([k.ox + k.tx * q.mid, k.oz + k.tz * q.mid]);
      return Math.abs(cd) < 1.5 && cu > W.u0 - 0.2 && cu < W.u1 + 0.2 && q.y - f.y < W.v1 - 0.1;
    }
    if (named) return true;
    const v = (ctl.y ?? 1.35) + this.gy(u, 0.8);
    return ctl.mount === 'window' && !W.glass.some((g) => u > g.u0 && u < g.u1 && v >= g.v0 - 0.1 && v < g.v1);
  }

  fittedOn(q: Placed) {
    const { fx, fit } = q, sc: P3 = [fit.sx, fit.sy, 1];
    if (q.glass.length) this.glassD = this.barsD = Math.max(...q.glass.map((g) => g.d));
    else this.glassD = this.barsD = FRONT + this.onTop;
    this.b.with(this.b.f.sub((q.u0 + q.u1) / 2, q.v0, 0), () => this.rig(fx, sc));
  }
  onDoor = false; top = 0;

  planBays(opens: string, pw: number, dL: number, dR: number, W: number, nth = 0) {
    const out: { a: number; c: number; k: string }[] = [], list = bays(opens), cut = nthDoor(list, nth);
    const lay = (l: { k: string; w: number }[], a: number, c: number) => {
      const total = l.reduce((t, q) => t + q.w, 0);
      if (c - a < 0.3) return;
      let u = a;
      for (const q of l.length ? l : [{ k: this.ctl.laid ? 's' : 'g', w: 1 }]) {
        const k = /[dD]/.test(q.k) ? 'g' : q.k === 'p' ? 's' : q.k, e = u + ((c - a) * q.w) / (total || 1), last = out[out.length - 1];
        if (last && last.k === k && Math.abs(last.c - u) < 1e-6) last.c = e; else out.push({ a: u, c: e, k });
        u = e;
      }
    };
    if (this.ctl.entryW !== undefined) {
      const side = Math.max(0, (this.ctl.entryW - (dR - dL)) / 2), k = list.find((q) => /^[gwf]$/.test(q.k))?.k ?? 'g';
      const L = dL - pw, R = W - pw - dR, gl = L - side < 0.4 ? L : side >= 0.4 ? side : 0, gr = R - side < 0.4 ? R : side >= 0.4 ? side : 0;
      const add = (a: number, c: number, kk: string) => { if (c - a > 0.05) out.push({ a, c, k: kk }); };
      add(pw, dL - gl, 's'); add(dL - gl, dL, k); add(dR, dR + gr, k); add(dR + gr, W - pw, 's');
    } else if (dL < 0) lay(list.filter((q) => !/d/i.test(q.k)), pw, W - pw);
    else if (cut < 0) { lay(list, pw, dL); lay([...list].reverse(), dR, W - pw); }
    else { lay(list.slice(0, cut), pw, dL); lay(list.slice(cut + 1), dR, W - pw); }
    return out;
  }

  glazeName([a, c]: number[], d: number, lo: number, hi: number) {
    const room = Math.max(0.4, c - a - 0.3), [w, h0] = this.sized(Math.min(room, 3), this.st.sub ? 0.65 : 0.5, room), h = Math.min(h0, 2.2);
    this.vinyl((a + c) / 2, Math.max(lo, Math.min(this.ctl.y ?? 1.35, Math.max(lo, hi - h))), w, h, d);
  }

  doorName(dL: number, dR: number, doorH: number, head: number, dd: number, stile: number, doorK?: Placed, overK?: Placed) {
    const ctl = this.ctl, dc = (dL + dR) / 2, dbl = dR - dL > 1.6, over = head - doorH - 0.2;
    if (ctl.y !== undefined && ctl.y >= doorH - 0.1 && over >= 0.25) {
      const h = Math.min(ctl.h ?? 0.4, over), w = Math.min(dR - dL - 0.2, ctl.w ?? signAspect(this.st) * h);
      return this.vinyl(dc, clamp(ctl.y, doorH + 0.1, head - 0.1 - h), w, h, (overK ? glassOf(overK) : dd) + 0.014);
    }
    const span = dR - dL - 2 * stile - 0.16;
    const aspect = signAspect(this.st), h = clamp(ctl.h ?? (aspect > 9 && !this.st.runs ? 0.5 : aspect > 5 ? 0.4 : 0.3), 0.15, 1), w = Math.min(span, ctl.w ?? aspect * h * 1.1);
    const v = clamp(ctl.y ?? 1.5, 0.45, doorH - 0.1 - stile - h);
    const leaf = doorK && dbl ? doorK.glass.filter((g) => g.u1 - g.u0 >= w + 0.06 && g.v0 <= v && g.v1 >= v + h).sort((p, q) => p.u0 - q.u0)[0] : undefined;
    if (leaf) { this.vinyl((leaf.u0 + leaf.u1) / 2, v, w, h, leaf.d + 0.014); return; }
    this.vinyl(dc, v, w, h, doorK && dbl ? Math.max(dd, doorK.fx.kit!.faceDepth ?? dd + 0.06) + 0.005 : dd + (dbl ? 0.075 : 0.014));
  }

  vinyl(mid: number, v: number, w: number, h: number, d: number) {
    this.lettered.push([mid - w / 2, v, mid + w / 2, v + h]);
    if (this.st.backing === true) { this.fascia(mid - w / 2, v, mid + w / 2, v + h, d + 0.03, 0.03, false, false); return; }
    const lift = (c: string) => { for (let i = 0; i < 12 && luma(c) < 0.5; i++) c = mixHex(c, '#ffffff', 0.15); return c; };
    const s0 = this.st, ink = (this.second ? undefined : parseColor(this.f.detail.fg)) ?? s0.fg;
    const backed = glassBacked(s0), st: Style = { ...s0, bg: backed ? '#262b30' : '#000000', fg: lift(ink), outline: s0.outline ?? '#101214', font: s0.font === 'thin' ? 'soft' : s0.font, runs: s0.runs?.map((q) => ({ ...q, color: q.color && lift(q.color) })) };
    const tile = this.cb.atlas.add(w, h, backed ? st.bg : st.fg, (x, X, Y) => drawGlassName(x, X, Y, st), 2.5);
    tile.cut = !backed;
    this.cb.sign(tile, rectFace(mid - w / 2, v, mid + w / 2, v + h, d), [0.8, 0.6, 1]);
  }

  treatment(kick: number, head: number, office: boolean): [number, number] | undefined {
    const { st, look, f } = this, lay = String(f.detail.layout ?? '');
    if (this.has(/full_height|vinyl/) || kick > 1) return undefined;
    if (st.kind === 'clinic' || lay === 'clinic') return look % 2 ? [2, head - 0.9] : [1, 1.35];
    if (office || st.kind === 'office' || st.kind === 'civic') return look % 3 === 0 ? [2, lerp(kick, head, 0.55)] : look % 3 === 1 ? [1, 1.2] : undefined;
    if (st.kind === 'salon') return look % 3 === 0 ? [1, 1.15] : look % 3 === 1 ? [2, head - 0.5] : undefined;
    if (st.kind === 'club') return [3, 0.9];
    if ((st.scene === 'dining' || st.scene === 'grill' || st.scene === 'spice' || st.scene === 'bar') && !st.observed) return look === 1 ? [1, Math.max(kick, 0.4) + 0.55] : look === 4 ? [3, 0.75] : undefined;
    return undefined;
  }

  threshold(dL: number, dR: number, dd: number, low: number) {
    const { b, f } = this, own = this.whole && doorstep(this.whole, dL, dR);
    if (this.whole && !own) return;
    let line = GLASS;
    if (own) { dL = own.u0; dR = own.u1; if (own.d !== undefined) { dd = own.d; line = dd + 0.05; } }
    const dc = (dL + dR) / 2, g = this.gy(dc, line + 0.43), sill: Paint = { c: '#6f7276', rough: 0.5, metal: 0.5 };
    b.box(sill, dL, -0.02, dd, dR, 0.01, line + 0.15, 'bd');
    if (g < -0.1) {
      const n = clamp(Math.ceil(-g / 0.17), 1, 6), rise = -g / n, tread = Math.min(0.3, Math.max(0.18, (f.clear - 1.2) / n)), from = Math.min(line, own?.d ?? line);
      this.pave(dL - 0.12, dR + 0.12, from, line + 0.55 + tread * (n - 1));
      for (let i = 0; i < n; i++) b.box(CONCRETE, dL - 0.12, Math.min(low, g - 0.3), from, dR + 0.12, -rise * i, line + 0.55 + tread * i, 'bd');
      if (this.near && n > 2) for (const u of [dL - 0.06, dR + 0.06]) {
        const e = line + 0.55 + tread * (n - 1);
        b.beam(METAL_DARK, [u, 0.9, line + 0.15], [u, 0.9, line + 0.5], 0.04); b.beam(METAL_DARK, [u, 0.9, line + 0.5], [u, g + 0.95, e], 0.04);
        b.box(METAL_DARK, u - 0.02, g, e - 0.02, u + 0.02, g + 0.95, e + 0.02, 'btd'); b.box(METAL_DARK, u - 0.02, 0, line + 0.48, u + 0.02, 0.9, line + 0.52, 'btd');
      }
      this.take(dc, line + 0.63, (dR - dL) / 2 + 0.3);
      return;
    }
    if (!this.near || f.clear < 1.5) return;
    const lawn = this.o.lawn?.(b.f.x(dc, 1.2), b.f.z(dc, 1.2));
    if (lawn) {
      let end = 1.5;
      while (end < Math.min(f.clear, 8) && this.o.lawn!(b.f.x(dc, end), b.f.z(dc, end))) end += 0.5;
      this.path(dL - 0.15, dR + 0.15, line + 0.03, end + 0.2);
    } else if (own?.mat !== false) layMat(b, (u, d) => this.gy(u, d), dL + 0.1, dR - 0.1, line + 0.18, line + 0.85);
  }

  path(u0: number, u1: number, d0: number, d1: number) {
    this.pave(u0, u1, d0, d1);
    const p: Paint = { c: '#a29e96', rough: 0.95 }, n = Math.max(1, Math.ceil((d1 - d0) / 1)), at = (u: number, d: number, k = 0.07): P3 => [u, this.gy(u, d) + k, d];
    for (let i = 0; i < n; i++) {
      const a = lerp(d0, d1, i / n), c = lerp(d0, d1, (i + 1) / n);
      this.b.face(p, at(u0, c), at(u1, c), at(u1, a), at(u0, a));
      this.b.face(p, at(u0, a, -0.2), at(u0, c, -0.2), at(u0, c), at(u0, a));
      this.b.face(p, at(u1, c, -0.2), at(u1, a, -0.2), at(u1, a), at(u1, c));
    }
  }

  door(dL: number, dR: number, doorH: number, head: number, dd: number, frame: Paint, traditional: boolean) {
    const { b, st, look } = this, dc = (dL + dR) / 2, dbl = dR - dL > 1.6, s = traditional ? 0.13 : look % 2 ? 0.06 : 0.1;
    b.box(frame, dL, doorH - 0.06, dd, dR, doorH + (head - doorH < 0.3 ? head - doorH : 0.06), dd + 0.1, 'blr');
    if (!this.near) return;
    const solid = !this.onDoor && !dbl && (st.kind === 'club' || ((st.kind === 'bar' || traditional) && look % 2 === 0 && this.has(/high_sill/)));
    const leaf: Paint = solid ? { ...WOOD(shade(luma(st.bg) < 0.3 ? st.bg : st.frame, -0.1)), rough: 0.5 } : frame;
    if (solid) {
      b.box(leaf, dL, 0, dd + 0.01, dR, doorH, dd + 0.06, 'btd');
      b.box({ c: '#39424a', rough: 0.1, metal: 0.6, glow: 0.6 }, dL + 0.36, 1.35, dd + 0.06, dR - 0.36, 1.9, dd + 0.07, 'b');
    } else {
      const leaves = dbl ? [[dL, dc], [dc, dR]] : [[dL + 0.04, dR - 0.04]];
      for (const [a, c] of leaves) { b.box(frame, a, 0, dd, a + s, doorH, dd + 0.07, 'btd'); b.box(frame, c - s, 0, dd, c, doorH, dd + 0.07, 'btd'); }
      b.box(frame, dL, doorH - 0.06 - s, dd, dR, doorH - 0.06, dd + 0.07, 'blrt');
      b.box(frame, dL, 0, dd, dR, traditional ? 0.4 : s > 0.08 ? 0.26 : 0.14, dd + 0.07, 'blrd');
      if (look === 3 && !this.onDoor) b.box(frame, dL, 0.95, dd, dR, 1.02, dd + 0.06, 'blr');
    }
    const hx = dbl ? dc : dR - 0.22;
    for (const k of dbl ? [-0.14, 0.14] : [0]) b.box(STEEL, hx + k - 0.018, 0.85, dd + 0.07, hx + k + 0.018, 1.45, dd + 0.13, 'b');
    const leaves = solid ? [{ u0: dL + 0.1, u1: dR - 0.1, v0: 1.05, v1: 1.35, d: dd + 0.06 }]
      : (dbl ? [[dL, dc], [dc, dR]] : [[dL + 0.04, dR - 0.04]]).map(([a, c]) => ({ u0: a + s, u1: c - s, v0: 0.4, v1: doorH - 0.06 - s, d: dd }));
    this.houseNumber(dc, doorH, head, dd, frame, leaves);
  }

  hems: number[][] = []; lettered: number[][] = []; plate?: () => void;
  overhang(fx: Fixture, u0: number, u1: number, v: number, sy = 1) {
    if (!fx.portal) this.hems.push([u0, u1, v + fx.min[1] * sy]);
  }

  houseNumber(dc: number, doorH: number, head: number, dd: number, frame: Paint, leaves: Placed['glass'], over?: Placed) {
    const { look, f, cb } = this;
    const num = typeof f.business.address === 'string' ? /^(\d{1,5}[A-Z]?)\s/.exec(f.business.address)?.[1] : undefined;
    if (num && head - doorH > 0.36 && look !== 2 && !(this.onDoor && (this.ctl.y ?? 0) >= doorH - 0.1)) {
      const c = luma(hexOf(frame)) < 0.3 ? hexOf(frame) : '#23262a', w = 0.16 + num.length * 0.13, v = doorH + 0.06 + Math.min(0.2, (head - doorH - 0.34) / 2);
      const g = over && paneAt(over, dc), m = g ? (g.u0 + g.u1) / 2 : dc, lo = g ? Math.max(v + 0.02, g.v0 + 0.03) : v + 0.02;
      if (over && (!g || g.u1 - g.u0 < w + 0.04 || g.v1 < lo + 0.22)) return;
      const draw = (x: number, y: number, d: number, k = 1) => cb.sign(cb.atlas.add(w * k, 0.2 * k, c, (q, X, Y) => drawNumber(q, X, Y, num, c), 1.5), rectFace(x - (w * k) / 2, y, x + (w * k) / 2, y + 0.2 * k, d + 0.02), [0.5, 0.1]);
      this.plate = () => {
        const ceiling = (x: number, half: number) => Math.min(Infinity, ...this.hems.filter(([a, b]) => a < x + half && b > x - half).map((q) => q[2] - 0.04));
        const free = (x: number, y: number, k: number) => !this.lettered.some(([a, b, e, t]) => a < x + (w * k) / 2 + 0.03 && e > x - (w * k) / 2 - 0.03 && b < y + 0.2 * k + 0.03 && t > y - 0.03);
        const top = ceiling(m, w / 2);
        if (lo + 0.2 <= top) return draw(m, lo, dd);
        const low = Math.min(lo, top - 0.2);
        if (low >= (g ? g.v0 + 0.03 : doorH + 0.08) && free(m, low, 1)) return draw(m, low, dd);
        const panes = [...leaves].sort((a, b) => b.v1 - a.v1 || a.u0 - b.u0);
        for (const least of [1.5, 1.05]) for (const q of panes) {
          const x = (q.u0 + q.u1) / 2, k = Math.min(1, (q.u1 - q.u0 - 0.06) / w);
          if (k < 0.6) continue;
          for (let y = Math.min(q.v1 - 0.06, ceiling(x, (w * k) / 2)) - 0.2 * k; y >= Math.max(q.v0 + 0.03, least) - 1e-6; y -= 0.04) if (free(x, y, k)) return draw(x, y, q.d, k);
        }
        draw(m, lo, dd);
      };
    }
  }

  roofs: number[][] = [];
  overCanopy({ c, v, w, h }: { c: number; v: number; w: number; h: number }) {
    const k = this.roofs.find(([a, b]) => a <= c && b >= c && b - a >= Math.min(w, 2.4));
    if (!k) return false;
    const [a, b, d, top] = k, eye = 1.7, street = 10;
    const hidden = top + ((top - eye) * (d - FRONT)) / Math.max(4, street - d) - v;
    if (hidden < h * 0.3) return false;
    const W = Math.min(w, b - a - 0.3), H = Math.min(h, 1.1), m = clamp(c, a + 0.15 + W / 2, b - 0.15 - W / 2);
    if (this.st.backing !== false && (this.st.sign === 'painted' || this.st.sign === 'lightbox')) {
      for (const u of [m - W / 2 + 0.3, m + W / 2 - 0.3]) this.b.box(METAL_DARK, u - 0.02, top, d - 0.12, u + 0.02, top + 0.15, d - 0.08);
      this.fascia(m - W / 2, top + 0.12, m + W / 2, top + 0.12 + H, d - 0.04, 0.12, false, false);
    } else this.standing(m - W / 2, top, m + W / 2, H, d - 0.02);
    return true;
  }

  standing(u0: number, v0: number, u1: number, h: number, d: number) {
    this.b.box(METAL_DARK, u0 + 0.1, v0, d - 0.1, u1 - 0.1, v0 + 0.05, d - 0.03);
    const was = this.st;
    if (was.backing === true) for (const u of [u0 + 0.3, u1 - 0.3]) this.b.box(METAL_DARK, u - 0.02, v0, d - 0.09, u + 0.02, v0 + 0.15, d - 0.05);
    if (was.backing === true) { this.fascia(u0, v0 + 0.12, u1, v0 + 0.12 + h, d - 0.02, 0.12, false, false); return; }
    if (was.sign === 'painted' || was.sign === 'lightbox' || was.sign === 'marquee') this.st = { ...was, sign: 'channel', marquee: undefined };
    const tile = this.bareSign(u0, v0, u1, v0 + h, d - 0.08, false);
    this.st = was;
    const k = d - 0.12;
    this.cb.sign(tile, (p) => p.quad([u1, v0, k], [u0, v0, k], [u0, v0 + h, k], [u1, v0 + h, k]), [0.15, 0, 2], 0.28);
  }

  entryCanopy(u0: number, u1: number, head: number, h: number, depth: number, asked = false) {
    this.shade.push([u0, u1, FRONT + depth, head]);
    const { b, st } = this, d = FRONT + depth, v0 = Math.max(asked ? 2.3 : 2.5, head), v1 = v0 + Math.min(h, asked ? 2 : 0.8), body: Paint = { c: asked && st.awning === 'none' ? parseColor(this.f.detail.awningColor) ?? shade(st.bg, -0.2) : st.awningColor, rough: 0.45, metal: 0.5, surf: SURF.metal };
    this.hems.push([u0, u1, v0]);
    if (asked && this.ctl.top) {
      const lh = this.ctl.h ?? Math.max(h, 0.7), lw = Math.min(u1 - u0 - 0.1, this.ctl.w ?? Math.max(1.5, signAspect(st) * lh)), c = (u0 + u1) / 2;
      b.box(body, u0, v0, 0, u1, v0 + 0.2, d);
      b.box({ ...WOOD('#8a6444'), glow: 0.25 }, u0 + 0.08, v0 - 0.01, FRONT, u1 - 0.08, v0, d - 0.08, 'btlr');
      for (let u = u0 + 0.8; u < u1 - 0.4; u += 1.4) b.disc({ c: '#fff0d0', glow: 5, day: 0.3 }, [u, v0 - 0.015, FRONT + depth / 2], [1, 0, 0], [0, 0, 1], 0.08, 8);
      this.standing(c - lw / 2, v0 + 0.2, c + lw / 2, lh, d - 0.02);
      return;
    }
    b.box(body, u0, v0, 0, u1, v1, d);
    b.box({ ...WOOD('#8a6444'), glow: 0.25 }, u0 + 0.08, v0 - 0.01, FRONT, u1 - 0.08, v0, d - 0.08, 'btlr');
    const half = Math.min(u1 - u0 - 0.16, (asked && this.ctl.w) || Infinity) / 2, mc = (u0 + u1) / 2;
    this.fascia(mc - half, v0 + 0.05, mc + half, v1 - 0.05, d + 0.02, 0.02);
    for (let u = u0 + 0.8; u < u1 - 0.4; u += 1.4) b.disc({ c: '#fff0d0', glow: 5, day: 0.3 }, [u, v0 - 0.015, FRONT + depth / 2], [1, 0, 0], [0, 0, 1], 0.08, 8);
    if (depth > 1.5) {
      const s = { ...st, text: shortName(st), sub: undefined, icon: 'none' as const }, w = depth - 0.3, t = this.cb.atlas.add(w, v1 - v0 - 0.1, fasciaBleed(s), (c, X, Y) => drawFascia(c, X, Y, s));
      this.cb.sign(t, (p) => {
        p.quad([u1 + 0.01, v0 + 0.05, d - 0.15], [u1 + 0.01, v0 + 0.05, FRONT + 0.15], [u1 + 0.01, v1 - 0.05, FRONT + 0.15], [u1 + 0.01, v1 - 0.05, d - 0.15]);
        p.quad([u0 - 0.01, v0 + 0.05, FRONT + 0.15], [u0 - 0.01, v0 + 0.05, d - 0.15], [u0 - 0.01, v1 - 0.05, d - 0.15], [u0 - 0.01, v1 - 0.05, FRONT + 0.15]);
      }, glowOf(st));
    }
  }

  spill(a: number, c: number) {
    const depth = Math.min(4.5, this.f.clear + 1.2); if (depth < 0.8) return;
    const colr = this.cast ?? (this.st.scene === 'bar' ? mixHex('#ff9a4a', this.st.fg, 0.3) : this.st.warm ? '#ffbf78' : '#cfe0ff');
    const u0 = a - 0.6, u1 = c + 0.6, y = (u: number, d: number) => this.gy(u, d) + 0.1;
    const m = (a + c) / 2;
    this.cb.haloQuad([u0 + 0.4, y(m, 0.4), 0.3], [u1 - 0.4, y(m, 0.4), 0.3], [u1 + 0.4, y(m, depth), depth], [u0 - 0.4, y(m, depth), depth], colr, this.cast ? 0.2 : 0.13, 1);
  }

  dress(bays: [number, number][], kick: number, head: number, office: boolean) {
    const { st, r, cb } = this, d = this.glassD + 0.012, i = Math.floor(r() * bays.length), v1 = Math.min(head - 0.45, 1.95);
    if (this.ctl.mount === 'window' || this.ctl.mount === 'door') return;
    const hand = st.neon !== undefined || st.posters !== undefined;
    const vinyl = st.posters || st.neon ? false : this.has(/vinyl/) || (!st.observed && !hand && !this.has(/plain/) && (office || st.kind === 'clinic' || st.kind === 'bank' || (st.kind === 'salon' && r() < 0.5)));
    const neon = st.neon ?? (st.neonWindow && !office && !this.has(/vinyl/) && st.sign !== 'marquee');
    if (neon) {
      const [a, c] = bays[i], w = Math.min(0.75, c - a - 0.3), m = (a + c) / 2, v = v1;
      if (w > 0.4) cb.sign(cb.atlas.add(w, w / 2, '#0b0b0e', (x, W, H) => drawNeon(x, W, H, st), 1.6), rectFace(m - w / 2, v, m + w / 2, v + w / 2, d), [2.2, 1.0, 0.2], 0.4, r() < 0.3 ? 1 + r() * 9 : 0);
    }
    const j = vinyl && !neon && this.has(/vinyl/) ? bays.reduce((best, q, k) => (q[1] - q[0] > bays[best][1] - bays[best][0] ? k : best), 0) : (i + 1) % bays.length, [a, c] = bays[j], m = (a + c) / 2;
    if (vinyl && (j !== i || !neon)) {
      const w = Math.min(c - a - 0.12, 2.4), h = 0.42;
      if (w > 0.7) cb.sign(cb.atlas.add(w, h, '#333333', (x, W, H) => drawVinyl(x, W, H, st)), rectFace(m - w / 2, 1.3, m + w / 2, 1.3 + h, d), [0.7, 0.25]);
    } else if (!vinyl && (j !== i || !neon) && c - a > 0.9) {
      const forced = st.posters ?? this.has(/poster|menu_in/);
      if (forced || (st.posters === undefined && !this.has(/plain/) && r() < (st.observed ? 0.5 : 1) * (FOOD.has(st.kind) || ['apparel', 'store', 'electronics', 'gym'].includes(st.kind) ? 0.5 : 0.2))) {
        const [w, h] = [[0.56, 0.78], [0.46, 0.64], [0.7, 0.5]][this.look % 3], v = Math.min(Math.max(kick + 0.2, [0.9, 1.15, 1.0][this.look % 3]), head - h - 0.1), off = (r() - 0.5) * Math.max(0, c - a - w - 0.3) * 0.7;
        const poster = (n: number) => cb.atlas.add(w, h, '#555555', (x, W, H) => drawPoster(x, W, H, st, n), 1.3);
        cb.sign(poster(0), rectFace(m + off - w / 2, v, m + off + w / 2, v + h, d), [0.6, 0.25]);
        if (forced) {
          const k = bays.map((_, k) => k).filter((k) => k !== i && k !== j && bays[k][1] - bays[k][0] > w + 0.2).sort((p, q) => Math.abs(q - j) - Math.abs(p - j))[0];
          if (k !== undefined) { const q = (bays[k][0] + bays[k][1]) / 2; cb.sign(poster(1), rectFace(q - w / 2, v, q + w / 2, v + h, d), [0.6, 0.25]); }
        }
      }
    }
  }

  barberPole(u: number) {
    const fx = this.fx('barber_pole');
    if (fx && this.put(fx, u, 1.35, FRONT)) return;
    for (let i = 0; i < 12; i++) this.b.cyl({ c: ['#f4f4f4', '#c8202a', '#f4f4f4', '#1f3f9a'][i % 4], rough: 0.3, glow: 1.2, day: 0.2 }, u, FRONT + 0.14, 1.4 + i * 0.06, 1.46 + i * 0.06, 0.07, 0.07, 8, false);
    this.b.blob(STEEL, u, 2.15, FRONT + 0.14, 0.08, 0.07, 0.08, 8); this.b.blob(STEEL, u, 1.38, FRONT + 0.14, 0.08, 0.06, 0.08, 8);
    this.b.box(METAL_DARK, u - 0.02, 1.7, FRONT, u + 0.02, 1.8, FRONT + 0.1);
  }

  marquee(W: number, head: number, H: number, at: number) {
    const c = this.ctl, mq = this.st.marquee, stock = !mq && this.st.bladeSet === undefined && !c.w && !c.h && !c.awningD;
    const w = Math.min(W - 0.4, c.w ? c.w + 0.2 : 8), mid = clamp(at, w / 2 + 0.2, Math.max(w / 2 + 0.2, W - w / 2 - 0.2)), u0 = mid - w / 2, u1 = mid + w / 2, d = c.awningD ? FRONT + c.awningD : clamp(this.f.clear - 0.4, 0.8, 2.2);
    const v0 = Math.max(head - 0.2, 2.55), rim = mq?.stripe ? 0.26 : 0.14, v1 = v0 + (c.h ? c.h + 2 * rim : Math.max(1.15, H - head + 0.1) + 2 * (rim - 0.14));
    this.hems.push([u0, u1, v0]);
    if ((stock || this.filled.has('fascia')) && this.mainSign(mid, v0, w, v1 - v0, FRONT - 0.05, W - 0.4, 'marquee')) return;
    const body = painted(mq?.body ?? this.st.bg, 0.4);
    this.b.box(body, u0, v0, 0, u1, v1, d);
    if (mq?.stripe) for (const y of [v0 + 0.07, v1 - 0.15]) this.b.box({ ...painted(mq.stripe, 0.4), glow: 0.5 }, u0 - 0.012, y, 0, u1 + 0.012, y + 0.08, d + 0.012, 'btd');
    this.b.box({ c: '#ffe6b0', glow: 1.5, day: 0.2 }, u0 + 0.1, v0 - 0.01, 0.2, u1 - 0.1, v0, d - 0.1, 'bt');
    this.fascia(u0 + 0.1, v0 + rim, u1 - 0.1, v1 - rim, d + 0.03, 0.03);
    if (d > 1.2) {
      const sw = d - 0.4, sh = v1 - v0 - 2 * rim, st = { ...this.st, text: shortName(this.st), ...(mq ? { sub: undefined } : {}) };
      const t = this.cb.atlas.add(sw, sh, fasciaBleed(st), (c, X, Y) => drawFascia(c, X, Y, st));
      this.cb.sign(t, (p) => {
        p.quad([u1 + 0.01, v0 + rim, d - 0.15], [u1 + 0.01, v0 + rim, 0.25], [u1 + 0.01, v1 - rim, 0.25], [u1 + 0.01, v1 - rim, d - 0.15]);
        p.quad([u0 - 0.01, v0 + rim, 0.25], [u0 - 0.01, v0 + rim, d - 0.15], [u0 - 0.01, v1 - rim, d - 0.15], [u0 - 0.01, v1 - rim, 0.25]);
      }, glowOf({ ...st, sign: 'marquee' }));
    }
    if (this.near && !mq?.stripe) for (let x = u0 + 0.1; x < u1; x += 0.25) for (const y of [v0 + 0.06, v1 - 0.06]) this.b.box({ c: '#ffd890', glow: 4, day: 0.5 }, x - 0.03, y - 0.03, d, x + 0.03, y + 0.03, d + 0.04, 'blrtd');
    const up = this.st.bladeSet && this.st.blade !== 'none' ? this.st.blade : 'tall';
    if (this.st.bladeSet !== false && !this.filled.has('blade_sign') && (this.st.bladeSet ? this.f.top > v1 + 1 : this.f.top > v1 + 2.4 && this.f.business.sign?.blade !== false)) this.blade(mid, v1 + 0.05, up === 'tall' ? Math.min(3, this.f.top - v1 - 0.3) : 0.8, up);
  }

  clothStyle(from = this.st, keep = false): Style {
    const bg = this.st.awningColor;
    return { ...from, vertical: undefined, bg, fg: keep || contrast(from.fg, bg) > 2.2 ? from.fg : readableOn(bg), sign: ['marquee', 'lightbox', 'painted'].includes(from.sign) ? 'channel' : from.sign, marquee: undefined };
  }
  clothName(u0: number, u1: number, v0: number, v1: number, d: number, [st, want, at]: Ink) {
    const w = Math.min(u1 - u0 - 0.2, want ?? 12), m = clamp(at ?? (u0 + u1) / 2, u0 + 0.1 + w / 2, u1 - 0.1 - w / 2);
    this.cb.sign(this.cb.atlas.add(w, v1 - v0, st.bg, (c, X, Y) => drawFascia(c, X, Y, st), 1.2), rectFace(m - w / 2, v0, m + w / 2, v1, d), [0.7, 0.03, 0.15]);
  }
  slopeName(u0: number, u1: number, prof: [number, number][], [st, want, spot]: Ink) {
    const n = prof.length - 1, k0 = n > 1 ? Math.ceil(n * 0.3) : 0;
    const at = (t: number): [number, number] => {
      const q = lerp(k0, n, t), i = Math.min(n - 1, Math.floor(q)), [a, b] = [prof[i], prof[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [lerp(a[0], b[0], q - i) + ((a[1] - b[1]) / l) * 0.012, lerp(a[1], b[1], q - i) + ((b[0] - a[0]) / l) * 0.012];
    };
    let len = 0;
    for (let i = k0; i < n; i++) len += Math.hypot(prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]);
    const a0 = prof[k0], a1 = prof[n], rise = (a0[1] - a1[1]) * 0.84, h = Math.max(rise + (a1[0] - a0[0]) * 0.84 * 0.15, len * 0.4), w = Math.min(u1 - u0 - 0.3, want ?? signAspect(st) * h * 1.1, 12), m = clamp(spot ?? (u0 + u1) / 2, u0 + 0.15 + w / 2, u1 - 0.15 - w / 2);
    const tile = this.cb.atlas.add(w, h, st.fg, (c, X, Y) => drawBare(c, X, Y, st), 1.4);
    tile.cut = true;
    const N = n - k0, pts = Array.from({ length: N + 1 }, (_, i) => at(lerp(0.92, 0.08, i / N)));
    this.cb.sign(tile, (s) => { for (let i = 0; i < N; i++) s.strip([m - w / 2, pts[i][1], pts[i][0]], [m + w / 2, pts[i][1], pts[i][0]], [m + w / 2, pts[i + 1][1], pts[i + 1][0]], [m - w / 2, pts[i + 1][1], pts[i + 1][0]], i / N, (i + 1) / N); }, [0.7, 0.03, 2]);
  }

  awning(u0: number, u1: number, head: number, depth: number, main = false, ask?: Extra) {
    const gap = this.gaps.find(([a, c]) => a < u1 && c > u0);
    if (gap) { this.awning(u0, gap[0], head, depth, main, ask); this.awning(gap[1], u1, head, depth, main, gap[0] - u0 >= 1 ? undefined : ask); return; }
    main &&= !this.named;
    const { b, st } = this; u0 = Math.max(0.05, u0); u1 = Math.min(this.f.width - 0.05, u1);
    if (u1 - u0 < 1) return;
    const d0 = FRONT - 0.05, d1 = d0 + depth, ctl = this.ctl, cloth = st.cloth, wrap = ctl.wrap;
    const kl = wrap?.runL && u0 < 0.1 ? wrap.l! : 0, kr = wrap?.runR && u1 > this.f.width - 0.1 ? wrap.r! : 0;
    if (kl) u0 = 0;
    if (kr) u1 = this.f.width;
    const L = (d: number) => u0 - kl * d, R = (d: number) => u1 + kr * d;
    let front: Ink | undefined, slope: Ink | undefined, asked = main ? ctl.h : undefined;
    const sloped = st.awning !== 'canopy';
    if (main || cloth?.each) {
      const own: Ink = [this.clothStyle(cloth?.style, cloth?.ink), main ? ctl.w : undefined];
      if (sloped && cloth?.on === 'slope') slope = own; else front = own;
    }
    if (ask) {
      const up = sloped && !!ask.ctl.slope, more: Ink = [this.clothStyle(ask.style, !!ask.ctl.ink), ask.ctl.w ?? (ask.u !== undefined && !up ? signAspect(ask.style) * (ask.ctl.h ?? 0.35) * 1.3 : undefined), ask.u];
      if (up) slope = more; else { front = more; if (!main) asked = ask.ctl.h; }
    }
    const ink = front ?? slope;
    if (main) this.named = true;
    const offered = st.awning !== 'none' && !wrap && !ctl.squat && ctl.mount !== 'hidden' ? this.fx(...AWNING_TYPE[st.awning]) : undefined;
    const plainCloth = !main && !ink && !cloth;
    const hung = offered && (plainCloth || ink) && (!ctl.awningD || chosenFor(offered, this.f)) ? fitAwning(offered, this.f, !sloped, u0, u1, head, depth, !!ctl.awningD, front, slope) : undefined;
    const fx = hung && offered;
    this.shade.push([u0, u1, d1, head]);
    if (fx && hung) {
      const { v, sy, sz } = hung;
      this.mute = hung.ink.length > 0;
      const done = this.span(fx, u0, u1, d0, () => v, sy, sz);
      this.mute = false;
      if (done) for (const [[ist, want, spot], q] of hung.ink) {
        const { c, face } = across(fx, q, u0, u1, want ?? Math.max(1.4, signAspect(ist) * q.size[1] * sy * 1.15), spot);
        this.ink = ist; this.b.with(b.f.sub(c, v, d0), () => this.letter(fx, face, [1, sy, sz])); this.ink = undefined;
      }
      if (done) { if (!sloped) this.roofs.push([u0, u1, d0 + depthOf(fx) * sz, v + heightOf(fx) * sy]); this.overhang(fx, u0, u1, v, sy); return; }
    }
    if (st.awning === 'canopy') {
      const v = wrap?.lip ?? head - 0.1, m: Paint = { c: st.awningColor, rough: 0.45, metal: 0.5, surf: SURF.metal };
      this.hems.push([u0, u1, v]);
      const t = wrap?.val ?? (front ? clamp(asked ?? (main ? 0.5 : 0.35), main ? 0.3 : 0.2, 1.2) : 0.14);
      if (kl || kr) {
        const A0 = d0;
        b.face(m, [L(d1), v, d1], [R(d1), v, d1], [R(d1), v + t, d1], [L(d1), v + t, d1]);
        b.face(m, [L(d1), v + t, d1], [R(d1), v + t, d1], [R(A0), v + t, A0], [L(A0), v + t, A0]);
        b.face({ ...WOOD('#8a6444'), glow: 0.25 }, [L(A0), v, A0], [R(A0), v, A0], [R(d1), v, d1], [L(d1), v, d1]);
        if (!kl) b.face(m, [u0, v, A0], [u0, v, d1], [u0, v + t, d1], [u0, v + t, A0]);
        if (!kr) b.face(m, [u1, v, d1], [u1, v, A0], [u1, v + t, A0], [u1, v + t, d1]);
      } else {
        b.box(m, u0, v, d0, u1, v + t, d1);
        b.box({ ...WOOD('#8a6444'), glow: 0.25 }, u0 + 0.06, v - 0.01, d0, u1 - 0.06, v, d1 - 0.06, 'bt');
      }
      this.roofs.push([u0, u1, d1, v + t]);
      if (front) this.clothName(L(d1), R(d1), v + 0.03, v + t - 0.03, d1 + 0.006, front);
      if (this.near) {
        if (depth > 1.4 && v + 1.1 < this.f.top) for (const u of [u0 + 0.1, u1 - 0.1]) b.beam(METAL_DARK, [u, v + 1.1, d0], [u, v + 0.12, d1 - 0.1], 0.025);
        for (let u = u0 + 0.8; u < u1 - 0.4; u += 1.6) b.disc({ c: '#fff0d0', glow: 5, day: 0.3 }, [u, v - 0.015, (d0 + d1) / 2], [1, 0, 0], [0, 0, 1], 0.07, 8);
      }
      return;
    }
    const tall = main && !!front && !(cloth?.on === 'slope');
    let val = tall ? clamp(this.ctl.h ?? 0.55, 0.3, 1) : front ? clamp(asked ?? 0.35, 0.2, 1) : 0.22, drop = slope ? (main ? clamp(ctl.h ?? (depth > 1.4 ? 1.3 : 1), 0.5, 1.8) : clamp(depth * 0.7, 0.5, 1)) : main ? 0.35 : clamp(head - 2.45, 0.25, 0.55), vT = tall ? Math.max(head + 0.02, 2.15 + drop + val) : head + 0.02;
    if (cloth && main && slope) vT = Math.max(vT, 2.2 + drop + val);
    else if (cloth && !tall) { drop = clamp(vT - 2.1 - val, 0.25, drop); vT = Math.max(vT, 2.1 + drop + val); }
    if (ctl.squat) { drop = Math.min(drop, 0.2); val = Math.min(val, 0.45); vT = Math.max(head + 0.02, Math.min(2.05 + drop + val, this.f.top + 0.1)); }
    if (wrap) ({ val, drop, lip: vT } = wrap);
    const vB = vT - drop;
    this.hems.push([u0, u1, vB - val]);
    const A = fabric(st.awningColor, 0.05), C = fabric(st.stripe ?? STRIPE, 0.05);
    const under: Paint = { ...fabric(shade(st.awningColor, -0.45), 0.2) };
    const prof: [number, number][] = st.awning === 'dome' ? Array.from({ length: this.near ? 7 : 4 }, (_, i): [number, number] => { const t = (i / (this.near ? 6 : 3)) * Math.PI / 2; return [d0 + Math.sin(t) * depth, vB + Math.cos(t) * (drop + 0.05)]; }) : [[d0, vT], [d1, vB]];
    if (st.awning === 'dome') prof[0] = [d0, vT];
    const stripes = st.awning === 'striped' && this.near ? Math.max(3, Math.round((u1 - u0) / 0.3) | 1) : 1;
    for (let s = 0; s < stripes; s++) {
      const at = (q: number, d: number) => lerp(L(d), R(d), q / stripes), p = s % 2 ? C : A;
      for (let i = 0; i + 1 < prof.length; i++) {
        const [da, va] = prof[i], [db, vb] = prof[i + 1], a = at(s, db), c = at(s + 1, db), e = at(s, da), g = at(s + 1, da);
        b.face(p, [a, vb, db], [c, vb, db], [g, va, da], [e, va, da]);
        b.face(under, [c, vb - 0.015, db], [a, vb - 0.015, db], [e, va - 0.015, da], [g, va - 0.015, da]);
      }
      if (front && stripes > 1) { if (!s) b.face(A, [L(d1), vB - val, d1], [R(d1), vB - val, d1], [R(d1), vB, d1], [L(d1), vB, d1]); continue; }
      b.face(p, [at(s, d1), vB - val, d1], [at(s + 1, d1), vB - val, d1], [at(s + 1, d1), vB, d1], [at(s, d1), vB, d1]);
    }
    b.face(under, [R(d1), vB - val, d1 - 0.01], [L(d1), vB - val, d1 - 0.01], [L(d1), vB, d1 - 0.01], [R(d1), vB, d1 - 0.01]);
    if (st.awning !== 'open') {
      const ring: [number, number][] = [[d0, vB - val], ...prof, [d1, vB - val]];
      for (let i = 1; i + 1 < ring.length; i++) {
        const q = (k: number, u: number): P3 => [u, ring[k][1], ring[k][0]];
        if (!kr) b.tri(A, q(0, u1), q(i, u1), q(i + 1, u1));
        if (!kl) b.tri(A, q(0, u0), q(i + 1, u0), q(i, u0));
      }
    } else if (this.near) for (const u of [u0 + 0.05, u1 - 0.05]) b.beam(METAL_DARK, [u, vB - 0.02, d0], [u, vB - 0.02, d1 - 0.02], 0.025);
    if (slope) this.slopeName(u0, u1, prof, slope);
    if (front) this.clothName(L(d1), R(d1), vB - val + 0.02, vB - 0.01, d1 + 0.006, front);
    else if (!ink && !cloth && this.near && stripes === 1 && u1 - u0 > 2 && !namedAbove(this.f, this.o.fixtures, this.o.lod) && ((!this.ctl.mount && this.has(/sign:awning/)) || (!this.ctl.mount && !this.has(/plain/) && this.r() < 0.6))) {
      const w = Math.min(u1 - u0 - 0.4, Math.max(1.4, signAspect(st, false) * val * 1.3)), m = (u0 + u1) / 2;
      if (!this.signsOver) this.cb.sign(this.cb.atlas.add(w, val, st.awningColor, (c, W, H) => drawValance(c, W, H, st), 1.5), rectFace(m - w / 2, vB - val, m + w / 2, vB, d1 + 0.006), [0.5, 0, 0.25], 0.7);
    }
  }

  bladeStyle(): Style {
    const st0 = this.st, bb = st0.bladeBg, ink = st0.bladeFg ?? st0.fg;
    return bb ? { ...st0, bg: bb, fg: contrast(ink, bb) < 2.5 ? readableOn(bb) : ink } : st0.livery ? { ...st0, ...st0.livery, livery: undefined } : st0;
  }

  blade(u: number, v0: number, h: number, shape: 'round' | 'rect' | 'tall', wide?: number, foot = FRONT) {
    const fx = this.ctl.mount === 'blade' ? undefined : this.bladeModel(shape);
    if (fx && !this.st.marquee) { const k = Math.min(1, Math.max(0.6, (this.f.top - v0 + 0.5) / heightOf(fx))); if (this.put(fx, u, v0, foot, 0, [k, k, k])) return; }
    const st = this.bladeStyle();
    const { b } = this, w = wide ?? (shape === 'tall' ? tallW(st) : shape === 'round' ? h : 0.95), t = shape === 'tall' ? 0.1 : 0.045;
    const d0 = foot + 0.3, d1 = d0 + w, edge = painted(shade(st.bg, -0.4), 0.4);
    const lit = glowOf(st, st.sign === 'marquee' || st.sign === 'lightbox' ? 'channel' : st.sign);
    const tile = this.cb.atlas.add(w, h, st.bg, (c, W, H) => drawBlade(c, W, H, st, shape), 1.3);
    if (shape === 'round') {
      const cd = (d0 + d1) / 2, cv = v0 + h / 2, R = h / 2, N = this.near ? 16 : 10;
      b.prismU(edge, u - t, u + t, Array.from({ length: N }, (_, i): [number, number] => [cd + Math.cos((i / N) * Math.PI * 2) * R, cv + Math.sin((i / N) * Math.PI * 2) * R]), true);
      this.cb.sign(tile, (p) => { p.disc([u + t, cv, cd], [0, 0, -1], [0, 1, 0], R); p.disc([u - t, cv, cd], [0, 0, 1], [0, 1, 0], R); }, lit);
    } else {
      b.box(edge, u - t, v0, d0, u + t, v0 + h, d1, 'lr');
      this.cb.sign(tile, (p) => {
        p.quad([u + t, v0, d1], [u + t, v0, d0], [u + t, v0 + h, d0], [u + t, v0 + h, d1]);
        p.quad([u - t, v0, d0], [u - t, v0, d1], [u - t, v0 + h, d1], [u - t, v0 + h, d0]);
      }, lit);
    }
    if (shape === 'tall') for (const v of [v0 + 0.2, v0 + h - 0.2]) b.box(METAL_DARK, u - 0.03, v, -0.05, u + 0.03, v + 0.06, d0);
    else {
      const top = v0 + h + 0.08, brace = this.near && (top + 0.32 < this.f.top || foot < 0.1);
      b.box(METAL_DARK, u - 0.02, top, -0.05, u + 0.02, top + 0.04, d1 + 0.05);
      if (brace) b.beam(METAL_DARK, [u, top + 0.28, Math.min(0.1, foot)], [u, top + 0.03, d0 + w * 0.6], 0.02);
      if (this.near) { for (const d of [d0 + w * 0.3, d1 - w * 0.3]) b.box(METAL_DARK, u - 0.01, v0 + h - 0.08, d, u + 0.01, top, d + 0.02, 'td'); b.box(METAL_DARK, u - 0.05, top - 0.06, -0.05, u + 0.05, top + (brace ? 0.32 : 0.1), foot + 0.08); }
    }
  }


  second = false;
  sized(w: number, h: number, maxW = Infinity): [number, number] { return sizeFor(this.st, this.ctl, w, h, maxW); }

  footAt(u: number, v: number) { return isShop(this.f) && u > -0.1 && u < this.f.width + 0.1 && v < this.top - 0.1 ? FRONT : 0; }

  wallBlade(u?: number) {
    if (!this.second && this.filled.has('blade_sign')) return;
    const { f, st, ctl } = this, own = ctl.mount === 'blade', [shape, w, h] = bladeSize(st, ctl, own), k = own ? f.carrier : undefined;
    const hang = (at: number, v: number, d: number) => { this.blade(at, v, h, shape, w, d); if (!this.second && v < 8) this.lamp(at, v + h / 2, d + 1.8, this.glowCol()); };
    if (k) {
      const y = Math.max(k.ground, ctl.y !== undefined ? k.ground + ctl.y : k.y ?? k.ground + 2.6), fr = new Frame().set(k.ox, y, k.oz, k.tx, k.tz, k.nx, k.nz);
      const [cu, cd] = this.local([fr.x(k.mid, 0), fr.z(k.mid, 0)]), near = k.nx * f.nx + k.nz * f.nz > 0.95 && Math.abs(cd) < 0.6;
      this.b.with(fr, () => hang(k.mid, 0, near ? Math.max(0, this.footAt(cu, y - f.y) - cd) : 0));
      return;
    }
    const at = u ?? (ctl.bladeAt !== undefined ? bladeU(ctl.bladeAt, f.width, 0.15) : f.width / 2);
    const v = own && ctl.y !== undefined ? ctl.y + this.gy(at, 0.8) : clamp(f.top - h - 0.3, 2.4, Math.max(2.6, this.top));
    hang(at, v, this.footAt(at, v));
  }

  absorbed = new Set<Carrier>();
  covered(x: Extra) {
    const { style, ctl, carrier: k } = x, L = this.o.fixtures, f = this.f, W = this.whole;
    if (W) {
      const keep = W.fx.kit!.extras;
      if (keep === false || (keep === undefined && this.onShell(x, W.fx.slots.includes('fascia') || W.fx.faces.length > 0))) return true;
    }
    if (ctl.deferred) return !!L && L.list.namers(f).some((fx) => L.cost(fx, this.o.lod) > 0);
    if (k && this.absorbed.has(k)) return true;
    if (!k || k.edge || ctl.mount !== 'wall' || !this.filled.has('fascia') || !echoesName(f, style)) return false;
    const { mid, y, w, h } = fitCarried(k, style, ctl);
    return this.cb.spots.some((s) => {
      if (s.owner !== f.index || !s.fx.oneOff || !s.fx.wall || !s.fx.slots.includes('fascia') || -Math.sin(s.yaw) * k.nx - Math.cos(s.yaw) * k.nz < 0.9) return false;
      const dx = s.x - k.ox, dz = s.z - k.oz, u = dx * k.tx + dz * k.tz;
      return Math.abs(dx * k.nx + dz * k.nz) < 1.5 && Math.abs(u - mid) < (w + widthOf(s.fx) * s.scale[0]) / 2 && s.y < y + h + JOIN && s.y + heightOf(s.fx) * s.scale[1] > y - JOIN;
    });
  }

  extra({ style, ctl, carrier, u = 0 }: Extra) {
    if (ctl.mount === 'awning') return;
    const { f } = this, keep = [this.st, this.ctl, f, this.filled] as const;
    this.st = style; this.ctl = ctl; this.f = { ...f, carrier }; this.filled = new Set(); this.second = true;
    if (ctl.mount === 'blade') this.wallBlade(u);
    else if (carrier) this.carried(carrier);
    else {
      const [w, h] = this.sized(Math.min(3, signAspect(style) * 0.5), style.sub ? 0.65 : 0.5), v = (ctl.y ?? 1.35) + this.gy(u, 0.8);
      const pane = isShop(f) && v < this.top ? this.bays.find(([a, c]) => u - w / 2 > a && u + w / 2 < c) : undefined;
      this.vinyl(u, v, w, h, this.footAt(u, v) ? (pane ? this.glassD + 0.014 : this.barsD + 0.01) : 0.2);
    }
    [this.st, this.ctl, this.f, this.filled] = keep; this.second = false;
  }

  carried(k: Carrier) {
    const f = this.f, st = this.st, { mid, y, w, h } = fitCarried(k, st, this.ctl), u0 = mid - w / 2, u1 = mid + w / 2;
    const base = new Frame().set(k.ox, y, k.oz, k.tx, k.tz, k.nx, k.nz), home = this.b.f;
    this.b.with(base, () => {
      const thick = st.sign === 'lightbox' ? 0.2 : 0.1;
      if (k.edge) {
        if (this.filled.has('fascia')) return;
        if (this.ctl.top) { this.standing(u0, 0, u1, h, -0.08); return; }
        if (this.bare) { this.bareSign(u0, 0, u1, h, 0.04, false); return; }
        const out = 0.08;
        this.b.box(painted(shade(fasciaBleed(st), -0.3)), u0 - 0.03, -0.03, -0.05, u1 + 0.03, h + 0.03, out + thick - 0.01, 'f');
        this.fascia(u0, 0, u1, h, out + thick, 0.01, true, false);
        return;
      }
      const cx = base.x(mid, 0) - f.ox, cz = base.z(mid, 0) - f.oz, u = cx * f.tx + cz * f.tz, d = cx * f.nx + cz * f.nz;
      const onShop = (f.mode === 'full' || f.mode === 'office') && k.nx * f.nx + k.nz * f.nz > 0.95 && Math.abs(d) < 0.6 && u + w / 2 > 0.1 && u - w / 2 < f.width - 0.1 && y < f.y + shopHeight(f);
      const out = onShop ? FRONT + 0.06 - d : 0.25;
      if (this.filled.has('fascia')) {
        const pins = this.own('fascia');
        for (const x of pins.length ? f.extras ?? [] : []) {
          const o = x.carrier;
          if (!o || o.edge || x.ctl.mount !== 'wall' || o.nx * k.nx + o.nz * k.nz < 0.95 || !echoesName(f, x.style)) continue;
          const q = fitCarried(o, x.style, x.ctl), dx = o.ox + o.tx * q.mid - k.ox, dz = o.oz + o.tz * q.mid - k.oz;
          if (Math.abs(dx * k.nx + dz * k.nz) < 1 && Math.abs(dx * k.tx + dz * k.tz - mid) < (w + q.w) / 2 && q.y < y + h + JOIN && q.y + q.h > y - JOIN) this.absorbed.add(o);
        }
        for (const p of pins) this.hangCarried(p, k, home, mid, Math.max((h - heightOf(p.fx)) / 2, 0));
        return;
      }
      if (this.mainSign(mid, 0, w, h, out, w, 'fascia_sign', y - k.ground < 6)) return;
      if (this.bare) {
        this.bareSign(u0, 0, u1, h, onShop ? FRONT + 0.04 - d : 0.12, y - k.ground < 6);
        if (y - k.ground < 6 && !this.second) this.lamp(mid, h / 2, out + 1.5, this.glowCol());
        return;
      }
      this.b.box(METAL_DARK, u0 + 0.05, 0.05, -0.15, u1 - 0.05, h - 0.05, out + 0.01, 'bf');
      this.fascia(u0, 0, u1, h, out + thick, thick, false, y - k.ground < 6 && !st.vertical && !this.second);
      if (y - k.ground < 6 && !this.second) this.lamp(mid, h / 2, out + 1.5, this.glowCol());
    });
  }

  hangCarried(p: Pin, k: Carrier, home: Frame, mid: number, v: number) {
    const f = this.f, H = heightOf(p.fx), lift = (u: number, dflt: number) => (p.y !== undefined ? this.gy(u, 1) + p.y : dflt + (p.lift ?? 0));
    const put = (u: number, y: number) => {
      if (f.mode === 'wall') this.onWall(p, u, y);
      else this.hang(p, u, y, carriedDepth(f, this.b.f, u, y, widthOf(p.fx), shopHeight(f), FRONT + this.onTop));
    };
    if (!p.at) { const u = clearOfCorner(f, k, p.fx, mid, carriedDepth(f, this.b.f, mid, v, widthOf(p.fx), shopHeight(f), FRONT + this.onTop)); put(u, lift(u, v)); return; }
    const [u] = this.local(p.at), dx = home.x(u, 0) - k.ox, dz = home.z(u, 0) - k.oz;
    if (k.nx * f.nx + k.nz * f.nz > 0.95 && Math.abs(dx * k.nx + dz * k.nz) < 0.6) { const c = dx * k.tx + dz * k.tz; put(c, lift(c, v)); return; }
    const y = this.b.f.oy + v - home.oy;
    this.b.with(home, () => put(u, lift(u, y)));
  }


  pins: Pin[] = []; filled = new Set<string>(); tiles = new Map<string, Tile>();
  gaps: number[][] = []; shade: number[][] = [];
  partial = false;
  signsOver = false;

  bladeModel(shape: 'round' | 'rect' | 'tall') {
    const L = this.o.fixtures, fx = shape === 'tall' && this.st.stack && (this.st.stack.cols || this.st.stack.head) ? undefined : L?.list.pick(this.f, ['blade_sign'], this.o.lod, shape);
    return fx && L!.cost(fx, this.o.lod) > 0 ? fx : undefined;
  }

  fx(...types: FixtureType[]): Fixture | undefined {
    const L = this.o.fixtures, fx = L?.list.pick(this.f, types, this.o.lod);
    return fx && L!.cost(fx, this.o.lod) > 0 ? fx : undefined;
  }
  afford(fx: Fixture, n = 1) {
    const c = this.cb.spend, cap = limits(this.o.lod, fx.scope.hifi), t = (this.o.fixtures?.cost(fx, this.o.lod) ?? 0) * n;
    return fx.oneOff || (c.copies + n <= cap.copies && c.tris + t <= cap.tris && (c.models.has(fx) || c.models.size < cap.models));
  }
  cloth(fx: Fixture): string | undefined {
    if (fx.oneOff) return undefined;
    const st = this.st, s = slotOf(fx.type);
    return s === 'fascia' || s === 'post' ? fasciaBleed(st) : s === 'blade_sign' ? this.bladeStyle().bg : s === 'awning' || s === 'seating' ? st.awningColor : luma(st.bg) > 0.6 ? st.accent : st.bg;
  }

  put(fx: Fixture, u: number, v: number, d: number, a = 0, scale: P3 = [1, 1, 1]): boolean {
    if (!this.afford(fx)) return false;
    if (!fx.oneOff) { const c = this.cb.spend; c.copies++; c.tris += this.o.fixtures!.cost(fx, this.o.lod); c.models.add(fx); }
    const F = this.b.f.sub(u, v, d, a);
    const st = this.st, colors = fx.scope.hifi ? { frame: st.frame, wall: st.wall?.color, base: st.base, band: st.band ?? fasciaBleed(st), awning: st.awningColor, stripe: st.stripe ?? STRIPE, sign: fasciaBleed(st), text: st.fg, accent: st.accent } : undefined;
    const spot: Spot = { fx, x: F.ox, y: F.oy, z: F.oz, yaw: yawFromDir(F.nx, F.nz), scale, tint: this.cloth(fx), colors, owner: this.f.index, far: !this.near };
    if (this.o.fixtures?.list.crowded(spot)) return false;
    this.cb.spots.push(spot);
    this.b.with(F, () => this.rig(fx, scale));
    return true;
  }

  rig(fx: Fixture, scale: P3) {
    const F = this.b.f;
    if (this.near && (fx.oneOff || fx.type !== 'patio_rail')) for (const k of solidOf(fx)) this.block(-k.c[0] * scale[0], k.c[1] * scale[1], -k.c[2] * scale[2], k.s[0] * scale[0], k.s[1] * scale[1], k.s[2] * scale[2]);
    if (this.f.index >= 0 && !this.mute) for (const q of fx.faces) this.letter(fx, q, scale);
    const own = fx.lights.length && ownsLamps(fx) ? { authored: true, model: {} } : undefined;
    for (const l of fx.lights) { const u = -l.at[0] * scale[0], d = -l.at[2] * scale[2]; this.cb.lamps.push({ at: { x: F.x(u, d), y: F.oy + l.at[1] * scale[1], z: F.z(u, d) }, color: l.color, intensity: l.intensity, range: l.range, owner: this.f.index, ...own }); }
  }

  letter(fx: Fixture, q: Face, sc: P3) {
    q = boardFace(fx, q, sc);
    const cy = Math.cos(q.yaw), sy = Math.sin(q.yaw), ct = Math.cos(q.tilt), stt = Math.sin(q.tilt), slot = slotOf(fx.type);
    const R0: P3 = [cy, 0, -sy], N0: P3 = [sy, 0, cy];
    const U: P3 = [-N0[0] * stt * sc[0], ct * sc[1], -N0[2] * stt * sc[2]], R: P3 = [R0[0] * sc[0], 0, R0[2] * sc[2]];
    const cx = sliceX(fx.kit, q.center[0], sc[0]), cyy = sliceY(fx.kit, q.center[1], sc[1]);
    const N = norm(cross(R, U)), o: P3 = [-cx + N[0] * 0.006, cyy + N[1] * 0.006, -q.center[2] * sc[2] + N[2] * 0.006];
    const rl = Math.hypot(...R), ul = Math.hypot(...U), w = q.size[0] * rl, h = q.size[1] * ul;
    const at = (i: number, j: number) => [0, 1, 2].map((k) => o[k] + (R[k] * i * q.size[0]) / 2 + (U[k] * j * q.size[1]) / 2) as P3;
    const A = this.cb.atlas, key = `${fx.id}|${w.toFixed(2)}|${h.toFixed(2)}`;
    let st = this.st, lit: [number, number, number?] = glowOf(st), bleed = fasciaBleed(st), draw = (c: CanvasRenderingContext2D, W: number, H: number) => drawFascia(c, W, H, st);
    if (slot === 'awning' && !fx.slots.includes('fascia')) { bleed = st.awningColor; lit = [0.5, 0, 0.25]; draw = (c, W, H) => drawValance(c, W, H, st); }
    else if (slot === 'sandwich_board') { bleed = '#23272a'; lit = [0.25, 0]; draw = (c, W, H) => drawChalk(c, W, H, st); }
    else if (slot === 'blade_sign' || q.round) {
      st = slot === 'blade_sign' ? this.bladeStyle() : st;
      const shape = q.round ? 'round' : h > w * 2.2 ? 'tall' : 'rect';
      bleed = st.bg; lit = glowOf(st, st.sign === 'marquee' || st.sign === 'lightbox' ? 'channel' : st.sign); draw = (c, W, H) => drawBlade(c, W, H, st, shape);
    } else if (!fx.slots.includes('fascia') && !fx.slots.includes('post')) lit = [0.5, 0.05];
    const bare = q.bare && !q.round, G = SIGN_GLOW[st.sign], inked = this.ink ?? st;
    if (bare) { bleed = inked.fg; lit = [inked.sign === 'neon' || inked.sign === 'channel' || inked.sign === 'halo' ? glowOf({ ...inked, bg: '#000000' })[0] : Math.max(G[0] * 0.6, 0.6), G[1], 2]; draw = (c, W, H) => drawBare(c, W, H, inked); }
    else if (this.ink) { const ink = this.ink; bleed = ink.bg; draw = (c, W, H) => drawFascia(c, W, H, ink); }
    const id = key + (bare ? 'b' : '') + (this.ink ? this.ink.text : '');
    let tile = this.tiles.get(id);
    if (!tile) { this.tiles.set(id, (tile = A.add(w, h, bleed, draw, 1.3))); if (bare) tile.cut = true; }
    this.cb.sign(tile, (p) => (q.round ? p.disc(o, [R[0] / rl, 0, R[2] / rl], [U[0] / ul, U[1] / ul, U[2] / ul], Math.min(w, h) / 2) : p.quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1))), lit);
  }

  span(fx: Fixture, u0: number, u1: number, d: number, v: (u: number) => number, sy = 1, sz = 1) {
    const m = modules(u1 - u0, fx.module ?? widthOf(fx), !!fx.module);
    if (!this.afford(fx, m.at.length)) return false;
    for (const c of m.at) this.put(fx, u0 + c, v(u0 + c), d, 0, [m.k, sy, sz]);
    return true;
  }

  local(at: [number, number]): [number, number] { const f = this.f, dx = at[0] - f.ox, dz = at[1] - f.oz; return [dx * f.tx + dz * f.tz, dx * f.nx + dz * f.nz]; }
  turn(yaw?: number) { if (yaw === undefined) return 0; const a = yawFromDir(this.f.nx, this.f.nz) - yaw; return Math.atan2(Math.sin(a), Math.cos(a)); }

  placeOwn() {
    const L = this.o.fixtures, f = this.f;
    let whole = false;
    for (const p of L?.list.pins.get(f) ?? []) {
      if (!(L!.cost(p.fx, this.o.lod) > 0)) continue;
      keepMountSize(p.fx);
      if (p.fx.kit) { if (p.fx.kit.type === 'storefront') this.shell ??= p; continue; }
      const slot = slotOf(p.fx.type), h = held(f, p), shop = f.mode === 'full' || f.mode === 'office';
      if (h.slots.includes('fascia') && p.fx.scope.hifi && NEAR_ONLY.has(p.fx.id)) this.signsOver = true;
      for (const s of h.slots) {
        this.filled.add(s);
        if (s === 'awning') { if (p.fx.partial && (h.snapped || !p.at)) this.partial = true; else whole = true; }
      }
      if (h.u === undefined) { this.pins.push(p); continue; }
      const u = h.u, d = h.d!, a = h.a!;
      if (h.snapped) {
        if (FITTED.has(slot) && (shop || slot === 'fascia')) this.pins.push({ ...p, yaw: f.yaw });
        else this.hang(p, u, this.aim(p, u, p.fx.portal ? this.gy(u, 1) : 1.5)[1]);
        continue;
      }
      this.put(p.fx, u, this.gy(u, d) + (p.y ?? (p.fx.wall && !p.fx.portal ? 2.6 : -0.02) + (p.lift ?? 0)), d, a);
      if (!p.fx.wall) this.take(u, d, Math.min(4, Math.max(widthOf(p.fx), depthOf(p.fx)) / 2));
    }
    if (whole) this.partial = false;
    for (const k of L?.list.kin.get(f) ?? []) if (L!.cost(k.fx, this.o.lod) > 0) for (const s of k.slots) { this.filled.add(s); if (s === 'fascia' && k.fx.scope.hifi && NEAR_ONLY.has(k.fx.id)) this.signsOver = true; }
  }
  own(slot: string): Pin[] { const l = this.pins.filter((p) => slotOf(p.fx.type) === slot); this.pins = this.pins.filter((p) => !l.includes(p)); return l; }
  aim(p: Pin, u: number, v: number): [number, number] {
    const at = p.at ? this.local(p.at)[0] : u;
    return [at, p.y !== undefined ? this.gy(at, 1) + p.y : v + (p.lift ?? 0)];
  }
  hang(p: Pin, u: number, v: number, d?: number) {
    const f = this.f, onFront = (f.mode === 'full' || f.mode === 'office') && u > 0 && u < f.width && v < shopHeight(f) - 0.1;
    if (d !== undefined && this.bandFace === undefined && onSurface(p.fx) && isShop(f)) {
      const at = this.b.f, H = heightOf(p.fx);
      this.heldBack.push(() => this.b.with(at, () => this.put(p.fx, u, v, carriedDepth(f, at, u, v, widthOf(p.fx), Math.max(shopHeight(f), this.top, this.crown?.top ?? 0) + 0.1, this.surface(at.oy + v - f.y, at.oy + v + H - f.y)))));
      return;
    }
    const flush = d === undefined && this.bandFace !== undefined && onSurface(p.fx) && isShop(f) && u > 0 && u < f.width && v < Math.max(shopHeight(f), this.top) + 0.1;
    this.put(p.fx, u, v, d ?? (flush ? this.surface(v, v + heightOf(p.fx)) : onFront ? FRONT + this.onTop : 0.02));
  }
  cast?: string; bandFace?: number; crown?: { v: number; top: number; d: number }; heldBack: (() => void)[] = [];
  surface(v0: number, v1: number) {
    const c = this.crown, face = this.bandFace ?? FRONT + 0.04 + this.onTop;
    return c && v1 > c.v && v0 < c.top ? Math.max(face, c.d) : face;
  }
  seatHeld() { for (const go of this.heldBack.splice(0)) go(); }

  fitted(fx: Fixture, c: number, v0: number, w: number, h: number, maxW: number): [number, number, number] {
    const k = Math.min(1.6, h / heightOf(fx), fx.module ? Infinity : Math.max(w, maxW) / widthOf(fx));
    return [c, v0 + (h - heightOf(fx) * k) / 2, k];
  }
  mainSign(c: number, v0: number, w: number, h: number, d: number, maxW: number, type: FixtureType = 'fascia_sign', lamps = true) {
    if (this.filled.has('fascia')) {
      for (const p of this.own('fascia')) {
        const [u, v] = this.aim(p, c, type === 'marquee' || p.fx.type === 'marquee' ? v0 : Math.max(v0 + (h - heightOf(p.fx)) / 2, Math.min(v0, 2.3)));
        if (this.f.mode === 'wall') this.onWall(p, u, v);
        else this.hang(p, u, v, p.fx.type === 'marquee' && u > 0 && u < this.f.width && v < shopHeight(this.f) ? FRONT - 0.05 : undefined);
      }
      return true;
    }
    let fx = this.second || this.st.backing !== undefined ? undefined : this.fx(type);
    if (!fx) return false;
    if (type === 'marquee') { const k = Math.min(1.25, Math.max(w, 2 * Math.min(c, this.f.width - c) - 0.4) / widthOf(fx)); return this.put(fx, c, v0, d, 0, [k, k, k]); }
    fx = this.o.fixtures!.list.board(this.f, fx, w, h);
    const [u, v, k] = this.fitted(fx, c, v0, w, h, maxW);
    const s: P3 | undefined = fx.board ? fitBoard(fx, w, h) : [fx.module ? w / widthOf(fx) : k, k, Math.min(k, 1.2)], y = fx.board ? v0 : v;
    if (!s || !this.put(fx, u, y, d, 0, s)) return false;
    if (fx.scope.hifi && !fx.brands.length && !fx.slots.includes('wall_lamp')) {
      const half = (widthOf(fx) * s[0]) / 2, deep = depthOf(fx) * s[2];
      this.aroundSign(u - half, y, u + half, y + heightOf(fx) * s[1], d + deep, deep, lamps && !this.st.vertical && !this.second);
    }
    return true;
  }

  onWall(p: Pin, u: number, v: number) {
    if (p.fx.id === 'prop_req_sign_bromley_hall' && p.fx.scope.hifi && this.bare) { this.put(p.fx, u, v, 0.02); return; }
    const H = heightOf(p.fx);
    this.mountPlate(u, v + H / 2, widthOf(p.fx), H); this.put(p.fx, u, v, 0.2);
  }
  mountPlate(u: number, v: number, w: number, h: number) { this.b.box(METAL_DARK, u - w * 0.2, v - h * 0.2, -0.1, u + w * 0.2, v + h * 0.2, 0.21, 'bf'); }

  placeRest() {
    const f = this.f, W = f.width, door = f.door >= 0 ? f.door : W / 2;
    for (const [i, p] of this.pins.entries()) {
      const fx = p.fx, slot = slotOf(fx.type), w = widthOf(fx);
      if (fx.wall) {
        const [u, v] = this.aim(p, slot === 'blade_sign' ? (f.ctl?.bladeAt !== undefined ? bladeU(f.ctl.bladeAt, W, 0.25) : (f.bladeLeft ?? (this.st.seed & 1) === 0) ? 0.25 : W - 0.25) : slot === 'fascia' || slot === 'awning' ? W / 2 : door, fx.portal ? this.gy(W / 2, 1) : slot === 'fascia' || slot === 'awning' || slot === 'blade_sign' ? 2.6 : 1.4);
        this.hang(p, u, v, f.mode === 'wall' ? 0.05 : undefined);
        continue;
      }
      const ru = w / 2, rd = depthOf(fx) / 2, d = slot === 'post' ? Math.max(3, Math.min(f.clear * 0.5, 8)) : (f.mode === 'kiosk' ? 0 : FRONT) + rd + 0.15;
      const tries = [door + 1.2 + ru, door - 1.2 - ru, W - ru - 0.1, ru + 0.1, door + 2.5 + ru, door - 2.5 - ru];
      const u = tries.find((t) => this.free(t, d, ru, rd, 0.3)) ?? (i % 2 ? door - 1.2 - ru : door + 1.2 + ru);
      this.take(u, d, Math.max(ru, rd));
      this.put(fx, u, this.gy(u, d) + (p.y ?? p.lift ?? 0), d);
    }
    this.pins = [];
  }

  extras(W: number, dL: number, dR: number) {
    if (!this.o.fixtures) return;
    for (const t of EXTRAS) {
      const fx = this.filled.has(t) || (t === 'patio_heater' && !this.st.patio) ? undefined : this.fx(t);
      if (!fx) continue;
      const ru = widthOf(fx) / 2, rd = depthOf(fx) / 2 + 0.02, d = t === 'bollard' || t === 'patio_heater' ? clamp(this.f.clear - 1.6, 1.4, 2.6) : FRONT + 0.12 + rd;
      let n = 0;
      const mid = (dL + dR) / 2, step = t === 'bollard' ? 1.3 : 2 * ru + 0.3;
      const spots = Array.from({ length: 8 }, (_, i) => (i % 2 ? dL : dR) + (i % 2 ? -1 : 1) * (ru + 0.35 + Math.floor(i / 2) * step));
      for (const u of t === 'bench' || t === 'bike_rack' ? [ru + 0.3, W - ru - 0.3, ...spots] : spots) {
        if (n >= fx.count) break;
        if (Math.abs(u - mid) < (dR - dL) / 2 + ru || !this.free(u, d, ru, rd, 1.2)) continue;
        if (!this.put(fx, u, this.gy(u, d), d)) break;
        for (let k = -ru + rd; k < ru; k += Math.max(rd, 0.4)) this.take(u + k, d, rd);
        this.take(u, d, rd); n++;
      }
    }
  }


  free(u: number, d: number, ru: number, rd = ru, lane = 1.3) {
    if (u - ru < 0.02 || u + ru > this.f.width - 0.02 || d + rd > this.f.clear - lane) return false;
    if (this.taken.some(([a, c, q]) => Math.abs(a - u) < q + ru * 0.9 && Math.abs(c - d) < q + rd * 0.9)) return false;
    const x = this.b.f.x(u, d), z = this.b.f.z(u, d), rad = Math.max(ru, rd);
    const g = this.gy(u, d);
    if (Math.abs(g) > 0.6 || Math.abs(this.gy(u - ru, d) - this.gy(u + ru, d)) > 0.2) return false;
    return this.clearOf(x, z, rad);
  }
  clearOf(x: number, z: number, rad: number) { return !this.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < rad + o.r) && !this.o.walkways?.blocks(x, z, 1, 0, rad * 0.8, rad * 0.8); }
  take(u: number, d: number, rad: number) { this.taken.push([u, d, rad]); }

  sidewalk(W: number, dL: number, dR: number) {
    this.furnishFront(W, dL, dR);
    if (this.f.clear >= 2 && this.o.fixtures) { this.placeRest(); this.extras(W, dL, dR); }
  }

  furnishFront(W: number, dL: number, dR: number) {
    if (furnishForecourt(this, dL, dR)) return;
    const { st, r, f } = this, mid = (dL + dR) / 2, thru = Number.isNaN(mid), forced = this.has(/patio|seat|beer_garden|terrace|railing/);
    if (f.clear < 2) return;
    if (!thru) for (let d = 0.6; d < 6; d += 0.6) this.take(mid, d, (dR - dL) / 2 + 0.05);
    const lane = forced ? 1.2 : 1.6, deep = f.clear - lane;
    if (st.patio && !this.ctl.patio && deep > 1.7 && W > 4 && !this.filled.has('seating')) {
      const D = Math.min(deep, r() < 0.4 ? 4.2 : 3), fences = st.kind === 'bar' || this.has(/railing/) || D > 3.2;
      for (const [a, c] of thru ? [[0.15, W - 0.15]] : [[0.15, dL - 0.35], [dR + 0.35, W - 0.15]]) {
        const span = c - a; if (span < 1.75) continue;
        const umb = D > 3 && st.kind !== 'bar' && r() < 0.6, picnic = D > 2.6 && (st.kind === 'bar' || st.kind === 'restaurant') && span > 2.3 && r() < 0.35;
        let pitch = picnic ? 2.3 : umb ? 2.6 : 1.95, rd = picnic ? 0.8 : 0.45, ru = picnic ? 0.95 : 0.84;
        let d = picnic ? 1.6 : clamp(FRONT + (D - FRONT) / 2 - (fences ? 0.15 : 0), 1.05, 1.9);
        const cover = umb && (st.awning === 'none' || d >= 3.1);
        if (umb && cover) d = Math.max(d, 1.75);
        let set = picnic ? this.fx('picnic_table') : cover ? this.fx('patio_set_umbrella', 'patio_set') : this.fx('patio_set'), lidScale = 1;
        const para = !picnic && set?.type !== 'patio_set_umbrella' && (umb || ((st.seed >>> 5) % 10) < (st.kind === 'bar' ? 3 : 6)) ? this.parasol(a, c, d, deep, lane) : undefined;
        if (para) { ({ set, d, pitch, k: lidScale } = para); ru = 0.85; rd = 0.55; } else if (set) {
          const lid = set.type === 'patio_set_umbrella', mu = Math.min(widthOf(set) / 2, lid ? 0.9 : 9), md = Math.min(depthOf(set) / 2, lid ? 0.6 : 9);
          const dd = clamp(d, FRONT + 0.15 + md, Math.max(FRONT + 0.15 + md, deep - md));
          if (2 * mu <= span && dd + md <= deep + 0.05) { ru = mu; rd = md; d = dd; pitch = Math.max(2 * mu + 0.3, widthOf(set) + 0.1); } else set = undefined;
        }
        const n = Math.min(this.o.detail, Math.max(1, Math.floor(span / pitch)));
        let any = false, u0 = Infinity, u1 = -Infinity;
        for (let i = 0; i < n; i++) {
          const u = a + (span * (i + 0.5)) / n;
          if (!this.free(u, d, ru, rd, lane)) continue;
          any = true; u0 = Math.min(u0, u - ru - 0.1); u1 = Math.max(u1, u + ru + 0.1); this.take(u, d, rd);
          if (set && this.put(set, u, this.gy(u, d) + 0.08, d, picnic ? 0 : range(this.r, -0.15, 0.15), [lidScale, Math.max(lidScale, 0.92), lidScale])) continue;
          this.b.with(this.b.f.sub(u, this.gy(u, d) + 0.08, d, picnic ? 0 : range(r, -0.15, 0.15)), () => (picnic ? this.picnic() : this.bistro(cover)));
          this.block(u, this.gy(u, d) + 0.4, d, picnic ? 1.8 : 1.6, 0.8, picnic ? 1.5 : 0.7);
        }
        const edge = d + rd + 0.3;
        const fenced = any && fences && !this.filled.has('patio_rail') && span > 2.5 && edge <= deep + 0.1;
        if (any) this.deck(fenced ? a : u0, fenced ? c : u1, edge);
        if (fenced) this.rail(a, c, edge, a < 1, c > W - 1);
      }
    }
    if (thru) return;
    if (st.board && !this.filled.has('sandwich_board')) {
      const d = 1.0, u = [dR + 0.6, dL - 0.6, dR + 1.3, dL - 1.3].find((u) => this.free(u, d, 0.32, 0.32, 1.1));
      if (u !== undefined) { this.take(u, d, 0.32); this.b.with(this.b.f.sub(u, this.gy(u, d) - 0.04, d, Math.PI / 2 + range(r, -0.35, 0.35)), () => this.board()); }
    }
    if (st.planters && !this.filled.has('planter')) { const tall = r() < 0.5; for (const u of [0.4, W - 0.4]) if (this.free(u, 0.75, 0.3, 0.3, 1.1)) { this.take(u, 0.75, 0.3); this.planter(u, 0.75, tall); } }
  }

  parasol(a: number, c: number, d: number, deep: number, lane: number) {
    const set = this.fx('patio_set_umbrella'), span = c - a;
    if (!set) return;
    const k = Math.min(1, (span + 0.3) / widthOf(set)), reach = Math.max(0, ...this.shade.filter(([p, q]) => p < c - 0.3 && q > a + 0.3).map((s) => s[2]));
    const out = Math.max(1.35, reach + (depthOf(set) * k) / 2 - 0.1, d), pitch = Math.max(2, widthOf(set) * k + 0.05), n = Math.min(this.o.detail, Math.max(1, Math.floor(span / pitch)));
    if (k >= 0.8 && out + 0.55 <= deep && Array.from({ length: n }).some((_, i) => this.free(a + (span * (i + 0.5)) / n, out, 0.85, 0.55, lane))) return { set, d: out, pitch, k };
  }

  terrace({ at, yaw, w, d, lift }: NonNullable<Controls['patio']>) {
    const { b, st, r, f } = this, [u0, d0] = this.local(at), base = b.f;
    const g = this.gy(u0, d0), plank: Paint = st.kind === 'bar' || lift || this.has(/terrace/) ? WOOD('#6e5642') : { c: '#a39d92', rough: 0.9, surf: SURF.stone };
    b.with(base.sub(u0, g, d0, this.turn(yaw)), () => {
      const hw = w / 2, hd = d / 2, corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => this.gy(x, z));
      const top = Math.max(0, ...corners) + Math.max(lift, 0.08), foot = Math.min(0, ...corners) - 0.4;
      b.box({ ...plank, c: '#6b6a66' }, -hw, foot, -hd, hw, top - 0.06, hd, 'td'); b.box(plank, -hw - 0.03, top - 0.08, -hd - 0.03, hw + 0.03, top, hd + 0.03, '');
      if (lift > 0.2) this.block(0, (top + foot) / 2, 0, w, top - foot, d);
      this.pave(-hw, hw, -hd, hd);
      const picnic = (st.kind === 'bar' || st.kind === 'restaurant') && w > 5 && d > 3, pu = picnic ? 2.6 : 2.2, pd = picnic ? 2.3 : 2;
      const nu = clamp(Math.floor(w / pu), 1, 5), nd = clamp(Math.floor(d / pd), 1, 3), fx = picnic ? this.fx('picnic_table') : this.fx('patio_set_umbrella', 'patio_set');
      for (let i = 0; i < (this.filled.has('seating') ? 0 : nu); i++) for (let j = 0; j < nd; j++) {
        const x = -hw + (w * (i + 0.5)) / nu, z = -hd + (d * (j + 0.5)) / nd;
        if (fx && this.put(fx, x, top, z, range(r, -0.15, 0.15))) continue;
        b.with(b.f.sub(x, top, z, range(r, -0.12, 0.12)), () => (picnic ? this.picnic() : this.has(/solid_umbrellas/) ? this.bistro(true, st.awningColor) : this.bistro(d > 3 && (i + j) % 2 === 0)));
        this.block(x, top + 0.4, z, picnic ? 1.8 : 1.4, 0.9, picnic ? 1.5 : 0.7);
      }
      if (!this.filled.has('patio_rail') && (lift > 0.2 || this.has(/railing|beer_garden|terrace/) || st.kind === 'bar')) {
        const e = 0.08, lights = strung(st);
        const path = [[-hw + e, -hd + e], [-hw + e, hd - e], [hw - e, hd - e], [hw - e, -hd + e]];
        for (let i = 0; i < 3; i++) {
          const [x0, z0] = path[i], [x1, z1] = path[i + 1], n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.6)), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
          for (let k = i ? 1 : 0; k <= n; k++) { const x = lerp(x0, x1, k / n), z = lerp(z0, z1, k / n); b.box(METAL_DARK, x - 0.03, top, z - 0.03, x + 0.03, top + (lights && (!k || k === n) ? 2.6 : 0.95), z + 0.03, 'd'); }
          for (const y of [0.92, 0.5]) b.beam(METAL_DARK, [x0, top + y, z0], [x1, top + y, z1], y > 0.8 ? 0.06 : 0.03);
          if (lights) this.stringLights([x0, top + 2.55, z0], [x1, top + 2.55, z1]);
          this.block(mx, top + 0.45, mz, Math.abs(x1 - x0) + 0.15, 0.9, Math.abs(z1 - z0) + 0.15);
        }
      }
      if (f.mode !== 'full') this.lamp(0, top + 2.4, 0, '#ffd49a', 1.5);
    });
  }

  deck(a: number, c: number, d: number) {
    this.pave(a, c, 0.3, d);
    const p: Paint = this.st.kind === 'bar' && this.f.clear > 7 ? WOOD('#6e5642') : { c: '#a39d92', rough: 0.9, surf: SURF.stone };
    const n = Math.max(1, Math.round((c - a) / 1.5)), at = (u: number, q: number): P3 => [u, this.gy(u, q) + 0.08, q];
    for (let i = 0; i < n; i++) {
      const x0 = lerp(a, c, i / n), x1 = lerp(a, c, (i + 1) / n);
      for (const [q0, q1] of [[0.3, (d + 0.3) / 2], [(d + 0.3) / 2, d]]) this.b.face(p, at(x0, q1), at(x1, q1), at(x1, q0), at(x0, q0));
      const A = at(x0, d), B = at(x1, d);
      this.b.face(p, [x0, A[1] - 0.3, d], [x1, B[1] - 0.3, d], B, A);
    }
    const L0 = at(a, 0.3), L1 = at(a, d), R0 = at(c, 0.3), R1 = at(c, d), dn = (q: P3): P3 => [q[0], q[1] - 0.3, q[2]];
    this.b.face(p, dn(L0), dn(L1), L1, L0); this.b.face(p, dn(R1), dn(R0), R0, R1);
  }

  bistro(umbrella: boolean, cloth?: string) {
    const { b, st } = this, top: Paint = (st.seed & 4) ? WOOD('#8a6444') : painted(pick(this.r, ['#e8e4da', '#2c2c2e', '#5a6e5a', '#b8b0a0']), 0.4);
    const chair = painted((st.seed & 8) ? '#26282a' : shade(luma(st.awningColor) > 0.5 ? '#3d4a3d' : st.awningColor, 0), 0.5);
    b.cyl(METAL_DARK, 0, 0, -0.1, 0.03, 0.24, 0.22, 7); b.cyl(METAL_DARK, 0, 0, 0.03, 0.72, 0.03, 0.03, 4, false); b.cyl(top, 0, 0, 0.72, 0.76, 0.36, 0.36, 12);
    for (const s of [-1, 1]) b.with(b.f.sub(s * 0.62, 0, range(this.r, -0.08, 0.08), s * Math.PI / 2 + range(this.r, -0.2, 0.2)), () => {
      b.box(chair, -0.21, 0.43, -0.2, 0.21, 0.47, 0.2, '');
      for (const [x, z] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]]) b.beam(chair, [x, -0.12, z], [x, z < 0 ? 0.86 : 0.43, z], 0.03);
      b.box(chair, -0.21, 0.66, -0.21, 0.21, 0.86, -0.18, '');
    });
    if (umbrella) {
      b.cyl(WOOD('#b09070'), 0, 0, 0.76, 2.5, 0.022, 0.022, 6, false);
      const c1 = cloth ?? (this.r() < 0.5 ? st.awningColor : '#e6dcc6'), N = 8, R = 1.25;
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2, p: Paint = fabric(!cloth && i % 2 && (st.seed & 2) ? '#efe9dc' : c1, 0.06);
        const A: P3 = [Math.cos(a0) * R, 2.1, Math.sin(a0) * R], B: P3 = [Math.cos(a1) * R, 2.1, Math.sin(a1) * R], T: P3 = [0, 2.52, 0];
        b.tri(p, B, A, T); b.tri({ ...p, glow: 0.2 }, A, B, T);
      }
    } else if (this.r() < 0.5) b.cyl({ c: '#ffcc88', glow: 4, day: 0.1 }, 0, 0, 0.76, 0.86, 0.04, 0.04, 6);
  }

  picnic() {
    const { b } = this, w = WOOD('#8b6440');
    for (let i = 0; i < 4; i++) b.box(w, -0.9, 0.72, -0.38 + i * 0.195, 0.9, 0.76, -0.2 + i * 0.195, '');
    for (const s of [-1, 1]) {
      b.box(w, -0.9, 0.43, s * 0.62 - 0.13, 0.9, 0.47, s * 0.62 + 0.13, '');
      for (const x of [-0.65, 0.65]) { b.beam(w, [x, -0.1, s * 0.7], [x, 0.73, s * 0.18], 0.07); if (s > 0) b.box(w, x - 0.03, 0.36, -0.75, x + 0.03, 0.43, 0.75, ''); }
    }
  }

  shrub(u: number, v: number, d: number, rx: number, ry: number, rz: number, n = 4) {
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + this.r(), o = i ? 0.45 : 0, k = i ? 0.62 : 0.8;
      this.b.blob({ c: pick(this.r, ['#35582a', '#3f6a2e', '#2c4a24', '#4a7034']), rough: 0.95, surf: SURF.leaf }, u + Math.cos(a) * rx * o, v + (i ? -0.1 : 0.15) * ry + Math.sin(a * 1.7) * ry * 0.2, d + Math.sin(a) * rz * o, rx * k, ry * k, rz * k, 6, 0.28, i * 3.1 + u);
    }
  }

  rail(a: number, c: number, d: number, capL: boolean, capR: boolean) {
    const { b } = this, g = (u: number, dd: number) => this.gy(u, dd), n = Math.max(1, Math.round((c - a) / 1.5));
    for (let i = 0; i <= n; i++) { const u = lerp(a, c, i / n); if (!this.clearOf(b.f.x(u, d), b.f.z(u, d), 0.3) || Math.abs(g(u, d) - g(u, 0.6)) > 0.3) return; }
    const model = this.fx('patio_rail');
    if (model) {
      const w = model.module ?? widthOf(model), side = railRun(d - FRONT - 0.1, w, !!model.module);
      const fit = railRun(c - a, w, !!model.module, Math.max(0, Math.min(0.5, c - a - 2.4))).trim;
      if (capL && !capR) c -= fit; else if (capR && !capL) a += fit; else { a += fit / 2; c -= fit / 2; }
      if (this.afford(model, modules(c - a, w, !!model.module).at.length + (Number(capL) + Number(capR)) * side.at.length)) {
        const tops = model.entry.collider ? boxesOf(model).map((k) => k.c[1] + k.s[1] / 2) : [];
        const y = g((a + c) / 2, d), h = tops.length ? Math.max(...tops) : Math.min(heightOf(model), 1.1);
        this.span(model, a, c, d, (u) => g(u, d));
        this.block((a + c) / 2, y + h / 2, d, c - a, h, 0.2);
        for (const [on, u, turn] of [[capL, a, Math.PI / 2], [capR, c, -Math.PI / 2]] as const) if (on) {
          for (const k of side.at) { const q = FRONT + 0.1 + side.trim + k; this.put(model, u, g(u, q), q, turn, [side.k, 1, 1]); }
          this.block(u, y + h / 2, (d + 0.4) / 2, 0.15, h, d - 0.4);
        }
        return;
      }
    }
    const lights = strung(this.st), planterRail = (this.st.seed & 16) !== 0;
    const run = (u0: number, d0: number, u1: number, d1: number) => {
      const g0 = g(u0, d0), g1 = g(u1, d1), L = Math.hypot(u1 - u0, d1 - d0), k = Math.max(1, Math.round(L / 1.6));
      for (let i = 0; i <= k; i++) { const u = lerp(u0, u1, i / k), q = lerp(d0, d1, i / k), y = g(u, q); b.box(METAL_DARK, u - 0.03, y - 0.2, q - 0.03, u + 0.03, y + (lights && (i === 0 || i === k) ? 2.6 : 0.9), q + 0.03, 'd'); }
      if (lights) this.stringLights([u0, g0 + 2.55, d0], [u1, g1 + 2.55, d1]);
      if (planterRail && d0 === d1) {
        const top = Math.max(g0, g1) + 0.55;
        b.box(WOOD('#5a4332'), u0, Math.min(g0, g1) - 0.2, d0 - 0.18, u1, top, d0 + 0.18, 'd');
        for (let u = u0 + 0.3; u < u1 - 0.2; u += 0.7) this.shrub(u, top + 0.12, d0, 0.42, 0.24, 0.24, 2);
      } else for (const h of [0.88, 0.52, 0.18]) b.beam(METAL_DARK, [u0, g0 + h, d0], [u1, g1 + h, d1], h > 0.8 ? 0.06 : 0.03);
    };
    run(a, d, c, d);
    const y = g((a + c) / 2, d);
    this.block((a + c) / 2, y + 0.45, d, c - a, 0.9, 0.25);
    for (const [on, u] of [[capL, a], [capR, c]] as const) if (on) { run(u, FRONT + 0.1, u, d); this.block(u, y + 0.45, (d + 0.4) / 2, 0.15, 0.9, d - 0.4); }
  }

  stringLights(a: P3, c: P3) {
    const L = Math.hypot(c[0] - a[0], c[2] - a[2]), n = Math.max(2, Math.round(L / 0.6));
    const at = (t: number): P3 => [lerp(a[0], c[0], t), lerp(a[1], c[1], t) - Math.sin(t * Math.PI) * Math.min(0.35, L * 0.08), lerp(a[2], c[2], t)];
    for (let i = 0; i < n; i++) {
      const p = at(i / n), q = at((i + 1) / n); this.b.beam(METAL_DARK, p, q, 0.012);
      if (i) this.b.box({ c: '#ffcf80', glow: 6, day: 0.1 }, p[0] - 0.03, p[1] - 0.08, p[2] - 0.03, p[0] + 0.03, p[1] - 0.01, p[2] + 0.03, 't');
    }
  }

  board() {
    const model = this.fx('sandwich_board');
    if (model && this.put(model, 0, 0.03, 0)) return;
    const { b, st, cb } = this, w = 0.6, h = 0.95, s = 0.24, fr = WOOD(st.seed & 1 ? '#2a2420' : '#8a6444');
    const tile = cb.atlas.add(w - 0.08, h - 0.18, '#23272a', (c, W, H) => drawChalk(c, W, H, st), 1.8);
    for (const k of [1, -1]) {
      const P = (u: number, t: number, off = 0): P3 => [u * k, t * h, k * (s * (1 - t) + off)];
      b.face(fr, P(-w / 2, 0), P(w / 2, 0), P(w / 2, 1), P(-w / 2, 1));
      b.face(fr, P(w / 2, 0.0, -0.03), P(-w / 2, 0, -0.03), P(-w / 2, 1, -0.03), P(w / 2, 1, -0.03));
      b.face(fr, P(w / 2, 0), P(w / 2, 0, -0.03), P(w / 2, 1, -0.03), P(w / 2, 1));
      b.face(fr, P(-w / 2, 0, -0.03), P(-w / 2, 0), P(-w / 2, 1), P(-w / 2, 1, -0.03));
      cb.sign(tile, (p) => p.quad(P(-w / 2 + 0.04, 0.14, 0.005), P(w / 2 - 0.04, 0.14, 0.005), P(w / 2 - 0.04, 0.95, 0.005), P(-w / 2 + 0.04, 0.95, 0.005)), [0.25, 0]);
    }
    this.block(0, 0.45, 0, w, 0.9, s * 2);
  }

  planter(u: number, d: number, tall: boolean) {
    const model = this.fx('planter');
    if (model && this.put(model, u, this.gy(u, d) - 0.02, d)) return;
    const { b } = this, y = this.gy(u, d), pot: Paint = { c: ['#8a5236', '#44464a', '#8f8a80'][this.st.seed % 3], rough: 0.85 };
    b.cyl(pot, u, d, y - 0.15, y + 0.5, 0.22, 0.3, 10, false); b.cyl(pot, u, d, y + 0.46, y + 0.54, 0.32, 0.32, 10, false);
    b.disc({ c: '#2e241c', rough: 1 }, [u, y + 0.52, d], [1, 0, 0], [0, 0, -1], 0.3, 10);
    if (tall) { b.cyl({ c: '#4a3a2a', rough: 1 }, u, d, y + 0.5, y + 1.0, 0.03, 0.025, 5, false); this.shrub(u, y + 1.25, d, 0.36, 0.45, 0.36, 4); }
    else {
      this.shrub(u, y + 0.7, d, 0.38, 0.3, 0.38, 4);
      const petal: Paint = { c: ['#c8405a', '#e0b040', '#ece6e6'][this.st.seed % 3], rough: 0.8 };
      for (let i = 0; i < 6; i++) { const a = i * 1.05 + this.r(), x = u + Math.cos(a) * 0.22, z = d + Math.sin(a) * 0.22, h = y + 0.84 + this.r() * 0.1; b.box(petal, x - 0.04, h, z - 0.04, x + 0.04, h + 0.06, z + 0.04, 'd'); }
    }
    this.block(u, y + 0.35, d, 0.55, 0.7, 0.55);
  }


  lamp(u: number, v: number, d: number, color: string, intensity = 1.5) {
    this.cb.lamps.push({ at: { x: this.b.f.x(u, d), y: this.b.f.oy + v, z: this.b.f.z(u, d) }, color, intensity, range: 7, owner: this.f.index });
  }

  wallSign() {
    if (!this.f.post && !this.f.carrier) this.fasciaOnly();
  }

  fasciaOnly() {
    const { f, st } = this, upper = this.gy(f.width / 2, 1) < -2.5;
    const maxW = Math.max(0.8, f.width - 0.4), [w1, h1, v1] = loneSign(f, upper);
    const h0 = st.vertical ? clamp(f.top - 2.6, 1.5, 4) : st.mark ? 1.8 : h1;
    const seat = this.filled.has('fascia') ? undefined : f.seat;
    const [w, h] = seat ? [seat.w, seat.h] : st.vertical || st.mark || this.ctl.w || this.ctl.h ? this.sized(clamp(signAspect(st) * h0, st.vertical || st.mark ? 0.4 : Math.min(maxW, 1.6), maxW), h0, Math.max(maxW, this.ctl.w ?? 0)) : [w1, h1];
    const v0 = seat ? seat.y - f.y : upper ? clamp(f.top - h - 0.3, 0, 1.7) : clamp(f.top - h - 0.3, 0.8, FOOD.has(st.kind) || st.kind === 'housing' ? 2.6 : 1.5);
    const c = f.width / 2 + (seat?.du ?? 0), u0 = c - w / 2, u1 = c + w / 2;
    if (this.mainSign(c, v0, w, h, 0.2, seat ? 0 : maxW)) {
      if (!this.filled.has('fascia')) this.mountPlate(c, v0 + h / 2, Math.min(w, 1.2), h);
      if (!upper) this.lamp(c, v0 + 0.6, 1.5, this.glowCol());
      return;
    }
    if (this.bare) { this.bareSign(u0, v0, u1, v0 + h, 0.12, !st.vertical); if (!upper) this.lamp(c, v0 + 0.6, 1.5, this.glowCol()); return; }
    this.b.box(METAL_DARK, u0 + 0.05, v0 + 0.05, -0.1, u1 - 0.05, v0 + h - 0.05, 0.25, 'bf');
    this.fascia(u0, v0, u1, v0 + h, 0.34, 0.1, false, !st.vertical);
    if (!upper) this.lamp(c, v0 + 0.6, 1.5, this.glowCol());
  }

  directory() {
    const f = this.f, s = f.seat;
    if (!s) return this.strip(f.width, f.top);
    const k = s.h / s.tall, W = s.w + 0.3;
    this.b.with(this.b.f.sub(f.width / 2 + s.du - W / 2, s.y + (f.y - s.base) * k - f.y, 0), () => this.strip(W, f.top * k));
  }

  strip(W: number, h: number) {
    const { b, f, st, cb } = this, m = Math.min(0.15, W * 0.08), bottom = f.lowY < f.y - 0.05;
    b.box(METAL_DARK, m, 0, -0.1, W - m, h, 0.32, f.stand ? '' : bottom ? 'bt' : 'btd');
    if (f.stand) {
      const lowY = f.lowY - f.y;
      if (bottom) { for (const u of [m + 0.2, W - m - 0.3]) b.box(METAL_DARK, u, lowY - 0.4, 0.05, u + 0.1, 0, 0.15, 'td'); this.block(W / 2, lowY / 2 + h / 2, 0.1, W - 2 * m, h - lowY, 0.4); }
    }
    if (bottom) b.box(METAL_DARK, m - 0.04, -0.06, -0.1, W - m + 0.04, 0.01, 0.35, 'b');
    const gap = Math.min(0.025, h * 0.08), solo = f.stand && h > 0.6, t = cb.atlas.add(W - 2 * m - 0.1, h - 2 * gap, solo ? fasciaBleed(st) : '#ece9e1', (c, X, Y) => (solo ? drawFascia : drawStrip)(c, X, Y, st), 1.5);
    cb.sign(t, rectFace(m + 0.05, gap, W - m - 0.05, h - gap, 0.325), solo ? glowOf(st) : [0.45, 0.1, 2]);
  }

  post(u: number, d: number) {
    if (this.filled.has('post') && !this.pins.some((p) => slotOf(p.fx.type) === 'post')) return true;
    const m = this.ctl.mount, to = this.filled.has('post') ? undefined : vergeOf(this.f);
    if (to === null) return false;
    if (to) return this.b.with(this.b.f.sub(to.u, 0, to.d, this.turn(to.yaw)), () => {
      drawBed(this.b, to.hu, to.hv, (a, c) => this.gy(a, c), this.near, this.st.seed);
      return this.b.with(this.b.f.sub(0, 0, 0, to.pylon ? -Math.PI / 2 : 0), () => this.standPost(0, 0, to.pylon));
    });
    for (const du of this.ctl.postAt ? [] : [0, 2.5, -2.5, 5]) {
      const uu = clamp(u + du, 1.6, Math.max(1.6, this.f.width - 1.6));
      if (this.clearOf(this.b.f.x(uu, d), this.b.f.z(uu, d), 1.6)) { u = uu; break; }
      if (du === 5) return false;
    }
    const type = String(this.f.detail.type ?? '');
    const pylon = m ? m === 'pylon' : type === 'pylon' || (type !== 'monument' && this.has(/pylon/));
    if (this.ctl.postYaw !== undefined) return this.b.with(this.b.f.sub(u, 0, d, this.turn(this.ctl.postYaw) - (pylon ? Math.PI / 2 : 0)), () => this.standPost(0, 0, pylon));
    return this.standPost(u, d, pylon);
  }
  standPost(u: number, d: number, pylon: boolean) {
    if (this.postModel(u, d, pylon)) return true;
    const own = this.sizedPost(), W = !own || pylon ? 3 : this.sized(2.6, 1.04)[0] + 0.4;
    this.b.with(this.b.f.sub(u - W / 2, this.gy(u, d), d), () => (pylon ? this.pylon(3) : this.monument(W, -0.4)));
    return true;
  }

  sizedPost() { return (!this.ctl.mount || this.ctl.mount === 'monument' || this.ctl.mount === 'pylon') && !this.f.carrier; }

  postModel(u: number, d: number, pylon: boolean) {
    const turn = (fx: Fixture) => (fx.type === 'pylon_sign' ? Math.PI / 2 : 0);
    if (this.filled.has('post')) { for (const p of this.own('post')) this.put(p.fx, u, this.gy(u, d) + (p.y ?? p.lift ?? 0), d, turn(p.fx)); return true; }
    const fx = this.fx(pylon ? 'pylon_sign' : 'monument_sign');
    if (!fx) return false;
    const c = this.ctl, hand = fx.scope.hifi && this.sizedPost() && (c.w || c.h || c.y !== undefined) && !fx.brands.length && !fx.scope.businesses.length;
    const scale = hand ? fitPost(fx, ...(pylon ? this.sized(2.4, 1.4) : this.sized(2.2, 1)), c.y) : undefined;
    if ((hand && !scale) || !this.put(fx, u, this.gy(u, d), d, turn(fx), scale)) return false;
    this.lamp(u, 1.8, d + 1.6, this.glowCol(), 1.2);
    return true;
  }

  twoSided(u0: number, v0: number, u1: number, v1: number, d: number) {
    const st = this.st, tile = this.cb.atlas.add(u1 - u0, v1 - v0, fasciaBleed(st), (c, X, Y) => drawFascia(c, X, Y, st));
    this.cb.sign(tile, (p) => { rectFace(u0, v0, u1, v1, d)(p); p.quad([u1, v0, -d], [u0, v0, -d], [u0, v1, -d], [u1, v1, -d]); }, glowOf(st));
  }

  monument(W: number, low: number) {
    const { b, st } = this, base = st.wall ? masonry(st.wall.material, st.wall.color) : { c: '#8d877c', rough: 0.9, surf: SURF.stone };
    const own = this.sizedPost(), v0 = (own && this.ctl.y !== undefined ? Math.max(0.1, this.ctl.y) - 0.08 : 0.55), v1 = v0 + (own ? this.sized(W - 0.4, 1.04)[1] : 1.04) + 0.16;
    b.box(base, 0, low, -0.32, W, v0, 0.32, 'd');
    b.box(painted(shade(fasciaBleed(st), -0.3)), 0.12, v0, -0.2, W - 0.12, v1, 0.2, 'd');
    b.box(base, 0.05, v1, -0.26, W - 0.05, v1 + 0.1, 0.26, '');
    this.twoSided(0.2, v0 + 0.08, W - 0.2, v1 - 0.08, 0.205);
    this.block(W / 2, v1 / 2, 0, W, v1 + 0.05, 0.64);
    this.lamp(W / 2, 1.8, 1.6, this.glowCol(), 1.2);
  }

  pylon(W: number) {
    const { b, st } = this;
    b.with(b.f.sub(W / 2, 0, 0, Math.PI / 2), () => {
      const [w, h] = this.sizedPost() ? this.sized(2.4, 1.4) : [2.4, 1.4], v0 = this.sizedPost() && this.ctl.y !== undefined ? Math.max(0.5, this.ctl.y) - 0.1 : 4, gapP = Math.min(0.7, w / 3) + Math.max(0, w - 2.4) / 3, px = w < 1.4 ? [0] : [-gapP, gapP];
      for (const u of px) b.cyl(METAL_DARK, u, 0, -0.4, v0 + 0.2, 0.12, 0.12, 8, false);
      b.box(painted(shade(fasciaBleed(st), -0.3)), -w / 2 - 0.1, v0, -0.25, w / 2 + 0.1, v0 + h + 0.2, 0.25, '');
      this.twoSided(-w / 2, v0 + 0.1, w / 2, v0 + h + 0.1, 0.255);
      this.block(0, v0 / 2, 0, px.length > 1 ? gapP * 2 + 0.3 : 0.3, v0, 0.3);
    });
  }

  truck() {
    const { b, f, st } = this, W = f.width, L = W - 1.7, D = TRUCK.width, y0 = 0.55, top = 3.15, lift = f.truck === 'open' ? TRUCK.pad : 0;
    if (lift) this.pad(-0.7, W + 0.7, -D - 0.35, 0.5, lift);
    const paint: Paint = { c: st.bg, rough: 0.35, metal: 0.3, surf: SURF.plain }, trim = painted(contrast(st.accent, st.bg) > 1.8 ? st.accent : st.fg, 0.4);
    const dark: Paint = { c: '#1a1b1d', rough: 0.8 }, glass: Paint = { c: '#1c242c', rough: 0.12, metal: 0.6 };
    b.box(dark, 0.2, 0.35, -D + 0.3, W - 0.2, y0, -0.3, 't');
    b.box(paint, 0, y0, -D, L, 1.25, 0, ''); b.box(paint, 0, 2.3, -D, L, top, 0, '');
    b.box(paint, 0, 1.25, -D, 1.5, 2.3, 0, 'td'); b.box(paint, L - 0.6, 1.25, -D, L, 2.3, 0, 'td'); b.box(paint, 1.5, 1.25, -D, L - 0.6, 2.3, -0.2, 'ftd');
    this.cb.pane(1.5, 1.25, L - 0.6, 2.3, -0.15, [1.3, 0.6, L - 0.4, 2.9], this.cell(st.scene === 'garage' ? 'office' : st.scene), this.tint(), [1.0, 0.3], 1.5, st.seed);
    b.box(STEEL, 1.4, 1.22, -0.15, L - 0.5, 1.27, 0.35, '');
    b.face(trim, [1.4, 2.25, 0.9], [L - 0.5, 2.25, 0.9], [L - 0.5, 2.4, 0], [1.4, 2.4, 0]);
    b.face({ c: '#c8c4bc', glow: 0.5 }, [L - 0.5, 2.24, 0.9], [1.4, 2.24, 0.9], [1.4, 2.39, 0], [L - 0.5, 2.39, 0]);
    for (const u of [1.45, L - 0.55]) b.beam(METAL_DARK, [u, 1.7, 0], [u, 2.25, 0.85], 0.025);
    b.box(trim, 0, 0.8, 0, L, 0.95, 0.01, 'b'); b.box(trim, 0, 0.8, -D - 0.01, L, 0.95, -D, 'f');
    b.box(paint, L, y0, -D + 0.05, W, 1.5, -0.05, 'l'); b.box(paint, L, 1.5, -D + 0.1, W - 0.45, 2.6, -0.1, 'ld'); b.box(glass, W - 0.45, 1.62, -D + 0.22, W - 0.43, 2.45, -0.22, 'l');
    b.box(glass, L + 0.2, 1.65, -0.1, W - 0.6, 2.4, -0.08, 'b'); b.box(glass, L + 0.2, 1.65, -D + 0.08, W - 0.6, 2.4, -D + 0.1, 'f');
    b.box(METAL_DARK, W, 0.45, -D + 0.05, W + 0.12, 0.8, -0.05, 'l'); b.box(METAL_DARK, W, 0.9, -1.7, W + 0.02, 1.3, -0.7, 'l');
    for (const d of [-0.4, -D + 0.4]) { b.box({ c: '#fff4dc', glow: 1.5 }, W, 1.0, d - 0.15, W + 0.03, 1.18, d + 0.15, 'l'); b.box({ c: '#c0201a', glow: 1.5 }, -0.03, 0.9, d - 0.08, 0, 1.3, d + 0.08, 'r'); }
    const N = this.near ? 14 : 8, ring = Array.from({ length: N }, (_, i): [number, number] => [Math.cos((i / N) * 6.2832) * 0.45, Math.sin((i / N) * 6.2832) * 0.45]);
    for (const u of [1.1, W - 0.9]) for (const [d, s] of [[-0.1, 1], [-D + 0.1, -1]]) b.with(b.f.sub(u, 0.43 + clamp(this.gy(u, d) + lift, -0.2, 0.15), d, (s * Math.PI) / 2), () => {
      b.prismU(dark, -0.15, 0.15, ring, true); b.disc(dark, [0.15, 0, 0], [0, 0, -1], [0, 1, 0], 0.45, N); b.disc(STEEL, [0.16, 0, 0], [0, 0, -1], [0, 1, 0], 0.22, N);
    });
    b.box(STEEL, 1, top, -1.6, 2.2, top + 0.25, -0.8, 'd');
    this.fascia(0.3, 2.48, L - 0.3, 3.08, 0.03, 0.03);
    const tile = this.cb.atlas.add(L - 0.8, 1.1, fasciaBleed(st), (c, X, Y) => drawFascia(c, X, Y, st));
    this.cb.sign(tile, (p) => p.quad([L - 0.4, 1.4, -D - 0.01], [0.4, 1.4, -D - 0.01], [0.4, 2.5, -D - 0.01], [L - 0.4, 2.5, -D - 0.01]), glowOf(st));
    if (this.near) {
      if (st.posters ?? !this.has(/plain/)) this.cb.sign(this.cb.atlas.add(0.9, 1.0, '#555555', (c, X, Y) => drawPoster(c, X, Y, st), 1.3), rectFace(0.3, 1.28, 1.2, 2.28, 0.01), [0.8, 0.3]);
      if (st.board && this.free(0.7, 1.1, 0.3, 0.3, 1)) this.b.with(b.f.sub(0.7, this.gy(0.7, 1.1), 1.1, 0.5), () => this.board());
    }
    this.block(W / 2, 1.6, -D / 2, W, 2.8, D);
    this.lamp(L / 2, 2.3, 1.5, '#ffd49a', 2);
  }

  pad(u0: number, u1: number, d0: number, d1: number, lift: number) {
    this.pave(u0, u1, d0, d1);
    const p: Paint = { c: '#8f8c86', rough: 0.95, surf: SURF.stone }, b = this.b, n = 6;
    const at = (i: number, d: number): P3 => { const u = lerp(u0, u1, i / n); return [u, this.gy(u, d) + lift, d]; };
    const low = (q: P3): P3 => [q[0], q[1] - 0.4, q[2]];
    for (let i = 0; i < n; i++) {
      const A = at(i, d1), B = at(i + 1, d1), C = at(i + 1, d0), D = at(i, d0);
      b.face(p, A, B, C, D); b.face(p, low(A), low(B), B, A); b.face(p, low(C), low(D), D, C);
      if (i === 0) b.face(p, low(D), low(A), A, D);
      if (i === n - 1) b.face(p, low(B), low(C), C, B);
    }
  }

  kiosk() {
    if (this.f.truck) return this.truck();
    const { b, f, st } = this, W = f.width, low = Math.min(0, f.lowY - f.y) - 0.4;
    const m = this.ctl.mount;
    if (m === 'monument' || m === 'pylon') { this.standPost(W / 2, 0, m === 'pylon'); return; }
    if (W < 3.3) { if (!this.postModel(W / 2, 0, false)) this.monument(W, low); return; }
    const body = WOOD(luma(st.bg) > 0.6 ? '#6a5040' : shade(st.bg, -0.1)), D = 2.4;
    b.box(body, 0, low, -D, W, 1.0, 0, 'd'); b.box(body, 0, 1, -D, W, 2.9, -0.15, 'ftd');
    b.box(body, 0, 2.35, -0.15, W, 2.9, 0); b.box(body, 0, 1, -0.15, 0.3, 2.35, 0, 'btd'); b.box(body, W - 0.3, 1, -0.15, W, 2.35, 0, 'btd');
    this.cb.pane(0.3, 1, W - 0.3, 2.35, -0.1, [0.2, 0, W - 0.2, 3], this.cell(st.scene === 'garage' ? 'office' : st.scene), this.tint(), [0.9, 0.25], 1.6, st.seed);
    b.box(WOOD(), 0.2, 0.98, -0.1, W - 0.2, 1.04, 0.3, '');
    b.box(METAL_DARK, -0.25, 2.9, -D - 0.25, W + 0.25, 3.05, 0.7, '');
    b.box(METAL_DARK, 0.3, 3.05, -0.3, W - 0.3, 3.9, -0.15, '');
    this.fascia(0.3, 3.1, W - 0.3, 3.85, -0.05, 0.1);
    this.block(W / 2, 1.45, -D / 2, W, 2.9, D);
    this.lamp(W / 2, 2.5, 1.5, '#ffd49a', 2);
  }
}
