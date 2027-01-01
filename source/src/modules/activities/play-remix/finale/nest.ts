import { storyText } from '../../peaceful-story/gate.ts';
import { holdForPast, nextPast, pairPast, pastOf, pastOn, settling, skipInner, turnedRough } from '../../peaceful-story/skip.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Markers } from '../../fx.ts';
import { stageOf } from '../../packs/story/beats.ts';
import type { Stage } from '../../packs/story/stage.ts';
import type { Session } from '../../packs.ts';
import type { Step } from '../../plan.ts';
import { keepClock } from './kit.ts';
import { carrying, enlist, failable, finishCarried, sectionOf, waiting, type Section } from '../../play-story/help.ts';

export interface Nest {
  text: string;
  at: XZ;
  time?: number;
  radius?: number;
  section: Section;
  open?(st: Stage, sec: Section): void;
  build(st: Stage): Step[];
  next?(st: Stage): Step | null;
  tick?(st: Stage, dt: number, step: Step): void;
  draw?(st: Stage, fx: Markers): void;
  done?(st: Stage): void;
  skip?(st: Stage): void;
  close?(st: Stage): void;
  clock?: boolean;
}

export function nest(n: Nest): Step {
  let owed = false, queue: Step[] = [], cur: Step | null = null, offs: (() => void)[] = [], st: Stage | null = null;
  const key = {};
  const sync = () => { if (cur) { step.text = cur.text; step.at = cur.at; step.progress = cur.progress; step.radius = cur.radius; } };
  const inside = <T>(s: Session, fn: () => T): T => {
    const own = s.cleanupStep, mine = offs;
    s.cleanupStep = (f) => { let ran = false; const once = () => { if (!ran) { ran = true; f(); } }; mine.push(once); own.call(s, once); };
    try { return fn(); } finally { s.cleanupStep = own; }
  };
  const leave = (s: Session) => {
    if (!cur) return;
    const c = cur, g = st!, kept = g.clock;
    cur = null;
    inside(s, () => c.script?.exit?.(s));
    for (const f of offs.splice(0).reverse()) f();
    if (n.clock && s.time !== undefined) g.clock = kept;
  };
  const enter = (s: Session) => {
    cur = nextPast(st!, queue, () => n.next?.(st!) ?? null);
    if (!cur) { owed = settling(st!); return false; }
    const c = cur;
    holdForPast(st!, c);
    inside(s, () => c.script?.enter?.(s));
    if (turnedRough(st!, c)) { leave(s); skipInner(st!, c); return enter(s); }
    sync();
    return true;
  };
  const step: Step = {
    type: 'custom', text: storyText(n.text), at: n.at, radius: n.radius ?? 4, time: n.time,
    script: {
      enter(s) {
        st = stageOf(s); queue = []; cur = null; offs = []; owed = false;
        step.text = storyText(n.text); step.at = n.at; step.progress = undefined;
        n.open?.(st, n.section);
        if (carrying(st)) return;
        queue = [...n.build(st)];
        enter(s);
      },
      tick(s, dt) {
        const g = st!;
        if (carrying(g)) {
          if (waiting(g, dt)) return;
          finishCarried(g, () => n.skip?.(g));
          return true;
        }
        if (owed && !settling(g)) { owed = false; enter(s); }
        let over = !cur;
        if (cur) {
          const c = cur;
          const run = () => inside(s, () => c.script?.tick?.(s, dt));
          over = !!(n.clock ? keepClock(g, run) : run());
          if (!s.live) return;
          if (turnedRough(g, c)) { leave(s); skipInner(g, c); over = !enter(s); }
          else { sync(); if (over) { leave(s); over = !enter(s); } }
        }
        if (owed) return;
        n.tick?.(g, dt, step);
        if (!over) return;
        n.done?.(g);
        return true;
      },
      draw(s, fx) {
        if (!st) return;
        if (cur?.script?.draw) cur.script.draw(s, fx);
        n.draw?.(st, fx);
      },
      hide: () => !!cur?.script?.hide?.(),
      exit(s) {
        if (!st) return;
        leave(s);
        n.close?.(st);
        st.clock = null; st.onCrash = undefined; s.gauges = null;
        if (n.time) s.time = undefined;
        step.text = storyText(n.text); st = null;
      },
    },
  };
  failable(key, n.section);
  enlist(key, step);
  pastOn(step, { to: n.at, before: (g) => n.open?.(g, n.section), after: (g) => n.skip?.(g) });
  const sec = n.section;
  Object.defineProperties(pastOf(step)!, Object.fromEntries((['to', 'yaw', 'path', 'pickup', 'crew', 'host'] as const).map((k) => [k, { get: () => sec[k] }])));
  return step;
}

export function chain(a: Step, b: Step): Step {
  const A = a.script!, B = b.script!, sa = sectionOf(a)!, sb = sectionOf(b)!, sec: Section = { ...sa };
  let cur = A, first = true;
  const sync = () => { const q = first ? a : b; step.text = q.text; step.at = q.at; step.progress = q.progress; step.radius = q.radius; };
  const swap = (s: Session) => { A.exit?.(s); first = false; cur = B; B.enter?.(s); };
  const step: Step = {
    ...a,
    script: {
      enter(s) {
        first = true; cur = A;
        const g = stageOf(s);
        if (turnedRough(g, a)) { skipInner(g, a); holdForPast(g, b); first = false; cur = B; B.enter?.(s); }
        else {
          A.enter?.(s);
          if (carrying(g)) { swap(s); Object.assign(sec, sb); }
        }
        sync();
      },
      tick(s, dt) {
        const over = cur.tick?.(s, dt);
        if (over && first) { swap(s); sync(); return; }
        sync();
        return over;
      },
      draw: (s, fx) => cur.draw?.(s, fx),
      hide: () => !!cur.hide?.(),
      exit(s) { cur.exit?.(s); step.text = a.text; },
    },
  };
  const key = {};
  failable(key, sec); enlist(key, step);
  pairPast(step, a, b);
  return step;
}
