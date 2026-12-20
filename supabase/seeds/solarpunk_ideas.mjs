// Source for supabase/seed_solarpunk.sql: the "solarpunk starter set" of
// world-change ideas. Edit the ideas here, then run
//   npm run seed:solarpunk
// to rebuild the SQL file. Every row is flagged is_seed, so
// supabase/remove_seed.sql removes them along with the rest of the demo data.
//
// Figures in the problem sections are rounded, widely published estimates
// (FAO, WHO/UNICEF, IEA, UNESCO, HUD). They are there to frame each plan,
// so check the latest numbers before quoting them anywhere official.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { FLAGSHIPS } from '../../src/data/library/flagships.js';

// Ideas with a full flagship plan (blueprint, budget, financials) in the Library.
const FLAGSHIP_BY_TITLE = Object.fromEntries(FLAGSHIPS.map((f) => [f.ideaTitle, f.slug]));

const AUTHORS = {
  nova: '5eed0000-0000-4000-8000-000000000001',
  atlas: '5eed0000-0000-4000-8000-000000000002',
  luna: '5eed0000-0000-4000-8000-000000000003',
  sol: '5eed0000-0000-4000-8000-000000000004',
};

const role = (title, desc) => ({ title, desc });

const ideas = [
  {
    author: 'sol', category: 'food', votes: 1284,
    title: 'Zero Hunger Grid',
    tagline: 'End hunger in one region at a time by routing surplus food, growing food forests and paying local farmers, with AI doing the matching.',
    tags: ['hunger', 'food rescue', 'food forests', 'ai'],
    problem: 'The world grows enough calories for everyone, yet roughly 700 million people still go hungry, and about a third of all food is lost or wasted. Hunger is a logistics and income problem far more than a farming problem.',
    phases: [
      'Rescue: a shared app where grocers, farms, restaurants and schools post surplus within minutes; volunteer drivers and e-cargo bikes deliver it to pantries the same day.',
      'Grow: turn vacant lots, school grounds and church land into food forests and market gardens run by paid neighborhood growers.',
      'Own: convert pantries into community grocery co-ops that buy from those growers, so food money stays local.',
    ],
    ai: [
      'Matches each surplus post to the nearest pantry that needs that food and plans the delivery route.',
      'Forecasts demand by neighborhood so growers plant what will actually be eaten.',
      'Reads donation photos to log weight and type automatically, so nobody fills in forms.',
    ],
    first90: [
      'Pick one city and sign up 20 food donors and 5 pantries.',
      'Run the matching app with volunteer drivers and measure pounds rescued per week.',
      'Secure two plots for the first food forests.',
    ],
    metrics: 'Pounds of food rescued, meals served, households reporting food insecurity (surveyed twice a year), and grower income.',
    funding: 'City food-waste diversion budgets, grocery tax deductions for donations, and co-op memberships.',
    roles: [role('Logistics lead', 'Design the same-day pickup and delivery network.'), role('Urban farmer', 'Plan and tend the first food forests.'), role('App developer', 'Build the surplus matching app.'), role('Community organizer', 'Sign up donors, pantries and drivers.')],
    resources: ['vehicles', 'land', 'software', 'funding'],
  },
  {
    author: 'luna', category: 'urban', votes: 1197, city: 'Houston, TX', lat: 29.7604, lng: -95.3698,
    title: 'House Everyone: Housing First at City Scale',
    tagline: 'Give every unhoused person a key first and support second, built fast with factory-made modular homes on public land.',
    tags: ['housing', 'homelessness', 'modular', 'housing first'],
    problem: 'On one night in January 2024 the US counted about 770,000 people without a home, the highest ever recorded. Shelters and sweeps cost cities a fortune and rarely end anyone\'s homelessness.',
    phases: [
      'Key first: move people straight into permanent apartments with no sobriety or job preconditions, then wrap services around them. Houston used this model to cut homelessness by more than half.',
      'Build fast: factory-built modular units on surplus public land, parking lots and dead malls, installed in months, not years.',
      'Keep it permanent: place the land in a community land trust so the homes stay affordable forever.',
    ],
    ai: [
      'Keeps one shared list of everyone who needs housing across all agencies, so nobody has to tell their story ten times.',
      'Scans public land records to find buildable sites and estimates the cost of each.',
      'Flags tenants who may be at risk of losing their home early, so caseworkers can step in.',
    ],
    first90: [
      'Map every publicly owned parcel in the city that could hold 20 or more homes.',
      'Line up one modular builder and one supportive housing operator.',
      'House the first 50 people from the shared list.',
    ],
    metrics: 'People housed, share still housed after 12 months (the goal is above 85%), and emergency room and jail costs avoided.',
    funding: 'Federal housing vouchers, Medicaid for services, and the shelter, ER and jail money the city saves.',
    roles: [role('Housing policy lead', 'Bring city agencies onto one plan.'), role('Modular architect', 'Design units that ship and stack quickly.'), role('Caseworker', 'Support tenants after move-in.'), role('Data engineer', 'Build the shared by-name list.')],
    resources: ['land', 'factory', 'permits', 'funding'],
  },
  {
    author: 'atlas', category: 'sustainability', votes: 1043,
    title: 'Clean Water Commons',
    tagline: 'Solar-powered water kiosks owned by the villages they serve, with sensors that flag a broken pump before people go thirsty.',
    tags: ['water', 'solar', 'sensors', 'global health'],
    problem: 'About 2 billion people still lack safely managed drinking water. A large share of rural water pumps in sub-Saharan Africa are broken at any time, because nobody knows they failed and there is no money to fix them.',
    phases: [
      'Install solar pumps and filtration kiosks that sell clean water for a few cents a jerrycan.',
      'Hand ownership to a village water committee that keeps the revenue and pays a trained local mechanic.',
      'Network the kiosks so spare parts, training and repairs are shared across a whole district.',
    ],
    ai: [
      'Reads flow and pressure sensors and predicts pump failures days ahead.',
      'Watches water quality readings and alerts the committee the moment contamination appears.',
      'Translates repair guides into local languages with voice instructions.',
    ],
    first90: [
      'Partner with one district and an NGO already working there.',
      'Retrofit 10 existing broken pumps with solar and sensors.',
      'Train and pay 5 local mechanics.',
    ],
    metrics: 'Days of uptime per kiosk, liters delivered, waterborne illness cases at local clinics, and kiosk revenue.',
    funding: 'Water sales cover operations; donors and climate funds cover the first installation.',
    roles: [role('Water engineer', 'Size pumps and filters for each site.'), role('Hardware hacker', 'Build low-cost sensor kits.'), role('Translator', 'Make guides work in local languages.'), role('Field coordinator', 'Work with village committees.')],
    resources: ['solar', 'sensors', 'tools', 'funding'],
  },
  {
    author: 'nova', category: 'energy', votes: 986, city: 'San Juan, PR', lat: 18.4655, lng: -66.1057,
    title: 'Solar Commons: Neighborhood-Owned Microgrids',
    tagline: 'Every block its own power plant: rooftop solar and shared batteries owned by the residents, which keep the lights on when the main grid fails.',
    tags: ['solar', 'microgrid', 'energy democracy', 'resilience'],
    problem: 'Power outages are getting longer as storms and heat waves get worse, and households pay utility bills that send money out of the neighborhood. Around 685 million people worldwide still have no electricity at all.',
    phases: [
      'Form an energy co-op on one block and put solar on every suitable roof, financed by the co-op.',
      'Add a shared battery at a school or clinic that becomes the block\'s resilience hub during outages.',
      'Link neighboring co-ops into a microgrid that trades power peer-to-peer and sells extra to the utility.',
    ],
    ai: [
      'Decides minute by minute when to charge, store or sell power to cut everyone\'s bills.',
      'Keeps medical devices and fridges powered first during an outage.',
      'Estimates each roof\'s output from satellite images, so sign-up takes five minutes.',
    ],
    first90: [
      'Sign up 30 households and one anchor building.',
      'Get a solar installer quote and a community lender.',
      'Install the first 10 roofs and the resilience hub battery.',
    ],
    metrics: 'Kilowatt-hours generated, bill savings per household, and hours of power kept on during outages.',
    funding: 'Co-op member shares, federal clean energy tax credits, and green bank loans repaid from bill savings.',
    roles: [role('Electrical engineer', 'Design the microgrid and battery hub.'), role('Co-op organizer', 'Set up member ownership and governance.'), role('Finance lead', 'Structure the loans and tax credits.'), role('Developer', 'Build the energy-sharing dashboard.')],
    resources: ['solar', 'electronics', 'permits', 'funding'],
  },
  {
    author: 'atlas', category: 'ai', votes: 954,
    title: 'Public AI: An Open Utility for Every Community',
    tagline: 'Treat AI like water and roads: open models, public computing power and community data trusts, run for people instead of ad revenue.',
    tags: ['ai', 'public goods', 'open source', 'governance'],
    problem: 'The most powerful AI is controlled by a handful of companies. Schools, clinics, small towns and nonprofits pay retail prices for tools built for someone else\'s goals, and their data trains models they never share in.',
    phases: [
      'Pool public computing power from universities and city data centers into a shared service any public body can use for free.',
      'Run open models tuned for public work: permits, benefits, translation, tutoring and research.',
      'Create community data trusts where residents decide together what their data may be used for, and share any revenue.',
    ],
    ai: [
      'This idea is the AI: it is the foundation the other ideas in this set run on.',
      'Every model is open, audited for bias and documented in plain language.',
      'A citizens\' board can switch off any use the community rejects.',
    ],
    first90: [
      'Bring together 3 universities and a city government to share computing time.',
      'Launch one public assistant that helps residents apply for benefits in their own language.',
      'Draft the data trust charter with residents.',
    ],
    metrics: 'Public services using it, hours of staff time saved, applications completed, and residents\' trust scores in surveys.',
    funding: 'Public research budgets, philanthropy, and the license fees cities already pay for closed tools.',
    roles: [role('AI specialist', 'Fine-tune and evaluate the open models.'), role('Policy maker', 'Write the governance and data trust rules.'), role('Infrastructure engineer', 'Run the shared computing pool.'), role('Ethicist', 'Run bias and safety audits.')],
    resources: ['cloud', 'server', 'software', 'funding'],
  },
  {
    author: 'sol', category: 'education', votes: 912,
    title: 'The Free Learning Commons',
    tagline: 'A free AI tutor and a real human mentor for every child on Earth, offline-first and built on an open curriculum.',
    tags: ['education', 'ai tutor', 'mentorship', 'open curriculum'],
    problem: 'About 250 million children are out of school, and many more are in school without learning to read well. Good tutoring works better than almost anything else in education, but it has always been a luxury.',
    phases: [
      'Bundle an open curriculum and a small AI tutor onto cheap solar tablets that work with no internet.',
      'Pair every group of 10 learners with a trained local mentor, paid a fair wage, who guides the human side of learning.',
      'Let learners earn open, portable credentials that employers and schools recognize.',
    ],
    ai: [
      'Explains each idea at the learner\'s own level and in their home language.',
      'Spots when a child is stuck or disengaged and tells the mentor.',
      'Never collects data beyond what the family agrees to; everything runs on the device.',
    ],
    first90: [
      'Choose one region and adapt the curriculum to its language.',
      'Deploy 200 tablets and train 20 mentors.',
      'Measure reading levels before and after one term.',
    ],
    metrics: 'Reading and math gains per term, attendance, and mentor retention.',
    funding: 'Education ministries, development banks and a sponsor-a-learner program.',
    roles: [role('Educator', 'Adapt the curriculum and train mentors.'), role('AI specialist', 'Shrink the tutor to run on low-cost devices.'), role('Translator', 'Localize lessons.'), role('Hardware engineer', 'Pick rugged solar tablets.')],
    resources: ['electronics', 'solar', 'software', 'funding'],
  },
  {
    author: 'luna', category: 'health', votes: 879,
    title: 'Health in Every Village',
    tagline: 'Paid community health workers with AI triage in their pocket, bringing a clinic\'s first visit to every doorstep.',
    tags: ['healthcare', 'community health workers', 'ai triage'],
    problem: 'Half the world still lacks full coverage of essential health services. Most deaths from treatable illness happen far from a doctor, in places where a trained neighbor could have caught the problem early.',
    phases: [
      'Recruit, train and pay community health workers, one for every few hundred households.',
      'Equip them with a phone app for triage, plus test kits for malaria, blood pressure, diabetes and pregnancy.',
      'Connect them to nurses and doctors by video for the cases that need it, with transport for emergencies.',
    ],
    ai: [
      'Guides the health worker through a symptom checklist and flags danger signs.',
      'Reads rapid test results from a photo.',
      'Spots outbreaks early by noticing clusters of similar symptoms.',
    ],
    first90: [
      'Partner with a health ministry district and train 30 workers.',
      'Set up the referral link to the nearest clinic.',
      'Track every visit in the app from day one.',
    ],
    metrics: 'Households visited, conditions caught early, referrals completed, and child and maternal health outcomes.',
    funding: 'Health ministries, global health funds, and insurance schemes that pay per visit.',
    roles: [role('Nurse trainer', 'Train and supervise health workers.'), role('Mobile developer', 'Build the offline triage app.'), role('Epidemiologist', 'Design outbreak detection.'), role('Program manager', 'Run payroll and supply chains.')],
    resources: ['electronics', 'lab', 'vehicles', 'funding'],
  },
  {
    author: 'nova', category: 'ecology', votes: 845,
    title: 'Trillion Trees, Counted Honestly',
    tagline: 'Pay local people to restore forests, then use satellites and AI to prove each tree is still alive years later.',
    tags: ['reforestation', 'satellites', 'carbon', 'biodiversity'],
    problem: 'Many tree-planting pledges plant fast and walk away, and a large share of saplings die. Carbon credits for trees that no longer exist have damaged trust in climate finance.',
    phases: [
      'Fund local communities to regrow native forest, paying per tree that survives, not per tree planted.',
      'Mix native species for biodiversity rather than single-species plantations.',
      'Publish every plot\'s satellite record openly, so anyone can check the claims.',
    ],
    ai: [
      'Counts living trees and measures canopy growth from satellite and drone images.',
      'Spots illegal logging or fire within days.',
      'Recommends the native species most likely to thrive on each plot as the climate shifts.',
    ],
    first90: [
      'Partner with 3 communities that already restore land.',
      'Map their plots and set the baseline from satellite images.',
      'Make the first survival-based payments.',
    ],
    metrics: 'Hectares restored, survival rate after 3 years, species diversity and income paid to communities.',
    funding: 'Verified carbon and biodiversity credits, corporate climate budgets, and public land restoration funds.',
    roles: [role('Ecologist', 'Choose species and restoration methods.'), role('Remote sensing analyst', 'Build the satellite counting model.'), role('Community liaison', 'Work with landholders.'), role('Drone pilot', 'Fly ground-truth surveys.')],
    resources: ['drones', 'land', 'cloud', 'funding'],
  },
  {
    author: 'sol', category: 'food', votes: 812,
    title: 'Regenerative Farm Transition Fund',
    tagline: 'Pay farmers through the risky three years of switching to soil-building farming, with AI agronomy advice and guaranteed buyers.',
    tags: ['regenerative agriculture', 'soil', 'farmers', 'carbon'],
    problem: 'Healthy soil stores carbon, holds water and grows nutritious food, but farmers who switch from conventional methods often lose money for the first few years. Most cannot take that risk alone.',
    phases: [
      'Offer income guarantees during the transition years, repaid only if yields recover.',
      'Provide cover crop seed, no-till equipment sharing and peer mentoring from farmers who already switched.',
      'Line up schools, hospitals and grocers to buy the harvest at a fair premium.',
    ],
    ai: [
      'Gives field-by-field advice on cover crops, grazing and planting dates.',
      'Estimates soil carbon from satellite data and a few cheap soil tests.',
      'Matches farms with nearby buyers and shared equipment.',
    ],
    first90: [
      'Enroll 25 farms in one county.',
      'Take baseline soil samples on every field.',
      'Sign purchase agreements with 3 institutional buyers.',
    ],
    metrics: 'Soil organic matter, water infiltration, yields, farm income and fertilizer use.',
    funding: 'Conservation programs, food companies\' supply-chain climate goals, and revolving loans.',
    roles: [role('Agronomist', 'Advise farms on the transition.'), role('Data scientist', 'Build soil carbon estimates.'), role('Finance lead', 'Design the income guarantee.'), role('Buyer liaison', 'Sign institutional buyers.')],
    resources: ['land', 'tools', 'sensors', 'funding'],
  },
  {
    author: 'atlas', category: 'community', votes: 788, city: 'Portland, OR', lat: 45.5152, lng: -122.6784,
    title: 'Library of Things and Repair Cafés on Every Block',
    tagline: 'Borrow a drill instead of buying one, and fix your toaster with a neighbor\'s help: less waste, more community.',
    tags: ['repair', 'sharing economy', 'circular economy', 'right to repair'],
    problem: 'The average household drill is used for minutes in its lifetime. Broken electronics go straight to landfill because repair is hard to find, and the world throws away tens of millions of tonnes of e-waste every year.',
    phases: [
      'Open a lending library of tools, kitchen gear, camping kit and kids\' things in libraries and community centers.',
      'Host monthly repair cafés where volunteer fixers teach people to repair their own stuff.',
      'Publish an open repair guide database and push for right-to-repair laws with the evidence collected.',
    ],
    ai: [
      'Diagnoses common faults from a photo or a description and suggests the fix.',
      'Predicts which items to stock based on what people search for.',
      'Turns repair café notes into searchable guides automatically.',
    ],
    first90: [
      'Open one lending library with 300 donated items.',
      'Run 3 repair cafés and log every repair.',
      'Recruit 15 regular volunteer fixers.',
    ],
    metrics: 'Items borrowed, kilograms of waste avoided, repairs completed and money saved by members.',
    funding: 'Library budgets, small memberships, and municipal waste reduction grants.',
    roles: [role('Repair expert', 'Lead repair cafés and teach.'), role('Librarian', 'Run lending and inventory.'), role('Developer', 'Build the borrowing app.'), role('Community manager', 'Recruit volunteers.')],
    resources: ['tools', 'office', 'software', '3dprint'],
  },
  {
    author: 'luna', category: 'policy', votes: 764,
    title: 'People\'s Budget: Participatory Budgeting Everywhere',
    tagline: 'Let residents decide directly how part of the city budget is spent, with AI making every proposal easy to understand.',
    tags: ['participatory budgeting', 'democracy', 'civic tech'],
    problem: 'Most people feel they have no say in how public money is spent. Turnout in local elections is often low, and budget documents are hundreds of pages nobody reads.',
    phases: [
      'Set aside a share of the city capital budget, starting with 1 to 5 percent, for residents to allocate.',
      'Residents submit ideas, volunteer delegates turn them into costed proposals, and everyone over 14 votes.',
      'Track every funded project publicly until it is built.',
    ],
    ai: [
      'Summarizes every proposal in plain language and in every local language.',
      'Groups similar ideas so they combine instead of competing.',
      'Estimates costs from past city contracts so proposals are realistic.',
    ],
    first90: [
      'Win a council vote to pilot it in one district.',
      'Run idea-collection events in schools, markets and online.',
      'Hold the first vote.',
    ],
    metrics: 'Number of participants (especially young and low-income residents), projects built, and trust in local government.',
    funding: 'Funded from the existing budget; the platform itself is open source.',
    roles: [role('Civic organizer', 'Run assemblies and outreach.'), role('Developer', 'Build the voting platform.'), role('Policy maker', 'Write the rules with the council.'), role('Translator', 'Reach every language group.')],
    resources: ['software', 'office', 'wifi'],
  },
  {
    author: 'luna', category: 'civil_rights', votes: 741,
    title: 'Citizens\' Assemblies for the Big Decisions',
    tagline: 'Randomly selected residents, paid for their time, study a hard question together and recommend what to do.',
    tags: ['deliberative democracy', 'citizens assembly', 'climate policy'],
    problem: 'Polarization makes it hard for elected officials to act on long-term issues like climate. Assemblies in Ireland and France showed ordinary people can reach thoughtful agreement when they have time, information and fair process.',
    phases: [
      'Select 100 residents by lottery, balanced for age, income, place and views.',
      'Pay them to meet over several weekends, hear from experts on all sides and deliberate in small groups.',
      'Require the government to respond publicly to every recommendation within six months.',
    ],
    ai: [
      'Prepares neutral briefing packs and answers members\' factual questions with sources.',
      'Summarizes small-group discussions so every voice is captured.',
      'Shows the public what the assembly decided and why, in short explainers.',
    ],
    first90: [
      'Agree the question and the government\'s commitment to respond.',
      'Run the lottery and recruit facilitators.',
      'Hold the first weekend.',
    ],
    metrics: 'Recommendations adopted, member diversity, and public awareness and trust in the process.',
    funding: 'Government civic budgets and democracy foundations.',
    roles: [role('Facilitator', 'Guide small-group deliberation.'), role('Researcher', 'Prepare balanced evidence.'), role('Policy maker', 'Secure the government commitment.'), role('Videographer', 'Tell the story to the public.')],
    resources: ['office', 'software', 'funding'],
  },
  {
    author: 'atlas', category: 'business', votes: 718,
    title: 'FairTrace: See Who Made Everything You Buy',
    tagline: 'Scan any product and see the farms, factories and wages behind it, verified by the workers themselves.',
    tags: ['supply chain', 'fair trade', 'transparency', 'labor rights'],
    problem: 'Supply chains hide forced labor, poverty wages and deforestation. Labels are easy to fake and audits are announced in advance.',
    phases: [
      'Brands publish their full supplier list to an open registry.',
      'Workers confirm conditions anonymously by phone, in their own language, so the evidence comes from them.',
      'Shoppers scan a barcode and see a simple score; retailers can filter out the worst offenders.',
    ],
    ai: [
      'Links shipping records, supplier lists and satellite images to trace products to their source.',
      'Detects deforestation around supplier farms.',
      'Spots patterns in worker reports that point to abuse, while keeping every worker anonymous.',
    ],
    first90: [
      'Start with one product category, such as coffee or cotton.',
      'Sign 10 brands willing to publish suppliers.',
      'Launch worker voice surveys in 3 supplier factories.',
    ],
    metrics: 'Brands participating, workers reached, issues fixed, and wage gains.',
    funding: 'Brand membership fees and ethical investors.',
    roles: [role('Supply chain analyst', 'Map suppliers.'), role('Labor rights advocate', 'Design safe worker reporting.'), role('Data scientist', 'Link the records.'), role('Designer', 'Make the scan experience simple.')],
    resources: ['software', 'cloud', 'funding'],
  },
  {
    author: 'nova', category: 'economics', votes: 695,
    title: 'Silver Tsunami Co-op Conversions',
    tagline: 'As millions of business owners retire, help their employees buy the business and own it together.',
    tags: ['worker cooperatives', 'employee ownership', 'wealth building'],
    problem: 'Baby boomers own millions of small businesses, and many have no one to sell to. Those businesses are often closed or bought by private equity, and the jobs and wealth leave town.',
    phases: [
      'Find retiring owners early through accountants and business associations.',
      'Provide a conversion fund that lends employees the money to buy the business over time.',
      'Train the new worker-owners in co-op management and keep advising them for three years.',
    ],
    ai: [
      'Values the business and models how the purchase can be paid from profits.',
      'Drafts the legal documents for co-op conversion, reviewed by a lawyer.',
      'Benchmarks the co-op against similar businesses to spot problems early.',
    ],
    first90: [
      'Identify 20 owners near retirement in one region.',
      'Raise the first conversion fund.',
      'Complete the first conversion.',
    ],
    metrics: 'Businesses converted, jobs kept, worker-owner wealth gained, and 5-year survival rate.',
    funding: 'Community development finance, impact investors, and state employee ownership programs.',
    roles: [role('Business advisor', 'Guide owners and workers.'), role('Lawyer', 'Handle conversion legal work.'), role('Finance lead', 'Run the conversion fund.'), role('Trainer', 'Teach co-op governance.')],
    resources: ['funding', 'software', 'office'],
  },
  {
    author: 'luna', category: 'economics', votes: 672,
    title: 'Community Land Trusts at Scale',
    tagline: 'Take land off the speculative market for good, so homes, shops and gardens stay affordable for generations.',
    tags: ['land trust', 'affordable housing', 'anti-displacement'],
    problem: 'Rising land prices push long-time residents and small businesses out of the neighborhoods they built. Affordable housing built with subsidies often converts to market rate after 15 to 30 years.',
    phases: [
      'A resident-governed nonprofit buys land and holds it forever.',
      'Families buy the home on it at a lower price and agree to resell at a capped price, so it stays affordable for the next family.',
      'Expand to commercial space for local businesses and community gardens.',
    ],
    ai: [
      'Spots properties about to come on the market in neighborhoods at risk of displacement.',
      'Models resale formulas that balance family wealth-building with long-term affordability.',
      'Automates the paperwork of stewardship so a small staff can manage hundreds of homes.',
    ],
    first90: [
      'Form the trust board with one third residents, one third trust homeowners and one third public members.',
      'Acquire the first 5 properties.',
      'Sell the first trust home.',
    ],
    metrics: 'Homes in trust, price compared with the market, foreclosure rate and residents kept in place.',
    funding: 'City affordable housing funds, land donations and philanthropic capital.',
    roles: [role('Real estate lawyer', 'Write ground leases.'), role('Community organizer', 'Build the resident board.'), role('Finance lead', 'Structure purchases.'), role('Urban planner', 'Pick target neighborhoods.')],
    resources: ['land', 'funding', 'permits'],
  },
  {
    author: 'nova', category: 'urban', votes: 649, city: 'Paris, France', lat: 48.8566, lng: 2.3522,
    title: 'The 15-Minute Neighborhood Kit',
    tagline: 'A playbook any neighborhood can follow so daily needs are a short walk or bike ride away.',
    tags: ['15-minute city', 'walkability', 'car-free streets', 'urban design'],
    problem: 'Car-dependent design makes people spend hours in traffic, breathe dirty air and pay heavily for transport. Children and elderly people lose independence when nothing is in walking distance.',
    phases: [
      'Map what each neighborhood is missing within 15 minutes on foot: groceries, clinic, school, park, transit.',
      'Pilot quick, cheap changes: school streets closed to cars at drop-off, parklets, protected bike lanes made with planters.',
      'Change zoning so corner shops, clinics and homes can mix again.',
    ],
    ai: [
      'Scores every address for access to daily needs and shows the gaps on a map.',
      'Simulates traffic, safety and air quality before a street changes.',
      'Counts walkers and cyclists from camera data without storing any faces.',
    ],
    first90: [
      'Score the whole city and publish the map.',
      'Run 3 temporary street pilots chosen with residents.',
      'Measure traffic, safety and business revenue before and after.',
    ],
    metrics: 'Share of residents with daily needs in 15 minutes, car trips, injuries, and local shop revenue.',
    funding: 'Transportation safety budgets and health grants.',
    roles: [role('Urban planner', 'Design the pilots.'), role('Data scientist', 'Build the access map.'), role('Community organizer', 'Co-design with residents.'), role('Designer', 'Make pilots beautiful.')],
    resources: ['permits', 'materials', 'sensors'],
  },
  {
    author: 'atlas', category: 'infrastructure', votes: 626, city: 'Amsterdam, Netherlands', lat: 52.3676, lng: 4.9041,
    title: 'E-Cargo Bike Commons',
    tagline: 'Shared electric cargo bikes for families and small businesses, replacing millions of short car and van trips.',
    tags: ['e-bikes', 'cargo bikes', 'last mile', 'clean transport'],
    problem: 'Around half of car trips in many cities are under 5 miles, and delivery vans clog streets. Cargo bikes can carry kids and shopping, but they are expensive to buy.',
    phases: [
      'Place shared cargo bikes at libraries, schools and shops, booked by app.',
      'Offer local businesses a subscription for delivery bikes and secure parking.',
      'Build micro-hubs where vans drop parcels and bikes do the final mile.',
    ],
    ai: [
      'Predicts demand to position bikes where they will be needed.',
      'Plans the most efficient delivery routes for business riders.',
      'Flags maintenance needs from ride data.',
    ],
    first90: [
      'Launch 20 shared bikes at 5 locations.',
      'Sign 10 local businesses to the delivery subscription.',
      'Open one micro-hub.',
    ],
    metrics: 'Trips taken, car and van miles replaced, emissions avoided and rider safety.',
    funding: 'Memberships, business subscriptions and city clean air funds.',
    roles: [role('Operations lead', 'Run the fleet.'), role('Bike mechanic', 'Keep bikes rolling.'), role('Developer', 'Build the booking app.'), role('Partnerships lead', 'Sign businesses.')],
    resources: ['vehicles', 'electronics', 'land', 'software'],
  },
  {
    author: 'sol', category: 'biotech', votes: 604,
    title: 'Open Insulin and Open Medicine',
    tagline: 'Open-source recipes and community labs to make essential medicines at cost, starting with insulin.',
    tags: ['open source', 'insulin', 'medicine access', 'biotech'],
    problem: 'Insulin costs a few dollars to make, yet many people with diabetes ration it because of price. Essential generic medicines are still out of reach in much of the world.',
    phases: [
      'Publish open protocols for producing insulin and other essential biologics, developed with existing open insulin projects.',
      'Partner with regional public or nonprofit manufacturers to make them at cost, under proper regulation.',
      'Extend to other essential medicines on the WHO list.',
    ],
    ai: [
      'Helps optimize production processes to raise yield and cut cost.',
      'Drafts regulatory filings and keeps quality records audit-ready.',
      'Forecasts regional demand so supply never runs short.',
    ],
    first90: [
      'Bring together open insulin researchers and a nonprofit manufacturer.',
      'Publish the full production protocol openly.',
      'Start the regulatory pathway in one country.',
    ],
    metrics: 'Cost per vial, people supplied, and regulatory approvals achieved.',
    funding: 'Philanthropy, public health budgets and sales at cost.',
    roles: [role('Bioprocess engineer', 'Scale production.'), role('Regulatory expert', 'Navigate approvals.'), role('Researcher', 'Improve protocols.'), role('Lawyer', 'Handle licensing and patents.')],
    resources: ['lab', 'bio', 'factory', 'funding'],
  },
  {
    author: 'luna', category: 'wellness', votes: 583,
    title: 'Mental Health Peer Circles',
    tagline: 'Trained neighbors leading free support circles, with a clear path to professional care when it is needed.',
    tags: ['mental health', 'peer support', 'loneliness'],
    problem: 'Most people with depression or anxiety never get treatment, and there are far too few therapists. Loneliness harms health on the scale of smoking.',
    phases: [
      'Train volunteers in proven lay counseling methods, like the Friendship Bench model from Zimbabwe.',
      'Run weekly circles in libraries, barbershops, places of worship and online.',
      'Link circles to clinics so anyone at risk gets professional help the same week.',
    ],
    ai: [
      'Gives facilitators practice conversations and feedback during training.',
      'Helps people find a circle that fits their language, schedule and needs.',
      'Never replaces humans: no AI therapy, only support for the people doing it.',
    ],
    first90: [
      'Train 20 peer facilitators with a licensed supervisor.',
      'Start 10 circles.',
      'Set up the referral link to a local clinic.',
    ],
    metrics: 'People reached, standard depression and anxiety scores over time, and referrals completed.',
    funding: 'Public health grants, employers and insurers.',
    roles: [role('Psychologist', 'Supervise and train facilitators.'), role('Community organizer', 'Find host spaces.'), role('Developer', 'Build the circle finder.'), role('Peer facilitator', 'Lead circles.')],
    resources: ['office', 'software', 'funding'],
  },
  {
    author: 'nova', category: 'economics', votes: 561,
    title: 'The AI Dividend',
    tagline: 'As AI makes the economy more productive, share part of the gains with everyone as a monthly payment.',
    tags: ['basic income', 'ai', 'automation', 'economic justice'],
    problem: 'AI may raise productivity sharply while displacing many jobs. If the gains go only to owners of the technology, inequality will grow and public support for AI will collapse.',
    phases: [
      'Run local guaranteed income pilots, building on the many city pilots that already show positive results.',
      'Propose a small levy on large AI and data businesses, paid into a public fund, like Alaska\'s oil dividend.',
      'Pay every resident an equal monthly dividend from the fund\'s returns.',
    ],
    ai: [
      'Models the economic effects of different fund sizes and payment levels.',
      'Tracks pilot outcomes in real time for researchers and the public.',
      'Sends payments with no paperwork using existing tax records.',
    ],
    first90: [
      'Partner with a city running or planning a guaranteed income pilot.',
      'Publish an open economic model of an AI dividend.',
      'Draft model legislation.',
    ],
    metrics: 'Household stability, employment, health and education outcomes in pilots.',
    funding: 'Philanthropy for pilots; the levy for the permanent fund.',
    roles: [role('Economist', 'Build the model.'), role('Policy maker', 'Draft legislation.'), role('Researcher', 'Evaluate pilots.'), role('Writer', 'Explain it to the public.')],
    resources: ['funding', 'software', 'cloud'],
  },
  {
    author: 'atlas', category: 'global', votes: 540,
    title: 'Early Warnings for All',
    tagline: 'Every person on Earth warned of floods, storms and heat waves in time to act, in their own language.',
    tags: ['disaster', 'early warning', 'climate adaptation', 'ai forecasting'],
    problem: 'Countries with good early warning systems lose far fewer people to disasters, yet about half of countries still lack full coverage. A warning that arrives late, or in the wrong language, saves no one.',
    phases: [
      'Combine open AI weather and flood forecasts with national weather services.',
      'Send warnings by SMS, radio, sirens and community volunteers, not only smartphones.',
      'Train each community in what to do: where to go, what to bring, who checks on whom.',
    ],
    ai: [
      'Produces fast, local forecasts of floods and extreme heat days ahead.',
      'Translates warnings into every local language with simple actions.',
      'Learns from each event to improve the next warning.',
    ],
    first90: [
      'Partner with one national weather service in a flood-prone country.',
      'Run a pilot in 3 river communities.',
      'Test the full chain with a drill.',
    ],
    metrics: 'People covered, minutes from forecast to warning, and lives and assets protected.',
    funding: 'Climate adaptation funds and development banks.',
    roles: [role('Meteorologist', 'Validate forecasts.'), role('Telecom engineer', 'Build alert channels.'), role('Community trainer', 'Run drills.'), role('Translator', 'Localize warnings.')],
    resources: ['cloud', 'sensors', 'wifi', 'funding'],
  },
  {
    author: 'sol', category: 'food', votes: 519,
    title: 'Seed Libraries for a Changing Climate',
    tagline: 'Free community seed banks that collect, share and breed local crops for heat, drought and flood.',
    tags: ['seeds', 'biodiversity', 'climate resilience', 'gardening'],
    problem: 'Most of the crop diversity farmers once grew has been lost, and a few corporations control most commercial seed. Climate change needs crops adapted to local conditions, fast.',
    phases: [
      'Open seed libraries in public libraries where anyone can borrow seeds and return some from their harvest.',
      'Run participatory breeding with local farmers and gardeners to select varieties that handle new weather.',
      'Back up every variety in regional seed vaults.',
    ],
    ai: [
      'Matches varieties to each garden\'s soil and projected climate.',
      'Tracks how each variety performed across hundreds of gardens.',
      'Helps breeders spot promising crosses sooner.',
    ],
    first90: [
      'Open 5 seed libraries.',
      'Collect 100 local varieties.',
      'Recruit 50 growers for the first breeding trial.',
    ],
    metrics: 'Varieties kept alive, seeds shared, and yields under stress.',
    funding: 'Library budgets, agricultural extension and conservation grants.',
    roles: [role('Plant breeder', 'Lead trials.'), role('Librarian', 'Run the seed catalog.'), role('Gardener', 'Grow and return seed.'), role('Data scientist', 'Analyze performance.')],
    resources: ['land', 'lab', 'software'],
  },
  {
    author: 'nova', category: 'education', votes: 498,
    title: 'Solarpunk Schools',
    tagline: 'Every school a living lab: solar roof, food garden, rainwater, and a curriculum built around fixing the local area.',
    tags: ['schools', 'green buildings', 'project-based learning', 'solarpunk'],
    problem: 'Many schools are old, hot and energy-hungry, and students rarely see how their learning connects to the real problems around them.',
    phases: [
      'Retrofit schools with solar, efficient cooling, rain gardens and food gardens.',
      'Teach through projects: students measure the school\'s energy, run the garden and design neighborhood fixes.',
      'Open the school as a community resilience hub in heat waves and outages.',
    ],
    ai: [
      'Gives students live dashboards of the building\'s energy, water and air.',
      'Helps teachers design projects that meet curriculum standards.',
      'Supports students with research and data analysis as they work.',
    ],
    first90: [
      'Choose 3 pilot schools with willing principals.',
      'Run energy audits with students.',
      'Plant the first gardens.',
    ],
    metrics: 'Energy saved, student engagement and attendance, and community use of the hub.',
    funding: 'School infrastructure funds, clean energy credits and energy bill savings.',
    roles: [role('Teacher', 'Design projects.'), role('Energy engineer', 'Plan retrofits.'), role('Gardener', 'Start school gardens.'), role('Developer', 'Build dashboards.')],
    resources: ['solar', 'sensors', 'land', 'funding'],
  },
  {
    author: 'atlas', category: 'urban', votes: 476, city: 'Phoenix, AZ', lat: 33.4484, lng: -112.074,
    title: 'Cool Cities: Shade, Green Roofs and Cool Streets',
    tagline: 'Cut summer street temperatures by planting shade and painting cool, starting in the hottest and poorest blocks.',
    tags: ['urban heat', 'trees', 'green roofs', 'climate adaptation'],
    problem: 'Heat kills more people than any other weather disaster in many countries. Low-income neighborhoods are often much hotter than leafy wealthy ones because they have fewer trees.',
    phases: [
      'Map street temperature block by block and start where heat and poverty overlap.',
      'Plant street trees, add shade structures at bus stops and coat roofs and roads with cool materials.',
      'Hire local residents as paid tree stewards to water and protect new trees.',
    ],
    ai: [
      'Builds heat maps from satellite and street sensor data.',
      'Picks the planting spots that cool the most people per dollar.',
      'Reminds stewards which trees need water during dry spells.',
    ],
    first90: [
      'Publish the heat map.',
      'Plant 500 trees and shade 20 bus stops in the hottest district.',
      'Hire 15 tree stewards.',
    ],
    metrics: 'Surface and air temperature drop, tree survival, and heat-related ER visits.',
    funding: 'Urban forestry grants, health budgets and stormwater funds.',
    roles: [role('Arborist', 'Choose and plant trees.'), role('Data scientist', 'Build heat maps.'), role('Community organizer', 'Hire stewards.'), role('Urban planner', 'Plan shade structures.')],
    resources: ['land', 'sensors', 'materials', 'funding'],
  },
  {
    author: 'sol', category: 'ecology', votes: 455, city: 'Sacramento, CA', lat: 38.5816, lng: -121.4944,
    title: 'Good Fire: Indigenous-Led Wildfire Prevention',
    tagline: 'Bring back cultural burning and prescribed fire, led by Indigenous fire keepers, to prevent catastrophic wildfires.',
    tags: ['wildfire', 'indigenous knowledge', 'prescribed burns', 'forests'],
    problem: 'A century of putting out every fire has left forests overgrown and ready to explode. Indigenous peoples managed these lands with careful, low-intensity fire for thousands of years.',
    phases: [
      'Fund tribal fire crews and cultural burn programs, with tribes leading.',
      'Train local residents as burn crew members, creating rural jobs.',
      'Change rules and insurance so prescribed burning is easier to do safely.',
    ],
    ai: [
      'Finds safe burn windows from weather, fuel moisture and air quality forecasts.',
      'Maps fuel build-up from satellite and lidar data.',
      'Models how burns reduce the risk to nearby towns.',
    ],
    first90: [
      'Partner with tribal fire practitioners in one region.',
      'Plan the first burn season and train 20 crew members.',
      'Complete the first burns safely.',
    ],
    metrics: 'Acres treated, wildfire severity in treated areas, jobs created and cultural practices restored.',
    funding: 'Wildfire prevention budgets, utilities and insurers.',
    roles: [role('Fire practitioner', 'Lead burns.'), role('Ecologist', 'Monitor recovery.'), role('Data scientist', 'Build burn window forecasts.'), role('Policy maker', 'Fix permitting rules.')],
    resources: ['land', 'tools', 'permits', 'drones'],
  },
  {
    author: 'luna', category: 'civil_rights', votes: 434,
    title: 'Tenant Shield: Free Legal Help Before Eviction',
    tagline: 'An AI legal assistant plus volunteer lawyers so no tenant faces eviction court alone.',
    tags: ['eviction', 'legal aid', 'tenants rights', 'ai'],
    problem: 'Most tenants in eviction court have no lawyer, while most landlords do. Many evictions happen over small debts or mistakes that a lawyer could fix in an hour.',
    phases: [
      'A free chat assistant explains tenants\' rights, deadlines and options in plain language.',
      'It drafts letters and court forms, then hands every case to a volunteer or legal aid lawyer for review.',
      'Push for right-to-counsel laws, using the data collected to show the savings.',
    ],
    ai: [
      'Explains local tenant law in the tenant\'s own language.',
      'Fills out court forms from a conversation.',
      'Flags urgent deadlines and connects to rental assistance funds.',
    ],
    first90: [
      'Partner with a legal aid organization in one city.',
      'Launch the assistant for the 5 most common eviction situations.',
      'Recruit 30 volunteer lawyers.',
    ],
    metrics: 'Tenants helped, evictions avoided, and time saved per case for lawyers.',
    funding: 'Legal aid grants, bar foundations and city anti-displacement funds.',
    roles: [role('Tenant lawyer', 'Review cases.'), role('AI specialist', 'Build the assistant safely.'), role('Translator', 'Reach every language group.'), role('Community organizer', 'Reach tenants early.')],
    resources: ['software', 'cloud', 'funding'],
  },
  {
    author: 'nova', category: 'global', votes: 413,
    title: 'Welcome Cities for Climate Migrants',
    tagline: 'Prepare cities to welcome people displaced by climate change, matching newcomers with homes, jobs and neighbors.',
    tags: ['climate migration', 'refugees', 'welcoming cities'],
    problem: 'Tens of millions of people are already displaced by disasters each year, and climate change will move many more. Unprepared cities respond with crisis and conflict instead of planning.',
    phases: [
      'Cities plan ahead for arrivals in housing, school and job plans.',
      'Match each newcomer family with a local volunteer family for their first year.',
      'Recognize foreign qualifications quickly so doctors, nurses and engineers can work in their field.',
    ],
    ai: [
      'Translates everything: forms, school letters, doctor visits.',
      'Matches skills to local job openings.',
      'Helps cities forecast arrivals from climate and conflict data.',
    ],
    first90: [
      'Sign 3 cities to a welcome pledge.',
      'Launch the family-to-family matching program.',
      'Map qualification recognition gaps.',
    ],
    metrics: 'Families matched, employment after 12 months, and community attitudes.',
    funding: 'National integration budgets, philanthropy and employers.',
    roles: [role('Caseworker', 'Support families.'), role('Translator', 'Bridge languages.'), role('Policy maker', 'Fix credential rules.'), role('Developer', 'Build the matching app.')],
    resources: ['software', 'office', 'funding'],
  },
  {
    author: 'atlas', category: 'sustainability', votes: 392,
    title: 'Plastic to Bricks',
    tagline: 'Collect plastic waste, pay the collectors fairly, and turn it into building blocks and paving.',
    tags: ['plastic', 'recycling', 'circular economy', 'informal workers'],
    problem: 'Only a small share of plastic is ever recycled, and millions of tonnes reach rivers and oceans every year. Informal waste pickers do most of the world\'s recycling for very low pay.',
    phases: [
      'Pay collectors a fair, guaranteed price per kilogram at neighborhood drop-off points.',
      'Process mixed plastic with sand into durable bricks and pavers in small local factories.',
      'Sell to builders and cities for paths, schools and low-cost housing.',
    ],
    ai: [
      'Sorts plastic by type with a camera on the line.',
      'Tests and certifies brick strength batch by batch.',
      'Predicts where plastic piles up so collection goes there first.',
    ],
    first90: [
      'Set up one micro-factory with a collectors\' co-op.',
      'Produce and strength-test the first 10,000 bricks.',
      'Build one public path with them.',
    ],
    metrics: 'Tonnes of plastic diverted, collector income, and bricks sold.',
    funding: 'Brick sales, extended producer responsibility fees and plastic credits.',
    roles: [role('Materials engineer', 'Perfect the brick mix.'), role('Co-op organizer', 'Work with collectors.'), role('Machine builder', 'Build the press.'), role('Sales lead', 'Sell to builders.')],
    resources: ['factory', 'materials', 'tools', 'funding'],
  },
  {
    author: 'sol', category: 'arts', votes: 371,
    title: 'Solarpunk Story Commons',
    tagline: 'A shared world of stories, art and games that shows what a good future looks like, so people can want it.',
    tags: ['solarpunk', 'storytelling', 'art', 'hope'],
    problem: 'Almost every popular story about the future is a dystopia. People cannot fight for a future they cannot imagine.',
    phases: [
      'Open a shared story world under a Creative Commons license where anyone can write, draw and build.',
      'Pay artists through grants and community voting with World of Ideas coins.',
      'Link every story to a real idea on World of Ideas, so fiction points to action.',
    ],
    ai: [
      'Keeps a living wiki of the world\'s places, people and history.',
      'Helps writers check consistency with the shared world.',
      'Credits artists properly; human work always leads, and no artist\'s style is copied without consent.',
    ],
    first90: [
      'Publish the world bible and license.',
      'Run a launch writing and art contest.',
      'Release the first anthology.',
    ],
    metrics: 'Contributors, works published, readers, and ideas sparked.',
    funding: 'Arts grants, patron memberships and anthology sales.',
    roles: [role('Writer', 'Build the world.'), role('Illustrator', 'Show the future.'), role('Game designer', 'Make it playable.'), role('Editor', 'Curate anthologies.')],
    resources: ['software', 'funding', 'vr'],
  },
  {
    author: 'nova', category: 'gaming', votes: 352,
    title: 'Planet Sim: Run the World for a Day',
    tagline: 'A civic simulation game where players test real policy ideas on a realistic model of their own town.',
    tags: ['games', 'civic tech', 'simulation', 'policy'],
    problem: 'Most people never get to see how policy trade-offs actually work. Games teach systems thinking better than lectures.',
    phases: [
      'Build a game where players manage a town\'s energy, housing, food and budget, using real open data.',
      'Let players export their best plans as proposals on World of Ideas and to participatory budgeting.',
      'Run school leagues and city-wide challenges.',
    ],
    ai: [
      'Runs realistic town simulations from open data.',
      'Acts as advisors and residents who react to the player\'s choices.',
      'Explains why outcomes happened in plain language.',
    ],
    first90: [
      'Build a playable prototype of one real town.',
      'Test with 3 classrooms.',
      'Connect the export button to World of Ideas.',
    ],
    metrics: 'Players, proposals exported, and learning gains measured in classrooms.',
    funding: 'Education grants, game sales and civic foundations.',
    roles: [role('Game designer', 'Design the core loop.'), role('Developer', 'Build the simulation.'), role('Educator', 'Make it classroom-ready.'), role('Artist', 'Bring the town to life.')],
    resources: ['software', 'cloud', 'vr'],
  },
  {
    author: 'luna', category: 'work', votes: 333,
    title: 'The Four-Day Week',
    tagline: 'Same pay, 32 hours: run trials that prove workers can be healthier and just as productive.',
    tags: ['four day week', 'work culture', 'wellbeing', 'productivity'],
    problem: 'Burnout is widespread, and many workers spend hours each week in unproductive meetings. Large trials in the UK and elsewhere found most companies kept the four-day week after trying it.',
    phases: [
      'Run 6-month trials with volunteer companies, with researchers measuring the results.',
      'Share playbooks for cutting meetings and busywork.',
      'Push for public sector pilots and laws that support shorter weeks.',
    ],
    ai: [
      'Takes over routine admin so the work fits in four days.',
      'Measures output and wellbeing anonymously.',
      'Helps teams find and remove the meetings nobody needs.',
    ],
    first90: [
      'Recruit 20 companies for a trial.',
      'Set baselines for output and wellbeing.',
      'Launch the trial.',
    ],
    metrics: 'Productivity, revenue, sick days, staff turnover and wellbeing.',
    funding: 'Participating companies and research grants.',
    roles: [role('Researcher', 'Run the trial.'), role('HR advisor', 'Coach companies.'), role('Data analyst', 'Measure outcomes.'), role('Writer', 'Share results.')],
    resources: ['software', 'funding'],
  },
  {
    author: 'atlas', category: 'robotics', votes: 314,
    title: 'Open-Source Farm Robots',
    tagline: 'Small, affordable robots that weed without chemicals and help small farms compete.',
    tags: ['robotics', 'agriculture', 'open hardware', 'pesticide-free'],
    problem: 'Farm automation is built for giant monoculture farms. Small and organic farms struggle with the cost of labor for weeding, which is one of the hardest jobs on a farm.',
    phases: [
      'Design an open-hardware weeding robot that costs a fraction of commercial machines.',
      'Let farmers build, repair and modify it themselves at local makerspaces.',
      'Share improvements back to the open designs.',
    ],
    ai: [
      'Tells crops from weeds with a camera and removes weeds mechanically or with a laser.',
      'Learns from every farm using the robot, sharing the model openly.',
      'Maps crop health while it works.',
    ],
    first90: [
      'Build 3 prototypes from open designs.',
      'Test on 3 small organic farms.',
      'Publish all files and build guides.',
    ],
    metrics: 'Cost per robot, hours of weeding saved, herbicide avoided.',
    funding: 'Agricultural innovation grants and kit sales.',
    roles: [role('Robotics engineer', 'Design the robot.'), role('AI specialist', 'Train the weed model.'), role('Farmer', 'Test in the field.'), role('Hardware hacker', 'Build the prototypes.')],
    resources: ['electronics', '3dprint', 'tools', 'land'],
  },
  {
    author: 'sol', category: 'offgrid', votes: 296,
    title: 'Regenerative Village Blueprint',
    tagline: 'An open-source template for a 100-home village that produces its own food, water and power.',
    tags: ['ecovillage', 'off-grid', 'permaculture', 'open source'],
    problem: 'Communities that want to live sustainably start from scratch each time, repeating mistakes on water, waste, governance and finance.',
    phases: [
      'Publish a complete open blueprint: site plans, home designs, water, energy, food and governance.',
      'Support the first 3 villages, then capture what worked.',
      'Help existing towns adopt parts of it, not only new builds.',
    ],
    ai: [
      'Adapts the blueprint to each site\'s climate, soil and laws.',
      'Sizes energy, water and food systems for the number of residents.',
      'Answers builders\' questions from the full documentation.',
    ],
    first90: [
      'Publish version 1 of the blueprint.',
      'Find 3 founding groups with land.',
      'Run the first site-adaptation workshop.',
    ],
    metrics: 'Villages started, self-sufficiency in food, water and energy, and cost per home.',
    funding: 'Founding members, ethical lenders and land trusts.',
    roles: [role('Permaculture designer', 'Design food systems.'), role('Architect', 'Design homes.'), role('Water engineer', 'Design water systems.'), role('Governance advisor', 'Set up decision making.')],
    resources: ['land', 'solar', 'materials', 'permits'],
  },
  {
    author: 'nova', category: 'energy', votes: 278,
    title: 'Heat Pumps for Every Home',
    tagline: 'Bulk-buy heat pumps by neighborhood, train local installers and pay for it from energy savings.',
    tags: ['heat pumps', 'electrification', 'green jobs'],
    problem: 'Heating buildings with gas and oil is a major source of emissions. Heat pumps are three to four times more efficient, but upfront costs and a shortage of installers slow adoption.',
    phases: [
      'Run neighborhood group buys that cut prices through volume.',
      'Train new installers through paid apprenticeships.',
      'Offer on-bill financing so households pay nothing upfront.',
    ],
    ai: [
      'Sizes each home\'s heat pump from a short survey and utility bills.',
      'Plans installer routes and schedules.',
      'Tunes systems for the lowest bills after installation.',
    ],
    first90: [
      'Launch a group buy in one neighborhood with 100 homes.',
      'Start 10 apprenticeships.',
      'Complete the first 25 installs.',
    ],
    metrics: 'Homes converted, emissions avoided, bill savings and installers trained.',
    funding: 'Rebates, tax credits and on-bill financing.',
    roles: [role('HVAC trainer', 'Run apprenticeships.'), role('Energy analyst', 'Size systems.'), role('Organizer', 'Run group buys.'), role('Finance lead', 'Set up on-bill financing.')],
    resources: ['tools', 'funding', 'vehicles'],
  },
  {
    author: 'luna', category: 'social_impact', votes: 262,
    title: 'Universal Basic Connectivity',
    tagline: 'Free, fast internet for every household through community networks and public fiber.',
    tags: ['internet access', 'digital divide', 'community networks'],
    problem: 'About a third of humanity is still offline, and many more have slow or unaffordable connections. Without internet access, people are locked out of school, work, health care and government.',
    phases: [
      'Build community mesh networks and municipal fiber owned by the public.',
      'Provide free devices and digital skills training at libraries.',
      'Treat connectivity as a public utility, not a luxury.',
    ],
    ai: [
      'Plans network layouts for the best coverage at the lowest cost.',
      'Detects and fixes network faults automatically.',
      'Powers digital skills tutors in every library.',
    ],
    first90: [
      'Map unconnected households in one town.',
      'Build a pilot mesh network covering 200 homes.',
      'Train 50 residents in digital skills.',
    ],
    metrics: 'Households connected, speed, cost per household and use of online services.',
    funding: 'Broadband programs, municipal bonds and universal service funds.',
    roles: [role('Network engineer', 'Design the mesh.'), role('Installer', 'Mount equipment.'), role('Digital trainer', 'Teach skills.'), role('Policy maker', 'Secure public funding.')],
    resources: ['wifi', 'electronics', 'server', 'funding'],
  },
  {
    author: 'sol', category: 'futurism', votes: 248,
    title: 'The Solarpunk 2050 Roadmap',
    tagline: 'One public roadmap tying every idea here into a plan for a fair, green, abundant world by 2050.',
    tags: ['solarpunk', 'roadmap', 'systems change', '2050'],
    problem: 'Thousands of good projects work alone and compete for the same attention and money. Nobody shows how they add up, or which gaps nobody is working on.',
    phases: [
      'Map every World of Ideas project onto shared goals: food, shelter, water, energy, health, learning, democracy and nature.',
      'Show the dependencies between them, which projects unlock others, and where the gaps are.',
      'Update the roadmap every year with real progress data, as a public scoreboard for the solarpunk transition.',
    ],
    ai: [
      'Reads every idea on the platform and links related ones.',
      'Spots gaps where no project is working.',
      'Turns progress data into a yearly public report.',
    ],
    first90: [
      'Publish the goals framework.',
      'Map the first 100 ideas onto it.',
      'Release the first gap report.',
    ],
    metrics: 'Projects linked, gaps filled, and progress on each goal.',
    funding: 'Foundations and World of Ideas community funding.',
    roles: [role('Systems thinker', 'Design the framework.'), role('Data scientist', 'Link ideas.'), role('Designer', 'Visualize the roadmap.'), role('Writer', 'Tell the story.')],
    resources: ['software', 'cloud'],
  },
];

const section = (heading, lines) => `${heading}\n${lines}`;

function body(idea) {
  return [
    section('THE PROBLEM', idea.problem),
    section('THE PLAN', idea.phases.map((p, i) => `${i + 1}. ${p}`).join('\n')),
    section('WHERE AI HELPS', idea.ai.map((a) => `• ${a}`).join('\n')),
    section('FIRST 90 DAYS', idea.first90.map((f) => `• ${f}`).join('\n')),
    section('HOW WE KNOW IT\'S WORKING', idea.metrics),
    section('HOW IT\'S FUNDED', idea.funding),
    ...(FLAGSHIP_BY_TITLE[idea.title] ? [section('FULL PLAN', 'This is a flagship plan. Open the Blueprint tab for the parts list, start-up budget, five years of running costs and income, timeline, risks and sources, with sheets you can download.')] : []),
  ].join('\n\n');
}

// Dollar-quote so the text needs no escaping; the tag never appears in it.
const q = (s) => {
  if (s.includes('$woi$')) throw new Error('Text contains the quote tag');
  return `$woi$${s}$woi$`;
};
const jsonLit = (v) => `${q(JSON.stringify(v))}::jsonb`;

function rowSql(idea, n) {
  const authorId = AUTHORS[idea.author];
  if (!authorId) throw new Error(`Unknown author ${idea.author}`);
  const ideaData = {
    categories: [idea.category],
    problem: idea.problem,
    isLocal: Boolean(idea.city),
    starterSet: 'solarpunk',
    ...(FLAGSHIP_BY_TITLE[idea.title] ? { flagship: FLAGSHIP_BY_TITLE[idea.title] } : {}),
    ...(idea.city ? { location: { city: idea.city, lat: idea.lat, lng: idea.lng } } : {}),
  };
  const tags = `array[${[idea.category, 'solarpunk', ...idea.tags].map(q).join(', ')}]`;
  const num = (v) => (v === undefined ? 'null' : String(v));
  return `  (md5('woi-solarpunk-${n}')::uuid, ${q(idea.title)}, ${q(idea.category)}, ${tags},
   ${q(idea.tagline)},
   ${q(body(idea))},
   '${authorId}'::uuid, ${idea.votes}, ${idea.city ? q(idea.city) : 'null'}, ${num(idea.lat)}, ${num(idea.lng)},
   ${jsonLit(ideaData)}, ${jsonLit(idea.roles)}, ${jsonLit(idea.resources)},
   now() - interval '${n * 5} hours')`;
}

const sql = `-- World of Ideas: solarpunk starter set (${ideas.length} ideas).
-- GENERATED by supabase/seeds/solarpunk_ideas.mjs. Edit that file, then run
-- "npm run seed:solarpunk"; do not edit this file by hand.
--
-- Run after seed.sql (the ideas are written by its demo people). Safe to run
-- more than once: it refreshes the text of these ideas and leaves real votes
-- and comments alone. Every row is is_seed, so remove_seed.sql removes them.

insert into public.ideas (
  id, title, category, tags, description, markdown_body, author_id,
  base_votes, city, lat, lng, idea_data, roles_needed, resources_needed, created_at,
  author_name, author_avatar, votes, is_seed
)
select v.id, v.title, v.category, v.tags, v.description, v.markdown_body, v.author_id,
       v.base_votes, v.city, v.lat, v.lng, v.idea_data, v.roles_needed, v.resources_needed, v.created_at,
       p.display_name, p.avatar_url, v.base_votes, true
from (values
${ideas.map((idea, i) => rowSql(idea, i + 1)).join(',\n')}
) as v(id, title, category, tags, description, markdown_body, author_id,
       base_votes, city, lat, lng, idea_data, roles_needed, resources_needed, created_at)
join public.profiles p on p.id = v.author_id
on conflict (id) do update set
  title = excluded.title,
  category = excluded.category,
  tags = excluded.tags,
  description = excluded.description,
  markdown_body = excluded.markdown_body,
  base_votes = excluded.base_votes,
  city = excluded.city,
  lat = excluded.lat,
  lng = excluded.lng,
  idea_data = excluded.idea_data,
  roles_needed = excluded.roles_needed,
  resources_needed = excluded.resources_needed
where public.ideas.is_seed;
`;

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'seed_solarpunk.sql');
writeFileSync(out, sql);
console.log(`Wrote ${ideas.length} ideas to ${out}`);
