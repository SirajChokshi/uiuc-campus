import type { V3 } from '../../core/physics.ts';
import { pronounsOf, type Gender, type GenderVoice, type Persona, type Pronouns } from '../characters/api.ts';
import { keptOn, pedGender, pedPersona, stamped } from './people-pdata9/persona.ts';
import type { Anim, Appearance } from '../characters/api.ts';
import type { ActorControl } from './actors/host.ts';
import type { NpcOptions, Ped, Reaction } from './api.ts';
import type { Channel } from './density.ts';
import type { Way } from './footing/footing.ts';
import type { Through } from './bugpeds/through.ts';
import type { WEdge } from './network.ts';
import type { Mind } from './reactions/mind.ts';
import type { Slot, Spot } from './spots.ts';

export type State = 'walk' | 'wait' | 'cross' | 'idle' | 'sit' | 'chat' | 'phone' | 'greet' | 'dodge' | 'flee' | 'cower' | 'hit' | 'down' | 'npc';

export interface Group { members: Agent[]; leader: Agent }

export interface Npc {
  yaw: number; anim: Anim; opts: NpcOptions;
  indoor: boolean; building?: string;
  greeted: number; look: number; hidden: boolean; react: number; reactAnim: Anim;
    shift?: number; gesture?: number;
    actor?: ActorControl;
}

export class Agent implements Ped {
  id: number;
  position: V3 = { x: 0, y: 0, z: 0 };
  velocity: V3 = { x: 0, y: 0, z: 0 };
  state: State = 'walk';
  yaw = 0;
  face = 0;
  name?: string;
  private worn: Appearance;
  get look() { return this.worn; }
  set look(l: Appearance) { this.worn = keptOn(this, this.worn, l); }
  become(l: Appearance) { if (Object.hasOwn(this, 'look')) this.look = l; else this.worn = l; }
  owned(l: Appearance) { this.worn = l; }
  get gender(): Gender { return pedGender(this); }
  set gender(_g: Gender) {}
  get role(): string | undefined { return this.worn.role; }
  set role(_r: string | undefined) {}
  get pronouns(): Pronouns { return pronounsOf(pedGender(this)); }
  get voice(): GenderVoice { return pedPersona(this).voice; }
  get persona(): Persona { return pedPersona(this); }
  anim: Anim = 'idle';
  speed = 0;
  ch: Channel = 'home';

  edge: WEdge | null = null;
  dir = 1;
  s = 0;
  next: WEdge | null = null;
  lane = 0.7;
  avoid = 0;
  veer = 0;
  hold = 0;
  yield = 1;
  passSide = 0;
  waitX = 0; waitZ = 0;
  think = 0;
  berth = 0;
  berthT = 0;
  pace = 1.4;
  jogger = false;
  goal: { x: number; z: number; then: 'route' | 'spot' | 'door' | 'via';
    next?: { x: number; z: number }; free?: string;
      way?: Way } | null = null;
  adrift = 0;
  unstuck = -100;
  refused = -100;
  visited = false;

  passage: Through | null = null;

  group: Group | null = null;
  slotX = 0; slotZ = 0;
  formX = 0; formZ = 0;

  spot: Spot | null = null;
  slot: Slot | null = null;
  resume: State = 'walk';

  timer = 0;
  saved = 0;
  fidget = 0;
  threatX = 0; threatZ = 0;
  dodgeX = 0; dodgeZ = 0;
  react = -1;
  nerve = 0.4;
  timid = false;
  airborne = false;
  floorY = 0;
  hits = 0;
  lastHit = -10;
  lastSaid = -100;
  cheer = 0;
  stuck = 0;
  checkX = 0; checkZ = 0; checkT = 0;
  acc = 0;
  ground = 0; gx = 1e9; gz = 0; raised = false;
  coast = false; coastX = 0; coastZ = 0; coasted = 0;
  dist = 0;
  alive = true;
  sheltered = false;
  npc: Npc | null = null;
  view: unknown = null;
  mind: Mind | null = null;
  far = -1;
  get reaction(): Reaction | undefined { const r = this.mind?.act; return r && r.show === this.state ? r.kind : undefined; }

  get grounded() { return this.state === 'sit' && this.spot?.kind === 'lawn'; }

  constructor(id: number, look: Appearance) { this.id = id; this.worn = stamped(look); }
}
