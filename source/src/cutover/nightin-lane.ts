import { cut, type Any, type Lane } from './api.ts';
import { exitview } from '../core/exitview.ts';
import { EasedLamps, streetShare, type Going } from './nightin-lamps.ts';
import { IndoorRain } from './nightin-rain.ts';
import { NIGHT, nightLift, nightTone, sendLift, skyLift } from './nightin-tone.ts';


let env: Any = null, ctx0: Any = null, joined = false, doors = false, parts = { rain: false, tone: false, lamps: false };
let lamps: EasedLamps | null = null;
const going: Going = { inside: false, street: 0, bound: false };
let me: Any = null, lift: (k: number) => void = () => {}, rain: IndoorRain | null = null;

const share = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1);

export function settledInside(f: { eye: string; split: boolean; onto: unknown; movers: unknown; shared: unknown; view: { spec: Any } }) {
  const s = f.view.spec ?? {};
  return f.eye === 'inside' && !f.split && (!f.onto || !!s.keepEngineExposure) && !f.movers && !f.shared && share(s.fade) >= 1 && share(s.insideFade) >= 1 && share(s.sharedFade) >= 1;
}

function guard(f: () => void) {
  try { f(); } catch (e) {
    rain?.end(); rain = null; lift = () => {}; sendLift(0);
    (cut.notes.errors ??= []).push(`nightin: ${(e as Error)?.message ?? e}`);
  }
}

function join() {
  const G: Any = globalThis, I: Any = G.__inlight;
  if (joined || typeof I?.frame !== 'function') return;
  joined = true;
  const app = I.E.app;
  rain = parts.rain ? new IndoorRain(ctx0, env, app) : null;
  lamps = parts.lamps ? EasedLamps.of(app) : null;
  if (lamps) ctx0.events.on('player:teleport', () => { if (!G.__door?.view?.live) lamps?.jump(); });
  const stats = (cut.notes.nightin = { rain: rain?.stats ?? null, lift: 0, sky: 0, lamps: lamps?.stats ?? null });
  me = G.__nightin = { rain, lamps, on: true, scale: 1, tune: NIGHT };
  if (parts.tone) lift = (k) => {
    const a = env.uniforms.ambientColor.value, E = me.on && k > 0 ? app.shade?.ultra?.shared?.rEnv : null, s = me.scale * k;
    const v = nightLift(E, 0.2126 * a.x + 0.7152 * a.y + 0.0722 * a.z, I.base ?? 1) * s, sky = skyLift(E) * s;
    sendLift(v, sky); stats.lift = +v.toFixed(3); stats.sky = +sky.toFixed(3);
  };
  const frame = I.frame;
  I.frame = function (y: number, post: () => void) {
    guard(() => {
      lift(1);
      const home = cut.notes.doorexpo?.phase;
      if (me.on && home !== 'enter' && home !== 'out') rain?.begin();
    });
    try { return frame.call(I, y, post); } finally { rain?.end(); }
  };
}

function joinDoors() {
  const X: Any = (globalThis as Any).__doorExt, V = X?.core?.views;
  if (doors || !joined || typeof V?.draw !== 'function' || !Array.isArray(X.hooks)) return;
  doors = true;
  X.hooks.push({
    begin(f: Any) {
      guard(() => {
        const s = f.view.spec ?? {};
        lift(s.insideFade !== undefined || f.eye === 'inside' ? 1 : 0);
        if (me.on && settledInside(f)) rain?.begin();
      });
    },
    end() { rain?.end(); },
  });
  const draw = V.draw;
  V.draw = function (y: number, post: () => void) {
    try { return draw.call(V, y, post); } finally { rain?.end(); }
  };
}

export const lane: Lane = {
  open(ctx) {
    const q = (ctx.config.params.get('nightin') ?? '').split(','), off = q.includes('off') || q.includes('0');
    parts = { rain: !off && !q.includes('-rain'), tone: !off && !q.includes('-tone'), lamps: !off && !q.includes('-lamps') };
    nightTone.on = parts.tone;
  },
  start(ctx) {
    if (!parts.rain && !parts.tone && !parts.lamps) return;
    env = ctx.services.env; ctx0 = ctx;
    if (!env?.movers || !cut.engine) { env = null; return; }
    join(); joinDoors();
  },
  lateUpdate(dt) {
    if (!env) return;
    if (!(joined && doors)) { join(); joinDoors(); }
    if (rain && me.on) guard(() => rain!.tick(dt));
    if (lamps) {
      going.inside = !!ctx0.services.interiors?.inside;
      going.street = streetShare((globalThis as Any).__door?.view); going.bound = Number.isFinite(exitview.due);
      lamps.step(dt, going);
    }
  },
};
