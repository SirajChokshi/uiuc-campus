import type { How } from './runner.ts';

export const BOLT = ['Time for leg day!', 'Plan B: sneakers!', 'I’ve been training for this. Emotionally.', 'Catch me if you can! Kidding! Don’t!'];
export const TAUNT = ['Is this a chase or a campus tour?', 'My grandma jogs faster. She has a Fitbit!', 'Keep up! This counts as PE credit!', 'Too slow! I walk to 8 a.m. classes!'];
export const WAITING = ['Are you getting out or what?', 'You can’t drive on the grass! I asked!', 'Hello? Foot chase over here!'];
export const DODGE = ['Juke!', 'Too quick!', 'Intramural champion, baby!', 'Not today!'];
export const TRIP = ['Who put the ground there?', 'Untied lace! Time out!', 'I meant to do that!'];
export const TIRED = ['Why… is campus… so big?', 'I skipped every gym class!', 'My calves are filing a complaint.'];
export const SWERVE = ['Hey! Watch the shoes!', 'Pedestrian! I’m a pedestrian now!'];
export const TALK = ['Stop right there! It’s over.', 'Last warning! Give it up.', 'Nowhere left to run. Let’s talk.'];
export const AMBUSH = ['How did you get over there?!', 'That’s cheating! That’s geometry!'];
export const NAG = ['Out of the car! They won’t arrest themselves.', 'Use your legs. That’s what they’re for.'];
export const CUT_TIP = ['Cut across and head them off!', 'Take the shortcut. Beat them to the corner.'];
export const LOUD = ['The whole block heard that. So did their crew.', 'Subtle. Now every prankster on campus knows.'];
export const BUZZ = ['Easy! We chase them, we don’t mow the lawn.', 'Park it! That was way too close.'];

export const CAUGHT: Record<How, { title: string; note: string; bonus: number; pay?: number; lead?: string }> = {
  tackle: { title: 'Tackled!', note: 'Caught on foot', bonus: 0.1, pay: 0.08 },
  cutoff: { title: 'Cut off!', note: 'You beat them to the corner', bonus: 0.15, lead: 'Cut off their escape' },
  cornered: { title: 'Cornered!', note: 'Nowhere left to run', bonus: 0.1, lead: 'Cornered a runner' },
  talked: { title: 'Talked down!', note: 'They gave up without a fuss', bonus: 0.05, lead: 'Talked a runner down' },
};
