import type { XZ } from '../../../core/data.ts';
import type { Objective } from '../api.ts';
import { exposeCasey } from '../companions/casey.ts';
import { dist } from '../graph.ts';
import { over } from '../peaceful-missions/over.ts';
import type { Session } from '../packs.ts';
import type { Step } from '../plan.ts';

type Line = [string, string];
type Fn = (...a: any[]) => any;
interface Live { i: number; session?: Session; guide?: unknown; guideAt?: number; approach?: boolean; plan: { steps: Step[] } }
interface Inner { run?: Live | null; flow?: object; speech?: { who: string; text: string }[]; speechLeft?: number }
export interface Lead { at: XZ; text: string; meet: boolean }

export interface CaseyHooks {
  holds(): boolean;
  lead(): Lead | null;
  voice(line: Line): Line | null;
}

const active = new WeakMap<object, { s: Session; h: CaseyHooks }>();
const wrapped = new WeakSet<object>();
const has = (o: object | undefined, k: string) => !!o && typeof (o as Record<string, unknown>)[k] === 'function';

function live(d: object) {
  const a = active.get(d), r = (d as Inner).run;
  return a && a.s.live && r?.session === a.s && !r.approach ? a : null;
}

function wrap(d: Inner) {
  if (wrapped.has(d)) return;
  wrapped.add(d);
  if (has(d, 'advance')) over<Fn>(d, 'advance', (f) => () => {
    const a = live(d);
    if (a && d.run!.i === 0 && a.h.holds()) return;
    f()?.call(d);
  });
  if (has(d, 'say')) over<Fn>(d, 'say', (f) => (line: Line, story?: boolean) => {
    const a = live(d), l = a ? a.h.voice(line) : line;
    if (l) f()?.call(d, l, story);
  });
  const flow = d.flow;
  if (flow && has(flow, 'describe')) over<Fn>(flow, 'describe', (f) => (r: Live, o: Objective) => {
    f()?.call(flow, r, o);
    const a = live(d), l = a && r === d.run ? a.h.lead() : null;
    if (!l || a!.s.indoors) return;
    if ((o as Objective & { companyLead?: boolean }).companyLead) { if (l.meet) o.text = l.text; return; }
    o.target = l.at;
    o.text = l.text;
    delete o.path; delete o.progress;
  });
}

export function hookDirector(s: Session, h: CaseyHooks) {
  const inner = s.ctx.services.activities as unknown as Inner | undefined;
  exposeCasey(inner);
  const real = inner && has(inner, 'advance') ? inner : null;
  const say = s.say.bind(s);
  if (real) {
    wrap(real);
    active.set(real, { s, h });
  } else s.say = (who, text) => { const l = h.voice([who, text]); if (l) say(l[0], l[1]); };
  return {
    real: !!real,
    advance() { if (real && live(real)?.s === s) (real as unknown as { advance(): void }).advance(); },
    reroute() { const r = real?.run; if (r && r.session === s) { r.guide = undefined; r.guideAt = 0; } },
    hush() { if (real && live(real)?.s === s && real.speech) real.speech = real.speech.filter((l) => l.who !== 'Casey'); },
    off() {
      if (real && active.get(real)?.s === s) active.delete(real);
      if (!real) s.say = say;
    },
  };
}

export function holdReach(q: Step, radius: number, on: boolean) { q.radius = on ? -11 : radius; }

export const moved = (a: XZ | null, b: XZ | null) => (!a !== !b) || (!!a && !!b && dist(a, b) > 3);
