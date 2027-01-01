import type { Ctx } from '../../../core/types.ts';
import type { MeshData } from '../mesh.ts';
import { Field, type Disc } from '../realism/ground-field.ts';
import { cornerOf, type FieldMsg, type FieldPage, type FieldReply } from './ground-field-serve.ts';

type Floor = (x: number, z: number) => number;
type Discs = (x: number, z: number, r: number) => Disc[];
export type FieldLink = Pick<Worker, 'onmessage' | 'onerror' | 'onmessageerror' | 'postMessage' | 'terminate'>;

export function groundField({ config }: Pick<Ctx, 'config'>, n: number, cell: number, floor: Floor, discs: Discs): AwayField {
  let link: FieldLink | null = null;
  if (!config.capture && config.params.get('perf') !== 'manual' && typeof Worker !== 'undefined') {
    try { link = new Worker(new URL('./ground-field-worker.ts', import.meta.url), { type: 'module' }); } catch {   }
  }
  return new AwayField(link, n, cell, floor, discs);
}

export class AwayField extends Field {
  waiting = false;
  private link: FieldLink | null;
  private ground: Floor;
  private shade: Discs;
  private ids = 0;
  private ticket = 0;
  private page: FieldPage | null = null;

  constructor(link: FieldLink | null, n: number, cell: number, floor: Floor, discs: Discs) {
    super(n, cell, floor, discs);
    this.link = link; this.ground = floor; this.shade = discs;
    if (!link) return;
    link.onmessage = ({ data }: MessageEvent<FieldReply>) => {
      if ('err' in data) this.giveUp(data.err);
      else if (data.ticket === this.ticket) this.page = data;
    };
    link.onerror = (e) => { e.preventDefault(); this.giveUp(e.message); };
    link.onmessageerror = () => this.giveUp('unreadable reply');
    this.post({ kind: 'init', n, cell });
  }

  override add(d: MeshData) {
    const drop = super.add(d), id = this.ids++;
    this.post({ kind: 'add', id, mesh: { pos: d.pos, nor: d.nor, col: d.col, idx: d.idx } });
    return () => { drop(); this.post({ kind: 'drop', id }); };
  }

  override build(cx: number, cz: number) { for (const _ of this.steps(cx, cz, true)); }

  override *steps(cx: number, cz: number, now = false): Generator<void, void> {
    const ticket = ++this.ticket;
    this.page = null; this.waiting = false;
    if (now || !this.link) { yield* super.steps(cx, cz); return; }
    this.dirty = false;
    this.ask(ticket, cx, cz);
    this.waiting = true;
    while (this.link && !this.page) yield;
    this.waiting = false;
    const page = this.page as FieldPage | null;
    if (!page) {
      const dirty = this.dirty;
      yield* super.steps(cx, cz);
      this.dirty ||= dirty;
      return;
    }
    this.page = null;
    this.data.set(page.data);
    this.x0 = page.x0; this.z0 = page.z0;
  }

  private ask(ticket: number, cx: number, cz: number) {
    const span = this.span, x0 = cornerOf(cx, span), z0 = cornerOf(cz, span), G = span / 2 + 1, base = new Float32Array(G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) base[j * G + i] = this.ground(x0 + i * 2, z0 + j * 2);
    const list = this.shade(x0 + span / 2, z0 + span / 2, span * 0.75), discs = new Float64Array(list.length * 4);
    list.forEach((s, i) => { discs[i * 4] = s.x; discs[i * 4 + 1] = s.z; discs[i * 4 + 2] = s.r; discs[i * 4 + 3] = s.k; });
    this.post({ kind: 'ask', ticket, cx, cz, base, discs }, [base.buffer, discs.buffer]);
  }

  private post(m: FieldMsg, moved: Transferable[] = []) {
    if (!this.link) return;
    try { this.link.postMessage(m, moved); } catch (e) { this.giveUp(e); }
  }

  private giveUp(e: unknown) {
    if (!this.link) return;
    console.warn('[world] building the ground field on the main thread:', e);
    this.link.terminate();
    this.link = null; this.page = null;
  }
}
