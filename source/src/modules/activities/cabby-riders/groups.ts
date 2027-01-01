import { LOOKS, teller, wearing } from './story.ts';

const regular = teller('regular'), hurry = teller('hurry'), thrill = teller('thrill');

export const GROUPS = [
  regular('sorority-banner', 'Sorority banner', 'Carrying a rolled-up banner', [
    ['my sorority sisters are waiting on this banner', 'it is very long and very sparkly'],
    'Hi! Banner coming through!',
    'To {to}, please. The sisters are counting on me.',
    ['I painted every letter myself.', 'One of them is backwards. We call it style.', 'My big sister says nobody will notice.'],
    ['You saved banner night!', 'Thanks! Off to find tape.', 'The glitter is everywhere now.'],
    ['Honorary sorority driver.', 'Got the banner there.', 'Glitter rescue needed.'],
  ], { only: 'greek', role: 'sorority_member', look: wearing('#e0407a', 'student') }),
  regular('fraternity-grill', 'Fraternity cookout', 'Holding a stack of paper plates', [
    ['my fraternity brothers sent me for plates', 'i may have bought six hundred'],
    'Over here! Careful, they wobble.',
    'To {to}, please. The brothers are hungry.',
    ['We planned a small cookout.', 'Then we invited everyone we know.', 'I am now in charge of plates and morale.'],
    ['Come by for a burger!', 'Thanks! The cookout lives.', 'I counted every plate that fell.'],
    ['Earned a seat at the cookout.', 'Plates delivered.', 'Plates scattered.'],
  ], { only: 'greek', role: 'fraternity_member', look: wearing('#13294b', 'student') }),
  hurry('sorority-formal', 'Sorority formal', 'Holding a pair of fancy shoes', [
    ['sorority formal starts soon', 'the sisters are taking photos without me'],
    'Here! My shoes are still in my hand.',
    '{to}, please. I need to be in the front row.',
    ['We practiced this photo for a week.', 'I am the one holding the sign.', 'Without me it is just a lot of smiling.'],
    ['Front row, here I come!', 'Thanks! I made it.', 'I will be in the background.'],
    ['Got me into every photo.', 'Arrived just in time.', 'I am a blur in the back.'],
  ], { only: 'greek', role: 'sorority_member', look: wearing('#7a2fd0') }),
  hurry('fraternity-meeting', 'Chapter meeting', 'Checking the time every few seconds', [
    ['running late to my fraternity meeting', 'i have the only key to the snack closet'],
    'Hey! Key holder, right here.',
    '{to}, please. The brothers need those snacks.',
    ['I was elected snack chair.', 'It is a serious office.', 'There was a recount.'],
    ['The snack chair thanks you!', 'Thanks! Meeting saved.', 'I may be impeached.'],
    ['Kept the snack chair in office.', 'Made the meeting.', 'The brothers went hungry.'],
  ], { only: 'greek', role: 'fraternity_member', look: wearing('#2f7d6d', 'student') }),
  regular('team-trip', 'Team ride', 'Matching jerseys and one big bag', [
    ['the team is ready to go', 'we have one enormous bag'],
    'Team, over here!',
    'To {to}, please. We have a game plan.',
    ['We have been working on a new play.', 'It has a secret name.', 'The secret name is Waffle.'],
    ['You are part of the team now!', 'Thanks! Off to warm up.', 'We will stretch that off.'],
    ['Drove like a team captain.', 'Solid team ride.', 'Rough start to the season.'],
  ], { only: 'team', team: true, look: LOOKS.athlete, crew: LOOKS.athlete }),
  thrill('team-win', 'Team celebration', 'Still in uniform and cheering', [
    ['we won! the whole team is buzzing', 'take the fun way'],
    'Champions! Over here!',
    '{to}! The victory lap starts now!',
    ['Did you see that finish?', 'We practiced that all season.', 'I am going to watch the replay all night.'],
    ['Best victory lap ever!', 'Thanks! Still celebrating.', 'That took the shine off.'],
    ['Most valuable driver.', 'Good ride for the team.', 'Not the victory lap we wanted.'],
  ], { only: 'team', team: true, look: LOOKS.athlete, crew: LOOKS.athlete }),
];
