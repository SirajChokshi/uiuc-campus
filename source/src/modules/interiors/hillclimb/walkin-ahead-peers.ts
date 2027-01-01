
import type { Load } from '../hero.ts';
import type { Doorway, Open, WalkIn } from './walkin-api.ts';

interface Fetcher { fetchAlong?(ctx: object): void }
interface Leaves { prepareOpening?(d: Doorway, l: Load): Promise<unknown> }

const fetcher = ((): Fetcher => { try { return Object.values(import.meta.glob<Fetcher>('./walkin-fetch.ts', { eager: true }))[0] ?? {}; } catch { return {}; } })();
const leaves = ((): Leaves => { try { return Object.values(import.meta.glob<Leaves>('./walkin-leaf.ts', { eager: true }))[0] ?? {}; } catch { return {}; } })();

export const measureLeaves = leaves.prepareOpening;

export const fetchedElsewhere = typeof fetcher.fetchAlong === 'function';

interface Fit { key: Doorway; door: Doorway; load: Load; ok: boolean }
interface Work { load: Load; level: number; state: string; again?: boolean; waited: number }
interface Core {
  asked?: { door?: Doorway } | null;
  fit?: { way?: { held?: boolean; armed?: boolean } } | null;
  lead?: number;
  fitted?(d: Doorway): Fit | null;
  rowFits?: Map<Doorway, Fit>;
  warm?: { on: boolean; now?: Work | null; start(d: Doorway, l: Load): unknown };
}
const core = (w: WalkIn) => w as unknown as Core;
const busy = (k: Work | null | undefined): k is Work => !!k && (k.state === 'work' || k.state === 'settle') && !k.again;

export const askedOf = (w: WalkIn): Open | null => core(w).asked?.door?.hero ?? null;
export function inDoorway(w: WalkIn, h: Open) {
  const c = w.now;
  if (!c || c.door.hero !== h) return false;
  const C = core(w);
  return c.inside || !!C.lead || !!C.fit?.way?.held || !!C.fit?.way?.armed;
}

export interface Drawing {
  begin(d: Doorway, load: Load, sure: boolean): void;
  done(load: Load): boolean;
}

export function drawingOf(w: WalkIn): Drawing {
  const C = core(w);
  const seen = new WeakMap<Load, { level: number; waits: boolean; had: boolean }>();
  const gate = () => (C.warm?.on ? C.warm : null);
  const levelOf = (d: Doorway) => d.exit.inside.level;
  const fitOf = (d: Doorway, load: Load) => {
    const f = C.rowFits?.get(d);
    if (f?.load === load) return f;
    let other: Fit | undefined;
    for (const q of C.rowFits?.values() ?? []) {
      if (q.load !== load) continue;
      if (q.door === d) return q;
      if (q.ok && levelOf(q.door) === levelOf(d)) other ??= q;
    }
    return other;
  };
  const free = (load: Load, sure: boolean) => { const k = gate()?.now; return !busy(k) || k.load === load || (sure && !(k.waited > 0)); };

  return {
    begin(d, load, sure) {
      const G = gate();
      if (!G || typeof C.fitted !== 'function') return;
      const level = levelOf(d), k = G.now;
      let s = seen.get(load);
      if (k?.load === load && k.level === level) { if (s?.level !== level || !s.had) seen.set(load, { level, waits: false, had: true }); return; }
      if (s?.level !== level) seen.set(load, (s = { level, waits: false, had: false }));
      if (s.waits || (s.had && !sure) || !free(load, sure)) return;
      const S = s, go = () => {
        S.waits = false;
        const G = gate(), O = w.owner;
        if (!G || d.hero.got !== load || O.hero || O.inside || O.transit || O.fading || !free(load, sure)) return;
        S.had = true;
        let f = fitOf(d, load);
        if (!f) try { f = C.fitted?.(d) ?? undefined; } catch (e) { console.warn('[walkin]', e); return; }
        if (f?.ok && (G.now?.load !== load || G.now.level !== level)) G.start(f.door, load);
      };
      if (fitOf(d, load) || !leaves.prepareOpening) { go(); return; }
      S.waits = true;
      void leaves.prepareOpening(d, load).catch(() => null).then(go);
    },
    done: (load) => { const k = gate()?.now; return k?.load === load && (k.state === 'done' || !!k.again); },
  };
}
