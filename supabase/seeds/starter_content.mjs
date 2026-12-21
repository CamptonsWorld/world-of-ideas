// Source for supabase/seed_starter.sql: the launch starter content.
// Edit here, then run
//   npm run seed:starter
// to rebuild the SQL file.
//
// This is REAL content, not demo data: it is posted openly by the verified
// "World of Ideas Team" account (staff badge) and by the labeled cause agents.
// Nothing here is flagged is_seed, so it is never shown as "Example", and every
// count (votes, views, comments, poll voters, mission sign-ups, campaign
// tallies) starts at zero and only grows from what real people do. We never
// invent people or activity.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const TEAM_ID = '0a7e0000-0000-4000-8000-00000000c0de';
const TEAM_NAME = 'World of Ideas Team';

const role = (title, desc) => ({ title, desc });

// One entry per idea. `lead` = the category lead that pins it as a core idea;
// `cause` = the cause campaign it backs (if any).
export const IDEAS = [
  // ---- Climate & nature (lead_planet) ----
  {
    key: 'adopt-a-drain', lead: 'lead_planet', cause: 'water', category: 'ecology',
    title: 'Adopt a storm drain on every street',
    pitch: 'One neighbor per drain keeps leaves and trash out of rivers, and stops street flooding before the next big rain.',
    tags: ['water', 'cleanup', 'flooding', 'neighbors'],
    problem: 'Storm drains carry whatever is on the street straight to the nearest creek, river or beach, with no filter. Clogged drains also flood streets and basements in heavy rain.',
    plan: ['Each volunteer adopts one drain near home and checks it after storms and in leaf season.', 'Rake leaves and trash off the grate (never lift it), bag it, and log it on the drain map.', 'Paint or stencil "drains to river" messages with the city where it is allowed.'],
    first: ['Find out if your city already runs an adopt-a-drain program and join it.', 'Get 20 drains adopted on one block group.', 'Log every bag so the city can see the difference.'],
    measure: 'Drains adopted, bags removed, and street flooding reports before and after.',
    roles: [role('Block captain', 'Sign up neighbors and hand out gloves and bags.'), role('Mapper', 'Keep the drain map up to date.')],
    resources: ['gloves', 'rakes', 'bags'],
  },
  {
    key: 'school-solar', lead: 'lead_planet', category: 'energy',
    title: 'Solar panels on every school roof, owned by the neighborhood',
    pitch: 'Schools have big flat roofs and daytime power bills. Community-owned solar cuts both and teaches kids how energy works.',
    tags: ['solar', 'schools', 'community energy'],
    problem: 'Schools spend a large share of their budgets on electricity, while their roofs sit empty. Most families can not put solar on their own homes.',
    plan: ['Form a community solar group with parents, teachers and local installers.', 'Lease the school roof, sell the power to the school below the utility rate, and share any savings back with the school.', 'Turn the system data into lessons for science and math classes.'],
    first: ['Pick one school with a sound, sunny roof.', 'Get a free roof and power-use assessment from a local installer.', 'Hold one open meeting for parents and neighbors.'],
    measure: 'Kilowatt-hours made, dollars the school saves each year, and lessons taught with the data.',
    roles: [role('Solar installer', 'Assess the roof and size the system.'), role('Parent organizer', 'Bring families and the school board on board.')],
    resources: ['roof assessment', 'grant writer'],
  },
  {
    key: 'repair-cafe', lead: 'lead_planet', category: 'sustainability',
    title: 'A repair café in every neighborhood, once a month',
    pitch: 'Bring a broken lamp, bike or jacket, sit with a volunteer fixer, and leave with it working and knowing how.',
    tags: ['repair', 'waste', 'skills', 'right to repair'],
    problem: 'Things get thrown out for small faults that take ten minutes to fix. People have lost the habit and the know-how to repair.',
    plan: ['Book a free room (library, church hall, community center) for 3 hours once a month.', 'Recruit fixers for sewing, small electronics, bikes and furniture.', 'Keep a simple log of what came in and what left fixed.'],
    first: ['Find 5 fixers and one room.', 'Run the first café and fix at least 20 things.', 'Post the log and photos (with owners OK) here.'],
    measure: 'Items fixed, pounds kept out of the landfill, and new fixers trained.',
    roles: [role('Fixer', 'Repair things and show owners how.'), role('Host', 'Welcome people and keep the log.')],
    resources: ['room', 'basic tools', 'sewing kit'],
  },
  {
    key: 'wash-cleanups', lead: 'lead_planet', cause: 'oceans', category: 'ecology',
    title: 'Monthly river, wash and beach cleanups, near you',
    pitch: 'Trash in a dry wash or a city creek ends up in the sea. A one-hour crew once a month stops it at the source.',
    tags: ['oceans', 'cleanup', 'rivers', 'plastic'],
    problem: 'Most ocean plastic starts on land, carried by wind, storm drains and rivers. Inland cities are part of the problem, so they can be part of the fix.',
    plan: ['Pick one stretch of shore, creek or wash and clean it on the same day every month.', 'Weigh what you collect (a full kitchen bag is about 10 pounds) and log it.', 'Report dumping hot spots to the city with photos.'],
    first: ['Get permission if the land needs it and invite 10 people.', 'Run the first cleanup and log the pounds.', 'Set the date for next month before everyone leaves.'],
    measure: 'Pounds removed per month, number of repeat volunteers, and dumping spots fixed.',
    roles: [role('Crew lead', 'Pick the spot, run the safety talk, keep the tally.')],
    resources: ['gloves', 'bags', 'a luggage scale'],
  },
  // ---- Health & food (lead_health) ----
  {
    key: 'community-fridges', lead: 'lead_health', cause: 'hunger', category: 'food',
    title: 'A community fridge on every block that wants one',
    pitch: 'Take what you need, leave what you can. A fridge and a shelf outside a shop or church, kept clean by neighbors.',
    tags: ['hunger', 'food', 'mutual aid', 'food rescue'],
    problem: 'Lots of good food is thrown away by shops, cafés and households, while neighbors a few blocks away skip meals. Pantries have limited hours.',
    plan: ['Partner with a shop, church or community center that has power and a safe spot.', 'Set clear rules: sealed or labeled food, no raw meat, nothing past its date.', 'Run a cleaning rota and a daily check, and link it to a local food bank for steady supply.'],
    first: ['Find a host and a donated fridge.', 'Sign up 14 neighbors for one check a week each.', 'Agree a pickup with one bakery or grocer.'],
    measure: 'Meals shared each week (about 1.2 pounds of food is one meal), food rescued, and days the fridge was stocked.',
    roles: [role('Host', 'Provide the spot and power.'), role('Fridge keeper', 'Check, clean and restock on your day.')],
    resources: ['fridge', 'shelf', 'cleaning supplies'],
  },
  {
    key: 'blood-buddies', lead: 'lead_health', cause: 'blood', category: 'health',
    title: 'Blood donation buddies: never give blood alone',
    pitch: 'Pair first-time donors with someone who has given before. People who go with a friend are more likely to come back.',
    tags: ['blood donation', 'health', 'volunteering'],
    problem: 'Blood can not be made, only given, and supplies run short every winter and summer. Many people never give because they are nervous or do not know how.',
    plan: ['Match first-time donors with an experienced buddy in the same town.', 'Book together at a licensed blood center or drive, and get a snack after.', 'Send a reminder when each donor is eligible again.'],
    first: ['Recruit 10 experienced donors as buddies.', 'Run one group visit to a local blood center.', 'Log each donation (one per visit).'],
    measure: 'Donations made, first-time donors, and donors who come back within a year.',
    roles: [role('Buddy', 'Go with a first-time donor and answer questions.')],
    resources: ['blood center partner'],
  },
  {
    key: 'walk-and-talk', lead: 'lead_health', category: 'wellness',
    title: 'Walk-and-talk groups to beat loneliness',
    pitch: 'A free 30-minute walk at the same time and place every week. No sign-up, no pressure, just company.',
    tags: ['loneliness', 'wellness', 'walking', 'community'],
    problem: 'Loneliness is common at every age and harms health. Many people want company but find clubs and classes too big a first step.',
    plan: ['Pick a safe, accessible route of about 30 minutes, starting at a library or park.', 'Same day, same time, every week, rain or shine.', 'One host greets new people and makes sure nobody walks alone at the back.'],
    first: ['Choose the route and post the time here and at the library.', 'Hold the walk four weeks in a row even if only two people come.', 'Ask walkers what would help them bring a friend.'],
    measure: 'Walkers each week, repeat walkers, and how connected people say they feel after 3 months.',
    roles: [role('Walk host', 'Greet people and lead at an easy pace.')],
    resources: ['a meeting point'],
  },
  // ---- Cities & places (lead_cities) ----
  {
    key: 'shade-trees-bus-stops', lead: 'lead_cities', cause: 'trees', category: 'urban',
    title: 'Shade trees at the hottest bus stops first',
    pitch: 'Map the bus stops with no shade, then plant and water trees there first, so people waiting in the heat get relief.',
    tags: ['trees', 'heat', 'transit', 'climate'],
    problem: 'In hot cities, people wait for buses on bare concrete in dangerous heat. Tree cover is often lowest in the neighborhoods that ride the bus most.',
    plan: ['Volunteers map every stop on a route and mark shade, seating and surface heat.', 'Work with the city and a local nursery to plant native shade trees at the worst stops.', 'Adopt each young tree for watering through its first two summers.'],
    first: ['Map one full bus route.', 'Share the map with the city forestry office.', 'Plant and adopt the first 10 trees.'],
    measure: 'Stops mapped, trees planted and still alive after one summer, and shade added at stops.',
    roles: [role('Mapper', 'Walk the route and fill in the map.'), role('Tree adopter', 'Water a young tree each week.')],
    resources: ['native trees', 'water', 'city permit'],
  },
  {
    key: 'sidewalk-map', lead: 'lead_cities', category: 'infrastructure',
    title: 'Map every broken sidewalk in one weekend',
    pitch: 'Walk your streets with a phone, pin every crack, gap and missing curb ramp, and hand the city one clean list.',
    tags: ['sidewalks', 'accessibility', 'mapping', 'walking'],
    problem: 'Broken sidewalks and missing curb ramps shut out wheelchair users, parents with strollers and older people. Cities fix what gets reported, and most of it never is.',
    plan: ['Split the neighborhood into walking zones, one per volunteer pair.', 'Pin each problem with a photo and a short label on a shared map.', 'Send the list through the city\'s official 311 or request system and track replies.'],
    first: ['Pick a neighborhood of about 40 blocks.', 'Run one mapping weekend.', 'File every report and post the map here.'],
    measure: 'Problems reported, problems fixed within 6 months, and curb ramps added.',
    roles: [role('Walker', 'Map your zone.'), role('Data tidier', 'Clean up the list before it goes to the city.')],
    resources: ['phones', 'a shared map'],
  },
  {
    key: 'play-streets', lead: 'lead_cities', category: 'urban',
    title: 'Play streets: close one block to cars on Sunday mornings',
    pitch: 'A few hours a week where kids can play, neighbors can meet, and the street feels like everyone\'s again.',
    tags: ['streets', 'kids', 'neighbors', 'public space'],
    problem: 'Many children have nowhere safe to play near home, and neighbors rarely meet. Streets are built only for cars.',
    plan: ['Apply for the city\'s block party or play street permit.', 'Use volunteer stewards and barriers at each end.', 'Bring chalk, balls and chairs, and keep it simple.'],
    first: ['Get 10 households on the block to agree.', 'Get the permit.', 'Run it 4 Sundays in a row.'],
    measure: 'Households taking part, kids who come, and neighbors who say they know more people on their street.',
    roles: [role('Street steward', 'Watch the barriers and keep it safe.')],
    resources: ['permit', 'barriers', 'chalk'],
  },
  // ---- Rights & government (lead_civic) ----
  {
    key: 'public-comment-guide', lead: 'lead_civic', cause: 'civic', category: 'policy',
    title: 'A one-page guide to speak at any local meeting',
    pitch: 'Most people never speak at city council or school board because nobody tells them how. One page fixes that.',
    tags: ['local democracy', 'public comment', 'civic', 'nonpartisan'],
    problem: 'Local meetings decide budgets, schools, zoning and policing, yet very few residents ever speak. The rules, sign-up times and formats are hard to find.',
    plan: ['For each town, write one page: where meetings are listed, how to sign up, time limits, and how to send written comments.', 'Keep it strictly nonpartisan: it is about how to speak, never what to say.', 'Add upcoming meetings to the shared calendar.'],
    first: ['Write the page for your own city and post it here.', 'Check it with the clerk\'s office.', 'Go to one meeting with two friends and speak.'],
    measure: 'Towns with a guide, people who say they spoke for the first time, and written comments sent.',
    roles: [role('Town writer', 'Write and keep your town\'s page current.')],
    resources: ['city clerk contact'],
  },
  {
    key: 'library-legal-help', lead: 'lead_civic', category: 'civil_rights',
    title: 'Free legal help hours at public libraries',
    pitch: 'Volunteer lawyers and trained helpers answer basic questions on tenancy, debt and benefits, one evening a month.',
    tags: ['legal aid', 'justice', 'libraries', 'tenants'],
    problem: 'Most people facing an eviction, debt case or benefits problem have no lawyer and do not know their basic rights or deadlines.',
    plan: ['Partner a library with a local legal aid group or bar association.', 'Hold a monthly drop-in where volunteers give general information and referrals (not representation).', 'Keep a shelf of plain-language guides to take home.'],
    first: ['Find one legal aid partner and one library.', 'Run the first evening and count the questions by topic.', 'Share the topics so guides can be written for the most common ones.'],
    measure: 'People helped, referrals made, and the most common problems by month.',
    roles: [role('Volunteer lawyer', 'Answer general questions and refer.'), role('Greeter', 'Sign people in and hand out guides.')],
    resources: ['library room', 'legal aid partner'],
  },
  {
    key: 'sister-neighborhoods', lead: 'lead_civic', category: 'global',
    title: 'Sister neighborhoods: pair towns across borders to swap one fix',
    pitch: 'Two neighborhoods in different countries trade one thing that works, from bike lanes to food co-ops, and try it at home.',
    tags: ['global', 'cities', 'exchange', 'learning'],
    problem: 'Good local fixes stay local. A neighborhood that solved flooding or loneliness rarely gets to teach one that is still struggling.',
    plan: ['Match neighborhoods by a shared problem, not by size or country.', 'Hold one video call a month with translated notes.', 'Each side picks one idea from the other to try within 6 months.'],
    first: ['Find one partner neighborhood here.', 'Hold the first call and pick the problem to work on.', 'Post what each side will try.'],
    measure: 'Pairs formed, fixes tried, and fixes still running after a year.',
    roles: [role('Connector', 'Set up calls and keep notes.'), role('Translator', 'Help both sides understand each other.')],
    resources: ['video calls', 'translation'],
  },
  // ---- Learning & thought (lead_learning) ----
  {
    key: 'library-tutors', lead: 'lead_learning', cause: 'learning', category: 'education',
    title: 'Two hours a week of free homework help at the library',
    pitch: 'Volunteer tutors sit at one table, same time each week, and help any kid who walks in with reading or math.',
    tags: ['tutoring', 'reading', 'math', 'libraries'],
    problem: 'Kids whose families can not pay for tutoring fall behind and stay behind. Libraries are open and free, but usually have no tutors.',
    plan: ['Partner with a library or school that checks volunteers.', 'Hold a regular 2-hour drop-in with at least two tutors.', 'Use free, open materials and keep simple notes on what each kid is working on.'],
    first: ['Recruit 4 tutors and clear the library\'s volunteer check.', 'Run 6 weeks in a row.', 'Log hours taught.'],
    measure: 'Hours taught, kids who come back, and what parents and teachers notice.',
    roles: [role('Tutor', 'Help with reading or math for 2 hours a week.')],
    resources: ['library table', 'volunteer check'],
  },
  {
    key: 'skills-board', lead: 'lead_learning', category: 'education',
    title: 'Teach one thing in one hour: a neighborhood skills board',
    pitch: 'Everyone can teach something. Post what you could show a neighbor in an hour, and learn something back.',
    tags: ['skills', 'learning', 'neighbors', 'free classes'],
    problem: 'Useful skills (fixing a tap, budgeting, cooking cheap meals, writing a CV) are spread around every street, but there is no easy way to share them.',
    plan: ['A simple board, online here and on paper at the library: one card per person, one skill each.', 'Neighbors book an hour in a public place.', 'Popular skills become a free monthly class.'],
    first: ['Collect 25 skill cards in one neighborhood.', 'Run 10 one-hour sessions.', 'Turn the most asked-for skill into a class.'],
    measure: 'Cards posted, sessions held, and new teachers who were learners first.',
    roles: [role('Board keeper', 'Collect cards and match people.')],
    resources: ['library wall', 'public meeting spots'],
  },
  {
    key: 'kitchen-table', lead: 'lead_learning', category: 'philosophy',
    title: 'Kitchen-table talks: hard questions, kind rules',
    pitch: 'Six people, one question, one hour, and simple rules so people who disagree can actually listen to each other.',
    tags: ['dialogue', 'civility', 'philosophy', 'community'],
    problem: 'People who disagree rarely talk face to face anymore, and online arguments make everyone more certain and less kind.',
    plan: ['Pick one question that matters locally.', 'Use three rules: speak for yourself, listen to understand, no interrupting.', 'End with one thing each person heard that surprised them.'],
    first: ['Host one talk at home or a library room.', 'Share the question and the rules here.', 'Invite someone you know disagrees with you.'],
    measure: 'Talks held, people who come back, and how many say they understood the other side better.',
    roles: [role('Host', 'Keep time and the rules.')],
    resources: ['a quiet room', 'tea'],
  },
  // ---- Work & money (lead_economy) ----
  {
    key: 'apprentice-saturdays', lead: 'lead_economy', category: 'work',
    title: 'Apprentice Saturdays: local trades teach teens',
    pitch: 'Electricians, carpenters, mechanics and cooks open their shop one Saturday a month to show teens a real trade.',
    tags: ['jobs', 'trades', 'youth', 'apprenticeships'],
    problem: 'Many trades can not find young workers, while many teens never see what those jobs are like or how to get into them.',
    plan: ['Sign up local businesses to host 4 to 6 teens for a morning.', 'Teens try a small, safe task with guidance.', 'Hosts share how to get an apprenticeship and what it pays.'],
    first: ['Sign up 5 hosts in different trades.', 'Partner with a school or youth program for supervision and permission slips.', 'Run the first Saturday.'],
    measure: 'Teens who took part, hosts who return, and teens who apply for an apprenticeship.',
    roles: [role('Host business', 'Open your shop for a morning.'), role('Youth coordinator', 'Handle sign-ups and supervision.')],
    resources: ['host shops', 'school partner'],
  },
  {
    key: 'tool-library', lead: 'lead_economy', category: 'economics',
    title: 'A tool library: borrow a drill, don\'t buy one',
    pitch: 'Most drills are used for minutes in their whole life. A shared shelf of tools saves every household money and space.',
    tags: ['sharing', 'tools', 'saving money', 'circular economy'],
    problem: 'Households buy tools they rarely use, while people who can not afford them go without. It wastes money and materials.',
    plan: ['Collect donated tools and check they are safe.', 'Lend them free or for a small yearly fee from a library or community center.', 'Run a simple online catalog and a "how to use it" card for each tool.'],
    first: ['Collect 50 donated tools.', 'Find a shelf and open 2 evenings a week.', 'Lend the first 100 tools.'],
    measure: 'Loans made, members, and money members say they saved.',
    roles: [role('Librarian', 'Check tools in and out.'), role('Tool checker', 'Make sure every tool is safe.')],
    resources: ['shelf space', 'donated tools'],
  },
  {
    key: 'neighborhood-microgrants', lead: 'lead_economy', category: 'startups',
    title: 'Neighborhood micro-grants picked by the people who live there',
    pitch: 'Small grants for small projects, decided by a vote of residents, not a distant committee.',
    tags: ['grants', 'participatory budgeting', 'local projects'],
    problem: 'Good small projects (a mural, a garden, a youth league) stall for lack of a few hundred dollars, and the people closest to them rarely decide where money goes.',
    plan: ['Pool money from local businesses, foundations or a city fund.', 'Residents pitch projects in a short form.', 'Residents vote, winners report back with photos and receipts.'],
    first: ['Find a sponsor or fiscal partner to hold the money.', 'Collect 15 pitches.', 'Hold the first public vote.'],
    measure: 'Projects funded, finished, and still running a year later.',
    roles: [role('Organizer', 'Run the pitch and vote.'), role('Treasurer', 'Track every dollar in public.')],
    resources: ['fiscal partner', 'sponsors'],
  },
  // ---- Tech & science (lead_tech) ----
  {
    key: 'volunteer-map', lead: 'lead_tech', category: 'apps',
    title: 'An open map of every volunteer need in town',
    pitch: 'One map where food banks, shelters, schools and parks post what they need this week, and anyone can say "I\'ll do it".',
    tags: ['open source', 'volunteering', 'maps', 'apps'],
    problem: 'People want to help but do not know where. Groups that need help post on scattered sites that nobody checks.',
    plan: ['Groups post short needs with a time, place and number of people.', 'Volunteers filter by distance and time and sign up.', 'Keep the code open so any town can run it.'],
    first: ['Sign up 10 local groups.', 'Fill 50 volunteer slots in the first month.', 'Publish what worked and what did not.'],
    measure: 'Needs posted, slots filled, and groups still posting after 3 months.',
    roles: [role('Developer', 'Build and keep the map running.'), role('Partner lead', 'Sign up local groups.')],
    resources: ['hosting', 'map data'],
  },
  {
    key: 'meeting-translation', lead: 'lead_tech', category: 'ai',
    title: 'Live translated captions at public meetings',
    pitch: 'Use AI captions, checked by volunteer translators, so people who speak other languages can follow and speak at local meetings.',
    tags: ['ai', 'translation', 'accessibility', 'local democracy'],
    problem: 'Many residents can not follow council or school board meetings in the language they are held in, so their voices are missing.',
    plan: ['Run live AI captions on a screen and a phone link.', 'Volunteer translators check key terms and help people who want to speak.', 'Publish translated summaries after each meeting.'],
    first: ['Ask one city or school board to try it at one meeting.', 'Recruit translators for the two most common local languages.', 'Collect feedback from people who used it.'],
    measure: 'Meetings captioned, people who used it, and people who spoke in their own language.',
    roles: [role('Translator', 'Check captions and help speakers.'), role('Tech volunteer', 'Set up the captions.')],
    resources: ['laptop', 'screen', 'captioning tool'],
  },
  {
    key: 'school-air-sensors', lead: 'lead_tech', category: 'invention',
    title: 'Low-cost air sensors on school fences',
    pitch: 'Students build and mount simple air-quality sensors, and the whole town can see the readings live.',
    tags: ['air quality', 'sensors', 'schools', 'open data'],
    problem: 'Many schools sit next to busy roads, but there is often no local air data, so nobody knows when it is unsafe to play outside.',
    plan: ['Students build sensors from open designs in science class.', 'Mount them on fences with school permission.', 'Post readings on an open map and set alerts for bad air days.'],
    first: ['Find one teacher and 10 students.', 'Build and calibrate 3 sensors.', 'Run them for one month and share the data.'],
    measure: 'Sensors running, days of data, and changes the school makes on bad air days.',
    roles: [role('Teacher lead', 'Run the build in class.'), role('Data volunteer', 'Set up the open map.')],
    resources: ['sensor kits', 'wifi'],
  },
  // ---- Arts & culture (lead_culture) ----
  {
    key: 'drain-murals', lead: 'lead_culture', category: 'arts',
    title: 'Storm drain murals that say "this flows to the river"',
    pitch: 'Local artists paint drains and the ground around them, so everyone who walks by remembers where street trash ends up.',
    tags: ['art', 'murals', 'water', 'public art'],
    problem: 'Most people do not know storm drains go straight to rivers and the sea. Signs are ignored, but art gets noticed and photographed.',
    plan: ['Work with the city\'s public art or stormwater office on approved spots and paint.', 'Open a call for designs from local artists and students.', 'Paint on a community day with a cleanup first.'],
    first: ['Get approval for 5 drains.', 'Pick 5 designs by public vote here.', 'Hold the painting day.'],
    measure: 'Drains painted, people at the painting day, and litter counts near painted drains.',
    roles: [role('Artist', 'Design and paint a drain.'), role('Organizer', 'Handle permits and the community day.')],
    resources: ['approved paint', 'city approval'],
  },
  {
    key: 'instrument-library', lead: 'lead_culture', category: 'music',
    title: 'Free music lessons with donated instruments',
    pitch: 'Collect instruments sitting unused in closets, fix them up, and lend them to kids with free group lessons.',
    tags: ['music', 'kids', 'lessons', 'sharing'],
    problem: 'Instruments and lessons cost too much for many families, while lots of guitars, keyboards and violins sit unused.',
    plan: ['Run an instrument drive and get them checked by a repair volunteer.', 'Lend them free through a library or community center.', 'Hold weekly group lessons with volunteer teachers.'],
    first: ['Collect 20 instruments.', 'Find 2 teachers and a room.', 'Start a 10-week beginner group.'],
    measure: 'Instruments lent, kids playing after 6 months, and end-of-term shows.',
    roles: [role('Music teacher', 'Lead a weekly group lesson.'), role('Repair volunteer', 'Get instruments playable.')],
    resources: ['instruments', 'room'],
  },
  {
    key: 'good-news-desk', lead: 'lead_culture', category: 'media',
    title: 'A student-run local good-news desk',
    pitch: 'High school and college students report on the people fixing things in their town, and learn real journalism doing it.',
    tags: ['media', 'journalism', 'students', 'local news'],
    problem: 'Local news has shrunk, and what is left is mostly bad news. Young people rarely get to practice real reporting.',
    plan: ['Partner with a journalism teacher or college paper.', 'Students report one local project a week, with fact-checking and editing.', 'Publish here and in local outlets that want it.'],
    first: ['Recruit an editor and 5 student reporters.', 'Publish 4 stories in the first month.', 'Share them with the people featured.'],
    measure: 'Stories published, readers, and projects that got new volunteers from a story.',
    roles: [role('Student reporter', 'Report and write.'), role('Editor', 'Fact-check and coach.')],
    resources: ['a teacher partner'],
  },
  // ---- Community (lead_community) ----
  {
    key: 'warm-kits', lead: 'lead_community', cause: 'shelter', category: 'social_impact',
    title: 'Winter warm kits from every block',
    pitch: 'Socks, a hat, gloves, a blanket and water, packed by neighbors and handed out through local shelters.',
    tags: ['homelessness', 'winter', 'shelter', 'mutual aid'],
    problem: 'Cold nights are dangerous for people without a home, and shelters run short of basics every winter.',
    plan: ['Ask local shelters what they need most and in what sizes.', 'Neighbors collect and pack kits together.', 'Deliver through shelters and outreach teams, never directly, and never with photos of the people who receive them.'],
    first: ['Call one shelter and get its list.', 'Pack 50 kits at one packing party.', 'Deliver and log them.'],
    measure: 'Kits delivered, shelters supplied, and blocks taking part.',
    roles: [role('Packing host', 'Host a packing party.'), role('Driver', 'Deliver kits to shelters.')],
    resources: ['socks', 'hats', 'blankets'],
  },
  {
    key: 'welcome-crews', lead: 'lead_community', cause: 'welcome', category: 'community',
    title: 'Welcome crews for new neighbors and new members',
    pitch: 'Someone says hello in the first week, shows you around, and introduces you to one group you might like.',
    tags: ['welcome', 'newcomers', 'belonging', 'community'],
    problem: 'Moving somewhere new, or joining a new community, is lonely. Most people leave before anyone says hello.',
    plan: ['Volunteers greet new members here within their first day.', 'Offer one useful tip and one club or mission that fits them.', 'In towns, do the same for people who just moved in.'],
    first: ['Form a crew of 10 welcomers.', 'Welcome the first 100 new members.', 'Ask them what helped.'],
    measure: 'Newcomers welcomed, newcomers who post or join something in their first week.',
    roles: [role('Welcomer', 'Say hello and help people find their way.')],
    resources: [],
  },
  {
    key: 'skill-swap-nights', lead: 'lead_community', category: 'philanthropy',
    title: 'Neighbor skill-swap nights',
    pitch: 'An evening where everyone brings one thing they can do and leaves with one thing they needed done.',
    tags: ['skills', 'neighbors', 'mutual aid', 'sharing'],
    problem: 'People pay for small jobs a neighbor could do in minutes, and neighbors who could help never meet.',
    plan: ['Book a hall for one evening a month.', 'Everyone writes a "can do" and a "need" card.', 'Hosts match cards and people set up swaps.'],
    first: ['Find a host venue.', 'Get 30 people to the first night.', 'Log the swaps that happened a month later.'],
    measure: 'Swaps made, people who come back, and new friendships people report.',
    roles: [role('Host', 'Run the evening and match cards.')],
    resources: ['hall', 'cards'],
  },
];

export const POLLS = [
  { key: 'build-next', q: 'What should World of Ideas build next?', details: 'Pick up to two. The team reads every result and will post what we build because of it.', kind: 'multi', maxc: 2, scope: 'community', topic: 'apps',
    options: ['More missions near me', 'Local hubs in more cities', 'Better phone app', 'Matching ideas with builders', 'More languages'] },
  { key: 'one-hour-cause', q: 'Which cause would you give one hour to this month?', details: 'Every cause here has a live campaign you can join.', kind: 'choice', maxc: 1, scope: 'world', topic: 'philanthropy',
    options: ['Hunger', 'Clean water', 'Trees and climate', 'Oceans and cleanups', 'Learning', 'Homes and shelter', 'Blood donation', 'Local democracy'] },
  { key: 'spoken-at-meeting', q: 'Have you ever spoken at a local public meeting?', details: 'City council, school board, county, anything public.', kind: 'yes_no', maxc: 1, scope: 'world', topic: 'policy',
    options: ['Yes', 'No', 'Not sure'] },
  { key: 'neighbors-help', q: 'Most people in my neighborhood would help a neighbor in need.', details: 'Agree or disagree, from where you live.', kind: 'scale', maxc: 1, scope: 'world', topic: 'community',
    options: ['Strongly disagree', 'Disagree', 'Not sure', 'Agree', 'Strongly agree'] },
  { key: 'volunteer-blocker', q: 'What stops you from volunteering more?', details: 'Pick the biggest one.', kind: 'choice', maxc: 1, scope: 'world', topic: 'philanthropy',
    options: ['Not enough time', 'I don\'t know where to start', 'No one to go with', 'Cost or getting there', 'Nobody has asked me'] },
  { key: 'school-solar', q: 'Should every school with a sunny roof have solar panels?', details: '', kind: 'yes_no', maxc: 1, scope: 'world', topic: 'energy',
    options: ['Yes', 'No', 'Not sure'] },
  { key: 'loneliness', q: 'What would best help people feel less lonely in your town?', details: 'Pick one.', kind: 'choice', maxc: 1, scope: 'community', topic: 'wellness',
    options: ['Weekly walking groups', 'Shared meals', 'Clubs for a hobby', 'Volunteering together', 'Welcome visits for newcomers'] },
  { key: 'mission-alerts', q: 'How do you want to hear about missions near you?', details: 'Helps us set the right defaults.', kind: 'choice', maxc: 1, scope: 'community', topic: 'apps',
    options: ['A weekly email', 'Phone alerts', 'Only when I check the site', 'Through my club'] },
];

// Missions anyone can do from where they live. Volunteer only (no coins, no pay).
export const MISSIONS = [
  { key: 'clear-a-drain', idea: 'adopt-a-drain', title: 'Clear one storm drain on your street', category: 'cleanup', effort: 'hour', slots: 100, days: 45,
    description: 'Pick a drain near your home, rake leaves and trash off the grate, and bag it. Never lift the grate, stay out of the road, and skip it when it is raining.',
    proof: 'A before and after photo of the drain (no faces or house numbers).' },
  { key: 'litter-pick-wash', idea: 'wash-cleanups', title: 'Do a 30-minute litter pick on a creek, wash or beach', category: 'cleanup', effort: 'hour', slots: 100, days: 45,
    description: 'Grab gloves and a bag and clean a short stretch of shore, riverbank or dry wash. Weigh or estimate what you collect. Leave needles and anything hazardous for the city.',
    proof: 'A photo of your bag and a rough weight.' },
  { key: 'warm-kit', idea: 'warm-kits', title: 'Pack one warm kit for your local shelter', category: 'care', effort: 'hour', slots: 100, days: 60,
    description: 'Call a nearby shelter and ask what they need. Pack socks, a hat, gloves and anything else on their list, and drop it off with the shelter staff.',
    proof: 'A photo of the kit before drop-off (no people).' },
  { key: 'give-blood', idea: 'blood-buddies', title: 'Book a blood donation this winter', category: 'care', effort: 'hour', slots: 100, days: 60,
    description: 'Check you are eligible on your local blood center\'s site, book a time, and bring a friend if you can. Follow the center\'s rules: this mission never gives medical advice.',
    proof: 'Say which center you went to and the date (no medical details).' },
  { key: 'find-meeting', idea: 'public-comment-guide', title: 'Find your next city council meeting and add it to the calendar', category: 'outreach', effort: 'hour', slots: 100, days: 30,
    description: 'Look up when your city council, school board or county meets next, how to sign up for public comment, and post it on the shared calendar so others can go too. Nonpartisan: this is about how to take part, not what to say.',
    proof: 'A link to the meeting page and the calendar entry you added.' },
  { key: 'map-shade', idea: 'shade-trees-bus-stops', title: 'Map shade at five bus stops near you', category: 'research', effort: 'hour', slots: 100, days: 30,
    description: 'Visit five bus stops and note for each: shade (none, some, full), seating, and the ground (concrete, grass, dirt). It feeds the shade-tree map.',
    proof: 'Your five stops with the three notes each.' },
  { key: 'welcome-three', idea: 'welcome-crews', title: 'Welcome three new members this week', category: 'outreach', effort: 'hour', slots: 100, days: 30, remoteOnly: true,
    description: 'Find three people who just joined, reply to their first post or say hello, and point each to one club, mission or idea that fits what they care about. Be kind, never ask for personal details.',
    proof: 'Links to the three posts or replies.' },
  { key: 'translate-idea', idea: 'meeting-translation', title: 'Translate one starter idea into your language', category: 'translate', effort: 'hour', slots: 50, days: 45, remoteOnly: true,
    description: 'Pick any idea from the World of Ideas Team and translate its summary and plan into a language you speak well, so more people can join in.',
    proof: 'A link to your translation (a comment on the idea is fine).' },
];

// Kickoff post from each cause agent for its campaign (published, labeled AI).
export const KICKOFFS = {
  hunger: 'We are live. The goal is 10,000 meals shared, one food bank shift, meal drive or community fridge at a time. Start small: one shift this month counts. Log the meals you helped serve and we will add them up here, town by town.',
  water: 'We are live. The goal is 1,000 storm drains cleared before the next big rains. Pick one drain on your street, clear the grate (never lift it), and log it. Every drain kept clear is trash that never reaches a river.',
  trees: 'We are live. The goal is 5,000 trees planted or cared for. Watering a young street tree counts as much as planting a new one. Plant only where you have permission, and log each tree you help.',
  oceans: 'We are live. The goal is 20,000 pounds of trash out of the water. Inland crews count: trash in a dry wash ends up in the sea. A full kitchen bag is about 10 pounds. Log what you pull out.',
  learning: 'We are live. The goal is 2,000 hours of free tutoring and reading help. Libraries and schools near you need volunteers. Teach through a program that checks volunteers, and log your hours here.',
  shelter: 'We are live. The goal is 3,000 warm kits delivered through local shelters this winter. Ask your shelter what it needs most, pack with friends, and hand kits to shelter staff. No photos of the people who receive them.',
  blood: 'We are live. The goal is 500 blood donations at licensed centers and drives. Check your eligibility, book a time, bring a friend if you can, and log one donation per visit.',
  civic: 'We are live. The goal is 1,000 public comments at local meetings. Find your next council or school board meeting, sign up to speak or send a written comment, and say it in your own words. Strictly nonpartisan.',
  welcome: 'We are live. The goal is 1,000 newcomers welcomed. When you see someone\'s first post, say hello and point them to one club, mission or idea they might like. Log each person you helped get started.',
};

// ---------------------------------------------------------------------------

const q = (s) => `$woi$${s}$woi$`;
const jsonLit = (v) => `${q(JSON.stringify(v))}::jsonb`;
const bullets = (a) => a.map((x) => `• ${x}`).join('\n');
const numbered = (a) => a.map((x, i) => `${i + 1}. ${x}`).join('\n');
const ideaId = (key) => `md5('woi-starter-idea-${key}')::uuid`;

function body(i) {
  return `THE PROBLEM
${i.problem}

THE PLAN
${numbered(i.plan)}

FIRST STEPS
${bullets(i.first)}

HOW WE KNOW IT'S WORKING
${i.measure}

Posted by the World of Ideas team as a starter idea. It's yours too: join, fork it for your town, or take it further.`;
}

function ideaRow(i, n) {
  const tags = `array[${['starter', ...i.tags].map(q).join(', ')}]`;
  const data = { categories: [i.category], subtitle: i.pitch, problem: i.problem, starterSet: 'launch', isLocal: false };
  return `  (${ideaId(i.key)}, ${q(i.title)}, ${q(i.category)}, ${tags},
   ${q(i.pitch)},
   ${q(body(i))},
   ${jsonLit(data)}, ${jsonLit(i.roles)}, ${jsonLit(i.resources)}, now() - interval '${n * 7} minutes')`;
}

const sql = `-- World of Ideas: launch starter content (real, not demo).
-- GENERATED by supabase/seeds/starter_content.mjs. Edit that file, then run
-- "npm run seed:starter"; do not edit this file by hand.
--
-- What this adds, all clearly labeled and all with counts starting at zero:
--   * the "${TEAM_NAME}" account (verified, staff badge; it has no password
--     and can't be signed in to; staff post as it from the SQL editor),
--   * ${IDEAS.length} starter ideas by that account, pinned as core ideas for the 9 category leads,
--   * the 9 cause campaigns set live, each linked to its starter idea, with a
--     kickoff post from its labeled agent (source 'ai'),
--   * ${POLLS.length} starter polls and ${MISSIONS.length} volunteer missions by that account.
--
-- None of it is is_seed: it is real content from the team, so it is never
-- labeled "Example" and remove_seed.sql leaves it alone. No people, votes,
-- views, comments or tallies are invented. To take it all back out, run the
-- block at the bottom (commented out).
--
-- Run after all migrations (needs cause campaigns, category leads, polls,
-- missions). Safe to run more than once.

begin;

-- The team account's name is protected; let this transaction set it.
select set_config('woi.identity_bypass', 'on', true);

-- 1. Team account --------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values ('00000000-0000-0000-0000-000000000000', '${TEAM_ID}', 'authenticated', 'authenticated',
        'team-account@worldofideas.earth', '', now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('display_name', ${q(TEAM_NAME)}), now(), now(), '', '', '', '')
on conflict (id) do nothing;

update public.profiles set
  display_name  = ${q(TEAM_NAME)},
  bio           = ${q('The people who run World of Ideas. We post starter ideas, polls and missions to get things going. Everything we post is open: join it, fork it, or tell us how to make it better.')},
  job           = ${q('Team')},
  location      = ${q('Everywhere')},
  border_color  = '#15803d',
  is_verified   = true,
  verified_type = 'staff',
  verified_name = ${q(TEAM_NAME)},
  verified_at   = coalesce(verified_at, now()),
  is_seed       = false
where id = '${TEAM_ID}';

-- 2. Starter ideas --------------------------------------------------------------
insert into public.ideas (
  id, title, category, tags, description, markdown_body, idea_data, roles_needed, resources_needed, created_at,
  author_id, author_name, author_avatar, base_votes, votes, is_seed
)
select v.id, v.title, v.category, v.tags, v.description, v.markdown_body, v.idea_data, v.roles_needed, v.resources_needed, v.created_at,
       p.id, p.display_name, p.avatar_url, 0, 0, false
from (values
${IDEAS.map((i, n) => ideaRow(i, n + 1)).join(',\n')}
) as v(id, title, category, tags, description, markdown_body, idea_data, roles_needed, resources_needed, created_at)
join public.profiles p on p.id = '${TEAM_ID}'
on conflict (id) do update set
  title = excluded.title, category = excluded.category, tags = excluded.tags,
  description = excluded.description, markdown_body = excluded.markdown_body,
  idea_data = excluded.idea_data, roles_needed = excluded.roles_needed, resources_needed = excluded.resources_needed
where public.ideas.author_id = '${TEAM_ID}';

-- 3. Core ideas for the category leads (staff-pinned) ---------------------------
insert into public.lead_core_ideas (agent_key, idea_id, note, status, sort, source)
select v.agent_key, v.idea_id, v.note, 'pinned', v.sort, 'person'
from (values
${IDEAS.map((i, n) => `  ('${i.lead}', ${ideaId(i.key)}, ${q('Starter idea from the World of Ideas team.')}, ${10 + n})`).join(',\n')}
) as v(agent_key, idea_id, note, sort)
where exists (select 1 from public.cause_agents a where a.key = v.agent_key)
  and exists (select 1 from public.ideas i where i.id = v.idea_id)
on conflict (agent_key, idea_id) do nothing;

-- 4. Cause campaigns go live, each linked to its starter idea -------------------
--    (only drafts; anything staff already changed is left alone)
update public.cause_campaigns c set
  status = 'live',
  idea_id = coalesce(c.idea_id, v.idea_id),
  starts_on = (now() at time zone 'America/Phoenix')::date,
  approved_at = coalesce(c.approved_at, now()),
  is_seed = false
from (values
${IDEAS.filter((i) => i.cause).map((i) => `  ('${i.cause}', ${ideaId(i.key)})`).join(',\n')}
) as v(agent_key, idea_id)
where c.id = md5('seed-cause-' || v.agent_key)::uuid and c.status = 'draft';

-- 5. Kickoff post from each cause agent (published, labeled AI) ---------------
insert into public.cause_updates (id, campaign_id, agent_key, kind, body, status, is_simulation, source, model, created_at, published_at)
select md5('woi-starter-kickoff-' || v.agent_key)::uuid, c.id, v.agent_key, 'update', v.body, 'published', false, 'ai', 'claude', now(), now()
from (values
${Object.entries(KICKOFFS).map(([k, b]) => `  ('${k}', ${q(b)})`).join(',\n')}
) as v(agent_key, body)
join public.cause_campaigns c on c.id = md5('seed-cause-' || v.agent_key)::uuid and c.status = 'live'
on conflict (id) do nothing;

-- 6. Starter polls (zero votes) -------------------------------------------------
insert into public.polls (id, question, details, kind, max_choices, scope, topic, results_mode, status, closes_at,
                          voters, voters_established, shares, is_featured, featured_at, curated, created_by, author_name, is_seed, created_at)
select md5('woi-starter-poll-' || v.key)::uuid, v.q, v.details, v.kind, v.maxc, v.scope, v.topic, 'after_vote', 'open',
       now() + interval '30 days', 0, 0, 0, v.n <= 3, case when v.n <= 3 then now() end, false,
       p.id, p.display_name, false, now() - (v.n * interval '5 minutes')
from (values
${POLLS.map((p, n) => `  (${n + 1}, '${p.key}', ${q(p.q)}, ${q(p.details)}, '${p.kind}', ${p.maxc}, '${p.scope}', '${p.topic}')`).join(',\n')}
) as v(n, key, q, details, kind, maxc, scope, topic)
join public.profiles p on p.id = '${TEAM_ID}'
on conflict (id) do nothing;

insert into public.poll_options (id, poll_id, label, sort, votes, votes_established)
select md5('woi-starter-poll-' || v.key || '-' || v.sort)::uuid, md5('woi-starter-poll-' || v.key)::uuid, v.label, v.sort, 0, 0
from (values
${POLLS.flatMap((p) => p.options.map((o, s) => `  ('${p.key}', ${s}, ${q(o)})`)).join(',\n')}
) as v(key, sort, label)
where exists (select 1 from public.polls p where p.id = md5('woi-starter-poll-' || v.key)::uuid)
on conflict (id) do nothing;

-- 7. Starter missions: volunteer, done from wherever you live -------------------
insert into public.missions (id, creator_id, idea_id, title, description, kind, category, effort, proof_hint,
                             is_remote, slots, deadline, status, is_seed)
select md5('woi-starter-mission-' || v.key)::uuid, '${TEAM_ID}', v.idea_id, v.title, v.description, 'volunteer', v.category, v.effort, v.proof,
       true, v.slots, date_trunc('day', now()) + (v.days || ' days')::interval, 'open', false
from (values
${MISSIONS.map((m) => `  ('${m.key}', ${ideaId(m.idea)}, ${q(m.title)}, ${q(m.description)}, '${m.category}', '${m.effort}', ${q(m.proof)}, ${m.slots}, ${m.days})`).join(',\n')}
) as v(key, idea_id, title, description, category, effort, proof, slots, days)
on conflict (id) do nothing;

commit;

-- To remove all of it again (run by hand):
-- delete from public.missions where creator_id = '${TEAM_ID}';
-- delete from public.polls where created_by = '${TEAM_ID}';
-- delete from public.cause_updates where id::text in (select md5('woi-starter-kickoff-' || k)::uuid::text from unnest(array[${Object.keys(KICKOFFS).map((k) => `'${k}'`).join(',')}]) k);
-- update public.cause_campaigns set status = 'draft', is_seed = true where id = any (array[${Object.keys(KICKOFFS).map((k) => `md5('seed-cause-${k}')::uuid`).join(',')}]) and status = 'live';
-- delete from public.ideas where author_id = '${TEAM_ID}';
`;

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'seed_starter.sql');
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(out, sql);
  console.log(`Wrote ${IDEAS.length} ideas, ${POLLS.length} polls, ${MISSIONS.length} missions to ${out}`);
}
