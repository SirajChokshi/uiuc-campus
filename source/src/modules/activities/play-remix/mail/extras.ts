import type { Object3D } from 'three/webgpu';
import type { Markers } from '../../fx.ts';
import type { GaugePanel, Session } from '../../packs.ts';
import type { Person } from '../../packs/errands/stage.ts';
import type { Plan } from '../../plan.ts';
import { probe } from '../../play-world/errands/scene.ts';

export interface Extras {
  readonly hopping: boolean; readonly guides: boolean;
  tick(dt: number): void; view(fx: Markers): void; panel(p: GaugePanel): void;
  pass(o: Object3D, p: Person, take?: boolean): void; said(line: string, tip: number): string; note(base: string): string;
}
type Make = new (r: object, n: number) => Extras;
let found: Make | null | undefined;

function discover(s: Session, classic: () => Plan | null): Make | null {
  const data: Record<string, unknown> = {}, noop = () => () => {};
  const stub = new Proxy(s, {
    get(t, k) {
      if (k === 'data') return data;
      if (k === 'prompt') { if (data.errand) throw new Error('seen'); return noop; }
      if (k === 'on' || k === 'cleanup') return noop;
      const v = Reflect.get(t, k, t);
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
  try { classic()?.script?.begin?.(probe(stub)); } catch {   }
  const r = data.errand as { express?: object; props?: { dispose(): void } } | undefined;
  r?.props?.dispose();
  return (r?.express?.constructor as Make | undefined) ?? null;
}

export function extrasFor(s: Session, r: object, n: number, classic: () => Plan | null): Extras | null {
  if (found === undefined) found = discover(s, classic);
  if (!found) return null;
  try { return new found(r, n); } catch (e) { console.warn('[errands] extras', e); return null; }
}
