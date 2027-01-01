import type { XZ } from '../../../core/data.ts';
import { onSkip } from '../peaceful-missions/guard.ts';
import type { Path } from '../graph.ts';
import type { Char, Stage } from '../packs/story/stage.ts';
import type { Step } from '../plan.ts';
import { peacefulStory, storyId, storyStepAllowed } from './gate.ts';

export interface Past {
  to: XZ;
  yaw?: number;
  path?: Path;
  pickup?: Char[];
  crew?: Char[];
  host?: Char;
  still?: boolean;
  before?(st: Stage): void;
  after?(st: Stage): void;
}
type Mover = (st: Stage, past: Past) => Promise<void>;

const pasts = new WeakMap<Step, Past>(), inner = new WeakSet<Step>();
const turned = new WeakMap<Step, string>();
export function keepTurn(st: Stage, step: Step) { if (peacefulStory() && !allowed(st, step)) turned.set(step, step.text); }
export const turnedText = (step: Step) => turned.get(step);
export const forgetTurn = (step: Step) => { turned.delete(step); };
const owed = new WeakMap<object, Past[]>();
const busy = new WeakMap<object, { dark: boolean }>();
const held = new WeakSet<Step>();
let live: Stage | null = null, mover: Mover | null = null;

const safely = (f: () => void) => { try { f(); } catch (e) { console.warn('[story] skip', e); } };
const allowed = (st: Stage, s: Step) => storyStepAllowed(s.text, storyId(st));

export function watchStory(st: Stage, move: Mover) {
  if (!peacefulStory()) return;
  live = st; mover = move;
  st.s.cleanup(() => { if (live === st) live = null; if (busy.get(st.s)?.dark) void st.s.hud.fade(0, 0.3); owed.delete(st.s); busy.delete(st.s); });
}

export function pastOn(step: Step, past: Past) {
  pasts.set(step, past);
  onSkip(step, () => { if (live) skipPast(live, step); });
}
export const pastOf = (step: Step) => pasts.get(step);

export function alsoPast(step: Step, more: { before?(st: Stage): void; after?(st: Stage): void }) {
  const p = pasts.get(step);
  if (p) pasts.set(step, { ...p, before: (st) => { p.before?.(st); more.before?.(st); }, after: (st) => { p.after?.(st); more.after?.(st); } });
}

export function skipPast(st: Stage, step: Step) {
  turned.delete(step);
  const past = pasts.get(step) ?? { to: step.at };
  const list = owed.get(st.s) ?? [];
  list.push(past);
  owed.set(st.s, list);
  const steps = st.s.plan?.steps ?? [], i = steps.indexOf(step);
  if (i >= 0 && !inner.has(step) && !steps.slice(i + 1).some((s) => allowed(st, s))) {
    owed.delete(st.s);
    for (const p of list) { safely(() => p.before?.(st)); safely(() => p.after?.(st)); }
    st.quiet();
  }
}

export const owesPast = (st: Stage) => !!owed.get(st.s)?.length || !!busy.get(st.s);
export function settling(st: Stage) { if (!owesPast(st)) return false; if (!busy.get(st.s)) void settle(st); return owesPast(st); }

async function settle(st: Stage) {
  const s = st.s, state = { dark: false };
  busy.set(s, state);
  const list = owed.get(s) ?? [];
  owed.delete(s);
  const moving = list.some((p) => !p.still);
  try {
    if (moving) { state.dark = true; await s.hud.fade(1, s.elapsed < 0.5 ? 0 : 0.3); }
    if (!s.live) return;
    if (st.world) st.world.covered = true;
    for (const p of list) {
      safely(() => p.before?.(st));
      if (!p.still) await mover?.(st, p).catch((e) => console.warn('[story] skip', e));
      if (!s.live) return;
      safely(() => p.after?.(st));
    }
    st.quiet(); st.frame(null);
    st.prev = st.here;
  } finally {
    if (busy.get(s) === state) busy.delete(s);
    if (st.world) st.world.covered = false;
    if (moving && s.live) void s.hud.fade(0, 0.5);
  }
}

export function holdForPast(st: Stage, step: Step) {
  if (!step.script || !settling(st)) return;
  if (held.has(step)) return;
  const sc = step.script, { enter, tick, draw, exit } = sc;
  let waiting = false;
  const restore = () => { Object.assign(sc, { enter, tick, draw, exit }); held.delete(step); };
  held.add(step);
  sc.enter = () => { waiting = true; st.goal = { mode: 'wait', at: st.here }; };
  sc.tick = (s, dt) => {
    if (waiting) {
      st.goal = { mode: 'wait', at: st.here };
      if (st.car && st.driving) s.hold(st.car);
      if (busy.get(s)) return;
      waiting = false;
      restore();
      sc.enter?.(s);
      return;
    }
    return tick?.(s, dt);
  };
  sc.draw = (s, fx) => { if (!waiting) draw?.(s, fx); };
  sc.exit = (s) => { restore(); if (!waiting) exit?.(s); waiting = false; };
}

export function nextPast(st: Stage, queue: Step[], more?: () => Step | null): Step | null {
  if (!peacefulStory()) return queue.shift() ?? more?.() ?? null;
  for (let n = 0; n < 40; n++) {
    const c = queue.shift() ?? (owesPast(st) ? null : more?.()) ?? null;
    if (!c || allowed(st, c)) return c;
    inner.add(c);
    skipPast(st, c);
  }
  return null;
}

export const turnedRough = (st: Stage, step: Step) => !allowed(st, step);
export const skipInner = (st: Stage, step: Step) => { inner.add(step); skipPast(st, step); };
export function pairPast(pair: Step, a: Step, b: Step) {
  onSkip(pair, () => { if (live) { skipPast(live, a); skipPast(live, b); } });
}
