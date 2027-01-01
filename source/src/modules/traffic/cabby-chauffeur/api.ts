import type { XZ } from '../../../core/data.ts';
import type { Vehicle } from '../../vehicles/api.ts';

export interface KerbStop {
  x: number; y: number; z: number; yaw: number;
  side: 1 | -1;
  kerb: XZ;
}

export interface ChauffeurAsk {
  from: XZ;
  yaw?: number;
  v?: Vehicle;
  to: XZ;
  near?: XZ;
  arrive?: number;
}

export interface ChauffeurPlan {
  metres: number;
  seconds: number;
  yaw: number;
  turns: boolean;
  stop: KerbStop;
  path: readonly XZ[];
}

export interface ChauffeurDrive {
  readonly plan: ChauffeurPlan;
  readonly done: Promise<boolean>;
  left(): { metres: number; seconds: number };
}

export interface Chauffeur {
  plan(ask: ChauffeurAsk): ChauffeurPlan | null;
  drive(v: Vehicle, ask: Omit<ChauffeurAsk, 'from' | 'yaw' | 'v'>): ChauffeurDrive | null;
  pullOver(v: Vehicle): ChauffeurDrive | null;
  has(v: Vehicle): boolean;
  starts(to: XZ, o?: { arrive?: number; near?: XZ; least?: number; most?: number }): { x: number; y: number; z: number; yaw: number; seconds: number }[];
  stopAt(to: XZ, near?: XZ, v?: Vehicle): KerbStop | null;
}
