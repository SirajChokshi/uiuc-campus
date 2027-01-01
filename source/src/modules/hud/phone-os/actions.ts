import type { Action } from '../../../core/input.ts';
import type { NoticeAction } from './api.ts';
import { tap } from './focus.ts';
import { div } from './kit.ts';
import { ANSWER, answerName, mayAnswer, scheme, tables } from './nav-scheme.ts';
import { safe, type OS, type Posted } from './os.ts';

const ARM = 0.6;

export function act(os: OS, n: Posted, i: number) {
  const a = n.actions?.[i];
  if (!a) return;
  quick.chose = i; quick.id = n.id;
  os.phone.dismiss(n.id);
  safe(() => a.run(), undefined);
}

export function actionRow(os: OS, n: Posted, keys?: HTMLElement | null): HTMLElement | null {
  if (!n.actions?.length) return null;
  return div('ph-notice-acts', ...n.actions.slice(0, 2).map((a: NoticeAction, i) =>
    tap(div(`ph-notice-act ph-act-${a.kind ?? (i ? 'plain' : 'primary')}`, i === 0 && keys ? keys : null, a.label), () => act(os, n, i), { key: `n:${n.id}:${i}` })));
}

function free(os: OS) {
  const v = os.ctx.services.player?.vehicle;
  return !(v && (v.kind === 'bike' || v.kind === 'scooter') && Math.abs(v.speed) > 2.5);
}

const onOffer = () => !!scheme() && !!tables();

export const quickAction = () => (onOffer() ? ANSWER : 'interact');

function bindOffer(os: OS, n: Posted, cap: (on: boolean) => void) {
  const a = n.actions![0], I = os.ctx.interactions, input = os.ctx.input, R = scheme()!, action = ANSWER as Action;
  let mine = false;
  const may = () => {
    const flow = (os.ctx.services.activities as { flow?: { lead?: unknown } } | undefined)?.flow;
    const held = mayAnswer({ context: R.context, offered: R.offered, mine, card: !!flow?.lead });
    return held && quick.age >= ARM && !os.phone.isOpen && !I.withheld && !!answerName(!!input.usingPad);
  };
  const item = { label: a.label, at: null, action, priority: 3, enabled: may, run: () => { input.forget(action); act(os, n, 0); } };
  const off = I.add(item);
  const unslice = tables()?.addSlices?.((_, page) => (page === 'actions' && R.offered === ANSWER && may()
    ? [{ id: ANSWER, label: a.label, detail: n.title, icon: 'phone', color: '#7fb8ff', order: 1, run: () => act(os, n, 0) }] : []));
  quick.off = () => { off(); unslice?.(); };
  quick.check = () => {
    const on = may();
    if (on) { R.offer(ANSWER); mine = true; } else if (R.offered !== ANSWER) mine = false;
    cap(on && R.offered === ANSWER && I.active.some((p) => p.item === item));
  };
}

export const quick = {
  chose: undefined as number | undefined,
  id: '',
  off: null as null | (() => void),
  age: 0,
  bind(os: OS, n: Posted, cap: (on: boolean) => void) {
    this.drop();
    const a = n.actions?.[0], I = os.ctx.interactions;
    if (!a || !I) return;
    this.age = 0;
    if (onOffer()) { bindOffer(os, n, cap); return; }
    const item = { label: a.label, at: null, priority: 3, enabled: () => this.age >= ARM && !os.phone.isOpen && free(os), run: () => act(os, n, 0) };
    this.off = I.add(item);
    this.check = () => cap(I.active.some((p) => p.item === item));
  },
  check: () => {},
  tick(dt: number) { if (this.off) { this.age += dt; this.check(); } },
  drop() { this.off?.(); this.off = null; },
};

export function told(os: OS, n: Posted, state: 'shown' | 'hidden') {
  const chose = state === 'hidden' && quick.id === n.id ? quick.chose : undefined;
  if (state === 'shown' || chose !== undefined) { quick.chose = undefined; quick.id = ''; }
  os.ctx.events.emit('phone:notice', { id: n.id, app: n.app, state, ...(chose !== undefined && { action: chose }) });
}
