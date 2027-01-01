import { BINDINGS, type Action, type Input } from '../../../core/input.ts';
import { layout } from '../../../core/keys/layout.ts';

type Device = Pick<Input, 'controls' | 'usingPad'> & Partial<Pick<Input, 'locked' | 'lockRefused'>>;
type Veto = (a: Action, fresh: boolean) => boolean;
const CODES: readonly string[] = [...BINDINGS.attack, 'Mouse0'];
export const SETTLE = 0.8;

export const holdsTrigger = (input: Device) => !!input.controls && (input.usingPad || !!input.locked);

interface Lease { was: Veto | undefined; mine: Veto; on: boolean }
const leases = new WeakMap<Input, Lease>();

export class Trigger {
  private input: Input;
  private ctx: { input: Input; time: number };
  private lease: Lease | null = null;
  private ended = Infinity;

  constructor(ctx: { input: Input; time: number }) { this.ctx = ctx; this.input = ctx.input; }

  take() {
    const input = this.input;
    if (!input?.controls || this.lease) return;
    const old = leases.get(input);
    if (old) this.give(old);
    const was = input.veto;
    const lease: Lease = { was, on: true, mine: (a, fresh) => {
      if (lease.on && a === 'attack') {
        if (this.ctx.time - this.ended < SETTLE) return true;
        if (!fresh && !CODES.some((c) => input.keyPressed(c))) return true;
        this.give(lease);
      }
      return !!was?.(a, fresh);
    } };
    this.lease = lease;
    leases.set(input, lease);
    input.veto = lease.mine;
  }

  end() {
    if (!this.lease || this.ended < Infinity) return;
    this.ended = this.ctx.time;
    for (const c of CODES) if (this.input.keyDown(c)) this.input.release(c);
  }

  private give(l: Lease) {
    l.on = false;
    if (this.input.veto === l.mine) this.input.veto = l.was;
    if (leases.get(this.input) === l) leases.delete(this.input);
  }

  private read(fresh: boolean) {
    const l = this.lease, i = this.input;
    if (!l?.on || this.ended < Infinity) return false;
    if (!i.usingPad && i.lockRefused && !layout.keyOf('attackKey')) return false;
    if (i.veto !== l.mine) return fresh ? i.pressed('attack') : i.held('attack');
    i.veto = l.was;
    try { return fresh ? i.pressed('attack') : i.held('attack'); } finally { i.veto = l.mine; }
  }
  pressed() { return this.read(true); }
  held() { return this.read(false); }
}
