import type { Context } from '../../../core/keys/scheme.ts';
import type { Page, Slice } from '../../../core/keys/wheel.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InventoryItem } from '../../activities/api.ts';
import { healing, healsCarried, quickPick } from '../ninput/quickpick.ts';
import { activityAllowed, namedAllowed, type Activity, type Judge, type Marks } from './filter.ts';
import { missionSeam, promptSeam, type Work } from './seams.ts';
import { roughAct, roughId, roughWords } from './words.ts';

const LATER = 'Not available right now';
const FRIENDLY_TALENTS = new Set(['lungs', 'early', 'clutch', 'engine', 'style', 'trail', 'charm', 'clean', 'roll', 'study']);
const FRIENDLY_ITEMS = new Set(['granola', 'sandwich', 'leftovers', 'snackwrap', 'water', 'cookie', 'bandage', 'slushie', 'energy', 'firstaid']);
const FRIENDLY_STATIONS = new Set(['lofi', 'synth', 'house', 'jazz', 'folk', 'hiphop', 'rock', 'off']);
const KEPT = new Set(['skate', 'heal', 'map', 'phone', 'camera', 'walk', 'unstick', 'garage', 'lights', 'activities', 'cabby', 'cabby-skip', 'cabby-stop', 'siren', 'abandon']);
const KEPT_DETAIL: Record<string, string> = {
  skate: 'Hop on and ride', heal: 'From your backpack', map: 'Find places and set a waypoint', phone: 'Jobs, homes and your backpack', camera: 'Change the view',
  walk: 'Slow down to a stroll', unstick: 'Move to the nearest clear spot', garage: 'Your cars, auto shops and stunt records', lights: 'On or off',
  activities: 'Find something to do', cabby: 'Book a ride or drive for fares', 'cabby-skip': 'Arrive sooner', 'cabby-stop': 'End the ride here', siren: 'On or off', abandon: 'This activity',
};

interface Talent { id: string; name: string; needs?: string; power?: readonly number[]; about?(v: number, rank: number): string }
interface Works {
  allowed?(a: Activity): boolean;
  list?: readonly Work[]; acts?: readonly Work[];
  active?: Work | null; retryable?: Work | null; suggestion?: Work | null;
  objective?: { title: string; text?: string } | null;
  reputation?: { level: number; title: string };
  inventory?: readonly InventoryItem[];
  useItem?(id: string): boolean;
  flow?: { attempt?: { a?: Work }; lead?: { a?: Work }; talents?: { offer?(): Talent[] } };
  cabby?: { drive?: { state(): { offer?: { id: string; rider?: { tag?: string; hint?: string }; via?: { ask?: string }; kind?: string } | null } } };
}
interface Notice { id?: string; app?: string; title?: string; body?: string; params?: Record<string, unknown>; actions?: readonly ({ label: string } & Marks)[] }
interface Prompt { action?: string; label: string; item?: Marks & { label: string | (() => string); action?: string } }

const mark = (m: Marks): Marks => ({ ...(m.rough !== undefined && { rough: m.rough }), ...(m.theft !== undefined && { theft: m.theft }), ...(m.play !== undefined && { play: m.play }) });
const marked = (m: Marks) => {
  const t = typeof m.theft === 'function' ? m.theft() : m.theft, r = typeof m.rough === 'function' ? m.rough() : m.rough;
  if (t === true || r) return true;
  return r === false ? false : undefined;
};

export function itemBlocked(i: InventoryItem & Marks) {
  const m = marked(i);
  if (m !== undefined) return m;
  if (FRIENDLY_ITEMS.has(i.id)) return false;
  const theft = (typeof i.theft === 'function' ? i.theft() : i.theft) !== false;
  return !!(roughId(i.id, theft, i.play) || roughWords(i.name, theft, i.play) || roughWords(i.effect, theft, i.play) || roughWords(i.idle, theft, i.play));
}

export function talentBlocked(t: Talent & Marks) {
  const m = marked(t);
  if (m !== undefined) return m;
  if (FRIENDLY_TALENTS.has(t.id)) return false;
  if (t.needs && !activityAllowed({ id: t.needs, kind: t.needs })) return true;
  const about = t.about?.(t.power?.[0] ?? 0, 1);
  return !!(roughId(t.id) || roughWords(t.name) || roughWords(about));
}

const count = (n: number) => (n > 1 ? `×${n}` : undefined);
const brief = (e: string) => e.replace(/ \([^)]*\)/g, '').split(', ').slice(0, 2).join(', ');

export function wheelJudge(ctx: Ctx, settle: Judge['settle']): Judge & { listen(): void } {
  const S = ctx.services;
  const A = () => S.activities as unknown as Works | undefined;
  const notices = new Map<string, Notice>();
  let heard: unknown = null, namedAt = -1, namedN = -1;
  const names = new Map<string, Work>();

  const listen = () => {
    const p = S.phone as unknown as { notify?(n: Notice): string } | undefined;
    if (!p?.notify || heard === p) return;
    heard = p;
    const notify = p.notify.bind(p);
    try {
      p.notify = (n) => {
        const id = notify(n);
        if (notices.size > 60) notices.delete(notices.keys().next().value!);
        notices.set(id, n);
        return id;
      };
    } catch {   }
  };

  const allowed = (a: Activity) => {
    const w = A();
    if (typeof w?.allowed !== 'function') return undefined;
    return w.allowed(a) !== false;
  };
  const named = (name: string) => {
    const list = A()?.acts ?? A()?.list ?? [], t = Math.floor(ctx.time ?? 0);
    if (t !== namedAt || list.length !== namedN) {
      names.clear();
      for (const w of list) if (w.name) names.set(w.name, w);
      namedAt = t; namedN = list.length;
    }
    return names.get(name);
  };

  const running = (): Activity | undefined => {
    const w = A(), a = w?.active ?? w?.flow?.attempt?.a;
    if (w?.active) return w.active;
    if (!w?.objective) return undefined;
    return a ?? named(w.objective.title) ?? { id: '', name: w.objective.title, description: w.objective.text };
  };
  const runAllowed = () => { const a = running(); return a === undefined || activityAllowed(a); };
  const stepAllowed = () => {
    const w = A(), a = w?.active, t = w?.objective?.text;
    if (!a || !t || /^(?:story|intro)/.test(a.id)) return true;
    return missionSeam.stepAllowed ? missionSeam.stepAllowed(a.id, t) !== false : true;
  };

  const rideBlocked = () => {
    const o = A()?.cabby?.drive?.state().offer;
    if (!o) return false;
    const m = marked(o as Marks);
    if (m !== undefined) return m;
    return !!(roughId(o.kind) || roughWords(o.rider?.tag) || roughWords(o.rider?.hint) || roughWords(o.via?.ask));
  };

  const noticeBlocked = () => {
    const id = (S.phone as { showing?: string | null } | undefined)?.showing;
    if (!id) return false;
    if (id === 'cabby.offer') return rideBlocked();
    const n = notices.get(id), act = n?.actions?.[0], m = act ? marked(act) : undefined;
    if (m !== undefined) return m;
    if (act?.activity !== undefined) return !activityAllowed(act.activity);
    const parts = id.split(/[:./]/);
    for (const k of ['activity', 'mission', 'id', 'gig', 'job']) {
      const v = n?.params?.[k];
      if (typeof v === 'string' && !activityAllowed(v)) return true;
    }
    for (const k of parts) if (k && !activityAllowed(k)) return true;
    const rest = parts.includes('garage-pickup') && allowed('garage-pickup') === true ? parts.filter((k) => k !== 'garage-pickup').join(':') : id;
    if (roughId(rest) || roughId(n?.app)) return true;
    for (const t of [n?.title, n?.body]) {
      if (!t) continue;
      const k = namedAllowed(t);
      if (k !== undefined) { if (!k) return true; continue; }
      if (roughWords(t)) return true;
    }
    return false;
  };

  const promptFor = (a: string) => (ctx.interactions?.active as Prompt[] | undefined)?.find((p) => p.action === a);
  const promptBlocked = (p: Prompt | undefined) => {
    if (!p) return false;
    const i = p.item ?? { label: p.label };
    const m = marked(i);
    if (m !== undefined) return m;
    if (promptSeam.blocked) return promptSeam.blocked({ ...i, label: p.label, action: p.action });
    return !!roughWords(p.label, (typeof i.theft === 'function' ? i.theft() : i.theft) !== false, !!i.play);
  };

  const items = () => (A()?.inventory ?? []).filter((i) => !itemBlocked(i));

  const verdict = (s: Slice, c: Context, page: Page): boolean | undefined => {
    const w = A();
    if (roughAct(s.act) || s.act === 'attack' || s.act === 'vehicleFire') return undefined;
    if (s.id === 'restart') return !running() || !runAllowed() || !stepAllowed() ? true : undefined;
    if (s.id === 'abandon') return false;
    if (s.id === 'siren') return S.player?.vehicle?.kind === 'police' ? true : false;
    if (s.id === 'talent') {
      const offer = w?.flow?.talents?.offer?.();
      return offer?.some(talentBlocked) ? true : undefined;
    }
    if (s.id.startsWith('talent:')) {
      const id = s.id.slice(7), t = w?.flow?.talents?.offer?.().find((q) => q.id === id);
      return t ? talentBlocked(t) : FRIENDLY_TALENTS.has(id) ? false : undefined;
    }
    if (s.id === 'swap') {
      if (s.icon === 'phone' || (s.act && noticeBlocked())) return noticeBlocked() ? true : undefined;
      if (s.icon === 'swap' && /^Another /.test(s.label)) {
        const a = w?.flow?.attempt?.a;
        if (a && !activityAllowed(a)) return true;
        if (/^Another pickup/.test(s.label) && !activityAllowed('garage-pickup')) return true;
      }
      if (s.act && promptBlocked(promptFor('swap'))) return true;
      return undefined;
    }
    if (s.id === 'cabby-accept') return rideBlocked();
    if (s.id.startsWith('item:')) {
      const i = w?.inventory?.find((q) => q.id === s.id.slice(5));
      return i ? itemBlocked(i) : undefined;
    }
    if (page === 'radio' && s.id.startsWith('station:') && FRIENDLY_STATIONS.has(s.id.slice(8))) return false;
    if (s.id === 'unstick' && promptBlocked(promptFor('unstick'))) return true;
    if (KEPT.has(s.id)) return roughWords(s.label) ? true : false;
    if (s.act && c !== 'game' && (s.act === 'vehicle' || s.act === 'interact' || s.act === 'unstick') && promptBlocked(promptFor(s.act))) return true;
    return undefined;
  };

  const calm = (s: Slice): Slice => {
    const o = { ...s };
    if (roughWords(o.off)) o.off = LATER;
    if (roughWords(o.detail)) o.detail = KEPT_DETAIL[s.id] ?? '';
    if (roughWords(o.confirm)) o.confirm = 'Your progress will be lost';
    if (roughWords(o.badge)) o.badge = undefined;
    if (roughWords(o.short)) o.short = undefined;
    return o;
  };

  const dress = (s: Slice, c: Context, page: Page): Slice => {
    const w = A();
    if (s.id === 'restart') {
      const a = running();
      if (a === undefined || !runAllowed()) return s;
      const o = calm(s);
      o.detail = s.detail; o.confirm = s.confirm;
      return { ...o, activity: a, run: s.run && (() => { if (runAllowed() && stepAllowed()) s.run!(); }) };
    }
    if (s.id === 'abandon') {
      if (!runAllowed()) return { ...s, detail: 'This activity', off: s.off && roughWords(s.off) ? LATER : s.off, confirm: s.confirm && 'Your progress will be lost' };
      return running() === undefined ? calm(s) : { ...calm(s), detail: s.detail, confirm: s.confirm };
    }
    if (s.id === 'activities') {
      const o = calm(s), r = w?.reputation;
      const next = w?.retryable && activityAllowed(w.retryable) ? `Retry: ${w.retryable.name}` : w?.suggestion && activityAllowed(w.suggestion) ? `Up next: ${w.suggestion.name}` : '';
      if (w?.retryable || w?.suggestion) o.detail = next || (r ? `Level ${r.level} · ${r.title}` : KEPT_DETAIL.activities);
      return o;
    }
    if (s.id === 'heal' && w?.useItem) {
      const all = w.inventory ?? [], ok = all.filter((i) => !itemBlocked(i));
      if (ok.length === all.length) return calm(s);
      const { health, stamina } = ctx.state, pick = quickPick(ok, health, stamina), carried = ok.filter((i) => i.usable && i.count > 0);
      if (!pick) return { ...s, act: undefined, detail: undefined, off: !carried.length ? 'Your backpack is empty' : health <= 90 ? 'Nothing in your backpack heals' : 'You don’t need healing right now', badge: count(healsCarried(carried)) };
      return {
        ...s, act: undefined, off: undefined, detail: `${pick.name} · ${brief(pick.effect ?? '')}`, badge: count(healing(pick) ? healsCarried(ok) : pick.count),
        run: () => { const i = quickPick(items(), ctx.state.health, ctx.state.stamina); if (i) w.useItem!(i.id); },
      };
    }
    if (s.id.startsWith('item:')) {
      const i = w?.inventory?.find((q) => q.id === s.id.slice(5));
      return i ? { ...s, ...mark(i as Marks) } : s;
    }
    if (s.id.startsWith('talent:')) {
      const t = w?.flow?.talents?.offer?.().find((q) => q.id === s.id.slice(7));
      return t ? { ...s, ...mark(t as Marks) } : s;
    }
    if (page === 'radio' && s.id.startsWith('station:')) {
      if (!FRIENDLY_STATIONS.has(s.id.slice(8))) return s;
      return roughWords(s.detail) ? { ...s, detail: [s.short, s.badge].filter(Boolean).join(' · ') } : s;
    }
    if (s.id === 'unstick' && c === 'drive') {
      const p = promptFor('unstick');
      if (p?.item) return calm({ ...s, ...mark(p.item) });
    }
    if (s.id === 'cabby-accept') return { ...s, detail: roughWords(s.detail) ? 'Pick up your rider' : s.detail, run: s.run && (() => { if (!rideBlocked()) s.run!(); }) };
    if (KEPT.has(s.id)) return calm(s);
    if (s.id === 'swap' && s.icon === 'phone') {
      const id = (S.phone as { showing?: string | null } | undefined)?.showing, act = id ? notices.get(id)?.actions?.[0] : undefined;
      return act ? { ...s, ...mark(act), ...(act.activity !== undefined && { activity: act.activity }) } : s;
    }
    if (s.act) {
      const p = promptFor(s.act);
      if (p?.item) return { ...mark(p.item), ...s };
    }
    return s;
  };

  return {
    allowed, named, verdict, settle, listen,
    playing: () => !!A()?.active && runAllowed(),
    dress: (s, c, page) => { listen(); return dress(s, c, page); },
  };
}
