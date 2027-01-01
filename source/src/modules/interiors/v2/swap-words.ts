
export interface Notes { head: string; lines: string[]; side: string; more: string[]; sketch: Sketch }
export type Sketch = 'week' | 'flow' | 'chart' | 'court' | 'table' | 'arch' | 'plant' | 'staff'
  | 'network' | 'tree' | 'mind' | 'curve' | 'wave' | 'pulse' | 'helix' | 'orbit' | 'beam' | 'plan' | 'cycle' | 'hoops';
export interface Slide { title: string; sub: string; rows: [string, string][]; tone: [string, string] }
export interface Topic { notes: Notes[]; slide: Slide; }

const n = (head: string, lines: string, sketch: Sketch, side: string, more: string): Notes => ({ head, lines: lines.split('|'), sketch, side, more: more.split('|') });
const s = (title: string, sub: string, rows: string, tone: [string, string]): Slide => ({ title, sub, tone, rows: rows.split('|').map((r) => r.split('=') as [string, string]) });

export const TOPICS = {
  church: {
    notes: [
      n('Sunday School', 'Welcome & prayer|The Good Samaritan|Who is my neighbor?|Craft time', 'arch', 'Remember', 'Love one another|Be kind|Share with others'),
      n('Bible Study', 'Psalm 23|Read verses 1-3|What brings you peace?|Closing prayer', 'week', 'This week', 'Choir Wed 7 pm|Potluck Sunday|Food pantry Sat'),
    ],
    slide: s('Welcome', 'We are glad you are here', '9:00=Coffee & fellowship|10:00=Worship|11:15=Sunday school|Wed=Choir practice', ['#5a3d6e', '#c08a4a']),
  },
  jewish: {
    notes: [n('Torah Study', 'This week\'s portion|Read with a partner|Questions to discuss|Shabbat shalom', 'arch', 'This week', 'Kabbalat Shabbat 6 pm|Hebrew class Tue|Community dinner')],
    slide: s('Shalom', 'Welcome to our community', 'Fri 6:00=Shabbat services|Sat 10:00=Morning service|Tue 7:00=Hebrew class|Thu 6:30=Community dinner', ['#1f4a7a', '#6f9cc8']),
  },
  muslim: {
    notes: [n('Weekend School', 'Alif  Ba  Ta|Recitation practice|Stories of the prophets|Good manners', 'arch', 'This week', 'Jumu\'ah 1:30|Youth halaqa Sat|Community iftar')],
    slide: s('Assalamu alaikum', 'Welcome', '1:30=Jumu\'ah prayer|Sat 10:00=Weekend school|Sat 6:00=Youth halaqa|Sun 12:00=Community lunch', ['#1f5a48', '#b8964a']),
  },
  faith: {
    notes: [n('Gathering', 'Opening reflection|Reading together|Small group sharing|Closing circle', 'week', 'This month', 'Community meal|Service day|Music night')],
    slide: s('Welcome', 'All are welcome here', '10:00=Gathering|11:15=Fellowship hour|Wed 7:00=Study circle|Sat 9:00=Service day', ['#3d5a5a', '#b08a5a']),
  },
  office: {
    notes: [
      n('Q3 Goals', 'Launch client portal|Cut onboarding time|Hire 2 analysts|Renew vendor contract', 'flow', 'Action items', 'Dana - budget draft|Sam - client follow-up|Priya - demo Friday'),
      n('Team Standup', 'Done: billing update|Next: Q4 forecast|Blocked: approvals|Retro at 3', 'chart', 'Parking lot', 'Holiday schedule|New hire training|Office move?'),
    ],
    slide: s('Quarterly Review', 'Team meeting', '9:30=Welcome|10:00=Results|10:45=Roadmap|11:30=Questions', ['#1d3b5c', '#3f8fa8']),
  },
  finance: {
    notes: [n('Monthly Targets', 'New accounts: 40|Loan reviews by Thu|Compliance training|Client appreciation day', 'chart', 'To do', 'Audit checklist|Update rate sheet|Call back clients')],
    slide: s('Branch Meeting', 'Monthly review', '8:30=Goals|8:45=Service scores|9:00=Compliance|9:15=Questions', ['#1e4a3c', '#5a9a78']),
  },
  civic: {
    notes: [n('Staff Meeting', 'Permit backlog|Budget hearing prep|Public comment summary|Street repair schedule', 'table', 'Deadlines', 'Mon - agenda posted|Wed - committee|Fri - monthly report')],
    slide: s('Public Meeting', 'Today\'s agenda', '1.=Call to order|2.=Public comment|3.=Old business|4.=New business', ['#263a5a', '#8a6a3a']),
  },
  care: {
    notes: [
      n('Morning Huddle', 'Staffing: 6 RNs, 2 MAs|Flu shots available|Room 4 - isolation|Supply order by noon', 'table', 'Reminders', 'Hand hygiene|Chart before 5|Huddle 8:15'),
      n('Care Team', 'Discharge planning|Follow-up calls|Interpreter at 2|Lab results pending', 'week', 'This week', 'CPR refresher|Inventory check|Staff lunch Fri'),
    ],
    slide: s('Care Team Huddle', 'Today', '8:15=Staffing|8:25=Patient flow|8:35=Safety moment|8:45=Questions', ['#1c5a6a', '#5aa8a0']),
  },
  vet: {
    notes: [n('Rounds', 'Kennel 2 - post-op|Ward B - fluids|Vaccines at 10|Surgery prep 1 pm', 'table', 'To do', 'Call owners|Restock pharmacy|Discharge notes')],
    slide: s('Morning Rounds', 'Patient care', '8:00=Overnight cases|8:20=Surgery schedule|8:40=Discharges|8:50=Questions', ['#2a4a6a', '#6aa08a']),
  },
  safety: {
    notes: [n('Shift Briefing', 'Roll call 0700|Road closure - Main St|Community event Sat|Equipment check', 'table', 'Assignments', 'Unit 1 - North|Unit 2 - South|Training 1300')],
    slide: s('Shift Briefing', 'Operations update', '0700=Roll call|0710=Overnight events|0720=Assignments|0730=Training', ['#5a1e22', '#a84a3a']),
  },
  sport: {
    notes: [n('Game Plan', 'Warm-up 15 min|Pressure the ball|Talk on defense|Finish strong', 'court', 'Practice', '6:00 Lift|3:30 Film|4:15 Practice')],
    slide: s('Team Meeting', 'Game week', '3:00=Film review|3:45=Walkthrough|5:00=Practice|6:30=Team dinner', ['#13294b', '#e84a27']),
  },
  works: {
    notes: [n('Work Orders', '#412 HVAC - Bldg C|#415 Dock door|#418 Pump service|Parts due Thursday', 'table', 'Safety', 'Wear PPE|Lock out / tag out|Days safe: 214')],
    slide: s('Operations Update', 'This week', '7:00=Safety briefing|7:15=Work orders|7:30=Deliveries|7:45=Assignments', ['#3a4048', '#c88a2a']),
  },
  trade: {
    notes: [n('This Week', 'Inventory count Mon|New shipment Wed|Window display|Holiday hours', 'week', 'Staff', 'Open: Jess|Close: Marco|Cover Sat?')],
    slide: s('Store Meeting', 'This week', '9:00=Sales recap|9:10=New arrivals|9:20=Schedule|9:30=Questions', ['#4a3a5a', '#c07a6a']),
  },
  kitchen: {
    notes: [n('Pre-Shift', 'Special: braised short rib|86: salmon|Party of 12 at 7|Allergy: table 9', 'week', 'Prep list', 'Stock|Sauces|Desserts x20')],
    slide: s('Staff Meeting', 'This week', '3:00=New menu|3:15=Tasting|3:30=Schedule|3:45=Questions', ['#6a2a22', '#c8903a']),
  },
  hotel: {
    notes: [n('Welcome, Guests', 'Wi-Fi: GuestNet|Coffee in the foyer|Lunch at 12:30|Checkout 11 am', 'flow', 'Agenda', 'Introductions|Workshop|Next steps')],
    slide: s('Welcome', 'Conference center', '9:00=Registration|9:30=Keynote|12:30=Lunch|2:00=Breakouts', ['#2e3e50', '#a88a5a']),
  },
  community: {
    notes: [
      n('Today\'s Workshop', 'Welcome circle|Share your goals|Group activity|What\'s next?', 'week', 'Coming up', 'Game night Thu|Community dinner|Garden day Sat'),
      n('Planning', 'Spring festival|Volunteers needed|Budget check-in|Thank-you notes', 'flow', 'Sign up', 'Setup crew|Food table|Cleanup'),
    ],
    slide: s('Welcome', 'Community programs', 'Mon=After-school club|Wed=Workshop|Thu=Game night|Sat=Community dinner', ['#2f5a4a', '#d0904a']),
  },
  kids: {
    notes: [n('After School', 'Snack|Homework help|Art project|Outdoor games', 'week', 'Our rules', 'Be kind|Take turns|Have fun')],
    slide: s('Welcome, Club!', 'Today\'s plan', '3:00=Snack|3:30=Homework help|4:15=Games|5:00=Pickup', ['#2a5a8a', '#e0a030']),
  },
  garden: {
    notes: [n('In the Garden', 'Start seeds indoors|Water deeply|Compost scraps|Harvest by August', 'plant', 'Planting', 'Tomatoes - May|Lettuce - April|Squash - June')],
    slide: s('Garden Workshop', 'Growing together', '10:00=Soil basics|10:30=Seed starting|11:15=Planting|12:00=Harvest share', ['#2f5a2a', '#a8b04a']),
  },
  music: {
    notes: [n('Rehearsal', 'Scales - B flat|Mvt II, mm. 40-72|Watch the tempo|Full run-through', 'staff', 'Concert', 'Dress rehearsal Thu|Black attire|Call time 6:30')],
    slide: s('Rehearsal', 'Concert week', '4:00=Warm-up|4:15=Sectionals|5:00=Full ensemble|6:30=Notes', ['#4a1e2e', '#b08a4a']),
  },
  studio: {
    notes: [n('Critique', 'Composition|Value & contrast|Color studies|Final pieces Friday', 'flow', 'Supplies', 'Charcoal|Gesso|Brushes')],
    slide: s('Studio Review', 'Works in progress', '1:00=Introductions|1:15=Presentations|2:30=Critique|3:15=Wrap-up', ['#3a3a48', '#c06a5a']),
  },
  residents: {
    notes: [n('Leasing', 'Tours at 11 and 2|Renewals due 15th|Unit 304 move-in|Pool opens May 1', 'week', 'Maintenance', 'Check filters|Hallway lights|Package room')],
    slide: s('Welcome Home', 'Resident events', 'Tue=Coffee social|Thu=Fitness class|Sat=Movie night|Sun=Brunch', ['#34404e', '#b0906a']),
  },
  event: {
    notes: [n('Event Run of Show', '4:00 Load in|5:30 Doors|6:00 Dinner|8:00 Program', 'flow', 'Checklist', 'Linens|Microphones|Signage')],
    slide: s('Welcome', 'Thank you for joining us', '5:30=Doors open|6:00=Reception|7:00=Program|9:00=Celebration', ['#3a2a4a', '#c09a5a']),
  },
  computers: {
    notes: [
      n('Computer Lab', 'Save work to the cloud|Printing: 50 pages free|Log off when done|Report problems', 'network', 'Help desk', 'Mon-Fri 9-5|Password resets|Wi-Fi setup'),
      n('Coding Workshop', 'Variables & loops|Functions|Debug in pairs|Build a small app', 'tree', 'Remember', 'Commit often|Test as you go|Ask for help'),
    ],
    slide: s('Computer Lab', 'Getting started', '1.=Sign in|2.=Open your files|3.=Send to print|4.=Log off', ['#1c3358', '#4a90c8']),
  },
  code: {
    notes: [
      n('Sprint 14', 'Fix cache bug|API rate limits|Write unit tests|Release Thursday', 'tree', 'Pipeline', 'Build|Test|Deploy'),
      n('System Design', 'Load balancer|Service layer|Replicated database|p99 < 200 ms', 'network', 'Open issues', 'Memory leak?|Retry backoff|Add metrics'),
    ],
    slide: s('Sprint Review', 'Engineering team', '10:00=Demo|10:20=Metrics|10:35=Incidents|10:50=Next sprint', ['#1c2c4c', '#6a7ad0']),
  },
  study: {
    notes: [
      n('Study Group', 'Review chapters 5-7|Practice problems|Make flash cards|Quiz each other', 'mind', 'Due soon', 'Essay draft Mon|Quiz Wednesday|Midterm Friday'),
      n('Group Project', 'Pick a topic|Split the research|Draft slides|Rehearse Thursday', 'mind', 'Who does what', 'Maya - intro|Leo - research|Ana - slides'),
    ],
    slide: s('Study Session', 'Group work', '4:00=Review notes|4:30=Practice set|5:15=Questions|5:45=Wrap-up', ['#2c4a5a', '#d0a050']),
  },
  neighbors: {
    notes: [
      n('Resident Meeting', 'Welcome new neighbors|Courtyard cleanup|Movie night ideas|Suggestions?', 'week', 'Coming up', 'Potluck Friday|Book club Tue|Game night'),
      n('Community Board', 'Who has a spare charger?|Carpool to the airport|Lost: blue umbrella|Thanks for the cookies!', 'mind', 'This month', 'Coffee social|Swap meet|Garden day'),
    ],
    slide: s('Welcome Home', 'Resident events', 'Tue=Coffee social|Thu=Fitness class|Sat=Movie night|Sun=Brunch', ['#34404e', '#b0906a']),
  },
  hall: {
    notes: [
      n('Floor Meeting', 'Quiet hours after 10|Study break Sunday|Intramural sign-ups|Ideas for next month', 'week', 'Hall council', 'Movie night|Pancake breakfast|Service day'),
    ],
    slide: s('Hall Programs', 'This month', 'Mon=Study break|Wed=Floor meeting|Fri=Game night|Sun=Brunch', ['#13294b', '#e07a3a']),
  },
  chapter: {
    notes: [n('Chapter Meeting', 'Officer reports|Philanthropy week|Recruitment plans|Formal committee', 'table', 'Committees', 'Social|Scholarship|Service')],
    slide: s('Chapter Meeting', 'This week', '7:00=Call to order|7:10=Reports|7:30=New business|7:50=Announcements', ['#3a2a4a', '#c0a060']),
  },
  campus: {
    notes: [
      n('This Week', 'Advising appointments|Registration deadline|Scholarship review|Open house planning', 'week', 'To do', 'Update website|Answer emails|Order supplies'),
      n('Staff Meeting', 'Fall enrollment|Orientation schedule|Student survey results|Budget update', 'table', 'Follow up', 'Send minutes|Book the room|Share slides'),
    ],
    slide: s('Staff Meeting', 'Campus services', '9:00=Updates|9:15=Enrollment|9:30=Events|9:45=Questions', ['#13294b', '#d8703a']),
  },
  research: {
    notes: [
      n('Group Meeting', 'Progress updates|Journal club|Conference abstracts|Next experiments', 'curve', 'Deadlines', 'Draft - Monday|Poster - Friday|Grant - 15th'),
      n('Project Plan', 'Research question|Methods|Data collection|Analysis & write-up', 'flow', 'To do', 'Literature review|Pilot study|Book equipment'),
    ],
    slide: s('Research Meeting', 'This week', '2:00=Updates|2:15=Results|2:40=Discussion|2:55=Next steps', ['#24384e', '#5a9ab0']),
  },
  letters: {
    notes: [
      n('Close Reading', 'Who is speaking?|Imagery & tone|What is left unsaid?|Thesis in one line', 'mind', 'Themes', 'Memory|Home|Identity'),
      n('Essay Workshop', 'Claim + evidence|Revise the opening|Peer review|Cite your sources', 'tree', 'Reading', 'Chapters 4-6|Two poems|Response due Tue'),
    ],
    slide: s('Seminar', 'Reading and response', '1.=Opening question|2.=Close reading|3.=Discussion|4.=Writing', ['#5a2e2a', '#c09a60']),
  },
  society: {
    notes: [
      n('Seminar', 'Key argument?|Historical context|Whose voices are missing?|Discussion questions', 'mind', 'Next week', 'Reading response|Archive visit|Presentations'),
      n('Policy & Society', 'Define the problem|Stakeholders|Compare case studies|Evaluate outcomes', 'flow', 'Methods', 'Interviews|Surveys|Archives'),
    ],
    slide: s('Seminar', 'Today\'s discussion', '1.=Context|2.=Readings|3.=Case study|4.=Open questions', ['#4a3a5e', '#c8a060']),
  },
  language: {
    notes: [
      n('Conversation', 'Bonjour! / Hola!|Introduce yourself|Ask for directions|Role-play in pairs', 'tree', 'Grammar', 'Present tense|Past tense|Pronouns'),
      n('Linguistics', 'Phonemes|Morphemes|Syntax trees|Language change', 'tree', 'Practice', 'Transcribe|Gloss|Parse'),
    ],
    slide: s('Language Class', 'Today', '1.=Warm-up|2.=Vocabulary|3.=Pair work|4.=Review', ['#2a4a6a', '#d08a50']),
  },
  law: {
    notes: [
      n('Case Brief', 'Facts|Issue|Holding|Reasoning', 'tree', 'Review', 'Precedent|Dissent|Policy'),
      n('Moot Court', 'Standard of review|Standing|Opening argument|Rebuttal - 3 min', 'flow', 'Prep', 'Read the record|Cite check|Practice Q&A'),
    ],
    slide: s('Case Discussion', 'Seminar', '1.=Facts|2.=Issue|3.=Holding|4.=Discussion', ['#4a2028', '#b09050']),
  },
  legal: {
    notes: [
      n('Case Calendar', 'Motion due Friday|Deposition Tuesday|Discovery responses|Client meeting 2 pm', 'table', 'To do', 'File exhibits|Call mediator|Draft settlement'),
      n('Trial Prep', 'Witness list|Exhibit binders|Jury instructions|Opening statement', 'flow', 'Deadlines', 'Mon - filing|Wed - hearing|Fri - brief'),
    ],
    slide: s('Case Review', 'Attorney meeting', '9:00=Docket|9:20=Filings|9:40=Settlements|9:55=Assignments', ['#3a2630', '#a88a58']),
  },
  psychology: {
    notes: [
      n('Study Design', 'Hypothesis|Random assignment|n = 120|Control condition', 'curve', 'Measures', 'Reaction time|Recall|Survey'),
      n('Memory', 'Encoding|Storage|Retrieval|Working memory', 'flow', 'Lab', 'Consent forms|Pilot data|IRB renewal'),
    ],
    slide: s('Lab Meeting', 'Research update', '1:00=Recruitment|1:15=Pilot results|1:40=Analysis|1:55=Next steps', ['#3e3460', '#8a80c8']),
  },
  teaching: {
    notes: [
      n('Lesson Plan', 'Learning goals|Warm-up|Small group work|Exit ticket', 'mind', 'Assess', 'Observe|Question|Reflect'),
      n('Curriculum Design', 'What should students know?|Scaffold the task|Inclusive practice|Feedback loops', 'flow', 'Practicum', 'Observe Tue|Teach Thu|Journal Fri'),
    ],
    slide: s('Teaching Seminar', 'Today', '1.=Goals|2.=Model lesson|3.=Group design|4.=Reflection', ['#2e5a4a', '#e0a848']),
  },
  school: {
    notes: [
      n('School Week', 'Assembly Tuesday|Picture day|Field trip forms|Family night Thu', 'week', 'Office', 'Attendance|Bus notes|Lost & found'),
      n('Team Planning', 'Reading groups|Math centers|Progress reports|Family conferences', 'table', 'To do', 'Copies|Library books|Sub plans'),
    ],
    slide: s('Staff Meeting', 'This week', '3:15=Announcements|3:25=Student support|3:40=Events|3:55=Questions', ['#2a4e7a', '#e0a040']),
  },
  lesson: {
    notes: [n('Today', 'Read together|Math warm-up|Spelling words|Show your work', 'table', 'Our goals', 'Try your best|Help a friend|Ask questions')],
    slide: s('Good Morning!', 'Today\'s plan', '8:30=Reading|9:30=Math|10:30=Recess|11:30=Lunch', ['#2a5a8a', '#e0a030']),
  },
  biology: {
    notes: [
      n('Gene Expression', 'DNA -> RNA|Transcription|Translation|Protein folding', 'helix', 'Lab', 'Run PCR|Pour gels|Order primers'),
      n('Cell Biology', 'Membrane transport|Mitochondria|Cell cycle|Signaling pathways', 'curve', 'This week', 'Split cultures|Microscopy Wed|Journal club'),
    ],
    slide: s('Lab Meeting', 'Biology', '10:00=Updates|10:15=New data|10:40=Journal club|11:00=Planning', ['#1e4a3a', '#6ab080']),
  },
  anatomy: {
    notes: [
      n('Physiology', 'Cardiac output|Blood pressure|Gas exchange|Homeostasis', 'pulse', 'Review', 'Heart|Lungs|Kidneys'),
      n('Lab Practical', 'Identify structures|Muscle actions|Nerve pathways|Stations 1-20', 'flow', 'Study', 'Flash cards|Models|Atlas ch. 9'),
    ],
    slide: s('Physiology', 'Systems of the body', '1.=Circulation|2.=Respiration|3.=Movement|4.=Review', ['#5a2434', '#d07070']),
  },
  animals: {
    notes: [
      n('Animal Nutrition', 'Ration balance|Crude protein|Feed efficiency|Average daily gain', 'curve', 'Farm visit', 'Weigh calves|Check water|Boots required'),
      n('Herd Health', 'Vaccination plan|Body condition|Biosecurity|Breeding records', 'table', 'Barn', 'Feed 7 am|Clean pens|Vet check Thu'),
    ],
    slide: s('Animal Science', 'Today\'s topics', '1.=Nutrition|2.=Genetics|3.=Welfare|4.=Herd records', ['#4a3a22', '#b0904a']),
  },
  crops: {
    notes: [
      n('Field Trials', 'Plot A - control|Plot B - low nitrogen|Soil samples|Yield at harvest', 'plant', 'Record', 'Rainfall|Emergence|Plant height'),
      n('Crop Science', 'Photosynthesis|Nitrogen cycle|Pest scouting|Crop rotation', 'curve', 'Season', 'Plant - May|Scout - July|Harvest - Oct'),
    ],
    slide: s('Field Research', 'Season update', '8:00=Weather|8:15=Plot status|8:30=Sampling|8:45=Assignments', ['#3a4e1e', '#c0a840']),
  },
  earth: {
    notes: [
      n('Water Cycle', 'Evaporation|Condensation|Precipitation|Groundwater flow', 'cycle', 'Field work', 'Stream gauges|Core samples|Rain data'),
      n('Earth Systems', 'Rock layers|Watersheds|Climate records|Map the site', 'curve', 'To do', 'Calibrate sensors|Update GIS|Field notes'),
    ],
    slide: s('Field Briefing', 'Survey team', '8:00=Site map|8:15=Sampling|8:30=Safety|8:45=Departure', ['#24485a', '#7aa870']),
  },
  physics: {
    notes: [
      n('Mechanics', 'F = dp/dt|E = mc²|L = T - V|Boundary conditions', 'curve', 'Problem set', 'Due Friday|Office hours Wed|Review ch. 6'),
      n('Waves & Fields', 'v = f λ|Gauss\'s law|Interference|Superposition', 'wave', 'Lab', 'Align optics|Take background|Fit the data'),
    ],
    slide: s('Physics Colloquium', 'This week', '3:30=Coffee|4:00=Talk|4:50=Questions|5:00=Discussion', ['#1e2a50', '#7090d0']),
  },
  stars: {
    notes: [
      n('Stellar Evolution', 'Gas cloud|Main sequence|Red giant|White dwarf', 'orbit', 'Observe', 'Jupiter tonight|Dark skies Sat|Log seeing'),
      n('Orbits', 'Kepler\'s laws|F = GMm/r²|Parallax|Redshift', 'orbit', 'Homework', 'Light curves|Plot spectra|Due Thursday'),
    ],
    slide: s('Astronomy', 'Observing night', '7:00=Sky talk|7:30=Telescope|8:30=Planets|9:00=Questions', ['#161c3e', '#8070c8']),
  },
  engineering: {
    notes: [
      n('Design Review', 'Requirements|Free-body diagram|Factor of safety 2|Prototype test', 'beam', 'Next', 'CAD model|Simulation|Build & test'),
      n('Circuits', 'V = IR|P = VI|RC time constant|Feedback loop', 'wave', 'Lab', 'Breadboard|Scope traces|Report due Fri'),
    ],
    slide: s('Design Review', 'Project status', '1.=Requirements|2.=Analysis|3.=Prototype|4.=Test plan', ['#2a3a48', '#e08a3a']),
  },
  project: {
    notes: [
      n('Project Schedule', 'Site survey|Design 60%|Permit submittal|Bid opening', 'plan', 'Action items', 'Revise drawings|Load calcs|Client call'),
      n('Design Check', 'Review specs|QA comments|Cost estimate|Inspection Monday', 'beam', 'Open items', 'Drainage|Grading|Utilities'),
    ],
    slide: s('Project Status', 'Engineering review', '9:00=Schedule|9:15=Design issues|9:35=Budget|9:50=Actions', ['#2a3e4a', '#d09a40']),
  },
  design: {
    notes: [
      n('Studio Review', 'Site analysis|Massing|Daylight|Circulation', 'plan', 'Pin-up', 'Plans 1:100|Section|Model'),
      n('Concept', 'User needs|Sketch options|Material palette|Prototype', 'plan', 'Next', 'Mood board|Renderings|Client review'),
    ],
    slide: s('Design Review', 'Concept phase', '1.=Site|2.=Concept|3.=Plans|4.=Feedback', ['#3a3a3a', '#d07a50']),
  },
  speech: {
    notes: [
      n('Speech & Hearing', 'Sound waves|Audiogram|Articulation|Language sampling', 'wave', 'Clinic', 'Hearing screen|Session notes|Parent consult'),
    ],
    slide: s('Clinical Team', 'Speech and hearing', '9:00=Caseload|9:15=Assessments|9:30=Goals|9:45=Questions', ['#2a4a5e', '#70b0b8']),
  },
  business: {
    notes: [
      n('Marketing Plan', 'Target customer|Positioning|Pricing|Channels', 'chart', 'Case study', 'Read case|SWOT|Present Monday'),
    ],
    slide: s('Case Competition', 'Team presentations', '1:00=Team A|1:20=Team B|1:40=Judging|2:00=Results', ['#1e3450', '#d08040']),
  },
  stage: {
    notes: [n('Rehearsal', 'Warm-up|Blocking act II|Spacing & counts|Full run', 'plan', 'Show week', 'Tech Tuesday|Dress Thursday|Opening Friday')],
    slide: s('Production Meeting', 'Show week', 'Tue=Tech|Thu=Dress|Fri=Opening|Sun=Strike', ['#4a1e30', '#c09050']),
  },
  insurance: {
    notes: [n('Agency Goals', 'Quote follow-ups|Policy renewals|Bundle home & auto|Claims check-ins', 'chart', 'To do', 'Call new leads|Review coverage|Send ID cards')],
    slide: s('Agency Meeting', 'This month', '8:30=Renewals|8:40=New quotes|8:50=Claims|9:00=Questions', ['#5a2020', '#c07050']),
  },
  taxes: {
    notes: [n('Tax Season', 'Collect W-2s|Extensions due 15th|Quarterly estimates|Year-end close', 'table', 'Checklist', 'Reconcile|Review|E-file')],
    slide: s('Client Deadlines', 'Accounting team', '15th=Estimates|20th=Payroll|30th=Month close|Fri=Reviews', ['#1e3e4e', '#60a090']),
  },
  wealth: {
    notes: [n('Portfolio Review', 'Goals & timeline|Asset allocation|Rebalance|Retirement income', 'chart', 'Next steps', 'Update plan|Review 401(k)|Meet in June')],
    slide: s('Financial Plan', 'Client review', '1.=Goals|2.=Allocation|3.=Retirement|4.=Next steps', ['#1e3a34', '#b0a060']),
  },
  realty: {
    notes: [n('Closings', 'Title search|Inspection report|Appraisal in|Signing Friday 10', 'plan', 'Listings', 'Photos Monday|Open house Sun|Offers due')],
    slide: s('This Week', 'Closings and showings', 'Mon=New listing|Wed=Inspection|Fri=Closing|Sun=Open house', ['#2e4050', '#c09060']),
  },
  counseling: {
    notes: [n('Care Planning', 'Intake assessments|Weekly groups|Coping skills|Supervision Wed', 'cycle', 'Groups', 'Mon - support|Wed - mindfulness|Fri - family')],
    slide: s('Team Consultation', 'This week', '9:00=Intakes|9:20=Groups|9:40=Supervision|10:00=Questions', ['#3a4e5e', '#90b0a0']),
  },
  dental: {
    notes: [n('Morning Huddle', 'Cleanings: 14|Crown seat 10:30|New patient at 1|Sterilization check', 'table', 'Reminders', 'Recall calls|X-rays|Order supplies')],
    slide: s('Morning Huddle', 'Today\'s schedule', '8:00=Huddle|8:15=First patient|12:00=Lunch|4:30=Recall calls', ['#1e5a6e', '#70c0c8']),
  },
  donors: {
    notes: [n('Donor Center', 'Appointments today|Screening|Drive on Saturday|Thank-you calls', 'table', 'Supplies', 'Kits|Snacks|Coolers')],
    slide: s('Thank You, Donors', 'Today', '1.=Check in|2.=Screening|3.=Donation|4.=Refreshments', ['#6a1e28', '#d07070']),
  },
  ehs: {
    notes: [n('Safety Program', 'Lab inspections|Waste pickup|Training renewals|Incident review', 'table', 'This week', 'Fume hood tests|Fire drill|Audit report')],
    slide: s('Safety Update', 'This month', '1.=Inspections|2.=Training|3.=Incidents|4.=Actions', ['#3a4a2a', '#d0b040']),
  },
  parish: {
    notes: [n('Church Office', 'Sunday bulletin|Volunteer rota|Building repairs|Fellowship budget', 'week', 'This week', 'Choir Wed|Food pantry Sat|Council Tue')],
    slide: s('Council Meeting', 'Agenda', '1.=Opening prayer|2.=Minutes|3.=Budget|4.=Outreach', ['#5a3d6e', '#c08a4a']),
  },
  postal: {
    notes: [n('Route Board', 'Route 12 - sub needed|Parcel volume high|Outgoing truck 5:15|Hold mail requests', 'table', 'Safety', 'Lift with legs|Watch for ice|Dog alerts')],
    slide: s('Service Talk', 'Today', '7:30=Volume|7:35=Routes|7:40=Safety|7:45=Dispatch', ['#1e3460', '#c05050']),
  },
  stockroom: {
    notes: [n('Receiving', 'Inbound: 6 trucks|Dock 3 unload|Cycle count aisle C|Ship by 3 pm', 'table', 'Safety', 'Forklift check|Clear aisles|Hi-vis vests')],
    slide: s('Shift Start', 'Warehouse', '6:00=Inbound|6:10=Orders|6:20=Safety|6:30=Assignments', ['#3a4048', '#c88a2a']),
  },
  parking: {
    notes: [n('Parking Services', 'Permit renewals|Event parking Sat|Gate 2 repair|Citation appeals', 'table', 'Patrol', 'North lots|South lots|Garage')],
    slide: s('Parking Update', 'This week', 'Mon=Permits|Wed=Enforcement|Fri=Maintenance|Sat=Event lots', ['#24384e', '#d0a040']),
  },
  fitness: {
    notes: [n('Workout', '5 rounds|10 squats|8 push-ups|400 m run', 'table', 'Warm-up', 'Row 500 m|Stretch|Mobility')],
    slide: s('Class Schedule', 'Today', '6:00=Strength|9:00=Yoga|12:00=Cycle|5:30=Conditioning', ['#2a2e34', '#e0603a']),
  },
  hoops: {
    notes: [n('Game Plan', 'Box out|Move the ball|No middle|Sprint back', 'hoops', 'Practice', '6:30 Lift|2:30 Film|3:15 Practice')],
    slide: s('Team Meeting', 'Game week', '2:30=Film review|3:15=Practice|5:30=Treatment|6:30=Team dinner', ['#13294b', '#e84a27']),
  },
  giving: {
    notes: [n('Campaign', 'Donor visits|Scholarship fund|Gala invitations|Thank-you letters', 'chart', 'Pipeline', 'Prospects|Proposals|Gifts')],
    slide: s('Advancement', 'Campaign update', '9:00=Results|9:15=Prospects|9:30=Events|9:45=Questions', ['#13294b', '#d8803a']),
  },
  agency: {
    notes: [n('Campaign Brief', 'Audience|Key message|Social + video|Launch in May', 'mind', 'Deliverables', 'Logo options|Landing page|Ad set')],
    slide: s('Creative Review', 'Campaign', '1.=Brief|2.=Concepts|3.=Feedback|4.=Timeline', ['#4a2a5a', '#e07a6a']),
  },
} satisfies Record<string, Topic>;
export type TopicId = keyof typeof TOPICS;

export const MENUS = {
  korean: 'Mains: Bibimbap 13, Bulgogi 15, Japchae 13, Kimchi stew 13, Fried chicken 14|Rolls & Soups: Kimbap 9, Tteokbokki 10, Tofu soup 12, Dumplings 8, Ramyun 11|Sides: Kimchi 3, Fish cake 5, Seaweed 3, Rice 2, Barley tea 3',
  chinese: 'House Specials: Kung pao chicken 13, Mapo tofu 12, Orange beef 14, Fried rice 11, Chow mein 11|Noodles & Soup: Dan dan noodles 12, Beef noodle soup 13, Wonton soup 6, Hot & sour soup 5, Lo mein 11|Starters: Soup dumplings 9, Spring rolls 5, Scallion pancake 6, Edamame 5, Jasmine tea 3',
  japanese: 'Rolls: California 8, Spicy tuna 9, Dragon 14, Rainbow 15, Avocado 7|Bowls: Salmon don 16, Chirashi 19, Katsu curry 14, Udon 13, Ramen 15|Small Plates: Miso soup 3, Edamame 5, Gyoza 7, Seaweed salad 6, Green tea 3',
  thai: 'Curries: Green curry 14, Red curry 14, Massaman 15, Panang 14, Yellow curry 14|Noodles & Rice: Pad thai 14, Drunken noodles 14, Basil fried rice 13, Larb 13, Papaya salad 10|Starters: Spring rolls 6, Satay 8, Tom yum 7, Sticky rice 3, Thai iced tea 4',
  indian: 'Curries: Butter chicken 15, Tikka masala 15, Chana masala 12, Saag paneer 13, Dal makhani 12|Tandoor & Rice: Tandoori chicken 16, Biryani 15, Garlic naan 4, Jeera rice 4, Korma 14|Chaat: Samosa 5, Pakora 6, Pani puri 7, Mango lassi 5, Masala chai 4',
  mexican: 'Tacos: Carne asada 4, Al pastor 4, Carnitas 4, Pollo 4, Veggie 4|Plates: Burrito 11, Enchiladas 12, Quesadilla 10, Torta 11, Burrito bowl 12|Sides: Chips & salsa 4, Guacamole 6, Elote 5, Churros 5, Horchata 4',
  mediterranean: 'Plates: Chicken shawarma 14, Falafel plate 12, Gyro 11, Kafta kebab 15, Mixed grill 19|Mezze: Hummus 7, Baba ghanoush 7, Tabbouleh 7, Grape leaves 7, Fattoush 8|Extras: Warm pita 2, Lentil soup 6, Baklava 5, Mint tea 3, Rice pilaf 4',
  italian: 'Pizza: Margherita 14, Pepperoni 15, Sausage 15, Veggie 15, Slice 4|Pasta: Spaghetti 14, Lasagna 16, Fettuccine 15, Baked ziti 14, Ravioli 16|Starters: Garlic knots 6, Caesar salad 9, Meatballs 10, Bruschetta 8, Cannoli 5',
  burger: 'Burgers: Classic 9, Cheeseburger 10, Double smash 13, Bacon burger 12, Veggie burger 11|Grill: Hot dog 5, Italian beef 11, Chicken sandwich 11, Patty melt 11, Chili dog 6|Sides & Shakes: Fries 4, Onion rings 5, Cheese curds 6, Shake 6, Soda 3',
  chicken: 'Chicken: Tenders 10, Wings 12, Two-piece 9, Family bucket 28, Chicken biscuit 7|Sandwiches: Crispy chicken 11, Spicy chicken 11, Hot honey 12, Wrap 10, Salad 11|Sides: Mac & cheese 5, Slaw 4, Waffle fries 4, Cornbread 3, Lemonade 3',
  bbq: 'Smokehouse: Brisket 18, Pulled pork 14, Half rack ribs 19, Smoked chicken 14, Sausage 12|Plates: Fried catfish 15, Meatloaf 14, Two-meat plate 21, Sandwich 12, Wings 12|Sides: Mac & cheese 5, Collards 5, Baked beans 4, Cornbread 3, Peach cobbler 6',
  global: 'Mains: Jerk chicken 15, Curry goat 17, Oxtail stew 19, Jollof rice 13, Grilled fish 17|Plates: Stew & rice 14, Veggie curry 12, Beef patty 5, Peanut stew 14, Rice & peas 5|Sides: Plantains 5, Greens 5, Flatbread 3, Samosa 4, Ginger beer 4',
  deli: 'Sandwiches: Italian 11, Turkey club 11, Roast beef 12, Veggie 10, Reuben 12|Soups & Salads: Tomato soup 6, Chicken noodle 6, Garden salad 9, Cobb salad 12, Half & half 11|Extras: Chips 2, Pickle 1, Cookie 3, Pasta salad 5, Iced tea 3',
  bowls: 'Bowls: Harvest bowl 12, Poke bowl 14, Teriyaki bowl 13, Green goddess 12, Southwest 12|Salads: Caesar 11, Greek 11, Kale crunch 12, Cobb 13, Market greens 10|Extras: Avocado 2, Soup cup 5, Smoothie 7, Kombucha 5, Brownie 4',
  grill: 'From the Grill: Ribeye 28, Roast chicken 18, Salmon 22, Burger 15, Pork chop 21|Starters: Soup of the day 7, House salad 8, Flatbread 12, Calamari 12, Wings 12|Dessert: Cheesecake 8, Apple crisp 8, Brownie sundae 8, Coffee 3, Iced tea 3',
  diner: 'Breakfast: Two eggs & toast 9, Pancakes 9, Omelette 11, French toast 10, Biscuits & gravy 10|Lunch: BLT 10, Patty melt 12, Club sandwich 11, Meatloaf 13, Grilled cheese 8|Sides: Hash browns 4, Bacon 4, Soup 5, Pie 5, Coffee 3',
  breakfast: 'Hot Breakfast: Scrambled eggs, Bacon & sausage, Waffles, Oatmeal, Potatoes|Fresh: Seasonal fruit, Yogurt, Cereal, Bagels, Muffins|Drinks: Coffee, Hot tea, Orange juice, Apple juice, Milk',
  cafeteria: 'Entrees: Roast chicken, Baked pasta, Vegetable stir fry, Grilled fish, Cheese pizza|Sides: Roasted vegetables, Rice pilaf, Mashed potatoes, Soup of the day, Garden salad|To Finish: Fresh fruit, Cookies, Soft serve, Milk, Iced tea',
  concession: 'Grill: Hot dog 5, Bratwurst 7, Cheeseburger 9, Chicken tenders 9, Walking taco 8|Snacks: Nachos 6, Soft pretzel 6, Popcorn 5, Peanuts 4, Candy 4|Drinks: Fountain soda 5, Bottled water 4, Lemonade 5, Sports drink 5, Hot cocoa 4',
  boba: 'Milk Tea: Classic milk tea 6, Taro 6, Brown sugar boba 7, Thai tea 6, Jasmine milk tea 6|Fruit Tea: Mango green tea 6, Peach oolong 6, Passion fruit 6, Lychee 6, Strawberry 6|Toppings: Boba 1, Lychee jelly 1, Pudding 1, Cheese foam 1, Aloe 1',
  sweets: 'Scoops: Vanilla 5, Chocolate 5, Strawberry 5, Mint chip 5, Cookie dough 5|Treats: Sundae 8, Milkshake 7, Banana split 10, Waffle cone 2, Float 7|Toppings: Sprinkles, Hot fudge, Caramel, Brownie bites, Fresh berries',
  smoothie: 'Smoothies: Strawberry banana 7, Mango 7, Berry blast 7, Green machine 8, Tropical 7|Shakes: Chocolate protein 8, Vanilla 8, Peanut butter 8, Mocha 8, Acai bowl 11|Boosts: Protein 2, Chia 1, Greens 1, Almond butter 1, Fresh juice 6',
  wine: 'By the Glass: Pinot noir 12, Cabernet 13, Malbec 11, Chardonnay 10, Riesling 10|Flights: Red flight 18, White flight 16, Sparkling 14, Rose 11, Port 12|Boards: Cheese board 16, Charcuterie 19, Olives 6, Flatbread 12, Dark chocolate 7',
  butcher: 'Beef: Ground chuck 7, Ribeye 19, Sirloin 13, Chuck roast 9, Brisket 8|Pork & Poultry: Pork chops 7, Bacon 9, Bratwurst 8, Smoked ham 8, Whole chicken 4|From the Farm: Dozen eggs 4, Breakfast sausage 7, Summer sausage 9, Jerky 10, Cheese curds 6',
} as const;
export type MenuId = keyof typeof MENUS;
