import { Euler, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { clamp, smooth } from './ride.ts';

export const DECK = { scale: 1.12, len: 0.81, wid: 0.21, flat: 0.25, concave: 0.011 };

export function deckRise(x: number, z: number) {
  const k = Math.max(0, Math.abs(z) - DECK.flat) / (DECK.len / 2 - DECK.flat);
  return 0.046 * k * k * (0.6 + 0.4 * k) * 1.15 + DECK.concave * (x / (DECK.wid / 2)) ** 2;
}

export interface DeckPose {
  deck: number;
  lift: number; tilt: number; across: number; bank: number; twist: number;
}

const e = new Euler(), q = new Quaternion(), v = new Vector3();

export class DeckFrame {
  readonly m = new Matrix4();
  readonly turn = new Quaternion();
  deck = 0.11;
  set(d: DeckPose) {
    this.deck = d.deck;
    this.turn.setFromEuler(e.set(d.tilt, d.across, d.bank, 'YXZ'));
    const mid = d.deck * 0.7;
    v.set(0, mid, 0).applyQuaternion(this.turn);
    v.y += d.lift;
    this.turn.multiply(q.setFromEuler(e.set(0, 0, d.twist)));
    this.m.makeRotationFromQuaternion(this.turn).setPosition(v).multiply(TMP.makeTranslation(0, -mid, 0));
    return this;
  }
  at(out: Vector3, along: number, across = 0, up = 0) {
    const s = DECK.scale, x = clamp(across / s, -0.1, 0.1), z = clamp(-along / s, -0.4, 0.4);
    return out.set(across, this.deck + deckRise(x, z) * s + up, -along).applyMatrix4(this.m);
  }
  slope(along: number) {
    const s = DECK.scale, z = clamp(-along / s, -0.38, 0.38);
    return (deckRise(0, z - 0.02) - deckRise(0, z + 0.02)) / 0.04;
  }
}
const TMP = new Matrix4();

export const STANCE_MAX = 0.31;

export interface Footing { along: number; yaw: number }

export function footing(lead: Footing, back: Footing, tilt: number, low: number, balance: number, open: number, grab: number) {
  const spread = 0.205 + clamp(low) * 0.02 + balance * 0.025, shift = clamp(-tilt * 0.45, -0.09, 0.09);
  lead.along = clamp(spread + shift + open * 0.01 - grab * 0.02, 0.1, STANCE_MAX);
  back.along = clamp(-spread - 0.03 + shift + grab * 0.03, -STANCE_MAX, -0.1);
  lead.yaw = 0.4 + smooth(0, 1, open) * 0.75;
  back.yaw = 0.12;
}
