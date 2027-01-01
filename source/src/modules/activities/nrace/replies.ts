import type { V3 } from '../../../core/physics.ts';
import { UP, aim, type Shot } from '../ncam/shots.ts';

const MARK = 'gc-replies', W = `.gc .gc-menu-wrap.${MARK}`, M = `${W} > .gc-menu`;
const BAR = 0.06;
const GUESS = 0.34;
const CROWN = 0.2, CHIN = 0.18;

const CSS = `
${W} { align-items: flex-end; justify-content: center; --bar: max(${BAR * 100}vh / var(--ui, 1), 28px); padding: 0 12px calc(var(--bar) + 12px); background: linear-gradient(0deg, rgba(5, 8, 14, 0.78), rgba(5, 8, 14, 0.5) 22%, transparent 44%); }
${M} { position: relative; width: min(420px, 100%); max-height: 46%; background: none; border: 0; border-radius: 0; box-shadow: none; animation-name: gc-replies-in; }
@keyframes gc-replies-in { from { opacity: 0; translate: 0 8px; } }
${M} > .gc-head { margin: 0 0 6px; padding: 6px 30px; border: 0; background: linear-gradient(90deg, transparent, rgba(6, 9, 16, 0.78) 12%, rgba(6, 9, 16, 0.78) 88%, transparent); }
${M} > .gc-head h2 { font: 500 19px/1.35 var(--sans); letter-spacing: 0; text-transform: none; text-align: center; text-wrap: balance; text-shadow: 0 1px 2px #000, 0 0 8px rgba(0, 0, 0, 0.9); }
${M} > .gc-head h2 b { margin-right: 0.5em; color: var(--gold); font: 700 1.12em/1 var(--display); letter-spacing: 0.08em; text-transform: uppercase; }
${M} > .gc-head .gc-iconbtn { position: absolute; top: 7px; right: 4px; width: 24px; height: 24px; font-size: 12px; color: #dfe5ee; }
${M} > .gc-list { padding: 0; }
${M} .gc-row { min-height: 34px; padding: 6px 14px; background: rgba(8, 12, 20, 0.78); color: #dfe5ee; }
${M} .gc-row + .gc-row { margin-top: 3px; }
${M} .gc-row.sel { background: linear-gradient(90deg, rgba(255, 106, 31, 0.42), rgba(255, 106, 31, 0.12) 70%), rgba(8, 12, 20, 0.88); }
${M} > .gc-foot { position: absolute; left: 0; right: 0; top: calc(100% + 12px); height: var(--bar); align-items: center; justify-content: center; flex-wrap: nowrap; padding: 0; border: 0; background: none; pointer-events: none; }
.gc:has(.${MARK}) .gc-sub { visibility: hidden; }
.gc:has(.${MARK}) > .gc-menu-toasts { top: calc(6vh + 12px); bottom: auto; }
@media (max-height: 560px) {
  ${M} > .gc-head { margin-bottom: 4px; padding-block: 3px; }
  ${M} > .gc-head .gc-iconbtn { top: 2px; }
  ${M} > .gc-head h2 { font-size: 16px; }
  ${M} .gc-row { min-height: 28px; padding: 3px 12px; }
  ${M} .gc-row-label { font-size: 14px; }
}
`;

let styled = false;
let panel: HTMLElement | null = null;
let measured = { panel: null as HTMLElement | null, w: 0, h: 0, cover: GUESS };

export function splitAsk(title: string): [string, string] {
  const m = /^([^:?!.]{1,24}):\s+(.+)$/s.exec(title);
  return m ? [m[1], m[2]] : ['', title];
}

export function dressReplies(title: string) {
  if (typeof document === 'undefined' || !document.querySelectorAll) return;
  queueMicrotask(() => dress(title));
}

function dress(title: string) {
  const menu = [...document.querySelectorAll<HTMLElement>('.gc-menu-wrap > .gc-menu')].find((e) => e.getAttribute('aria-label') === title);
  if (!menu?.parentElement) return;
  if (!styled) { styled = true; document.head.append(Object.assign(document.createElement('style'), { textContent: CSS })); }
  menu.parentElement.classList.add(MARK);
  panel = menu;
  const head = menu.querySelector('.gc-head h2'), [who, what] = splitAsk(head?.textContent ?? '');
  if (head && who) head.replaceChildren(Object.assign(document.createElement('b'), { textContent: who }), ' ', what);
}

export function covered() {
  const wrap = panel?.isConnected ? panel.parentElement : null;
  if (!panel || !wrap) return GUESS;
  if (measured.panel === panel && measured.w === innerWidth && measured.h === innerHeight) return measured.cover;
  const all = wrap.getBoundingClientRect(), box = panel.getBoundingClientRect();
  if (!(all.height > 0 && box.height > 0)) return GUESS;
  measured = { panel, w: innerWidth, h: innerHeight, cover: (all.bottom - box.top) / all.height };
  return measured.cover;
}

export function eyesAt(cover: number, span: number) {
  const k = 2 / Math.max(span, 0.1);
  const top = 1 - 2 * BAR, floor = -1 + 2 * cover;
  const hi = top - 0.08 - CROWN * k, lo = floor + 0.06 + CHIN * k;
  const want = Math.max(UP, floor + (top - floor) * 0.6);
  return hi < lo ? (hi + lo) / 2 : Math.min(hi, Math.max(lo, want));
}

export function clearOfReplies(shot: Shot, from: V3, face: V3, aspect: number, cover = covered()): V3 {
  const d = Math.hypot(face.x - from.x, face.y - from.y, face.z - from.z);
  const y = eyesAt(cover, 2 * d * Math.tan((shot.fov * Math.PI) / 360));
  if (Number.isFinite(shot.across)) return aim(from, face, shot.fov, aspect, (shot.kind === 'aside' ? 0.28 : Math.abs(shot.across)) * Math.sign(shot.across || 1), y);
  const a = shot.at, run = Math.hypot(a.x - from.x, a.z - from.z) || 1e-3, flat = Math.hypot(face.x - from.x, face.z - from.z) || 1e-3;
  const pitch = Math.atan2(face.y - from.y, flat) - Math.atan(y * Math.tan((shot.fov * Math.PI) / 360));
  return { x: a.x, y: from.y + Math.tan(pitch) * run, z: a.z };
}
