import * as THREE from 'three/webgpu';
import { branded } from '../gen/brands.ts';
import { clamp } from '../geom.ts';
import { KINDS, type Kind, type Use } from '../kinds.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import type { Mat } from '../mesher.ts';
import type { PRoom } from '../plan.ts';
import type { Floor, Pass, Tone } from './pass.ts';
import { ownerOf, styledBy } from './claimed.ts';
import { shapeOf, tended } from './tpl-light-dusk.ts';
import type { Shape } from './light-field.ts';
import { chosenLight, kelvinTone, presetFor, type LightPreset } from './light-presets.ts';

type RGB = [number, number, number];

const HOME = new Set<Kind>(['living', 'bedroom', 'kitchen', 'hall', 'apartment', 'dining_room', 'bathroom', 'dorm']);
const COSY = new Set<Kind>(['lounge', 'cafe', 'restaurant', 'worship', 'ballroom', 'game_room', 'bar', 'theater', 'library', 'music']);
const WORK = new Set<Kind>(['lab', 'clinic', 'kitchen_pro', 'workshop', 'garage', 'mechanical', 'storage', 'studio', 'gallery', 'computer_lab', 'gym', 'fitness', 'restroom', 'locker', 'laundry']);
const WAYS = new Set<Kind>(['corridor', 'hall', 'concourse', 'stairs', 'elevator', 'lobby']);
const HOMELY = new Set<Use>(['house', 'apartments', 'dorm', 'hotel']);
const MEETING = new Set<Use>(['civic', 'office', 'academic', 'research', 'library', 'medical', 'hotel', 'dorm', 'house', 'apartments', 'union', 'worship', 'industrial']);
const SHOW = /theat|cinema|movie|screening|auditorium|concert|opera|playhouse|black ?box|planetarium/i;

const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const lampTone = (w: number): RGB => [1, 0.93 - w * 0.12, 0.86 - w * 0.3];
const even = (c: RGB): RGB => { const k = 0.9 / lum(c); return [c[0] * k, c[1] * k, c[2] * k]; };

const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const hexRGB = (h: number): RGB => [lin((h >> 16) & 255), lin((h >> 8) & 255), lin(h & 255)];

const bounce = new WeakMap<PRoom, number>();

const authored = (r: PRoom) => !!r.src.space && !r.src.space.derived;
const spared = (r: PRoom) => r.kind === 'reserved' || !!r.src.home || !!r.look?.classic || !!branded(r);

function albedo(st: Stage, m: Mat, c: number) {
  if (m.startsWith('weave:')) return lum(hexRGB(parseInt(m.split(':')[2], 16) || 0x808080));
  if (!m.startsWith('lib:') || m.endsWith(':tint')) return lum(hexRGB(c));
  const col = (st.surf.get(m) as THREE.MeshStandardMaterial).color;
  return col ? lum([col.r, col.g, col.b]) : 0.4;
}

export function reflectance(wall: number, floor: number, ceil: number) { return wall * 0.5 + floor * 0.3 + ceil * 0.2; }

function measure(st: Stage, f: Finish) {
  const roof = f.roof ?? (f.ceil === 'tile' ? 'ceiling_tile' : f.ceil === 'open' ? 'concrete' : 'wall_paint');
  return reflectance(albedo(st, f.wall, f.wc), albedo(st, f.floor, f.fc), f.ceil === 'sky' ? 0.5 : albedo(st, roof, f.rc));
}

const everyday = (f: Floor, r: PRoom) => r.kind === 'theater' && MEETING.has(f.use) && !SHOW.test(`${r.src.name ?? ''} ${r.src.use ?? ''} ${f.b.name ?? ''}`);

export function lightFor(f: Floor, r: PRoom, was: { col: RGB; power: number }, refl?: number): { col: RGB; power: number } {
  const k = r.kind, mood = r.src.space?.light, said = authored(r);
  const glass = r.windows.reduce((s, o) => s + o.w * o.h, 0) / Math.max(r.area, 6);
  let w = KINDS[k].warm;
  if (HOME.has(k) || (WAYS.has(k) && HOMELY.has(f.use))) w = 0.85;
  else if (COSY.has(k)) w = Math.max(w, 0.75);
  else if (WORK.has(k)) w = Math.max(w, 0.42);
  else w = Math.max(w, WAYS.has(k) ? 0.62 : 0.55);
  if (glass < 0.04 && !WORK.has(k)) w = Math.min(1, w + 0.08);
  if (everyday(f, r)) w = 0.6;

  const soft = k === 'bar' || (k === 'theater' && !everyday(f, r));
  let least = 1.02;
  if (soft) least = 0.98;
  else if (everyday(f, r) || k === 'storage' || k === 'garage' || k === 'mechanical') least = 1.1;
  else if (WAYS.has(k)) least = 1.06;

  const own = chosenLight(r)?.preset;
  if (own) return { col: kelvinTone(own.kelvin), power: own.level };
  const p = presetFor(everyday(f, r) ? 'meeting' : r.kind);
  least = Math.max(least, p.level);
  let col = kelvinTone(p.kelvin), power = Math.max(was.power, least);
  if (said) {
    col = was.col;
    power = was.power;
    if (mood === 'cool') col = even([1, 0.97, 0.93]);
    if (mood === 'dim') { power = Math.max(was.power, soft ? 0.9 : 0.96); col = even(lampTone(Math.max(w, 0.8))); }
    else if (!mood) { col = kelvinTone(p.kelvin); power = Math.max(was.power, least - 0.04); }
    else power = Math.max(was.power, Math.min(least, 1));
    return { col, power };
  }
  const most = soft ? 1.06 : 1.28;
  if (refl !== undefined && refl < 0.4) power = Math.max(power, Math.min(most, least * (0.4 / Math.max(refl, 0.1)) ** 0.3));
  if (r.h > 6) power = Math.max(power, Math.min(most, 1.2, least + (r.h - 6) * 0.02));
  return { col, power: Math.max(was.power, Math.min(power, most)) };
}

function presetOf(f: Floor, r: PRoom): LightPreset {
  const own = chosenLight(r);
  if (own) return own.preset;
  const p = presetFor(everyday(f, r) ? 'meeting' : r.kind);
  return r.src.space?.light === 'dim' ? { ...p, sun: 0, exposure: 1, floor: 1, ceiling: 1, ease: Math.min(p.ease, 0.15) } : p;
}

export function shapeFor(f: Floor, r: PRoom, refl = 0.5): Shape {
  return shapeOf(presetOf(f, r), refl);
}

export function adaptFor(r: PRoom, refl?: number) {
  if (refl === undefined) return 0;
  const soft = r.kind === 'bar' || r.kind === 'theater' || r.src.space?.light === 'dim';
  const from = soft ? 0.12 : 0.14;
  return refl >= from ? 0 : clamp((from - refl) / (from - 0.04), 0, 1) * (soft ? 0.85 : 1);
}

const rgbOf = (c: THREE.Color): RGB => [c.r, c.g, c.b];
const usualOf = (r: PRoom) => ({ col: [1, 0.93 - KINDS[r.kind].warm * 0.12, 0.86 - KINDS[r.kind].warm * 0.3] as RGB, power: KINDS[r.kind].light });

function retune(f: Floor, st: Stage, only?: (r: PRoom) => boolean) {
  const tones = new Map<number, { hex: number; power: number }>();
  for (const r of f.plan.rooms) {
    const own = !!chosenLight(r), held = ownerOf(f.plan, r.i) as Pass | undefined;
    if ((only && !only(r)) || (spared(r) && !own && !held)) continue;
    bounce.set(r, measure(st, st.fin[r.i]));
    if (held && !own && held.light?.(f, r, { col: new THREE.Color(1, 1, 1), power: 1 })) continue;
    tended.set(r, { ...shapeFor(f, r, bounce.get(r)), adapt: adaptFor(r, bounce.get(r)) });
    if (r.src.space?.light && !own) continue;
    const t = lightFor(f, r, usualOf(r), bounce.get(r)), top = Math.max(...t.col);
    const enc = (v: number) => { v /= top; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); };
    tones.set(r.i, { hex: (enc(t.col[0]) << 16) | (enc(t.col[1]) << 8) | enc(t.col[2]), power: 2 * t.power });
  }
  const hung = f.plan.rooms.map((): { x: number; z: number }[] => []);
  for (const l of st.lamps) {
    const [x, z] = f.plan.frame.toLocal(l.x, l.z);
    hung[l.room]?.push({ x, z });
    const t = tones.get(l.room);
    if (!t) continue;
    l.color = t.hex;
    l.power = Math.max(l.power, t.power);
  }
  const most = Math.max(st.lamps.length, 240);
  const G = f.plan.grid;
  for (const [i, t] of tones) {
    const r = f.plan.rooms[i], here = hung[i];
    const refl = bounce.get(r) ?? 0.4;
    if (r.area < 30 || !r.reached || refl > 0.45) continue;
    const gap = WAYS.has(r.kind) ? 10 : 14, step = 1.5;
    const spots = (st.fixtures ?? []).filter((q) => q.room === i).map((q) => [q.x, q.z]);
    for (let x = r.box.x0 + step / 2; x < r.box.x1; x += step) for (let z = r.box.z0 + step / 2; z < r.box.z1; z += step) {
      const k = G.idx(x, z);
      if (k >= 0 && f.plan.cellRoom[k] === i) spots.push([x, z]);
    }
    for (const [x, z] of spots) {
      if (st.lamps.length >= most) return;
      if (here.some((h) => Math.hypot(h.x - x, h.z - z) < gap)) continue;
      here.push({ x, z });
      st.lamps.push({ ...st.W(x, Math.max(2.2, Math.min(r.h - 0.7, 6)), z), color: t.hex, power: t.power * clamp(1.1 - refl * 1.6, 0.3, 0.7), range: clamp(r.h * 2.6, 7, 14), room: i });
    }
  }
}

export const pass: Pass = {
  light(f, r, tone: Tone) {
    if (spared(r) && !chosenLight(r) && !ownerOf(f.plan, r.i)) return;
    tended.set(r, { ...shapeFor(f, r, bounce.get(r)), adapt: adaptFor(r, bounce.get(r)) });
    const t = lightFor(f, r, { col: rgbOf(tone.col), power: tone.power }, bounce.get(r));
    return { col: tone.col.clone().setRGB(t.col[0], t.col[1], t.col[2]), power: clamp(t.power, 0, 2) };
  },
  draw: (f, st) => retune(f, st),
};

export const ownedLight: Pass = {
  light: (f, r, tone) => pass.light!(f, r, tone),
  draw: (f, st) => retune(f, st, (r) => !!styledBy(f.plan, r.i)),
};
