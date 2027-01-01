import type { XZ } from '../../../../core/data.ts';
import type { Kerb } from '../../packs/encounters/layout.ts';
import type { Stage } from '../../packs/encounters/stage.ts';
import { ahead, noticed } from '../road/scene.ts';
import type { Scene } from './keep.ts';

export interface Shelved { readonly kind: string; readonly spot: XZ; readonly memo: { car?: boolean }; readonly waited: number; forgo(): void }

type Any = Scene<{ k: Kerb }>;
const shells = new WeakMap<Stage, Any>();
const waiting = new WeakMap<object, { sc: Any; view: Shelved }>();

export const track = (shell: Stage, sc: Any) => { shells.set(shell, sc); };

export function shelve(shell: Stage, car: boolean) {
  const sc = shells.get(shell);
  if (!sc) return false;
  sc.early = true;
  shell.clear();
  const spot = car ? sc.b.k.park : sc.b.k.walk;
  const view: Shelved = { kind: 'stranded', spot, memo: { car }, get waited() { return sc.rested; }, forgo: () => { waiting.delete(shell.host.sites); sc.forgo(); } };
  waiting.set(shell.host.sites, { sc, view });
  return true;
}

export function shelved(sites: object): Shelved | undefined {
  const w = waiting.get(sites);
  if (!w) return undefined;
  if (w.sc.early && w.sc.open) return w.view;
  waiting.delete(sites);
  return undefined;
}

export function due<B>(sites: object, at: XZ, yaw: number, car: boolean): B | null {
  const w = waiting.get(sites);
  if (!w || !shelved(sites) || w.view.memo.car !== car) return null;
  const d = Math.hypot(at[0] - w.view.spot[0], at[1] - w.view.spot[1]);
  return (car ? d > 30 && d < 220 && ahead(at, yaw, w.view.spot) > 0.6 : d < 100) ? (w.sc.b as B) : null;
}

export const unseen = (sc: Any) => !noticed(sc.st.host, sc.b.k.park, 3);
