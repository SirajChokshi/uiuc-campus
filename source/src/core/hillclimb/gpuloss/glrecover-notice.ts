import { bootRetry, bootScreen } from '../../../modules/hud/look/boot.ts';

export const RESTORING = 'Restoring graphics…';

const VEIL = 'position:fixed;inset:0;z-index:10001;background:#070c18;pointer-events:none';
const PILL = 'position:fixed;top:24px;right:24px;z-index:10002;max-width:calc(100vw - 48px);box-sizing:border-box;padding:10px 16px;'
  + 'background:rgba(9,14,25,.88);border-right:3px solid #ff8a4c;color:#e8edf5;font:500 15px/1.35 "GCL Sans",system-ui,sans-serif;'
  + 'pointer-events:none;transition:opacity .6s ease';

let pill: HTMLElement | null = null, veil: HTMLElement | null = null, watch: ReturnType<typeof setInterval> | undefined;

function make(css: string) {
  const el = document.createElement('div');
  el.style.cssText = css;
  return document.body.appendChild(el);
}

function say(text: string) {
  if (!pill) {
    pill = make(PILL);
    pill.id = 'gpu-notice';
    pill.setAttribute('role', 'status');
  }
  pill.style.opacity = '1';
  pill.textContent = text;
}

function hide() {
  const el = pill;
  if (!el || veil) return;
  el.style.opacity = '0';
  setTimeout(() => { if (pill === el && !veil) { el.remove(); pill = null; } }, 700);
}

function revealed() {
  const boot = document.getElementById('boot');
  return !boot || boot.style.opacity === '0';
}

export function showLeaving() {
  try {
    clearInterval(watch);
    veil ??= make(VEIL);
    say(RESTORING);
  } catch {   }
}

export function showArriving() {
  try {
    say(RESTORING);
    watch = setInterval(() => {
      const boot = document.getElementById('boot');
      if (boot?.classList.contains('gcl-failed')) { clearInterval(watch); pill?.remove(); pill = null; return; }
      if (!revealed()) return;
      clearInterval(watch);
      hide();
    }, 250);
  } catch {   }
}

export type Trouble = 'graphics' | 'off' | 'game';
const WORDS: Record<Trouble, [string, string]> = {
  graphics: ['Graphics unavailable', 'Wait a minute or two, then try again. If that fails, turn on hardware acceleration in your browser settings and reopen the browser.'],
  off: ['Restart your browser', 'Your browser turned graphics off after repeated graphics errors. Quit the browser completely and open it again. Your progress is saved.'],
  game: ['The game stopped', 'Something went wrong more than once. Your progress is saved. Try again, or reopen the browser if it keeps happening.'],
};

export function showUnavailable(again: () => void, trouble: Trouble = 'graphics') {
  const boot = document.getElementById('boot');
  if (!boot) return;
  clearInterval(watch);
  pill?.remove(); pill = null;
  void bootRetry(boot, ...WORDS[trouble], 'Try again').then(again);
}

export function showStopped(again: () => void, trouble: Trouble) {
  try {
    document.exitPointerLock?.();
    if (!document.getElementById('boot')) {
      const boot = document.body.appendChild(document.createElement('div'));
      boot.id = 'boot';
      bootScreen(boot, document.createElement('div'), document.createElement('div'));
      boot.style.zIndex = '10003';
    }
    showUnavailable(again, trouble);
  } catch {   }
}

export function showWaiting(until: number): () => void {
  try {
    const boot = document.getElementById('boot');
    if (!boot) return () => {};
    clearInterval(watch);
    pill?.remove(); pill = null;
    const part = (tag: string, cls: string, t = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = t; return e; };
    const box = part('div', 'gcl-ask'), body = part('p', '');
    box.append(part('div', 'gcl-title', 'Graphics paused'), body);
    box.setAttribute('role', 'status');
    const count = () => {
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      body.textContent = `Your browser paused graphics for this page after repeated graphics errors. The game comes back by itself, in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} at most.`;
    };
    count();
    const timer = setInterval(count, 1000);
    (boot.querySelector('.gcl-main') ?? boot).append(box);
    boot.classList.add('gcl-asking');
    return () => { clearInterval(timer); box.remove(); boot.classList.remove('gcl-asking'); };
  } catch { return () => {}; }
}
