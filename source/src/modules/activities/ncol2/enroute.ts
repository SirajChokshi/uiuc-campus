import type { ActivitiesService, ActivityInfo } from '../api.ts';



type Now = Pick<ActivitiesService, 'objective' | 'active' | 'enRoute'>;

export const guided = (run: { approach: boolean } | null | undefined, travelling: boolean) => !!run?.approach && !travelling;

export const engaged = (A: Now | null | undefined) => !!A?.objective && !A.enRoute;

export const hostEngaged = (h: { readonly active: unknown; readonly ctx: { services: { activities?: Now } } }) => !!h.active && !h.ctx.services.activities?.enRoute;

export const heading = (A: Now) => (A.enRoute ? 'On the way' : 'In progress');

export interface RouteAct { label: string; detail?: string; disabled?: boolean; run: () => void }
type RouteRow = RouteAct & { icon: string; color: string };

export function routeRows<L extends RouteRow>(A: Now & Pick<ActivitiesService, 'start' | 'abandon'>, links: L[], done: (fn: () => void) => () => void, chased: boolean): RouteRow[] {
  const rows: RouteRow[] = [], i = links.findIndex((q) => q.label === 'My garage'), a = A.active;
  if (i >= 0) { const q = links.splice(i, 1)[0]; rows.push({ ...q, run: done(q.run) }); }
  if (a && !a.dynamic && !chased) rows.push({ label: 'Start now', detail: 'Travel straight to the start', icon: 'bolt', color: '#f7bb45', run: done(() => A.start(a.id, { travel: true })) });
  rows.push({ label: 'Cancel route', icon: 'close', color: '#e5484d', run: done(() => A.abandon()) });
  return rows;
}

export function reroute<T extends RouteAct>(A: Now, a: ActivityInfo, acts: T[]): T[] {
  if (!A.enRoute || !A.objective) return acts;
  const same = A.active?.id === a.id;
  return acts.map((q) => {
    if (q.disabled) return q;
    if (q.label === 'Guide me there') return same ? { ...q, label: 'Already on the way', detail: 'Your route leads here', disabled: true } : { ...q, detail: `${q.detail ?? 'Follow a route'} · replaces your route` };
    if (!same && /^(Start activity|Play again)/.test(q.label)) return { ...q, detail: q.detail ? `${q.detail} · replaces your route` : 'Replaces your route' };
    return q;
  });
}

export function dropRoute(hud: { toast(text: string, secs?: number): void }, flow: { quitting(): void }, end: () => void) {
  flow.quitting();
  end();
  hud.toast('Route cancelled', 2.5);
}
