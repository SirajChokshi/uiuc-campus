import { stickLook } from '../../../core/ninput/tuning.ts';
import type { App } from '../app.ts';
import { device } from '../dom.ts';
import type { AppHost, Control, Page, PageSpec, PhoneApp } from '../phone-os/api.ts';
import { capFor, controlOf, isPhoneKey } from '../phone-os/input.ts';
import { div } from '../phone-os/kit.ts';
import { hintsIn, rise, settle, sink, unzoom } from '../phone-os/motion.ts';
import { safe, type OS } from '../phone-os/os.ts';
import { clearMarkers } from './clear.ts';
import { extrasOf } from '../phone-photos/library.ts';
import { visitPhoto } from './gallery.ts';
import { clamp, deadZone, type Feel } from './model.ts';
import { Held, Session, type Lens, type Memory } from './session.ts';
import type { FrameCapture } from './capture.ts';
import type { Capture, Facing } from './types.ts';
import { ICON, View, type Hint } from './view.ts';

const AWAY = 'camera-away', GOING = 'camera-going', FRAMING = 'camera-framing', BARE = 'camera-bare';
const DPAD: Record<string, number> = { ArrowUp: 12, ArrowDown: 13, ArrowLeft: 14, ArrowRight: 15 };
const REMEMBER = 120;

export interface Parts { rig(): Lens; capture(): Capture | FrameCapture }

export function cameraApp(os: OS, _hud: App, parts: Parts): PhoneApp {
  let rig: Lens | undefined, capture: Capture | FrameCapture | undefined;
  const memory: Memory = { filter: 0, zoom: 1, at: -1e9 };
  let landed = false;
  os.ctx.events.on('phone:open', () => { landed = true; });
  os.ctx.events.on('phone:close', () => { landed = false; });
  return {
    id: 'camera', name: 'Camera', icon: ICON, order: 5, dock: true, tint: 'orange',
    root: (app) => {
      const now = os.phone.played;
      if (now - memory.at > REMEMBER || now < memory.at) { memory.filter = 0; memory.zoom = 1; }
      return cameraPage(os, app, (rig ??= parts.rig()), (capture ??= parts.capture()), memory, () => landed);
    },
  };
}

function cameraPage(os: OS, app: AppHost, rig: Lens, capture: Capture | FrameCapture, memory: Memory, landed: () => boolean): PageSpec {
  const { ctx, phone } = os, input = ctx.input, S = ctx.services;
  const held = new Held();
  let page: Page | undefined, wrapEl: HTMLElement | null = null, body: HTMLElement | null = null, hostEl: HTMLElement | null = null;
  let why = '', up = false, shown = false, covered = false;
  let facing: Facing | undefined = app.params.selfie === true || app.params.facing === 'front' ? 'front' : undefined;
  let offs: (() => void)[] = [], stale = new Set<number>();

  const feel = (): Feel => {
    const gain = clamp(Number(input.sensitivity) || 1, 0.2, 3), flip = !!input.invertY, k = stickLook(input, gain, flip ? -1 : 1);
    return { gain, flip, stickX: k.x, stickY: k.y };
  };
  const free = (code: string) => !isPhoneKey(code) && !controlOf(code, false);
  const photoKey = () => ['KeyG', 'KeyV', 'KeyB'].find(free) ?? '';
  const cap = (c: Control, usual: string, code: string) => (controlOf(code, false) === c ? usual : capFor(c));
  const hints = (s: Session): Hint[] => {
    const g = photoKey();
    return [
      [['Drag'], ['RS'], 'Aim'],
      [[cap('select', 'Space', 'Space')], ['A'], 'Shoot'],
      [[`${cap('zoomOut', '−', 'Minus')} ${cap('zoomIn', '+', 'Equal')}`], ['LT', 'RT'], 'Zoom'],
      [[capFor('next')], ['LB', 'RB'], 'Filter'],
      [[capFor('alt')], ['X'], s.posing ? 'Pose' : 'Aspect'],
      [[capFor('alt2')], ['Y'], s.selfie ? 'Rear' : 'Selfie'],
      ...(s.posing ? [[[], ['D-pad ↑'], 'Aspect'] as Hint] : []),
      ...(phone.photos.list.length ? [[g ? [g.slice(3)] : [], ['D-pad ↓'], 'Photos'] as Hint] : []),
    ];
  };

  const openPhotos = (id: string) => {
    if (!phone.app('photos')) { view.say('Photos isn’t available'); return; }
    phone.sound('tap');
    if (!visitPhoto(phone, id)) view.say('Photos isn’t available');
  };

  const view = new View(ctx.canvas, phone.photos, { back: () => { phone.sound('back'); app.back(); }, photos: openPhotos, live: () => s.on }, hints, os.still);
  const tag = app.params.tag;
  const s = new Session({
    rig, capture, still: os.still, feel, memory,
    photos: { add: (b, m) => phone.photos.add(b, m), onFull: (f) => extrasOf(phone.photos).onFull?.(f) ?? (() => {}) },
    around: (draw) => { const undo = clearMarkers(ctx.scene); try { draw(); } finally { undo(); } },
    deferred: !!(ctx.renderer?.backend as { isWebGPUBackend?: boolean } | undefined)?.isWebGPUBackend,
    saved: phone.load('camera', null), keep: (k) => phone.store('camera', k),
    tags: typeof tag === 'string' && tag ? [tag] : undefined,
    sound: (n) => { phone.sound(n); if (n === 'shutter') phone.haptic(0.35); },
    taken: (photo) => ctx.events.emit('phone:photo', { photo }),
  }, view);
  view.s = s;

  const find = () => {
    wrapEl = page?.el.closest<HTMLElement>('.gc-screen') ?? wrapEl;
    body = page?.el.closest<HTMLElement>('.ph-device') ?? body;
    hostEl = page?.el.closest<HTMLElement>('.ph-app') ?? hostEl;
  };
  const hidden = () => !!wrapEl && (wrapEl.hidden || !wrapEl.isConnected);

  const stow = () => {
    const b = body;
    if (!b) return;
    const done = () => { if (up) { b.classList.remove(GOING); b.classList.add(AWAY); } };
    if (!landed() || os.still) {
      done();
      queueMicrotask(() => { if (up) settle(b); });
      return;
    }
    b.classList.add(GOING);
    sink(b, done);
  };
  const unstow = (back: boolean) => {
    const b = body;
    if (!b) return;
    const moving = b.classList.contains(GOING);
    b.classList.remove(AWAY, GOING);
    if (back) {
      rise(b);
      const foot = wrapEl?.querySelector(':scope > .gc-foot');
      if (foot) hintsIn(foot);
      queueMicrotask(() => { if (hostEl && !phone.current) unzoom(hostEl); });
    } else if (moving) settle(b);
  };

  const raise = () => {
    find();
    if (!wrapEl || hidden() || ctx.state.paused) { covered = true; return; }
    covered = false;
    why = s.start(facing);
    facing = undefined;
    if (why) { page?.refresh(); return; }
    if (!s.on) return;
    up = true;
    stale = new Set([6, 7].filter((b) => (input.pad?.buttons[b]?.value ?? 0) > 0.05));
    stow();
    wrapEl.classList.add(FRAMING);
    ctx.ui.classList.add(BARE);
    offs.push(clearMarkers(ctx.scene));
    view.mount(wrapEl);
    watch();
  };

  const retry = () => { why = ''; page?.refresh(); raise(); };

  const lower = (back: boolean) => {
    for (const f of offs.splice(0)) safe(f, undefined);
    held.clear();
    s.stop();
    if (!up) return;
    up = false;
    memory.at = phone.played;
    const closing = !phone.isOpen;
    view.unmount(back && !closing);
    wrapEl?.classList.remove(FRAMING);
    ctx.ui.classList.remove(BARE);
    if (closing && body && wrapEl && !wrapEl.contains(body)) {
      const b = body, w = wrapEl;
      b.classList.remove(GOING); b.classList.add(AWAY);
      const o = new MutationObserver(() => { if (w.contains(b)) { o.disconnect(); if (!w.classList.contains(FRAMING)) b.classList.remove(AWAY); } });
      o.observe(w, { childList: true });
      return;
    }
    unstow(back && !closing);
  };

  const finish = (end: ReturnType<Session['end']>) => {
    if (!up) return;
    if (end.kind === 'blocked') { lower(true); why = end.why; page?.refresh(); }
    else { lower(false); app.leave(); }
  };

  const watch = () => {
    const ev = ctx.events;
    if (rig.onEnd) offs.push(rig.onEnd(() => { if (s.on && !s.driving) finish(s.end()); }));
    offs.push(
      ev.on('game:pause', (e) => { if (e?.paused) cover(); }),
      ev.on('phone:notice', (e) => {
        if (e.state !== 'shown' || e.id === 'photos.full') return;
        const n = os.notices.find((q) => q.id === e.id);
        if (n) view.tell(n.title, n.body ?? '');
      }),
      phone.photos.onChange(() => view.syncThumb()),
    );
    const blur = () => { held.clear(); s.release(); view.drop(); };
    addEventListener('blur', blur);
    offs.push(() => removeEventListener('blur', blur));
  };

  const cover = () => { if (!up) return; covered = true; lower(false); };
  let eye: MutationObserver | undefined;
  const observe = () => {
    if (eye || !wrapEl || typeof MutationObserver !== 'function') return;
    eye = new MutationObserver(() => {
      if (!shown) return;
      if (hidden()) cover();
      else if (covered && !ctx.state.paused) raise();
    });
    eye.observe(wrapEl, { attributes: true, attributeFilter: ['hidden'] });
  };
  const unsee = () => { eye?.disconnect(); eye = undefined; };

  const sync = () => {
    s.keys.x = held.axis('left', 'right');
    s.keys.y = held.axis('up', 'down');
    s.keys.zoom = held.axis('zoomOut', 'zoomIn');
  };

  const control = (c: Control | null, code: string, repeat: boolean): boolean => {
    if (!s.on) {
      if (c === 'select' && why && shown && !covered && !s.blocked()) { if (!repeat) { phone.sound('tap'); retry(); } return true; }
      return false;
    }
    const pad = device.pad || !!input.usingPad;
    if (!c) {
      if (code === photoKey()) { if (!repeat) view.openPhoto(); return true; }
      return false;
    }
    switch (c) {
      case 'up': case 'down': case 'left': case 'right':
        if (pad && DPAD[code] !== undefined) {
          if (repeat || !input.pad?.buttons[DPAD[code]]?.pressed) return true;
          if (c === 'down') view.openPhoto();
          else if (c === 'up') s.setAspect(s.aspect + 1);
          else s.setFilter(s.filter + (c === 'left' ? -1 : 1));
          return true;
        }
        held.press(code, c); sync();
        return true;
      case 'zoomIn': case 'zoomOut':
        if (code === 'PadRT' || code === 'PadLT') return true;
        if (!repeat) { s.zoomTap(c === 'zoomIn' ? 1 : -1); held.press(code, c); sync(); }
        return true;
      case 'select': if (!repeat) void s.shoot(); return true;
      case 'alt': if (!repeat) s.alt(); return true;
      case 'alt2': if (!repeat) s.flip(); return true;
      case 'prev': case 'next': if (!repeat) s.setFilter(s.filter + (c === 'prev' ? -1 : 1)); return true;
      case 'back': if (!repeat) { phone.sound('back'); app.back(); } return true;
      default: { const never: never = c; return never; }
    }
  };

  const frame = (dt: number) => {
    if (covered) { if (!hidden() && !ctx.state.paused) raise(); return; }
    if (!up) return;
    if (hidden() || ctx.state.paused) { cover(); return; }
    if (S.player?.dead) { finish({ kind: 'lost' }); return; }
    let sx = 0, sy = 0, t = 0;
    const pad = input.pad;
    if (pad) {
      [sx, sy] = deadZone(pad.axes[2] ?? 0, pad.axes[3] ?? 0, input.tuning?.deadZone ?? 0.15);
      const pull = (b: number) => {
        const v = pad.buttons[b]?.value || (pad.buttons[b]?.pressed ? 1 : 0);
        if (stale.has(b)) { if (v < 0.05) stale.delete(b); return 0; }
        return v > 0.08 ? v : 0;
      };
      t = pull(7) - pull(6);
      if (!input.usingPad && (Math.hypot(sx, sy) > 0.4 || Math.abs(t) > 0.3)) input.usingPad = true;
    }
    const end = s.frame(dt, sx, sy, t);
    if (end) { finish(end); return; }
    if (s.on) view.tick(dt);
  };

  app.onEnd(() => { shown = false; lower(false); unsee(); });

  return {
    title: 'Camera', style: 'full', className: 'camera-page',
    build(p) {
      page = p;
      const ui = p.ui;
      if (!why) return div('camera-idle', ui.glyph('camera'));
      const now = s.blocked();
      return div('camera-blocked',
        div('camera-blocked-art', ui.glyph({ path: 'M9.5 5h5l1.5 3h3a2 2 0 012 2v7M17 19H5a2 2 0 01-2-2v-7a2 2 0 012-2h3M9.9 10.9a3.5 3.5 0 004.7 4.7M3 3l18 18' })),
        ui.text('Camera Unavailable', 'title2'),
        ui.text(now || 'You can use the camera again.', 'callout', 'secondary'),
        div('camera-blocked-acts',
          now ? ui.button({ label: 'Go Back', kind: 'gray', color: 'ink', key: 'back', run: () => app.back() })
            : ui.button({ label: 'Open Camera', glyph: 'camera', color: 'ink', key: 'open', autofocus: true, run: retry }),
          now && phone.app('photos') && phone.photos.list.length ? ui.button({ label: 'View Photos', kind: 'plain', color: 'ink', key: 'photos', run: () => phone.open('photos') }) : null));
    },
    live: () => (why ? `b:${s.blocked()}` : ''),
    frame,
    control: (c, e) => control(c, e.code, e.repeat),
    keyUp: (code) => { held.lift(code); sync(); },
    onShow(p) { page = p; shown = true; if (why) { why = ''; p.refresh(); } find(); observe(); raise(); },
    onHide() { shown = false; covered = false; unsee(); lower(true); },
    onClose() { shown = false; unsee(); lower(false); },
  };
}
