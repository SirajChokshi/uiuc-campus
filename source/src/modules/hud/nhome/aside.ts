
import type { NoticeQueue } from '../notices.ts';

export interface Box { left: number; top: number; right: number; bottom: number }
export interface Room {
  em: number; pad: number;
  width: number; height: number;
  panel: Box;
  goals: Box | null;
}
export interface Spot { right: number; top: number; width: number }

const WIDE = 23, NARROW = 13, TALL = 8;

export function spotBeside({ em, pad, width, height, panel, goals }: Room): Spot | null {
  const gap = em, edge = panel.left - gap, room = Math.min(WIDE * em, edge - pad);
  if (room < NARROW * em) return null;
  let top = Math.max(pad, panel.top);
  if (goals && goals.right > edge - room && goals.bottom + gap > top) {
    const between = edge - goals.right - gap;
    if (between >= NARROW * em) return { right: width - edge, top, width: between };
    top = goals.bottom + gap;
    if (top + TALL * em > height) return null;
  }
  return { right: width - edge, top, width: room };
}

const EVERY = 0.25;

export class Aside<T> {
  private hud: HTMLElement;
  private stack: HTMLElement;
  private corner: HTMLElement;
  private play: NoticeQueue<T>;
  private over: NoticeQueue<T>;
  private fresh = false;
  private on = false;
  private wait = 0;

  constructor(hud: HTMLElement, stack: HTMLElement, play: NoticeQueue<T>, over: NoticeQueue<T>) {
    this.hud = hud; this.stack = stack; this.corner = stack.parentElement!; this.play = play; this.over = over;
  }

  note() { this.fresh = true; }

  tick(dt: number) {
    if (!this.fresh && !this.on) return;
    const fresh = this.fresh;
    this.fresh = false;
    const root = this.hud.parentElement;
    if (!root?.classList.contains('gc-phone-open')) { if (this.on) this.home(); return; }
    if (!this.on && !this.play.shown.length && !this.play.waiting.length) return;
    if (this.on && !fresh && (this.wait -= dt) > 0) return;
    this.wait = EVERY;
    const wrap = root.querySelector<HTMLElement>(':scope > .gc-screens > :not([hidden])'), panel = wrap?.firstElementChild as HTMLElement | null | undefined;
    if (!wrap || !panel || this.hud.hidden) return;
    const at = this.measure(wrap, panel);
    if (!at) {
      this.home();
      for (const n of [...this.play.shown, ...this.play.waiting]) this.over.push(n.key, Math.max(1.5, n.life - n.age));
      this.play.clear();
      return;
    }
    const C = this.corner.getBoundingClientRect(), H = this.hud.getBoundingClientRect(), s = this.stack.style;
    s.position = 'absolute'; s.margin = '0'; s.visibility = 'visible';
    s.right = `${Math.round(C.right - (H.right - at.right))}px`;
    s.top = `${Math.round(H.top + at.top - C.top)}px`;
    s.width = `${Math.floor(at.width)}px`;
    this.on = true;
  }

  private measure(wrap: HTMLElement, panel: HTMLElement): Spot | null {
    const H = this.hud.getBoundingClientRect(), W = wrap.getBoundingClientRect(), C = this.corner.getBoundingClientRect();
    const k = W.width / (wrap.offsetWidth || 1), left = W.left - H.left + panel.offsetLeft * k, top = W.top - H.top + panel.offsetTop * k;
    const goals: Box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const c of this.hud.querySelector(':scope > .gc-tl')?.children ?? []) {
      const g = c.getBoundingClientRect();
      if (g.height <= 1 || getComputedStyle(c).visibility === 'hidden') continue;
      goals.left = Math.min(goals.left, g.left - H.left); goals.top = Math.min(goals.top, g.top - H.top);
      goals.right = Math.max(goals.right, g.right - H.left); goals.bottom = Math.max(goals.bottom, g.bottom - H.top);
    }
    return spotBeside({
      em: parseFloat(getComputedStyle(this.hud).fontSize) || 14, pad: Math.max(8, H.right - C.right), width: H.width, height: H.height,
      panel: { left, top, right: left + panel.offsetWidth * k, bottom: top + panel.offsetHeight * k },
      goals: goals.bottom > goals.top ? goals : null,
    });
  }

  private home() {
    if (!this.on) return;
    this.on = false;
    const s = this.stack.style;
    s.position = s.margin = s.visibility = s.right = s.top = s.width = '';
  }
}
