// Source for supabase/seed_comments.sql: real demo discussions on every demo
// idea, so an idea that says "57 comments" shows 57 comments.
//
//   npm run seed:comments
//
// What it writes:
//   1. 32 extra demo people (made-up names, is_seed) so threads have many
//      voices, not the same four.
//   2. Hand-written comments and replies for each demo idea (THREADS below).
//   3. Shorter reactions and replies (REACTIONS, REPLIES) that top every idea
//      up to the comment count the engagement model gives for its votes
//      (src/utils/mockEngagement.js). No reaction repeats within one idea.
//   4. Upvotes on the comments from the demo people.
//
// Everything is fixed (no randomness between runs) and keyed by id, so the SQL
// is safe to run more than once. remove_seed.sql removes all of it with the
// demo people.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ideaEngagement, unitHash } from '../../src/utils/mockEngagement.js';

const here = dirname(fileURLToPath(import.meta.url));
const uuidFromMd5 = (s) => {
  const h = createHash('md5').update(s).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------
const ORIGINAL = {
  nova: '5eed0000-0000-4000-8000-000000000001',
  atlas: '5eed0000-0000-4000-8000-000000000002',
  luna: '5eed0000-0000-4000-8000-000000000003',
  sol: '5eed0000-0000-4000-8000-000000000004',
};

// [key, display name, location, job, bio]. All made up.
const NEW_PEOPLE = [
  ['mara', 'MaraBuilds', 'Tucson, AZ', 'Carpenter', 'Builds tiny homes and teaches framing on weekends.'],
  ['kofi', 'KofiOnGrid', 'Accra, Ghana', 'Solar installer', 'Has put panels on about 300 roofs. Mini-grids are the dream.'],
  ['priya', 'PriyaPlans', 'Pune, India', 'Urban planner', 'Streets, transit and the politics in between.'],
  ['diego', 'DiegoComposts', 'Oaxaca, Mexico', 'Smallholder farmer', 'Milpa, mezcal agave and a lot of compost.'],
  ['hanna', 'HannaRepairs', 'Malmö, Sweden', 'Repair café host', 'Fixes toasters, bikes and the occasional attitude.'],
  ['tomas', 'TomasTeaches', 'Lisbon, Portugal', 'Secondary school teacher', 'Physics teacher. Believes every kid can build something real.'],
  ['amara', 'AmaraNurse', 'Nairobi, Kenya', 'Community nurse', 'Twelve years of home visits. Ask me about cold chains.'],
  ['jules', 'JulesCodes', 'Montreal, QC', 'Software developer', 'Open source, accessibility, and boring reliable infrastructure.'],
  ['rosa', 'RosaOrganizes', 'Detroit, MI', 'Tenant organizer', 'Door knocking since 2011.'],
  ['ben', 'BenFromLeeds', 'Leeds, UK', 'Council policy officer', 'Writes the reports nobody reads. Trying to change that.'],
  ['sakura', 'SakuraFields', 'Sapporo, Japan', 'Agronomist', 'Soil health, cold-climate crops, and field trials.'],
  ['omar', 'OmarWater', 'Amman, Jordan', 'Water engineer', 'Pumps, pipes and the people who keep them running.'],
  ['leila', 'LeilaDesigns', 'Marseille, France', 'Product designer', 'Designs things people actually want to use.'],
  ['gus', 'GusOnBikes', 'Utrecht, Netherlands', 'Bike mechanic', 'Cargo bikes are trucks that make you smile.'],
  ['nia', 'NiaResearch', 'Atlanta, GA', 'Public health researcher', 'Evaluations, surveys and honest numbers.'],
  ['ravi', 'RaviCredit', 'Toronto, ON', 'Credit union analyst', 'Makes the money side work for community projects.'],
  ['elena', 'ElenaAsksWhy', 'Madrid, Spain', 'Economist', 'Friendly skeptic. Show me the numbers.'],
  ['wren', 'WrenOnTheLine', 'Asheville, NC', 'Wildland firefighter', 'Fire season is now most of the year.'],
  ['teo', 'TeoMakes', 'Buenos Aires, Argentina', 'Makerspace lead', 'Laser cutters, open hardware and cheap fixes.'],
  ['kalani', 'KalaniTeaches', 'Hilo, HI', 'Climate educator', 'Teaching island resilience, one classroom at a time.'],
  ['sam', 'SamFixesThings', 'Cleveland, OH', 'Electrician', 'Heat pumps, panels and old wiring.'],
  ['ines', 'InesLaw', 'Bogotá, Colombia', 'Human rights lawyer', 'Land rights and community legal clinics.'],
  ['yusuf', 'YusufMaps', 'Istanbul, Türkiye', 'GIS analyst', 'If it is not on a map, it does not get funded.'],
  ['grace', 'GraceGrows', 'Kampala, Uganda', 'Co-op organizer', 'Farmer co-ops and fair prices.'],
  ['lukas', 'LukasCoops', 'Hamburg, Germany', 'Co-op advisor', 'Helped 14 businesses become worker-owned.'],
  ['mei', 'MeiDataNerd', 'Taipei, Taiwan', 'Civic technologist', 'Open data, digital democracy, and good dashboards.'],
  ['aroha', 'ArohaRestores', 'Rotorua, New Zealand', 'Restoration ecologist', 'Native bush, wetlands and patience.'],
  ['carlos', 'CarlosBuildsHomes', 'San Antonio, TX', 'Affordable housing developer', 'Spreadsheets, zoning hearings and ribbon cuttings.'],
  ['fatima', 'FatimaCares', 'Casablanca, Morocco', 'Social worker', 'Mental health and family support.'],
  ['oskar', 'OskarFromOulu', 'Oulu, Finland', 'Energy systems student', 'District heating fan. Yes, really.'],
  ['zoe', 'ZoeWrites', 'Melbourne, Australia', 'Writer and game designer', 'Writes hopeful futures for a living, mostly.'],
  ['ade', 'AdeOnTheBlock', 'Lagos, Nigeria', 'Youth organizer', 'Getting young people into the room where it happens.'],
];

const PEOPLE = { ...ORIGINAL };
NEW_PEOPLE.forEach(([key], i) => {
  PEOPLE[key] = `5eed0000-0000-4000-8000-0000000000${(0xa1 + i).toString(16)}`;
});
const KEYS = Object.keys(PEOPLE);

// ---------------------------------------------------------------------------
// Ideas (votes and categories from the two idea seeds)
// ---------------------------------------------------------------------------
const solarSrc = readFileSync(join(here, 'solarpunk_ideas.mjs'), 'utf8');
const SOLAR = [];
for (const m of solarSrc.matchAll(/author: '(\w+)', category: '(\w+)', votes: (\d+)/g)) {
  SOLAR.push({ author: m[1], category: m[2], votes: Number(m[3]) });
}
const IDEAS = SOLAR.map((s, i) => ({
  ref: `solar-${i + 1}`, id: uuidFromMd5(`woi-solarpunk-${i + 1}`), sql: `md5('woi-solarpunk-${i + 1}')::uuid`,
  author: s.author, category: s.category, votes: s.votes, ageHours: (i + 1) * 5, plan: true,
}));
// supabase/seed.sql: [n, author, category, votes, comments it already has]
const OLD = [
  [1, 'nova', 'invention', 42, 2], [2, 'luna', 'policy', 89, 0], [3, 'atlas', 'infrastructure', 120, 0],
  [4, 'atlas', 'entertainment', 65, 0], [5, 'luna', 'philosophy', 33, 0], [6, 'luna', 'policy', 210, 1],
  [7, 'atlas', 'business', 78, 0], [8, 'nova', 'business', 156, 0], [9, 'atlas', 'apps', 94, 0],
  [10, 'atlas', 'apps', 187, 0], [11, 'nova', 'philanthropy', 134, 0], [12, 'luna', 'philanthropy', 221, 0],
  [13, 'sol', 'education', 167, 0], [14, 'atlas', 'education', 89, 0], [15, 'nova', 'ecology', 145, 1],
  [16, 'nova', 'ecology', 198, 0], [17, 'luna', 'health', 176, 0], [18, 'sol', 'health', 234, 0],
  [19, 'sol', 'offgrid', 312, 2], [20, 'sol', 'offgrid', 187, 0], [21, 'atlas', 'gaming', 267, 1],
  [22, 'atlas', 'gaming', 189, 0], [23, 'nova', 'arts', 156, 0], [24, 'nova', 'arts', 134, 0],
  [25, 'luna', 'spiritual', 98, 0], [26, 'luna', 'spiritual', 178, 0],
];
for (const [n, author, category, votes, existing] of OLD) {
  IDEAS.push({
    ref: `seed-${n}`, id: uuidFromMd5(`woi-seed-idea-${n}`), sql: `md5('woi-seed-idea-${n}')::uuid`,
    author, category, votes, ageHours: n * 9, plan: false, existing,
  });
}

// ---------------------------------------------------------------------------
// Hand-written threads. [person, text, [[person, reply], ...]]
// ---------------------------------------------------------------------------
const THREADS = {
  'solar-1': [
    ['amara', 'Food rescue lives or dies on the cold chain. Who owns the fridges at the pantries, and who pays the power bill when it is 40°C out?', [['sol', 'Good question. The plan is solar-backed chest freezers at the pantries, owned by the co-op once it exists. Until then a grant covers them.'], ['kofi', 'DC chest freezers on a small solar kit are cheap now. We run them at clinics here for vaccines.']]],
    ['diego', 'Paying local growers is the part most food programs skip. Donated food drives down prices for the farmers next door. Glad this is phase three and not an afterthought.', []],
    ['elena', 'What is the cost per meal once you count drivers and the app? Food rescue is cheap until you have to pay for the last mile.', [['jules', 'Same-day matching by distance cuts most of the empty driving. That is the main thing the app is for.']]],
    ['grace', 'In Kampala our co-op does something close to the "Own" phase. The hard part was getting pantries to buy instead of receive. Happy to share how we priced it.', []],
    ['mara', 'Our church has two acres doing nothing in Tucson. Who do I talk to about a food forest?', [['sol', 'You just did. Sending you a message.']]],
  ],
  'solar-2': [
    ['carlos', 'Modular is faster, but the real bottleneck is the hearing. Every site we did took longer in zoning than in the factory. A by-right path for public land would change everything.', [['luna', 'Agreed. The first 90 days are about mapping land partly so we can pick parcels where the zoning is already friendly.']]],
    ['fatima', 'Housing First works when the support is real. Caseloads of 1 worker to 15 tenants, not 1 to 60. Please put the ratio in the plan.', []],
    ['rosa', 'Detroit has thousands of city-owned lots. Count us in for a pilot.', []],
    ['elena', 'Is the 85% retention goal realistic outside Houston? Their landlord network took a decade to build.', [['nia', 'Published Housing First studies tend to land between 80 and 90% at one year. It holds up across very different cities.']]],
    ['mara', 'I build tiny homes. Happy to help test what ships well and what does not.', []],
  ],
  'solar-3': [
    ['omar', 'Sensors on the pump are the right call. Most failures I see are small (a seal, a fuse) but nobody knows for weeks. Make sure the alert goes to someone with spare parts, not just a dashboard.', [['atlas', 'That is exactly the gap. Alerts go to the district repair team and the kiosk operator by SMS.']]],
    ['amara', 'Water quality testing has to be part of this. A working tap with bad water is worse than a broken one.', []],
    ['grace', 'Who sets the price per jerrycan? If it is the village committee, this can work. If it is a company, people walk back to the river.', [['atlas', 'The village committee. The plan is a tariff that just covers repairs and the operator\'s pay.']]],
    ['kofi', 'We built two of these in the Volta region. Solar pumps are reliable. The paperwork for the water license took longer than the build.', []],
  ],
  'solar-4': [
    ['kofi', 'Shared batteries at a school is smart: the load is daytime and the batteries are there for the night. Who maintains them after year five?', [['nova', 'The co-op keeps a replacement fund from every bill. Year five is in the budget from day one.']]],
    ['sam', 'Interconnection is the monster here. The utility can take 18 months to approve a shared system. Get them in the room early.', []],
    ['oskar', 'Have you thought about pairing this with small heat storage? A tank of hot water is a very cheap battery.', []],
    ['ravi', 'Credit unions are perfect lenders for this. Bill savings make the loan payments, and the money stays local.', [['nova', 'Would love your help writing that loan product.']]],
  ],
  'solar-5': [
    ['mei', 'Taiwan ran public deliberation on AI rules a while back and it worked better than anyone expected. The data trust part is the bit I would focus on.', []],
    ['elena', 'Who pays for the computing power once the grant ends? Public utilities have budgets; "free" needs a line item.', [['atlas', 'Universities and cities already pay for idle capacity. The first step is pooling what is already bought.']]],
    ['jules', 'Open models are good enough for most public work now: forms, translation, summaries. The hard part is support and uptime, not the model.', []],
    ['ines', 'Please make the community data trust revocable. People must be able to take their data back out.', []],
    ['ade', 'Can youth groups get access too, not just public bodies?', [['atlas', 'Yes, nonprofits and youth groups are in the first tier.']]],
  ],
  'solar-6': [
    ['tomas', 'AI tutor plus a real mentor is the right pairing. The tutor answers questions; the mentor notices when a kid stops showing up.', []],
    ['kalani', 'Offline-first is essential. Half our outer island schools lose internet every storm.', []],
    ['nia', 'How will you measure learning, not just usage? Minutes on an app say nothing.', [['sol', 'Short skill checks twice a term, compared with schools not in the pilot. Open data.']]],
    ['ade', 'Mentors are the scarce part. Could older students mentor younger ones and earn credit for it?', []],
  ],
  'solar-7': [
    ['amara', 'Community health workers are the backbone of care here. Pay them properly and give them supplies, and the AI is a bonus.', [['luna', 'Exactly. The AI is a helper in their pocket, not a replacement. Pay comes first in the plan.']]],
    ['nia', 'Triage tools need to be tested for bias on local data before rollout. Many were trained on hospital records from very different places.', []],
    ['fatima', 'Add mental health screening to the first visit. It is often the thing nobody asks about.', []],
    ['elena', 'What does a worker earn in this model, and who pays once the pilot ends?', [['luna', 'Health budgets, mainly. Every avoided ER visit saves more than a month of a worker\'s pay.']]],
  ],
  'solar-8': [
    ['aroha', 'Counting survival is the honest part. We plant fewer trees than we used to and lose far fewer. Native species, local seed, and fencing.', []],
    ['yusuf', 'Satellite checks work well for canopy, less for young saplings. You may need drone or ground photos in the first two years.', [['nova', 'Yes, ground photos from the planters until year three, then satellite.']]],
    ['diego', 'Pay people to keep trees alive, not just to plant them. That changes everything.', []],
    ['elena', 'How do you stop this from turning into another carbon credit scheme?', [['nova', 'No credits sold at all in the first phase. Funding is grants and land owners, and survival data is public.']]],
  ],
  'solar-9': [
    ['diego', 'The three-year dip is real. My yields fell in year two and came back above where they were by year four. Nobody would lend me money for that gap.', []],
    ['sakura', 'Soil testing every year is cheap compared to the payments. Make it part of the deal so the results are public.', []],
    ['ravi', 'Could this work as a revolving fund? Farmers repay from higher margins after year four.', [['sol', 'That is the plan for phase two. Grants first while we prove it.']]],
    ['grace', 'Will the agronomy advice work in languages other than English?', []],
  ],
  'solar-10': [
    ['hanna', 'Our repair café fixes about 70% of what comes in. The trick is having the same volunteers every month, so people trust them.', [['atlas', 'Love that number. Can I quote it?'], ['hanna', 'Of course.']]],
    ['teo', 'A library of things needs a good booking system and a deposit. We lost a lot of drills before we added a deposit.', []],
    ['mara', 'Tool libraries are how I learned carpentry. Huge yes.', []],
    ['leila', 'Design the shelves so people can see what is there. Half the tools in ours were never borrowed because nobody knew they existed.', []],
  ],
  'solar-11': [
    ['ben', 'We ran participatory budgeting in two wards. Turnout was low until we let people vote at school gates and the market, not just online.', [['luna', 'Thank you, that is going into the plan. In-person voting points from day one.']]],
    ['elena', 'Starting at 1% is wise. Start small, show results, then grow it. Do not promise 5% before the first projects are built.', []],
    ['mei', 'AI summaries of proposals are useful, but show the original text right next to them. Trust matters more than speed.', []],
    ['ade', 'Voting from age 14 is great. Young people actually show up when the projects are real.', []],
    ['rosa', 'Make sure renters can vote, not just owners.', []],
  ],
  'solar-12': [
    ['ines', 'Assemblies need a strong rule that the council answers every recommendation in public, even if the answer is no. Otherwise people feel used.', [['luna', 'Yes. The plan says the council must reply in writing within 60 days.']]],
    ['elena', 'How do you keep the expert briefings balanced? Whoever picks the experts shapes the outcome.', [['mei', 'Usually an oversight group with people from different sides picks them, and the members can ask for more speakers.']]],
    ['ben', 'Paying members is essential. Unpaid assemblies end up full of retirees.', []],
    ['nia', 'Would love an evaluation built in from the start, so we can learn what changes when assemblies are used.', []],
  ],
  'solar-13': [
    ['grace', 'Worker verification is the key. Certifications from far away mean little. Let workers report directly and anonymously.', []],
    ['elena', 'What stops brands from gaming the scan results?', [['atlas', 'Workers confirm the data, not brands. A brand can answer, but cannot edit.']]],
    ['leila', 'The scan result needs to be one clear line, not a report. Make it easy to understand at a glance in a shop.', []],
    ['jules', 'Open data for this would be huge. Please publish the supply chain graph.', []],
  ],
  'solar-14': [
    ['lukas', 'Conversions work best when the owner is involved for a year after the sale. Owners leave too fast and the knowledge walks out the door.', [['nova', 'Great point. A paid transition year for the seller is now in the plan.']]],
    ['ravi', 'Seller financing plus a credit union loan is the usual path. The fund mostly needs to cover the gap.', []],
    ['elena', 'Many small businesses have little resale value. What happens when the numbers just do not work?', [['lukas', 'Then you help the owner close well. Not every business should be converted, and that is fine.']]],
    ['mara', 'My boss is retiring next year. How would we even start?', []],
  ],
  'solar-15': [
    ['carlos', 'Land trusts have kept homes affordable for decades in some cities. Scaling is mostly about getting land cheaply at the start.', []],
    ['rosa', 'Tenants should hold a third of the board seats. That is what makes it a community trust and not just a nonprofit landlord.', [['luna', 'Yes, the classic three-part board: residents, neighbors and public members.']]],
    ['elena', 'Resale caps limit wealth building for owners. How do you explain that trade-off to families?', []],
    ['ines', 'This model protects communities from being pushed out. We need it in Bogotá too.', []],
  ],
  'solar-16': [
    ['priya', 'The kit is great, but please include a way to measure walking distance to a grocery store. That is the hardest need to fix.', []],
    ['gus', 'Safe bike routes to school come first. Parents will change habits fast if they feel the route is safe.', []],
    ['elena', '15-minute plans can push up rents. How do you avoid making the neighborhood too expensive for the people already there?', [['nova', 'That is why it pairs with the land trust idea. Improvements plus protection.']]],
    ['leila', 'Would love a visual version of the kit for neighbors who will never read a long PDF.', []],
  ],
  'solar-17': [
    ['gus', 'Cargo bikes need secure parking and easy repairs. Our shop fixes most of them in under an hour if the parts are standard.', [['atlas', 'Standard parts are now a requirement for any bike we buy.']]],
    ['priya', 'Shops will love this if loading zones are kept clear. Start with a few streets where deliveries are most painful.', []],
    ['oskar', 'Works in snow too, if the roads are cleared. Oulu clears bike paths before roads.', []],
    ['kalani', 'Could schools book them for field trips?', []],
  ],
  'solar-18': [
    ['teo', 'Open recipes are amazing, but making medicine needs very strict quality checks. Who would test each batch?', [['sol', 'An independent lab for every batch, and nothing reaches patients until the regulator approves the process.']]],
    ['amara', 'Insulin rationing kills people. Anything that brings the price down has my support.', []],
    ['elena', 'Regulators will be the main hurdle. Has any community lab got approval anywhere yet?', []],
    ['nia', 'Start with a safety and cost study, published in full. It will make the case for everything after.', []],
  ],
  'solar-19': [
    ['fatima', 'Peer circles work, but leaders need supervision too. Burnout among volunteers is common.', [['luna', 'Monthly supervision with a licensed counselor is in the plan.']]],
    ['ade', 'For young men especially, a circle at a barbershop or a sports club works better than a clinic.', []],
    ['nia', 'Track who leaves the circles, not just who stays. That tells you more.', []],
    ['zoe', 'A circle got me through a bad year. Thank you for posting this.', []],
  ],
  'solar-20': [
    ['elena', 'Lovely idea, but who decides what counts as "AI gains"? Measuring that is very hard.', [['nova', 'Fair. The first version uses a simple tax on large AI companies\' revenue, not a measure of gains.']]],
    ['ravi', 'Small payments add up: even 50 a month helps a lot at the bottom.', []],
    ['mei', 'Start with a pilot in one city and publish everything.', []],
    ['ade', 'Young people need this most. Entry-level jobs are the first to go.', []],
  ],
  'solar-21': [
    ['yusuf', 'The warning is only as good as the map. Many flood maps are decades old.', [['atlas', 'Yes. Updating local flood maps is phase one.']]],
    ['wren', 'Heat warnings matter as much as floods. Heat kills more people quietly.', []],
    ['omar', 'SMS still reaches more people than apps in many places.', []],
    ['kalani', 'Teach schools what to do with the warning. Kids carry the message home.', []],
  ],
  'solar-22': [
    ['diego', 'Our seed library has 40 local maize varieties. Some handle drought far better than store seed.', []],
    ['sakura', 'Keep clear records of where each seed came from and how it grew. That makes it useful for breeding later.', []],
    ['grace', 'Farmers should own the varieties they help breed. Please be careful with patents.', [['sol', 'Everything stays open. No patents.']]],
  ],
  'solar-23': [
    ['tomas', 'Our school has solar panels, but students never see the data. A live display in the hall made physics click for my class.', []],
    ['kalani', 'Growing food at school changes how kids eat. Ours now ask for the salad.', []],
    ['nia', 'Measure attendance too. Hands-on projects often bring kids back.', []],
  ],
  'solar-24': [
    ['priya', 'Trees take years. Shade sails and cool paint can help this summer while the trees grow.', [['atlas', 'Exactly the plan: quick fixes now, trees for the long run.']]],
    ['mara', 'Tucson here. Cool streets matter. Our bus stops have no shade at all.', []],
    ['yusuf', 'Map the hottest blocks with satellite heat data first. It is free and very clear.', []],
  ],
  'solar-25': [
    ['wren', 'Cultural burning works. It also needs to be legal and properly supported, not a side project.', [['sol', 'Yes. Paid fire keepers and legal protection are both in the plan.']]],
    ['aroha', 'Indigenous leadership has to mean decision-making power, not a consulting role.', []],
    ['elena', 'How do you handle the smoke concerns from nearby towns?', []],
  ],
  'solar-26': [
    ['rosa', 'Most evictions happen because tenants do not show up to court. Just getting someone there with help changes the outcome.', []],
    ['ines', 'The AI drafts, the lawyer checks. That is the right order. Never let it file anything on its own.', [['luna', 'Agreed, that rule is in the plan.']]],
    ['carlos', 'Landlords will also benefit from earlier mediation. Fewer empty units, fewer court fees.', []],
  ],
  'solar-27': [
    ['ines', 'Climate migrants have very little legal protection right now. Cities can lead where countries will not.', []],
    ['fatima', 'Matching with a neighbor family helps more than any program. People need a friend in the first month.', []],
    ['elena', 'Which cities would go first? This needs a willing mayor.', [['nova', 'A few cities have already shown interest. We will start with them.']]],
  ],
  'solar-28': [
    ['teo', 'Test the bricks for fire and fumes. Plastic gets dangerous when it burns.', [['atlas', 'Fire testing is required before any building use. Paving first.']]],
    ['grace', 'Pay the waste pickers fairly. They do the real work.', []],
    ['elena', 'Does this keep the plastic industry going? Reduction has to come first.', []],
  ],
  'solar-29': [
    ['zoe', 'Yes. People need to see a good future before they fight for one. Count me in as a writer.', [['sol', 'Welcome aboard.']]],
    ['leila', 'Shared art rules matter: who can use whose characters? Pick a clear license early.', []],
    ['kalani', 'Stories from islands, please. We are the front line.', []],
  ],
  'solar-30': [
    ['mei', 'Use real local data, open and checked. A game is only useful if the model is honest.', []],
    ['zoe', 'Make it fun first. If it feels like homework nobody will play.', [['nova', 'Fun first, data second. Noted.']]],
    ['ben', 'Councillors would actually play this if it used their own town.', []],
  ],
  'solar-31': [
    ['elena', 'Trials so far show good results, but most were in office jobs. What about shift work?', [['luna', 'Shift work is the main focus of our trials for exactly that reason.']]],
    ['fatima', 'Burnout is real. A fourth day off changes family life.', []],
    ['lukas', 'Worker co-ops are a good place to test this. They can decide it themselves.', []],
  ],
  'solar-32': [
    ['sakura', 'Weeding robots work well on flat fields. Hills are still hard.', []],
    ['diego', 'Keep them cheap and repairable. Small farmers cannot wait a month for a part.', [['atlas', 'Open designs and standard parts, so any workshop can fix them.']]],
    ['teo', 'We could build a test unit at our makerspace.', []],
  ],
  'solar-33': [
    ['mara', 'Build codes are the hardest part. Get one county to approve the design and the rest gets easier.', []],
    ['omar', 'Water budget first. Size the village to the water, not the other way around.', [['sol', 'Yes, the water budget sets the size.']]],
    ['elena', 'Who owns the land? Villages fall apart over ownership disputes.', []],
  ],
  'solar-34': [
    ['sam', 'Bulk buying cut our install price a lot. Training local installers is the real win.', []],
    ['oskar', 'Heat pumps work in Finland. Cold climates are not an excuse anymore.', []],
    ['ravi', 'On-bill payment works well. People pay from what they save.', [['nova', 'That is the plan.']]],
  ],
  'solar-35': [
    ['jules', 'Community networks can be cheap if the city opens its poles and ducts.', []],
    ['ade', 'Free internet changes everything for students.', []],
    ['elena', 'Who maintains the network in ten years?', [['luna', 'A local co-op, paid from a small fee for faster plans.']]],
  ],
  'solar-36': [
    ['mei', 'A roadmap is great if it shows progress clearly. A public dashboard would help.', []],
    ['zoe', 'Link it to the story commons. People need both plans and stories.', []],
    ['elena', 'Be honest about what will not work. A roadmap with no risks listed is not believable.', [['sol', 'Agreed. Each part will list what could go wrong.']]],
  ],
  // The older demo ideas (supabase/seed.sql). Several already have comments there.
  'seed-2': [['elena', 'How do you decide who counts as "publishing creative commons art daily"? That rule will be gamed on day one.', []]],
  'seed-3': [['priya', 'Freight tunnels are very expensive per mile. Electric trucks may get you most of the benefit for much less.', []], ['omar', 'Ground water is the hidden problem with any tunnel.', []]],
  'seed-4': [['zoe', 'Voting on every scene sounds fun once, tiring by scene ten. Maybe vote on a few big turns?', []]],
  'seed-5': [['ines', 'Consent matters most here. The person must agree while alive.', []]],
  'seed-6': [['ben', 'Several places already have a right to disconnect. Worth studying how they enforce it.', []], ['fatima', 'Yes please.', []]],
  'seed-7': [['ravi', 'Food trucks have thin margins. Be careful that the token votes do not slow down simple decisions.', []]],
  'seed-8': [['hanna', 'Time banking is lovely. One hour is one hour, whatever the job.', []], ['elena', 'How do you deal with no-shows?', []]],
  'seed-9': [['priya', 'City planners would use this too if it exports in their formats.', []]],
  'seed-10': [['jules', 'Offline voting is hard to do securely. Get a security review early.', []], ['mei', 'Paper backups are still important.', []]],
  'seed-11': [['diego', 'Small grants matter. A $300 pump changed my season.', []]],
  'seed-12': [['fatima', 'Recognising qualifications from other countries is the main barrier. Anything that helps with that is huge.', []], ['ines', 'Keep personal data very secure. These are vulnerable people.', []]],
  'seed-13': [['tomas', 'Teachers need to be part of this from the start.', []], ['kalani', 'Offline is the right call.', []]],
  'seed-14': [['mara', 'I would mentor an apprentice for this.', []]],
  'seed-15': [['aroha', 'Mushrooms do some things well and others not at all. Test the soil before and after.', []]],
  'seed-16': [['aroha', 'Corridors work. Animals use them within months.', []], ['wren', 'Corridors can carry fire too. Plan firebreaks.', []]],
  'seed-17': [['nia', 'Strong consent rules are essential here.', []], ['amara', 'Patients should share in the profits.', []]],
  'seed-18': [['fatima', 'Privacy and good sound proofing are essential.', []], ['ade', 'Put one near every school.', []]],
  'seed-19': [['mara', 'Earthships work in the desert. Cold climates need changes.', []]],
  'seed-20': [['omar', 'Check local laws on collecting rainwater. Some places limit it.', []], ['diego', 'Cisterns saved our dry season.', []]],
  'seed-21': [['mei', 'Taiwan has done some of this with real policy debates.', []], ['zoe', 'I would play this.', []]],
  'seed-22': [['zoe', 'Player votes on features can lead to a messy game. Keep a design lead with a clear vision.', []]],
  'seed-23': [['zoe', 'Artist swaps sound amazing.', []], ['leila', 'Reputation needs to be easy to understand.', []]],
  'seed-24': [['leila', 'Let the neighbors vote on the final design too.', []]],
  'seed-25': [['fatima', 'Good moderators matter more than any AI here.', []]],
  'seed-26': [['aroha', 'The communities who hold these sites must lead.', []], ['ines', 'Land rights first.', []]],
};

// ---------------------------------------------------------------------------
// Short reactions that top each idea up. {here} = the commenter's city.
// "plan" ones only go on ideas with a full plan (the solarpunk set).
// ---------------------------------------------------------------------------
const REACTIONS = [
  'This is the kind of thing I joined for.', 'Saving this one.', 'Would love to see this in {here}.',
  'Is anyone already doing this in {here}? Happy to help.', 'Following this closely.', 'Count me in.',
  'Clear, practical and hopeful. Rare combination.', 'Shared this with my neighborhood group.',
  'What is the smallest version of this that could start next month?', 'How can a normal person help with this?',
  'Upvoted. This deserves more eyes.', 'Who else is working on something like this?',
  'I have been thinking about this for years. Glad someone wrote it down.', 'Our city council needs to read this.',
  'Love this. What would the first pilot cost?', 'Bookmarking for our next community meeting.',
  'Sent this to my sister, she works on exactly this.', 'This would change a lot of lives in {here}.',
  'Big yes from {here}.', 'What is the hardest part, honestly?', 'Is there a sign-up list?', 'More of this, please.',
  'Thank you for making it so easy to understand.', 'The idea is simple, which is why it could actually work.',
  'Has this been tried somewhere already? Would love to see results.', 'I can volunteer a few hours a week.',
  'Brought this up at work today. People were interested.', 'This gives me hope.',
  'How do you keep it going after the first funding runs out?', 'Can students get involved?',
  'Please keep posting updates.', 'This one needs a local champion in every city.',
  'Love how it starts small.', 'Who would own it in the end? That part matters.',
  'Simple and smart.', 'This should be standard everywhere.', 'Happy to translate this for people here in {here}.',
  'Our library would host a meeting about this.', 'Would love to see a map of where this is happening.',
  'Is there a group for this yet?', 'I know a few people who should see this.', 'This is the future I want.',
  'The comments here are as good as the idea.', 'What skills are you missing most?',
  'Would a small donation help, or is it time you need?', 'Took me a minute, but I am convinced.',
  'Reading this on the bus and nodding the whole way.', 'Seen this fail once because nobody owned it. Glad ownership is built in.',
  'Let us make it happen in {here}.', 'Signed up to help.', 'This is how you build trust: start local.',
  'One of the best ideas on here.', 'I would pay a little to support this.', 'Could this work in rural areas too?',
  'Exactly the right problem to solve first.', 'Who is the best person to contact?', 'Showing this to my class tomorrow.',
  'Long overdue.', 'Pinning this for our co-op meeting.', 'The world needs more of this energy.',
  'Is there a newsletter for updates?', 'Spot on.', 'Great work, all of you.', 'Talked about this at dinner. Everyone had an opinion.',
  'Bold, but doable.', 'Love the focus on people, not just technology.', 'Let me know if you need a hand in {here}.',
  ['plan', 'The first 90 days are refreshingly concrete.'], ['plan', 'Really like that the plan says how you will know it is working.'],
  ['plan', 'The funding section is the most convincing part for me.'], ['plan', 'Which role is hardest to fill? I might know someone.'],
  ['plan', 'Phase one alone would be worth doing.'], ['plan', 'The AI parts are useful without taking over. Nicely done.'],
  ['plan', 'Would love to see the budget for the first 90 days.'], ['plan', 'The metrics are honest. That matters.'],
  ['plan', 'Applied for one of the roles.'], ['plan', 'Which city is the first pilot?'], ['plan', 'Printed the plan for our neighborhood board.'],
  ['plan', 'Could the first phase start with volunteers only?'], ['plan', 'Really well thought through.'],
  ['plan', 'Phase three is where it gets exciting.'], ['plan', 'The resources list helps a lot. We have some of these.'],
];
const REPLIES = [
  'Agreed.', 'This is the key point.', 'Same thought here.', 'Good question, curious too.', 'Exactly this.',
  'Seconding this.', 'Yes, from {here} as well.', 'This matches what I have seen.', 'Well put.', 'Hard agree.',
  'Thanks for sharing this.', 'Really useful, thank you.', 'Can confirm.', 'This deserves its own thread.',
  'Following this thread.', 'Same experience in {here}.', 'Would love more detail on this.', 'Fair point.',
  'Interesting, had not thought of that.', 'That is a good way to start.', '100%.', 'This is so important.',
  'Glad someone asked.', 'Great answer.', 'That makes sense.', 'Learned something today.',
  'Happy to help with this part.', 'Good to know.', 'This should go in the plan.', 'Thank you!',
  'Fair, but it is worth trying.', 'I had the same worry.', 'Very true.', 'Love this answer.', 'Seen this work in {here} too.',
  'Yes, and it builds trust.', 'Good catch.', 'Bookmarking this reply.', 'Couldn\'t agree more.', 'Exactly right.',
];

// ---------------------------------------------------------------------------
// Build the rows
// ---------------------------------------------------------------------------
const cityOf = Object.fromEntries(NEW_PEOPLE.map(([k, , loc]) => [k, loc.split(',')[0]]));
Object.assign(cityOf, { nova: 'Portland', atlas: 'Berlin', luna: 'New York', sol: 'Phoenix' });
const fill = (text, who) => text.replaceAll('{here}', cityOf[who] || 'my town');

const rows = []; // { id, idea, parent, who, text, minutesAgo }
let maxMinutes = 0;
for (const idea of IDEAS) {
  const ageMin = idea.ageHours * 60;
  const at = (salt, lo, hi) => Math.round(ageMin * (lo + (hi - lo) * unitHash(`${idea.id}:${salt}`)));
  const add = (r) => { rows.push(r); maxMinutes = Math.max(maxMinutes, r.minutesAgo); };
  const top = [];
  (THREADS[idea.ref] || []).forEach(([who, text, replies], t) => {
    const id = uuidFromMd5(`woi-demo-comment-${idea.ref}-${t}`);
    const minutesAgo = at(`t${t}`, 0.35, 0.95);
    add({ id, idea, parent: null, who, text, minutesAgo });
    top.push({ id, minutesAgo });
    replies.forEach(([rw, rt], r) => {
      add({ id: uuidFromMd5(`woi-demo-comment-${idea.ref}-${t}-${r}`), idea, parent: id, who: rw, text: rt,
        minutesAgo: Math.max(1, Math.round(minutesAgo * (0.55 + 0.4 * unitHash(`${id}:r${r}`)))) });
    });
  });

  const handCount = rows.filter((r) => r.idea === idea).length + (idea.existing || 0);
  const want = ideaEngagement({ key: idea.id, votes: idea.votes, category: idea.category }).commentCount;
  const reactions = REACTIONS.filter((x) => typeof x === 'string' || idea.plan).map((x) => (typeof x === 'string' ? x : x[1]));
  const start = Math.floor(unitHash(`${idea.id}:pool`) * 1000);
  const people = KEYS.filter((k) => k !== idea.author);
  const offset = Math.floor(unitHash(`${idea.id}:who`) * people.length);
  let ti = 0; let ri = 0;
  for (let k = 0; k < want - handCount; k++) {
    const who = people[(offset + k * 11) % people.length];
    const isReply = top.length > 0 && k % 4 === 3;
    if (isReply) {
      const parent = top[Math.floor(unitHash(`${idea.id}:p${k}`) * top.length)];
      add({ id: uuidFromMd5(`woi-demo-fill-${idea.ref}-${k}`), idea, parent: parent.id, who,
        text: fill(REPLIES[(start + ri++) % REPLIES.length], who),
        minutesAgo: Math.max(1, Math.round(parent.minutesAgo * (0.1 + 0.85 * unitHash(`${idea.id}:m${k}`)))) });
    } else {
      add({ id: uuidFromMd5(`woi-demo-fill-${idea.ref}-${k}`), idea, parent: null, who,
        text: fill(reactions[(start + ti++) % reactions.length], who), minutesAgo: at(`m${k}`, 0.02, 0.97) });
    }
  }
}

// Within one idea no reaction text may repeat (pool walk is sequential, so it holds while the pool is big enough).
for (const idea of IDEAS) {
  const texts = rows.filter((r) => r.idea === idea).map((r) => r.text);
  if (new Set(texts).size !== texts.length) throw new Error(`A comment repeats on ${idea.ref}; grow REACTIONS or REPLIES`);
}

// ---------------------------------------------------------------------------
// SQL
// ---------------------------------------------------------------------------
const q = (s) => {
  if (s.includes('$woi$')) throw new Error('Text contains the quote tag');
  return `$woi$${s}$woi$`;
};
const peopleSql = NEW_PEOPLE.map(([key, name, loc, job, bio]) =>
  `  ('${PEOPLE[key]}'::uuid, ${q(`${key}.demo@example.com`)}, ${q(name)}, ${q(loc)}, ${q(job)}, ${q(bio)})`).join(',\n');
const commentSql = rows.map((r) =>
  `  ('${r.id}'::uuid, ${r.idea.sql}, ${r.parent ? `'${r.parent}'::uuid` : 'null'}, '${PEOPLE[r.who]}'::uuid, ${q(r.text)}, ${r.minutesAgo})`).join(',\n');
const allPeople = KEYS.map((k) => `'${PEOPLE[k]}'`).join(', ');

const sql = `-- World of Ideas: demo discussions on every demo idea (${rows.length} comments, ${NEW_PEOPLE.length} extra demo people).
-- GENERATED by supabase/seeds/demo_comments.mjs. Edit that file, then run
-- "npm run seed:comments"; do not edit this file by hand.
--
-- Each demo idea gets as many comments as the engagement model gives for its
-- votes (src/utils/mockEngagement.js): hand-written discussion first, then
-- shorter reactions and replies from a mix of demo people.
--
-- Run after seed.sql and seed_solarpunk.sql, and before seed_engagement.sql.
-- Safe to run more than once. Everything here is demo data: the people are
-- is_seed, so remove_seed.sql removes them and all their comments.

-- 1. More demo people, so a thread is not the same four voices.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select '00000000-0000-0000-0000-000000000000', v.id, 'authenticated', 'authenticated', v.email, '', now(),
       '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('display_name', v.name), now() - interval '40 days', now(), '', '', '', ''
from (values
${peopleSql}
) as v(id, email, name, location, job, bio)
on conflict (id) do nothing;

update public.profiles p set is_seed = true, location = v.location, job = v.job, bio = v.bio,
       created_at = least(p.created_at, now() - interval '40 days')
from (values
${peopleSql}
) as v(id, email, name, location, job, bio)
where p.id = v.id;

-- Demo people are adults (age bands live in the private table).
select public.woi_set_age_band(id, '18+')
from public.profiles where id in (${NEW_PEOPLE.map(([k]) => `'${PEOPLE[k]}'`).join(', ')});

-- 2. The comments. Parents come before their replies in this list.
insert into public.idea_comments (id, idea_id, parent_id, user_id, text, author, author_avatar, created_at)
select v.id, v.idea_id, v.parent_id, v.user_id, v.body, p.display_name, p.avatar_url,
       now() - make_interval(mins => v.minutes_ago)
from (values
${commentSql}
) as v(id, idea_id, parent_id, user_id, body, minutes_ago)
join public.ideas i on i.id = v.idea_id and i.is_seed
join public.profiles p on p.id = v.user_id
on conflict (id) do nothing;

-- 3. Upvotes from the demo people: longer, thoughtful comments get more.
insert into public.idea_comment_votes (comment_id, user_id, direction, created_at)
select c.id, p.id, 1, c.created_at + interval '20 minutes'
from public.idea_comments c
join public.profiles a on a.id = c.user_id and a.is_seed
join public.profiles p on p.id in (${allPeople}) and p.id <> c.user_id
where abs(hashtext(c.id::text || p.id::text)) % 100 < case when length(c.text) > 90 then 12 when length(c.text) > 40 then 3 else 1 end
on conflict (user_id, comment_id) do nothing;

update public.idea_comments c
set votes = coalesce((select sum(direction) from public.idea_comment_votes v where v.comment_id = c.id), 0)
where c.user_id in (select id from public.profiles where is_seed);

-- 4. Comment counts match the rows (fixes counts raised before these existed).
update public.ideas i
set comment_count = (select count(*) from public.idea_comments c where c.idea_id = i.id)
where i.is_seed;
`;

const out = join(here, '..', 'seed_comments.sql');
writeFileSync(out, sql);
console.log(`Wrote ${rows.length} comments on ${IDEAS.length} ideas (${NEW_PEOPLE.length} extra demo people) to ${out}`);
