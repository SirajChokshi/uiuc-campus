import type { Any } from './api.ts';
import type { WayOut } from './tripcalm-hooks.ts';



const FIRST = -1;
const TURN = 10, FLIGHT = 6;

export interface Sources { pace(): Any; ahead(): Any; queue(): Any; wake(): void }

export class Inside {
  readonly stats = { advanced: 0, rested: 0 };
  private joined = false;
  left: () => Any = () => null;
  private r: Any;
  private S: Sources;
  private woken: Any = null;
  private mine = new WeakMap<object, Any[]>();

  constructor(r: Any, sources: Sources) { this.r = r; this.S = sources; }

  rest() {
    if (this.joined) return;
    const A = this.S.ahead();
    if (typeof A?.tick !== 'function' || !Array.isArray(A.jobs)) return;
    this.joined = true;
    const tick = A.tick;
    A.tick = () => {
      const model = this.left()?.model;
      const j = model ? A.jobs.find((x: Any) => x.request.roots?.[0] === model && !x.over && !x.paused && !x.awaited) : null;
      if (!j) return tick.call(A);
      this.stats.rested++;
      j.paused = true;
      try { return tick.call(A); } finally { j.paused = false; }
    };
  }

  step(home: Any, way: WayOut): boolean {
    const r = this.r, P = this.S.pace();
    if (!P || P.mode !== 'live' || r._precompilationState || r._currentRenderContext || r._isDeviceLost) return false;
    const model = home.model, q = this.S.queue();
    if (!model || typeof q?.owed !== 'function') return false;
    const A = this.S.ahead();
    if (!Array.isArray(A?.jobs)) return false;
    const find = () => A.jobs.find((x: Any) => x.request.roots?.[0] === model && !x.over && !x.request.background);
    let j = find();
    if (!j && this.woken !== model) { this.woken = model; this.S.wake(); j = find(); }
    if (!j || j.paused) return false;
    let list = this.mine.get(j);
    if (!list) {
      const got: Any[] = (list = []), was = j.request.uses;
      this.mine.set(j, got);
      j.items = [...j.items.slice(0, j.at), ...j.items.slice(j.at).sort((a: Any, b: Any) => +(a.pass === 'shadow') - +(b.pass === 'shadow'))];
      j.request.uses = (p: Any) => { was?.(p); if (j.items[j.at - 1]?.pass !== 'shadow') got.push(p); };
    }
    const be = r.backend;
    let n = 0;
    for (const p of list) {
      const o = q.owed(p);
      if (!o) continue;
      const d = be.get(p);
      if (d.pipeline) way.owe(p, o.chars, o, FIRST);
      else if (!d.error) list[n++] = p;
    }
    list.length = n;
    const due = j.rehearsals.length > 0 || j.at < j.items.length;
    if (!due) return n > 0;
    if (P.flight >= FLIGHT) return true;
    A.watch?.();
    const main = A.views?.get('view');
    if (!main) return false;
    const at = j.at;
    try {
      const first = j.rehearsals.shift();
      if (first) A.rehearse(j, first); else A.run(j, main, performance.now() + TURN);
    } catch (e) { console.warn('[tripcalm] could not prepare the home', e); j.stop(); return false; }
    this.stats.advanced += j.at - at;
    return true;
  }
}
