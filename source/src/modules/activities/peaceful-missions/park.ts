type Flags = Record<string, number | string | boolean>;
interface Parking {
  park(s: object, key: string, o?: { shared?: boolean }): boolean;
  parked(s: object, key: string): Flags[string] | undefined;
  parkedFlags(s: object): Flags;
  parkWhen(rule: (k: string, v: Flags[string]) => 'mission' | null, shared?: boolean): () => void;
}
interface Resuming { calmOnResume(f: () => void): () => void }

function found<T>(f: () => Record<string, T>): T | undefined {
  try { return Object.values(f())[0]; } catch { return undefined; }
}

let parking = found(() => (import.meta.glob<Parking>('../../../core/peaceful-saves/index.ts', { eager: true })));
let resuming = found(() => (import.meta.glob<Resuming>('../../../core/peaceful-saves/resume.ts', { eager: true })));

export function useParking(p?: Parking, r?: Resuming) { parking = p; resuming = r; }

export function parkShared(s: object, key: string) { return !!parking?.park(s, key, { shared: true }); }
export const parkedAt = (s: object, key: string) => parking?.parked(s, key);
export const parkedOf = (s: object): Flags => parking?.parkedFlags(s) ?? {};
export const parkMissionWhen = (f: (k: string, v: Flags[string]) => boolean, shared = false) =>
  parking?.parkWhen((k, v) => (f(k, v) ? 'mission' : null), shared) ?? (() => {});
export const calmMissions = (f: () => void) => resuming?.calmOnResume(f) ?? (() => {});

export const withParked = (s: { flags: Flags }): Flags => ({ ...s.flags, ...parkedOf(s) });
