
import type { Object3D } from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { PlayerService } from '../../player/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Grunts } from '../action/fights.ts';
import { driverSpeaker, heroSpeaker, lineSpeaker, type Speaker } from '../voice/speakers.ts';
import { lineGender, statedGender } from '../../player/voice/gender.ts';
import { prepare } from '../action/reels.ts';
import type { Part, Stage } from '../action/stage.ts';
import type { PlayOpts } from '../mixer.ts';

type Walker = PlayerService & { busWalk?: { uses?(v: Vehicle): boolean } };

const LONGEST = 11;
const STRIDE_IN = 0.8, STRIDE_OUT = 1.1;
const JUMP = 1;
const STUMBLE = 0.8;
const INSIDE = 2500, RANGE = 8;
const WARM = ['step_stairs', 'step_asphalt', 'body_rustle', 'cloth', 'melee_guard', 'melee_heave', 'scuff_hard', 'bus_door', 'bus_door_close', 'land'];

interface Feet { p: V3; x: number; z: number; gone: number; inside: boolean; rose: boolean; body?: Object3D; k: number; still: number; done: boolean }
interface Theft { v: Vehicle; age: number; driver: Feet | null; voice: Speaker; riders: Feet[]; me: Feet | null; yanked: number; open: boolean; shut: boolean }

const feet = (p: V3, k: number, inside: boolean, body?: Object3D): Feet => ({ p, x: p.x, z: p.z, gone: 0.5, inside, rose: false, body, k, still: 0, done: false });

export function busTheftSounds({ ctx, m, shot, on, out }: Pick<Stage, 'ctx' | 'm' | 'shot' | 'on' | 'out'>, grunts: Pick<Grunts, 'load' | 'say'>): Part {
  let t: Theft | null = null;
  const me = () => ctx.services.player as Walker;
  const walking = (v: Vehicle) => me().vehicle === v && !!me().busWalk?.uses?.(v);
  const across = (v: Vehicle, p: V3) => (p.x - v.position.x) * Math.cos(v.yaw) - (p.z - v.position.z) * Math.sin(v.yaw);
  const aboard = (v: Vehicle, p: V3) => Math.abs(across(v, p)) < v.size.x / 2;
  const at = (p: V3, up = 0.1): V3 => ({ x: p.x, y: p.y + up, z: p.z });
  const grunt = (name: 'grunt_effort' | 'grunt', volume: number, o: PlayOpts, who: Speaker = heroSpeaker(ctx.services)) => {
    const p: PlayOpts = { ...o, volume, voice: who.voice, gender: who.gender, pitch: who.pitch };
    if (name === 'grunt' || !grunts.say(name, who.voice, p)) shot('grunt', p);
  };

  on('vehicle:enter', ({ vehicle: v, stolen }) => {
    t = null;
    if (!v || v.kind !== 'bus' || !stolen) return;
    t = { v, age: 0, driver: null, voice: driverSpeaker(ctx.services, v), riders: [], me: null, yanked: -9, open: false, shut: false };
    prepare(m, WARM); void grunts.load();
  });
  on('ped:say', (e) => {
    if (!t || t.driver || e.ped?.id !== t.v.id * 8 || (e.ped.state as string) !== 'drive' || !e.ped.position) return;
    t.driver = feet(e.ped.position, 1, true);
    if (lineGender(e)) t.voice = lineSpeaker(ctx.services, e, e.ped.position, e.ped.id);
    else if (statedGender(e, ctx.services.characters)) t.voice = driverSpeaker(ctx.services, t.v, e);
    const body = me().character?.object;
    if (body) t.me = feet(body.position, 0.9, aboard(t.v, body.position));
  });

  const step = (q: Theft, f: Feet, mine: boolean, dt: number) => {
    if (f.done) return;
    const p = f.p, d = Math.hypot(p.x - f.x, p.z - f.z);
    f.x = p.x; f.z = p.z;
    if (d > JUMP) { f.inside = aboard(q.v, p); f.done = !mine; return; }
    if (!mine && !f.inside && (f.still = d > 1e-4 ? 0 : f.still + dt) > 0.1) { f.done = true; return; }
    const inside = aboard(q.v, p), outside = !!q.me && !q.me.inside;
    const o: PlayOpts = mine ? {} : { at: at(p), range: RANGE, ...(inside && outside ? { cutoff: INSIDE } : {}) };
    if (!f.rose && d > 0.002) {
      f.rose = true;
      if (!mine) shot('cloth', { ...o, volume: 1.2 * f.k, at: at(p, 1), force: true });
    }
    const ground = `step_${out.ground(q.v)}`, yanked = f === q.driver && q.age - q.yanked < STUMBLE;
    if (inside !== f.inside) {
      f.inside = inside; f.gone = 0;
      shot('step_stairs', { ...o, volume: 1.3 * f.k, force: true });
      if (inside) shot('step_stairs', { ...o, volume: 1 * f.k, pitch: 1.05, delay: 0.22, force: true });
      else {
        shot(ground, { ...o, volume: 1.3 * f.k, delay: 0.12, force: true });
        if (yanked) { shot('land', { ...o, volume: 0.4, delay: 0.12 }); shot('scuff_hard', { ...o, volume: 1.4, delay: 0.2 }); }
      }
      return;
    }
    if (mine && !inside) return;
    f.gone += d / (inside ? STRIDE_IN : STRIDE_OUT);
    if (f.gone < 1) return;
    f.gone = 0;
    shot(inside ? 'step_stairs' : ground, { ...o, volume: (inside ? 0.8 : 0.9) * f.k, force: true });
    if (yanked) shot('scuff_hard', { ...o, volume: 0.9, delay: 0.05 });
  };

  return {
    request(def, o) {
      const d = t?.driver;
      if (!t || !d || def.name !== 'body_rustle' || !o.at || t.yanked >= 0 || Math.hypot(o.at.x - d.p.x, o.at.z - d.p.z) > 0.05) return false;
      t.yanked = t.age;
      const there: PlayOpts = { at: at(d.p, 1.2), range: RANGE };
      shot('body_rustle', { ...there, volume: o.volume ?? 1.4 });
      if (walking(t.v)) {
        shot('melee_guard', { volume: 0.6 });
        shot('melee_heave', { volume: 0.9, pitch: 0.85 });
        grunt('grunt_effort', 1, {});
        grunt('grunt', 0.85, { ...there, delay: 0.12 }, t.voice);
      }
      return true;
    },
    update(dt) {
      const q = t;
      if (!q) return;
      q.age += dt;
      if (q.age > LONGEST || (q.v as { alive?: boolean }).alive === false) { t = null; return; }
      if (!q.driver) return;
      if (q.age < 0.5 && !q.riders.length) for (const o of ctx.scene?.children ?? []) {
        if (o.userData?.actor && aboard(q.v, o.position) && Math.hypot(o.position.x - q.v.position.x, o.position.z - q.v.position.z) < q.v.size.z / 2) q.riders.push(feet(o.position, 0.7, true, o));
      }
      const door = q.v.doorFor?.('driver'), open = door?.open ?? 0;
      if (q.me) { if (walking(q.v)) step(q, q.me, true, dt); else q.me.inside = me().vehicle === q.v; }
      step(q, q.driver, false, dt);
      for (const r of q.riders) if (r.body!.parent === ctx.scene) step(q, r, false, dt);
      if (open > 0.8) q.open = true;
      else if (q.open && !q.shut && open < 0.7) {
        q.shut = true;
        shot('bus_door_close', { volume: 0.8, ...(me().vehicle === q.v ? {} : { at: at(q.v.position, 1) }) });
        t = null;
      }
    },
  };
}
