import { keymap } from '../../../core/keymap.ts';
import { fightCap, rowKeys } from '../keys-fight/cues.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { project } from '../melee/cue.ts';
import { ownSpot } from '../entry-eyes/spot.ts';
import { fitCard } from '../entry-cues/card.ts';
import { HALF, headsOf, TALL, type Heads } from '../entry-cues/heads.ts';
import type { Box } from '../entry-cues/layer.ts';
import { GUARD_BACK, clamp } from '../melee/rules.ts';
import type { Call, Control, FightRead, Lesson, Opponent, Tone } from './fightread.ts';

const TONES: Record<Tone, string> = { good: '#5fe0a0', gold: 'var(--gold,#f7bb45)', guard: '#7cc4ff', warn: '#ffa24a', bad: 'var(--bad,#ef5a62)' };
const ROWS: Record<Lesson, [Control[], string, string]> = {
  punch: [['attack'], 'Punch', 'Tap three times for a combo'],
  dodge: [['jump'], 'Dodge', 'When a ring appears over them'],
  counter: [['attack'], 'Counter', 'Right after a dodge'],
  block: [['jump'], 'Hold to block', 'Uses stamina'],
  heavy: [['jump', 'attack'], 'Heavy punch', 'Breaks their guard'],
  clinch: [['back', 'jump', 'attack'], 'Shove', 'Throws an off-balance foe'],
  leave: [['back'], 'Hold to back away', 'Or sprint off'],
};
const KEEN: Partial<Record<Lesson, string>> = {
  punch: 'Mashing gets punished',
  dodge: 'As their blow comes in',
  counter: 'After a dodge or a quick block',
  block: 'Block just in time to counter',
  heavy: 'Breaks a raised guard',
};
const EDGE = '0 0 2px #000,0 1px 2px #000,0 -1px 1px rgba(0,0,0,.8),1px 0 2px rgba(0,0,0,.8),-1px 0 2px rgba(0,0,0,.8),0 2px 8px rgba(0,0,0,.6)';
const FACE = 'var(--display,"Arial Narrow",system-ui,sans-serif)';

const CSS = `
.fr{position:absolute;inset:0;overflow:hidden;pointer-events:none;color:var(--fg,#f4f6f9);font-family:var(--sans,system-ui,sans-serif)}
.fr>*{position:absolute;left:0;top:0;width:0;height:0;will-change:transform}
.fr [hidden]{display:none!important}
.fr-mark{--c:#ff6a3d}
.fr-mark.wait{--c:#ffc48a}
.fr-mark.safe,.fr-mark.open{--c:#5fe0a0}
.fr-ring{position:absolute;left:-.85em;top:-2.6em;width:1.7em;height:1.7em;box-sizing:border-box;border:.32em solid var(--c);border-radius:50%;background:rgba(255,106,61,.5);box-shadow:0 0 0 2.5px rgba(0,0,0,.85),inset 0 0 0 2px rgba(0,0,0,.75),0 0 8px rgba(0,0,0,.5)}
.fr-mark.wait .fr-ring{background:rgba(10,12,16,.35)}
.fr-mark.heavy .fr-ring{outline:.14em solid var(--c);outline-offset:.16em}
.fr-mark.safe .fr-ring,.fr-mark.open .fr-ring{background:var(--c)}
.fr-mark.open .fr-ring{border-radius:2px}
.fr-say{position:absolute;left:0;bottom:3.2em;transform:translateX(-50%);display:flex;align-items:center;gap:.45em;padding:.22em .65em .28em;border-radius:4px;overflow:hidden;background:rgba(8,10,14,.9);box-shadow:0 0 0 1px color-mix(in srgb,var(--c) 55%,transparent),0 2px 6px rgba(0,0,0,.5);color:var(--c);white-space:nowrap;font-size:1.08em;font-weight:800;letter-spacing:.05em;text-transform:uppercase}
.fr-say i{position:absolute;left:0;right:0;bottom:0;height:.2em;background:var(--c);transform-origin:0 50%}
.fr-mark.edge .fr-ring{top:-.85em}
.fr-mark.edge .fr-say{bottom:1.6em}
.fr-arrow{position:absolute;left:-1.9em;top:-1.9em;width:3.8em;height:3.8em}
.fr-arrow::before{content:'';position:absolute;right:-.2em;top:calc(50% - .5em);border:.5em solid transparent;border-left:.7em solid var(--c);border-right:0}
.fr-arrow{filter:drop-shadow(0 0 1.5px #000) drop-shadow(0 0 1.5px #000)}
.fr-call{--c:#fff}
.fr-call>div{position:absolute;left:0;top:0;white-space:nowrap;transform-origin:0 50%}
.fr-call.l>div{left:auto;right:0;text-align:right;transform-origin:100% 50%}
.fr-call b{display:block;font:italic 800 1.7em/1.05 ${FACE};letter-spacing:.04em;text-transform:uppercase;color:var(--c);-webkit-text-stroke:.07em rgba(0,0,0,.85);paint-order:stroke fill;text-shadow:${EDGE}}
.fr-call.big b{font-size:2.3em}
.fr-call small{display:inline-block;margin-top:.25em;padding:.15em .55em;border-radius:.2em;background:rgba(8,10,14,.88);font-size:1em;font-weight:600}
.fr-call small:empty{display:none}
.fr-guard{--c:#7cc4ff}
.fr-guard.low{--c:#ffa24a}
.fr-guard.out{--c:var(--bad,#ef5a62)}
.fr-bar{position:absolute;left:-.36em;top:-3em;width:.72em;height:6em;border-radius:.36em;overflow:hidden;background:rgba(8,10,14,.85);box-shadow:0 0 0 1.5px rgba(0,0,0,.85),0 0 0 2.5px rgba(255,255,255,.4),0 1px 5px rgba(0,0,0,.6)}
.fr-bar i{position:absolute;inset:0;transform-origin:50% 100%;background:var(--c)}
.fr-bar i+i{background:repeating-linear-gradient(135deg,rgba(255,255,255,.85) 0 2px,rgba(255,255,255,.25) 2px 4px)}
.fr-bar u{position:absolute;left:0;right:0;height:2px;background:#fff}
.fr-guard em{position:absolute;top:3.4em;left:0;transform:translateX(-50%);white-space:nowrap;font:700 1.1em/1 ${FACE};font-style:normal;letter-spacing:.06em;text-transform:uppercase;color:var(--c);text-shadow:${EDGE}}
.fr-card{display:none;grid-template-columns:auto auto;gap:.3em .6em;align-items:center;padding:.55em .8em .6em;font-size:.92em;border-radius:.25em;background:var(--bg,rgba(11,15,23,.82));border-right:.28em solid var(--accent,#ff5f1f);pointer-events:none;color:var(--fg,#f4f6f9)}
.fr-card>h4{grid-column:1/-1;margin:0 0 .2em;font:700 1.2em/1.1 ${FACE};letter-spacing:.08em;text-transform:uppercase;color:var(--accent,#ff5f1f)}
.fr-row{display:contents}
.fr-keys{display:flex;justify-content:flex-end;align-items:center;gap:.25em;font-weight:700}
.fr-what{font-weight:600;line-height:1.2;white-space:nowrap}
.fr-what small{margin-left:.6em;font-weight:500;font-size:.9em;color:#cfd6df}
.gc-br:has(>.fr-card.on)>:is([data-skate=keys],.gc-find){display:none!important}
.fr-row.done .fr-keys,.fr-row.done .fr-what{opacity:.5}
.fr-row.done .fr-what::after{content:'✓';margin-left:.4em;color:var(--good,#5fc98a)}
.fr-row.next .fr-what{color:var(--gold,#f7bb45)}
.fr-row.next .fr-keys{filter:drop-shadow(0 0 .35em var(--gold,#f7bb45))}
`;

const el = (cls: string, to?: Element | null, tag = 'div') => { const e = document.createElement(tag); if (cls) e.className = cls; to?.append(e); return e; };
const vis = (e: HTMLElement | SVGElement, on: boolean) => { if (e.hasAttribute('hidden') === on) e.toggleAttribute('hidden', !on); };
const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
const move = (e: HTMLElement, x: number, y: number) => { e.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`; };

export class FightView {
  private ctx: Ctx;
  private me: V3;
  private home: HTMLElement | null = null;
  private root!: HTMLElement; private mark!: HTMLElement; private ring!: HTMLElement;
  private drain!: HTMLElement; private arrow!: HTMLElement; private say!: HTMLElement; private words!: HTMLElement;
  private call!: HTMLElement; private inner!: HTMLElement; private head!: HTMLElement; private note!: HTMLElement;
  private guard!: HTMLElement; private fill!: HTMLElement; private cost!: HTMLElement; private tick!: HTMLElement; private label!: HTMLElement;
  private card!: HTMLElement; private rows = new Map<Lesson, HTMLElement>();
  private style: HTMLElement | null = null;
  private at = { x: 0, y: 0 };
  private next!: HTMLElement; private nextRing!: HTMLElement;
  private w = 0; private h = 0; private em = 14; private size = 0;
  private side = 1; private keys = ''; private mode = ''; private shown: Call | null = null; private cardKey = '';
  private callW = 0; private callSide = 1;
  private heads!: Heads; private callH = 0; private sayW = 0; private calls = 0; private box: Box = { x: 0, y: 0, w: 0, h: 0 };

  constructor(ctx: Ctx, me: V3) { this.ctx = ctx; this.me = me; }

  private build() {
    const ui = this.ctx.ui;
    this.root?.remove(); this.card?.remove(); this.style?.remove();
    this.home = ui.querySelector<HTMLElement>('.gc-hud') ?? ui;
    this.style = el('', ui, 'style'); this.style.textContent = CSS;
    this.root = el('fr'); this.root.dataset.fight = 'view';
    this.heads = headsOf(this.ctx)!;
    this.heads.L.root.append(this.root);
    this.next = el('fr-mark wait', this.root); this.next.dataset.fight = 'next'; this.nextRing = el('fr-ring', this.next, 'i'); vis(this.next, false);
    this.mark = el('fr-mark', this.root); this.mark.dataset.fight = 'mark'; this.mark.dataset.melee = 'signal';
    this.arrow = el('fr-arrow', this.mark);
    this.ring = el('fr-ring', this.mark, 'i');
    this.say = el('fr-say', this.mark); this.words = el('', null, 'span'); this.drain = el('', null, 'i');
    this.guard = el('fr-guard', this.root); this.guard.dataset.fight = 'guard';
    const bar = el('fr-bar', this.guard);
    this.fill = el('', bar, 'i'); this.cost = el('', bar, 'i'); this.tick = el('', bar, 'u'); this.tick.style.bottom = `${GUARD_BACK}%`;
    this.label = el('', this.guard, 'em');
    this.call = el('fr-call', this.root); this.call.dataset.fight = 'call';
    this.inner = el('', this.call); this.head = el('', this.inner, 'b'); this.note = el('', this.inner, 'small');
    for (const e of [this.next, this.mark, this.guard, this.call]) vis(e, false);
    this.card = el('fr-card'); this.card.dataset.fight = 'card';
    const corner = this.home.querySelector<HTMLElement>('.gc-br');
    if (corner) corner.prepend(this.card);
    else { this.card.style.position = 'absolute'; this.card.style.right = this.card.style.bottom = '16px'; this.home.append(this.card); }
    this.keys = this.mode = this.cardKey = ''; this.shown = null; this.w = 0;
  }

  hide() {
    if (!this.root) return;
    for (const e of [this.mark, this.next, this.guard, this.call]) vis(e, false);
    this.card.style.display = 'none'; this.card.classList.remove('on'); this.shown = null; this.mode = '';
  }

  private cap(c: Control | 'heavy') {
    const pad = !!this.ctx.input.usingPad, k = el(pad ? 'gc-pad' : '', null, 'kbd'), name = fightCap(c, pad);
    k.textContent = name;
    if (pad) k.dataset.b = name;
    return k;
  }

  private screen(p: V3, lift: number) {
    const cam = this.ctx.camera, v = cam.matrixWorldInverse.elements;
    const s = project(v, cam.projectionMatrix.elements, p.x, p.y + lift, p.z, this.at);
    if (s) return { x: (s.x * 0.5 + 0.5) * this.w, y: (0.5 - s.y * 0.5) * this.h, off: Math.abs(s.x) > 0.96 || Math.abs(s.y) > 0.96, a: Math.atan2(-s.y * this.h, s.x * this.w) };
    const cx = v[0] * p.x + v[4] * (p.y + lift) + v[8] * p.z + v[12];
    return { x: this.w / 2, y: this.h, off: true, a: cx >= 0 ? Math.PI * 0.3 : Math.PI * 0.7 };
  }

  draw(r: FightRead, dt: number) {
    if (!this.root?.isConnected) this.build();
    const L = this.heads.L;
    L.refresh(dt);
    this.w = L.w; this.h = L.h; this.em = L.em;
    if (!this.w) return;
    this.ctx.camera.updateMatrixWorld();
    const keys = `${this.ctx.input.usingPad ? 1 : 0}:${keymap.version}`;
    if (keys !== this.keys) { this.keys = keys; this.mode = this.cardKey = ''; }

    const mine = this.screen(this.me, 1.2), who: Opponent | null = r.threat?.who ?? r.opening?.who ?? r.facing;
    const theirs = who ? this.screen(who.position, 1.2) : mine;
    if (!theirs.off && Math.abs(theirs.x - mine.x) > this.em * 2) this.side = theirs.x > mine.x ? 1 : -1;
    const gap = clamp(Math.abs(this.screen(this.me, 1.8).y - this.screen(this.me, 0).y) * 0.3, this.em * 3.2, this.em * 6);

    this.drawMark(r);
    this.heads.settle();
    this.drawNext(r);
    this.drawGuard(r, ownSpot(this.ctx, mine, this.w, this.h), gap);
    this.drawCall(r, mine, theirs, gap);
    this.drawCard(r);
    if ((this.size -= dt) <= 0 && r.card > 0) { this.size = 0.25; fitCard(this.card, this.home!, this.heads.L); }
  }

  private clear(key: string, e: HTMLElement, x: number, y: number, l: number, t: number, w: number, h: number) {
    const b = this.box, L = this.heads.L;
    b.x = x + l; b.y = y + t; b.w = w; b.h = h;
    L.place(key, b); L.claim(b);
    move(e, b.x - l, b.y - t);
  }

  private drawNext(r: FightRead) {
    const n = r.after, s = n && this.screen(n.who.position, 1.86 * (n.who.size || 1));
    vis(this.next, !!s && !s.off);
    if (!n || !s || s.off) return;
    this.heads.put(n.who.position, 'next', s, 1.6, 3.3);
    move(this.next, s.x, s.y);
    this.next.style.opacity = '0.85';
    this.nextRing.style.transform = `scale(${(1.9 - 1.1 * n.close).toFixed(2)})`;
  }

  private drawMark(r: FightRead) {
    const t = r.threat, o = r.opening, who = t?.who ?? o?.who;
    vis(this.mark, !!who);
    if (!who) { this.mode = ''; return; }
    const s = this.screen(who.position, 1.86 * (who.size || 1)), em = this.em;
    let x = s.x, y = s.y;
    if (s.off) {
      const cx = Math.cos(s.a), cy = Math.sin(s.a), k = Math.min((this.w / 2 - em * 5) / Math.max(1e-3, Math.abs(cx)), (this.h / 2 - em * 5) / Math.max(1e-3, Math.abs(cy)));
      x = this.w / 2 + cx * k; y = clamp(this.h / 2 + cy * k, this.h * 0.3, this.h * 0.58);
      this.arrow.style.transform = `rotate(${s.a.toFixed(2)}rad)`;
    }
    const learn = r.coach.learning || r.card > 0, blocking = r.guard.up && !r.guard.breaks;
    const mode = t ? (t.safe ? 'safe' : t.now ? 'now' : t.shut ? 'shut' : 'wait') : 'open';
    const key = `${mode}|${t?.heavy}|${t?.hold}|${s.off}|${learn}|${blocking}`;
    if (key !== this.mode) {
      this.mode = key;
      this.mark.className = `fr-mark ${mode}${t?.heavy ? ' heavy' : ''}${s.off ? ' edge' : ''}`;
      this.mark.dataset.mode = mode;
      vis(this.arrow, s.off);
      let words = '', ctl: Control | null = null;
      if (!t) { if (learn) { words = 'Counter'; ctl = 'attack'; } }
      else if (t.safe) words = '';
      else if (blocking) { if (learn) words = 'Block'; }
      else if (t.shut) { if (learn) words = t.heavy ? 'Heavy' : ''; }
      else if (!t.now) words = learn && t.hold !== false ? 'Wait…' : '';
      else if (learn) { words = 'Dodge'; ctl = 'jump'; }
      else if (t.heavy) words = 'Heavy';
      put(this.words, words);
      this.say.replaceChildren(...(ctl ? [this.cap(ctl)] : []), this.words, ...(t ? [] : [this.drain]));
      vis(this.say, !!words);
      this.sayW = words ? this.say.offsetWidth : 0;
    }
    const half = this.sayW / 2 + em * 0.2;
    if (s.off) { const up = this.sayW ? em * 3.8 : em * 2.4, hw = Math.max(half, em * 2.4); this.clear('edge', this.mark, x, y, -hw, -up, hw * 2, up + em * 2.4); }
    else { s.x = x; s.y = y; this.heads.put(who.position, 'mark', s, Math.max(HALF, half / em), TALL); move(this.mark, s.x, s.y); }
    if (t) {
      const k = t.safe ? 1 : (1.9 - 1.1 * t.close) * (t.heavy ? 1.2 : 1);
      this.ring.style.transform = `scale(${k.toFixed(2)})`;
    } else if (o) {
      this.ring.style.transform = `rotate(45deg) scale(${(0.5 + 0.4 * o.share + clamp((o.share - 0.9) * 3, 0, 0.3)).toFixed(2)})`;
      this.drain.style.transform = `scaleX(${o.share.toFixed(3)})`;
    }
  }

  private drawGuard(r: FightRead, mine: { x: number; y: number; off: boolean }, gap: number) {
    const G = r.guard, on = G.alpha > 0 && !mine.off;
    vis(this.guard, on);
    if (!on) return;
    const em = this.em;
    this.clear('guard', this.guard, clamp(mine.x - this.side * gap, em * 4, this.w - em * 4), mine.y, -em * 2.6, -em * 3.2, em * 5.2, em * 7.9);
    this.guard.style.opacity = G.alpha.toFixed(2);
    const cls = `fr-guard${G.spent || G.breaks ? ' out' : G.share < 0.4 ? ' low' : ''}`;
    if (this.guard.className !== cls) this.guard.className = cls;
    this.fill.style.transform = `scaleY(${G.share.toFixed(3)})`;
    const c = Math.min(G.cost, G.share);
    vis(this.cost, c > 0);
    if (c > 0) this.cost.style.transform = `translateY(${(-(G.share - c) * 100).toFixed(1)}%) scaleY(${c.toFixed(3)})`;
    vis(this.tick, G.spent);
    put(this.label, G.spent ? 'Winded' : G.breaks ? 'Will break' : 'Guard');
  }

  private drawCall(r: FightRead, mine: { x: number; y: number; off: boolean }, theirs: { x: number; y: number; off: boolean }, gap: number) {
    const c = r.call;
    vis(this.call, !!c);
    if (!c) { this.shown = null; return; }
    if (c !== this.shown) {
      this.shown = c;
      this.callSide = c.mine ? -this.side : this.side;
      this.call.className = `fr-call${c.big ? ' big' : ''}${this.callSide < 0 ? ' l' : ''}`;
      this.call.style.setProperty('--c', TONES[c.tone]);
      put(this.head, c.text); put(this.note, c.note);
      this.callW = this.inner.offsetWidth; this.callH = this.inner.offsetHeight; this.calls++;
    }
    const base = c.mine ? mine : theirs.off ? this.screen(c.at, 1.2) : theirs, em = this.em;
    const busy = c.mine && r.guard.alpha > 0;
    let x = (base.off ? this.w / 2 : base.x) + this.callSide * (gap * (c.mine ? 1 : 1.35));
    const y = clamp((base.off ? this.h / 2 : base.y) + em * (busy ? -7.5 : -2.5) - c.age * em * 0.6, em * 6, this.h - em * 9);
    x = this.callSide > 0 ? clamp(x, em, Math.max(em, this.w - this.callW - em)) : clamp(x, Math.min(this.w - em, this.callW + em), this.w - em);
    this.clear(`call${this.calls % 2}`, this.call, x, y, this.callSide > 0 ? 0 : -this.callW, 0, this.callW, this.callH);
    const pop = clamp(1 - c.age / 0.14, 0, 1);
    this.inner.style.transform = `scale(${(1 + pop * (c.big ? 0.45 : 0.25)).toFixed(3)})`;
    this.call.style.opacity = clamp((c.life - c.age) / 0.3, 0, 1).toFixed(2);
  }

  private drawCard(r: FightRead) {
    const on = r.card > 0;
    if (!on) { if (this.card.style.display !== 'none') { this.card.style.display = 'none'; this.card.classList.remove('on'); } return; }
    if (!this.card.classList.contains('on')) { this.card.style.display = 'grid'; this.card.classList.add('on'); }
    this.card.style.opacity = r.card.toFixed(2);
    const K = r.coach, keen = r.keen, key = `${K.save()}|${keen}`;
    if (key !== this.cardKey) {
      this.cardKey = key;
      const title = el('', null, 'h4'); title.textContent = K.card ? 'Fist fight' : 'Fight moves';
      this.card.replaceChildren(title); this.rows.clear();
      for (const l of K.rows) {
        if (l === 'clinch' && !keen) continue;
        const [ks, name, note] = l === 'leave' && !r.backsOff ? [['sprint'], 'Break away', 'Sprint off'] as [Control[], string, string] : ROWS[l], row = el('fr-row', this.card), caps = el('fr-keys', row), what = el('fr-what', row);
        rowKeys(ks, !!this.ctx.input.usingPad).forEach((k, i) => { if (i) caps.append('+'); caps.append(this.cap(k)); });
        what.append(name); el('', what, 'small').textContent = (keen && KEEN[l]) || note;
        this.rows.set(l, row);
      }
    }
    for (const [l, row] of this.rows) {
      const cls = `fr-row${r.next === l ? ' next' : K.knows(l) ? ' done' : ''}`;
      if (row.className !== cls) row.className = cls;
    }
  }
}
