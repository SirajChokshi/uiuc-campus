import { Box3, type Object3D } from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { FxEmitter, FxKind, FxOpts } from '../../api.ts';
import { fireOf, type FirePatch, type FirePose, type FireService, type Fuel } from '../api.ts';
import { overFire, throwEmbers, type MissionBurn, type MissionFire } from './burn.ts';
import { FORMS, formPatches, isForm, type MissionForm } from './forms.ts';
import { missionFire } from './index.ts';

interface Car { position: V3; yaw: number; size: V3; alive?: boolean }
export interface FireSpot {
  spec: { form: string; yaw: number; model?: string; facade?: { base: number; height: number } };
  src: V3;
  vehicle?: Car;
  prop?: Object3D;
  lift?: number;
  fore?: number;
}
export interface SpotState { lit: boolean; heat: number; embers?: boolean; warm?: number; water: number; smoke: number }

const LEASE = 3;
const burns = new WeakMap<object, MissionBurn>();
const made = new WeakMap<object, MissionFire>();
const looks = new WeakMap<object, { k: number; smoke: number }>();
const knocked = new WeakMap<object, { yaw: number; down: boolean }>();

export const sharedFire = (ctx: Ctx | undefined): FireService | null => (ctx ? fireOf(ctx) ?? ctx.services?.fx?.fire ?? null : null);
export const spotFire = (f: object): MissionBurn | null => { const b = burns.get(f); return b?.burning ? b : null; };

export function overFlames(ctx: Ctx, water: Object3D) {
  const s = sharedFire(ctx);
  if (s) water.renderOrder = Math.max(water.renderOrder, overFire(s));
}

export function carryFire(f: object, turn: number, down: boolean) { knocked.set(f, { yaw: turn, down }); }

export const spotHandle = (f?: object): FxEmitter & { readonly swell: number } => ({ strength: 0, get swell() { return (f && looks.get(f)?.k) ?? 1; }, stop() {} });

function fuelOf(form: MissionForm, model = ''): Fuel | undefined {
  if (/crate|chair|board|box|wood|pallet/.test(model)) return 'wood';
  if (/heater|keg/.test(model) && form === 'bin') return 'gas';
  return undefined;
}

const box = new Box3();
function measure(o: Object3D, form: MissionForm): V3 | null {
  if (!o.children.length) return null;
  const r = o.rotation.clone(), q = o.quaternion.clone();
  o.rotation.set(0, 0, 0);
  o.updateMatrixWorld(true);
  box.setFromObject(o);
  o.rotation.copy(r); o.quaternion.copy(q);
  o.updateMatrixWorld(true);
  if (box.isEmpty()) return null;
  const x = box.max.x - box.min.x, y = box.max.y - o.position.y, z = box.max.z - box.min.z;
  const u = FORMS[form].size;
  return x > 0.2 && y > 0.2 && z > 0.2 && x < 6 && y < 4 && z < 6 ? { x: Math.min(x, u.x * 1.5), y: Math.min(y, u.y * 1.3), z: Math.min(z, u.z * 1.5) } : null;
}

function describe(ctx: Ctx, f: FireSpot): MissionFire {
  const form: MissionForm = isForm(f.spec.form) ? f.spec.form : 'bin', look = FORMS[form], v = f.vehicle, o = f.prop, wall = f.spec.facade;
  const yaw = f.spec.yaw, lift = f.lift ?? look.lift;
  const m: MissionFire = { form, src: f.src, yaw, lift, owner: v ?? o ?? f, fuel: fuelOf(form, f.spec.model), lease: LEASE };
  if (v) {
    m.follow = (p: FirePose) => { p.yaw = v.yaw; return v.alive !== false; };
    if (form === 'car') {
      m.size = { x: v.size.x, y: v.size.y, z: v.size.z };
      m.car = { fore: f.fore ?? v.size.z * 0.35, lift };
    } else if (form === 'tank') m.size = { x: Math.min(1.6, v.size.x * 0.8), y: 0.6, z: 1.1 };
    return m;
  }
  if (wall) {
    if (form === 'roof') {
      const B = ctx.services?.buildings, c = Math.cos(yaw), s = Math.sin(yaw), x0 = f.src.x, y0 = f.src.y, z0 = f.src.z;
      m.fit = (list: FirePatch[]) => list.map((p) => {
        const h = B?.roofHeight?.(x0 + c * p.at.x + s * p.at.z, z0 - s * p.at.x + c * p.at.z);
        return h !== undefined && Math.abs(h - 0.2 - y0) < 2 ? { ...p, at: { x: p.at.x, y: p.at.y + h - 0.2 - y0, z: p.at.z } } : p;
      });
    } else m.room = Math.max(0, wall.base + wall.height - f.src.y - look.size.y);
    return m;
  }
  if (o) {
    const size = measure(o, form);
    if (size) m.size = size;
    else if (o.children.length) m.size = { ...look.size };
    m.follow = (p: FirePose) => {
      const k = knocked.get(f);
      p.yaw = k ? yaw + k.yaw : yaw;
      return true;
    };
  }
  return m;
}

const fitted = new WeakMap<MissionBurn, boolean>();
function refit(f: FireSpot, b: MissionBurn) {
  const m = made.get(f)!, down = !!knocked.get(f)?.down, was = fitted.get(b);
  const late = !m.size && f.prop!.children.length > 0;
  if (!late && (was ?? false) === down) return;
  if (late) m.size = measure(f.prop!, b.form) ?? { ...FORMS[b.form].size };
  fitted.set(b, down);
  const size = m.size as V3, lift = f.lift ?? FORMS[b.form].lift;
  b.reshape(formPatches(b.form, down ? { x: Math.max(size.x, size.y * 0.8), y: Math.min(size.y, size.z), z: size.z } : size, { lift }));
}

export function showSpot(ctx: Ctx, f: FireSpot, st: SpotState, grown = false) {
  const s = sharedFire(ctx);
  if (!s) return;
  let b = spotFire(f);
  const on = st.lit || st.embers || st.smoke > 0;
  if (!b) {
    if (!on) return;
    const m = made.get(f) ?? describe(ctx, f);
    made.set(f, m);
    b = missionFire(s, { ...m, heat: st.lit ? Math.max(0.01, st.heat) : 0, grown: grown && st.lit });
    burns.set(f, b);
    const l = looks.get(f);
    if (l) b.swell(l.k, l.smoke);
  }
  if (f.prop && !f.vehicle) refit(f, b);
  b.keep();
  b.heat = st.lit ? Math.max(0.01, st.heat) : 0;
  b.smoke = st.lit ? undefined : st.embers ? Math.max(0.3, st.smoke) : st.smoke;
  b.smoulder(st.embers && !st.lit ? 0.2 + 0.8 * (st.warm ?? 0) : 0);
  b.douse = st.water;
  if (!on) b.stop();
}

export function endSpot(f: object) { burns.get(f)?.stop(); burns.delete(f); }

export function swellSpot(f: object, k: number, smoke: number) {
  looks.set(f, { k, smoke });
  spotFire(f)?.swell(k, smoke);
}

export function doorSmoke(s: FireService, at: V3, yaw: number): FxEmitter {
  const b = missionFire(s, { form: 'door', src: { x: at.x, y: at.y - 1.8, z: at.z }, yaw, heat: 0 });
  b.smoke = 0;
  return {
    get strength() { return b.smoke ?? 0; },
    set strength(k: number) { b.smoke = k; },
    stop() { b.stop(); },
  };
}

export function spotBurst(ctx: Ctx, spots: readonly FireSpot[], kind: FxKind, at: V3, o: FxOpts): boolean {
  if (kind === 'sparks') {
    const s = sharedFire(ctx);
    return !!s && throwEmbers(s, at, { fuel: 'wood', radius: 0.4 * (o.scale ?? 1), dir: o.dir, velocity: o.velocity, embers: Math.min(1.5, Math.max(0.4, (o.count ?? 12) / 12)) });
  }
  if (kind !== 'fire' && kind !== 'smoke' && kind !== 'steam') return false;
  const s = sharedFire(ctx);
  if (!s) return false;
  const k = o.scale ?? 1, f = spots.find((q) => q && Math.hypot(q.src.x - at.x, q.src.y - at.y, q.src.z - at.z) < 0.5);
  const form: MissionForm = f && isForm(f.spec.form) ? f.spec.form : 'bin', look = FORMS[form];
  const radius = Math.min(3, 0.5 * k + 0.2);
  if (kind === 'fire') {
    const fuel = (f && fuelOf(form, f.spec.model)) ?? look.fuel, wide = Math.max(look.size.x, look.size.z);
    const ball = f && fuel !== 'fuel' && fuel !== 'gas' && k < 3 ? Math.min(0.8, 0.3 + wide * 0.3) : Math.min(2.2, 0.4 * k + 0.2);
    s.burst({ x: at.x, y: at.y + ball * 0.5, z: at.z }, { fuel, radius: ball, dir: o.dir ?? { x: 0, y: 1, z: 0 }, embers: 1.3 });
    if (f) spotFire(f)?.flare(Math.min(1, k / 3));
  } else if (kind === 'steam') s.smoke(at, { radius, steam: 1, soot: 0.1, density: 1.2, linger: 1.3 });
  else {
    const hex = o.color, c = typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex) ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) : [0.2, 0.2, 0.2];
    const tinted = Math.max(...c) - Math.min(...c) > 0.15;
    s.smoke(at, { radius, dir: o.dir, soot: Math.max(0, 1 - (c[0] + c[1] + c[2]) / 2), ...(tinted ? { tint: [c[0] * c[0], c[1] * c[1], c[2] * c[2]] as const } : {}), density: Math.min(1.5, 0.9 + (o.count ?? 12) / 40), linger: tinted ? 1.5 : 1.2 });
  }
  return true;
}
