import type { XZ } from '../../core/data.ts';
import type { AnchorPlace, Guidance } from '../indoorlife/api.ts';
import type { CaseyNow } from './companions/casey.ts';

export interface Indoors {
  level?: number;
  y?: number;
  buildingId?: string;
}

export interface ActivityInfo extends Indoors {
  id: string; name: string; kind: string; description: string; at: XZ; reward: number; done: boolean;
  repeatable?: boolean;
  color?: string;
  completions?: number;
  dynamic?: boolean;
  bestTime?: number;
  medal?: Medal;
}
export interface Objective extends Indoors {
  title: string; text: string; target?: XZ; timeLeft?: number; progress?: string;
  path?: readonly XZ[];
  course?: readonly XZ[];
  walk?: readonly XZ[];
}
export interface IndoorGuide {
  place: AnchorPlace;
  guidance: Guidance;
  name?: string;
  color?: string;
  chosen?: boolean;
}
export interface IndoorTarget {
  name: string; at: XZ; level: number;
  floor: string;
  shop?: string;
  roomId?: string;
  via?: { at: XZ; level: number };
  path?: XZ[];
}
export interface IndoorShop { id: string; name: string; kind: string;   trade?: string; place: AnchorPlace }
export interface DiscoveryInfo {
  id: string; name: string; group: string; description: string; found: boolean;
  at?: XZ; place?: string;
  hint?: string;
  held?: boolean;
  time: string;
  available: boolean;
}
export interface InventoryItem { id: string; name: string; count: number; effect: string; usable: boolean;   idle?: string }
export interface ShopInfo { id: string; name: string; kind: string; category: string; at: XZ;   about?: string }
export interface ActiveEffect { name: string; timeLeft: number; duration: number }
export type Medal = 'bronze' | 'silver' | 'gold';
export interface Reputation {
  level: number; title: string; points: number;
  from: number; next?: number;
  payBonus: number;
}

export interface ActivitiesService {
  caseyNow?(): CaseyNow | null;
  readonly list: readonly ActivityInfo[];
  readonly objective: Objective | null;
  start(id: string, opts?: { travel?: boolean }): void;
  allowed?(m: string | { id: string; kind?: string; name?: string; description?: string }): boolean;
  abandon(): void;
  pay(amount: number, reason: string): boolean;
  earn(amount: number, reason: string): void;

  readonly active?: ActivityInfo | null;
  readonly holdsTravel?: boolean;
  readonly enRoute?: boolean;
  readonly collectibles?: { found: number; total: number };
  readonly inventory?: readonly InventoryItem[];
  readonly effects?: readonly ActiveEffect[];
  readonly shops?: readonly ShopInfo[];
  readonly indoorGuide?: IndoorGuide | null;
  guideIndoors?(to: IndoorTarget | null): boolean;
  readonly canGuideIndoors?: boolean;
  readonly indoorShops?: readonly IndoorShop[];
  useItem?(id: string): boolean;
  openShop?(businessId: string): void;
  shopStatus?(businessId: string): string | undefined;
  openMenu?(): void;
  openBackpack?(): void;
  readonly discoveries?: readonly DiscoveryInfo[];
  openJournal?(): void;
  retry?(): boolean;
  readonly retryable?: ActivityInfo | null;
  readonly reputation?: Reputation;
  addReputation?(points: number, reason: string): void;
  openProgress?(): void;
  studyDetail?(studied: number): string;
  study?(studied: number): string;
  readonly suggestion?: ActivityInfo | null;
}

declare module '../../core/types.ts' {
  interface Services { activities: ActivitiesService; }
  interface GameEvents {
    'activity:start': { activity: ActivityInfo };
    'activity:end': { activity: ActivityInfo; success: boolean; medal?: Medal;   cause?: 'won' | 'failed' | 'quit' | 'swapped' | 'down' };
    'activity:result': { activity: ActivityInfo; pay: number; time: number; medal?: Medal; reputation: number };
    'activity:levelup': { level: number; title: string };
    'activity:tip': { activity: ActivityInfo; stars: number; tip: number };
    'money:change': { delta: number; total: number; reason: string };
    'activity:checkpoint': { activity: ActivityInfo; index: number; total: number };
    'activity:collected': { id: string; found: number; total: number };
    'activity:discovered': { id: string; name: string; found: number; total: number };
    'shop:purchase': { businessId: string; item: string; price: number };
  }
}
