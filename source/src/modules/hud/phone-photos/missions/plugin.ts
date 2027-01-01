import { frameCapture } from '../../phone-camera/capture.ts';
import { plugin } from '../../phone-os/plugin.ts';
import { aimAt, aimHeight, FRAMING, keeper, snapOf, type Snap } from './snaps.ts';

export default plugin({
  install({ os, hud }) {
    const { ctx, phone } = os;
    const cam = frameCapture(hud);
    const clean = (draw: () => void) => {
      const hidden = [ctx.scene.children.find((o) => o.name === 'activities'), ctx.services.player?.character?.object].filter((o) => !!o?.visible);
      for (const o of hidden) o!.visible = false;
      try { draw(); } finally { for (const o of hidden) o!.visible = true; }
    };
    const aim = ({ subject }: Snap) => {
      if (!subject) return undefined;
      const [x, z] = subject.at, b = subject.building ? ctx.geo.buildings.get(subject.building) : undefined;
      const v = ctx.camera.position.clone().set(x, (b?.baseY ?? ctx.geo.height(x, z)) + aimHeight(b?.height, subject.size), z).project(ctx.camera);
      return aimAt(v.x, v.y, v.z);
    };
    const keep = keeper({
      take: (snap) => cam.take(FRAMING, { around: clean, aim: () => aim(snap) }),
      add: (b, meta) => phone.photos.add(b, meta),
      now: () => ({ hour: phone.hour(), at: phone.me() }),
    });
    ctx.events.on('activity:checkpoint', (e) => {
      try {
        const run = (ctx.services.activities as { run?: Parameters<typeof snapOf>[2] } | undefined)?.run;
        const snap = snapOf(e, ctx.interactions.using, run, phone.hour());
        if (snap) void keep(snap);
      } catch (err) { console.warn('[phone] challenge photo', err); }
    });
  },
});
