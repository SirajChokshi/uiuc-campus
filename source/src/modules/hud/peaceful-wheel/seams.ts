export interface Work { id: string; name?: string; kind?: string; description?: string }
interface Theft { isTheft?(d: { label: string; theft?: boolean; play?: boolean }): boolean }
interface Missions { missionAllowed?(w: Work | string): boolean; stepAllowed?(id: string, text: string): boolean }
interface Prompts { blocked?(d: object): boolean }

function first<T>(f: () => Record<string, T>): T {
  try { return Object.values(f())[0] ?? ({} as T); } catch { return {} as T; }
}

export const theftSeam = first<Theft>(() => (import.meta.glob<Theft>('../../../core/peaceful-theft/guard.ts', { eager: true })));
export const missionSeam = first<Missions>(() => (import.meta.glob<Missions>('../../activities/peaceful-missions/index.ts', { eager: true })));
export const promptSeam = first<Prompts>(() => (import.meta.glob<Prompts>('../../../core/peaceful-keys/block.ts', { eager: true })));
