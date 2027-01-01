import { drawn } from '../../keys-story/words.ts';
import type { Ctx } from '../../../../core/types.ts';
import { COVERED, Standings } from '../../controls/clearance.ts';

const CSS = `
.gcr-results{position:absolute;right:var(--pad,2.6vmin);top:39%;width:15.5em;max-width:44vw;background:var(--bg,rgba(11,15,23,.84));color:#f4f6f9;border-radius:.25em;padding:.7em 0 .6em;box-shadow:inset 0 .2em 0 var(--c);pointer-events:none;font-variant-numeric:tabular-nums;animation:gcr-in .35s .5s ease-out both}
${COVERED}
.gcr-results.own{font:500 14px/1.35 system-ui,sans-serif;box-sizing:border-box}
.gc-open .gcr-results{visibility:hidden}
.gcr-results{transition:opacity .5s,translate .5s}
.gcr-results.leaving{opacity:0;translate:.8em 0}
.gcr-finish{animation:gcr-in .3s ease-out both}
@keyframes gcr-in{from{opacity:0;transform:translateX(.8em)}}
.gcr-results header{display:flex;align-items:baseline;justify-content:space-between;gap:.6em;padding:0 .8em .45em;font:700 1.05em/1.1 var(--display,system-ui);letter-spacing:.08em;text-transform:uppercase;color:#cfd6e0}
.gcr-results h3{margin:0;padding:.1em .6em .45em;font:italic 800 1.9em/1 var(--display,system-ui);text-transform:uppercase;color:var(--c)}
.gcr-results ol{list-style:none;margin:0;padding:0}
.gcr-finish{display:grid;grid-template-columns:1.8em .3em 1fr auto;align-items:center;gap:.55em;padding:.22em .8em;font:600 1.2em/1.25 var(--display,system-ui);color:#d6dce5}
.gcr-finish i{height:1em;border-radius:1px}
.gcr-finish span:last-child{color:#aeb7c4}
.gcr-finish.me{background:rgba(255,255,255,.15);color:#fff;font-weight:700}
.gcr-finish.me span:last-child{color:#fff}
.gcr-results p.gcr-hint{color:#ffd23f}
.gcr-results p{margin:.4em 0 0;padding:.4em .8em 0;border-top:1px solid rgba(255,255,255,.14);color:#d6dce5}
`;

export interface Finish { place: string; name: string; color: string; gap: string; me?: boolean }
export interface Outcome { title: string; aside: string; color: string; rows: Finish[]; foot: string }

const SHOWN = 7.5;
let open: { root: HTMLElement; left: number; room: Standings; hint?: HTMLElement } | undefined;

export function hintRematch(on: boolean) {
  if (!open) return;
  if (on) open.hint ??= add(open.root, 'p', 'Slow down for a rematch', 'gcr-hint');
  if (open.hint) open.hint.hidden = !on;
}

function add(to: HTMLElement, tag: string, text = '', cls = '') {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  to.append(e);
  return e;
}

export function hideResults() { open?.room.drop(); open?.root.remove(); open = undefined; }

export function showResults(ctx: Ctx, o: Outcome) {
  hideResults();
  if (typeof document === 'undefined' || !ctx.ui) return;
  const hud = ctx.ui.querySelector<HTMLElement>('.gc-hud');
  const root = add(hud ?? ctx.ui, 'div', '', hud ? 'gcr-results' : 'gcr-results own');
  root.style.setProperty('--c', o.color);
  add(root, 'style', CSS);
  const h = add(root, 'header');
  add(h, 'span', 'Results'); add(h, 'span', o.aside);
  add(root, 'h3', o.title);
  const list = add(root, 'ol');
  o.rows.forEach((r, i) => {
    const li = add(list, 'li', '', `gcr-finish${r.me ? ' me' : ''}`);
    li.style.animationDelay = `${0.65 + i * 0.08}s`;
    add(li, 'span', r.place); add(li, 'i').style.background = r.color; add(li, 'span', r.name); add(li, 'span', r.gap);
  });
  if (o.foot) add(root, 'p', drawn(o.foot));
  open = { root, left: SHOWN + 0.5, room: new Standings(root) };
}

export function ageResults(dt: number) {
  if (!open) return;
  if ((open.left -= dt) <= 0) hideResults();
  else if (open.left >= 0.5) open.room.tick(dt);
  else if (open.left < 0.5) open.root.classList.add('leaving');
}
