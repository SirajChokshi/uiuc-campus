import './pack.css';
import type { ActiveEffect, InventoryItem } from '../../../activities/api.ts';
import type { App } from '../../app.ts';
import type { AppHost, Child, KeyHint, Kit, Page, PageSpec } from '../../phone-os/api.ts';
import { anim } from '../../phone-os/motion.ts';
import { aim, scrollTo } from '../../phone-os/nav-scroll.ts';
import { artTint, itemArt } from './art.ts';
import { arrange, artOf, best, effectLook, firstFocus, inOrder, nearestShop, nextFocus, parse, preview, regenText, shown, signature, sort, total, usable, verb, type Gain } from './model.ts';

const SPRING = 'cubic-bezier(0.3, 1.4, 0.5, 1)';

const put = (el: HTMLElement, t: string) => { if (el.textContent !== t) el.textContent = t; };
const frac = (v: number) => String(Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000);
const level = (el: HTMLElement, name: string, v: number) => { const s = frac(v); if (el.style.getPropertyValue(name) !== s) el.style.setProperty(name, s); };

function meter(ui: Kit, kind: 'health' | 'stamina', label: string, g: string) {
  const num = ui.div('pack-num'), plus = ui.div('pack-plus'), gain = ui.el('i', 'pack-gain'), fill = ui.el('i', 'pack-fill');
  const el = ui.div(`pack-meter pack-${kind}`, ui.div('pack-meter-head', ui.glyph(g), label, plus), ui.div('pack-meter-val', num, ui.div('pack-of', '/ 100')), ui.div('pack-track', gain, fill));
  return {
    el,
    set(v: number, add: number) {
      put(num, String(shown(v)));
      put(plus, add >= 1 ? `+${Math.round(add)}` : '');
      level(el, '--v', v / 100); level(el, '--g', (v + add) / 100);
      el.classList.toggle('pack-low', kind === 'health' && v <= 35);
    },
    bump() { anim(num, [{ transform: 'scale(1.18)' }, { transform: 'none' }], 320, SPRING); },
  };
}

export interface PackOpen {   hurried: boolean }

export function packPage(hud: App, app: AppHost, o: PackOpen): PageSpec {
  const { ctx } = hud, st = ctx.state, A = () => ctx.services.activities, ui = app.ui;
  let order: string[] = [];
  const items = (): readonly InventoryItem[] => inOrder(A()?.inventory ?? [], order);
  const settle = () => { order = arrange(A()?.inventory ?? [], st.health, st.stamina); };
  settle();
  const effects = (): readonly ActiveEffect[] => A()?.effects ?? [];
  const hp = meter(ui, 'health', 'Health', 'heart-fill'), sp = meter(ui, 'stamina', 'Stamina', 'bolt-fill');
  const vitals = ui.div('pack-vitals', hp.el, sp.el);

  let page: Page, rows = new Map<string, { el: HTMLElement; item: InventoryItem; gain: Gain }>();
  let timers = new Map<string, { time: HTMLElement; ring: SVGCircleElement }>();
  let marked: string | undefined, hinted: string | undefined, wait = 0, seen = false, hover: string | undefined;

  const keyOf = (el: HTMLElement | null | undefined) => (el?.dataset.key?.startsWith('item:') ? el.dataset.key.slice(5) : undefined);
  const focusOn = (id: string | undefined) => { const r = id ? rows.get(id) : undefined; if (r) page.focus(r.el); };

  const paint = () => {
    const id = hover && rows.has(hover) ? hover : keyOf(page.focused), r = id ? rows.get(id) : undefined;
    const add = r && usable(r.item) ? preview(r.gain, st.health, st.stamina) : { health: 0, stamina: 0 };
    hp.set(st.health, add.health); sp.set(st.stamina, add.stamina);
    const pick = best(items(), st.health, st.stamina);
    if (pick !== marked) { if (marked) rows.get(marked)?.el.classList.remove('pack-best'); if (pick) rows.get(pick)?.el.classList.add('pack-best'); marked = pick; }
    for (const e of effects()) {
      const t = timers.get(e.name);
      if (!t) continue;
      put(t.time, app.phone.fmt.timer(e.timeLeft));
      const d = `${Math.round(Math.min(1, Math.max(0, e.timeLeft / (e.duration || 1))) * 100)} 100`;
      if (t.ring.getAttribute('stroke-dasharray') !== d) t.ring.setAttribute('stroke-dasharray', d);
    }
    const f = keyOf(page.focused), fr = f ? rows.get(f) : undefined;
    const say = fr ? (usable(fr.item) ? verb(artOf(fr.item)) : '') : page.focused ? 'Select' : '';
    if (say !== hinted) {
      hinted = say;
      const h: KeyHint[] = say ? [{ keys: 'Enter', label: say }] : [];
      page.setHints([...h, { keys: '⌫', label: o.hurried ? 'Close' : 'Back' }]);
    }
  };

  const use = (id: string) => {
    const before = items(), it = before.find((i) => i.id === id), r = rows.get(id);
    if (!it) { page.refresh(); return; }
    if (!usable(it)) {
      app.phone.sound('error');
      app.toast(it.idle || 'Can’t use that now', 'info');
      if (r) anim(r.el, [{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], 260);
      return;
    }
    const h0 = st.health, s0 = st.stamina;
    if (!A()?.useItem?.(id)) { app.phone.sound('error'); app.toast('Can’t use that now', 'info'); page.refresh(); return; }
    app.phone.haptic(0.35);
    const next = nextFocus(before, items(), id, st.health, st.stamina);
    hover = undefined;
    page.refresh();
    focusOn(next);
    paint();
    if (st.health > h0) hp.bump();
    if (st.stamina > s0) sp.bump();
    const now = rows.get(id);
    if (now) anim(now.el.firstElementChild!, [{ transform: 'scale(0.82)' }, { transform: 'none' }], 340, SPRING);
  };

  const thumb = (i: InventoryItem) => {
    const a = artOf(i), el = ui.div('pack-thumb', itemArt(a), i.usable ? ui.el('span', 'pack-count', String(i.count)) : null);
    el.style.setProperty('--c', artTint(a));
    return el;
  };

  const gains = (g: Gain): Child[] => [
    g.health > 0 && ui.el('span', 'pack-chip pack-health', ui.glyph('heart-fill'), `+${g.health}`),
    g.stamina > 0 && ui.el('span', 'pack-chip pack-stamina', ui.glyph('bolt-fill'), `+${g.stamina}`),
    g.rest && ui.el('span', 'pack-rest', g.rest),
  ];

  const row = (i: InventoryItem, first: boolean) => {
    const g = parse(i.effect), ok = usable(i), b = g.boost;
    const act = ok ? ui.div('pack-use', verb(artOf(i))) : null;
    const el = ui.div(`pack-item${ok ? '' : ' pack-idle'}`, thumb(i),
      ui.div('pack-main',
        ui.div('pack-name', i.name),
        ui.div('pack-gains', ...gains(g)),
        b ? ui.div('pack-boost', ui.glyph('timer'), ui.el('span', '', `${regenText(b.what)} · ${b.time}`)) : null,
        i.idle ? ui.div('pack-why', i.idle) : null),
      act);
    if (!ok) el.setAttribute('aria-disabled', 'true');
    el.addEventListener('pointerenter', () => { hover = i.id; paint(); });
    el.addEventListener('pointerleave', () => { if (hover === i.id) { hover = undefined; paint(); } });
    rows.set(i.id, { el, item: i, gain: g });
    return ui.tap(el, () => use(i.id), { key: `item:${i.id}`, autofocus: first, label: `${i.name}, ${i.count} carried. ${i.idle ? `${i.idle}. ` : ''}${i.effect}` });
  };

  const effect = (e: ActiveEffect, all: readonly InventoryItem[]) => {
    const look = effectLook(e.name, all), time = ui.div('pack-time', app.phone.fmt.timer(e.timeLeft));
    const ring = ui.ring(e.timeLeft / (e.duration || 1), { size: 34, color: look.color });
    ring.append(ui.glyph(look.glyph === 'drop' ? 'drop-fill' : look.glyph));
    const el = ui.div('pack-effect', ring, ui.div('pack-main', ui.div('pack-effect-name', e.name), ui.div('pack-effect-text', look.text)), time);
    el.style.setProperty('--c', ui.color(look.color));
    timers.set(e.name, { time, ring: ring.querySelector<SVGCircleElement>('circle.on')! });
    return el;
  };

  const empty = () => {
    const near = nearestShop(A()?.shops ?? [], hud.me(), (id) => A()?.shopStatus?.(id));
    const box = ui.div('pack-empty', ui.div('pack-empty-art', itemArt('pack')), ui.div('ph-t-title3', 'Your backpack is empty'),
      ui.div('ph-t-subhead ph-secondary', 'Pick up snacks, drinks and first aid at shops around campus.'));
    if (!near) return [box];
    const { shop, far } = near;
    return [box, ui.div('pack-head', 'Nearest restock'), ui.section(null, ui.row({
      key: 'shop', title: shop.name, subtitle: `${shop.category || 'Shop'} · ${hud.fmtDist(far)}`, glyph: 'bag', color: 'orange',
      trail: ui.div('pack-use', ui.glyph('nav-fill')),
      run: () => app.leave(() => { hud.setWaypoint(shop.at, shop.name); hud.toast(`Route set to ${shop.name}`); }),
    }))];
  };

  return {
    title: 'Backpack',
    className: 'pack-page',
    live: () => signature(items(), effects()),
    build(p) {
      page = p;
      p.body.dataset.inset = '112';
      const all = items(), fx = effects(), { items: list, gear } = sort(all), n = total(all);
      const first = firstFocus(all, st.health, st.stamina);
      rows = new Map(); timers = new Map(); marked = undefined;
      p.setTitle('Backpack', n ? `${n} item${n === 1 ? '' : 's'}` : '');
      const out: Child[] = [vitals];
      if (fx.length) out.push(ui.div(`pack-effects${fx.length > 2 ? ' pack-many' : ''}`, ...fx.map((e) => effect(e, all))));
      if (list.length) out.push(ui.div('pack-list', ...list.map((i) => row(i, i.id === first))));
      else out.push(...empty());
      if (gear.length) out.push(ui.div('pack-head', 'Equipped'), ui.div('pack-gear', ...gear.map((i) => ui.div('pack-worn', thumb(i), ui.div('pack-main', ui.div('pack-name', i.name), ui.div('pack-rest', i.effect)), ui.glyph('check', 'pack-check')))));
      return out;
    },
    onShow(p) {
      page = p;
      if (seen) { hover = undefined; settle(); p.refresh(); focusOn(firstFocus(items(), st.health, st.stamina)); scrollTo(p.body, 0, 'y', false); }
      seen = true;
      paint();
    },
    onBack() { if (o.hurried) { app.leave(); return true; } },
    control(c, _e, p) {
      if (c !== 'up' && c !== 'down') return false;
      hover = undefined;
      const list = [...rows.values()].map((r) => r.el), i = p.focused ? list.indexOf(p.focused) : -1;
      if (i < 0) return false;
      const to = list[i + (c === 'up' ? -1 : 1)];
      if (!to) { scrollTo(p.body, c === 'up' ? 0 : aim(p.body) + 90); return true; }
      p.focus(to);
      if (to === list[0]) scrollTo(p.body, 0);
      app.phone.sound('move');
      paint();
      return true;
    },
    frame(dt) {
      if ((wait -= dt) > 0) return;
      wait = 0.2;
      paint();
    },
  };
}
