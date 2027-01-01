import type { Child, Kit, LiveMap, MapPadding, MapSpec } from '../../../hud/phone-os/api.ts';

const list = (c: Child | Child[] | undefined): Child[] => (Array.isArray(c) ? c : [c]);
const cls = (a: string, b?: string) => (b ? `${a} ${b}` : a);

const shown = new WeakMap<Element, string>();

function arrive(el: HTMLElement) {
  queueMicrotask(() => {
    const page = el.closest<HTMLElement>('.ph-page');
    if (!page) { if (el.isConnected) el.classList.add('cb-enter'); return; }
    const tab = page.dataset.tab ?? '';
    if (shown.get(page) === tab) return;
    shown.set(page, tab);
    el.classList.add('cb-enter');
  });
}

const TOP = 50;
let lastBottom = 240;

function frame(map: LiveMap, stage: HTMLElement, top: HTMLElement | null, sheet: HTMLElement | null, own: MapPadding = {}) {
  let key = '';
  const fit = () => {
    const H = stage.clientHeight;
    if (!H) return;
    const t = top ? top.offsetTop + top.offsetHeight : TOP;
    const b = sheet ? Math.max(0, H - sheet.offsetTop) + 8 : 0;
    if (sheet) lastBottom = b;
    const k = `${t}|${b}`;
    if (k === key) return;
    key = k;
    map.update({ padding: { top: t, bottom: b, left: 8, right: 8, ...own } });
  };
  queueMicrotask(fit);
  if (typeof ResizeObserver === 'undefined') return;
  const ro = new ResizeObserver(() => fit());
  ro.observe(stage);
  if (sheet) ro.observe(sheet);
  if (top) ro.observe(top);
}

export function stage(ui: Kit, o: { map: MapSpec | HTMLElement; top?: Child | Child[]; sheet?: Child | Child[]; cls?: string }): HTMLElement {
  const sheet = o.sheet ? ui.div('cb-stage-sheet', ui.div('cb-grabber'), ...list(o.sheet)) : null;
  sheet?.setAttribute('data-scroll', '');
  const top = o.top ? ui.div('cb-stage-top', ...list(o.top)) : null;
  let map: HTMLElement, live: LiveMap | undefined, own: MapPadding | undefined;
  if (typeof HTMLElement !== 'undefined' && o.map instanceof HTMLElement) map = o.map;
  else {
    const spec = o.map as MapSpec;
    own = spec.padding;
    const full: MapSpec = { ...spec, height: 'fill', padding: { top: top ? TOP + 48 : TOP, bottom: sheet ? lastBottom : 0, left: 8, right: 8, ...own } };
    if (typeof ui.liveMap === 'function') { live = ui.liveMap(full); map = live.el; } else map = ui.map(full);
  }
  const el = ui.div(cls('cb-stage', o.cls), ui.div('cb-stage-map', map), top, sheet);
  if (live) frame(live, el, top, sheet, own);
  arrive(el);
  return el;
}

export function scroller(ui: Kit, o: { title?: string; subtitle?: string; actions?: Child; cls?: string }, ...kids: Child[]): HTMLElement {
  const head = o.title || o.actions
    ? ui.div('cb-scroll-head',
      ui.div('cb-scroll-titles', o.title ? ui.text(o.title, 'largeTitle') : null, o.subtitle ? ui.text(o.subtitle, 'subhead', 'secondary') : null),
      o.actions ? ui.div('cb-scroll-acts', o.actions) : null)
    : null;
  const body = ui.div(cls('cb-scroll', o.cls), head, ...kids);
  body.setAttribute('data-scroll', '');
  body.setAttribute('data-inset', String(o.title ? TOP + 40 : TOP));
  if (o.title) body.setAttribute('data-cb-title', o.title);
  let down = false;
  body.addEventListener('scroll', () => {
    const now = body.scrollTop > (o.title ? 36 : 4);
    if (now !== down) { down = now; body.classList.toggle('cb-scrolled', now); }
  }, { passive: true });
  arrive(body);
  return body;
}
