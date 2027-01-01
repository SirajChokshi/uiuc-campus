interface Eyes { drive?: { gaze?: { pitch: number }; seat?: { down: number; fov: number } | null } }
let eyesOf: ((cam: object) => Eyes) | null = null;
try {
  for (const m of Object.values(import.meta.glob<{ eyesOf?: (cam: object) => Eyes }>('../../../player/firstperson/index.ts', { eager: true }))) eyesOf = m.eyesOf ?? null;
} catch {   }

export const gaze = { down: 0, edge: 0.8 };

export function readGaze(cam: object | undefined) {
  const D = cam && eyesOf ? eyesOf(cam)?.drive : null, G = D?.gaze, S = D?.seat;
  if (!G || !S || !Number.isFinite(G.pitch)) return false;
  gaze.down = G.pitch; gaze.edge = S.down + (S.fov * Math.PI) / 360;
  return true;
}
