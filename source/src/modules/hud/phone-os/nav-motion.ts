import * as M from './motion.ts';

const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const SPRING = 'cubic-bezier(0.22, 1.12, 0.36, 1)';

const end = (a: Animation) => { const f = a.onfinish; if (f) f.call(a, new Event('finish') as AnimationPlaybackEvent); };

export class Stage {
  private slides: Animation[] = [];
  private lifts = new Set<HTMLElement>();
  get busy() { return this.slides.some((a) => a.playState === 'running' || a.playState === 'paused'); }

  private slide(top: HTMLElement) {
    if (top.classList.contains('ph-shell-over')) this.slides.push(...top.getAnimations().filter((a) => a.onfinish));
  }
  settle() {
    for (const a of this.slides.splice(0)) end(a);
    for (const el of [...this.lifts]) M.settle(el);
    this.lifts.clear();
  }

  push(next: HTMLElement, prev: HTMLElement) { M.pushIn(next, prev); this.slide(next); }
  pop(gone: HTMLElement, prev: HTMLElement) { M.popOut(gone, prev); this.slide(gone); }
  raise(sheet: HTMLElement) { M.sheetIn(sheet); if (M.moving(sheet)) this.lifts.add(sheet); }
  lower(sheet: HTMLElement, from: number, done: () => void) {
    if (from > 0 && !M.motion.still) {
      sheet.parentElement?.classList.add('ph-veil-fade');
      const a = sheet.animate([{ transform: `translateY(${from}px)` }, { transform: 'translateY(105%)' }], { duration: 260, easing: EASE, fill: 'both' });
      a.onfinish = () => { a.onfinish = null; done(); };
      this.slides.push(a);
      return;
    }
    this.lifts.add(sheet);
    M.sheetOut(sheet, () => { this.lifts.delete(sheet); done(); });
  }
}

export function flourish(el: Element, k: Keyframe[], ms = 300, done?: () => void, spring = true) {
  M.anim(el, k, ms, spring ? SPRING : EASE, done);
}
