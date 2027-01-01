import { porchHost, type Kept } from '../core/hillclimb/walkin-exit-cutview-host.ts';
import { sideLater } from '../core/seamless/ldqtside-hold.ts';
import { cut, type Any, type Lane } from './api.ts';
import { walkinOff } from './walkin-base-switch.ts';
import { Masks } from './walkin-exit-cutview-shield.ts';

const one = (found: Record<string, unknown>): Any => Object.values(found)[0] ?? null;
const doors = one(import.meta.glob(['../core/hillclimb/walkin-doors.ts', './walkin-doors.ts'], { eager: true }));
const G = globalThis as Any;
const AHEAD = 8000;

const E = (): Any => cut.engine, P = (): Any => E()?.app?.carve?.porch;
let sync: (() => void) | null = null, joined: Any = null;

export const lane: Lane = {
  open(ctx) {
    const q = ctx.config.params;
    if (walkinOff || q.get('walkin') === 'off' || q.get('walkinview') === 'off' || ctx.config.capture) return;
    let want: Kept | null = null, given: Kept | null = null;
    const follow = (ms = 1) => { const p = P(); if (!p) return; if (given !== want) { given = want; p.set(want); } p.follow(ms); };
    const masks = new Masks(), stats: Record<string, unknown> = { masks: masks.stats };
    Object.defineProperty(stats, 'engine', { enumerable: true, get: () => P()?.stats ?? null });
    cut.notes.walkinExit = stats;
    sync = () => masks.follow(P()?.shield ?? null, G.__inlight, G.__doorgen?.cleared);
    porchHost.offer = {
      stats,
      prepare: () => P()?.prepare(),
      set: (k) => { want = k; follow(0); sync!(); },
      follow,
      keys(id, spec) {
        const S: Any = ctx.services, H = E()?.hiding, hero = S.heroes?.get?.(id)?.id;
        const out = [`b:${id}`, ...(hero ? [`h:${hero}`] : [])];
        for (const i of (S.heroes?.insets ?? []) as Any[]) if (i.building === id && i.id !== hero) out.push(`h:${i.id}`);
        const mark = !hero && S.landmarks?.get?.(id), all: string[] = mark ? S.landmarks.buildings?.(mark.key) ?? [] : [];
        if (all.length > 1) for (const o of all) out.push(`b:${o}`);
        const B = doors?.doors?.()?.building?.(spec);
        for (const o of (B?.shells ?? []) as string[]) { const m = S.heroes?.get?.(o)?.id; out.push(`b:${o}`); if (m) out.push(`h:${m}`); }
        for (const k of B?.keys ?? []) out.push(k);
        return H ? out.filter((k) => H.has(k)) : out;
      },
      mouth(d) {
        const b = doors?.doors?.()?.door?.(d), D = b && !b.refused ? b.fit?.door : null;
        if (!D) return null;
        return { axes: b.axes, s0: D.s0, s1: D.s1, front: D.front + (D.back >= D.front - 0.01 ? Math.min(0.3, Math.max(0, (D.cut ?? 0) - 0.06)) : 0) };
      },
    };
  },
  start(ctx) {
    if (!sync) return;
    ctx.events.on('game:ready', () => { setTimeout(() => sideLater('indoor', () => P()?.prepare()), AHEAD); });
  },
  lateUpdate() {
    if (!sync) return;
    const I = G.__inlight;
    if (I && I !== joined && typeof I.late === 'function') {
      joined = I;
      const late = I.late, now = sync;
      I.late = function (h: Any) { now(); return late.call(I, h); };
    }
    sync();
  },
};
