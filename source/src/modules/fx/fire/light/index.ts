import type { V3 } from '../../../../core/physics.ts';
import type { FireBurst } from '../api.ts';
import { driveKind } from '../drive/owners.ts';
import { Sight, clamp, fin, smooth } from '../embers/view.ts';
import { FUELS } from '../fuels.ts';
import type { FireLayer, FireWorld, LiveFire } from '../layer.ts';
import { hookLamps, mainFire, otherFires, takesOthers } from './hook.ts';

const SLOTS = 4, FLASHES = 4, NIGHT = 50, DAY = 0.05, INDOORS = 0.6;
const PASS = 0.6;

export function sceneryCap(range: number, r: number, g: number, b: number) {
  const top = Math.max(r, g, b, 1e-3), vivid = smooth(0.6, 0.9, 1 - Math.min(r, g, b) / top);
  return ((1.5 - 0.7 * vivid) * Math.max(1, range / 3) ** 2) / (1.5 * top);
}

const scenery = (cap: number, steady: number, now: number, gain: number) => Math.min(1, (0.86 * cap * Math.sqrt(gain / NIGHT)) / (gain * 0.65 + steady * 0.35), cap / Math.max(now, 1e-3));

export const lightFlicker = (f: number) => 1 + 0.15 * Math.tanh((f - 1) * 5);

interface Slot { id: number; x: number; y: number; z: number; range: number; power: number; flicker: number; r: number; g: number; b: number; score: number; seen: number; ox: number; oz: number; floor: number; ax: number; az: number }
interface Flash { x: number; y: number; z: number; range: number; power: number; age: number; life: number; r: number; g: number; b: number; floor: number }

export function createLayer(w: FireWorld): FireLayer {
  const slots: Slot[] = Array.from({ length: SLOTS }, () => ({ id: 0, x: 0, y: 0, z: 0, range: 10, power: 0, flicker: 1, r: 1, g: 0.4, b: 0.1, score: 0, seen: 0, ox: 0, oz: 0, floor: 0, ax: 0, az: 0 }));
  const flashes: Flash[] = Array.from({ length: FLASHES }, () => ({ x: 0, y: 0, z: 0, range: 10, power: 0, age: 1, life: 1, r: 1, g: 0.5, b: 0.2, floor: 0 }));
  const lamp = { id: 0, was: 0, far: false, x: 0, y: 0, z: 0, range: 18, power: 0, pass: 1, fx: 0, fy: 0, fz: 0, fp: 0, fr: 18 };
  const sight = new Sight();
  let frame = 0, flash = 0, evicted = 0, idle = false;
  if (w.lamp) { w.lamp.intensity = 0; w.lamp.castShadow = false; w.root.add(w.lamp); }

  const level = (w: FireWorld) => (w.indoors ? INDOORS : DAY + (1 - DAY) * smooth(0.05, 0.8, w.night));
  const powerOf = (f: LiveFire) => {
    let area = 0;
    for (const p of f.patches) if (p.height > 0.01) area += p.heat * p.caught * (p.shape === 'seam' ? Math.max(p.width * p.length, Math.max(p.width, p.length) * 0.3) : p.width * p.length);
    const size = Math.min(1.8, 0.6 + Math.sqrt(area) * 0.45);
    return Math.sqrt(f.heat) * smooth(0, 0.3, f.heat) * f.look.light * fin(f.spec.light, 1) * size * (1 + f.surge * 0.3) * (1 - f.douse * 0.3) * Math.min(1, f.lod * 3);
  };

  const aim = (s: Slot, f: LiveFire, power: number, dt: number) => {
    const t = w.time + f.seed * 10, sway = Math.min(0.12, 0.04 + f.radius * 0.04);
    let ox = 0, oz = 0;
    if (f.fuel === 'vehicle' || f.fuel === 'battery' || f.fuel === 'building') {
      const dx = w.cam.x - f.x, dz = w.cam.z - f.z, l = Math.hypot(dx, dz) + 0.01;
      let out = 0;
      for (const p of f.patches) if (p.heat > 0.05) out = Math.max(out, ((p.x - f.x) * dx + (p.z - f.z) * dz) / l + Math.min(p.width, 1.5) * 0.4);
      const k = (Math.min(out, 3) + Math.min(0.7, f.radius * 0.6)) * smooth(0.5, 2.5, l);
      ox = (dx / l) * k; oz = (dz / l) * k;
    }
    const x = f.x + ox + Math.sin(t * 5.1) * sway + (f.flicker - 1) * sway, z = f.z + oz + Math.cos(t * 4.3) * sway;
    const y = Math.min(f.ceiling - 0.2, Math.max(f.floor + 0.4, f.y + Math.max(0.4, f.height * 0.55) + (f.flicker - 1) * 0.15));
    const dark = w.indoors ? 1 : smooth(0.05, 0.8, w.night);
    const quick = driveKind(f.spec) !== null;
    const reach = f.fuel === 'candle' ? 3 : quick ? 4 : clamp(6.5 + f.radius + Math.min(f.height, 3) * 0.8 + Math.max(0, f.radius - 3) * 1.5, 6, 18) * (0.6 + 0.4 * smooth(0.5, 1.5, f.radius));
    const range = reach * (0.4 + 0.6 * dark);
    if (s.id !== f.id) { s.id = f.id; s.x = x; s.y = y; s.z = z; s.range = range; s.power = f.prewarm ? power : 0; s.ax = s.az = 0; }
    const k = 1 - Math.exp(-dt * 8);
    s.x += f.vx * dt; s.y += f.vy * dt; s.z += f.vz * dt;
    s.x += (x - s.x) * k; s.y += (y - s.y) * k; s.z += (z - s.z) * k;
    s.range += (range - s.range) * k;
    s.power += (power - s.power) * (1 - Math.exp(-dt * (quick ? 15 : 3)));
    s.flicker = lightFlicker(f.flicker);
    s.ox = ox; s.oz = oz; s.floor = f.floor;
    let ax = 0, az = 0;
    if (f.fuel === 'vehicle' || f.fuel === 'battery') for (const p of f.patches) {
      if (p.heat <= 0.05 || p.height <= 0.01) continue;
      const dx = p.x - f.x, dz = p.z - f.z;
      if (dx * dx + dz * dz > ax * ax + az * az) { ax = dx; az = dz; }
    }
    if (ax * s.ax + az * s.az < 0) { ax = -ax; az = -az; }
    s.ax += (ax - s.ax) * k; s.az += (az - s.az) * k;
    s.seen = frame;
    const hot = clamp(f.look.temp + (f.flicker - 1) * 0.2, 0, 1.2), blue = f.look.blue > 0.2 ? f.look.blue * 0.5 : 0;
    if (f.tint) { s.r = f.tint[0]; s.g = f.tint[1]; s.b = f.tint[2]; }
    else { s.r = 1 - blue * 0.6; s.g = 0.4 + hot * 0.18 + blue * 0.2; s.b = 0.2 + hot * 0.08 + blue; }
  };

  const scoreOf = (f: LiveFire, power: number) => (f.dist / (0.5 + Math.sqrt(power)) - (f.spec.priority ?? 0) * 20) * (f.id === lamp.id ? 0.75 : 1);

  const choose = (w: FireWorld, dt: number) => {
    if (evicted && !w.fires.some((f) => f.id === evicted)) evicted = 0;
    for (const f of w.fires) {
      if (f.lod <= 0) continue;
      if (!f.seen && !sight.sees(f.x, f.y, f.z, 18)) continue;
      const power = powerOf(f);
      if (power < 0.01) continue;
      const s = slots.find((q) => q.id === f.id) ?? slots.find((q) => !q.id);
      if (!s) {
        let worst = slots[0];
        for (const q of slots) if (q.score > worst.score) worst = q;
        if (worst.score > scoreOf(f, power) + 3 && worst.id !== lamp.id) evicted = worst.id;
        continue;
      }
      if (evicted && s.id === evicted) continue;
      aim(s, f, power, dt);
      s.score = scoreOf(f, power);
    }
    if (evicted && !slots.some((q) => q.id === evicted)) evicted = 0;
    for (const s of slots) {
      if (!s.id) continue;
      if (s.seen !== frame) {
        s.power *= Math.exp(-dt * (w.fires.some((f) => f.id === s.id && !driveKind(f.spec)) ? 5 : 8));
        if (s.power < 0.01) { s.id = 0; s.power = 0; }
      }
    }
  };

  const drive = (w: FireWorld, dt: number) => {
    let best: Slot | null = null;
    for (const s of slots) if (s.id && s.seen === frame && (!best || s.score < best.score)) best = s;
    if (!best) for (const s of slots) if (s.id && (!best || s.power > best.power)) best = s;
    if (best && best.id !== lamp.id && (lamp.pass >= 1 || lamp.power < 0.01)) {
      if (lamp.power < 0.01) { lamp.pass = 1; lamp.x = best.x; lamp.y = best.y; lamp.z = best.z; }
      else { lamp.pass = 0; lamp.was = lamp.id; lamp.fx = lamp.x; lamp.fy = lamp.y; lamp.fz = lamp.z; lamp.fp = lamp.power; lamp.fr = lamp.range; lamp.far = Math.hypot(best.x - lamp.x, best.z - lamp.z) > 6; }
      lamp.id = best.id;
    }
    if (best) {
      lamp.pass = Math.min(1, lamp.pass + dt / PASS);
      const k = smooth(0, 1, lamp.pass);
      if (lamp.pass >= 1) { lamp.x = best.x; lamp.y = best.y; lamp.z = best.z; lamp.power = best.power; lamp.range = best.range; lamp.was = 0; }
      else if (lamp.far) {
        const to = k >= 0.5;
        lamp.x = to ? best.x : lamp.fx; lamp.y = to ? best.y : lamp.fy; lamp.z = to ? best.z : lamp.fz;
        lamp.power = to ? best.power * (k * 2 - 1) : lamp.fp * (1 - k * 2);
        lamp.range = to ? best.range : lamp.fr;
      } else {
        lamp.x = lamp.fx + (best.x - lamp.fx) * k; lamp.y = lamp.fy + (best.y - lamp.fy) * k; lamp.z = lamp.fz + (best.z - lamp.fz) * k;
        lamp.power = lamp.fp + (best.power - lamp.fp) * k; lamp.range = lamp.fr + (best.range - lamp.fr) * k;
      }
    } else { lamp.power = 0; lamp.id = 0; }
  };

  const shine = (w: FireWorld, f: Flash, p: number) => {
    const list = w.uniforms.lights;
    let free = list[list.length - 1];
    for (const l of list) {
      const a = l.at.value, c = l.color.value;
      if (c.w <= 0) { if (free.color.value.w > 0) free = l; continue; }
      if (Math.hypot(a.x - f.x, a.y - f.y, a.z - f.z) < 4) { c.w += p; return; }
    }
    if (free.color.value.w >= p) return;
    free.at.value.set(f.x, f.y, f.z, f.range * 0.8);
    free.color.value.set(f.r, f.g, f.b, p);
  };

  return {
    drivesLamp: true,
    step(dt, w) {
      frame++;
      hookLamps(w.ctx, w.lamp);
      if (idle && !w.fires.length) return;
      sight.update(w);
      choose(w, dt);
      drive(w, dt);
      const l = w.lamp, gain = NIGHT * level(w), main = slots.find((s) => s.id && s.id === lamp.id);
      const dim = gain < NIGHT * 0.15;
      let power = lamp.power * (main?.flicker ?? 1) * gain, x = lamp.x, y = lamp.y, z = lamp.z, range = lamp.range;
      let r = main?.r ?? 1, g = main?.g ?? 0.4, b = main?.b ?? 0.1, n = 0;
      for (let i = 0; i < SLOTS + FLASHES; i++) otherFires.list[i * 8 + 7] = otherFires.movers[i] = 0;
      for (let i = 0; i < FLASHES; i++) {
        const f = flashes[i];
        f.age += dt;
        if (f.age >= f.life) continue;
        const e = Math.min(1, f.age * 30 + 0.6) * (1 - f.age / f.life) ** 2, p = f.power * e * NIGHT * Math.max(0.25, level(w));
        shine(w, f, f.power * e);
        if (power < 0.05) { x = f.x; y = f.y; z = f.z; r = f.r; g = f.g; b = f.b; range = f.range; power = p; }
        else if (Math.hypot(f.x - x, f.y - y, f.z - z) < 8) {
          const m = p / (p + power);
          x += (f.x - x) * m; y += (f.y - y) * m; z += (f.z - z) * m;
          r += (f.r - r) * m; g += (f.g - g) * m; b += (f.b - b) * m;
          range = Math.max(range, f.range * m + range * (1 - m));
          power += p;
        } else {
          const o = (SLOTS + i) * 8, a = otherFires.list;
          a[o] = f.x; a[o + 1] = f.y; a[o + 2] = f.z; a[o + 3] = f.range; a[o + 4] = f.r; a[o + 5] = f.g; a[o + 6] = f.b;
          a[o + 7] = p * scenery(sceneryCap(f.range, f.r, f.g, f.b), p, p, gain); otherFires.movers[SLOTS + i] = p; otherFires.floors[SLOTS + i] = f.floor;
          n++;
        }
      }
      const k = smooth(0, 1, lamp.pass), held = lamp.far ? Math.max(0, k * 2 - 1) : k, left = lamp.far ? Math.min(1, k * 2) : k;
      for (let i = 0; i < SLOTS; i++) {
        const s = slots[i];
        if (!s.id) continue;
        const share = s === main ? 1 - held : s.id === lamp.was ? left : 1;
        if (share <= 0.01 || dim || !sight.sees(s.x, s.y, s.z, s.range)) continue;
        const o = i * 8, a = otherFires.list, p = s.power * s.flicker * gain * share;
        a[o] = s.x; a[o + 1] = s.y; a[o + 2] = s.z; a[o + 3] = s.range; a[o + 4] = s.r; a[o + 5] = s.g; a[o + 6] = s.b;
        a[o + 7] = p * scenery(sceneryCap(s.range, s.r, s.g, s.b), s.power * gain, p, gain); otherFires.movers[i] = p; otherFires.floors[i] = s.floor;
        n++;
      }
      otherFires.count = n ? SLOTS + FLASHES : 0; otherFires.at = w.ctx.time ?? w.time;
      mainFire[0] = x - (main?.ox ?? 0) * 0.6; mainFire[1] = y; mainFire[2] = z - (main?.oz ?? 0) * 0.6; mainFire[3] = range;
      mainFire[4] = r; mainFire[5] = g; mainFire[6] = b; mainFire[7] = power; mainFire[8] = main?.floor ?? y - 1.5;
      mainFire[9] = main?.ax ?? 0; mainFire[10] = main?.az ?? 0;
      if (power > 0 && !sight.sees(x, y, z, range + Math.hypot(main?.ax ?? 0, main?.az ?? 0))) power = 0;
      if (l) {
        l.intensity = power;
        otherFires.scenery = scenery(sceneryCap(range, r, g, b), lamp.power * gain, power, gain);
        if (power > 0) { l.position.set(x, y, z); l.color.setRGB(r, g, b); l.distance = range; }
        if (!l.parent) w.root.add(l);
      }
      w.stats.lights += (power > 0.05 ? 1 : 0) + (takesOthers() ? n : 0);
      idle = !w.fires.length && power === 0 && !n && !flashes.some((q) => q.age < q.life) && !slots.some((q) => q.id);
    },
    sync() {},
    burst(at: V3, o: FireBurst) {
      const r = clamp(fin(o.radius, 1), 0.1, 12), look = FUELS[o.fuel ?? 'fuel'] ?? FUELS.fuel;
      if (!Number.isFinite(at.x + at.y + at.z)) return;
      idle = false;
      let f = flashes.find((q) => q.age < q.life && Math.hypot(q.x - at.x, q.y - at.y, q.z - at.z) < 3);
      if (f && f.power * (1 - f.age / f.life) ** 2 > look.light * (0.8 + Math.sqrt(r) * 0.6)) return;
      f ??= flashes[(flash = (flash + 1) % FLASHES)];
      f.x = at.x; f.y = at.y + r * 0.6; f.z = at.z; f.range = Math.min(18, 8 + r * 3);
      f.power = look.light * (0.8 + Math.sqrt(r) * 0.6); f.age = 0; f.life = 0.4 + Math.min(0.4, r * 0.1);
      f.floor = fin(o.floor, w.floorAt(at.x, at.y + 0.3, at.z));
      f.r = o.tint?.[0] ?? 1; f.g = o.tint?.[1] ?? 0.6; f.b = o.tint?.[2] ?? 0.27;
    },
    sweep() { for (const f of flashes) f.age = f.life; },
    clear() {
      for (const s of slots) s.id = s.power = 0;
      for (const f of flashes) f.age = f.life;
      lamp.id = lamp.was = lamp.power = evicted = 0; lamp.pass = 1;
      otherFires.count = 0;
      otherFires.scenery = 1; mainFire[7] = 0;
      if (w.lamp) w.lamp.intensity = 0;
      idle = false;
    },
  };
}
export const order = 25;
