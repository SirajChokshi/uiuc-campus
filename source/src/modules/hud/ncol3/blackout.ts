import type { Ctx } from '../../../core/types.ts';

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const CAUSES: Record<string, readonly string[]> = {
  fall: ['Gravity won that one', 'That was further down than it looked', 'The ground came up fast'],
  vehicle: ['Look both ways next time', 'The car had the right of way', 'Pedestrian 0, traffic 1'],
  crash: ['Walk it off. Later.', 'That landing was not in the manual', 'Should have braked sooner'],
  bailout: ['Next time, stop the car first', 'Tucking and rolling has limits'],
  fight: ['Down for the count', 'Lights out', 'Should have kept your guard up'],
};
const OTHER = ['Lights out for a while', 'Time for a lie-down'];

export function causeLine(source: string | undefined, n: number) {
  const k = source === 'eject' ? 'crash' : source ?? '';
  const list = Object.hasOwn(CAUSES, k) ? CAUSES[k] : OTHER;
  return list[Math.abs(Math.floor(n)) % list.length];
}

export const WAKING = 2.6;

export const closing = (t: number) => 0.6 * ease(0.3, 2.4, t);
export function opening(t: number) {
  const u = t / WAKING;
  return clamp(1 - 0.55 * ease(0.1, 0.38, u) + 0.3 * ease(0.38, 0.5, u) - 0.75 * ease(0.52, 1, u));
}

export class Blackout {
  private host: HTMLElement;
  private el: HTMLElement | null = null;
  private lids!: HTMLElement;
  private state: 'off' | 'out' | 'held' | 'wake' = 'off';
  private t = 0;
  private source: string | undefined;
  private hurtAt = -9;
  private count = 0;
  shut = 0;

  constructor(host: HTMLElement) { this.host = host; }

  hurt(source: string | undefined, now: number) { this.source = source; this.hurtAt = now; }
  down(now: number) {
    this.state = 'out'; this.t = 0;
    return causeLine(now - this.hurtAt < 1 ? this.source : undefined, this.count++);
  }
  wake() { if (this.state === 'out') { this.state = 'held'; this.t = 0; } }

  update(dt: number, covered: boolean, hurry = false) {
    if (this.state === 'off') return false;
    let began = false;
    this.t += dt;
    if (this.state === 'out') this.paint(closing(this.t));
    else if (this.state === 'held') {
      if (covered && this.t < 15) this.paint(1);
      else { this.state = 'wake'; this.t = 0; this.paint(1); began = true; }
    } else {
      if (hurry) this.t += dt * 1.5;
      if (this.t >= WAKING) { this.state = 'off'; this.paint(0); } else this.paint(opening(this.t));
    }
    return began;
  }

  private paint(k: number) {
    this.shut = k;
    if (!this.el) {
      if (k <= 0) return;
      const mk = (css: string) => { const e = document.createElement('div'); e.style.cssText = `position:absolute;pointer-events:none;${css}`; return e; };
      this.el = mk('inset:0;overflow:hidden');
      this.el.dataset.blackout = '';
      this.lids = mk('left:-50%;top:-50%;width:200%;height:200%;will-change:transform,opacity;background:radial-gradient(closest-side,transparent 22%,rgba(8,6,10,.85) 34%,#08060a 42%)');
      this.el.append(this.lids);
      this.host.prepend(this.el);
    }
    this.el.style.display = k > 0.002 ? '' : 'none';
    if (k <= 0.002) return;
    const o = (1 - k) ** 1.6;
    this.lids.style.transform = `scale(${(1.1 + 1.5 * o).toFixed(3)},${(0.5 + 2.1 * o).toFixed(3)})`;
    this.lids.style.opacity = clamp(k * 4).toFixed(3);
  }
}

export function blackouts(ctx: Ctx, host: HTMLElement) {
  const B = new Blackout(host), { capture, params } = ctx.config, shown = !capture || params.has('blackout');
  ctx.events.on('player:damaged', (e) => B.hurt(e.source, ctx.time));
  ctx.events.on('player:respawn', () => B.wake());
  return {
    down: () => B.down(ctx.time),
    update(dt: number, covered: boolean) {
      if (!shown || !(dt > 0)) return;
      const P = ctx.services.player;
      if (!P || !B.update(dt, covered, B.shut > 0 && Math.hypot(P.velocity.x, P.velocity.z) > 1)) return;
      if (P.mode === 'foot' && !P.performing) P.character?.oneShot?.('shake_head', { upper: true, seconds: 1.6 });
    },
  };
}
