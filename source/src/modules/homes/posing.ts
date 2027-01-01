import { inPolygon, yawForward } from '../../core/geo.ts';
import { GROUP, type V3 } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { Estate } from './estate.ts';
import { toWorld2, type Frame2 } from './fit.ts';
import type { Nav } from './plan.ts';

export interface Pose { x: number; z: number; yaw: number; dist: number }

export interface Stage {
  inRoom(x: number, z: number): boolean;
  stand(x: number, z: number): boolean;
  sight(x: number, z: number, dx: number, dz: number, max: number, h: number): number;
}

const REACH = 2.5, STEP = 0.3, TURNS = 16;
const FAR = 2.4, NEAR = 2.2, GAP = 0.25;
export const EYE = 1.45;
const KNEE = 0.5;
const BODY = 0.3, SIDE = 0.2;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function run(st: Stage, x: number, z: number, dx: number, dz: number, max: number, h: number) {
  let d = st.sight(x, z, dx, dz, max, h);
  for (let t = 0.1; t <= d + 1e-6; t += 0.1) if (!st.inRoom(x + dx * t, z + dz * t)) { d = t - 0.1; break; }
  return d;
}

export function choosePose(st: Stage, at: [number, number], from: [number, number], yaw: number): Pose {
  let best: Pose | null = null, top = -Infinity;
  const consider = (x: number, z: number) => {
    const moved = Math.hypot(x - at[0], z - at[1]);
    if (moved > REACH + 1 || !st.inRoom(x, z)) return;
    for (let i = 0; i < TURNS; i++) {
      const a = (i / TURNS) * Math.PI * 2, [dx, dz] = yawForward(a);
      const open = run(st, x, z, dx, dz, FAR + GAP, EYE);
      let r = Math.min(NEAR, Math.max(0, open - GAP));
      if (r - moved * 0.3 <= top) continue;
      while (r > 0.3 && [1, -1].some((k) => run(st, x + dx * r, z + dz * r, dz * k, -dx * k, SIDE, EYE) < SIDE)) r -= 0.1;
      r = Math.max(0, r);
      if (r - moved * 0.3 <= top) continue;
      const floor = Math.min(r, run(st, x, z, dx, dz, r, KNEE));
      const back = run(st, x, z, -dx, -dz, 0.5, KNEE);
      const score = r - (r - floor) * 0.35 - moved * 0.3 - (0.5 - back) * 0.6;
      if (score > top) { top = score; best = { x, z, yaw: a, dist: r }; }
    }
  };
  const n = Math.floor(REACH / STEP);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    if (Math.hypot(i, j) * STEP > REACH) continue;
    const x = at[0] + i * STEP, z = at[1] + j * STEP;
    if (st.inRoom(x, z) && st.stand(x, z)) consider(x, z);
  }
  consider(...from);
  return best ?? { x: from[0], z: from[1], yaw, dist: 0 };
}

export function stageFor(ctx: Ctx, u: { f: Frame2; y: number; nav: Nav; estate?: Estate }, sp: { x: number; z: number; y?: number; room?: string }): Stage {
  const floor = u.y + (sp.y ?? 0), ph = ctx.physics;
  const W = (x: number, h: number, z: number): V3 => { const [wx, wz] = toWorld2(u.f, x, z); return { x: wx, y: floor + h, z: wz }; };
  const sight = (x: number, z: number, dx: number, dz: number, max: number, h: number) => {
    if (max <= 0) return 0;
    const o = W(x, h, z), e = W(x + dx, h, z + dz);
    return ph.raycast(o, { x: e.x - o.x, y: 0, z: e.z - o.z }, max, GROUP.static)?.dist ?? max;
  };
  const clearAround = (x: number, z: number) => [KNEE, EYE].every((h) => AROUND.every(([a, b]) => sight(x, z, a, b, BODY, h) >= BODY));

  const e = u.estate;
  if (!e) {
    const inRoom = (x: number, z: number) => x > 0 && z > 0 && x < u.f.w && z < u.f.d;
    const same = (x: number, z: number) => { const d = Math.hypot(x - sp.x, z - sp.z); return d < 1e-3 || sight(sp.x, sp.z, (x - sp.x) / d, (z - sp.z) / d, d, 1.9) >= d; };
    return { inRoom, sight, stand: (x, z) => u.nav.reach(x, z) && same(x, z) };
  }
  const [x0, , z0] = e.U([0, 0, 0]), level = e.here?.s.level;
  const rooms = e.spec.rooms.filter((r) => r.level === level);
  const roomAt = (x: number, z: number) => rooms.find((r) => inPolygon(r.poly, x - x0, z - z0));
  const room = rooms.find((r) => r.id === sp.room) ?? roomAt(sp.x, sp.z) ?? rooms.find((r) => r.id === e.here?.room);
  const mapped = !!room?.home && e.storey.level === level && u.nav.ok;
  const grounded = (x: number, z: number) => !!ph.raycast(W(x, 0.3, z), { x: 0, y: -1, z: 0 }, 0.5, GROUP.static | GROUP.ground);
  return {
    inRoom: (x, z) => !!room && roomAt(x, z) === room,
    sight,
    stand: (x, z) => (mapped ? u.nav.reach(x, z) : grounded(x, z)) && clearAround(x, z),
  };
}
