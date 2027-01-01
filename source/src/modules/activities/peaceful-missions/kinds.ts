export type Rough = 'fight' | 'theft' | 'chase' | 'getaway' | 'raid' | 'harm';
export type Verdict = 'friendly' | Rough;
export interface Mission { id: string; kind?: string; name?: string; description?: string }
export type Table = Record<string, Verdict>;
export interface StepRule { match: RegExp; verdict: Verdict; mission?: RegExp }
