import type { Listed } from '../../peaceful-missions/intro.ts';

export const INVITE_PIP = 'Let Pip run with you';
export const WAIT_PIP = 'Wait here, Pip';
const exactly = (t: string) => new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

export const PIP_STEPS: Listed[] = [
  { id: 'orient-invite-pip', what: 'Invite Pip to run the course with you', match: exactly(INVITE_PIP), mission: /^explore-compass$/, verdict: 'friendly' },
  { id: 'orient-wait-pip', what: 'Ask Pip to wait', match: exactly(WAIT_PIP), mission: /^explore-compass$/, verdict: 'friendly' },
];
