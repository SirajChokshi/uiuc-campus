
import { lendLayout } from './bridge.ts';
import { CALLOUT, COUNTDOWN, CUES, FADE, GAUGE, other, rankOf, SKIP, SOFT, STACKS, type Rank } from './ranks.ts';
import { between, clashes, dodge, hits, INTRUDE, intrusion, pack, placed, share, solve, unplaced, type Box, type Item, type Slot, type Spot } from './solve.ts';

const EVERY = 0.2, SOON = 0.05;
const HOLD = 1.2;
const YIELD = 'data-yield';
const CSS = `[${YIELD}],[${YIELD}] *{visibility:hidden!important}
[${YIELD}=fold]{display:none!important}
[data-under]{top:var(--under)!important}
.gc-hud:has(> .gc-pursuit.docked:not([hidden])) > .gc-radio{top:var(--pad)}
.gc .gc-hud > .gc-bc[data-fit]{width:var(--fit)}`;

interface Panel extends Item { el: HTMLElement; name: string }
interface Held { spot: Spot; anim: Animation[]; free: number; seen: number; at: number }

const layouts = new WeakMap<HTMLElement, Layout>();
export const layoutOf = (hud: HTMLElement) => layouts.get(hud);

export function shareLayout(ui: HTMLElement, hud: HTMLElement, still: boolean) {
  if (typeof getComputedStyle !== 'function' || typeof hud.animate !== 'function') return null;
  const l = new Layout(ui, hud, still);
  layouts.set(hud, l); lendLayout(ui, l);
  return l;
}

const nameOf = (e: Element) => (e.getAttribute('class') || [...(e as HTMLElement).attributes].filter((a) => a.name.startsWith('data-') && a.name !== YIELD).map((a) => a.name).join(' ') || `${e.parentElement?.getAttribute('class') || 'layer'}>${e.tagName.toLowerCase()}`);

export class Layout {
  private ui: HTMLElement;
  private hud: HTMLElement;
  private still: boolean;
  private held = new Map<HTMLElement, Held>();
  private wait = 0;
  private since = 1;
  private due = true;
  private now = 0;
  private pass = 0;
  private range = document.createRange();
  private W = 0; private H = 0; private ox = 0; private oy = 0;
  on = true;

  constructor(ui: HTMLElement, hud: HTMLElement, still: boolean) {
    this.ui = ui; this.hud = hud; this.still = still;
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    this.bell = document.createElement('i'); this.bell.hidden = true; this.bell.style.display = 'none'; hud.append(this.bell);
    addEventListener('resize', () => { this.release(); this.due = true; this.since = SOON; this.soon(); });
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => { this.due = true; this.soon(); });
      for (const c of hud.children) if (c.matches(STACKS) || c.matches('.gc-bc')) ro.observe(c);
    }
    if (typeof MutationObserver === 'function') new MutationObserver((list) => {
      if (this.due) return;
      for (const m of list) if (this.near(m.target as Element, m.type === 'childList')) { this.due = true; return; }
    }).observe(ui, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
  }

  private near(t: Element, kids: boolean) {
    if (t === this.bell) return false;
    if (t === this.ui || t === this.hud) return true;
    const p = t.parentElement;
    if (!p) return false;
    if (t.matches(CUES) || p.matches(CUES)) return false;
    if (kids) return p === this.hud || p === this.ui || t.classList.contains('gc-play-toasts') || t.classList.contains('gc-prompts') || t.classList.contains('gc-sub');
    return p === this.hud || p === this.ui || p.parentElement === this.hud || p.parentElement === this.ui;
  }
  private queued = false;
  private scale = '';
  private soon() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; if (this.due) this.look(); });
  }
  private look() { this.wait = EVERY; this.since = 0; this.due = false; this.arrange(); }

  tick(dt: number) {
    this.now += dt; this.since += dt;
    const k = this.hud.parentElement?.style.cssText ?? '';
    if (k !== this.scale) { this.scale = k; this.due = true; this.since = SOON; }
    if ((this.wait -= dt) > 0 && !(this.due && this.since >= SOON)) {
      if (this.taken.length && (this.beat -= dt) <= 0) { this.beat = 0.1; this.arrows(this.taken, this.gap); }
      return;
    }
    this.look();
  }

  arrange() {
    const root = this.hud.parentElement;
    if (!this.on || this.hud.hidden || root?.classList.contains('gc-open') || root?.classList.contains('gc-arriving') || this.hud.classList.contains('gc-scene') || this.menuUp()) { this.release(); this.taken = []; return; }
    const em = parseFloat(getComputedStyle(this.hud).fontSize) || 14, gap = Math.round(em * 0.6);
    this.squeeze(gap);
    this.lower(gap);
    let list = this.panels();
    if (this.fit(list, em, gap)) list = this.panels();
    for (const p of list) p.was = this.held.get(p.el)?.spot ?? null;
    const spots = solve(list, this.W, this.H, gap, gap);
    this.pass++;
    const final = list.map((p, i) => (spots[i]?.hide ? null : placed(p.box, spots[i])));
    list.forEach((p, i) => {
      const s = spots[i], h = this.held.get(p.el);
      if (s && h && !this.still && !h.spot.hide && !s.hide && this.now - h.at < HOLD && s !== h.spot && intrusion(p.box, placed(p.box, h.spot), this.W, this.H) <= INTRUDE && !list.some((q, j) => j !== i && q.fixed && share(placed(p.box, h.spot), q.box) > 0.3)) {
        final[i] = placed(p.box, h.spot); this.put(p.el, h.spot); return;
      }
      if (s) { this.put(p.el, s); return; }
      if (!h) return;
      h.seen = this.pass;
      if (!h.free) h.free = this.now || 1e-6;
      const b = placed(p.box, h.spot);
      const blocked = !h.spot.hide && final.some((q, j) => j !== i && q && hits(b, q));
      if (this.still || blocked || this.now - h.free >= HOLD) this.free(p.el);
      else final[i] = h.spot.hide ? null : b;
    });
    this.taken = final.filter((b): b is Box => !!b); this.gap = gap;
    this.arrows(this.taken, gap);
    for (const [el, h] of this.held) if (h.seen !== this.pass) this.free(el);
    this.ring();
  }
  private menuUp() {
    const m = this.ui.querySelector<HTMLElement>(':scope > .tr-root > .tr-panel');
    return !!m && !m.hidden && m.style.display !== 'none' && getComputedStyle(m).display !== 'none';
  }

  private packed = new Map<HTMLElement, { h: number; k: number; zoom: string }>();
  private packedFor = '';
  private packedAt = 0;
  private squeeze(gap: number) {
    const low = this.hud.querySelector<HTMLElement>(':scope > .gc-br'), up = this.hud.querySelector<HTMLElement>(':scope > .gc-tr');
    if (!low || !up) return;
    const kids = ([...low.children] as HTMLElement[]).filter((c) => !c.hidden && c.style.display !== 'none' && (this.packed.has(c) || c.offsetHeight > 0));
    const top = up.offsetTop + up.offsetHeight, floor = low.offsetTop + low.offsetHeight;
    const key = `${kids.map((c) => c.className || c.tagName).join()}|${Math.round(top / 20)}|${floor}`;
    if (key === this.packedFor) return;
    if (this.packed.size && !this.still && this.now - this.packedAt < HOLD && this.kids === kids.length && top <= this.roof) return;
    this.roof = top;
    this.packedFor = key; this.kids = kids.length;
    this.unpack();
    const slots: Slot[] = kids.map((c) => ({ h: c.offsetHeight, give: c.matches('.gc-hints, [data-skate=keys]') ? 'drop' : c.matches('.gc-find') ? 'shrink' : c.matches('[data-garage], [data-skate=score]') ? 'fold' : 'keep' }));
    const k = pack(slots, floor - top - gap, parseFloat(getComputedStyle(low).rowGap) || 0);
    kids.forEach((c, i) => {
      if (k[i] === 1) return;
      this.packed.set(c, { h: slots[i].h, k: k[i], zoom: c.style.zoom });
      if (k[i]) c.style.zoom = String(k[i]); else c.setAttribute(YIELD, 'fold');
      this.changed = true;
    });
    this.packedAt = this.now;
  }
  private lowered = new Map<HTMLElement, { top: number; at: number }>();
  private lower(gap: number) {
    const lane = this.ui.querySelector<HTMLElement>(':scope > .quadlife-ui > :first-child > :has(> canvas)');
    if (!lane) { this.lift(); return; }
    const up = this.hud.querySelector<HTMLElement>(':scope > .gc-tr');
    if (!up) return;
    let l = this.lowered.get(lane);
    if (!l) this.lowered.set(lane, (l = { top: lane.offsetTop, at: lane.offsetTop }));
    const want = Math.max(l.top, Math.min(Math.round(up.offsetTop + up.offsetHeight + gap * 4), Math.round(this.hud.clientHeight * 0.45)));
    if (want <= l.at) return;
    l.at = want; lane.style.setProperty('--under', `${want}px`); lane.setAttribute('data-under', ''); this.changed = true;
  }
  private lift() { for (const e of this.lowered.keys()) { e.removeAttribute('data-under'); e.style.removeProperty('--under'); } this.lowered.clear(); }
  private kids = 0;
  private roof = 0;
  private unpack() {
    for (const [c, p] of this.packed) { if (p.k) c.style.zoom = p.zoom; else c.removeAttribute(YIELD); this.changed = true; }
    this.packed.clear();
  }

  private taken: Box[] = [];
  private gap = 8;
  private beat = 0;

  private bell: HTMLElement;
  private changed = false;
  private ring() { if (this.changed) { this.changed = false; this.bell.toggleAttribute('hidden'); } }

  private fitted: { el: HTMLElement; w: number; x: number; free: number } | null = null;
  private fit(list: Panel[], em: number, gap: number) {
    const p = list.find((q) => q.el.classList.contains('gc-bc')), f = this.fitted;
    if (!p || this.W <= this.H) { if (f) this.unfit(); return false; }
    const beside = list.filter((q) => q.fixed && q.box.b > this.H * 0.5 && (q.box.r < this.W * 0.6 || q.box.l > this.W * 0.4)).map((q) => q.box);
    const mid = this.W / 2, least = Math.min(15 * em, this.W * 0.3);
    if (f) {
      const wide = this.natural;
      const again = between(p.box.t, p.box.b, wide, mid, beside, gap, least, this.tight);
      if (again && Math.abs(again.w - f.w) < em * 2 && Math.abs(again.x - f.x) < em * 2) { f.free = 0; return false; }
      if (!again) {
        f.free ||= this.now || 1e-6;
        if (!this.still && this.now - f.free < HOLD) return false;
        this.unfit(); return true;
      }
      this.unfit();
      return this.narrow(p.el, again);
    }
    const own = p.el.offsetWidth, tight = own < 22 * em;
    if (!tight && !beside.some((o) => share(p.box, o) > 0.03)) return false;
    this.natural = tight ? Math.min(26 * em, this.W * 0.5) : p.box.r - p.box.l;
    const room = between(p.box.t, p.box.b, this.natural, mid, beside, gap, least, tight);
    if (tight && room && room.w <= own && !beside.some((o) => share(p.box, o) > 0.03)) return false;
    this.tight = tight;
    return room ? this.narrow(p.el, room) : false;
  }
  private natural = 0;
  private tight = false;
  private narrow(el: HTMLElement, room: { x: number; w: number }) {
    el.style.setProperty('--fit', `${room.w}px`); el.setAttribute('data-fit', '');
    el.style.marginLeft = room.x ? `${room.x}px` : '';
    this.fitted = { el, w: room.w, x: room.x, free: 0 }; this.changed = true;
    return true;
  }
  private unfit() {
    const f = this.fitted;
    if (!f) return;
    f.el.removeAttribute('data-fit'); f.el.style.removeProperty('--fit'); f.el.style.marginLeft = '';
    this.fitted = null; this.changed = true;
  }

  private arrows(taken: Box[], gap: number) {
    for (const el of this.hud.querySelectorAll<HTMLElement>(':scope > .gc-threat')) {
      if (!(+el.style.opacity > 0)) continue;
      const h = this.held.get(el), q = this.box(el.getBoundingClientRect()), b = h ? unplaced(q, h.spot) : q;
      const s = dodge(b, taken, this.W, this.H, gap, h?.spot);
      if (s) { this.put(el, s); continue; }
      if (!h) continue;
      h.seen = this.pass;
      h.free ||= this.now || 1e-6;
      if (this.still || this.now - h.free >= HOLD || taken.some((o) => hits(q, o))) this.free(el);
    }
  }

  around(measure: () => string) {
    for (const [el, h] of this.held) { for (const a of h.anim) a.cancel(); el.removeAttribute(YIELD); }
    let at = '';
    try { at = measure(); } finally {
      for (const [el, h] of this.held) { if (h.spot.hide) el.setAttribute(YIELD, ''); else h.anim = shift(el, h.spot, this.ox, this.oy); }
    }
    if (at !== this.seenAt) { this.seenAt = at; this.due = true; }
  }
  private seenAt = '';

  clashes(): string[] {
    const list = this.panels(true);
    return clashes(list).map(([i, j]) => `${list[i].name} × ${list[j].name}`);
  }
  list() { return this.panels(true).map((p) => ({ name: p.name, rank: p.rank, box: p.box })); }
  moves() {
    const out: { name: string; travel: number; into: number; hidden: boolean }[] = [];
    for (const p of this.panels()) {
      const h = this.held.get(p.el);
      if (!h) continue;
      const s = h.spot;
      out.push({ name: p.name, travel: Math.hypot(s.x, s.y) / this.H, into: s.hide ? 0 : intrusion(p.box, placed(p.box, s), this.W, this.H), hidden: !!s.hide });
    }
    for (const [c, p] of this.packed) if (!p.k) out.push({ name: nameOf(c), travel: 0, into: 0, hidden: true });
    return out;
  }

  private put(el: HTMLElement, s: Spot) {
    let h = this.held.get(el);
    if (h && (h.spot === s || (h.spot.x === s.x && h.spot.y === s.y && h.spot.k === s.k && !!h.spot.hide === !!s.hide))) { h.seen = this.pass; h.free = 0; return; }
    if (h) for (const a of h.anim) a.cancel();
    h = { spot: s, anim: [], free: 0, seen: this.pass, at: this.now };
    this.held.set(el, h);
    el.toggleAttribute(YIELD, !!s.hide);
    if (!s.hide) h.anim = shift(el, s, this.ox, this.oy);
    if (!el.classList.contains('gc-threat')) this.changed = true;
  }

  private free(el: HTMLElement) {
    const h = this.held.get(el);
    if (!h) return;
    for (const a of h.anim) a.cancel();
    el.removeAttribute(YIELD);
    this.held.delete(el);
    if (!el.classList.contains('gc-threat')) this.changed = true;
  }
  private release() { this.lift(); this.unpack(); this.packedFor = ''; if (this.held.size) for (const el of [...this.held.keys()]) this.free(el); this.unfit(); this.ring(); }

  private panels(drawn = false): Panel[] {
    const o = this.hud.getBoundingClientRect(), out: Panel[] = [];
    this.W = o.width; this.H = o.height; this.ox = o.left; this.oy = o.top;
    this.drawn = drawn; this.out = out;
    if (o.width && o.height) this.walk(this.ui, 0);
    this.out = [];
    return out;
  }
  private drawn = false;
  private out: Panel[] = [];

  private walk(parent: Element, depth: number) {
    for (const c of parent.children) {
      if (!(c instanceof HTMLElement) || c.hidden || c.style.display === 'none' || c.matches(SKIP)) continue;
      const mine = this.held.get(c);
      if (mine?.spot.hide && this.drawn) continue;
      const cs = getComputedStyle(c);
      if (cs.display === 'none' || faint(c, cs)) continue;
      if (cs.visibility === 'hidden' && !mine?.spot.hide) continue;
      if (c.matches(STACKS)) { this.stack(c); continue; }
      if (c.classList.contains('gc-bc')) {
        let u: Box | null = null;
        for (const k of c.children) {
          if ((k as HTMLElement).hidden) continue;
          const q = k.getBoundingClientRect();
          if (q.width < 4 || q.height < 4) continue;
          const ks = getComputedStyle(k);
          if (ks.visibility === 'hidden') continue;
          u = join(u, this.solid(k, q, ks));
        }
        if (u) this.push(c, u, c, rankOf(c)!);
        continue;
      }
      const r = c.getBoundingClientRect();
      const big = r.width >= this.W * 0.85 && r.height >= this.H * 0.8;
      if (big || (r.height < 2 && r.width > 2 && c.childElementCount && cs.position === 'static') || c === this.hud || c === this.hud.parentElement) {
        if (depth < 5 && c.childElementCount) this.walk(c, depth + 1);
        continue;
      }
      if (r.width < 8 || r.height < 8) continue;
      if (!rankOf(c) && r.width > this.W * 0.4 && r.height > this.H * 0.4 && cs.textAlign !== 'center' && cs.backgroundImage === 'none' && cs.backgroundColor === 'rgba(0, 0, 0, 0)' && !c.querySelector('canvas') && depth < 5) {
        for (const k of c.children) if (k instanceof HTMLElement && k.textContent?.trim()) this.add(k, k.getBoundingClientRect(), getComputedStyle(k), k, false);
        continue;
      }
      if (cs.position === 'absolute' && cs.left === '0px' && cs.top === '0px' && c.style.transform.includes('translate') && !rankOf(c)) continue;
      this.add(c, r, cs, c, false);
    }
  }

  private stack(col: HTMLElement) {
    for (const c of col.children) {
      if (!(c instanceof HTMLElement) || c.hidden || c.style.display === 'none') continue;
      const mine = this.held.get(c);
      if (mine?.spot.hide && this.drawn) continue;
      const r = c.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const cs = getComputedStyle(c);
      if (faint(c, cs) || (cs.visibility === 'hidden' && !mine?.spot.hide)) continue;
      this.add(c, r, cs, col, true);
    }
  }

  private add(el: HTMLElement, r: DOMRect, cs: CSSStyleDeclaration, group: unknown, stacked: boolean) {
    let rank = rankOf(el);
    let b: Box = this.solid(el, r, cs);
    const bare = cs.backgroundColor === 'rgba(0, 0, 0, 0)' && cs.backgroundImage === 'none' && cs.borderLeftWidth === '0px' && cs.boxShadow === 'none';
    const wide = r.width > this.W * 0.5;
    const drawnIn = !stacked && !rank && bare && !!el.querySelector('canvas,img,svg');
    if (!stacked && !rank && bare && !drawnIn && !el.textContent?.trim()) return;
    if (!stacked && !rank && !wide && el.parentElement?.classList.contains('jobs-layer')) rank = GAUGE;
    if ((rank === GAUGE || (rank && rank.rank >= 70 && rank.rank <= 76)) && !stacked) {
      b = join(b, this.words(el) ?? b);
      if (el.querySelector(':scope > canvas')) for (const k of el.children) { const q = k.getBoundingClientRect(); if (q.width > 1 && q.width < 20) b = join(b, this.box(q)); }
    }
    if (!stacked && !rank && r.height > this.H * 0.6 && r.width > this.W * 0.4) return;
    if (drawnIn) rank = GAUGE;
    if (el.classList.contains('gc-play-toasts') || el.classList.contains('gc-effects')) b = this.union(el) ?? b;
    else if (el.matches(SOFT)) { const t = this.words(el); if (t) b = { l: Math.max(b.l, t.l), r: Math.min(b.r, t.r), t: b.t, b: b.b }; }
    else if (el.classList.contains('gc-where')) { const t = this.words(el); if (!t) return; b = { l: b.l, r: Math.min(b.r, t.r), t: b.t, b: b.b }; }
    else if (!stacked && !drawnIn && (wide || el.classList.contains('gc-banner')) && (bare || el.classList.contains('gc-banner') || cs.textAlign === 'center')) {
      const t = this.words(el);
      if (!t) return;
      b = { l: t.l, r: t.r, t: Math.max(b.t, t.t), b: Math.min(b.b, Math.max(t.b, t.t + 8)) };
      if (!rank && parseFloat(cs.fontSize) > this.H * 0.1) rank = COUNTDOWN;
      rank ??= CALLOUT;
    } else if (!stacked && !rank && bare && cs.textAlign === 'center') {
      b = this.words(el) ?? b;
      rank = CALLOUT;
    }
    if (b.r <= 0 || b.b <= 0 || b.l >= this.W || b.t >= this.H) return;
    this.push(el, b, group, rank ?? other);
  }
  private solid(el: Element, r: DOMRect, cs: CSSStyleDeclaration): Box {
    const b = this.box(r), f = FADE[el.classList[0]];
    if (f && cs.backgroundImage !== 'none') { b.l += parseFloat(cs.paddingLeft) * f; b.r -= parseFloat(cs.paddingRight) * f; }
    return b;
  }
  private box(r: DOMRect): Box { return { l: r.left - this.ox, t: r.top - this.oy, r: r.right - this.ox, b: r.bottom - this.oy }; }
  private push(el: HTMLElement, b: Box, group: unknown, k: Rank) {
    const h = this.held.get(el);
    if (h && !this.drawn && !h.spot.hide) b = unplaced(b, h.spot);
    this.out.push({ ...k, el, name: nameOf(el), box: b, group });
  }

  private union(el: Element): Box | null {
    let u: Box | null = null;
    for (const c of el.children) {
      const r = c.getBoundingClientRect();
      if (r.width < 1) continue;
      u = join(u, this.solid(c, r, getComputedStyle(c)));
    }
    return u;
  }

  private words(el: Element): Box | null {
    let u: Box | null = null;
    const it = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = it.nextNode(), i = 0; n && i < 24; n = it.nextNode(), i++) {
      if (!n.nodeValue?.trim() || (n.parentElement as HTMLElement | null)?.style.opacity === '0' || (n.parentElement?.parentElement as HTMLElement | null)?.style.opacity === '0') continue;
      this.range.selectNodeContents(n);
      const r = this.range.getBoundingClientRect();
      if (r.width < 1) continue;
      u = join(u, this.box(r));
    }
    return u;
  }
}

const join = (u: Box | null, b: Box): Box => (u ? { l: Math.min(u.l, b.l), t: Math.min(u.t, b.t), r: Math.max(u.r, b.r), b: Math.max(u.b, b.b) } : b);
function faint(e: HTMLElement, cs: CSSStyleDeclaration) {
  if (+cs.opacity >= 0.1) return false;
  return !e.matches('.gc-banner, .gc-radio, .gc-find, .gc-hints, .gc-delta, .td-call, .gcr-call.on, .gcr-split.on');
}
const hold = (el: HTMLElement, f: Keyframe, composite: CompositeOperation) => {
  const a = el.animate([f, f], { duration: 1, fill: 'forwards', composite });
  a.finish();
  return a;
};
function shift(el: HTMLElement, s: Spot, ox: number, oy: number): Animation[] {
  let x = s.x, y = s.y;
  const out: Animation[] = [];
  if (s.k !== undefined && s.k !== 1) {
    const cs = getComputedStyle(el), [cx, cy] = cs.transformOrigin.split(' ').map(parseFloat), r = el.getBoundingClientRect();
    const own = cs.scale !== 'none' ? parseFloat(cs.scale) || 1 : 1;
    const m = cs.transform !== 'none' ? new DOMMatrix(cs.transform) : null, sx = (m?.a ?? 1) * own, sy = (m?.d ?? 1) * own;
    const px = r.left - (m?.e ?? 0) * own + cx * sx, py = r.top - (m?.f ?? 0) * own + cy * sy;
    x += (1 - s.k) * ((s.ax ?? 0) + ox - px); y += (1 - s.k) * ((s.ay ?? 0) + oy - py);
    out.push(hold(el, { scale: String(s.k * own) }, 'replace'));
  }
  out.push(hold(el, { translate: `${x.toFixed(1)}px ${y.toFixed(1)}px` }, 'add'));
  return out;
}
