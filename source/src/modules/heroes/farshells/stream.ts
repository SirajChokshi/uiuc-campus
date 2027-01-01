
import type * as THREE from 'three/webgpu';
import { insetsOf } from '../../../core/insets.ts';
import type { HeroInfo } from '../api.ts';
import type { Level } from '../budget.ts';
import { Handoff } from '../handoff.ts';
import type { MergedShadow } from '../merged-shadow.ts';
import type { Look, Prepared } from '../model.ts';
import { Passing, type Loader } from './load.ts';
import { share, TOTAL, worth, type Bid } from './room.ts';
import { fullMB, makeShell } from './shell.ts';
import type { Listed } from './table.ts';

interface Slot { p: Prepared; idle: number; merged?: MergedShell | null }
type MergedShell = Pick<MergedShadow, 'mesh' | 'dispose'>;
export interface Hosted extends HeroInfo {
  group: THREE.Group; levels: Level[]; slots: Map<number, Slot>; loading?: Map<number, unknown>;
  x: number; z: number; radius: number; shown: number; hidden: boolean; on?: boolean; inset?: unknown; leaving: Handoff | null;
}
export interface Host {
  services: { heroes?: { list: readonly unknown[] }; player?: { position: { x: number; z: number } } };
  camera: { position: { x: number; z: number } };
}

const AT_ONCE = 2;
const SLOW = 15000;
const RETRY = [4000, 15000, 45000];
const POLL = 250, AGAIN = 2000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const why = (e: unknown) => (e as Error)?.message ?? String(e);

const hosted = (h: unknown): h is Hosted => {
  const o = h as Hosted | null;
  return !!o && o.slots instanceof Map && Array.isArray(o.levels) && !!o.group?.isObject3D;
};

function seat(h: Hosted, p: Prepared): [number, Slot] | null {
  for (const [k, s] of h.slots) if (s.p === p) return [k, s];
  return null;
}

export function swapIn(host: Host, h: Hosted, k: number, s: Slot, old: Prepared, next: Prepared) {
  const l = h.levels[k], shown = h.shown === k && old.object.parent === h.group;
  const casts = shown && (old.casters.some((c) => c.castShadow) || !!s.merged?.mesh.visible);
  s.merged?.dispose(); s.merged = undefined;
  let cover: Handoff | null = null, held = true;
  const release = () => { if (held) { held = false; cover = null; old.dispose(); } };
  const free = next.dispose;
  next.dispose = () => { cover?.end(); release(); free(); };
  s.p = next;
  l.tris = next.tris; l.calls = next.calls; l.mb = next.mb; l.images = next.images;
  if (!shown) { release(); return; }
  old.object.removeFromParent();
  h.group.add(next.object);
  next.object.updateMatrixWorld(true);
  h.object = next.object; h.triangles = next.tris; h.drawCalls = next.calls;
  for (const c of next.casters) c.castShadow = casts;
  if (!Handoff.possible || h.hidden) { release(); return; }
  const over = cover = h.leaving = new Handoff(-1, old.object, next.object, h.group, () => {
    if (h.leaving !== over) return;
    over.end(); h.leaving = null;
    if (h.inset && h.on) insetsOf(host as Parameters<typeof insetsOf>[0]).set(h.id, true);
  });
  over.ended = release;
}

interface Job extends Bid {
  e: Listed; L: Look; loader: Loader; gone: boolean; tries: number; h?: Hosted;
    now: Prepared;
  want: number; busy: boolean;   after: number;
}

export class Arrivals {
  private jobs = new Set<Job>();
  private busy = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private due = Infinity;
  private readonly host: () => Host | null;
  private readonly retries: readonly number[];
  private readonly total: number | undefined;

  constructor(host: () => Host | null, retries: readonly number[] = RETRY, total?: number) { this.host = host; this.retries = retries; this.total = total; }

  add(e: Listed, L: Look, old: Prepared, loader: Loader): Prepared {
    const full = fullMB(e, L.quality, L.textures);
    const job: Job = { e, L: { ...L, source: undefined }, loader, gone: false, tries: 0, now: old, full, d: 0, want: full, busy: false, after: 0 };
    this.watch(job, old);
    this.jobs.add(job);
    this.soon(0);
    return old;
  }

  private watch(j: Job, p: Prepared) {
    const free = p.dispose;
    p.dispose = () => { if (j.now === p) { j.gone = true; this.jobs.delete(j); } free(); };
  }

  private soon(ms: number) {
    const due = Date.now() + ms;
    if (this.timer !== undefined) { if (this.due <= due) return; clearTimeout(this.timer); }
    this.due = due;
    this.timer = setTimeout(() => { this.timer = undefined; this.due = Infinity; this.pump(); }, ms);
  }

  private pump() {
    if (!this.jobs.size) return;
    const host = this.host(), list = host?.services.heroes?.list;
    if (!host || !list) { this.soon(POLL); return; }
    const at = host.services.player?.position ?? host.camera.position, seated: Job[] = [];
    let unsettled = false;
    for (const j of this.jobs) {
      j.h ??= list.find((h): h is Hosted => hosted(h) && h.id === j.e.hero);
      if (!j.h) { this.jobs.delete(j); j.L.say('far shell: hero not found'); continue; }
      j.d = Math.max(0, Math.hypot(j.h.x - at.x, j.h.z - at.z) - j.h.radius);
      if (seat(j.h, j.now)) seated.push(j);
      else if (j.h.loading?.size) unsettled = true;
      else { j.gone = true; this.jobs.delete(j); }
    }
    const q = seated[0]?.L.quality ?? 'high', total = this.total ?? TOTAL[q] ?? TOTAL.high;
    for (const [j, mb] of share(seated, total)) j.want = mb;
    const now = Date.now();
    const todo = seated.filter((j) => !j.busy && j.after <= now && (j.had === undefined || worth(j.had, j.want)))
      .sort((a, b) => Number(b.want < (b.had ?? 0)) - Number(a.want < (a.had ?? 0)) || a.d - b.d);
    while (this.busy < AT_ONCE && todo.length) this.start(host, todo.shift()!);
    const shared = seated.reduce((s, j) => s + j.full, 0) > total;
    const later = Math.min(shared ? AGAIN : Infinity, ...seated.filter((j) => j.after > now).map((j) => j.after - now));
    if (unsettled) this.soon(POLL);
    else if (later < Infinity) this.soon(later);
  }

  private start(host: Host, j: Job) {
    this.busy++; j.busy = true;
    let open = true;
    const done = () => { if (!open) return; open = false; clearTimeout(slow); this.busy--; this.soon(0); };
    const slow = setTimeout(done, SLOW);
    void this.run(host, j, done).catch((err) => {
      if (j.gone) return;
      if (err instanceof Passing && j.tries < this.retries.length) { j.after = Date.now() + this.retries[j.tries++]; return; }
      this.jobs.delete(j);
      j.L.say(`far shell: ${why(err)}`);
    }).finally(() => { j.busy = false; done(); this.soon(0); });
  }

  private async run(host: Host, j: Job, done: () => void) {
    const h = j.h!, was = j.now, mb = j.want;
    const next = await makeShell(was, await j.loader.load(j.e), j.L, mb < j.full ? mb : Infinity);
    done();
    while (h.leaving && !j.gone) await sleep(100);
    const s = j.gone ? null : seat(h, was);
    if (!s) { next.dispose(); return; }
    j.now = next; j.had = mb; j.tries = 0;
    swapIn(host, h, s[0], s[1], was, next);
    this.watch(j, next);
  }
}

export function running(): Host | null {
  const g = (globalThis as { game?: { ready?: boolean; ctx?: Host } }).game;
  return g?.ready && g.ctx?.services ? g.ctx : null;
}
