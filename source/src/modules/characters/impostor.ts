import * as THREE from 'three/webgpu';
import type { Model, Piece } from './authored.ts';
import { kitLevel, type Assembly, type KitLevel } from './kit/assemble.ts';
import { shownBy } from './identity/gender.ts';
import { packed } from './kit/cast.ts';
import { SLOTS, partKey, type Channel, type KitLook, type Slot } from './kit/format.ts';
import { STYLE, bit, type Look, type Part } from './looks.ts';
import { HEAD, JAW, NECK, clav, foot, fore, hand, shin, thigh, upper, type Rig } from './rig.ts';

type C = [number, number, number];

function sampler(map: THREE.Texture | null, S = 512) {
  const img = map?.image as CanvasImageSource | undefined;
  if (!img || typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  let d: Uint8ClampedArray;
  try { g.drawImage(img, 0, 0, S, S); d = g.getImageData(0, 0, S, S).data; } catch { return null; }
  const at = (t: number) => Math.min(S - 1, Math.max(0, Math.floor(t * S)));
  return (u: number, v: number): C => { const o = (at(map!.flipY ? 1 - v : v) * S + at(u)) * 4; return [d[o], d[o + 1], d[o + 2]]; };
}

const lum = (c: C) => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1;
function typical(l: C[]): C | null {
  if (l.length < 4) return null;
  const s = [...l].sort((a, b) => lum(a) - lum(b)).slice(l.length >> 2, (l.length * 3) >> 2);
  return [0, 1, 2].map((i) => s.reduce((t, c) => t + c[i], 0) / s.length) as C;
}
const hex = (c: C) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const lift = (c: C) => c.map((v) => Math.min(255, v * 1.1)) as C;
const apart = (a: C, b: C) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const AREAS = ['skin', 'hair', 'chest', 'arm', 'fore', 'thigh', 'shin', 'foot', 'pack'] as const;
type Area = (typeof AREAS)[number];
type Seen = Record<Area, C[]>;
const none = (): Seen => Object.fromEntries(AREAS.map((k) => [k, []])) as unknown as Seen;

function look(m: Model, rig: Rig, g: THREE.BufferGeometry, px: (u: number, v: number) => C, idx: ArrayLike<number>, from: number, to: number, B: Seen) {
  const head = rig.rest[HEAD], hipY = rig.rest[thigh(0)].y, kneeY = rig.rest[shin(0)].y, elbowY = rig.rest[fore(0)].y;
  const P = g.attributes.position, U = g.attributes.uv, I = g.attributes.aBones;
  for (let t = from; t + 2 < to; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2], bone = I.getX(a);
    const avg = (f: (i: number) => number) => (f(a) + f(b) + f(c)) / 3;
    const y = avg((i) => P.getY(i)), z = avg((i) => P.getZ(i)), s = P.getX(a) > 0 ? 1 : 0, col = px(avg((i) => U.getX(i)), avg((i) => U.getY(i)));
    if (bone === HEAD || bone === JAW) { if (y > head.y + 0.09 || (z > head.z + 0.06 && y > head.y)) B.hair.push(col); }
    else if (bone === hand(s) || bone === hand(s) + 1) B.skin.push(col);
    else if (bone >= foot(s) && bone < foot(s) + 2) B.foot.push(col);
    else if (bone === shin(s)) { if (y > kneeY - 0.35) B.shin.push(col); }
    else if (bone === thigh(s)) { if (y > kneeY + 0.04 && y < hipY - 0.04) B.thigh.push(col); }
    else if (bone === fore(s)) { if (y > elbowY - 0.2) B.fore.push(col); }
    else if (bone === upper(s)) B.arm.push(col);
    else if (bone < NECK || bone === clav(s)) {
      if (m.backpack && z > 0.25 && y > hipY + 0.1) B.pack.push(col);
      else if (z < 0.15 && y > hipY + 0.08 && y < hipY + 0.26) B.chest.push(col);
    }
  }
}

const samplerOf = ({ geometry: g, material }: Piece) => {
  const px = sampler(material.map);
  return px && g.attributes.uv && g.index ? px : null;
};

export function makeProxy(m: Model, rig: Rig): Partial<Look> | null {
  const far = m.lods.get(m.far) ?? [], kit = kitLevel(far);
  if (kit) {
    const parts = new Map<string, Seen>();
    for (const s of kit.shared) {
      const px = samplerOf(s.piece);
      if (!px) return null;
      for (const r of s.layout.ranges) {
        const k = partKey(r.slot, r.name);
        let B = parts.get(k);
        if (!B) parts.set(k, (B = none()));
        look(m, rig, s.piece.geometry, px, s.all, r.i, r.i + r.n, B);
      }
    }
    const own = (a: Assembly) => {
      const B = none();
      for (const slot of SLOTS) {
        const seen = a.parts[slot] ? parts.get(partKey(slot, a.parts[slot]!)) : undefined;
        if (seen) for (const k of AREAS) for (const c of seen[k]) B[k].push(c);
      }
      return standIn(m, B);
    };
    const base = own(kit.base);
    if (base) kits.set(m, { kit, own, made: new WeakMap([[kit.base, base]]), worn: new WeakMap() });
    return base;
  }
  const B = none();
  for (const p of far) {
    const px = samplerOf(p), idx = p.geometry.index;
    if (!px || !idx) return null;
    look(m, rig, p.geometry, px, idx.array, 0, idx.count, B);
  }
  return standIn(m, B);
}

const kits = new WeakMap<Model, { kit: KitLevel; own: (a: Assembly) => Partial<Look> | null; made: WeakMap<Assembly, Partial<Look>>; worn: WeakMap<KitLook, Partial<Look>> }>();
const rgb = (h: string): C => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as C;
export function proxyOf(m: Model, look?: KitLook | null): Partial<Look> | null | undefined {
  const k = look && m.proxy ? kits.get(m) : undefined;
  if (!k) return m.proxy;
  let p = k.worn.get(look!);
  if (p) return p;
  const a = k.kit.wear(look!.parts);
  let cut = k.made.get(a);
  if (!cut) k.made.set(a, (cut = k.own(a) ?? m.proxy!));
  const kit = k.kit.kit, on = (s: Slot) => kit.parts.find((q) => q.slot === s && q.name === a.parts[s]);
  const dye = (c: Channel, cloth = false) => { const v = look!.colours?.[c]; return v && /^#[0-9a-f]{6}$/i.test(v) ? (cloth ? hex(lift(rgb(v))) : v) : undefined; };
  const of = (s: Slot) => { const c = on(s)?.colour; return c ? dye(c, c !== 'skin' && c !== 'hair') : undefined; };
  const shirt = of('outer') ?? of('top'), pants = of('bottom') ?? (on('top')?.covers.includes('bottom') ? of('top') : undefined), bag = packed(kit, look!);
  p = { ...cut, skin: dye('skin') ?? cut.skin, hair: dye('hair') ?? cut.hair };
  if (shirt) p.shirt = p.accent = shirt;
  if (pants) p.pants = pants;
  if (bag) { p.pack = of('acc') ?? cut.pack; p.parts = (cut.parts ?? 0) | bit('backpack'); }
  k.worn.set(look!, p);
  return p;
}

function standIn(m: Model, B: Seen): Partial<Look> | null {
  const skin = typical(B.skin), shirt = typical([...B.chest, ...B.arm, ...B.arm]), pants = typical(B.thigh);
  if (!skin || !shirt || !pants) return null;
  const bare = (cloth: C, part: C | null) => !!part && apart(part, skin) < 50 && apart(part, skin) < apart(part, cloth);
  const has = (t: RegExp) => m.tags.some((g) => t.test(g)), female = shownBy(m) === 'female';
  const hair: Part = female ? 'hairLong' : 'hairCrop';
  const hat = m.role === 'police' ? bit('policeCap') : has(/^beanie$/) ? bit('beanie') : has(/^cap$/) ? bit('cap') : 0;
  const hairC = hex(typical(B.hair) ?? [30, 24, 20]), pack = typical(B.pack) ?? shirt;
  return {
    skin: hex(skin), hair: hairC, shirt: hex(lift(shirt)), accent: hex(lift(shirt)), pants: hex(lift(pants)), shoes: hex(typical(B.foot) ?? [60, 60, 60]), pack: hat && !m.backpack ? hairC : hex(pack),
    sleeve: has(/^(tshirt|shorts|jersey|apron)$/) || bare(shirt, typical(B.fore)) ? 0.3 : 0.96,
    legs: has(/shorts/) || bare(pants, typical(B.shin)) ? 0.4 : 1,
    hem: 0, loose: has(/coat|puffer/) ? 1.4 : 1.15, style: STYLE.plain, print: -1, backPrint: -1, denim: 0, beard: 0, variant: 0,
    female, fem: female ? 0.9 : 0, weight: 0, muscle: 0.3, parts: bit(hair) | hat | (m.backpack ? bit('backpack') : 0),
  };
}
