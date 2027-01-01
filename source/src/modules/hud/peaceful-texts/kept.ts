import { peaceful } from '../../../core/peaceful.ts';
import type { Attachment, Contact } from '../phone-os/api.ts';
import { emojiAllowed, jobsLearned, onJudge, relearn, savedAllowed } from './judge.ts';

interface Line { id: number; mine: boolean; text: string; at: number; attach?: Attachment; by?: string; reaction?: string; temp?: boolean }
interface Thread { id: string; msgs: Line[]; unread: number; last: number; past?: Line[] }
interface Hidden { m: Line; unread: boolean; row: unknown[]; order: number }
interface Host { load<T>(key: string, fallback: T): T; store(key: string, v: unknown): void }

const PER_THREAD = 40, MORE = 12000, LAST = 20;
const bytes = (v: unknown) => JSON.stringify(v).length;
const NEAR = 12;

export class KeptTexts {
  private hidden = new Map<string, { name: string; list: Hidden[] }>();
  private old = new WeakSet<Line>();
  private rows = new WeakMap<Line, unknown[]>();
  private reactions = new WeakMap<Line, string>();
  private threads: Map<string, Thread>;
  private who: (id: string) => Contact;
  private pack: (m: Line) => unknown[];
  private changed: (id: string) => void;
  private n = 0;

  constructor(threads: Map<string, Thread>, who: (id: string) => Contact, pack: (m: Line) => unknown[], changed: (id: string) => void) {
    this.threads = threads; this.who = who; this.pack = pack; this.changed = changed;
    const me = new WeakRef(this), off = onJudge(() => { const k = me.deref(); if (k) k.sweep(); else off(); });
  }

  restore(t: Thread) {
    if (!peaceful()) return;
    for (const m of t.msgs) this.old.add(m);
    this.hide(t);
  }

  sown(t: Thread, ms: readonly Line[]) {
    if (!peaceful()) return;
    for (const m of ms) this.old.add(m);
    this.hide(t);
  }

  hides(id: string) { return this.hidden.has(id); }

  met(id: string) {
    const t = this.threads.get(id);
    if (t && peaceful()) this.hide(t);
  }

  private learned = 0;

  sweep() {
    if (!peaceful()) return;
    relearn();
    this.learned = jobsLearned();
    for (const t of this.threads.values()) if (this.hide(t)) this.changed(t.id);
  }

  look() { if (peaceful() && jobsLearned() !== this.learned) this.sweep(); }

  private hide(t: Thread) {
    const who = this.who(t.id), ms = t.msgs;
    const bad = ms.map((m) => this.old.has(m) && !savedAllowed(t.id, m, who));
    for (let i = ms.length - 2; i >= 0; i--) {
      if (bad[i] || !bad[i + 1] || !this.old.has(ms[i])) continue;
      const m = ms[i], n = ms[i + 1];
      if (!m.text && m.attach && !m.mine && !n.mine && n.at - m.at < NEAR) bad[i] = true;
    }
    let hit = false;
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i];
      if (bad[i] || !m.reaction || emojiAllowed(m.reaction)) continue;
      this.rows.set(m, this.pack(m));
      this.reactions.set(m, m.reaction);
      delete m.reaction;
      hit = true;
    }
    if (!bad.some(Boolean)) return hit;
    let h = this.hidden.get(t.id);
    if (!h) this.hidden.set(t.id, (h = { name: who.name, list: [] }));
    let unread = t.unread;
    const isNew = new Set<Line>();
    for (let i = ms.length - 1; i >= 0 && unread > 0; i--) if (!ms[i].mine) { isNew.add(ms[i]); unread--; }
    const kept: Line[] = [];
    ms.forEach((m, i) => {
      if (!bad[i]) { kept.push(m); return; }
      if (isNew.has(m)) t.unread--;
      h.list.push({ m, unread: isNew.has(m), row: this.rows.get(m) ?? this.pack(m), order: this.n++ });
    });
    h.list.sort((a, b) => a.m.at - b.m.at || a.m.id - b.m.id || a.order - b.order);
    if (h.list.length > PER_THREAD) h.list.splice(0, h.list.length - PER_THREAD);
    t.msgs = kept;
    t.last = kept.length ? kept[kept.length - 1].at : 0;
    if (t.past) t.past = t.past.filter((m) => kept.includes(m));
    return true;
  }

  host<H extends Host>(h: H): H {
    if (!peaceful()) return h;
    const store = (key: string, v: unknown) => h.store(key, key === 'texts' ? this.back(v) : v);
    return new Proxy(h, { get: (o, k) => (k === 'store' ? store : Reflect.get(o, k)) });
  }

  private back(v: unknown) {
    const s = v as { t?: unknown[][] };
    if (!Array.isArray(s?.t)) return v;
    const t = s.t.map((row) => row.slice());
    const byId = new Map(t.map((r) => [r[0] as string, r]));
    for (const r of t) this.restoreReactions(r);
    let room = MORE;
    for (const [id, h] of this.hidden) {
      const r = byId.get(id), shown = r ? (r[3] as unknown[][]).slice() : [];
      const add: Hidden[] = [];
      for (let i = h.list.length - 1; i >= 0 && add.length < LAST; i--) {
        const n = bytes(h.list[i].row);
        if (n > room) break;
        room -= n;
        add.unshift(h.list[i]);
      }
      if (!add.length) continue;
      if (shown.length + add.length > PER_THREAD) shown.splice(0, shown.length + add.length - PER_THREAD);
      const ids = this.ids(id, shown), out: unknown[][] = [];
      let k = 0;
      shown.forEach((row, i) => {
        const at = row[3] as number;
        while (k < add.length && ((add[k].row[3] as number) < at || (add[k].row[3] === at && add[k].m.id < ids[i]))) out.push(add[k++].row);
        out.push(row);
      });
      while (k < add.length) out.push(add[k++].row);
      const extra = add.filter((a) => a.unread).length;
      const unread = Math.min((r ? (r[2] as number) : 0) + extra, out.filter((x) => !x[0]).length);
      if (r) { r[2] = unread; r[3] = out; } else t.push([id, h.name, unread, out]);
    }
    const end = (r: unknown[]) => { const ms = r[3] as unknown[][]; return (ms[ms.length - 1]?.[3] as number) ?? 0; };
    return { ...s, t: t.sort((a, b) => end(b) - end(a)) };
  }

  private ids(id: string, rows: unknown[][]) {
    const ms = this.threads.get(id)?.msgs.filter((m) => !m.temp) ?? [];
    let j = ms.length - 1;
    const out = rows.map(() => Infinity);
    for (let i = rows.length - 1; i >= 0; i--) {
      for (let k = j; k >= 0; k--) {
        const p = this.pack(ms[k]);
        if (p[0] === rows[i][0] && p[1] === rows[i][1] && p[3] === rows[i][3]) { out[i] = ms[k].id; j = k - 1; break; }
      }
    }
    return out;
  }

  private restoreReactions(r: unknown[]) {
    const t = this.threads.get(r[0] as string);
    if (!t) return;
    const lost = t.msgs.filter((m) => this.reactions.has(m) && !m.reaction);
    if (!lost.length) return;
    r[3] = (r[3] as unknown[][]).map((row) => {
      const m = lost.find((q) => { const p = this.pack(q); return p[0] === row[0] && p[1] === row[1] && p[3] === row[3]; });
      return m ? this.rows.get(m)! : row;
    });
  }
}
