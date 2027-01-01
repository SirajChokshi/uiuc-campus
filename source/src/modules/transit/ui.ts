import { keyLabel } from '../../core/keymap.ts';
import { TITLE } from '../../core/title.ts';
import { guideOf } from './ntransit/guide.ts';
import { boardOf, closeBoard, openBoard, rideCaps, rideStamp } from './keys-drive/board.ts';
import type { TransitRoute } from '../../core/data.ts';
import type { Ctx } from '../../core/types.ts';
import { normColor, textOn } from './network.ts';
import { CarriedStick } from './ninput/stick.ts';

function bright(r: TransitRoute) {
  let h = normColor(r.color, '#5b6cff').slice(1);
  if (h.length === 3) h = [...h].map((x) => x + x).join('');
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)), l = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255, k = l < 0.45 ? (0.45 - l) / (1 - l) : 0;
  return `rgb(${c.map((v) => Math.round(v + (255 - v) * k)).join(',')})`;
}

const CSS = `
.tr-root{position:absolute;inset:0;pointer-events:none;font:14px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;color:#f1f3f6;z-index:5}
.tr-root *{box-sizing:border-box}
.tr-badge{display:inline-grid;place-items:center;min-width:34px;height:24px;padding:0 6px;border-radius:6px;font-weight:800;font-size:13px;box-shadow:inset 0 0 0 1px #ffffff40;flex:none}
.tr-panel{position:absolute;right:max(16px,3vw);top:50%;transform:translateY(-50%);width:min(380px,92vw);max-height:min(560px,74vh);display:flex;flex-direction:column;background:rgba(16,20,28,.96);border:1px solid #ffffff1a;border-radius:8px;box-shadow:0 12px 40px #0008;overflow:hidden;pointer-events:auto}
.tr-head{padding:12px 14px;border-bottom:1px solid #ffffff1a;display:flex;gap:10px;align-items:center}
.tr-title{font-weight:700;font-size:16px}
.tr-sub{color:#a9b1bf;font-size:12px}
.tr-list{overflow-y:auto;padding:6px;flex:1;min-height:0}
.tr-row{display:flex;align-items:center;gap:10px;width:100%;padding:8px;border:0;border-radius:8px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.tr-row.sel{background:#ffffff1c;box-shadow:inset 3px 0 0 #f5b43a}
.tr-row[disabled]{opacity:.45;cursor:default}
.tr-main{flex:1;min-width:0}
.tr-main>div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tr-eta{font-weight:700;font-variant-numeric:tabular-nums;color:#f5b43a;white-space:nowrap}
.tr-foot{padding:8px 14px;border-top:1px solid #ffffff1a;color:#a9b1bf;font-size:12px;display:flex;flex-wrap:wrap;gap:4px 12px}
.tr-credit{width:100%;font-size:10px;color:#7d8696}
.tr-key{display:inline-block;min-width:18px;padding:0 5px;margin-right:4px;border-radius:4px;background:#eef1f5;color:#11151c;font-weight:700;font-size:11px;text-align:center;line-height:18px}
.tr-ride{position:absolute;inset:14px 0 0;display:flex;flex-direction:column;align-items:center;gap:6px}
.tr-ride>.tr-card:first-child{width:min(400px,62vw)}
.tr-ride>.tr-hints{max-width:min(400px,62vw)}
.tr-card{background:rgba(14,18,25,.82);border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:10px 13px;box-shadow:0 6px 22px #0005;animation:tr-in .35s ease-out}
@keyframes tr-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
.tr-line{display:flex;gap:10px;align-items:center}
.tr-title.tr-flip{animation:tr-flip .5s ease-out}
@keyframes tr-flip{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
.tr-req{color:#ff6a5f;font-weight:800;letter-spacing:.06em;font-size:11px}
.tr-track{position:relative;height:10px;margin:8px 5px 2px}
.tr-track:before{content:"";position:absolute;left:0;right:0;top:3.5px;height:3px;border-radius:2px;background:#ffffff24}
.tr-track i{position:absolute;left:0;top:3.5px;height:3px;border-radius:2px}
.tr-track b{position:absolute;top:1px;width:8px;height:8px;margin-left:-4px;border-radius:50%;background:#0e1219;border:2px solid #c9d0da}
.tr-track u{position:absolute;top:0;width:10px;height:10px;margin-left:-5px;border-radius:50%;background:#fff;box-shadow:0 0 0 3px #ffffff30}
.tr-then{display:flex;justify-content:space-between;gap:10px;color:#a9b1bf;font-size:12px;margin-top:4px}
.tr-then span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tr-then span+span{flex:none;color:#f5b43a}
.tr-hints{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 14px;align-self:center;padding:3px 10px;border-radius:12px;background:rgba(14,18,25,.62);font-size:12px;transition:opacity .6s}
.tr-hints.quiet{opacity:.55}
.tr-sight{position:absolute;right:clamp(10px,2vmin,24px);bottom:calc(clamp(10px,2vmin,24px) + 3.5em);width:min(280px,26vw);font-size:12.5px;color:#d5dae2}
.tr-sight b{display:block;font-size:13px;margin-bottom:2px;color:#fff}
.tr-cap{position:fixed;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;z-index:30;animation:tr-in .3s ease-out}
.tr-cap .tr-title{font-size:24px}
.tr-cap .tr-badge{height:32px;min-width:46px;font-size:17px}
.tr-wait{position:absolute;top:14px;left:50%;transform:translateX(-50%);width:min(340px,60vw);display:none;flex-direction:column;gap:4px}
.tr-wait .tr-line{gap:8px;font-size:13px}
.tr-wait .tr-badge{height:20px;min-width:30px;font-size:12px}
.tr-list.route .tr-row{position:relative}
.tr-list.route .tr-row:before{content:"";position:absolute;left:16px;top:0;bottom:0;width:2px;background:#ffffff30}
.tr-list.route .tr-dot{position:relative;background-clip:padding-box}
.tr-dot{width:10px;height:10px;border-radius:50%;box-shadow:0 0 0 2px #10141c;margin:0 4px;flex:none}
.tr-empty{padding:16px 10px;color:#a9b1bf}
`;

export interface Row { key: string; route?: TransitRoute; dot?: string; title: string; detail?: string; right?: string; disabled?: boolean; run: () => void; alt?: () => void }
export interface Menu { title: string; subtitle?: string; route?: TransitRoute; rows: () => Row[]; hint: [string, string][]; credit?: boolean;   focus?: string;   chain?: boolean }

const secs = (s: number) => Math.ceil(s / 5) * 5;
export const fmtEta = (s: number) => (s < 5 ? 'Now' : secs(s) < 60 ? `${secs(s)} s` : `${Math.max(1, Math.round(s / 60))} min`);

function el(tag: string, cls = '', text?: string, parent?: HTMLElement) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.append(e);
  return e;
}
function badge(r: TransitRoute, parent: HTMLElement) {
  const b = el('span', 'tr-badge', r.shortName || r.name.slice(0, 2), parent);
  b.style.background = normColor(r.color, '#34409a'); b.style.color = textOn(r);
  return b;
}
function keys(parent: HTMLElement, list: [string, string][], named = false) {
  for (const [k, t] of list) { const s = el('span', '', undefined, parent); el('span', 'tr-key', named ? k : keyLabel(k), s); s.append(t); }
}

export interface RideView {
  route: TransitRoute; label: string; stop: string; eta: string; requested: boolean; progress: number;
  ticks: number[];
  then: string; status: string;
  hints: [string, string][]; quiet: boolean;
}
export interface Sight { side: string; name: string; text: string }
export interface WaitRow { route: TransitRoute; text: string; eta: string }

export class TransitUI {
  private ctx: Ctx;
  private root: HTMLElement;
  private panel: HTMLElement | null = null;
  private list: HTMLElement | null = null;
  private menu: Menu | null = null;
  private rows: Row[] = [];
  private sel = 0;
  private sig = '';
  private follow = false;
  private relock = false;
  private openedAt = 0;
  private refresh = 0;
  private ride: HTMLElement;
  private rideSig = '';
  private card: HTMLElement;
  private hints: HTMLElement;
  private sight: HTMLElement;
  private cap: HTMLElement;
  private wait: HTMLElement;
  private bar: HTMLElement | null = null;
  private dot: HTMLElement | null = null;
  private shownStop = '';
  private carried = new CarriedStick();
  private sigs = { hints: '', sight: '', wait: '' };

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    el('style', '', CSS, document.head);
    this.root = el('div', 'tr-root', undefined, ctx.ui);
    this.ride = el('div', 'tr-ride', undefined, this.root); this.ride.style.display = 'none';
    this.card = el('div', 'tr-card', undefined, this.ride);
    this.hints = el('div', 'tr-hints', undefined, this.ride);
    this.sight = el('div', 'tr-card tr-sight', undefined, this.ride); this.sight.style.display = 'none';
    this.wait = el('div', 'tr-card tr-wait', undefined, this.root);
    this.cap = el('div', 'tr-cap', undefined, this.root);
  }

  get open() { return !!this.menu; }

  show(m: Menu) {
    this.close();
    this.menu = m; this.sel = 0;
    if (m.focus) this.sel = Math.max(0, m.rows().findIndex((r) => r.key === m.focus)); this.sig = ''; this.openedAt = this.ctx.time; this.refresh = 0;
    this.relock = this.ctx.input.locked;
    this.carried.open(this.ctx.input);
    this.ctx.input.blocked = true; this.ctx.input.unlock();
    this.panel = el('div', 'tr-panel', undefined, this.root);
    const h = el('div', 'tr-head', undefined, this.panel);
    if (m.route) badge(m.route, h);
    const t = el('div', 'tr-main', undefined, h);
    el('div', 'tr-title', m.title, t);
    if (m.subtitle) el('div', 'tr-sub', m.subtitle, t);
    this.list = el('div', m.chain ? 'tr-list route' : 'tr-list', undefined, this.panel);
    const f = el('div', 'tr-foot', undefined, this.panel);
    keys(f, m.hint);
    if (m.credit) el('div', 'tr-credit', `Data provided by MTD. ${TITLE} not affiliated with MTD`, f);
    this.render();
    this.list?.children[this.sel]?.scrollIntoView({ block: 'nearest' });
    openBoard(this, this.ctx.input, this.carried, this.panel, m.hint);
  }

  close() {
    if (!this.menu) return;
    this.menu = null; this.panel?.remove(); this.panel = this.list = null;
    closeBoard(this);
    this.ctx.input.blocked = false;
    if (this.relock && !this.ctx.state.paused) this.ctx.input.lock();
  }

  private render() {
    if (!this.menu || !this.list) return;
    const keep = this.rows[this.sel]?.key;
    const rows = this.menu.rows();
    const sig = rows.map((r) => `${r.key}|${r.title}|${r.detail}|${r.right}|${r.disabled}`).join(';') + `#${this.sel}`;
    if (this.sig && keep && this.follow) { const i = rows.findIndex((r) => r.key === keep); if (i >= 0) this.sel = i; }
    this.follow = false;
    this.rows = rows;
    this.sel = Math.max(0, Math.min(this.sel, rows.length - 1));
    if (sig === this.sig) return;
    this.sig = sig;
    this.list.replaceChildren();
    if (!rows.length) el('div', 'tr-empty', 'No buses are serving this stop right now.', this.list);
    rows.forEach((r, i) => {
      const b = el('button', `tr-row${i === this.sel ? ' sel' : ''}`, undefined, this.list!) as HTMLButtonElement;
      b.disabled = !!r.disabled; b.tabIndex = -1;
      if (r.route) badge(r.route, b);
      if (r.dot) el('span', 'tr-dot', undefined, b).style.background = r.dot;
      const m = el('div', 'tr-main', undefined, b);
      el('div', '', r.title, m);
      if (r.detail) el('div', 'tr-sub', r.detail, m);
      if (r.right) el('span', 'tr-eta', r.right, b);
      b.onclick = () => { this.sel = i; this.pick(false); };
      b.oncontextmenu = (e) => { e.preventDefault(); this.sel = i; this.pick(true); };
    });
  }
  private pick(alt: boolean) {
    const r = this.rows[this.sel];
    if (!r || r.disabled) return;
    const f = alt ? r.alt : r.run;
    if (!f) return;
    this.ctx.services.audio?.play('click', { volume: 0.5 });
    f();
    this.sig = ''; this.render();
  }

  update(dt: number) {
    this.root.style.visibility = this.ctx.state.paused ? 'hidden' : '';
    if (!this.menu) return;
    const live = boardOf(this, this.ctx.input);
    if (live) {
      const move = (n: number) => { if (this.rows.length) { this.sel = (this.sel + n + this.rows.length) % this.rows.length; this.render(); this.list?.children[this.sel]?.scrollIntoView({ block: 'nearest' }); } };
      if (!live.step(dt, this.ctx.time > this.openedAt, { close: () => this.close(), move, pick: (alt) => this.pick(alt) }) && (this.refresh -= dt) <= 0) { this.refresh = 0.5; this.follow = true; this.render(); }
      return;
    }
    const i = this.ctx.input, k = (...c: string[]) => c.some((x) => this.carried.pressed(i, x));
    if (this.ctx.time > this.openedAt) {
      if (k('Escape', 'Backspace')) { this.close(); return; }
      const mv = (k('KeyS', 'ArrowDown') ? 1 : 0) - (k('KeyW', 'ArrowUp') ? 1 : 0);
      if (mv && this.rows.length) {
        this.sel = (this.sel + mv + this.rows.length) % this.rows.length;
        this.render();
        this.list?.children[this.sel]?.scrollIntoView({ block: 'nearest' });
      }
      if (k('Enter', 'NumpadEnter', 'KeyE', 'Space')) { this.pick(false); return; }
      if (k('KeyF')) { this.pick(true); return; }
    }
    this.refresh -= dt;
    if (this.refresh <= 0) { this.refresh = 0.5; this.follow = true; this.render(); }
  }

  setRide(v: RideView | null) {
    if (!v) { if (this.rideSig) { this.ride.style.display = 'none'; this.rideSig = this.shownStop = ''; } return; }
    const sig = [v.route.id, v.label, v.stop, v.eta, v.requested, v.then, v.status, v.ticks.length].join('|');
    const col = bright(v.route);
    if (sig !== this.rideSig) {
      this.rideSig = sig;
      const r = this.card; r.replaceChildren(); this.ride.style.display = '';
      const line = el('div', 'tr-line', undefined, r);
      badge(v.route, line);
      const m = el('div', 'tr-main', undefined, line);
      el('div', v.requested ? 'tr-req' : 'tr-sub', v.label, m);
      el('div', v.stop !== this.shownStop ? 'tr-title tr-flip' : 'tr-title', v.stop, m);
      this.shownStop = v.stop;
      el('span', 'tr-eta', v.eta, line);
      const track = el('div', 'tr-track', undefined, r);
      this.bar = el('i', '', undefined, track);
      this.bar.style.background = col;
      for (const t of v.ticks) el('b', '', undefined, track).style.left = `${(t * 100).toFixed(1)}%`;
      const end = el('b', '', undefined, track); end.style.left = '100%'; end.style.borderColor = v.requested ? '#ff6a5f' : col;
      this.dot = el('u', '', undefined, track);
      const then = el('div', 'tr-then', undefined, r);
      el('span', '', v.then, then);
      if (v.status) el('span', '', v.status, then);
    }
    const I = this.ctx.input, hs = v.hints.join('|') + (I.controls ? rideStamp(I.usingPad) : '');
    if (hs !== this.sigs.hints) { this.sigs.hints = hs; this.hints.replaceChildren(); if (I.controls) keys(this.hints, rideCaps(v.hints, I.usingPad), true); else keys(this.hints, v.hints); this.hints.style.display = v.hints.length ? '' : 'none'; }
    this.hints.classList.toggle('quiet', v.quiet);
    const at = `${(Math.min(1, Math.max(0, v.progress)) * 100).toFixed(1)}%`;
    if (this.bar) this.bar.style.width = at;
    if (this.dot) this.dot.style.left = at;
  }

  setSight(s: Sight | null) {
    const sig = s ? s.name : '';
    if (sig === this.sigs.sight) return;
    this.sigs.sight = sig;
    this.sight.replaceChildren(); this.sight.style.display = s ? '' : 'none';
    if (s) { el('b', '', `${s.side}: ${s.name}`, this.sight); this.sight.append(s.text); }
  }

  setWait(title: string, rows: WaitRow[]) {
    rows = guideOf(this)?.rows(rows) ?? rows;
    const sig = rows.length ? title + rows.map((r) => r.route.id + r.text + r.eta).join('|') : '';
    if (sig === this.sigs.wait) return;
    this.sigs.wait = sig;
    this.wait.replaceChildren(); this.wait.style.display = rows.length ? 'flex' : 'none';
    if (!rows.length) return;
    el('div', 'tr-sub', title, this.wait);
    for (const r of rows) {
      const l = el('div', 'tr-line', undefined, this.wait);
      badge(r.route, l);
      el('div', '', r.text, el('div', 'tr-main', undefined, l));
      el('span', 'tr-eta', r.eta, l);
    }
  }

  setCaption(route: TransitRoute | null, title = '', sub = '') {
    this.cap.replaceChildren(); this.cap.style.display = route ? 'flex' : 'none';
    if (!route) return;
    badge(route, this.cap);
    el('div', 'tr-title', title, this.cap);
    if (sub) el('div', 'tr-sub', sub, this.cap);
  }
}
