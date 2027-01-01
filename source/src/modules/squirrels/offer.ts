
export const OFFER_PRIORITY = -10;
export const OFFER_RADIUS = 3;

interface P { x: number; z: number }

export class Manners {
  private partner: { position: P } | null = null;
  private until = -1; private quiet = -1;

  talking(who: { position: P } | null, now: number) { this.partner = who; this.until = now + 14; this.quiet = now + 4; }

  update(now: number, me: P, other: boolean, pressed: boolean, talker: boolean) {
    if (this.partner) {
      const p = this.partner.position;
      if (now > this.until || Math.hypot(p.x - me.x, p.z - me.z) > 3.6) this.partner = null;
      else if (other && pressed) this.until = now + 14;
    }
    if (talker || (other && pressed)) this.quiet = Math.max(this.quiet, now + 4);
    else if (other) this.quiet = Math.max(this.quiet, now + 0.6);
  }

  clear(now: number) { return !this.partner && now >= this.quiet; }
  reset() { this.partner = null; this.until = this.quiet = -1; }
}
