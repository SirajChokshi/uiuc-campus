import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import { add, fwd, reachable } from '../../packs/encounters/layout.ts';
import { inSight, local, type Person } from '../../packs/encounters/stage.ts';
import { castOf } from './cast.ts';
import { noticed } from './doors.ts';
import { kit } from '../../plan.ts';
import type { Run, Runner } from './contract.ts';

export function behind(cam: XZ, look: XZ, p: XZ) {
  const dx = p[0] - cam[0], dz = p[1] - cam[1], d = Math.hypot(dx, dz) || 1, l = Math.hypot(look[0], look[1]) || 1;
  return d > 16 && (dx * look[0] + dz * look[1]) / (d * l) < -0.35;
}

export function runUp(run: Run, p: Person, r: Runner) {
  const { st, ctx } = run, host = st.host, sites = host.sites, v = r.v;
  const busy = () => { const c = castOf(ctx, p.actor ?? p.ch); return !!c && (c.seized || !!c.hurt); };
  const free = (q: XZ) => !sites.blocked(q, 0.5) && !ctx.services.vehicles.near(q[0], q[1], 2.5).length;
  const greet = () => { p.face = () => host.here; p.play('cheer'); };
  const go = (to: XZ) => { p.face = null; p.play('idle'); p.goTo(to, 5, greet); };
  let waited = 0;
  const attempt = () => {
    if (!st.people.includes(p) || !st.alive(v) || busy()) return;
    if ((waited += 0.25) < 3 && (waited < 0.75 || Math.abs(v.speed) > 1.5 || Math.abs(host.car?.speed ?? 0) > 6)) { st.after(0.25, attempt); return; }
    const W = v.size.x / 2 + 1.6;
    const to = [local(v, W, -1), local(v, -W, -1), local(v, 0, -(v.size.z / 2 + 2))].find((q) => free(q) && dist(q, host.here) > 3);
    if (!to) return;
    if (dist(p.pos, to) < 45 && reachable(sites, p.pos, to)) { go(to); return; }
    if (dist(p.pos, host.here) < 60 || inSight(host, p.position, 260, 2) || noticed(host, p.pos, 'person')) return;
    const cam = ctx.camera.position, c: XZ = [cam.x, cam.z], yaw = ctx.services.player.cameraYaw, look = fwd(yaw), back = yaw + Math.PI;
    for (const d of [18, 24]) for (const turn of [0, 0.4, -0.4, 0.8, -0.8]) {
      const q = add(c, fwd(back + turn), d);
      if (!behind(c, look, q) || noticed(host, q, 'person') || !free(q) || !reachable(sites, q, to) || dist(q, to) > 45) continue;
      p.stop();
      p.place(q, kit.yawTo(q, to));
      go(to);
      return;
    }
  };
  st.after(0.25, attempt);
}
