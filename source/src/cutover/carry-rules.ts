
export interface Knock { from: number; take: number; lift: number; drag: number; tips: boolean; sound: string }

const first = <T>(m: () => Record<string, T>): T | undefined => { try { return Object.values(m())[0]; } catch { return undefined; } };
const pots = first(() => import.meta.glob<{ POT: Knock }>('../modules/signage/move-smash/pots.ts', { eager: true }));
const racks = first(() => import.meta.glob<{ RACK_MASS: number; RACK_SPEED: number }>('../modules/propphys/move-green/rack-marks.ts', { eager: true }));

export const MORE_KNOCKS: Record<string, Knock> = pots ? { planter: pots.POT } : {};
export const RACKS = racks;
