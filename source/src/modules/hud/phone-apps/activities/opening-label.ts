import type { XZ } from '../../../../core/data.ts';
import type { ActivityInfo } from '../../../activities/api.ts';
import { opening } from '../../../activities/free-roam/api.ts';
import { waitingAt } from '../../../activities/free-roam/waiting.ts';
import { onDemand } from '../../places.ts';

export const caseyOf = (activities: object | undefined, a: ActivityInfo): XZ | null => (a.kind === 'intro' && !a.done ? waitingAt(activities) : null);

export const anywhere = (activities: object | undefined, a: ActivityInfo) => onDemand(a) && !caseyOf(activities, a);

export const openingHeading = () => (opening.saved() ? 'Continue' : 'Get started');

export const leadHeading = (a: ActivityInfo, lead: boolean) => (a.kind === 'intro' ? openingHeading() : lead ? 'Next in the story' : 'Picked for you');
