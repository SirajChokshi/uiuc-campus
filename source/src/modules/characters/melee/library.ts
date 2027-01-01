import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from '../../../core/assets.ts';
import type { Clip } from '../anims.ts';
import { tumbled } from '../ncarin2/falls.ts';
import { Humanoid, retargetClip } from '../retarget.ts';
import { shedClipFile } from '../retarget-files.ts';
import { Rig, fing } from '../rig.ts';
import type { BrawlClip } from './api.ts';
import { borrowed, generated, type Take } from './clips.ts';

interface Meta {
  loop?: boolean; speed_mps?: number; active_s?: number[]; windup_s?: number; impact_s?: number; chain_s?: number; combo_s?: number; recover_s?: number; stand_s?: number;
  strike_hand?: string; travel?: number[]; travel_window_s?: number[]; start_pose?: string; end_pose?: string;
}

const KIN: Partial<Record<string, string>> = {
  jab_right: 'cross', hook_heavy: 'hook_left', block_hit_left: 'block_hit', block_hit_right: 'block_hit',
};

const ALIAS: Record<string, string> = { enemy_counter: 'counter_cross', slip_left: 'dodge_slip_left', slip_right: 'dodge_slip_right', duck: 'dodge_duck' };

export const travelled = (from: number, to: number, s: number) => { const t = Math.min(1, Math.max(0, (s - from) / (to - from || 1))); return t * t * (3 - 2 * t); };

export class Library {
  private rec = new Map<string, Take>();
  private spare = new Map<string, Take>();
  private loading: Promise<void> | null = null;
  joints: ArrayLike<number>;
  base: (name: string) => Clip | undefined;
  assets: Assets | null;
  constructor(joints: ArrayLike<number>, base: (name: string) => Clip | undefined, assets: Assets | null) { this.joints = joints; this.base = base; this.assets = assets; }

  get recorded() { return [...this.rec.keys()]; }
  take(name: string | undefined) { return name ? this.rec.get(name) ?? this.rec.get(ALIAS[name] ?? '') : undefined; }

  get(name: BrawlClip | string): Take | undefined {
    const r = this.rec.get(name) ?? this.spare.get(name);
    if (r) return r;
    let k: Take | undefined;
    if (name.startsWith('knockdown_')) k = tumbled(name, this.base) ?? borrowed(this.base('down'), 0.8);
    else if (name.startsWith('getup_')) {
      const f = this.rec.get(name.replace('getup', 'knockdown'));
      k = f ? { dur: f.dur, loop: false, windup: 0, impact: 0, hand: 1, reach: 0, recorded: true, floor: true, pose: (rig, t) => f.pose(rig, 1 - t) } : tumbled(name, this.base) ?? borrowed(this.base('get_up'), 0);
    } else {
      if (!this.rec.size) return generated(name as BrawlClip);
      k = this.join(name as BrawlClip);
    }
    if (k) this.spare.set(name, k);
    return k;
  }

  private join(name: BrawlClip): Take | undefined {
    const kin = KIN[name] && this.rec.get(KIN[name]!);
    if (kin) return kin;
    const g = generated(name), home = this.rec.get(name.startsWith('block_') ? 'block' : 'guard');
    if (!g || g.loop || !home) return g;
    const rest = new Rig(this.joints);
    home.pose(rest, 0);
    const into = Math.max(g.windup || g.impact, Math.min(0.08, g.impact));
    return { ...g, pose: (r, t) => {
      const s = t * g.dur;
      g.pose(r, t);
      const own = s < g.impact ? travelled(0, into, s) : 1 - travelled(g.impact + (g.dur - g.impact) * 0.2, g.dur, s);
      if (own < 1) r.blend(rest, 1 - own).fk();
    } };
  }

  load() {
    return (this.loading ??= this.fetch().catch((e) => console.warn('characters: melee clips', e)));
  }

  private async fetch() {
    const A = this.assets;
    if (!A) return;
    const entries = A.find('animations', 'melee').filter((e) => e.tags?.includes('melee') || e.id === 'anim_humanoid_melee').slice(0, 3);
    const rig = new Rig(this.joints);
    for (const e of entries) {
      const g = shedClipFile(await A.gltf(e.id));
      const h = g && Humanoid.read(clone(g.scene));
      if (!g || !h) continue;
      const meta = (e.extra?.clips ?? {}) as Record<string, Meta>, k = h.ratio(rig), listed = Object.keys(meta).length > 0, got = new Map<string, Take>(), then = new Map<Take, string>();
      let since = performance.now();
      for (const clip of g.animations) {
        const low = clip.name.toLowerCase(), name = low.replace(/^melee_/, '');
        if (name === low || this.rec.has(name)) continue;
        if (listed && !meta[clip.name]) continue;
        if (performance.now() - since > 4) { await new Promise((res) => setTimeout(res, 8)); since = performance.now(); }
        const m = meta[clip.name] ?? {}, loop = m.loop ?? (name === 'guard' || name === 'block' || /^(step|down)_/.test(name));
        const c = retargetClip(h, clip, clip.name, { loop }, undefined, rig);
        if (!c) continue;
        const far = m.travel ? Math.hypot(m.travel[0], m.travel[2]) : 0, tr = m.travel && far > 0.05 ? m.travel : null, [w0, w1] = m.travel_window_s ?? [0, c.dur];
        const pose = (r: Rig, t: number) => {
          c.pose(r, t);
          if (tr) { const s = travelled(w0, w1, t * c.dur) * k; r.root.x -= tr[0] * s; r.root.z -= tr[2] * s; }
          r.fk();
        };
        const hand = m.strike_hand === 'left' ? 0 : 1, floor = /^(knockdown|getup|down|ko)_/.test(name);
        const peak = /^dodge_(slip|duck)/.test(name) && m.active_s ? Math.min(m.active_s[0] + 0.08, m.active_s[1]) : 0;
        const impact = peak || (loop || (name.startsWith('guard_') && name !== 'guard_break') || name.startsWith('dodge_') || name.startsWith('getup_') ? 0 : m.impact_s ?? (generated(name as BrawlClip)?.impact ?? 0.1));
        pose(rig, Math.min(1, impact / c.dur));
        const windup = m.windup_s ?? 0;
        const take: Take = {
          dur: c.dur, loop, windup, impact, hand, reach: m.strike_hand ? Math.hypot(rig.at[fing(hand)].x, rig.at[fing(hand)].z) : 0, recorded: true,
          floor, shelled: (m.start_pose === 'melee_block' && m.end_pose === 'melee_block') || undefined, speed: m.speed_mps ? m.speed_mps * k : undefined, pose,
          timing: { seconds: c.dur, windup, impact, chain: m.chain_s ?? m.combo_s, recover: m.recover_s, stand: m.stand_s },
          travel: tr ? { dist: far * k, from: w0, to: w1, way: [tr[0] / far, tr[2] / far] } : undefined,
        };
        if (m.end_pose?.startsWith('melee_down_') && !loop) then.set(take, m.end_pose.slice(6));
        got.set(name, take);
      }
      for (const [take, n] of then) take.after = got.get(n);
      for (const [n, take] of got) this.rec.set(n, take);
      this.spare.clear();
      void A.release?.(e.id);
    }
  }
}
