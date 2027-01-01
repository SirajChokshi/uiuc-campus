import { incident, KEEP, type Incident, type Snapshot } from './record.ts';

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
export const LIVE = 'commons-campus.blackbox.s.', KEPT = 'commons-campus.blackbox';
export const TRIES = 3;

export interface Live { beat: number; visible: boolean; snap: Snapshot }
interface Kept { i: Incident; sent: boolean; tries: number }

const read = <T>(s: Store | null, k: string): T | null => { try { return JSON.parse(s?.getItem(k) ?? 'null') as T | null; } catch { return null; } };
const write = (s: Store | null, k: string, v: unknown) => { try { s?.setItem(k, JSON.stringify(v)); } catch {   } };
const drop = (s: Store | null, k: string) => { try { s?.removeItem(k); } catch {   } };

export class Journal {
  private s: Store | null;
  constructor(s: Store | null) { this.s = s; }

  beat(l: Live) { write(this.s, LIVE + l.snap.session, l); }
  end(session: string) { drop(this.s, LIVE + session); }

  others(mine: string): Live[] {
    const out: Live[] = [];
    try {
      for (let n = 0; n < (this.s?.length ?? 0); n++) {
        const k = this.s!.key(n);
        if (!k?.startsWith(LIVE) || k === LIVE + mine) continue;
        const l = read<Live>(this.s, k);
        if (l?.snap?.session && Number.isFinite(l.beat)) out.push(l); else { drop(this.s, k); n--; }
      }
    } catch {   }
    return out.sort((a, b) => a.beat - b.beat);
  }

  bury(l: Live, hung?: number): Incident | null {
    this.end(l.snap.session);
    if (!l.visible || l.snap.gpu?.lost) return null;
    const i = hung ? incident(l.snap, 'hang', l.beat, hung) : incident(l.snap, 'died', l.beat, null);
    this.add(i);
    return i;
  }

  private all(): Kept[] { const a = read<Kept[]>(this.s, KEPT); return Array.isArray(a) ? a.filter((k) => k?.i?.id) : []; }
  list(): Incident[] { return this.all().map((k) => k.i); }
  add(i: Incident) {
    const a = [...this.all(), { i, sent: false, tries: 0 }];
    while (a.length > KEEP.incidents) { const n = a.findIndex((k) => k.i.kind === 'stall'); a.splice(n >= 0 && n < a.length - 1 ? n : 0, 1); }
    write(this.s, KEPT, a);
  }
  update(i: Incident) { const a = this.all(), k = a.find((x) => x.i.id === i.id); if (k && !k.sent) { k.i = i; write(this.s, KEPT, a); } }
  pending(): Incident[] { return this.all().filter((k) => !k.sent).map((k) => k.i); }
  markSent(id: string) { const a = this.all(), k = a.find((x) => x.i.id === id); if (k) { k.sent = true; write(this.s, KEPT, a); } }
  attempt(id: string) {
    const a = this.all(), k = a.find((x) => x.i.id === id);
    if (!k || k.sent || k.tries >= TRIES) return false;
    k.tries++; write(this.s, KEPT, a);
    return true;
  }
}

export function published(loc: { protocol: string; hostname: string }) {
  const h = loc.hostname.toLowerCase();
  if (loc.protocol !== 'https:' || !h.includes('.') || h.includes(':')) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return false;
  return !/(^|\.)(localhost|local|internal|test|lan|home|invalid|example)$/.test(h);
}

export async function deliver(j: Journal, post: (url: string, init: RequestInit) => Promise<{ ok: boolean; status?: number; redirected?: boolean }>) {
  for (const i of j.pending()) {
    if (!j.attempt(i.id)) continue;
    try {
      const r = ({ok:false,status:400});
      if (r.status === 400 || r.status === 413) { j.markSent(i.id); continue; }
      if (!r.ok || r.redirected) return;
      j.markSent(i.id);
    } catch { return; }
  }
}
