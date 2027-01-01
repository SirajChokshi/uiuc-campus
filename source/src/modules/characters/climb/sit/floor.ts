import { Quaternion, Vector3 } from 'three/webgpu';
import type { Baked, Clip } from '../../anims.ts';
import { V, addBend, arm, bump, ease, mix } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NECK, Rig, SPINE, foot, hand, thigh } from '../../rig.ts';

const copyOf = (r: Rig) => new Rig(r.rest.flatMap((p) => p.toArray()));
const posed = (r: Rig, c: Clip, t: number) => { const o = copyOf(r); c.pose(o, t); return o.fk(); };

export function floorWay(rig: Rig, idle: Clip, ground: Clip, name: string, src?: Clip): Clip {
  const down = name === 'sit_floor_down', I = posed(rig, idle, 0), G = posed(rig, ground, 0);
  const at = [new Vector3(), new Vector3()], q = [new Quaternion(), new Quaternion()];
  const dur = down ? 1.3 : 1.2;
  return {
    name, dur, loop: false, fade: 0.2, planted: false, frames: 18,
    pose(r, t) {
      const k = down ? t : 1 - t;
      if (src) {
        src.pose(r, down ? t - 0.1 * Math.sin(Math.PI * t) : t); r.fk();
        const a = 1 - ease(0, 0.15, k), b = ease(0.6, 1, k);
        if (a > 0) r.blend(I, a);
        if (b > 0) r.blend(G, b);
        r.fk();
        return;
      }
      const m = ease(0.15, 0.9, k), crouch = bump(0.05, 0.4, 0.55, 0.95, k);
      r.copy(I).blend(G, m);
      r.root.y = mix(I.root.y, G.root.y, ease(0.1, 0.85, k));
      r.root.z = mix(I.root.z, G.root.z, ease(0.3, 0.9, k));
      addBend(r, HIPS, 0.3 * crouch); addBend(r, SPINE, 0.2 * crouch); addBend(r, CHEST, 0.12 * crouch);
      addBend(r, NECK, -0.2 * crouch); addBend(r, HEAD, -0.25 * crouch);
      r.fk();
      for (const s of [0, 1]) {
        const g = ease(0.35 + s * 0.15, 0.7 + s * 0.15, k);
        at[s].lerpVectors(I.at[foot(s)], G.at[foot(s)], g); at[s].y += 0.05 * Math.sin(Math.PI * g);
        r.reach(thigh(s), at[s], 0.15);
        r.turnTo(foot(s), q[s].slerpQuaternions(I.world[foot(s)], G.world[foot(s)], g));
      }
      r.fk();
      const h = r.at[hand(1)].clone().lerp(V(0.28, 0.08, r.at[HIPS].z + 0.2), crouch);
      arm(r, 1, crouch, h, V(0.5, 0, 1), V(0, -1, 0), V(0.3, -0.2, 1), 0);
      arm(r, 0, 0.5 * crouch, V(-0.15, r.at[HIPS].y + 0.1, r.at[HIPS].z - 0.35), V(-0.6, -0.5, 0.5), V(0.3, -1, 0), V(0, -0.4, -1), 0.2);
      r.fk();
    },
  };
}

export function floorFor(clips: Map<string, Baked>, way: string, ground: Baked | undefined): Baked | undefined {
  const n = ground?.clip.name.replace('sit_ground', '') ?? '';
  return clips.get(way + n) ?? clips.get(way);
}
