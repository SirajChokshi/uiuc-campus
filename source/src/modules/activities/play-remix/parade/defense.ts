import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import { BAD, GOOD } from '../../packs/jobs/panel.ts';
import { clamp, ease, mix } from '../../packs/jobs/rules.ts';
import type { Shift } from '../../packs/jobs/shift.ts';
import { GOLD, MARSHAL, type Float, type Pickup } from './api.ts';
import type { FloatLook, Look, Looks, Sounds } from './looks.ts';
import type { Scenery } from './scenery.ts';

export interface Guarded extends Float { hp: number; pranked: boolean; bare: boolean; out: boolean; look: FloatLook; hitAt: number; mess?: THREE.Object3D; top?: Pickup }

interface Item extends Pickup { r: number; color: string; take: () => void; owner?: object; may?: () => boolean; gem: boolean; tossed: number }

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export class Defense {
  sh: Shift<unknown>; looks: Looks; snd: Sounds; scene: Scenery; bite: number;
  items: Item[] = []; lost = 0; taken = 0;
  onLost?: (f: Guarded) => void;
  private said = -99;
  constructor(sh: Shift<unknown>, looks: Looks, scene: Scenery, bite: number, snd: Sounds) { this.snd = snd; this.sh = sh; this.looks = looks; this.scene = scene; this.bite = bite; }

  hurt(f: Guarded, amount: number, why?: string) {
    if (f.out || amount <= 0) return;
    const d = amount * this.bite, now = this.sh.s.elapsed, was = f.hp;
    f.hp = clamp(f.hp - d); this.taken += was - f.hp;
    if (now - f.hitAt > 1.2) {
      f.hitAt = now;
      for (const c of f.crew) c.act('startle');
      this.sh.burst('confetti', this.sh.s.ground(f.at, 3), { count: 40, scale: 1.2, color: '#8a3ffc' });
      if (why && now - this.said > 5) { this.said = now; this.sh.panel.callout(why, BAD, f.hp > 0.97 ? cap(f.name) : `${cap(f.name)} · ${Math.round(f.hp * 100)}%`, true); }
      this.snd.play('hurt', 0.8, f.v.position);
    }
    if (f.hp <= 0) this.lose(f);
  }
  repair(f: Guarded, amount: number) { if (!f.out) f.hp = clamp(f.hp + amount); }

  private lose(f: Guarded) {
    f.out = true; this.lost++;
    if (f.top) f.top.remove();
    this.sh.alarm('Float wrecked!', `${cap(f.name)} is out of the parade`, 'buzzer'); this.snd.play('wreck', 0.8);
    this.sh.say(MARSHAL, `${cap(f.name)} is done for! Protect the others!`);
    for (const c of f.crew) c.play('cower', 'idle');
    this.onLost?.(f);
  }

  prank(f: Guarded, on = true) {
    if (f.out || f.pranked === on) return;
    f.pranked = on; f.look.setPranked(on);
    if (on) {
      this.sh.burst('confetti', this.sh.s.ground(f.at, 3), { count: 120, scale: 1.8, color: '#8a3ffc' });
      this.sh.panel.callout('Float pranked!', '#b07cff', 'Pull alongside and clean it off');
      this.snd.play('prank', 1, f.v.position);
      if (!f.look.real) { f.mess ??= this.looks.make('balloons'); f.mess.scale.setScalar(0.6); f.mess.position.set(0.8, f.look.deck, 2.2); f.look.root.add(f.mess); }
    } else {
      f.mess?.removeFromParent();
      this.sh.cheerUp('Squeaky clean!'); this.snd.play('clean');
    }
  }

  knock(f: Guarded, to: XZ): Pickup | null {
    if (f.out || f.bare) return null;
    f.bare = true;
    const top = f.look.detach();
    const o = new THREE.Group(); o.name = 'jobs-topper';
    if (top) o.add(top); else o.userData.gem = true;
    const back = () => f.look.reattach();
    const p = this.pickup(o, to, () => {
      f.bare = false; f.top = undefined; back(); this.repair(f, 0.1);
      this.sh.cheerUp('Topper back on!', cap(f.name)); this.snd.play('good');
    }, { color: GOLD, r: 5 });
    const it = p as Item, drop = it.remove, n = ++it.tossed;
    it.remove = () => { if (!it.taken) back(); drop(); f.top = undefined; };
    it.forfeit = () => { drop(); f.top = undefined; };
    f.top = p;
    const a = this.sh.s.ground(f.at, f.look.deck + 1), b = o.position.clone();
    this.sh.stage.animate(0.9, (k) => { if (it.carried || it.tossed !== n) return; const u = ease(k); o.position.set(mix(a.x, b.x, u), mix(a.y, b.y, u) + Math.sin(u * Math.PI) * 3, mix(a.z, b.z, u)); });
    this.sh.alarm('Topper knocked off!', 'Drive over it to put it back', 'notify'); this.snd.play('topper');
    return p;
  }

  pickup(what: Look | THREE.Object3D, at: XZ, take: () => void, o: { color?: string; r?: number; owner?: object; may?: () => boolean } = {}): Pickup {
    const obj = typeof what === 'string' ? this.looks.make(what, at[0] * 7) : what;
    this.scene.place(obj, at, at[1]);
    const it: Item = { at, o: obj, taken: false, carried: false, tossed: 0,
      drop: (p) => { const g = this.sh.s.ground(p); it.at = p; it.carried = false; it.tossed++; obj.position.set(g.x, g.y, g.z); }, forfeit: () => it.remove(), r: o.r ?? 4.5, color: o.color ?? GOLD, take, owner: o.owner, may: o.may, gem: !!obj.userData.gem || (typeof what === 'string' && !this.looks.has(what)), remove: () => { it.taken = true; obj.removeFromParent(); this.items = this.items.filter((q) => q !== it); } };
    this.items.push(it);
    return it;
  }
  clear(owner?: object) {
    for (const it of [...this.items]) if (!owner || it.owner === owner) {
      it.taken = true; this.items = this.items.filter((q) => q !== it);
      this.sh.stage.animate(0.5, (k) => it.o.scale.setScalar(Math.max(0.01, 1 - k)), () => it.o.removeFromParent());
    }
  }

  tick() {
    if (!this.items.length) return;
    const me = this.sh.here;
    for (const it of this.items) if (!it.taken && !it.carried && dist(it.at, me) < it.r && (!it.may || it.may())) {
      it.taken = true; this.items = this.items.filter((q) => q !== it);
      this.sh.pop(it.at, it.color); this.snd.play('pickup');
      it.take();
      const o = it.o, v = this.sh.ride, a = o.position.clone();
      if (o.parent) this.sh.stage.animate(0.3, (k) => { o.position.set(mix(a.x, v.position.x, k), mix(a.y, v.position.y + 1, k), mix(a.z, v.position.z, k)); o.scale.setScalar(Math.max(0.01, 1 - k)); }, () => o.removeFromParent());
      return;
    }
  }
  paint(fx: Markers) {
    for (const it of this.items) {
      const d = dist(it.at, this.sh.here);
      if (d > 160) continue;
      if (!it.carried) this.sh.beacon(it, it.at, Math.min(3, it.r), it.color, 'collectibles', false);
      if (it.gem) fx.gem(it.o.position.x, it.o.position.y, it.o.position.z, d < 25);
    }
  }
  nearest(color?: string) { let b: Item | undefined, d = Infinity; for (const it of this.items) { const e = dist(it.at, this.sh.here); if (e < d && !it.carried && (!color || it.color === color)) { d = e; b = it; } } return b; }
}
export const AMMO = GOOD;
