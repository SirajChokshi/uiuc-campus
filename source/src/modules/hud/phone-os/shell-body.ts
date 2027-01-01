import { div } from './kit.ts';
import { BODY, type Fit } from './shell-logic.ts';

export function body(device: HTMLElement, screen: HTMLElement) {
  const keys = div('ph-shell-keys', div('ph-shell-key ph-shell-action'), div('ph-shell-key ph-shell-up'), div('ph-shell-key ph-shell-down'), div('ph-shell-key ph-shell-side'), div('ph-shell-key ph-shell-cam'));
  const rim = div('ph-shell-rim', div('ph-shell-band', div('ph-shell-bezel')));
  for (const e of [keys, rim]) e.setAttribute('aria-hidden', 'true');
  const shell = div('ph-shell-body', keys, rim, screen);
  shell.style.width = `${BODY.w}px`; shell.style.height = `${BODY.h}px`;
  device.append(shell);
  return (f: Fit) => {
    Object.assign(device.style, { left: `${f.left}px`, top: `${f.top}px`, width: `${f.width}px`, height: `${f.height}px` });
    shell.style.transform = `scale(${f.k})`;
  };
}
