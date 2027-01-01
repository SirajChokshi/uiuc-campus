import { yardSpec } from '../showcase/yard.ts';
import { bannerAt, type Lens, type SignQuad } from '../build-props.ts';
import type { Item, Kind, PedHead, SignalPole } from '../props.ts';
import { lampHeight } from '../survey.ts';
import { bulbOf, finishOf, fixturesOf, isBackless, isShare, isWave, paintOf, stuffOf, surveyed, vivid, yes } from '../traits.ts';
import { clamp, hash2 } from '../util.ts';
import { SPOUT, fountain, jetNozzle } from './civic-water.ts';
import { F, Kit, aloft, merge, type Part, type V3 } from './civic-kit.ts';
import { ARM_Z, flagpole, floodMast, lotLamp, pathLamp, streetLamp, woodPole, type LampSpec } from './civic-poles.ts';
import { bench, bikeRack, bin, bollard, cabinet, charger, corral, drinking, dumpster, emergencyPhone, hydrant, mailbox, meter, picnic, repairStand, type Stuff } from './civic-street.ts';
import { ALU, BLACK, GALV, YELLOW, beacon, crossbuck, isBare, isSign, mast, pedPost, roadSign, signalHead, streetSign, type MastSpec, type PedSpec } from './civic-traffic.ts';

export const POLE_WIRES = [[-1, 10, ARM_Z], [0, 10, ARM_Z], [1, 10, ARM_Z], [0, 6.6, 0]];

export interface Spec {
  key: string;
  size: number; reach: number; tall: boolean;
  cx?: number;
  spray?: [at: number, spread: number, drop: number, rise: number];
  build: (lod: number, marksOnly?: boolean) => Kit;
  part?: (lod: number) => Part;
  marks?: boolean;
}

const IRON = 0x28292b;
export function tame(hex: number, k = 0.8) {
  const c = [hex >> 16, (hex >> 8) & 255, hex & 255], g = (c[0] + c[1] + c[2]) / 3;
  return c.reduce((a, v) => (a << 8) | Math.round(clamp(g * 0.2 + v * 0.8, 38, 225) * (0.5 + k * 0.5)), 0) >>> 0;
}
const q4 = (v: number, s = 0.25) => Math.round(v / s) * s;

function spec(key: (string | number | boolean | undefined)[], size: number, reach: number, f: (k: Kit) => void, o: Partial<Spec> = {}): Spec {
  return { key: key.join('|'), size, reach, tall: reach >= 400, build: (lod, marks = false) => { const k = new Kit(lod, marks); f(k); return k; }, ...o };
}

const NOMINAL: Record<string, number> = { lamp: 8.2, lot_lamp: 9.2, post_lamp: 4.3 };
const FINISH = { bare: ALU, black: BLACK, green: 0x26402f };

const area = (it: Item, n: number, s = 0) => Math.floor(hash2(Math.floor(it.x / 220), Math.floor(it.z / 220), 31 + s) * n);

function lampOf(it: Item): LampSpec {
  const t = it.src?.tags ?? {}, told = surveyed(it.src?.tags), n = NOMINAL[it.kind], rec = told ? lampHeight(it.src!) : 0;
  const h = told && rec ? q4(clamp(rec, n * 0.7, n * 1.5), 0.25) : n;
  const mount = told ? t.lamp_mount ?? '' : '', type = told ? t.lamp_type ?? '' : '', f = told ? finishOf(t) : undefined;
  const led = /led/.test(type), concrete = told && /concrete/.test(t.material ?? '');
  const bulb = told ? bulbOf(t) : undefined, bank: [number, number] | undefined = told && yes(t.banner) && !it.low ? bannerAt(h) : undefined;
  const fx = told ? fixturesOf(t) : 0;
  if (it.kind === 'lamp') {
    const drop = /teardrop|pendant/.test(mount);
    const paint = f ? FINISH[f] : drop || (told && t.lamp_use) ? BLACK : ALU;
    return { h, paint, glow: bulb ?? 0xffe2b8, led, style: drop ? 'drop' : 'cobra', concrete: concrete && !drop, banner: bank, heads: 1 };
  }
  if (it.kind === 'lot_lamp') return { h, paint: f ? FINISH[f] : 0x4a423c, glow: bulb ?? 0xf0f4ff, led: true, style: 'cobra', concrete: false, banner: bank, heads: clamp(fx || 2, 1, 4) };
  const style = it.low ? 'low' : /globe/.test(mount) ? 'globe' : /teardrop|pendant|acorn/.test(mount) ? 'drop' : /lantern/.test(mount) ? 'lantern' : (['lantern', 'globe', led ? 'cone' : 'drop'] as const)[area(it, 3)];
  return { h, paint: f && f !== 'bare' ? FINISH[f] : BLACK, glow: bulb ?? 0xffdcae, led, style, concrete: concrete && f !== 'black', banner: bank, heads: 1 };
}
const lampKey = (L: LampSpec) => [L.h.toFixed(2), L.paint, L.glow, L.led, L.style, L.concrete, L.banner?.join(), L.heads];

export function itemSpec(it: Item): Spec | undefined {
  if (it.yard) return yardSpec(it.yard);
  const t = it.src?.tags, p0 = paintOf(t), paint = p0 === undefined ? undefined : tame(p0), stuff = stuffOf(t), kind: Kind = it.kind;
  if (isSign(kind)) {
    if (it.beacon) return spec(['beacon'], 4, 220, beacon, { marks: true });
    const txt = kind === 'speed_sign' ? it.text?.[0] ?? '25' : undefined;
    return spec([kind, txt], kind === 'access_sign' || kind === 'no_parking_sign' ? 1.6 : 2.6, 180, (k) => roadSign(k, kind, txt), { marks: true });
  }
  switch (kind) {
    case 'lamp': { const L = lampOf(it); return spec([kind, ...lampKey(L)], 9, 650, (k) => streetLamp(k, L)); }
    case 'lot_lamp': { const L = lampOf(it); return spec([kind, ...lampKey(L)], 9, 650, (k) => lotLamp(k, L)); }
    case 'post_lamp': { const L = lampOf(it); return spec([kind, ...lampKey(L)], it.low ? 1.2 : 4.5, it.low ? 90 : 400, (k) => pathLamp(k, L)); }
    case 'floodlight': {
      const n = fixturesOf(t), rec = it.src?.height && it.src.height > 8 ? it.src.height : n && n < 10 ? 13 : n > 25 ? 24 : 18, h = Math.round(rec), c = Math.min(24, n), g = bulbOf(t) ?? 0xf4f6ff;
      return spec([kind, h, c, g], 20, 900, (k) => floodMast(k, h, c, g));
    }
    case 'utility_pole': { const v = Math.floor(hash2(it.x * 10, it.z * 10) * 3), tr = !!it.size; return spec([kind, tr, v], 11, 650, (k) => woodPole(k, tr, v)); }
    case 'flagpole': { const h = Math.round(it.size && it.size > 4 ? it.size : 10); return spec([kind, h], 10, 600, (k) => flagpole(k, h)); }
    case 'street_sign': {
      const names = it.text ?? [''], turn = Math.round(((it.yaw2 ?? it.yaw + Math.PI / 2) - it.yaw) / 0.05) * 0.05;
      return spec([kind, names[1] ? turn.toFixed(2) : ''], 3.2, 180, (k) => streetSign(k, names[1] ? names : [names[0] ?? ''], turn), { marks: true });
    }
    case 'crossbuck': return spec([kind], 4, 300, crossbuck, { marks: true });
    case 'bench': {
      const bare = isBackless(t);
      const s: Stuff = stuff === 'stone' ? { fin: F.concrete, hex: paint ?? 0xb3ada2 } : paint !== undefined ? { fin: F.coat, hex: paint } : (stuff ? stuff === 'wood' : area(it, 2, 1) === 0) ? { fin: F.wood, hex: 0x8a6444 } : { fin: F.coat, hex: IRON };
      return spec([kind, s.fin, s.hex, bare], 2.2, 200, (k) => bench(k, s, bare));
    }
    case 'picnic': {
      const s: Stuff = paint !== undefined ? { fin: F.coat, hex: paint } : stuff === 'stone' ? { fin: F.concrete, hex: 0xb3ada2 } : stuff === 'metal' ? { fin: F.coat, hex: IRON } : { fin: F.wood, hex: 0x8a6a4c };
      return spec([kind, s.fin, s.hex], 2.4, 200, (k) => picnic(k, s));
    }
    case 'hydrant': { const c = p0 === undefined ? 0xa8231c : isBare(p0) ? ALU : paint!; return spec([kind, c], 1.4, 150, (k) => hydrant(k, c)); }
    case 'bike_rack': {
      if (isShare(it.src)) return spec(['corral'], 3.5, 180, corral, { marks: true });
      const n = it.size ?? 4, type = t?.bicycle_parking ?? '', form = isWave(t) ? 'wave' : type === 'bollard' ? 'post' : /rack|grid|grill/.test(type) ? 'grid' : 'hoop';
      const c = p0 !== undefined ? (isBare(p0) ? GALV : paint!) : form === 'wave' ? GALV : IRON;
      return spec([kind, n, c, form], 2.6 + n * 0.3, 200, (k) => bikeRack(k, n, c, form));
    }
    case 'emergency_phone': return spec([kind], 3.2, 300, emergencyPhone, { marks: true });
    case 'bike_repair': return spec([kind], 1.8, 150, repairStand, { marks: true });
    case 'bin': {
      const rec = it.src?.kind === 'recycling';
      if (yes(t?.dual)) return spec(['bins'], 1.8, 160, (k) => { k.at(-0.36, 0, 0, () => bin(k, { fin: F.coat, hex: IRON }, false)); k.at(0.36, 0, 0, () => bin(k, { fin: F.coat, hex: 0x2a5596 }, true)); });
      const s: Stuff = stuff === 'stone' ? { fin: F.concrete, hex: 0 } : { fin: F.coat, hex: paint ?? (rec ? 0x2a5596 : IRON) };
      return spec([kind, s.fin, s.hex, rec], 1.5, 160, (k) => bin(k, s, rec));
    }
    case 'bollard': { const c = p0 !== undefined && (vivid(p0) || isBare(p0)) ? paint : undefined; return spec([kind, c], 1.2, 140, (k) => bollard(k, c)); }
    case 'mailbox': return spec([kind], 1.6, 160, mailbox, { marks: true });
    case 'meter': return spec([kind], 1.5, 140, meter);
    case 'drinking': return spec([kind], 1.6, 140, drinking);
    case 'cabinet': return spec([kind, !it.src], 2, 200, (k) => cabinet(k, !it.src));
    case 'charger': return spec([kind], 2, 160, charger);
    case 'dumpster': { const c = hash2(it.x * 10, it.z * 10) < 0.6 ? 0x31553c : 0x2a4062; return spec([kind, c], 2.6, 250, (k) => dumpster(k, c)); }
    case 'fountain': { const r = q4(clamp(it.size ?? 3, 1.2, 15)); return spec([kind, r], r * 3, 500, (k) => fountain(k, r), { spray: [SPOUT, clamp(Math.min(1.6, r * 0.36) * 0.75, 0.3, 1.2), 0.72, 0.8] }); }
    case 'jet': { const s = it.size ?? 1; return spec([kind, s], 3, 200, jetNozzle, { spray: [0, s * 0.9, 0, s * 2] }); }
    default: return undefined;
  }
}

const shared = new Map<string, Part>();
function cached(key: string, lod: number, f: (k: Kit) => void) {
  const id = `${key}#${lod}`;
  let p = shared.get(id);
  if (!p) { const k = new Kit(lod); f(k); shared.set(id, (p = aloft(k.data(-10)))); }
  return p;
}

export function mastSpec(p: SignalPole): Spec {
  const m0 = p.more, paint = m0?.paint === undefined ? BLACK : isBare(m0.paint) ? ALU : tame(m0.paint), lamp = m0?.lamp?.tags;
  const head = m0?.src.tags?.colour === 'yellow' && m0.paint !== undefined ? YELLOW : 0x232323;
  const m: MastSpec = {
    arm: q4(Math.max(1, p.arm || 1), 0.1), heads: p.heads.map((d) => q4(d, 0.05)).map((d) => +d.toFixed(2)), paint, head, post: !!m0?.post, mount: m0?.mount ?? 0, name: p.name || undefined,
    lamp: m0?.lamp ? { glow: bulbOf(lamp) ?? 0xffe2b8, led: /led/.test(lamp?.lamp_type ?? ''), drop: /teardrop|pendant/.test(lamp?.lamp_mount ?? '') } : undefined,
  };
  const key = ['mast', m.post, m.mount, paint, head, m.post ? '' : m.arm.toFixed(1), m.post ? '' : m.heads.join(), m.lamp && JSON.stringify(m.lamp), !m.post && !!m.name, !m.post && Math.min(...m.heads) > 3];
  const s = spec(key, m.post ? 4.5 : 12, m.post ? 450 : 750, (k) => mast(k, m), { marks: true, cx: m.post ? 0 : m.arm / 2 });
  s.part = (lod) => {
    const k = new Kit(lod), at: V3[] = [], h = cached(`head${head}`, lod, (q) => signalHead(q, head));
    mast(k, m, { head: (_, x, y, z) => at.push([x, y, z]) });
    return merge([{ p: k.data(m.mount ? -10 : 0) }, ...at.map((q) => ({ p: h, at: q }))]);
  };
  return s;
}

export function pedSpec(p: PedHead, only: boolean): Spec | undefined {
  const mount = p.more?.mount ?? 0;
  if (only && mount) return undefined;
  const s: PedSpec = { paint: p.more?.paint === undefined ? BLACK : isBare(p.more.paint) ? ALU : tame(p.more.paint), mount: q4(mount, 0.01), button: !!p.more?.button, only };
  return spec(['ped', s.paint, s.mount.toFixed(2), s.button, only], 3.2, 300, (k) => pedPost(k, s), { marks: !only });
}

export const partOf = (s: Spec, lod: number) => (s.part ? s.part(lod) : s.build(lod).data());

export function marksOf(s: Spec | undefined, o: { x: number; y: number; z: number; yaw: number; c?: { i: number }; phase?: number }, signs: SignQuad[], lenses: Lens[], far = false) {
  if (!s?.marks) return;
  const k = s.build(0, true), c = Math.cos(o.yaw), sn = Math.sin(o.yaw);
  const w = (x: number, y: number, z: number, out: number[]) => out.push(o.x + x * c + z * sn, o.y + y, o.z - x * sn + z * c);
  if (!far) for (const q of k.signs) { const out: number[] = []; for (let i = 0; i < 12; i += 3) w(q.c[i], q.c[i + 1], q.c[i + 2], out); signs.push({ key: q.key, c: out }); }
  if (far && o.c === undefined) return;
  for (const l of k.lamps) { const a: number[] = []; w(...l.at, a); lenses.push({ x: a[0], y: a[1], z: a[2], yaw: o.yaw + l.yaw, c: o.c?.i ?? 0, phase: l.slot === 4 ? (l.at[0] > 0 ? 1 : 0) : o.phase ?? 0, slot: l.slot }); }
}
