

type Any = any;

export type DoorwayEvent = 'begin' | 'side' | 'end';

const ears = new Set<(e: DoorwayEvent) => void>();
let holds = 0;

export const doorway = {
  offer: null as { door: Any; peers: Any; notes?: Record<string, Any> } | null,

  live: false,
  eyeInside: false,
  door: null as Any,
  view: null as Any,
  on(fn: (e: DoorwayEvent) => void) { ears.add(fn); return () => { ears.delete(fn); }; },
  tell(e: DoorwayEvent) { for (const f of ears) try { f(e); } catch (err) { console.warn('[walkin] view', err); } },

  hold(on: boolean) { holds = Math.max(0, holds + (on ? 1 : -1)); },
  get holding() { return holds > 0; },
  stage: null as ((door: Any, load: Any) => boolean) | null,
  tune: null as ((spec: Any) => void) | null,
  swung: null as ((door: Any) => boolean) | null,
};
