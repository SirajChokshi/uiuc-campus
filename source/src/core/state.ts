import type { Bounds, XZ } from './data.ts';
import { savedInterior, type SavedInterior } from './indoor-save.ts';
import { calms, clearLive, flagsToSave, moneyOf, readSave, settle, waypointOf } from './peaceful-saves/index.ts';
import { isRec, stripMode } from './peaceful-saves/mode.ts';
import { keepPurse, lawfully } from './peaceful-theft/ledger.ts';

export interface SavedPosition { x: number; z: number; yaw: number; y?: number }

export interface GameState {
  paused: boolean;
  money: number;
  health: number;
  stamina: number;
  waypoint: XZ | null;
  position: SavedPosition | null;
  interior?: SavedInterior | null;
  flags: Record<string, number | string | boolean>;
  save(): void;
  reset(): void;
}

const KEY = 'commons-campus.save.v1';
const fresh = () => ({ money: 250, health: 100, stamina: 100, waypoint: null as XZ | null, position: null as SavedPosition | null, interior: null as SavedInterior | null, flags: {} as GameState['flags'] });

export function savedPosition(p: unknown, b?: Bounds): SavedPosition | null {
  const q = p as Partial<SavedPosition> | null | undefined;
  if (!q || ![q.x, q.z, q.yaw].every(Number.isFinite)) return null;
  const { x, z, yaw, y } = q as SavedPosition;
  if (b && (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ)) return null;
  return Number.isFinite(y) ? { x, z, yaw, y } : { x, z, yaw };
}

const recorders = new WeakMap<GameState, () => SavedPosition | null>();
export const recordPosition = (s: GameState, now: () => SavedPosition | null) => { recorders.set(s, now); };

const lasting = new WeakSet<GameState>();
export const persists = (s: GameState) => lasting.has(s);

export function createState(persist: boolean): GameState {
  let saved = {}, changed = false;
  if (persist) try { ({ save: saved, changed } = readSave(JSON.parse(localStorage.getItem(KEY) ?? '{}'))); } catch {   }
  const s: GameState = {
    paused: false, ...fresh(), ...saved,
    save() {
      const now = recorders.get(s);
      if (now) s.position = now();
      if (!persist) return;
      localStorage.setItem(KEY, exportSave(s));
    },
    reset() { recorders.delete(s); lawfully(() => { Object.assign(s, fresh()); clearLive(s); settle(s); }); localStorage.removeItem(KEY); },
  };
  if (persist) lasting.add(s);
  s.position = savedPosition(s.position);
  s.interior = savedInterior(s.interior);
  settle(s);
  if (changed) try { localStorage.setItem(KEY, calms() ? exportSave(s) : JSON.stringify(saved)); } catch {   }
  keepPurse(s);
  return s;
}

export function exportSave(s: GameState): string {
  const flags = flagsToSave(s), { money, waypoint, position, interior } = s;
  const calm = calms();
  const out = { money: calm ? moneyOf(money) : money, waypoint: calm ? waypointOf(waypoint) : waypoint, flags, position: calm ? savedPosition(position) : position, interior: (calm ? savedInterior(interior) : interior) ?? undefined };
  stripMode(out);
  return JSON.stringify(out);
}

export function importSave(s: GameState, text: string): boolean {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return false; }
  if (!isRec(raw)) return false;
  const { save } = readSave(raw);
  lawfully(() => {
    clearLive(s);
    const { money, waypoint, flags, position, interior } = { ...fresh(), ...save };
    Object.assign(s, fresh(), { money, waypoint, flags, position, interior });
    s.position = savedPosition(s.position);
    s.interior = savedInterior(s.interior);
    settle(s);
  });
  return true;
}
