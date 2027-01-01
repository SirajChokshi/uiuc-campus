import { LOOKS, teller, wearing } from './story.ts';

const S = teller('vip');

export const VIP = [
  S('committees', 'Committee chair', 'Wearing a lanyard with authority', [
    ['Kindly arrive promptly.', 'I have a committee at the half hour.'],
    'Driver. A moment.',
    'I hear you’re good. {to}. Promptly, smoothly.',
    ['I sit on eleven committees.', 'This car is the quietest one.', 'I’ve moved to extend this ride. Motion fails.'],
    ['Superb. I’ll form a committee to praise you.', 'Satisfactory. Thank you.', 'This will be an agenda item.'],
    ['Approved unanimously.', 'Approved with minor revisions.', 'Tabled indefinitely.'],
  ], { look: LOOKS.sharp, say: { slow: 'Decorum, driver. Decorum.', late: 'I am expected. Pointedly.' } }),

  S('keynote', 'Keynote speaker', 'Mouthing an opening line', [
    ['I give the keynote shortly.', 'Please be swift and serene.'],
    'Ah. My ride.',
    '{to}, please. I give the keynote soon.',
    ['My topic is “The Art of Calm.”', 'I’m told it opens with a joke. I cut it.', 'Calm is not funny. Calm is scheduled.'],
    ['Exquisite. You may introduce me next year.', 'Adequate. Graciously done.', 'The Art of Calm is postponed.'],
    ['A keynote in vehicular form.', 'Competent. Lacked a thesis.', 'I have never been less calm.'],
  ], { look: LOOKS.prof, say: { ouch: 'I am calm. I am CALM.', slow: 'Serenity has a speed limit.' } }),

  S('donor', 'Big donor', 'Inspecting the nearest building', [
    ['A trustee recommended this service.', 'Do try to impress me.'],
    'You may collect me now.',
    'To {to}. Consider this an audition.',
    ['I donate to things that impress me.', 'Buildings. Benches. One memorable shrub.', 'Drive well and I may name a cup holder after you.'],
    ['Name a bench. It’s yours.', 'Competent. I’ll send a fruit basket.', 'I’m donating to buses.'],
    ['Worth endowing.', 'A modest pledge.', 'Funding withdrawn.'],
  ], { look: LOOKS.sharp, say: { ouch: 'That came out of your endowment!', stunt: 'I don’t fund this!' } }),

  S('chili-judge', 'Chili judge', 'Carrying a silver spoon', [
    ['Judging a chili cook-off today.', 'My palate requires a gentle arrival.'],
    'Promptly, please.',
    '{to}. Swiftly, but with dignity.',
    ['Forty chilis. One spoon.', 'Someone always sneaks in chocolate.', 'Someone always sneaks in regret.'],
    ['Flawless. Have an honorary ladle.', 'My palate thanks you.', 'You stirred me like a stew.'],
    ['Blue ribbon driving.', 'Honorable mention.', 'Too much heat, no finesse.'],
  ], { look: LOOKS.cook, say: { ouch: 'My palate!', slow: 'Gently. I bruise like a pepper.' } }),

  S('dean-visit', 'Visiting dean', 'Reading the campus map upside down', [
    ['Visiting from a rival university.', 'Show me what this campus is made of.'],
    'Ahem. Over here.',
    '{to}, please. I’m evaluating your campus.',
    ['At my university, the lawns are straighter.', 'I will admit your squirrels are confident.', 'Very confident. One took notes.'],
    ['Perhaps we have something to learn from you.', 'Perfectly adequate. How Midwestern.', 'This goes in my report.'],
    ['Recalibrating my opinion of this town.', 'Meets regional standards.', 'Confirms everything my campus says.'],
  ], { look: LOOKS.prof, say: { lost: 'Is getting lost a local custom?', ouch: 'Noted. Underlined.' } }),

  S('critic', 'Food critic', 'Incognito. Tells everyone so', [
    ['I’m a critic working anonymously.', 'Disregard that I just told you.'],
    'Shh. Nobody special.',
    '{to}. Quietly splendid, please.',
    ['I review dining halls undercover.', 'Today I’m posing as a sophomore named Chad.', 'Is “lowkey” still in use? Is the soup lowkey?'],
    ['A triumph. Notes of punctuality.', 'Serviceable. A touch bland.', 'Overcooked and underwhelming.'],
    ['Exquisite pacing. Five stars, naturally.', 'Rustic but sincere.', 'I wouldn’t send a freshman.'],
  ], { look: LOOKS.visitor, say: { slow: 'Too aggressive on the finish.', ouch: 'Far too much crunch!' } }),

  S('archivist', 'Rare donor', 'Bearing a gift for the archives', [
    ['Delivering my memoir to the archives.', 'All nine hundred pages.'],
    'Careful. Genius approaching.',
    '{to}. The archives await my memoir.',
    ['Chapter one is my birth. It spans eighty pages.', 'Critics call it exhaustive.', 'The critic was my sister.'],
    ['You shall have a footnote.', 'A brief mention in the index.', 'You are the villain of volume two.'],
    ['A driver for the historical record.', 'Merits a citation.', 'Expunged from the record.'],
  ], { at: 'library', look: LOOKS.prof, say: { ouch: 'My prologue!', late: 'History is waiting.' } }),

  S('skybox', 'Skybox guest', 'Dressed for a fancier stadium', [
    ['I’m expected in the skybox.', 'There will be shrimp.'],
    'Right here, driver.',
    '{to}. The skybox, specifically.',
    ['I don’t follow the sport.', 'I follow the shrimp.', 'Do let me know if we score.'],
    ['Splendid. I’ll wave from above.', 'Thank you. To the shrimp.', 'I’ve lost my appetite. Nearly.'],
    ['Skybox-tier service.', 'Upper deck, but pleasant.', 'Bleacher quality.'],
  ], { at: 'stadium', look: LOOKS.sharp, say: { slow: 'Gently! One does not rush toward shrimp.' } }),

  S('parent-dropin', 'Surprise parent', 'Holding a care package and opinions', [
    ['Dropping in unannounced on my sophomore.', 'They find my visits “a lot.”'],
    'Yoo-hoo! Driver!',
    '{to}, please. Smoothly. I brought soup.',
    ['I texted that I might visit “sometime.”', 'Sometime is now.', 'I’ve also brought a vacuum. And a shower curtain.'],
    ['Lovely. I’ll recommend you to the parents’ group.', 'Thank you, dear.', 'The parents’ group will hear about this.'],
    ['Wonderful driver. Soup arrived intact.', 'Nice enough. A bit bumpy for soup.', 'Absolutely telling the group chat.'],
  ], { at: 'dorm', look: LOOKS.visitor, say: { ouch: 'The soup!', slow: 'Slow down! This is a minestrone!' } }),

  S('first-class', 'First-class talker', 'Has lounge access. Will mention it', [
    ['I have a train to catch.', 'First class, though I hate to mention it.'],
    'Here. Do be quick.',
    '{to}. I have lounge access.',
    ['Did I mention I’m in first class?', 'The seats recline four full inches.', 'One travels for the inches.'],
    ['First-class service on the ground!', 'Perfectly fine. Economy-plus.', 'I’ll be filing with both companies.'],
    ['Red carpet on wheels.', 'Comfortable enough.', 'I was treated like freight.'],
  ], { at: 'station', look: LOOKS.sharp, say: { late: 'Lounges wait for no one.', ouch: 'This never happens in first.' } }),

  S('mocktail', 'Mocktail snob', 'Judging the garnish already', [
    ['Sampling artisanal mocktails tonight.', 'One hopes for hand-carved ice.'],
    'I’m ready to be impressed.',
    '{to}. I’m reviewing the mocktails.',
    ['If the ice isn’t spherical, I leave.', 'If the mint is bruised, I write a letter.', 'I’ve written many letters.'],
    ['Crisp, balanced, unforgettable.', 'Pleasant. Needed garnish.', 'Shaken past all recognition.'],
    ['Perfectly mixed ride.', 'A standard pour.', 'Flat and disappointing.'],
  ], { at: 'bar', look: wearing('#6c2a4a'), say: { ouch: 'Bruised! Like cheap mint!', slow: 'Stirred, never rushed.' } }),

  S('night-audit', 'Night inspector', 'Clipboard out after dark', [
    ['Conducting a surprise inspection.', 'Of the night. In general.'],
    'Inspector. And you are?',
    '{to}. Efficiently. I’m inspecting.',
    ['I audit campus after hours.', 'Vending machines. Benches. Vibes.', 'So far the vibes are out of compliance.'],
    ['Fully compliant. A rarity.', 'Passed with observations.', 'Failed. Spectacularly.'],
    ['Exceeds every standard.', 'Minor violations noted.', 'Citation issued.'],
  ], { when: 'night', look: LOOKS.office, say: { slow: 'Speed violation.', idle: 'Unauthorized loitering.' } }),

  S('diva-demands', 'Very demanding', 'Expects the door held. And a fanfare', [
    ['Temperature at exactly 68.5.', 'And I’ll want the good side of the car.'],
    'Finally. Ugh.',
    '{to}. Don’t speak unless it’s charming.',
    ['My last driver breathed too loudly.', 'The one before had opinions about soup.', 'You may continue. Quietly. Impressively.'],
    ['...Acceptable. High praise.', 'I’ve had worse. Yesterday.', 'I want the name of your manager.'],
    ['Tolerable beyond expectation.', 'Forgettable.', 'I’m reporting this to the moon.'],
  ], { wild: true, look: wearing('#b8860b'), say: { ouch: 'Do you know who I am? Neither do I! Still!', horn: 'How DARE.' } }),

  S('board', 'Board members', 'Several lanyards. One agenda', [
    ['The board is ready to depart.', 'We voted on the pickup spot.'],
    'The quorum has arrived!',
    '{to}. The board appreciates efficiency.',
    ['All in favor of a smooth ride?', 'Aye. Carried.', 'All in favor of arriving early? Also carried.'],
    ['Motion to tip passes!', 'The board adjourns. Thank you.', 'Vote of no confidence.'],
    ['Ratified with enthusiasm.', 'Seconded, unenthusiastically.', 'Struck from the minutes.'],
  ], { group: true, look: LOOKS.sharp, crew: LOOKS.office, say: { ouch: 'Point of order!', late: 'We’re behind agenda.' } }),
];
