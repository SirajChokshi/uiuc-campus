import { num, vec, type Kit, type Pane } from './spec.ts';

type V3 = [number, number, number];

export type TurnedPane = Pane & { yaw?: number };

export function mountSize(x: Record<string, unknown>): V3 | undefined {
  const s = x.mount_size_m;
  return vec(s, 3) && s.slice(0, 3).every((v) => v > 0) ? [s[0], s[1], s[2]] : undefined;
}

export function turnPanes(k: Kit, x: Record<string, unknown>): Kit {
  const listed = x.glass_faces ?? x.glass_face;
  if (listed === undefined) return k;
  const kept = ((Array.isArray(listed) ? listed : [listed]) as TurnedPane[]).filter((q) => q && vec(q.center, 3) && vec(q.size, 2) && q.size[0] > 0.02 && q.size[1] > 0.02);
  kept.forEach((q, i) => {
    const yaw = num(q.yaw) ?? 0, g = k.glass[i] as TurnedPane | undefined;
    if (g && Math.abs(yaw) > 0.01) g.yaw = yaw;
  });
  return k;
}

export const surveyedDoor = (x: unknown) => Array.isArray((x as { portals?: unknown } | undefined)?.portals);
