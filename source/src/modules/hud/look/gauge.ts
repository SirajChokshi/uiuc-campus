const dial = document.createElement('div');
dial.className = 'gc-gauge';
let last = -1;

export const gauge = () => dial;

export function rev(speedo: HTMLElement, v: number | undefined) {
  speedo.classList.toggle('gc-dial', v !== undefined);
  if (v === undefined) return;
  const n = Math.round(Math.max(0, Math.min(1, v || 0)) * 36);
  if (n === last) return;
  last = n;
  dial.style.setProperty('--rev', `${n * 7.5}deg`);
}
