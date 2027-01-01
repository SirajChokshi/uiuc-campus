
import type { AssetEntry } from '../../../core/assets.ts';
import { hurryReads } from '../../../core/hillclimb/walkin-read.ts';
import { DECODE_FIRST, DecodePriority, prioritizeDecodes, withDecodePriority } from '../../../core/slim/decodes.ts';
import type { Quality } from '../../../core/types.ts';
import type { HeroSpec } from '../hero-spec.ts';

export const AWAITED = DECODE_FIRST + 1;

type Spec = Pick<HeroSpec, 'furniture' | 'parts'>;
interface Library { get(id: string): AssetEntry | undefined }

const fine = (q: Quality) => q === 'high' || q === 'ultra';
const levels = (e: AssetEntry) => (e.lods ?? []).filter((l) => l.path).map((l) => l.level).sort((a, b) => a - b);
function shellLevel(e: AssetEntry, q: Quality) { const l = levels(e); return (fine(q) ? l[0] : l.at(-1)) ?? 0; }
function pieceLevel(e: AssetEntry, q: Quality) { const l = levels(e); return l[Math.min(l.length - 1, fine(q) ? 0 : q === 'medium' ? 1 : 2)] ?? 0; }

const live = new WeakMap<object, DecodeFirst>();

export class DecodeFirst {
  readonly priority: DecodePriority;
  private off: (() => void)[] = [];
  private owner: object;
  private over = false;

  private constructor(owner: object, awaited: boolean) {
    this.owner = owner;
    this.priority = new DecodePriority(awaited ? AWAITED : DECODE_FIRST);
  }

  static during<T>(owner: object, awaited: boolean, lib: Library, e: AssetEntry, spec: Spec, q: Quality, start: () => Promise<T>): Promise<T> {
    live.get(owner)?.end();
    hurryReads(lib);
    const d = new DecodeFirst(owner, awaited);
    live.set(owner, d);
    const claim = (id: string, lod: number) => d.off.push(prioritizeDecodes(id, lod, d.priority));
    claim(e.id, shellLevel(e, q));
    if (spec.parts) for (const id of ['main', ...spec.parts.map((p) => p.id)]) claim(`${e.id}#${id}`, 0);
    for (const id of new Set(spec.furniture.map((f) => f.asset))) { const a = lib.get(id); if (a) claim(id, pieceLevel(a, q)); }
    let job: Promise<T>;
    try { job = withDecodePriority(d.priority, start); } catch (err) { d.end(); throw err; }
    const end = () => d.end();
    job.then(end, end);
    return job;
  }

  static hurry(owner: object) { const d = live.get(owner); if (d) d.priority.value = AWAITED; }
  static drop(owner: object) { live.get(owner)?.end(); }

  private end() {
    if (this.over) return;
    this.over = true;
    this.priority.value = NaN;
    for (const f of this.off.splice(0)) f();
    if (live.get(this.owner) === this) live.delete(this.owner);
  }
}
