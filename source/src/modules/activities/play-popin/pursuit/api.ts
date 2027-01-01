import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';

export const CASE_KINDS = ['speeder', 'dodger', 'getaway', 'split', 'stakeout', 'sting', 'finale'] as const;
export type CaseKind = (typeof CASE_KINDS)[number];
export const isCaseKind = (k: unknown): k is CaseKind => CASE_KINDS.includes(k as CaseKind);

export type Setting = 'strip' | 'avenue' | 'lanes' | 'lot' | 'quad' | 'landmark';
export type Reach = 'near' | 'mid' | 'far';
export type DriveStyle = 'straight' | 'twisty' | 'direct';

export type Phase = 'idle' | 'approach' | 'watch' | 'tail' | 'wait' | 'choose' | 'chase' | 'foot';

export type StopHow = 'pit' | 'pin' | 'box' | 'wreck' | 'roadblock' | 'backup' | 'ambush' | 'trap' | 'caught' | 'foot';

export type SuspicionLevel = 'calm' | 'wary' | 'alarmed' | 'spotted';
export type MarkKind = 'suspect' | 'accomplice' | 'hideout' | 'meetup' | 'post' | 'trap' | 'roadblock' | 'backup' | 'runner';

export interface PursuitMark { readonly id: string; readonly kind: MarkKind; readonly at: XZ; readonly label: string; readonly color: string }

export interface SuspectView {
  readonly name: string;
  readonly vehicle: Vehicle;
  readonly at: XZ;
  readonly integrity: number;
  readonly gap: number;
  readonly chased: boolean;
}

export interface PursuitView {
  readonly level: number;
  readonly index: number;
  readonly count: number;
  readonly kind: CaseKind | null;
  readonly title: string;
  readonly place: string;
  readonly setting: Setting | null;
  readonly phase: Phase;
  readonly phaseTime: number;
  readonly target: SuspectView | null;
  readonly runner: { readonly name: string; readonly at: XZ; readonly gap: number; readonly stamina: number } | null;
  readonly suspects: readonly SuspectView[];
  readonly route: readonly XZ[];
  readonly escape: number;
  readonly suspicion: { readonly value: number; readonly level: SuspicionLevel; readonly glancing: boolean; readonly near: number; readonly far: number } | null;
  readonly timing: { readonly label: string; readonly value: number; readonly from: number; readonly to: number } | null;
  readonly backup: { readonly left: number; readonly max: number; readonly ready: boolean; readonly active: boolean };
  readonly leads: number;
  readonly alarms: number;
  readonly escapes: number;
  readonly marks: readonly PursuitMark[];
}

export interface PursuitService {
  readonly view: PursuitView | null;
}

export interface CaseRef { index: number; count: number; kind: CaseKind }

declare module '../../../../core/types.ts' {
  interface Services { pursuit: PursuitService; }
  interface GameEvents {
    'pursuit:start': { level: number; kinds: CaseKind[] };
    'pursuit:end': { success: boolean; caught: number; escaped: number };
    'pursuit:case': CaseRef & { title: string; suspect: string; place: string; setting: Setting; reach: Reach; distance: number; at: XZ };
    'pursuit:phase': CaseRef & { phase: Phase; from: Phase };
    'pursuit:choice': CaseRef & { choice: string; option: string; good?: boolean };
    'pursuit:suspicion': CaseRef & { value: number; level: SuspicionLevel; glancing: boolean; vehicle: Vehicle };
    'pursuit:timing': CaseRef & { what: string; result: 'open' | 'early' | 'perfect' | 'late' };
    'pursuit:roadblock': CaseRef & { state: 'called' | 'set' | 'hit' | 'evaded' | 'cleared'; at: XZ; left: number };
    'pursuit:backup': CaseRef & { state: 'called' | 'joined' | 'left'; vehicle: Vehicle | null };
    'pursuit:trick': CaseRef & { trick: string; vehicle: Vehicle };
    'pursuit:losing': CaseRef & { losing: boolean };
    'pursuit:bail': CaseRef & { suspect: string; vehicle: Vehicle; at: XZ; toward: string };
    'pursuit:caught': CaseRef & { suspect: string; how: StopHow; vehicle: Vehicle | null; at: XZ; seconds: number };
    'pursuit:escaped': CaseRef & { suspect: string; why: string };
    'pursuit:lead': CaseRef & { leads: number; alarms: number; change: 'lead' | 'alarm'; why: string };
    'pursuit:closed': CaseRef & { caught: boolean; how: StopHow | null; score: number; seconds: number };
  }
}
