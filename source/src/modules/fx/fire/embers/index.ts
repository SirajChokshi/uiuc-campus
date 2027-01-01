import type { V3 } from '../../../../core/physics.ts';
import type { FireBurst, Fuel } from '../api.ts';
import { FireBatch } from '../batch.ts';
import { FUELS } from '../fuels.ts';
import type { FireLayer, FireWorld, LiveFire, LivePatch } from '../layer.ts';
import { emberMaterial } from './material.ts';
import { EmberPool } from './pool.ts';
import { Sight, clamp, fin, smooth } from './view.ts';

const FLASHES = 3, SOURCES = 32, RANGE = 50;

interface Source { id: number; owed: number; next: number; surge: number; rest: number; pop: number; from: number; seen: number }

const ALOFT: Record<Fuel, [number, number]> = {
  vehicle: [3, 5], fuel: [1.5, 3], battery: [4, 6], trash: [8, 15], building: [18, 60], wood: [12, 25],
  grease: [2, 4], gas: [0.5, 2], electric: [3, 5], hearth: [2, 4], candle: [0, 0], flare: [4, 8],
};
const LIFE = 1.5;
interface Flash { x: number; y: number; z: number; r: number; age: number; life: number; tint: [number, number, number] }

function rateOf(p: LivePatch) {
  const area = p.shape === 'seam' ? Math.max(p.width, p.length) * 0.4 : p.width * p.length;
  return p.height > 0.01 ? p.heat * p.caught * Math.min(5, 0.5 + Math.sqrt(area)) : 0;
}

export function createLayer(w: FireWorld): FireLayer {
  const max = Math.round(200 * w.density), pool = new EmberPool(max), sight = new Sight();
  const batch = new FireBatch('embers', emberMaterial(w), max + FLASHES, 4, 22);
  const sources: Source[] = Array.from({ length: SOURCES }, () => ({ id: 0, owed: 0, next: 0, surge: 0, rest: 0, pop: 0, from: 0, seen: 0 }));
  const flashes: Flash[] = Array.from({ length: FLASHES }, () => ({ x: 0, y: 0, z: 0, r: 1, age: 1, life: 1, tint: [1, 0.5, 0.15] }));
  let frame = 0, flash = 0;
  const rand = w.rand, sym = () => rand() * 2 - 1;

  const sourceOf = (f: LiveFire) => {
    let free = sources[0];
    for (const s of sources) {
      if (s.id === f.id) { s.seen = frame; return s; }
      if (s.seen < free.seen) free = s;
    }
    free.id = f.id; free.owed = rand(); free.next = 4 + rand() * 4; free.surge = 0; free.rest = 0; free.pop = 0; free.seen = frame;
    for (const b of flashes) if (b.age < b.life && Math.hypot(b.x - f.x, b.y - f.y, b.z - f.z) < f.radius + b.r + 1) { free.rest = 1.5; free.next = 5; }
    return free;
  };

  const emit = (f: LiveFire, p: LivePatch, kick: number) => {
    const u = sym() * 0.45, v = sym() * 0.45, jet = p.shape === 'jet' || p.shape === 'opening';
    let x = p.x + p.rx * u * p.width, y = p.y + p.ry * u * p.width, z = p.z + p.rz * u * p.width;
    if (p.shape === 'opening') y += v * p.length;
    else { x += p.bx * v * p.length; y += p.by * v * p.length; z += p.bz * v * p.length; }
    y += p.height * (0.2 + rand() * 0.4);
    const spark = f.fuel === 'electric' || f.fuel === 'battery', push = (jet ? 1.5 : 0.3) + kick * (f.fuel === 'vehicle' ? 0.5 + rand() : 1 + rand() * 2) + (spark ? 1.5 : 0);
    const size = (0.012 + rand() * rand() * 0.018) * clamp(0.8 + f.radius * 0.2, 0.9, 1.4);
    const life = (1 + rand()) * (f.fuel === 'building' ? 2 : 1) * (1 - w.rain * 0.3) * (f.fuel === 'electric' ? 0.5 : 1);
    const lean = f.spec.lean, rise = 2 + rand() * 1.5 + Math.min(0.8, p.height * 0.3);
    if (f.fuel === 'vehicle' && kick === 0 && p.y - f.floor > 0.5 && rand() < 0.2) {
      const ex = x - f.x, ez = z - f.z, el = Math.hypot(ex, ez) + 0.1;
      pool.add(x + (ex / el) * 0.3, p.y, z + (ez / el) * 0.3, f.vx + (ex / el) * 0.6, 0.2, f.vz + (ez / el) * 0.6, 0.9, size * 1.3, rand(), f.id)
        .air(0, 0.3, 0, f.x, f.z, 0.8).bounds(f.floor + 0.02, f.ceiling - 0.05, 0, 0);
      return;
    }
    pool.add(x, y, z, f.vx * 0.7 + p.ox * push + sym() * (0.4 + kick * 1.5), f.vy * 0.5 + p.oy * push + rise * 0.8 + kick, f.vz * 0.7 + p.oz * push + sym() * (0.4 + kick * 1.5),
      life, size, rand(), f.id)
      .air(rise, spark ? 0.9 : 1.8 + rand() * 1.2, (f.seed > 0.5 ? 1 : -1) * (0.8 + rand() * 1.2), f.x, f.z, 0.75 + f.look.temp * 0.3)
      .bounds(f.floor + 0.02, f.ceiling - 0.05, lean?.x ?? 0, lean?.z ?? 0);
    if (f.tint) pool.tint(f.tint[0], f.tint[1], f.tint[2]);
    else if (spark) pool.tint(1, 0.75, 0.45);
  };

  const live = (id: number) => { for (const f of w.fires) if (f.id === id) return true; return false; };

  const pick = (f: LiveFire, total: number) => {
    let k = rand() * total;
    for (const p of f.patches) { const r = rateOf(p); if (r > 0 && (k -= r) <= 0) return p; }
    return f.patches[f.patches.length - 1];
  };

  const feed = (f: LiveFire, dt: number) => {
    const [aloft, most] = ALOFT[f.fuel] ?? ALOFT.trash;
    const amount = fin(f.spec.embers, 1) * (1 - f.douse * 0.7) * (1 - w.rain * 0.4);
    if (aloft <= 0 || amount <= 0 || f.lod <= 0 || f.dist > RANGE || !sight.sees(f.x, f.y + f.height, f.z, f.radius + f.height * 3 + 2)) return;
    let total = 0;
    for (const p of f.patches) total += rateOf(p);
    if (total <= 0.01) return;
    const s = sourceOf(f), k = amount * (0.6 + 0.4 * f.lod) * (1 - smooth(RANGE * 0.6, RANGE, f.dist));
    const wide = f.fuel === 'vehicle' ? clamp(Math.sqrt(total / 3), 0.6, 1.2) : clamp(Math.sqrt(total / 2), 0.6, 2.5);
    const cap = Math.max(1, Math.round(most * (f.fuel === 'vehicle' ? 1 + smooth(3.5, 5, f.radius) * 1.5 : 1) * amount * Math.max(1, w.density * 0.7)));
    const want = Math.min(cap, aloft * wide * k * Math.min(1, w.density));
    const life = LIFE * (f.fuel === 'building' ? 2 : 1);
    const lull = 1 + 0.8 * Math.sin(w.time * 0.9 + f.seed * 20) * Math.sin(w.time * 0.37 + f.seed * 9);
    s.owed += (dt * want * lull) / life;
    if (f.prewarm) s.owed += want;
    s.rest -= dt;
    let room = s.owed >= 1 ? cap - pool.count(f.id) : 0;
    for (let n = 0; s.owed >= 1 && n < 20 && room > 0; n++, s.owed--, room--) {
      emit(f, pick(f, total), 0);
      if (f.prewarm) pool.age(rand() * 0.8);
    }
    s.owed = Math.min(s.owed, 1);
    s.next -= dt;
    const flared = f.surge > s.surge + 0.15 && s.rest <= 0, car = f.fuel === 'vehicle';
    s.surge = f.surge;
    if (s.next <= 0 || flared) {
      const spark = f.fuel === 'electric' || f.fuel === 'battery';
      s.next = (5 + rand() * 6 + (car ? 4 : 0)) / (spark ? 4 : 1);
      s.rest = spark ? 1 : 2.5;
      s.from = f.patches.indexOf(pick(f, total));
      s.pop = Math.round((car ? 10 + rand() * 3 : 10 + rand() * 18) * Math.min(1.5, k) * Math.min(1, w.density) * (f.fuel === 'building' ? 1.6 : f.fuel === 'fuel' ? 0.5 : 1));
    }
    const p = f.patches[s.from] ?? f.patches[0];
    for (let n = Math.min(s.pop, Math.ceil(dt * 240)); n > 0; n--, s.pop--) emit(f, p, 0.8 + rand() * 0.6);
  };

  return {
    meshes: [batch.mesh],
    step(dt, w) {
      frame++;
      if (!w.fires.length && !pool.n && !flashes.some((f) => f.age < f.life)) return;
      if (w.fires.length) sight.update(w);
      for (const f of w.fires) feed(f, dt);
      pool.sweep(live);
      pool.step(dt, w.time, w.indoors ? 0 : w.wind.x, w.indoors ? 0 : w.wind.z);
      for (const f of flashes) f.age += dt;
      w.stats.embers += pool.n;
    },
    sync(w) {
      batch.count = 0;
      if (!pool.n && !flashes.some((f) => f.age < f.life)) { batch.upload(); return; }
      sight.update(w);
      const gain = 1.6 + w.night * 0.4;
      for (let i = 0; i < pool.n; i++) {
        if (!sight.sees(pool.x(i), pool.y(i), pool.z(i), 0.8)) continue;
        const o = batch.next();
        if (o >= 0) pool.write(i, batch.out, o, w.time, gain);
      }
      for (const f of flashes) {
        if (f.age >= f.life || !sight.sees(f.x, f.y, f.z, f.r * 4)) continue;
        const o = batch.next(), t = f.age / f.life, b = batch.out, e = Math.min(1, f.age * 30 + 0.5) * (1 - t) * (1 - t);
        if (o < 0) break;
        b[o] = f.x; b[o + 1] = f.y; b[o + 2] = f.z; b[o + 3] = f.r * (3.5 + t * 1.5);
        b[o + 4] = b[o + 5] = b[o + 6] = b[o + 7] = 0;
        b[o + 8] = f.tint[0]; b[o + 9] = f.tint[1]; b[o + 10] = f.tint[2]; b[o + 11] = e * (0.3 + w.night * 0.5);
        b[o + 12] = 1; b[o + 13] = 0; b[o + 14] = 1; b[o + 15] = 0;
      }
      batch.upload();
    },
    burst(at: V3, o: FireBurst, w) {
      const r = clamp(fin(o.radius, 1), 0.1, 12), look = FUELS[o.fuel ?? 'fuel'] ?? FUELS.fuel;
      const d = Math.hypot(at.x - w.cam.x, at.y - w.cam.y, at.z - w.cam.z);
      if (!(d <= w.range)) return;
      let f = flashes.find((q) => q.age < q.life * 0.5 && Math.hypot(q.x - at.x, q.y - at.y, q.z - at.z) < 2);
      const again = !!f;
      f ??= flashes[(flash = (flash + 1) % FLASHES)];
      f.x = at.x; f.y = at.y + r * 0.3; f.z = at.z; f.r = r; f.age = 0; f.life = 0.25 + Math.min(0.3, r * 0.08);
      f.tint[0] = o.tint?.[0] ?? 1; f.tint[1] = o.tint?.[1] ?? 0.55; f.tint[2] = o.tint?.[2] ?? 0.18;
      const n = Math.min(max >> 1, Math.round(clamp((10 + 12 * Math.sqrt(r)) * (0.6 + look.embers * 0.6), 8, o.fuel === 'vehicle' ? 12 : 60) * fin(o.embers, 1) * Math.min(1.2, w.density) * clamp(fin(o.density, 1), 0.3, 1.5) * (again ? 0.3 : 1)));
      const floor = fin(o.floor, w.floorAt(at.x, at.y + 0.3, at.z)) + 0.02, sp = 2.5 + 2.5 * Math.sqrt(r), dir = o.dir, vel = o.velocity;
      for (const q of w.fires) if (Math.hypot(q.x - at.x, q.y - at.y, q.z - at.z) < q.radius + r + 1) { const s = sourceOf(q); s.rest = 1.5; s.pop = 0; s.next = Math.max(s.next, 5); }
      for (let i = 0; i < n; i++) {
        const a = rand() * 6.283, h = 0.15 + rand() * 0.85, c = Math.sqrt(1 - h * h), v = sp * (0.4 + rand() * 0.9);
        let x = Math.cos(a) * c, y = h, z = Math.sin(a) * c;
        if (dir) { x = dir.x + x * 0.5; y = dir.y + y * 0.5; z = dir.z + z * 0.5; }
        pool.add(at.x + x * r * 0.3, at.y + y * r * 0.3, at.z + z * r * 0.3, x * v + (vel?.x ?? 0), y * v + (vel?.y ?? 0), z * v + (vel?.z ?? 0),
          0.8 + rand() * 1.2, 0.015 + rand() * 0.018, rand(), 0)
          .air(1.8, 1 + rand() * 0.5, 0, at.x, at.z, 1).bounds(floor, 1e4, 0, 0);
        if (o.tint) pool.tint(o.tint[0], o.tint[1], o.tint[2]);
        else if (o.fuel === 'electric' || o.fuel === 'battery') pool.tint(1, 0.75, 0.45);
      }
    },
    holds: (id) => pool.holds(id),
    clear() {
      pool.clear();
      for (const s of sources) s.id = s.seen = 0;
      for (const f of flashes) f.age = f.life;
      batch.count = 0;
      batch.upload();
    },
  };
}
export const order = 20;
