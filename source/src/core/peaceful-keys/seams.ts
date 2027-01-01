
interface Work { id: string; name?: string; kind?: string; description?: string }
export interface RideSeam { peace?: { mayUse?(v: never): boolean | null } }
export interface MissionSeam { missionAllowed?(w: Work): boolean; stepAllowed?(id: string, text: string): boolean }

function rides(): RideSeam {
  try { return Object.values(import.meta.glob<RideSeam>('../../modules/vehicles/peaceful-own/seam.ts', { eager: true }))[0] ?? {}; } catch { return {}; }
}
function missions(): MissionSeam {
  try { return Object.values(import.meta.glob<MissionSeam>('../../modules/activities/peaceful-missions/index.ts', { eager: true }))[0] ?? {}; } catch { return {}; }
}

function keys(): { mayDrive?(v: never): boolean } {
  try { return Object.values(import.meta.glob<{ mayDrive?(v: never): boolean }>('../../modules/vehicles/peaceful-entry/keys.ts', { eager: true }))[0] ?? {}; } catch { return {}; }
}

export const rideSeam = rides();
export const keySeam = keys();
export const missionSeam = missions();
