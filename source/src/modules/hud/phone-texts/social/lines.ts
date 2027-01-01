import type { Exchange } from './script.ts';

export const LINES: readonly Exchange[] = [
  { id: 'hi', on: 'welcome', who: 'mom', art: 'boxes',
    open: ['Hi sweetie! It’s Mom.', 'Did you make it? Your father says the drive home was “emotionally quiet.” He means I cried through Kankakee.'],
    turns: [
      ['made it! campus is huge', ['I know. I walked 11,000 steps carrying one lamp.', 'Have you eaten a vegetable since we left?'], [
        ['there was lettuce on something', ['~❤️', 'I’ll take it. That’s a salad with ambition.'], [
          ['love you mom', 'Love you more. That’s not a competition. I won.'],
        ]],
        ['define vegetable', 'I raised you better than that. There’s a farmers market. Go look at a squash.'],
      ]],
      ['mom i literally just got here', 'And I’ve been waiting literally the whole time. See, I can do it too.', [
        ['please never do that again', 'No promises. Love you. Lock your bike. Love, Mom'],
        ['that was actually pretty good', ['~😂', 'I’m telling your father you said that.']],
      ]],
      ['is meatball ok?', ['Meatball has been lying on your bed sighing like a Victorian widow.', 'Your father gave him cheese about it.'], [
        ['give him more cheese', 'He has had enough cheese. We have all had enough cheese.'],
      ]],
    ] },

  { id: 'newphone', on: 'catchup', who: 'mom',
    open: ['Is this you? Your father says you got a new phone.', 'If this is a stranger, please tell my child to call me.'],
    turns: [
      ['it’s me mom. new phone', ['Prove it. What did you name the beagle?', 'Never mind, I can tell by the lowercase.'], [
        ['meatball, obviously', ['~❤️', 'Welcome back. I have 3 weeks of news and most of it is about the neighbors’ fence.']],
        ['how does lowercase prove anything', 'A mother knows. Also you owe me a phone call.'],
      ]],
      ['sorry, wrong number', 'Very funny. I pay for this number.', [
        ['worth a shot', 'It was not. Eat something green. Love, Mom'],
      ]],
      ['yeah i’ve been super busy', ['Busy! I hear things. People down there apparently know who you are now.', 'Somebody’s nephew in my parents’ group says you’re “kind of a big deal.”'], [
        ['i mean. kind of', 'Well, Big Deal, take your laundry out of the washer.'],
        ['whose nephew??', 'I don’t know but he seems very informed and I’d like that for myself.'],
      ]],
    ] },

  { id: 'lv2', on: 'level', who: 'teddy', min: 2, max: 3,
    open: ['{dude=girl|dude@me} someone in my lecture asked if i know you', 'i said we’re basically business partners'],
    turns: [
      ['what business', ['that’s the beauty of it. pre-revenue', 'pre-idea honestly'], [
        ['i want equity', 'you get 4%. vesting over the length of this lease', [
          ['10% and i stop hiding the thermostat', 'you monster. 8%'],
          ['deal', 'welcome aboard. orientation is the couch'],
        ]],
        ['please stop telling people that', 'too late i made a logo'],
      ]],
      ['what did they want?', 'your notes. i sold them mine instead. they’re drawings of a horse', [
        ['teddy those are useless', 'the horse disagrees. $5 is $5'],
      ]],
    ] },
  { id: 'lv3', on: 'level', who: 'crew', min: 3, max: 5, art: 'greenstreet',
    open: ['Rafa: WHY did the guy at the burrito place just ask about you', 'Rafa: by NAME', 'Anika: Apparently people call you “{title}” now.'],
    turns: [
      ['i get around', ['Zoe: fame looks exhausting on you', 'Rafa: can fame get me extra guac'], [
        ['i’ll put in a word', 'Rafa: THIS IS THE GREATEST DAY OF MY LIFE'],
        ['guac is earned rafa', ['Rafa: cold. so cold', 'Anika: Correct, though.']],
      ]],
      ['who told you that', 'Anika: I keep a spreadsheet. You’ve moved up a tab.', [
        ['there are tabs??', 'Anika: There have always been tabs.', [
          ['show me mine', ['Anika: After finals.', 'Zoe: {she@life.anika} showed me mine once. i had to sit down']],
        ]],
        ['what tab is rafa on', ['Anika: “Miscellaneous.”', 'Rafa: LET’S GO']],
      ]],
    ] },
  { id: 'lv5', on: 'level', who: 'mom', min: 5, max: 7,
    open: ['Your Aunt Deb says her coworker’s daughter knows you??', 'She says your title is “{title}.” Is that a club? Do I need to buy a sweatshirt?'],
    turns: [
      ['it’s more of a reputation', 'A good one, I hope. I already told the book club.', [
        ['what did you tell them', 'That you’re thriving and eating fiber. Don’t make a liar out of me.'],
        ['mom please', 'Too late. Linda is praying for your GPA specifically.'],
      ]],
      ['yes buy the sweatshirt', ['Already did. It says ILLINI MOM in letters you can read from space.', 'Your father got the matching hat. Meatball got a bandana.'], [
        ['send pics of meatball', 'He’s wearing it now. He looks like he’s rushing a fraternity.'],
      ]],
    ] },
  { id: 'lv7', on: 'level', who: 'teddy', min: 7, max: 9, art: 'flyer',
    open: ['ok don’t be mad', 'i’ve started charging people $3 to hear stories about living with you'],
    turns: [
      ['i want half', 'this is why you’re management material. 20%', [
        ['50 or i move out', '40 and you have to do something cool on thursdays'],
        ['fine, 20', 'pleasure doing business. content is due friday'],
      ]],
      ['what stories??', 'mostly you microwaving fish that one time. it kills every show', [
        ['that was ONE time', 'and it changed all of us'],
        ['you microwaved a fork', 'that’s the season two finale. don’t spoil it'],
      ]],
    ] },
  { id: 'lv10', on: 'level', who: 'crew', min: 10, art: 'trophy',
    open: ['Rafa: they’re calling you “{title}” now???', 'Rafa: I KNEW YOU BEFORE YOU WERE FAMOUS', 'Zoe: i’m going to sell the napkin you drew on', 'Anika: I’ve made a press statement on your behalf.'],
    turns: [
      ['read me the statement', 'Anika: “{They thank their=She thanks her|He thanks his@me} study group, especially Anika, who did the slides.”', [
        ['accurate. release it', ['~❤️', 'Anika: Already did.']],
        ['rafa did one slide', ['Rafa: it was the TITLE slide', 'Zoe: it had a transition and everything']],
      ]],
      ['remember me as i was', ['Zoe: hungry and lost behind the armory', 'Rafa: so, the same'], [
        ['exactly the same', 'Rafa: good. legends still owe me $6'],
      ]],
    ] },
  { id: 'lvany', on: 'level', who: 'mom',
    open: 'Someone in the parents’ group posted that you’re “{title}.” Should I be proud or worried?',
    turns: [
      ['proud!', ['~🎉', 'Proud it is. I’m screenshotting this for the fridge.'], [
        ['you can’t put a screenshot on the fridge', 'Watch me. Your father is buying a printer.'],
      ]],
      ['a healthy mix', 'That’s how I’ve felt since 2009.', [
        ['what happened in 2009', 'You know what you did with the garden hose.'],
      ]],
    ] },
  { id: 'lvany2', on: 'level', who: 'teddy',
    open: ['people keep knocking asking for you', 'i told one guy you only communicate through me now'],
    turns: [
      ['you’re not my agent', 'an agent would’ve gotten you a better chair. i’m more of a visionary', [
        ['you’re more of a roommate', 'labels are a construct. anyway we’re out of oat milk'],
      ]],
      ['what’s your cut', 'exposure and your half of the paper towels', [
        ['deal', 'incredible. this is how empires start'],
      ]],
    ] },

  { id: 'bust1', on: 'busted', who: 'teddy',
    open: ['did you just get BUSTED', 'someone sent me a video. the cinematography is incredible'],
    turns: [
      ['delete it', 'can’t. it’s in the cloud. the cloud is forever', [
        ['i’m deleting you', 'you’d miss me in an hour. who else narrates your entrances'],
        ['at least get my good side', 'they did. unfortunately your good side was in handcuffs'],
      ]],
      ['it was a misunderstanding', 'that’s what i said about the fire alarm. and yet', [
        ['that was your popcorn', 'and this was your crime. we’re both victims of systems'],
      ]],
    ] },
  { id: 'bust2', on: 'busted', who: 'mom',
    open: ['Why did I get an Illini-Alert and then a feeling?', 'A mother gets feelings. Call me. Or text. Text is fine. Are you eating?'],
    turns: [
      ['everything’s fine mom', 'That’s what your father said before the deck collapsed.', [
        ['the deck was one board', 'It was a load-bearing board emotionally.'],
        ['i’ll call you tonight', ['~❤️', 'I’ll hold you to it. So will Meatball.']],
      ]],
      ['i had a small run-in with campus police', ['I’m putting the phone down and picking it back up.', 'Okay. Are you hurt? Are THEY hurt? Do I need to bring a casserole to someone?'], [
        ['nobody’s hurt. no casserole', 'There’s always a need for casserole.'],
        ['bring the casserole', 'Finally, someone in this family respects the process.'],
      ]],
    ] },
  { id: 'bust3', on: 'busted', who: 'crew',
    open: ['Zoe: just saw you get walked off by a cop', 'Zoe: very cinematic. bad blocking though', 'Rafa: DO YOU NEED BAIL. i have $11 and a meal swipe'],
    turns: [
      ['keep your $11 rafa', ['Rafa: that’s growth for both of us', 'Anika: For the record I advised against whatever that was.'], [
        ['you didn’t know about it', 'Anika: I advise against everything in advance. It saves time.'],
      ]],
      ['i accept the meal swipe', ['Rafa: meet me at the IKE. we’re eating our feelings', 'Zoe: get the waffle. you’ve suffered'], [
        ['waffles fix everything', 'Rafa: this is why we keep you around'],
      ]],
    ] },
  { id: 'bust4', on: 'busted', who: 'teddy', min: 100,
    open: ['heard they fined you {pay}', 'that was our grocery money. that was my cereal arc'],
    turns: [
      ['that was MY money', 'in this economy all money is community money', [
        ['then pay half', 'i’ve reviewed the community charter and no'],
      ]],
      ['i’ll earn it back', 'that’s the spirit. ethically this time maybe', [
        ['no promises', 'i respect the honesty and fear the sequel'],
      ]],
    ] },
  { id: 'bust5', on: 'busted', who: 'crew', tag: 'warning',
    open: ['Anika: Let off with a warning? Impressive.', 'Rafa: they never let ME off with a warning'],
    turns: [
      ['it’s called charm', 'Zoe: it’s called the cop was hungry and wanted to go home', [
        ['charming people know that', 'Anika: I can’t believe that worked twice in one conversation.'],
      ]],
      ['what did you do rafa', ['Rafa: parked a veo “with intent”', 'Rafa: allegedly'], [
        ['where did you park it', 'Rafa: in a tree. loosely'],
      ]],
    ] },

  { id: 'esc1', on: 'escaped', who: 'crew',
    open: ['Rafa: WAS THAT YOU', 'Rafa: sirens everywhere and then you just GONE', 'Anika: I’m not asking. I’m documenting.'],
    turns: [
      ['no idea what you’re talking about', ['Zoe: spoken like a professional', 'Anika: Documented.'], [
        ['delete the document', 'Anika: It’s backed up in three places and one binder.'],
      ]],
      ['did they see which way i went', 'Rafa: nobody saw ANYTHING. you’re a cryptid now', [
        ['cryptids need snacks', 'Rafa: i will leave a granola bar on the quad for you'],
        ['good. keep it that way', 'Zoe: the legend grows'],
      ]],
    ] },
  { id: 'esc2', on: 'escaped', who: 'teddy',
    open: ['a cop just asked me if i knew where you were', 'i said “spiritually? no one knows”'],
    turns: [
      ['thank you?', 'he didn’t love it. wrote something down. might be a poem about me', [
        ['you’re a hero teddy', ['~🫡', 'put it on a plaque']],
      ]],
      ['what did you actually say', 'i panicked and offered him a granola bar', [
        ['did he take it', 'he did not. more for the founder'],
        ['stop talking to cops for me', 'stop giving me reasons to develop this skill'],
      ]],
    ] },
  { id: 'esc3', on: 'escaped', who: 'crew', min: 3,
    open: ['Anika: {n} stars. I counted on the scanner app.', 'Rafa: anika has a SCANNER APP?', 'Anika: I have several apps.'],
    turns: [
      ['why do you have a scanner app', 'Anika: For moments exactly like this one.', [
        ['fair', 'Anika: I’m always fair. Go drink water, your cortisol is through the roof.'],
      ]],
      ['and yet here i am', ['Rafa: UNTOUCHABLE', 'Zoe: please be a little touchable. we have brunch plans'], [
        ['brunch is sacred', 'Rafa: BRUNCH IS SACRED'],
      ]],
    ] },
  { id: 'esc4', on: 'escaped', who: 'mom', min: 2,
    open: ['The news says there was a police chase near campus!', 'I’m so glad my child stays out of that sort of thing.'],
    turns: [
      ['so glad', 'You’re probably at the library right now.', [
        ['so at the library', ['~❤️', 'That’s my scholar.']],
        ['spiritually at the library', 'I’ll pray for the rest of you to catch up.'],
      ]],
      ['what did the news say exactly', 'Why do you want to know exactly.', [
        ['curiosity. i’m a scholar', 'Hm. I’m choosing peace. Love, Mom'],
      ]],
    ] },
  { id: 'esc5', on: 'escaped', who: 'teddy',
    open: 'if anyone asks you were here all afternoon helping me fold a fitted sheet',
    turns: [
      ['nobody can fold a fitted sheet', 'exactly. airtight. it takes hours', [
        ['you’re a genius', 'i’ve been saying'],
      ]],
      ['how’s the sheet now', 'in a ball on my bed. like our alibi, it holds up if nobody pulls on it', [
        ['comforting', 'i do what i can'],
      ]],
    ] },

  { id: 'gold1', on: 'gold', who: 'crew', art: 'trophy',
    open: ['Rafa: GOLD MEDAL', 'Rafa: “{name}”!! flawless', 'Zoe: we’re going to be insufferable about this'],
    turns: [
      ['hold your applause', ['Rafa: NEVER', 'Anika: Statistically you peaked. Enjoy it.'], [
        ['thanks anika', 'Anika: That was me being supportive.'],
      ]],
      ['drinks on me', ['Rafa: LEGEND BEHAVIOR', 'Anika: I’ll have water and also whatever Rafa’s having.'], [
        ['within reason', 'Rafa: too late i ordered a tower of something'],
      ]],
    ] },
  { id: 'gold2', on: 'gold', who: 'mom',
    open: ['I just heard you won GOLD at something!', 'I don’t know what “{name}” means but I’ve told everyone at work.'],
    turns: [
      ['how do you hear about these things', 'I have the Google Alert set up. And a few moms.', [
        ['a few moms?', 'We have a network. It’s faster than the news.'],
      ]],
      ['thanks mom!!', ['~🥇', 'Is there a banquet? Should I get a dress? I’m getting a dress.'], [
        ['there’s no banquet', 'Then we’ll have one at home. I’m making the potatoes.'],
      ]],
    ] },
  { id: 'gold3', on: 'gold', who: 'teddy', tag: 'race', art: 'car',
    open: ['you won a RACE?', 'you? who takes 25 minutes to pick a parking spot in mario kart'],
    turns: [
      ['i contain multitudes', 'contain them on the way to costco. i need a ride', [
        ['winners don’t do costco runs', 'winners absolutely do. free samples are the real podium'],
      ]],
      ['natural talent', 'naturally terrifying. i want it noted i taught you to parallel park', [
        ['you taught me wrong', 'and look at you now. adversity builds champions'],
      ]],
    ] },
  { id: 'gold4', on: 'gold', who: 'crew', tag: 'sport',
    open: ['Rafa: GOLD. “{name}.” you’re an ATHLETE', 'Anika: Do you stretch first? Please say you stretch.'],
    turns: [
      ['i stretched once in 2022', 'Anika: I’m writing you a referral to literally anyone.', [
        ['is it covered by student insurance', 'Anika: Nothing is covered. Stretch anyway.'],
      ]],
      ['sign me up for intramurals', ['Rafa: OUR TEAM IS CALLED SHAMPOO BANANA', 'Zoe: i designed the jerseys. they’re mostly banana'], [
        ['i’m in', 'Rafa: WE’RE GOING 0-8 WITH STYLE'],
      ]],
    ] },
  { id: 'gold5', on: 'gold', who: 'teddy',
    open: ['another gold?', 'can you win gold at doing the dishes'],
    turns: [
      ['those are your dishes', 'they’re OUR dishes. i just used all of them', [
        ['every single bowl teddy', 'i meal prep in stages. the stages are bowls'],
      ]],
      ['watch me', 'i will. from the couch. with commentary', [
        ['you’re on drying duty', 'a devastating ruling from the league'],
      ]],
    ] },
  { id: 'gold6', on: 'gold', who: 'crew', tag: 'work',
    open: ['Anika: A gold rating on a gig. You’re employee of the month at a job you started an hour ago.', 'Rafa: does this mean you’re buying'],
    turns: [
      ['one (1) fry each', ['Rafa: i’ll treasure it', 'Zoe: i’m framing mine'], [
        ['please eat the fry zoe', 'Zoe: art is fleeting. so is the fry'],
      ]],
      ['i’m saving up', 'Anika: Finally. Someone in this chat with a budget.', [
        ['saving up for fries', 'Anika: I take it back.'],
      ]],
    ] },
  { id: 'gold7', on: 'gold', who: 'mom', tag: 'race',
    open: ['Your father heard you won a race.', 'He wants to know if you used your turn signal. I want to know why you were racing.'],
    turns: [
      ['tell dad i signaled every turn', 'He pumped his fist. He’s going to go sit in the car for a while out of pride.', [
        ['is he ok', 'He’s never been happier. He’s adjusting the mirrors.'],
      ]],
      ['it was a very safe race', 'There is no such thing as a very safe race. There’s bowling.', [
        ['i’ll go bowling at the union', 'Good. Rent the shoes. Send me a picture of your score, even if it’s bad.'],
      ]],
    ] },

  { id: 'pic1', on: 'photo', who: 'crew',
    open: ['Zoe: did i just see you taking a PHOTO', 'Zoe: like on purpose. with composition', 'Rafa: send it to the chat immediately'],
    turns: [
      ['i’m an artist now', ['Zoe: welcome. the pay is zero and the scarf is mandatory', 'Anika: Please don’t photograph me eating.'], [
        ['no promises anika', 'Anika: Then I’m eating facing the wall from now on.'],
        ['what color scarf', 'Zoe: mustard. it’s always mustard'],
      ]],
      ['it’s not ready for the public', 'Rafa: we’re not the public we’re your three closest weirdos', [
        ['ok i’ll send one in a bit', ['~📸', 'Rafa: the people are waiting']],
        ['that’s exactly why', 'Zoe: devastating. correct'],
      ]],
    ] },

  { id: 'find10', on: 'found', who: 'crew', min: 10, max: 24, art: 'map',
    open: ['Zoe: have you been collecting campus lore', 'Anika: {They’ve=She’s|He’s@me} found {n} things. I have a list too. Mine is shorter. I don’t like that.'],
    turns: [
      ['i’m basically a tour guide', 'Rafa: give me a tour that ends at cocomero', [
        ['every tour ends at cocomero', 'Rafa: five stars. would wander again'],
      ]],
      ['jealous, anika?', 'Anika: Competitive. It’s different. It has a syllabus.', [
        ['race you to 25', 'Anika: I’ve already stretched.'],
      ]],
    ] },
  { id: 'find25', on: 'found', who: 'teddy', min: 25, max: 49,
    open: ['you know {n} things about this campus now', 'name one that gets us free food'],
    turns: [
      ['club meetings. always club meetings', 'say less. i’m joining six clubs. do i need to like chess', [
        ['you need to look like you like chess', 'i’ll stare at the board and sigh. method acting'],
      ]],
      ['knowledge is its own reward', 'knowledge has never once been a burrito', [
        ['counterpoint: food science', 'i’m changing my major tomorrow'],
      ]],
    ] },
  { id: 'find50', on: 'found', who: 'mom', min: 50, max: 99, art: 'quad',
    open: ['I read that you’ve been learning all about the history of campus!', 'Did you know your father proposed to me behind a Big Ten library? Different one. Long story.'],
    turns: [
      ['WHICH library', 'That’s for my memoir.', [
        ['you’re writing a memoir?', 'I am now. Chapter one is called “The Library.”'],
      ]],
      ['i know {n} facts and not that one', 'Some lore stays in the family vault, sweetie.', [
        ['i’ll ask dad', 'He’ll say it was a Chili’s. It was near a Chili’s.'],
      ]],
    ] },
  { id: 'find100', on: 'found', who: 'crew', min: 100,
    open: ['Anika: {n} discoveries. That’s not a hobby anymore, that’s a minor.', 'Zoe: the squirrels have started citing you'],
    turns: [
      ['i accept my honorary degree', ['Rafa: CEREMONY AT PAPA DEL’S', 'Rafa: i’ll bring a candle'], [
        ['no candles near the pizza', 'Rafa: you sound like the manager at papa del’s'],
      ]],
      ['what are the squirrels citing', 'Zoe: your stance on acorn distribution. it’s controversial', [
        ['i stand by it', 'Zoe: brave. doug disagrees'],
      ]],
    ] },
  { id: 'findall', on: 'found', who: 'crew', tag: 'all', art: 'trophy',
    open: ['Anika: You found everything. All {n}.', 'Zoe: there’s nothing left on this campus you haven’t perceived', 'Rafa: ok now find my student id'],
    turns: [
      ['check your other pocket', 'Rafa: ...', [
        ['it was there wasn’t it', 'Rafa: you’re a wizard and i’m scared of you'],
      ]],
      ['i’ve peaked. bury me on the quad', 'Zoe: the squirrels will dig you up for the granola in your jacket', [
        ['let them have it', 'Anika: This is the strangest will I’ve ever witnessed.'],
      ]],
    ] },
  { id: 'findany', on: 'found', who: 'teddy',
    open: ['did you really just learn about “{name}”', 'who are you. where’s my roommate who thought ohio was a direction'],
    turns: [
      ['ohio IS a direction. it’s east', 'chilling. you’re getting smarter and staying exactly as dumb', [
        ['balance', 'balance. teach me something nerdy later'],
      ]],
      ['i contain knowledge now', 'keep it on your side of the room', [
        ['it’s spreading teddy', 'no. i can feel myself learning. stop'],
      ]],
    ] },

  { id: 'car1', on: 'bought', who: 'teddy', tag: 'car', art: 'car',
    open: ['did you just buy a CAR??', '“{name}.” {pay}. we split a $4 pizza on tuesday'],
    turns: [
      ['and now i can drive to get pizza', 'this changes everything. i’m your copilot. i control the music', [
        ['you get one song', 'it’s going to be 11 minutes long'],
        ['passengers pump gas', 'a fair and ancient law'],
      ]],
      ['it was an investment', 'in what', [
        ['in never waiting for the 22 illini', 'honestly? generational wealth mindset'],
      ]],
    ] },
  { id: 'car2', on: 'bought', who: 'mom', tag: 'car',
    open: ['A little bird told me you bought a car.', 'The little bird is your bank. Why is it {pay}? Does it have airbags? Check the tires.'],
    turns: [
      ['it has so many airbags', 'Good. Send me a picture of you standing next to it, wearing a seatbelt somehow.', [
        ['i’ll figure out the physics', 'Your father is already looking up its crash rating. He’s emotional.'],
      ]],
      ['please stop watching my bank account', 'I wasn’t watching. I was glancing with love.', [
        ['glance less', 'No. ❤️'],
      ]],
    ] },
  { id: 'car3', on: 'bought', who: 'crew', tag: 'car', min: 2000, art: 'car',
    open: ['Rafa: {pay} ON A CAR', 'Rafa: who are you working for', 'Anika: I’d like to see receipts. For my own curiosity and the IRS.'],
    turns: [
      ['i do a lot of deliveries', 'Zoe: what are you delivering. organs?', [
        ['burritos. fast ones', 'Rafa: that tracks. burritos wait for no one'],
      ]],
      ['get in, we’re going to costco', ['Rafa: I WAS BORN IN THE BACK SEAT', 'Anika: I’m bringing my own bags.'], [
        ['anika you’re driving home', 'Anika: I assumed.'],
      ]],
    ] },
  { id: 'tune1', on: 'bought', who: 'teddy', tag: 'tune',
    open: ['you spent {pay} on “{name}” for your car', 'our shower has had one setting since august. it’s “scald”'],
    turns: [
      ['the car is an investment', 'so is my skin', [
        ['i’ll buy a shower curtain', 'this is the most seen i’ve ever felt'],
      ]],
      ['priorities teddy', 'say that again when the hot water files a complaint', [
        ['noted', 'put racing stripes on the shower then'],
      ]],
    ] },
  { id: 'buy1', on: 'bought', who: 'mom',
    open: ['You spent {pay} on “{name}”?', 'I’m not mad. I’m just going to look at the ceiling for a minute.'],
    turns: [
      ['i needed it!', 'You needed a graphing calculator in 9th grade. This is different.', [
        ['this is basically a graphing calculator', 'Does it graph? Don’t answer that.'],
      ]],
      ['it was on sale', 'Oh. Well. How much off?', [
        ['like 10%', 'That’s my kid.'],
        ['emotionally on sale', 'I’m looking at the ceiling again.'],
      ]],
    ] },
  { id: 'buy2', on: 'bought', who: 'crew',
    open: ['Rafa: you just dropped {pay} like it was NOTHING', 'Anika: That’s 4 months of my coffee budget.'],
    turns: [
      ['treat yourself', 'Zoe: i treated myself to a single nice pencil and felt sick', [
        ['live a little zoe', 'Zoe: i bought an eraser too. i need to lie down'],
      ]],
      ['money comes back', 'Anika: That is not how money works. That is how boomerangs work.', [
        ['then call me boomerang', 'Rafa: BOOMERANG'],
      ]],
    ] },
  { id: 'buy3', on: 'bought', who: 'teddy', tag: 'gear',
    open: ['“{name}.” {pay}.', 'you’re building a whole operation out of our apartment aren’t you'],
    turns: [
      ['it’s a side hustle', 'that’s what i call my side hustles. mine just don’t have the hustle part', [
        ['or the side part', 'they’re mostly vibes and a ring light, yes'],
      ]],
      ['want in?', 'i thought you’d never ask. i’ll be head of morale', [
        ['morale is unpaid', 'morale accepts snacks'],
      ]],
    ] },

  { id: 'storm1', on: 'storm', who: 'mom', tag: 'storm', art: 'rain',
    open: ['My weather app says there’s a STORM over Champaign!', 'Stay inside. Unplug things. Do you have a flashlight? Use the buddy system.'],
    turns: [
      ['i’m safe inside', 'Thank you. Your father is watching the radar like it’s the fourth quarter.', [
        ['who’s winning', 'He keeps yelling “HOLD THE LINE” at a cloud.'],
      ]],
      ['it’s just a little thunder', 'That’s how the Wizard of Oz starts.', [
        ['that was kansas', 'Corn is corn, sweetie.'],
        ['i’ll avoid flying houses', 'That’s all I ask.'],
      ]],
    ] },
  { id: 'storm2', on: 'storm', who: 'crew', tag: 'storm',
    open: ['Rafa: THE SKY JUST YELLED AT ME', 'Zoe: the quad emptied in four seconds. it was beautiful', 'Anika: If the sirens go off, go inside. Not to KAMS.'],
    turns: [
      ['what if kams is inside', 'Anika: I’m begging you to have one (1) survival instinct.', [
        ['i have half of one', 'Rafa: i have the other half. together we’re one guy'],
      ]],
      ['is this a tornado or a vibe', 'Zoe: in chambana those are the same', [
        ['going outside to look at the sky', 'Anika: The most Midwestern sentence ever written.'],
      ]],
    ] },
  { id: 'storm3', on: 'storm', who: 'teddy', tag: 'storm',
    open: ['the power flickered and my rice cooker screamed', 'if i don’t make it tell people my startup was huge'],
    turns: [
      ['which startup', 'any of them. pick the one with the best font', [
        ['you’ll be remembered', ['~🫡', 'and water my basil. it’s also named teddy']],
      ]],
      ['rice cookers can’t scream', 'mine can. her name is denise. she’s been through a lot', [
        ['leave denise out of this', 'she’s family now'],
      ]],
    ] },
  { id: 'rain1', on: 'storm', who: 'teddy', tag: 'rain', art: 'rain',
    open: ['it’s pouring and i left my umbrella in a classroom in 2024', 'if you see it tell it i’ve changed'],
    turns: [
      ['you haven’t changed', 'i’ve changed a little. i lose more expensive umbrellas now', [
        ['growth', 'thank you'],
      ]],
      ['just run between buildings', 'that’s how i got pneumonia AND a date once. high risk high reward', [
        ['how’d the date go', 'she transferred. unrelated. probably'],
      ]],
    ] },
  { id: 'rain2', on: 'storm', who: 'crew', tag: 'rain',
    open: ['Zoe: rain on the quad. main character weather', 'Rafa: my socks are soup'],
    turns: [
      ['change your socks rafa', 'Rafa: and admit defeat?', [
        ['admit defeat. dry socks await', 'Rafa: never. soup forever'],
      ]],
      ['where can we hide', 'Anika: Grainger. It’s dry and nobody talks. Paradise.', [
        ['see you there', 'Zoe: i’ll be the one steaming gently by the window'],
      ]],
    ] },
  { id: 'rain3', on: 'storm', who: 'mom', tag: 'rain',
    open: 'It’s raining there! Wear the jacket I packed. The blue one. In the box under your bed labeled JACKET.',
    turns: [
      ['how do you know where it is', 'I packed it, sweetie. I know where everything is.', [
        ['where’s my student id', 'Left pocket of yesterday’s jeans.'],
      ]],
      ['found it. thank you', ['~☔', 'Twenty years of saying “take a jacket” and it finally worked.']],
    ] },

  { id: 'night1', on: 'night', who: 'teddy',
    open: ['u up', 'not like that. do we have any shredded cheese'],
    turns: [
      ['it’s the middle of the night', 'cheese doesn’t know what time it is', [
        ['check the drawer', 'the drawer provides. bless you', [
          ['save me some', 'i can save you the memory of some'],
        ]],
      ]],
      ['go to sleep teddy', 'can’t. i had an idea for an app. it’s uber but for naps', [
        ['that’s a bed', 'that’s a bed with DISRUPTION', [
          ['goodnight teddy', 'goodnight early adopter'],
        ]],
        ['i’d invest $1', 'pre-seed round CLOSED'],
      ]],
    ] },
  { id: 'night2', on: 'night', who: 'crew', art: 'pizza',
    open: ['Rafa: who’s awake. who’s hungry. who’s both', 'Zoe: i can hear burrito king calling my name', 'Anika: It’s a weeknight. I have an 8am.'],
    turns: [
      ['so that’s a no from anika', 'Anika: It’s a “someone bring me chips.”', [
        ['order up', 'Anika: You’re a good friend and a bad influence.'],
      ]],
      ['i’m in. late night run', ['Rafa: YESSS', 'Zoe: the night shift at the grill knows my order and my fears'], [
        ['what are your fears', 'Zoe: that they run out of the sauce'],
      ]],
    ] },
  { id: 'night3', on: 'night', who: 'mom',
    open: ['Why does your location say you’re out at this hour?', 'I’m up because Meatball heard a leaf.'],
    turns: [
      ['studying!', 'At this hour the only thing open is trouble and a Jimmy John’s.', [
        ['jimmy john’s then', 'Get extra pickles. Then go HOME.'],
      ]],
      ['turn off my location mom', 'Turn off being outside first.', [
        ['going home now', ['~❤️', 'Good. Text me when you’re in. Then sleep eight hours. Nine.']],
      ]],
    ] },
  { id: 'night4', on: 'night', who: 'crew',
    open: ['Zoe: the campus is so quiet right now you can hear the altgeld chimes thinking', 'Rafa: i just walked into a bush on purpose to see what would happen'],
    turns: [
      ['what happened', 'Rafa: bush', [
        ['groundbreaking', 'Rafa: i’ll be publishing in the spring'],
      ]],
      ['go to bed both of you', ['Zoe: you first', 'Anika: Why am I awake. Why are any of us awake.'], [
        ['goodnight anika', 'Anika: It’s morning now. But goodnight.'],
      ]],
    ] },
  { id: 'night5', on: 'night', who: 'teddy',
    open: ['hypothetically if someone microwaved oatmeal for 9 minutes', 'how mad would the building be'],
    turns: [
      ['TEDDY', 'it’s fine. it’s mostly a solid now. i made a brick', [
        ['open a window', 'all windows open. i’m living in nature now'],
      ]],
      ['is the brick load-bearing', 'we could expand the apartment', [
        ['zoning laws', 'always crushing my dreams'],
      ]],
    ] },

  { id: 'lost1', on: 'lost', who: 'crew',
    open: ['Anika: Heard “{name}” didn’t go great.', 'Rafa: we’ve all been there. i was there this morning'],
    turns: [
      ['i’ll get it next time', ['~💪', 'Rafa: THAT’S the montage part. this is the montage'], [
        ['play the music', 'Zoe: something with a keytar'],
      ]],
      ['we don’t talk about it', 'Anika: Struck from the record.', [
        ['you keep a record?', 'Anika: Not anymore. That’s what struck means.'],
      ]],
    ] },
  { id: 'lost2', on: 'lost', who: 'teddy',
    open: 'rough one? come home. i made toast. i burned the toast. but the intent was warm',
    turns: [
      ['save me a slice', 'i saved you the least haunted one', [
        ['you’re a real one', 'i know. tell the landlord'],
      ]],
      ['how do you burn toast', 'with passion and a broken dial', [
        ['respect the process', 'finally'],
      ]],
    ] },
  { id: 'wiped1', on: 'wiped', who: 'mom',
    open: ['I just felt a disturbance and dropped a spatula.', 'Are you okay? Did you fall? You fell, didn’t you.'],
    turns: [
      ['i’m fine, walked it off', 'Put ice on it. Whatever it is. And call McKinley if anything bends wrong.', [
        ['nothing bends wrong', 'Then nothing needs ice? Ice it anyway.'],
      ]],
      ['how do you always know', 'The spatula never lies.', [
        ['trust the spatula', 'Never wrong once. Well, once. That was a moth.'],
      ]],
    ] },
  { id: 'wiped2', on: 'wiped', who: 'teddy',
    open: ['heard you ate it out there. like fully wiped out', 'on a scale of 1 to my gpa how bad'],
    turns: [
      ['about a 2.1', 'oh no. oh that’s serious. do you need soup', [
        ['i need soup', 'denise the rice cooker will provide'],
      ]],
      ['i meant to do that', 'the physics were very intentional. looked rehearsed', [
        ['nailed the landing', 'stuck it. horizontally'],
      ]],
    ] },
  { id: 'squirrel1', on: 'squirrel', who: 'crew', art: 'squirrel',
    open: ['Zoe: did you just feed a quad squirrel', 'Zoe: describe him. was he gray with one ear that flops. that’s doug'],
    turns: [
      ['it was doug', ['~🐿️', 'Zoe: DOUG. he’s been distant lately. i’m happy for you both'], [
        ['doug says hi', 'Zoe: no he doesn’t. doug has never said hi in his life'],
      ]],
      ['they all look the same to me', 'Zoe: i’m going to pretend you didn’t say that in front of him', [
        ['sorry doug', 'Anika: Please stop apologizing to rodents in this chat.'],
      ]],
    ] },
  { id: 'skate1', on: 'skate', who: 'crew', art: 'skate',
    open: ['Rafa: someone just posted a clip of you skating', 'Rafa: since when are you GOOD'],
    turns: [
      ['since always', 'Anika: I watched you trip over a flat sidewalk in September.', [
        ['that was training', 'Anika: Then it worked, apparently.'],
      ]],
      ['lots of falling', 'Zoe: falling is just landing with extra steps', [
        ['putting that on a shirt', 'Rafa: i’d buy it. with your money'],
      ]],
    ] },
  { id: 'keep1', on: 'keepsake', who: 'teddy',
    open: ['why do you have {n} little orange keepsakes now', 'are we a museum now. do i charge admission'],
    turns: [
      ['they’re collectibles', 'so are my dishes, according to the fruit flies', [
        ['wash your dishes', 'and destroy the exhibit?'],
      ]],
      ['$5 a tour', 'i’ll do the audio guide. “on your left, a mysterious sock”', [
        ['that’s your sock', 'provenance unknown'],
      ]],
    ] },

  { id: 'i-m1', on: 'idle', who: 'mom',
    open: ['Quick question. What does it mean when someone ends a text with a period?', 'Your cousin says I’ve been “aggressive” in the family chat.'],
    turns: [
      ['it does read a little cold', 'Cold? I wrote “Proud of you.” with love AND punctuation.', [
        ['try an exclamation point', 'Proud of you!!!!!!! Is that better!!!!!!!'],
        ['honestly keep it. it’s iconic', ['~❤️', 'Thank you. Period.']],
      ]],
      ['what exactly did you write', '“Fine.” But I meant it warmly.', [
        ['mom no', 'I’m calling your cousin. This has gone too far.'],
      ]],
    ] },
  { id: 'i-m2', on: 'idle', who: 'mom',
    open: ['Meatball got into the recycling and is now wearing a yogurt lid as a monocle.', 'Your father has started calling him Professor.'],
    turns: [
      ['what does he teach', 'Begging 101. Advanced Napping. Nobody has ever failed.', [
        ['i’d enroll', 'Tuition is one slice of turkey.'],
      ]],
      ['please take the lid off him', 'We tried. He filed an appeal with the dean. The dean is also him.', [
        ['corrupt institution', 'Deeply. I slipped him a biscuit to make tenure.'],
      ]],
    ] },
  { id: 'i-m3', on: 'idle', who: 'mom',
    open: 'I found your fourth grade volcano project in the garage. Do you want it or can I let it go? It has been erupting dust for years.',
    turns: [
      ['keep it forever', 'I knew you’d say that. It’s going in the guest room. Guests love geology.', [
        ['guests do not love geology', 'Then they’ll leave sooner. Win-win.'],
      ]],
      ['let it go mom', ['Already in the bin. I asked as a courtesy.', 'I kept the little sign that says “MAGMER” though.']],
    ] },
  { id: 'i-m4', on: 'idle', who: 'mom', tag: 'sunny',
    open: 'It’s gorgeous out! Are you getting any sun or are you photosynthesizing under a desk lamp again?',
    turns: [
      ['i’m outside right now', ['~☀️', 'Look at you! Like a houseplant I finally moved to the window.'], [
        ['did you just call me a fern', 'A thriving fern. Sunscreen.'],
      ]],
      ['the lamp and i are very close', 'Go stand on the Quad for ten minutes. I’ll know if you don’t.'],
    ] },
  { id: 'i-t1', on: 'idle', who: 'teddy',
    open: ['thought experiment', 'if i buy a 40 pound bag of rice am i meal prepping or do i now live with rice'],
    turns: [
      ['you live with rice', 'the rice has been a better roommate so far. quieter. never takes my charger', [
        ['the rice can’t pay rent', 'the rice is between opportunities'],
      ]],
      ['where would it even go', 'i’ve measured. it fits in the shower if one of us changes our lifestyle', [
        ['absolutely not', 'counterpoint: risotto for a fiscal year'],
      ]],
    ] },
  { id: 'i-t2', on: 'idle', who: 'teddy',
    open: ['someone on the 22 illini just complimented my jacket', 'i need you to know it’s your jacket'],
    turns: [
      ['bring it back', 'can’t. the jacket and i have lore now. a stranger named it “clean”', [
        ['i want royalties', 'you’ll receive 10% of all future compliments'],
      ]],
      ['keep it, it looks better on you', ['~😭', 'that’s the nicest thing anyone’s said to me in this apartment']],
    ] },
  { id: 'i-t3', on: 'idle', who: 'teddy',
    open: ['i think our neighbor is learning the trumpet', 'or a goose got locked in. either way it’s been an hour'],
    turns: [
      ['is it getting better', 'it’s getting louder. in music that might be the same thing', [
        ['go knock', 'and interrupt the bridge? i’m not a monster'],
      ]],
      ['start a band with them', 'already named us. “thin walls.” debut album drops whenever they find the second note'],
    ] },
  { id: 'i-t4', on: 'idle', who: 'teddy', tag: 'night',
    open: ['can’t sleep. been reading one star reviews of the moon', '“too bright.” “follows my car.” incredible stuff'],
    turns: [
      ['what would you rate it', 'four stars. reliable. a little distant', [
        ['that’s fair to the moon', 'the moon knows what it did'],
      ]],
      ['go to sleep teddy', 'the moon started it'],
    ] },
  { id: 'i-c1', on: 'idle', who: 'crew',
    open: ['Rafa: settle this', 'Rafa: is a hot dog a sandwich', 'Anika: We are not doing this again.'],
    turns: [
      ['it’s a taco', ['Zoe: oh that’s so much worse. i love it', 'Rafa: COURT IS ADJOURNED'], [
        ['i have worse ones', 'Anika: Keep them.'],
      ]],
      ['obviously a sandwich', ['Rafa: JUSTICE', 'Anika: I’m removing you from the spreadsheet.'], [
        ['worth it', 'Zoe: spoken like someone who was never in a good column'],
      ]],
    ] },
  { id: 'i-c2', on: 'idle', who: 'crew',
    open: ['Zoe: overheard on the quad: “i’m not dropping the class, the class is dropping me”', 'Rafa: that was me. you can just say it was me'],
    turns: [
      ['which class rafa', 'Rafa: the one with the numbers that turned into letters', [
        ['that’s all math eventually', 'Rafa: nobody warned me about the letters'],
      ]],
      ['proud of you for going', 'Anika: Please don’t encourage the framing.'],
    ] },
  { id: 'i-c3', on: 'idle', who: 'crew',
    open: ['Anika: Reminder that next year’s leases are apparently due yesterday.', 'Rafa: i just learned what year it is now'],
    turns: [
      ['are we living together or what', ['Zoe: only if i get the room with a window', 'Rafa: i call the couch'], [
        ['rafa you need a bedroom', 'Rafa: the couch believes in me'],
      ]],
      ['i refuse to think about it', 'Anika: Healthy. I’ll think about it for all four of us.'],
    ] },
  { id: 'i-c4', on: 'idle', who: 'crew', tag: 'rain',
    open: ['Rafa: my umbrella inverted and now it’s a satellite dish', 'Zoe: what channel are you getting'],
    turns: [
      ['just the weather. it’s rain', 'Rafa: accurate forecast at least', [
        ['come find shelter', 'Anika: The Union. I’ll be the dry one.'],
      ]],
      ['rip umbrella', 'Rafa: it served bravely for six minutes'],
    ] },
  { id: 'i-c5', on: 'idle', who: 'crew',
    open: ['Rafa: important poll. best free thing on campus', 'Anika: The bus.', 'Zoe: the one really good chair in the union'],
    turns: [
      ['free pizza at club meetings', 'Rafa: a scholar. i joined a geology club for breadsticks', [
        ['do you like geology', 'Rafa: i like that they have rocks AND ranch'],
      ]],
      ['the chair. no contest', ['~🪑', 'Zoe: finally someone gets it']],
    ] },
  { id: 'i-m5', on: 'idle', who: 'mom',
    open: ['Your father tried to make cold brew at home.', 'We now own eleven jars and he vibrates slightly.'],
    turns: [
      ['cut him off', 'I hid the filters. He used a sock. A clean one, he promises.', [
        ['i’m horrified', 'The worst part is it was pretty good.'],
      ]],
      ['send me some', 'Absolutely not. One of you vibrating per household.'],
    ] },

  { id: 'm-food', on: 'open', who: 'mom', say: 'how long is rice good for',
    open: ['Cooked? Four days. Why. How old is the rice.', 'Don’t smell it. Smelling it is not a plan.'],
    turns: [
      ['it’s from like. a week ago', 'Throw it out. Throw out the container. I’m sending soup money.', [
        ['you’re the best', 'I’m the reason you’re alive, in several ways.'],
        ['can soup money be pizza money', 'Soup money knows what it is.', [
          ['pizza is a flat soup', 'I’m hanging up on a text.'],
        ]],
      ]],
      ['asking for teddy', 'Tell Teddy I said three days and to call {his@life.teddy} mother.', [
        ['{he@life.teddy} says {his@life.teddy} mom says five', 'Then Teddy’s mother and I need to talk.'],
      ]],
    ] },
  { id: 'm-home', on: 'open', who: 'mom', say: 'what’s for dinner at home',
    open: ['Your father’s chili. He entered it in a contest in his mind.', 'He’s been simmering it since 6 a.m. and referring to it as “the project.”'],
    turns: [
      ['save me some', 'There’s a container in the freezer with your name on it. There are nine, actually.', [
        ['NINE?', 'It’s been a long chili season.'],
      ]],
      ['is it spicy this time', 'He used one (1) jalapeño and has warned the neighbors.', [
        ['terrifying', 'We have milk standing by.'],
      ]],
    ] },
  { id: 'm-dog', on: 'open', who: 'mom', say: 'send me a pic of meatball',
    open: ['He won’t hold still. Every photo looks like a haunted sausage.', 'He’s learned to open the pantry. We live in fear.'],
    turns: [
      ['that’s my boy', 'Don’t encourage him. He ate a bag of flour and became a ghost.', [
        ['a friendly ghost', 'A ghost who needed two baths.'],
      ]],
      ['put a lock on it', 'We did. He sat in front of it and howled in a minor key until your father negotiated.', [
        ['what were the terms', 'Two baby carrots and full custody of the couch.'],
      ]],
    ] },
  { id: 'm-laundry', on: 'open', who: 'mom', say: 'can i wash a red shirt with white stuff',
    open: ['You can do anything once.', 'Do you want pink towels? This is how people get pink towels.'],
    turns: [
      ['pink towels could be fun', 'That’s the spirit of someone who has never owned white towels.', [
        ['i own zero towels actually', 'I’m mailing you towels. Neutral colors. Live a little later.'],
      ]],
      ['separating them now', ['~👍', 'I’ve never been prouder. This beats your kindergarten graduation.']],
    ] },
  { id: 'm-class', on: 'open', who: 'mom', say: 'i think i bombed a quiz',
    open: ['Oh honey. One quiz is one quiz.', 'Your uncle failed chemistry twice and now he owns four boats. Nobody understands it.'],
    turns: [
      ['what does he do', 'Something with boats, I assume.', [
        ['inspiring', 'Go to office hours first. Boats second.'],
      ]],
      ['i’ll go to office hours', 'Take a mint and a specific question. Professors love a specific question.', [
        ['what if my question is “help”', 'Write it down neatly and it’s specific.'],
      ]],
    ] },
  { id: 'm-money', on: 'open', who: 'mom', say: 'hypothetically how do taxes work',
    open: ['I’m so happy you asked. I’ve waited years.', 'Getting my binder.'],
    turns: [
      ['there’s a binder?', 'There are three binders. One is just called “Receipts: A Journey.”', [
        ['i regret asking', 'Too late. Chapter one: what is a W-2 and why does it fear you.'],
      ]],
      ['can you just do them', 'I can teach you. A fish, a fishing rod, et cetera.', [
        ['i would like the fish', 'Everyone would like the fish.'],
      ]],
    ] },
  { id: 'm-miss', on: 'open', who: 'mom', say: 'kinda miss home today',
    open: ['Oh sweetie. Home misses you too.', 'Your father still sets out four plates sometimes and then pretends one is for Meatball.'],
    turns: [
      ['maybe it is for meatball', 'Meatball certainly thinks so. He’s filed paperwork.', [
        ['give dad a hug for me', ['~❤️', 'Delivered. He said “huh!” which means he loves you.']],
      ]],
      ['i’ll visit soon', 'I’ll make the good mac and cheese. Not the experimental one.', [
        ['the experimental one was fine', 'It had grapes in it. We don’t speak of it.'],
      ]],
    ] },
  { id: 'm-dad', on: 'open', who: 'mom', say: 'what’s dad up to',
    open: ['He bought a label maker.', 'The remote says REMOTE. The dog’s bowl says DOG. I found one on my purse that says PURSE (HERS).'],
    turns: [
      ['ask him to label me', 'He already made you one for your door. It says CHILD (COLLEGE).', [
        ['frame it', 'It’s laminated.'],
      ]],
      ['hide the label maker', 'I tried. He labeled the hiding spot.', [
        ['he’s too powerful', 'We may have to move.'],
      ]],
    ] },
  { id: 'm-night', on: 'open', who: 'mom', tag: 'night', say: 'why are you awake lol',
    open: ['Why are YOU awake “lol.”', 'I was reading reviews of a vacuum. Some of these people are going through things.'],
    turns: [
      ['is the vacuum good', 'One man says it “saved his marriage and frightened his son.” So, mixed.', [
        ['buy it', 'Your father says we have a broom and a dream.'],
      ]],
      ['go to sleep mom', 'You first. I’ll know.', [
        ['you won’t know', 'A mother knows.'],
      ]],
    ] },
  { id: 'm-rain', on: 'open', who: 'mom', tag: 'rain', say: 'it’s so gloomy here',
    open: ['Gloomy days are for soup and calling your grandmother.', 'Or soup and a nap. She’ll understand. She’s napping.'],
    turns: [
      ['soup and a nap it is', 'Now you’re living. Put on the fuzzy socks.', [
        ['already on', 'That’s my kid.'],
      ]],
      ['i’ll call grandma', 'She’ll talk for 90 minutes about a bird. Clear your afternoon.', [
        ['what kind of bird', 'That’s the journey, sweetie.'],
      ]],
    ] },

  { id: 't-milk', on: 'open', who: 'teddy', say: 'did you drink my milk',
    open: ['drink is a strong word', 'i relocated it. to my body'],
    turns: [
      ['you owe me milk', 'absolutely. i’m launching a milk-based repayment plan', [
        ['when', 'q3. possibly q4. milk is volatile right now'],
        ['just buy milk', 'a classic approach. bold', [
          ['TODAY', 'going. putting on my business crocs'],
        ]],
      ]],
      ['that was oat milk for my coffee', 'that explains why my cereal tasted like a candle', [
        ['good', 'i deserve that'],
      ]],
    ] },
  { id: 't-idea', on: 'open', who: 'teddy', say: 'what’s your startup this week',
    open: ['glad you asked', 'it’s a subscription for left-handed scissors. called southpaw'],
    turns: [
      ['why a subscription', 'you’d be amazed how many scissors a person can lose out of loyalty', [
        ['i would not invest', 'that’s what they told the guy who invented right-handed scissors'],
      ]],
      ['i’m left-handed actually. i’m in', ['~🚀', 'FOUNDING USER. you get a lanyard'], [
        ['just a lanyard?', 'lanyard comes in series a. currently it’s a drawing of a lanyard'],
      ]],
    ] },
  { id: 't-clean', on: 'open', who: 'teddy', say: 'we need to clean the apartment',
    open: ['counterproposal: we dim the lights', 'ambiance is cheaper than bleach'],
    turns: [
      ['there’s a fork in the shower', 'that’s the shower fork. it’s for emergencies', [
        ['WHAT emergency', 'you never know until you’re in the shower needing a fork'],
      ]],
      ['i’ll do the kitchen, you do the bathroom', 'the bathroom and i have a non-aggression pact', [
        ['break it', 'fine. but if the mold unionizes i’m switching sides'],
      ]],
    ] },
  { id: 't-class', on: 'open', who: 'teddy', say: 'are you going to class today',
    open: ['my body is. my spirit dropped out in week 3', 'it’s an 8am. who schedules knowledge at 8am'],
    turns: [
      ['i’ll grab us coffee', 'you’re the wind beneath my extremely tired wings', [
        ['black?', 'with four sugars. like a professional'],
      ]],
      ['skip it, live a little', 'i skipped once and they taught the only thing on the exam. it was one fact. they whispered it', [
        ['so go', 'going. resentfully. in slides'],
      ]],
    ] },
  { id: 't-cook', on: 'open', who: 'teddy', say: 'what’s for dinner chef',
    open: ['denise (my rice cooker) is a woman of range', 'tonight: rice with a sauce i’m calling “whatever that was”'],
    turns: [
      ['is it safe', 'it’s warm. warmth covers a lot of sins', [
        ['plate me up', 'family style. one pot two forks. wash yours after, it’s the shower fork'],
      ]],
      ['let’s just get pizza', 'denise heard that. she’s clicking ominously', [
        ['denise can have a slice', 'she accepts your tribute'],
      ]],
    ] },
  { id: 't-gym', on: 'open', who: 'teddy', say: 'gym later?',
    open: ['i went to the ARC once. a guy was curling my body weight', 'i did one lap and became a member of the seating area'],
    turns: [
      ['we’ll just stretch', 'stretching i can do. i’m basically a cat with debt', [
        ['downward dog at 6', 'i’ll be doing horizontal dog'],
      ]],
      ['i’ll carry you', 'now THAT’S a fitness program', [
        ['it’s called legs day. my legs', 'put me down near the smoothie place'],
      ]],
    ] },
  { id: 't-date', on: 'open', who: 'teddy', say: 'how’d your date go',
    open: ['we went to the japan house gardens. very serene', 'then i sneezed during the quiet part so hard a koi left'],
    turns: [
      ['is there a second date', 'she said “text me sometime.” sometime! that’s a whole tense', [
        ['that’s a maybe', 'i live in the maybe. i’ve furnished it'],
      ]],
      ['the koi will recover', 'i wrote the koi an apology. mark it unread', [
        ['marked', 'healing begins'],
      ]],
    ] },
  { id: 't-night', on: 'open', who: 'teddy', tag: 'night', say: 'what is that noise coming from your room',
    open: ['that’s not me that’s my white noise machine', 'it’s set to “thunderstorm in a kitchen”'],
    turns: [
      ['why does that setting exist', 'for people who miss their moms yelling about pans', [
        ['that’s beautiful. turn it off', 'switching to “light dishwasher.” goodnight'],
      ]],
      ['i can hear you eating cereal', 'the cereal is part of the soundscape', [
        ['chew quieter', 'i’ll let it get soggy. for you'],
      ]],
    ] },

  { id: 'c-food', on: 'open', who: 'crew', say: 'where are we eating',
    open: ['Rafa: MAIZE', 'Anika: We had Maize yesterday.', 'Rafa: maize is a lifestyle not a place'],
    turns: [
      ['maize it is', ['Rafa: the people have spoken', 'Zoe: handmade tortillas do heal something in me'], [
        ['tortillas fix everything', 'Anika: Medically unproven. Emotionally sound.'],
      ]],
      ['somewhere new', ['Zoe: there’s a dumpling place i’ve been manifesting', 'Rafa: i can be brave. for dumplings'], [
        ['dumplings!!', 'Anika: Reserving a table. Nobody be late. Rafa, be early, which for you is late.'],
      ]],
    ] },
  { id: 'c-study', on: 'open', who: 'crew', say: 'should we actually study for once', art: 'library',
    open: ['Anika: I’ve waited my entire life for this message.', 'Rafa: who is this', 'Zoe: wait the group name was supposed to be ironic'],
    turns: [
      ['main library in 20?', 'Anika: I booked a room in August in case this ever happened.', [
        ['you’re terrifying', 'Anika: I’m prepared. Bring a pencil. A real one.'],
      ]],
      ['i said “should.” not “will”', ['Rafa: oh thank god', 'Anika: I felt something leave my body.'], [
        ['next week. for real', 'Anika: Putting it in the spreadsheet in red.', [
          ['what does red mean', 'Rafa: run'],
        ]],
      ]],
    ] },
  { id: 'c-bored', on: 'open', who: 'crew', say: 'i’m bored. entertain me',
    open: ['Rafa: a goose chased me for six minutes today', 'Zoe: {he@life.rafa} had it coming', 'Rafa: i DID have it coming'],
    turns: [
      ['what did you do to the goose', 'Rafa: made eye contact and said “what’s up king”', [
        ['you challenged him', 'Anika: In goose that’s a formal duel.'],
      ]],
      ['who won', 'Zoe: the goose is telling everyone it was him', [
        ['rematch?', 'Rafa: the goose knows where i live now so probably'],
      ]],
    ] },
  { id: 'c-quad', on: 'open', who: 'crew', tag: 'sunny', say: 'quad weather. who’s in', art: 'quad',
    open: ['Zoe: already here. lying in the grass achieving nothing', 'Rafa: bringing a frisbee i can’t throw'],
    turns: [
      ['i’ll bring snacks', 'Rafa: you’re the backbone of this society', [
        ['and a blanket', 'Anika: Finally, infrastructure.'],
      ]],
      ['save me a spot', 'Zoe: i saved you a very specific patch. it gets sun in 40 minutes', [
        ['i trust you', 'Zoe: you shouldn’t. i’m guessing about the sun'],
      ]],
    ] },
  { id: 'c-game', on: 'open', who: 'crew', say: 'are we going to the game', art: 'stadium',
    open: ['Rafa: I-L-L', 'Zoe: that’s your cue'],
    turns: [
      ['I-N-I', ['~🧡', 'Rafa: CHILLS. every time', 'Anika: I have ponchos and a spreadsheet of snacks.'], [
        ['what’s on the snack spreadsheet', 'Anika: Column A is pretzels. Column B is more pretzels.'],
      ]],
      ['what are we even playing', 'Rafa: doesn’t matter. i’ve been yelling since breakfast', [
        ['pace yourself', 'Rafa: NO'],
      ]],
    ] },
  { id: 'c-help', on: 'open', who: 'crew', say: 'need advice. quickly',
    open: ['Anika: Sleep, water, email the professor.', 'Rafa: buy a lottery ticket', 'Zoe: change your hair'],
    turns: [
      ['you don’t even know the problem', 'Anika: And yet one of mine applies.', [
        ['it’s the professor one', 'Anika: It’s always the professor one.'],
      ]],
      ['doing all three', 'Zoe: chaos. i love it. send results', [
        ['emailed my barber. unclear', 'Rafa: proud of you anyway'],
      ]],
    ] },
  { id: 'c-night', on: 'open', who: 'crew', tag: 'night', say: 'anyone up?',
    open: ['Zoe: unfortunately', 'Rafa: i’m researching whether cereal is soup', 'Anika: No.'],
    turns: [
      ['it’s soup', ['Rafa: THANK you', 'Anika: I’m leaving this chat.'], [
        ['you’ll be back', 'Anika: I’m back. It’s still not soup.'],
      ]],
      ['go to sleep rafa', 'Rafa: not until justice is served. with milk', [
        ['justice can wait', 'Zoe: let the {man=woman|man@life.rafa} cook. or pour'],
      ]],
    ] },
  { id: 'c-rain', on: 'open', who: 'crew', tag: 'rain', say: 'rain ruined my plans',
    open: ['Zoe: rain IS the plan. we sit in a cafe and look haunted', 'Anika: Or we study.'],
    turns: [
      ['haunted cafe', 'Rafa: i’ll order something with fog in the name', [
        ['that’s just steam', 'Rafa: haunted steam'],
      ]],
      ['fine. study', 'Anika: The rain provides what I could not.', [
        ['don’t gloat', 'Anika: I’m glowing. It’s different.'],
      ]],
    ] },

  { id: 'd-anika', on: 'open', who: 'anika', say: 'how’s the spreadsheet',
    open: ['Which one.', 'I have one for classes, one for sleep, and one that tracks the other spreadsheets.'],
    turns: [
      ['am i in one', 'You have a column. It’s mostly yellow.', [
        ['what does yellow mean', '“Potential, unsupervised.”'],
      ]],
      ['that’s unhinged', 'It’s organized. Unhinged is Rafa’s folder system, which is one folder called “stuff.”'],
    ] },
  { id: 'd-anika2', on: 'open', who: 'anika', say: 'you doing ok? genuinely',
    open: ['That’s kind. I’m at about 70%.', 'Orgo took the other 30.'],
    turns: [
      ['want a coffee delivered', 'If you do that I’ll add a column for you called “Hero.”', [
        ['worth it', ['~❤️', 'Oat latte. You’re a saint with a mixed record.']],
      ]],
      ['70% is passing', 'Spoken like someone who has never met my mother.'],
    ] },
  { id: 'd-rafa', on: 'open', who: 'rafa', say: 'rate your day 1-10',
    open: ['found a dollar in my jacket. 9', 'it was my dollar. still counts'],
    turns: [
      ['infinite money glitch', 'EXACTLY. moving it between jackets all week', [
        ['retire early', 'buying a boat. a small one. for soup'],
      ]],
      ['why not 10', 'spent the dollar'],
    ] },
  { id: 'd-rafa2', on: 'open', who: 'rafa', say: 'you around?',
    open: ['i’m near the thing. by the other thing', 'the building that looks like a building'],
    turns: [
      ['that’s every building', 'then you get why i’m lost', [
        ['stay there', 'i’m staying. a pigeon and i are bonding'],
      ]],
      ['send a pin', 'sent. it says i’m in the middle of a lake. i’m not. i think'],
    ] },
  { id: 'd-zoe', on: 'open', who: 'zoe', say: 'what are you working on',
    open: ['a sculpture about group projects', 'it’s four chairs facing away from each other. one is on fire. conceptually'],
    turns: [
      ['which chair is rafa', 'the one with crumbs. i didn’t add those. {he@life.rafa} visited', [
        ['and mine?', 'yours is fine. it’s slightly tilted. think about that'],
      ]],
      ['i want to buy it', 'it’s $40,000 or one iced coffee'],
    ] },
  { id: 'd-zoe2', on: 'open', who: 'zoe', say: 'how’s doug',
    open: ['doug got into a conflict with a crow', 'he’s fine. his reputation isn’t'],
    turns: [
      ['poor doug', 'he’s eating through it. bravely. an entire bagel', [
        ['where’d he get a bagel', 'nobody asks doug that'],
      ]],
      ['team crow', 'leave. come back when you’ve reflected'],
    ] },

  { id: 'p-alma', on: 'snap', who: 'crew', at: /alma mater/i, near: 30,
    open: ['Rafa: ALMA!', 'Anika: You have to take one with her at graduation. It’s legally binding.'],
    turns: [['practicing early', 'Zoe: she hasn’t blinked in a hundred years. ultimate model'], ['she seemed nice', 'Rafa: she opened her arms and everything']] },
  { id: 'p-union', on: 'snap', who: 'crew', at: /illini union(?! book| warehouse)/i, near: 60,
    open: ['Rafa: the union!! are you near the food court. this is urgent', 'Zoe: there’s a basement bowling alley in there and i think about it daily'],
    turns: [['bowling later?', 'Anika: I bowl with terrifying geometry.'], ['just passing through', 'Rafa: nobody JUST passes through the union. check your hands for fries']] },
  { id: 'p-books', on: 'snap', who: 'crew', at: /bookstore|book ?store/i,
    open: ['Anika: If you’re buying a textbook in there, put it down and back away.', 'Rafa: get me an orange hoodie. i only have six'],
    turns: [['seven is a good number', 'Rafa: SEVEN IS A GREAT NUMBER']] },
  { id: 'p-quad', on: 'snap', who: 'crew', at: /^(the )?(main )?quad(rangle)?$/i, near: 90,
    open: ['Zoe: the quad looks like a painting today', 'Rafa: i napped on that exact grass. life changing'],
    turns: [['which grass', 'Rafa: all of it. systematically'], ['come hang out', 'Anika: Can’t. Looking at your photo and sighing supportively.']] },
  { id: 'p-altgeld', on: 'snap', who: 'crew', at: /altgeld/i,
    open: ['Zoe: altgeld looks like a castle where they teach calculus', 'Rafa: when the chimes hit i feel like i should be knighted'],
    turns: [['i knight thee rafa', 'Rafa: {SIR=LADY|SIR@life.rafa} rafa. finally'], ['it’s giving hogwarts', 'Anika: With worse parking.']] },
  { id: 'p-foellinger', on: 'snap', who: 'crew', at: /foellinger aud/i,
    open: ['Anika: Foellinger. I took an exam in there with 900 strangers and one shared cough.', 'Zoe: there’s a pineapple on top of the dome. look it up'],
    turns: [['why a pineapple', 'Zoe: hospitality. or the architect was hungry'], ['i sat in the back and ascended', 'Rafa: the back row is a different zip code']] },
  { id: 'p-lincoln', on: 'snap', who: 'crew', at: /lincoln hall/i, near: 35,
    open: ['Anika: Rub Lincoln’s nose for luck. Right now.', 'Zoe: gently. he’s been through enough'],
    turns: [['rubbed it', 'Rafa: you’re passing everything now. even classes you aren’t in'], ['i don’t touch statues', 'Anika: Then your GPA is on its own.']] },
  { id: 'p-grainger', on: 'snap', who: 'crew', at: /grainger/i, near: 55,
    open: ['Anika: Grainger! Shh. I’m shushing you over text.', 'Rafa: is grainger bob there. tell bob i’m sorry'],
    turns: [['what did you do to bob', 'Rafa: bob knows'], ['it’s so quiet in here', 'Zoe: you can hear people dropping classes']] },
  { id: 'p-library', on: 'snap', who: 'crew', at: /main library|undergraduate library/i, near: 55,
    open: ['Zoe: the library. sacred. dusty. perfect', 'Anika: Fun fact, they built one underground so it wouldn’t shade the corn.'],
    turns: [['the corn comes first', 'Rafa: the corn has ALWAYS come first'], ['that can’t be real', 'Anika: Look it up. This school loves corn more than us.']] },
  { id: 'p-corn', on: 'snap', who: 'crew', at: /morrow plots/i, near: 60,
    open: ['Rafa: THE ANCIENT CORN', 'Anika: Oldest experimental field in the Americas. Show respect.'],
    turns: [['respect to the corn', 'Zoe: it’s older than every opinion you’ve ever had'], ['looks like regular corn', 'Anika: Delete this before an agronomist sees.']] },
  { id: 'p-stadium', on: 'snap', who: 'crew', at: /memorial stadium|zuppke|grange grove/i, near: 160,
    open: ['Rafa: THAT’S WHERE LEGENDS ARE MADE', 'Rafa: and where i lost a shoe in 2024'],
    turns: [['how do you lose one shoe', 'Rafa: we scored. emotions were high'], ['found your shoe', 'Rafa: keep it. it belongs to the stadium now']] },
  { id: 'p-farm', on: 'snap', who: 'crew', at: /state farm|assembly hall/i, near: 120,
    open: ['Zoe: it looks like a spaceship landed to watch basketball', 'Rafa: if it takes off during a game i’m staying on board'],
    turns: [['where would it go', 'Rafa: hopefully somewhere with a better parking situation']] },
  { id: 'p-krannert', on: 'snap', who: 'crew', at: /krannert (center|art)|foellinger great|tryon|colwell/i, near: 70,
    open: ['Zoe: culture! finally. someone in this chat has range', 'Rafa: i was told to stop clapping between movements once. growth'],
    turns: [['come see something with me', 'Zoe: yes. i’ll wear my long coat and nod thoughtfully'], ['i just like the building', 'Zoe: that’s how it gets you']] },
  { id: 'p-siebel', on: 'snap', who: 'crew', at: /siebel center for comp/i,
    open: ['Anika: Siebel. I can smell the hackathon from here.', 'Rafa: someone in there is writing code that will grade me'],
    turns: [['it gave you a C', 'Rafa: generous! thank the computer']] },
  { id: 'p-eng', on: 'snap', who: 'crew', at: /bardeen|engineering hall|everitt|talbot|electrical and computer/i, near: 60,
    open: ['Rafa: engineering side. everyone up there walks like they’re late for a robot', 'Anika: They usually are.'],
    turns: [['saw a robot', 'Zoe: did you say hi. you have to be polite before the uprising'], ['i’m lost up here', 'Rafa: follow the guy with the most cables']] },
  { id: 'p-arc', on: 'snap', who: 'crew', at: /activities and recreation|\bARC\b|campus recreation/i, near: 70,
    open: ['Rafa: the ARC? are you getting swole without us', 'Anika: Stretch. I’m serious this time.'],
    turns: [['leg day', 'Rafa: see you never. you won’t be able to walk here'], ['just here for the smoothie', 'Zoe: the honest athlete']] },
  { id: 'p-ike', on: 'snap', who: 'crew', at: /ikenberry|\bISR\b|illinois street residence|dining (hall|center)|student dining/i, near: 50,
    open: ['Rafa: DINING HALL CONTENT', 'Rafa: rate the cereal wall. quickly'],
    turns: [['10/10 cereal', 'Rafa: i’m transferring back into a meal plan tonight'], ['mid today', 'Anika: Harsh but I trust you.']] },
  { id: 'p-japan', on: 'snap', who: 'crew', at: /japan house|arboretum/i, near: 120,
    open: ['Zoe: this is the most peaceful photo ever sent to this chat', 'Anika: My heart rate dropped four points.'],
    turns: [['you should come out here', 'Zoe: on my way. walking slowly and meaningfully'], ['inner peace achieved', 'Rafa: can you bring some back in a to-go box']] },
  { id: 'p-kams', on: 'snap', who: 'crew', at: /\bkam'?s\b/i, near: 20,
    open: ['Rafa: KAMS. without. ME?', 'Anika: It’s not even the weekend. Is it the weekend? I lost track.'],
    turns: [['get over here', 'Rafa: already putting on my going-out flannel'], ['just walking by', 'Zoe: that’s what they all say']] },
  { id: 'p-green', on: 'snap', who: 'crew', at: /\bgreen st(reet)?\b(?! tower)|campustown/i,
    open: ['Rafa: green street! bring me back literally anything', 'Anika: Within reason.'],
    turns: [['one (1) napkin coming up', 'Rafa: frame it'], ['no promises', 'Zoe: bring back a story at least']] },
  { id: 'p-observe', on: 'snap', who: 'crew', at: /observatory/i, near: 35,
    open: ['Zoe: the observatory! tiny and cosmic', 'Anika: They measured starlight there over a century ago. Chills.'],
    turns: [['i measured some starlight too', 'Anika: With what.'], ['space is big', 'Rafa: groundbreaking. publish it']] },
  { id: 'p-bell', on: 'snap', who: 'crew', at: /bell tower|mcfarland/i, near: 40,
    open: ['Rafa: the bell tower! i tried to fight it once because it woke me up', 'Zoe: who won'],
    turns: [['the tower, obviously', 'Rafa: it had reach']] },
  { id: 'p-armory', on: 'snap', who: 'crew', at: /^armory$/i, near: 60,
    open: ['Anika: The Armory. I’ve run exactly one lap in there and retired.', 'Rafa: it looks like a loaf of bread for giants'],
    turns: [['now i’m hungry', 'Rafa: now you’re always hungry. welcome']] },
  { id: 'p-museum', on: 'snap', who: 'crew', at: /spurlock|museum/i,
    open: ['Zoe: a museum! look at something old and feel mysterious', 'Anika: Free admission is my favorite price.'],
    turns: [['feeling very mysterious', 'Zoe: knew you had it in you']] },
  { id: 'p-creek', on: 'snap', who: 'crew', at: /boneyard|scott park/i, near: 40,
    open: ['Rafa: the creek! engineering’s emotional support water', 'Zoe: it’s giving “river, but make it homework”'],
    turns: [['it’s kind of nice actually', 'Anika: After rain it’s kind of a lot.']] },
  { id: 'p-barns', on: 'snap', who: 'crew', at: /round barn/i, near: 80,
    open: ['Rafa: why are the barns ROUND', 'Anika: Something about efficiency. Or ghosts hate corners.'],
    turns: [['it’s ghosts', 'Zoe: it’s always ghosts']] },
  { id: 'p-terminal', on: 'snap', who: 'crew', at: /illinois terminal|^champaign-urbana$/i, near: 50,
    open: ['Anika: Are you leaving? Who approved this?', 'Rafa: bring back deep dish or don’t come back'],
    turns: [['just looking at trains', 'Zoe: extremely normal and peaceful hobby. proud of you'], ['chicago run', 'Rafa: DEEP DISH. remember your oath']] },
  { id: 'p-home', on: 'snap', who: 'crew', at: /211 e(ast)? john|411 e(ast)? healey|weston/i, near: 20,
    open: ['Rafa: is that your place? i can see a crumb on the floor that i left', 'Zoe: the lighting in there is criminal and i mean that kindly'],
    turns: [['come over', 'Anika: Only if Teddy isn’t “brewing” anything.'], ['clean it up then rafa', 'Rafa: that crumb is load-bearing']] },
  { id: 'p-target', on: 'snap', who: 'crew', at: /^target$/i, near: 25,
    open: ['Anika: Go in for toothpaste, come out $60 later. Be strong.', 'Rafa: get the good popcorn'],
    turns: [['too late. bought a lamp', 'Zoe: every lamp is a self-portrait']] },
  { id: 'p-froyo', on: 'snap', who: 'crew', at: /cocomero|insomnia/i, near: 20,
    open: ['Rafa: you’re getting treats WITHOUT the council?', 'Zoe: i felt this betrayal in my teeth'],
    turns: [['i’ll bring you some', 'Rafa: the council forgives you']] },

  { id: 'p-cafe', on: 'snap', who: 'crew', tag: 'cafe',
    open: ['Anika: {place}. Good choice. Their espresso could restart a heart.', 'Zoe: order the thing with the most foam and stare out a window'],
    turns: [['already on cup three', 'Anika: I take back the heart comment. Call me if you vibrate.']] },
  { id: 'p-bar', on: 'snap', who: 'crew', tag: 'bar',
    open: ['Rafa: {place}! save me a seat', 'Anika: Water between every drink. I’m not asking.'],
    turns: [['yes doctor', 'Anika: Not yet. But yes.'], ['seat’s saved', 'Rafa: omw. which way is it. don’t tell me. i’ll sense it']] },
  { id: 'p-eat', on: 'snap', who: 'crew', tag: 'food',
    open: ['Rafa: {place}?? what did you get. describe it slowly', 'Zoe: {he@life.rafa}’s pressed against {his@life.rafa} phone'],
    turns: [['it was incredible', 'Rafa: i have never been more betrayed or more proud'], ['mid honestly', 'Anika: Noted in the spreadsheet.']] },
  { id: 'p-eat2', on: 'snap', who: 'crew', tag: 'food',
    open: ['Anika: Is that lunch or an emotional support meal?', 'Rafa: both are valid'],
    turns: [['both', 'Zoe: the most balanced diet']] },
  { id: 'p-dorm', on: 'snap', who: 'crew', tag: 'dorm',
    open: ['Zoe: dorms. i can smell the microwave popcorn through the screen', 'Rafa: someone’s RA is writing an email right now'],
    turns: [['it’s about rafa', 'Rafa: it’s ALWAYS about rafa']] },
  { id: 'p-greek', on: 'snap', who: 'crew', tag: 'greek',
    open: ['Rafa: if you hear chanting just keep walking', 'Anika: Or join. Networking is networking.'],
    turns: [['kept walking', 'Zoe: wise']] },
  { id: 'p-class', on: 'snap', who: 'crew', tag: 'academic',
    open: ['Anika: {place}? On purpose? In your free time?', 'Rafa: couldn’t be me. i avoid academic buildings on principle'],
    turns: [['it’s beautiful in its way', 'Zoe: concrete can be tender'], ['wrong building actually', 'Rafa: CLASSIC. proud of you']] },
  { id: 'p-park', on: 'snap', who: 'crew', tag: 'park',
    open: ['Zoe: green space. healing. i’m breathing for you', 'Rafa: is there a duck. zoom in on the duck'],
    turns: [['there’s a duck', 'Rafa: MAJESTIC'], ['no ducks', 'Rafa: then it’s just outside']] },
  { id: 'p-lot', on: 'snap', who: 'crew', tag: 'parking',
    open: ['Zoe: a photo of parking. bleak. honest. 9/10', 'Rafa: i also love asphalt'],
    turns: [['it’s art', 'Zoe: i’ll hang it in the hallway']] },
  { id: 'p-shop', on: 'snap', who: 'crew', tag: 'store',
    open: ['Anika: Whatever you’re about to buy at {place}, you don’t need it.', 'Rafa: you might need it'],
    turns: [['i need it', 'Anika: Send the receipt so I can sigh accurately.']] },

  { id: 'p-class2', on: 'snap', who: 'crew', tag: 'academic',
    open: ['Zoe: i had a 3 hour lecture in a room like that once. i aged a year', 'Rafa: i think my water bottle still lives there'],
    turns: [['i’ll look for it', 'Rafa: it has stickers and emotional value']] },
  { id: 'p-class3', on: 'snap', who: 'crew', tag: 'academic',
    open: 'Anika: If you’re near an outlet in there, guard it with your life.',
    turns: [['guarding', 'Anika: That’s the spirit of finals week.']] },
  { id: 'p-cafe2', on: 'snap', who: 'crew', tag: 'cafe',
    open: ['Rafa: coffee run without me is a crime in several states', 'Zoe: name one'],
    turns: [['illinois, apparently', 'Rafa: ILLINOIS. obviously']] },
  { id: 'p-park2', on: 'snap', who: 'crew', tag: 'park',
    open: ['Anika: Touching grass. I’m so proud I could cry.', 'Rafa: pics of you outside?? character development'],
    turns: [['i go outside!', 'Zoe: cite your sources']] },

  { id: 'p-selfie', on: 'snap', who: 'crew', tag: 'selfie',
    open: ['Rafa: THE FACE CARD', 'Zoe: strong jaw. haunted eyes. 10/10'],
    turns: [['thank you thank you', 'Anika: Your posture, though.'], ['deleting this', 'Rafa: too late it’s my wallpaper']] },
  { id: 'p-selfie2', on: 'snap', who: 'crew', tag: 'selfie',
    open: ['Anika: You look like you slept four hours and fought a goose.', 'Rafa: iconic'],
    turns: [['five hours. two geese', 'Zoe: a saga']] },
  { id: 'p-dark', on: 'snap', who: 'crew', tag: 'night',
    open: ['Zoe: night photography. moody. i see three pixels and a dream', 'Rafa: is that bigfoot'],
    turns: [['it’s art, zoe gets it', 'Zoe: i always get it'], ['yes it’s bigfoot', 'Rafa: HE LOOKS GREAT']] },
  { id: 'p-dark2', on: 'snap', who: 'crew', tag: 'night',
    open: 'Anika: It’s very late for a photo walk. Share your location. The real one.',
    turns: [['heading back now', 'Anika: Good. Text when home.']] },
  { id: 'p-again', on: 'snap', who: 'crew', tag: 'again',
    open: ['Rafa: another one from {place}! you live there now?', 'Anika: Consistent. I appreciate a controlled variable.'],
    turns: [['it’s my spot', 'Zoe: claim it. put a little flag']] },
  { id: 'p-again2', on: 'snap', who: 'crew', tag: 'again',
    open: 'Zoe: a series on {place}. very committed. the sequel has more longing',
    turns: [['the trilogy drops friday', 'Rafa: i’ll buy tickets with exposure']] },
  { id: 'p-hush', on: 'snap', who: 'crew', tag: 'hushed',
    open: ['Anika: That’s a meaningful place. Thank you for sharing it.', 'Zoe: glad you stopped there for a minute'] },
  { id: 'p-any1', on: 'snap', who: 'crew', tag: 'any',
    open: ['Rafa: {place}! i’ve been there. i think. i’ve been most places once', 'Zoe: the composition is sneaky good'],
    turns: [['i have an eye', 'Zoe: you have AN eye. keep going'], ['rafa you’ve never been', 'Rafa: i’ve been in spirit']] },
  { id: 'p-any2', on: 'snap', who: 'crew', tag: 'any',
    open: ['Anika: Why are you at {place}?', 'Anika: Not judging. Plotting it on my map.'],
    turns: [['side quest', 'Rafa: the side quests are the real game'], ['stop mapping me', 'Anika: No. 📍']] },
  { id: 'p-any3', on: 'snap', who: 'crew', tag: 'any',
    open: ['Zoe: {place} in this light? stunning. marry the light', 'Rafa: can i be the {best man=maid of honor|best man@life.rafa}'],
    turns: [['you’re the {best man=maid of honor|best man@life.rafa}', 'Rafa: i’m gonna cry during the toast']] },
  { id: 'p-any4', on: 'snap', who: 'crew', tag: 'any',
    open: 'Rafa: posting this on the fridge. we don’t have a shared fridge. i’ll find one',
    turns: [['use teddy’s', 'Anika: Teddy’s fridge is a biohazard with a light on.']] },
  { id: 'p-any5', on: 'snap', who: 'crew', tag: 'any',
    open: ['Anika: {place}. Solid. Very well documented.', 'Rafa: {she@life.anika}’s going to grade it'],
    turns: [['what’s my grade', 'Anika: B+. Take the lens cap off your soul next time.']] },
  { id: 'p-any6', on: 'snap', who: 'crew', tag: 'any',
    open: ['Rafa: wait is there food near {place}', 'Zoe: {his@life.rafa} only question. ever. about anything'],
    turns: [['there’s always food', 'Rafa: say no more. already walking'], ['just vibes', 'Rafa: can’t eat vibes. i’ve tried']] },
  { id: 'p-vague1', on: 'snap', who: 'crew', tag: 'vague',
    open: ['Rafa: where IS this. i love it. i’m lost', 'Zoe: liminal. obsessed'],
    turns: [['no idea honestly', 'Anika: Concerning. Beautiful, but concerning.'], ['secret spot', 'Rafa: i’ll find it in 6-8 years']] },
  { id: 'p-vague2', on: 'snap', who: 'crew', tag: 'vague',
    open: ['Anika: I can’t identify this location and it’s upsetting me.', 'Rafa: first time for everything'],
    turns: [['a mystery for once', 'Anika: I will solve it by morning.']] },
  { id: 'p-vague3', on: 'snap', who: 'crew', tag: 'vague',
    open: ['Zoe: no context. just an image. like a poem', 'Rafa: i’m setting it as the chat photo'],
    turns: [['please don’t', 'Rafa: done. no takebacks']] },
  { id: 'p-vague4', on: 'snap', who: 'crew', tag: 'vague',
    open: 'Rafa: this goes hard and i don’t know why',
    turns: [['it’s the angle', 'Anika: It’s always the angle.']] },
];
