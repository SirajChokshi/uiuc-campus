import type { Any } from './api.ts';



const TURN = 4, FLIGHT = 4;

const top = (o: Any) => { while (o?.parent && !o.parent.isScene) o = o.parent; return o; };

export function homeOf(job: Any, homes: readonly Any[] = []): string | null {
  for (const root of job.request?.roots ?? []) {
    if (!root) continue;
    const h = homes.find((e) => e.model === root);
    if (h?.entry?.id) return h.entry.id;
    const name: string = top(root)?.name ?? '';
    if (name.startsWith('early:')) return name.slice(6);
    if (name.startsWith('home:')) return name.slice(5);
  }
  return null;
}

export class Known {
  private of = new Map<string, Set<Any>>();
  private A: Any = null;
  private flight: () => number;
  private homes: () => readonly Any[] | null | undefined;

  constructor(homes: () => readonly Any[] | null | undefined = () => [], flight: () => number = () => 0) { this.homes = homes; this.flight = flight; }

  join(A: Any) {
    if (!A || A === this.A || typeof A.prepare !== 'function' || !Array.isArray(A.jobs)) return;
    this.A = A;
    const prepare = A.prepare, self = this;
    A.prepare = function (q: Any) { const j = prepare.call(this, q); self.note(j); return j; };
    for (const j of A.jobs) this.note(j);
  }

  private note(j: Any) {
    const id = homeOf(j, this.homes() ?? []);
    if (!id) return;
    let set = this.of.get(id);
    if (!set) this.of.set(id, (set = new Set()));
    const was = j.request.uses;
    j.request.uses = (p: Any) => { set!.add(p); was?.(p); };
  }

  prepare(home: Any, x: number, z: number, vec: (x: number, y: number, z: number) => Any) {
    const model = home.model, spec = home.spec;
    if (!this.A || !model || !spec?.floors || this.A.jobs.some((j: Any) => j.request.roots?.[0] === model)) return;
    const gap = (q: Any) => Math.hypot(q.at[0] - x, q.at[1] - z);
    let way = 0;
    home.entrances.forEach((q: Any, i: number) => { if (gap(q) < gap(home.entrances[way])) way = i; });
    const from = (way && spec.entrances[way]) || spec.inside, at = home.at(from);
    const floor = [...spec.floors].reverse().find((f: Any) => from.p[1] > f.y - 0.5) ?? spec.floors[0];
    const floors = new Map<Any, Any>();
    for (const f of spec.floors) { const n = f.node && model.getObjectByName(f.node); if (n) floors.set(n, f); }
    const elsewhere = (o: Any) => { for (; o && o !== model; o = o.parent) { const f = floors.get(o); if (f) return f !== floor; } return false; };
    this.A.prepare({ roots: [model], passes: ['view'], eye: vec(at.at[0], at.y + 1.6, at.at[1]), look: from === spec.inside ? vec(-Math.sin(at.yaw), 0, -Math.cos(at.yaw)) : undefined, seconds: 0, hidden: (o: Any) => floors.get(o) === floor, skip: elsewhere });
  }

  pipes(id: string): Iterable<Any> { return this.of.get(id) ?? []; }

  private sort(j: Any) {
    if (j.westonSorted) return;
    j.westonSorted = true;
    j.items = [...j.items.slice(0, j.at), ...j.items.slice(j.at).sort((a: Any, b: Any) => +(a.pass === 'shadow') - +(b.pass === 'shadow'))];
  }
  private due(j: Any) {
    if (j.over || j.request.background || j.paused) return false;
    if (j.rehearsals?.length) return true;
    if (j.at >= j.items.length) return false;
    this.sort(j);
    return j.items[j.at].pass !== 'shadow';
  }

  next(): Any { return (this.A?.jobs as Any[] | undefined)?.find((j) => this.due(j)) ?? null; }

  advance(j: Any, ms: number) {
    const A = this.A;
    A.watch?.();
    const main = A.views?.get('view');
    if (!main) return false;
    try {
      const first = j.rehearsals?.shift();
      if (first) A.rehearse(j, first); else A.run(j, main, performance.now() + ms);
    } catch (e) { console.warn('[weston] could not hurry preparation', e); j.stop(); }
    return true;
  }

  hasten(model: Any) {
    const A = this.A;
    if (!A || !model || this.flight() >= FLIGHT) return;
    const j = A.jobs.find((x: Any) => x.request.roots?.[0] === model && this.due(x));
    if (j) this.advance(j, TURN);
  }
}
