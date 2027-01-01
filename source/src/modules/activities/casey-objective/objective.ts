import type { XZ } from '../../../core/data.ts';
import type { Objective } from '../api.ts';
import { companions, tagOf, type Companion, type Company } from '../companions/api.ts';
import { turned } from '../companions/roster.ts';
import { over } from '../peaceful-missions/over.ts';
import { calmCompany, waitingOnly } from './calm.ts';
import { leadInside, yieldCounters } from './indoors.ts';

declare module '../api.ts' {
  interface Objective {
    company?: string;
    companyLead?: boolean;
  }
}

interface Day { company?: Company | null; casey?: { who?: { name?: string } } | null }
interface Run {
  a?: { id?: string; kind?: string };
  session?: { data?: Record<string, any> } | null;
  guide?: unknown; guideAt?: number;
}

export const withYou = (c: Pick<Companion, 'name' | 'role'>) => `${tagOf(c)}${c.role ? ',' : ''} is with you`;

const dayOf = (r: Run): Day | undefined => r.session?.data?.firstDay;
const valid = (p: XZ | undefined): p is XZ => !!p && Number.isFinite(p[0]) && Number.isFinite(p[1]);

export const NAMED = 3;

export function companyLines(r: Run): string[] {
  const day = dayOf(r), own = day?.company, lines: string[] = [];
  if (own?.text) {
    const t = calmCompany(own.text, waitingOnly(own.text), r.a);
    if (t) lines.push(t);
  }
  const told = !!day && 'company' in day;
  for (const c of companions()) {
    if (!c.name || turned(c) || !c.with()) continue;
    if (told && (c.name === (day.casey?.who?.name ?? 'Casey') || !!own?.text.startsWith(c.name))) continue;
    const t = calmCompany(withYou(c), withYou({ name: c.name, role: '' }), r.a);
    if (t && !lines.includes(t)) lines.push(t);
  }
  return lines.length > NAMED ? [...lines.slice(0, NAMED), `and ${lines.length - NAMED} more`] : lines;
}

export const leadOf = (r: Run): XZ | undefined => { const p = dayOf(r)?.company?.lead; return valid(p) ? p : undefined; };

const led = new WeakMap<Run, XZ>(), worlds = new WeakMap<Run, Parameters<typeof leadInside>[0]>();

function hold(o: Objective, k: keyof Objective, v: unknown) {
  Object.defineProperty(o, k, { enumerable: v !== undefined, configurable: true, get: () => v, set: () => {} });
}

export function showCompany(r: Run, o: Objective, w: Parameters<typeof leadInside>[0] = worlds.get(r) ?? {}) {
  const lines = companyLines(r);
  if (lines.length) o.company = lines.join('\n');
  const lead = leadOf(r), was = led.get(r);
  if (!lead !== !was || (lead && was && Math.hypot(lead[0] - was[0], lead[1] - was[1]) > 3)) {
    r.guide = undefined; r.guideAt = 0;
    if (lead) led.set(r, [lead[0], lead[1]]); else led.delete(r);
  }
  if (!lead) return;
  o.companyLead = true;
  hold(o, 'target', [lead[0], lead[1]] as XZ);
  const inside = leadInside(w, lead);
  hold(o, 'path', undefined); hold(o, 'course', undefined); hold(o, 'level', undefined);
  hold(o, 'buildingId', inside?.buildingId); hold(o, 'y', inside?.y);
  delete o.walk;
}

export function companyOnApproach(a: ({ objective?: Objective | null; run?: (Run & { approach?: boolean }) | null } & Parameters<typeof yieldCounters>[0] & Parameters<typeof leadInside>[0]) | undefined) {
  if (!a || !('refreshObjective' in a)) return;
  over<() => void>(a, 'refreshObjective', (f) => () => {
    yieldCounters(a, () => !!a.run && !!leadOf(a.run));
    if (a.run) worlds.set(a.run, a);
    f()?.call(a);
    const r = a.run, o = a.objective;
    if (r?.approach && o) showCompany(r, o);
  });
}
