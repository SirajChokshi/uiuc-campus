import type { WorldData, XZ } from '../../../core/data.ts';
import type { Anim } from '../../characters/api.ts';
import type { Weather } from '../../render/api.ts';
import type { Agent } from '../agent.ts';
import type { SayKind } from '../api.ts';
import type { Reaction } from '../api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Topic } from '../chatter.ts';
import type { Channel } from '../density.ts';
import type { Quip } from '../flavor.ts';
import type { WEdge } from '../network.ts';
import type { Door, Spot } from '../spots.ts';

export interface Rolling { v: Vehicle; x: number; y: number; z: number; mx: number; mz: number; hw: number; hl: number; speed: number; player: boolean; small: boolean }

export interface Host {
  readonly data: WorldData;
  readonly weather: Weather;
  readonly max: number;
  readonly doors: readonly Door[];
  readonly spots: readonly Spot[];
  readonly cars: readonly Rolling[];
  steer(a: Agent, x: number, z: number, speed: number, dt: number): void;
  move(a: Agent, dt: number): void;
  halt(a: Agent, dt: number): void;
  rejoin(a: Agent): void;
  setEdge(a: Agent, e: WEdge, dir: number, s: number): void;
  flee(a: Agent, x: number, z: number, t: number): void;
  release(a: Agent): void;
  make(x: number, z: number, ch: Channel, m: Float32Array, role?: string | null): Agent;
  threshold(d: Door): boolean;
  quip(a: Agent, topic: Topic, chance: number): Quip | undefined;
  topic(a: Agent): Topic;
  inDanger(x: number, z: number): boolean;
  visible(x: number, z: number): boolean;
  stacked(x: number, z: number): boolean;
  trees(x: number, z: number, r: number): readonly { x: number; z: number; trunk: number }[];
  quiet(seconds: number): void;
}

export interface Tip { name: string; at: XZ;   note?: string; kind?: string }

export interface Outside {
  strike?(a: Agent, damage: number): boolean;
  jolt?(amount: number): void;
  chasing?(): boolean;
  invite?(): boolean;
  gesture?(a: Agent, anim: Anim, seconds: number): void;
  sound?(a: Agent | null, name: 'cheer' | 'clap' | 'applause' | 'shutter'): void;
  thank?(why: string): void;
  fame?(): number;
  light?(v: Vehicle): boolean;
  busy?(): boolean;
  shout?(a: Agent, text: string, kind: SayKind): void;
  caption?(a: Agent, who: string, text: string, hello: boolean): void;
  reacted?(a: Agent, what: Reaction): void;
  guide?(tip: Tip): void;
  guiding?(): boolean;
  food?(x: number, z: number): Tip[] | undefined;
  happenings?(x: number, z: number): Tip[];
}
