import { actorGone, guardOne, stopActor } from './actors.ts';
import { aimedAt, gap, mayFollow, meNow, nearMe, roaming, safely, wrap, type Loose, type XZ } from './follow-rules.ts';

export interface Kind {
  following(p: Loose): boolean;
  stop(p: Loose): void;
  actor(p: Loose): Loose;
  gone(p: Loose): boolean;
}

const TAILING = /^(follow|lead)$/;
const me = () => meNow() ?? undefined;

export const story: Kind = {
  following: (p) => TAILING.test(p.mode ?? '') || !!p.escort,
  stop(p) {
    const a = p.walker ?? p.actor;
    if (p.retired || p.seat) {
      p.mode = 'stand'; p.goal = undefined; p.escort = null; p.native = false;
    } else {
      const act = p.briefly;
      safely(() => p.stand('idle', me()));
      if (act && a) safely(() => a.play(act.anim));
      if (p.mode !== 'stand') p.mode = 'stand';
      p.goal = undefined; p.escort = null;
    }
    stopActor(a);
  },
  actor: (p) => p.holder?.actor ?? p.walker ?? p.actor ?? null,
  gone: (p) => !!p.retired && (!p.holder?.actor || actorGone(p.holder.actor)),
};

export const outing: Kind = {
  following: (p) => TAILING.test(p.mode ?? ''),
  stop(p) {
    if (!p.gone) safely(() => p.stand(me()));
    p.mode = 'stand'; p.target = undefined; p.trail = [];
    stopActor(p.actor);
  },
  actor: (p) => p.actor ?? null,
  gone: (p) => !!p.gone,
};

export const errand: Kind = {
  following: (p) => p.hold === 'follow',
  stop(p) {
    if (p.gone) p.hold = 'none';
    else safely(() => p.stop());
    if (p.hold === 'follow') p.hold = 'none';
    stopActor(p.actor);
  },
  actor: (p) => p.actor ?? null,
  gone: (p) => !!p.gone && actorGone(p.actor),
};

const repoTails = new WeakSet<object>();
export const repo: Kind = {
  following: (p) => repoTails.has(p),
  stop(p) {
    repoTails.delete(p);
    p.again = null;
    stopActor(p.actor);
  },
  actor: (p) => p.actor ?? null,
  gone: (p) => actorGone(p.actor),
};

const seen = new WeakMap<object, { goal: unknown; at: XZ }>();
function drifts(f: Loose) {
  const g = aimedAt(f.goal);
  if (!g) return false;
  const was = seen.get(f);
  if (!was || was.goal !== f.goal) {
    seen.set(f, { goal: f.goal, at: g });
    return nearMe(g, 0.8);
  }
  return gap(was.at, g) > 0.5 && nearMe(g, 6);
}
export const figure: Kind = {
  following: (f) => !f.carried && !!f.goal && drifts(f),
  stop(f) {
    f.goal = undefined; f.arrive = undefined; f.pace = 0;
    safely(() => f.play?.('idle'));
    seen.delete(f);
  },
  actor: () => null,
  gone: (f) => !f.ch?.object?.parent,
};

const known = new Map<object, Kind>();

function know(p: Loose, k: Kind) {
  known.set(p, k);
  const a = k.actor(p);
  if (a) guardOne(a);
  return a;
}
export const forgetCast = () => known.clear();

const settling = new Set<object>();
export function settle(p: Loose, k: Kind) {
  if (settling.has(p) || !roaming() || !k.following(p) || mayFollow()) return false;
  settling.add(p);
  try { k.stop(p); } finally { settling.delete(p); }
  return true;
}

export function settleCast() {
  for (const [p, k] of known) {
    if (k.gone(p)) {
      settle(p, k);
      known.delete(p);
      continue;
    }
    know(p, k);
    settle(p, k);
  }
}

function guard(proto: Loose, k: Kind, orders: string[], ticks: string[]) {
  for (const o of orders) wrap(proto, o, (f) => function (this: Loose, ...a: Loose[]) {
    const actor = know(this, k);
    if (!mayFollow()) {
      settle(this, k);
      stopActor(actor);
      return;
    }
    const out = f().apply(this, a);
    return out;
  });
  for (const t of ticks) wrap(proto, t, (f) => function (this: Loose, ...a: Loose[]) {
    know(this, k);
    settle(this, k);
    const out = f().apply(this, a);
    settle(this, k);
    return out;
  });
}

export const guardStory = (proto: Loose) => guard(proto, story, ['follow', 'accompany', 'orderEscort'], ['update', 'walk', 'stand', 'dismiss', 'handOver']);
export const guardOuting = (proto: Loose) => guard(proto, outing, ['follow'], ['update', 'walk', 'stand']);
export const guardErrand = (proto: Loose) => guard(proto, errand, ['follow'], ['tick', 'walk', 'leave']);
export const guardFigure = (proto: Loose) => guard(proto, figure, [], ['tick', 'walk']);
export function guardRepo(proto: Loose) {
  wrap(proto, 'follow', (f) => function (this: Loose, ...a: Loose[]) {
    const actor = know(this, repo);
    if (!mayFollow()) { repo.stop(this); return; }
    repoTails.add(this);
    const out = f().apply(this, a);
    return out;
  });
  for (const k of ['walk', 'board', 'alight', 'leave', 'release']) wrap(proto, k, (f) => function (this: Loose, ...a: Loose[]) {
    repoTails.delete(this);
    return f().apply(this, a);
  });
  guard(proto, repo, [], ['tick']);
}

const isActor = (k: Loose) => typeof k?.walkTo === 'function' && typeof k.stop === 'function' && typeof k.follow === 'function' && !!k.position && !k.mode && !k.hold;
const guess = (k: Loose) => (typeof k.stand === 'function' ? (k.who ? story : outing) : k.hold && typeof k.stop === 'function' ? errand : null);

const KEPT = ['', 'c', 'p', 'a', 'f', 'actor', 'who'], kept = new Set<Loose>();

export function settleWorld(world: Loose) {
  for (const set of world?.sets ?? []) for (const i of set?.items?.values?.() ?? []) {
    const it = i?.it;
    if (!it || typeof it !== 'object') continue;
    kept.clear();
    for (const key of KEPT) {
      const k = key ? it[key] : it;
      if (!k || typeof k !== 'object' || kept.has(k)) continue;
      kept.add(k);
      const kind = known.get(k);
      if (kind) { settle(k, kind); continue; }
      if (isActor(k)) {
        guardOne(k);
        if (!mayFollow()) stopActor(k);
        continue;
      }
      const a = k.a ?? k.actor;
      if (isActor(a)) { guardOne(a); if (!mayFollow()) stopActor(a); }
      if (!TAILING.test(k.mode ?? k.hold ?? '') || mayFollow()) continue;
      const g = guess(k);
      if (g) { settle(k, g); continue; }
      if (typeof k.stop === 'function') safely(() => k.stop());
      if (TAILING.test(k.mode ?? '')) safely(() => { k.mode = 'stand'; });
      if ('escort' in k) safely(() => { k.escort = null; });
    }
  }
  kept.clear();
}
