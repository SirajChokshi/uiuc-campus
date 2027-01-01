
import * as THREE from 'three/webgpu';
import type { Vehicle } from '../../../vehicles/api.ts';
import { defineFeature, type Host } from '../../features.ts';
import { BeamLevel, isHeadlamp } from '../../headlamps.ts';
import type { N } from '../../tsl.ts';
import { smooth } from '../../weather.ts';
import { carry, darkness, FALL, gust, Motion, pickLamps, reach, Slots, WRAP, type Light } from './model.ts';
import { BEAMS, LAMPS, makeUniforms, rainGeometry, rainMaterial, type RainUniforms } from './shader.ts';

const GLOW = 10, BEAM = 7;

type Slot = { light?: THREE.PointLight; lamp?: { indoors?: boolean } | null };

function gatherLamps(h: Host, U: RainUniforms, eye: THREE.Vector3, fwd: THREE.Vector3, list: Light[], held: Slots) {
  list.length = 0;
  const add = (x: number, y: number, z: number, range: number, r: number, g: number, b: number) => {
    if (!Number.isFinite(x + y + z + r + g + b) || Math.max(r, g, b) < 1e-3) return;
    range = range > 1.5 && range < 500 ? range : 22;
    const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
    if (dx * fwd.x + dy * fwd.y + dz * fwd.z < -10) return;
    list.push({ x, y, z, range, r, g, b, away: Math.hypot(dx, dy, dz) + Math.max(0, 20 - range) * 0.6 });
  };
  const shared = h.shared.lamps;
  if (Array.isArray(shared?.pos) && Array.isArray(shared.col) && typeof shared.count === 'function') {
    const n = Math.min(Math.floor(shared.count()) || 0, shared.pos.length, shared.col.length);
    for (let i = 0; i < n; i++) { const p = shared.pos[i], c = shared.col[i]; if (p && c) add(p.x, p.y, p.z, p.w, c.x, c.y, c.z); }
  } else {
    const slots: Slot[] | undefined = (h.lamps as N)?.slots;
    if (Array.isArray(slots)) for (const s of slots) {
      const l = s?.light;
      if (l && l.intensity > 0 && !s.lamp?.indoors) add(l.position.x, l.position.y, l.position.z, l.distance, l.color.r * l.intensity, l.color.g * l.intensity, l.color.b * l.intensity);
    }
  }
  let n = 0;
  held.fill(pickLamps(list, LAMPS, GLOW)).forEach((l, i) => {
    if (l) { U.lampP[i].set(l.x, l.y, l.z, l.range); U.lampC[i].set(l.r, l.g, l.b, 0); n = i + 1; }
    else { U.lampP[i].set(0, 0, 0, 0); U.lampC[i].set(0, 0, 0, 0); }
  });
  U.lamps.value = n;
}

export default defineFeature({
  name: 'rainfall',
  order: 14,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    const U = makeUniforms(), motion = new Motion(), level = new BeamLevel();
    const eye = new THREE.Vector3(), fwd = new THREE.Vector3(), at = new THREE.Vector3(), dir = new THREE.Vector3(), drift = new THREE.Vector3();
    const list: Light[] = [], cars: Vehicle[] = [], held = new Slots(LAMPS);
    let mesh: THREE.Mesh | null = null, root: THREE.Object3D | null = null, t = 0, travel = 0, step = 0;

    const beam = (i: number, v: Vehicle, k: number, c?: THREE.Color) => {
      v.object.updateWorldMatrix(true, false);
      const m = v.object.matrixWorld, two = v.kind === 'bike' || v.kind === 'scooter';
      at.set(0, Math.min(0.8, v.size.y * 0.5), -v.size.z / 2).applyMatrix4(m);
      dir.set(0, -0.02, -1).transformDirection(m);
      U.beamP[i].set(at.x, at.y, at.z, two ? 25 : 45);
      U.beamD[i].set(dir.x, dir.y, dir.z, 0);
      const g = k * BEAM;
      U.beamC[i].set((c?.r ?? 1) * g, (c?.g ?? 0.86) * g, (c?.b ?? 0.66) * g, 0);
    };

    const gatherBeams = (dark: number) => {
      const V = h.ctx.services.vehicles;
      let n = 0;
      if (V) {
        const own = V.current;
        root ??= h.ctx.scene.getObjectByName('vehicles') ?? null;
        const spot = own ? (root?.children.find((o) => (o as THREE.Light).isLight && isHeadlamp(o as THREE.Light)) as THREE.SpotLight | undefined) : undefined;
        if (own && spot && spot.intensity > 0) beam(n++, own, level.of(own, spot, h.state.night));
        else if (own?.lights && !spot) beam(n++, own, dark);
        cars.length = 0;
        for (const v of V.all ?? []) {
          if (v === own || !v.lights || v.kind === 'bike' || v.kind === 'scooter') continue;
          at.subVectors(v.position, eye);
          if (at.lengthSq() < 50 * 50 && at.dot(fwd) > -15) cars.push(v);
        }
        cars.sort((a, b) => a.position.distanceToSquared(eye) - b.position.distanceToSquared(eye));
        const edge = Math.min(50, cars[BEAMS - n]?.position.distanceTo(eye) ?? 50);
        for (const v of cars) {
          if (n >= BEAMS) break;
          beam(n++, v, 0.8 * smooth(0, 10, edge - v.position.distanceTo(eye)));
        }
      }
      U.beams.value = n;
    };

    return {
      start() {
        const m = h.ctx.scene.getObjectByName('env.rain') as THREE.Mesh | undefined;
        const old = m?.geometry as THREE.InstancedBufferGeometry | undefined;
        if (!m || !old?.isInstancedBufferGeometry) return;
        const shelter = h.shared.shelter, dry = typeof shelter?.within === 'function' ? shelter.within(h.room) : h.room;
        const g = rainGeometry(Math.round(9000 * h.preset.particles), h.ctx.rng('env.rainfall'));
        g.instanceCount = old.instanceCount;
        m.geometry = g;
        m.material = rainMaterial(U, (p) => dry.mask(p), h.noise);
        mesh = m;
      },
      update(dt) { step += dt; },
      preRender(f) {
        if (!mesh) return;
        const dt = step; step = 0;
        const cam = h.ctx.camera, s = h.state, w = s.weather;
        eye.setFromMatrixPosition(cam.matrixWorld);
        const car = h.ctx.services.vehicles?.current;
        motion.step(eye.x, eye.y, eye.z, dt, f.snap, car && car.position.distanceToSquared(eye) < 20 * 20 ? [-Math.sin(car.yaw) * car.speed, 0, -Math.cos(car.yaw) * car.speed] : null);
        if (!mesh.visible) return;

        t += dt;
        const g = gust(t), storm = Math.min(1, Math.max(0, w.storm)), dark = darkness(s.night);
        const wind = h.env.wind, wx = wind?.x ?? 0, wz = wind?.z ?? 0, ws = Math.hypot(wx, wz), k = carry(storm, g);
        U.vel.value.set(wx * k, -FALL, wz * k, Math.min(1, w.rain * 4));
        drift.set((drift.x + wx * k * dt) % WRAP, (drift.y - FALL * dt) % WRAP, (drift.z + wz * k * dt) % WRAP);
        travel = (travel + dt * (3 + ws * 0.8)) % 100000;
        U.drift.value.set(drift.x, drift.y, drift.z, h.sky.u.pixelAngle.value);
        U.eye.value.set(motion.v[0], motion.v[1], motion.v[2], dark);
        U.wind.value.set(ws > 1e-3 ? wx / ws : 1, ws > 1e-3 ? wz / ws : 0, travel, g);
        U.more.value.set(reach(w.rain, storm), f.groundY, t % 1000, storm * (1 - 0.6 * dark));

        const flash = (h.sky.u.flash.value as THREE.Vector3).z / 0.8;
        const [r, gr, b] = s.skyLight, [dr, dg, db] = s.direct;
        U.color.value.set((r + dr * 0.08) * 1.3 + 0.05 + flash * 0.2, (gr + dg * 0.08) * 1.3 + 0.05 + flash * 0.22, (b + db * 0.08) * 1.3 + 0.06 + flash * 0.28, storm);

        cam.getWorldDirection(fwd);
        if (dark > 0.001) { gatherLamps(h, U, eye, fwd, list, held); gatherBeams(dark); }
        else if (U.lamps.value || U.beams.value) { for (const c of U.lampC) c.set(0, 0, 0, 0); U.lamps.value = U.beams.value = 0; }
      },
    };
  },
});
