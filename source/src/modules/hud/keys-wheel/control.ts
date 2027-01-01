import type { Input } from '../../../core/input.ts';
import type { Router } from '../../../core/keys/router.ts';
import { ACT, type Context } from '../../../core/keys/scheme.ts';
import type { Page, Slice } from '../../../core/keys/wheel.ts';
import { keyCommand, padCommand, type Command, type Opener } from './commands.ts';
import { Gate } from './gate.ts';
import { Model, sameScene, type Cue } from './model.ts';
import { chosenNow } from '../peaceful-wheel/index.ts';

const REFRESH = 0.25;
const SETTLE = 1.5;

export interface World {
  able(): boolean;
  seat(): unknown;
  slices(c: Context, page: Page): Slice[];
  cue(c: Cue, s?: Slice): void;
  refused(s: Slice): void;
  opened?(): void;
  closed?(): void;
}

export class Control {
  readonly model: Model;
  private input: Input;
  private R: Router;
  private world: World;
  private cmds: Command[] = [];
  private seat: unknown = null;
  private wait = 0;
  private settle = 0;
  private pointer: [number, number] | null = null;
  private tab = -1;

  constructor(input: Input, R: Router, world: World) {
    this.input = input; this.R = R; this.world = world;
    this.model = new Model({
      slices: (c, p) => world.slices(c, p),
      cue: (c) => {
        if (c === 'close') this.shut();
        world.cue(c, this.model.lit);
      },
      choose: (s) => {
        this.shut();
        const now = chosenNow(s, R.context, world.slices);
        if (!now) return;
        s = now;
        if (s.act) R.fire(s.act);
        try { s.run?.(); } catch (e) { console.warn('[controls] wheel', e); }
      },
      refused: (s) => { this.shut(); world.refused(s); },
    });
    new Gate(R, (id) => this.model.open && this.take(id), () => this.drop());
    const begin = input.beginFrame.bind(input);
    input.beginFrame = (dt) => {
      begin(dt);
      try { this.frame(dt); } catch (e) { console.warn('[controls] wheel', e); this.drop(); }
    };
  }

  get open() { return this.model.open; }

  private take(id: string | number) {
    if (this.input.blocked) return false;
    const w = this.model.inside, c = typeof id === 'number' ? padCommand(id, w) : keyCommand(id, w);
    if (!c) return false;
    this.cmds.push(c);
    return true;
  }

  click(button: number, tab = -1) {
    if (!this.model.open) return false;
    if (tab >= 0 && button === 0) { this.tab = tab; return true; }
    return this.take(`Mouse${button}`);
  }
  point(x: number, y: number) { if (this.model.open) this.pointer = [x, y]; }

  drop(quiet = true) {
    if (!this.model.open) return;
    this.model.close(quiet);
    this.shut();
  }

  private shut() {
    const R = this.R, a = R.aim;
    if (!R.wheeling) return;
    this.settle = a.sx || a.sy ? SETTLE : 0;
    R.wheeling = false;
    a.x = a.y = a.sx = a.sy = a.scroll = 0;
    this.cmds.length = 0; this.pointer = null; this.tab = -1; this.seat = null;
    this.world.closed?.();
  }

  check() {
    if (this.model.open && (!sameScene(this.model.context, this.R.context) || this.world.seat() !== this.seat || !this.world.able())) this.drop();
  }

  private frame(dt: number) {
    const I = this.input, R = this.R, m = this.model;
    if (!m.open) {
      if (this.settle > 0) {
        this.settle = I.stickX || I.stickY ? this.settle - dt : 0;
        if (this.settle > 0) I.stickX = I.stickY = 0;
      }
      const by: Opener | '' = I.pressed(ACT.wheel) ? 'wheel' : I.pressed(ACT.radioWheel) ? 'radioWheel' : '';
      if (by) this.start(by, R.context);
      return;
    }
    this.check();
    if (!m.open) return;
    if ((this.wait -= dt) <= 0 || m.context !== R.context) { this.wait = REFRESH; m.refresh(R.context); if (!m.open) return; }
    if (this.tab >= 0) { m.turnTo(this.tab); this.tab = -1; }
    if (this.pointer) { m.point(this.pointer[0], this.pointer[1]); this.pointer = null; }
    const a = R.aim, cmds = this.cmds;
    if (cmds.length) this.cmds = [];
    m.frame(dt, I.held(ACT[m.by]), a, cmds);
    a.x = a.y = a.scroll = 0;
  }

  private start(by: Opener, c: Context) {
    if (!this.world.able()) return;
    const I = this.input, R = this.R;
    if (!this.model.show(by, c, !I.held(ACT[by]))) return;
    this.seat = this.world.seat();
    this.wait = REFRESH; this.settle = 0; this.cmds = [];
    const a = R.aim;
    a.x = a.y = a.scroll = 0; a.sx = I.stickX; a.sy = I.stickY;
    I.lookX = I.lookY = I.wheel = I.stickX = I.stickY = 0;
    R.wheeling = true;
    this.world.opened?.();
  }
}
