import { yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Agent } from '../agent.ts';
import type { Crowd } from '../reactions/crowd.ts';

export function chatStage(ctx: Ctx, c: Crowd) {
  const S = ctx.services;
  let who: Agent | null = null, framed = false, owed = false, until = 0;
  const aim = { x: 0, y: 0, z: 0 };
  const look = () => {
    const a = who!, p = S.player.position, dx = a.position.x - p.x, dz = a.position.z - p.z, d = Math.hypot(dx, dz) || 1;
    const k = Math.max(d, 3) / d;
    aim.x = p.x + dx * k; aim.z = p.z + dz * k; aim.y = a.position.y + (a.grounded ? 0.75 : a.state === 'sit' ? 1.05 : 1.35);
    return aim;
  };
  const eye = { x: 0, y: 0, z: 0 };
  const gaze = () => {
    if (!who) return null;
    eye.x = who.position.x; eye.z = who.position.z; eye.y = who.position.y + (who.grounded ? 0.8 : who.state === 'sit' ? 1.15 : 1.6);
    return eye;
  };
  const face = (a: Agent, wave: boolean) => {
    const P = S.player;
    if (!P.perform || P.performing || Math.hypot(P.velocity.x, P.velocity.z) > 1) return false;
    const to = yawFromDir(a.position.x - P.position.x, a.position.z - P.position.z);
    if (wave || Math.abs(Math.atan2(Math.sin(to - P.yaw), Math.cos(to - P.yaw))) > 0.4) void P.perform(wave ? 'wave' : 'idle', 1, { face: to });
    return true;
  };
  const release = () => {
    const P = S.player;
    if (framed && P.cameraFocused) P.focusCamera?.(null);
    P.character?.lookAt?.(null);
    who = null; framed = false;
  };
  ctx.events.on('player:teleport', () => { if (who) release(); });
  const tend = (a: Agent) => {
    if (who !== a) return;
    const P = S.player;
    if (framed && !P.cameraFocused) framed = false;
    const gone = !a.alive || P.mode !== 'foot' || P.dead || Math.hypot(a.position.x - P.position.x, a.position.z - P.position.z) > 3.6;
    if (gone || (c.talk.partner !== a && c.now > until) || Math.hypot(P.velocity.x, P.velocity.z) > 2.5) return release();
    if (owed) owed = !face(a, false);
    c.after(0.2, null, () => tend(a));
  };
  return (a: Agent, hello: boolean) => {
    const P = S.player;
    if (P.mode !== 'foot' || P.dead) return false;
    until = c.now + 1.6;
    if (hello) {
      if (who) release();
      who = a;
      P.character?.lookAt?.(gaze);
      framed = !!P.focusCamera && !P.cameraFocused && !P.cameraShotActive && !S.activities?.active;
      if (framed) P.focusCamera!(look, { seconds: 20, distance: 3.4 });
      c.after(0.2, null, () => tend(a));
    } else if (who === a && framed && P.cameraFocused) P.focusCamera!(look, { seconds: 20, distance: 3.4 });
    owed = !face(a, hello);
    return !owed;
  };
}
