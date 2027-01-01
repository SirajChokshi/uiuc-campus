import './wheel.css';
import { addSlices, slicesFor, type Slice } from '../../../core/keys/wheel.ts';
import { watchLock, inTransit } from '../../../core/seamless/lock.ts';
import type { App } from '../app.ts';
import { Control } from './control.ts';
import type { Cue } from './model.ts';
import { builtIn } from './slices.ts';
import { View } from './view.ts';
import { startPeacefulWheel } from '../peaceful-wheel/index.ts';

export interface WheelHost {
  app: App;
  root: HTMLElement;
  free(): boolean;
  openMap(): void;
  openPhone(): void;
}

export interface Wheel { update(dt: number): void; readonly open: boolean }

const CUES: Record<Cue, [string, number, number, number]> = {
  open: ['open', 0.35, 0.08, 40],
  close: ['close', 0.3, 0, 0],
  move: ['hover', 0.5, 0.07, 25],
  pick: ['select', 0.4, 0.18, 60],
  refuse: ['error', 0.35, 0.2, 90],
  flip: ['tab', 0.45, 0.1, 35],
  ask: ['notify', 0.35, 0.2, 80],
};
const voiced = (s?: Slice) => !!s && (s.id.startsWith('station:') ? !s.on : s.act === 'map' || s.act === 'phone' || s.act === 'camera');

export function startWheel(host: WheelHost): Wheel {
  const { app, root } = host, ctx = app.ctx, input = ctx.input, R = input?.controls;
  if (!R) return { open: false, update() {} };
  const S = ctx.services;
  let view: View | null = null;
  addSlices(builtIn(ctx, R));
  const listen = startPeacefulWheel(ctx);

  const control = new Control(input, R, {
    able() {
      const P = S.player;
      return !!P && host.free() && !P.dead && ctx.state.health > 0 && (P.mode !== 'locked' || R.context === 'game') && !P.wipingOut && !inTransit(ctx);
    },
    seat: () => S.player?.vehicle ?? null,
    slices: slicesFor,
    cue(c, s) {
      const [name, volume, buzz, ms] = CUES[c];
      if (!(c === 'pick' && voiced(s))) try { S.audio?.play(name, { volume }); } catch {   }
      if (buzz) input.rumble(buzz, ms);
      if (c === 'flip') view?.turned();
      else if (c === 'refuse') view?.refused();
    },
    refused: (s) => app.toast(s.off ?? '', 2),
    opened() {
      listen();
      view ??= new View(root);
      view.opened();
      root.classList.add('gcw-up');
      view.draw(control.model, 0, !!input.usingPad);
    },
    closed() { root.classList.remove('gcw-up'); view?.closed(); },
  });

  const drop = () => control.drop();
  ctx.events.on('player:died', drop);
  ctx.events.on('police:busted', drop);
  ctx.events.on('game:pause', ({ paused }) => { if (paused) drop(); });
  watchLock(ctx, (on) => { if (on) drop(); });
  addEventListener('blur', drop);

  let owed = false;
  document.addEventListener('pointerlockchange', (e) => {
    if (input.locked) { owed = false; return; }
    if (!control.open || !host.free()) return;
    e.stopImmediatePropagation();
    control.drop(false);
    owed = true;
  });
  addEventListener('keydown', (e) => {
    if (!owed || e.code === 'Escape' || e.repeat) return;
    owed = false;
    if (host.free() && !input.locked && !ctx.config.capture) input.lock();
  });

  let spent = false;
  addEventListener('mousemove', (e) => {
    if (!control.open || !view || input.locked) return;
    const [x, y] = view.locate(e.clientX, e.clientY);
    if (view.tabAt(e.clientX, e.clientY) < 0) control.point(x, y);
  });
  addEventListener('mousedown', (e) => {
    owed = false; spent = false;
    if (!control.open || !view || e.target !== ctx.canvas) return;
    if (input.locked) { spent = true; return; }
    const tab = view.tabAt(e.clientX, e.clientY);
    if (tab < 0) control.point(...view.locate(e.clientX, e.clientY));
    if (!control.click(e.button, tab)) return;
    input.usingPad = false;
    spent = true;
    e.stopPropagation(); e.preventDefault();
    if (!input.lockRefused && !ctx.config.capture) input.lock();
  }, true);
  addEventListener('click', (e) => { if (spent) { spent = false; e.stopPropagation(); e.preventDefault(); } }, true);

  return {
    get open() { return control.open; },
    update(dt) {
      if (control.open) control.check();
      if (!view?.busy) return;
      if (!control.open && (dt <= 0 || !host.free())) { view.closed(true); return; }
      view.draw(control.model, dt, !!input.usingPad);
    },
  };
}
