import type { ActivePrompt, Interactions } from '../../../../core/interactions.ts';
import { GROUP, type Physics, type V3 } from '../../../../core/physics.ts';

export type Use = 'push' | 'pull' | 'press' | 'knock' | 'counter' | 'touch';

const USES: [RegExp, Use][] = [
  [/^knock\b/i, 'knock'],
  [/^(press|ring|toggle|turn|switch|flip|scan|insert|plug|play music|change (channel|music)|take (the )?(elevator|lift)|hit .*button|check in)\b/i, 'press'],
  [/^(pull|open|unlock|enter|go (in|inside))\b/i, 'pull'],
  [/^(push|close|shut|lock|leave|exit|go (out|outside|through))\b/i, 'push'],
  [/^(order at|shop at|browse|eat at|grab a bite at|treat yourself at|cook|make|sign|fill)\b/i, 'counter'],
];

export function useFor(label: string): Use {
  const t = label.trim();
  for (const [re, u] of USES) if (re.test(t)) return u;
  return 'touch';
}

export const atCounter = (label: string) => /^(order at|shop at|browse|eat at|grab a bite at|treat yourself at)\b/i.test(label.trim());

const HEIGHT: Record<Use, number> = { push: 1.05, pull: 1.0, press: 1.15, knock: 1.3, counter: 0.95, touch: 1.05 };

export interface Using { use: Use; at: V3 | null; normal: V3 | null; id: number }
export const USING: Using = { use: 'touch', at: null, normal: null, id: 0 };

export function using(label: string, at: V3 | null, feet: V3, physics?: Pick<Physics, 'raycast'> | null, face?: readonly [number, number], yaw = 0) {
  const use = useFor(label);
  USING.use = use; USING.id++; USING.at = null; USING.normal = null;
  if (!at) return;
  const rise = at.y - feet.y, y = feet.y + (rise > 0.5 && use !== 'pull' && use !== 'push' ? rise : HEIGHT[use]);
  let dx = at.x - feet.x, dz = at.z - feet.z;
  const d = Math.hypot(dx, dz), mask = GROUP.static | GROUP.prop;
  if (face) { dx = -face[0]; dz = -face[1]; }
  else if (d > 0.3) { dx /= d; dz /= d; }
  else {
    dx = -Math.sin(yaw); dz = -Math.cos(yaw);
    let best = Infinity;
    for (let i = -3; i <= 3 && physics; i++) {
      const a = yaw + i * 0.45, x = -Math.sin(a), z = -Math.cos(a);
      const h = physics.raycast({ x: feet.x, y: feet.y + (use === 'counter' ? 0.7 : HEIGHT[use]), z: feet.z }, { x, y: 0, z }, 1.6, mask);
      const cost = h ? h.dist + Math.abs(i) * 0.15 : Infinity;
      if (h && h.dist > 0.2 && cost < best) { best = cost; dx = x; dz = z; }
    }
  }
  if (use === 'counter' && physics) {
    for (const r of [0.45, 0.6, 0.75, 0.9]) {
      const top = physics.raycast({ x: feet.x + dx * r, y: feet.y + 1.5, z: feet.z + dz * r }, { x: 0, y: -1, z: 0 }, 1.0, mask);
      const h = top ? top.point.y - feet.y : 0;
      if (top && h > 0.6 && h < 1.25) { USING.at = { x: top.point.x, y: top.point.y, z: top.point.z }; USING.normal = { x: 0, y: 1, z: 0 }; return; }
    }
  }
  const hit = physics?.raycast({ x: feet.x, y, z: feet.z }, { x: dx, y: 0, z: dz }, Math.min(2.2, Math.max(d + 0.8, 1.4)), mask);
  if (!hit && physics && !face && use === 'press') {
    const a0 = Math.atan2(-dx, -dz);
    for (const o of [0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) {
      const x = -Math.sin(a0 + o), z = -Math.cos(a0 + o), h = physics.raycast({ x: feet.x, y, z: feet.z }, { x, y: 0, z }, 1.5, mask);
      if (h && h.dist > 0.2) { USING.at = { ...h.point }; USING.normal = { ...h.normal }; return; }
    }
  }
  if (hit && hit.dist > 0.2) {
    USING.at = { x: hit.point.x, y: hit.point.y, z: hit.point.z };
    USING.normal = { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z };
    return;
  }
  USING.at = d > 0.3 ? { x: at.x, y, z: at.z } : { x: feet.x + dx * 0.55, y, z: feet.z + dz * 0.55 };
}

export function onUse(I: Interactions | undefined): () => ActivePrompt | null {
  let ran: ActivePrompt | null = null;
  const update = I?.update;
  if (I && update) I.update = (pos, input) => {
    const hit = input.pressed('interact');
    update.call(I, pos, input);
    if (hit) ran = I.active.find((p) => p.action === 'interact') ?? null;
  };
  return () => { const r = ran; ran = null; return r; };
}
