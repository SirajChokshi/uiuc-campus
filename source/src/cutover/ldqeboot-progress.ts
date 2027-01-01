
import type { Work } from '../core/progress.ts';
import type { Any } from './api.ts';

export const WEIGHT = 60;
const EVERY = 80, LATE = 1500, JOIN = 800;
const BYTES = 100;
const NEARLY = 0.98;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const clamp = (v: number) => (v > 0 ? Math.min(v, 1) : 0);

export class LoaderProgress {
  private from: number;
  private last: number;
  private done = 0;
  private value = 0;
  private seen = 0;
  private tex: number;
  private models: number;
  private raised: number;
  private added: number;
  private bytes = 0;

  constructor(s: Any) {
    this.from = num(s?.fetchedMB);
    this.last = -1;
    this.tex = num(s?.residentTex); this.models = num(s?.residentModels);
    this.raised = num(s?.roam?.raised); this.added = num(s?.added);
  }

  read(s: Any, pending: number) {
    const tex = num(s.residentTex), models = num(s.residentModels), raised = num(s.roam?.raised), added = num(s.added);
    const got = Math.max(0, added - this.added) + Math.max(0, tex - this.tex) + Math.max(0, models - this.models) + Math.max(0, raised - this.raised);
    this.tex = tex; this.models = models; this.raised = raised; this.added = added;
    const left = Math.max(0, num(pending));
    this.done += this.last >= 0 ? Math.min(got, Math.max(0, this.last - left)) : 0;
    this.last = left;
    const bytes = 1 - Math.exp(-Math.max(0, num(s.fetchedMB) - this.from) / BYTES);
    if (this.done > this.seen) {
      const d = this.done - this.seen;
      this.value += (NEARLY - this.value) * (d / (d + left));
      this.seen = this.done;
    }
    if (bytes > this.bytes) { this.value += (NEARLY - this.value) * 0.25 * (bytes - this.bytes); this.bytes = bytes; }
    return this.value;
  }
}

export function engineProgress(e: Any, now = () => performance.now()): () => number {
  const app = e?.app, L = app?.loader;
  if (typeof L?.stats !== 'function') return () => 0;
  const s0 = L.stats(), t0 = now(), landing = app.landing;
  const before = num(s0.roam?.landing?.landings), was = s0.roam?.landing?.left > 0 && before > 0;
  const plain = new LoaderProgress(s0);
  let at = -1e9, value = 0, base = 0, joined = false, from = 0;
  const read = () => {
    const s = L.stats(), l = s.roam?.landing;
    const live = typeof landing?.progress === 'function' && (l ? (l.landings > before || (was && now() - t0 >= JOIN)) && l.most > 0 : true);
    const f = plain.read(s, e.pending?.() ?? 0);
    if (live) {
      const p = clamp(num(landing.progress()));
      if (!joined) { joined = true; base = value; from = l && l.landings === before ? p : 0; }
      return base + (1 - base) * clamp((p - from) / Math.max(0.01, 1 - from));
    }
    if (joined) return value;
    if (typeof landing?.progress === 'function' && now() - t0 < LATE) return Math.min(0.1, f);
    return f;
  };
  return () => {
    const t = now();
    if (t - at < EVERY) return value;
    at = t;
    try { value = Math.max(value, Math.min(NEARLY, read())); } catch {   }
    return value;
  };
}

export function measured(work: Work | null, e: Any, settle: () => Promise<unknown>): Promise<unknown> {
  if (!work || !e) return settle();
  let probe: () => number;
  try { probe = engineProgress(e); } catch { return settle(); }
  return work.track(Promise.resolve(settle()), WEIGHT, probe);
}
