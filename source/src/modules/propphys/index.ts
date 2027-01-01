import { Frustum, Matrix4, Sphere } from 'three/webgpu';
import { defineModule } from '../../core/types.ts';
import type { ProfileFor } from './api.ts';
import { learnModels, profileFor } from './kinds/classify.ts';
import { PropPhys } from './system.ts';

let sys: PropPhys;

export default defineModule({
  name: 'propphys',
  order: 72,
  init(ctx) {
    const S = ctx.services, frustum = new Frustum(), clip = new Matrix4(), ball = new Sphere(undefined, 3);
    let framed = -1;
    sys = new PropPhys({
      physics: ctx.physics, events: ctx.events, rng: ctx.rng('propphys'), quality: ctx.config.quality,
      driven: () => S.vehicles?.current ?? null,
      vehicles: () => S.vehicles?.all ?? [],
      focus: () => S.player?.position ?? ctx.camera.position,
      ground: (x, z, y) => S.world?.groundY(x, z, y) ?? ctx.geo.height(x, z),
      goal: () => (S.activities?.active && !S.activities.objective?.path ? S.activities.objective?.target ?? null : null),
      seen(x, y, z) {
        if (framed !== ctx.time) {
          const cam = ctx.camera;
          cam.updateMatrixWorld();
          frustum.setFromProjectionMatrix(clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
          framed = ctx.time;
        }
        ball.center.set(x, y, z);
        return frustum.intersectsSphere(ball);
      },
    });
    let learned = false;
    const profiles: ProfileFor = (q) => {
      if (!learned) { learned = true; if (ctx.assets?.entries) learnModels(ctx.assets.entries.values()); }
      const p = profileFor(q);
      return p.breakable || q.source !== 'world' ? p : null;
    };
    sys.setProfiles(profiles);
    ctx.services.propphys = sys;
  },
  start(ctx) { sys.start(ctx.services.world?.breakables); },
  update(dt) { if (sys.loose.length) sys.update(dt); },
});
