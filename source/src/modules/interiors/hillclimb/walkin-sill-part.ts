import type { Load } from '../hero.ts';
import type { Steps } from '../hero-pace.ts';
import type { Part, PartMaker } from './walkin-api.ts';
import { entryOf, prepareOpening } from './walkin-leaf.ts';
import { build, shownBy, type Shown, type Sill } from './walkin-sill.ts';

const SLICE = 2.5, RUSH = 5;
const SETTLE = 2;

interface Kept { by: Map<string, Sill | null>; load: Load; hero?: { got?: Load | null } }

const make: PartMaker = (w): Part | null => {
  const ctx = w.ctx;
  if (!ctx.scene) return null;
  const kept = new Map<object, Kept>();
  let now: { of: object; key: string; sill: Sill | null } | null = null;
  let job: { of: object; key: string; steps: Steps<Sill | null> } | null = null;
  let wait = 0, seen = '', look = 0;
  const stats = { built: 0 };

  const hide = () => { now?.sill?.show(false); now = null; };
  const follow = () => {
    let sh: Shown | null = null;
    try { sh = shownBy(w); } catch { sh = null; }
    if (!sh || !sh.load.group?.parent) { if (now) hide(); job = null; return; }
    let K = kept.get(sh.of);
    if (!K || K.load !== sh.load) { if (K) for (const s of K.by.values()) s?.dispose(); kept.set(sh.of, (K = { by: new Map(), load: sh.load, hero: sh.door.hero })); }
    if (now && (now.of !== sh.of || now.key !== sh.key)) {
      if (now.of !== sh.of || K.by.has(sh.key)) hide();
    }
    if (K.by.has(sh.key)) {
      now = { of: sh.of, key: sh.key, sill: K.by.get(sh.key) ?? null };
      now.sill?.show(sh.on);
      return;
    }
    const id = sh.key;
    if (seen !== id) { seen = id; wait = SETTLE; job = null; }
    if (wait-- > 0) return;
    if (!job || job.of !== sh.of || job.key !== id) {
      const e = entryOf(sh.door, sh.load);
      if (e && !e.done) { void prepareOpening(sh.door, sh.load); return; }
      job = { of: sh.of, key: id, steps: build(ctx, sh, e?.opening ?? null) };
    }
    const t0 = performance.now(), most = w.now ? RUSH : SLICE;
    try {
      for (;;) {
        const r = job.steps.next();
        if (r.done) {
          K.by.set(id, r.value); job = null; stats.built++;
          hide(); now = { of: sh.of, key: id, sill: r.value }; r.value?.show(sh.on);
          return;
        }
        if (performance.now() - t0 > most) return;
      }
    } catch (err) { console.warn('[walkin] sill', err); K.by.set(id, null); job = null; }
  };

  const reset = () => { hide(); for (const K of kept.values()) for (const s of K.by.values()) s?.dispose(); kept.clear(); job = null; seen = ''; };

  const part: Part & { sill: unknown } = {
    rest: reset,
    tick(dt) {
      follow();
      if ((look -= dt) > 0) return;
      look = 2;
      for (const [k, K] of kept) {
        const h = K.hero;
        if (now?.of !== k && (h ? h.got !== K.load : kept.size > 6)) { for (const s of K.by.values()) s?.dispose(); kept.delete(k); }
      }
    },
    update() { if (now && w.now) { const sh = shownBy(w); if (sh && sh.of === now.of && sh.key === now.key) now.sill?.show(sh.on); } },
    sill: { stats, get now() { return now?.sill ?? null; } },
  };
  return part;
};
export default make;
