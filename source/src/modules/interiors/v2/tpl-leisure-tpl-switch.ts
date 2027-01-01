import type { Template } from './tpl-leisure-templates.ts';

export type Group = 'ballroom' | 'halls' | 'fitness' | 'studios' | 'cinema' | 'theatre';

export const SWITCHES: Record<Group, boolean> = {
  ballroom: true,
  halls: true,
  fitness: true,
  studios: true,
  cinema: true,
  theatre: true,
};

export const EXCEPT = new Set<Template>();

export const GROUP: Record<Template, Group> = {
  ballroom: 'ballroom',
  fellowship: 'halls', community: 'halls', conference: 'halls', clubhouse: 'halls', parlor: 'halls', party: 'halls', show: 'halls', kids: 'halls',
  gym: 'fitness', weights: 'fitness', cardio: 'fitness', therapy: 'fitness', gymnastics: 'fitness', adapted: 'fitness',
  dance: 'studios', yoga: 'studios', cycle: 'studios', dojo: 'studios',
  cinema: 'cinema',
  playhouse: 'theatre', auditorium: 'theatre', boards: 'theatre', chancel: 'theatre',
};

export const enabled = (t: Template) => SWITCHES[GROUP[t]] && !EXCEPT.has(t);
