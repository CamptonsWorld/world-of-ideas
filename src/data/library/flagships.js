// Flagship plans: the starter ideas for the world's hardest problems, written out
// as real projects you could start next month. Each has a blueprint (the parts and
// how they fit), a start-up budget, five years of running costs and income, a
// timeline, risks and sources.
//
// Every figure is a planning estimate in US dollars for the pilot place named,
// rounded, from published costs current in late 2026 (sources listed per plan).
// Lines marked `scales: false` stay the same whatever size the slider picks.
// The money math lives in src/utils/planMath.js; edit numbers here only.
//
// `ideaTitle` links a plan to its idea in the solarpunk starter set
// (supabase/seeds/solarpunk_ideas.mjs stores the slug in idea_data.flagship).

const c = (item, qty, unit, unitCost, more = {}) => ({ item, qty, unit, unitCost, ...more });
const o = (item, perYear, more = {}) => ({ item, perYear, ...more });
const inc = (source, type, perYear, more = {}) => ({ source, type, perYear, ...more });
const FIXED = { scales: false };

export const FLAGSHIPS = [
    // ------------------------------------------------------------------ food
    {
        slug: 'zero-hunger-grid',
        ideaTitle: 'Zero Hunger Grid',
        title: 'Zero Hunger Grid',
        kind: 'project', theme: 'health', category: 'food', icon: '🌾',
        tagline: 'Rescue surplus food the same day, grow food forests on idle land, and turn pantries into neighborhood grocery co-ops.',
        readiness: { level: 'Proven parts', note: 'Food rescue apps, urban food forests and grocery co-ops each run today in many cities. The new part is running all three as one local system.' },
        place: 'One mid-size city, starting with 5 neighborhoods',
        scale: { unit: 'neighborhood hubs', one: 'hub', base: 5, min: 1, max: 50, step: 1 },
        summary: 'Each neighborhood hub has a walk-in cooler, two e-cargo bikes, an acre of food forest and a paid grower. A matching app sends each grocer or restaurant surplus to the nearest hub within hours. From year three each hub pantry becomes a member-owned grocery co-op that buys from its own growers, so food money stays local.',
        why: [
            'Roughly a third of food is lost or wasted while about 700 million people go hungry (FAO).',
            'Hunger in rich cities is mostly an income and logistics problem, which local systems can fix.',
            'Food forests keep producing for decades after the first three years of care.',
        ],
        outcomes: [
            { label: 'Pounds of food rescued a year', perUnit: 120000 },
            { label: 'Households served every week', perUnit: 400 },
            { label: 'Acres of food forest', perUnit: 1 },
            { label: 'Local paid jobs', perUnit: 3 },
        ],
        blueprint: {
            flow: ['Grocers, farms, schools post surplus', 'App matches it to the nearest hub', 'E-cargo bikes pick up the same day', 'Hub cooler and pantry', 'Households (free or co-op prices)', 'Food scraps to hub compost', 'Food forest and market garden'],
            components: [
                { name: 'Surplus matching app', what: 'Donors post food with a photo; the app picks the nearest hub with room and plans the bike route.', spec: 'Open-source web app, works on any phone; photo-based weight logging.', build: 'surplus-food-matcher' },
                { name: 'Hub cold room', what: 'A walk-in cooler and a chest freezer at each hub keep rescued food safe.', spec: '8 x 10 ft walk-in cooler at 35-38°F, plus a 20 cu ft freezer; temperature logger with alerts.' },
                { name: 'E-cargo bike fleet', what: 'Two cargo bikes per hub with insulated boxes carry 200-300 lb a trip.', spec: 'Front- or long-tail cargo e-bikes, 500 Wh+ battery, insulated 150 L boxes with cold packs.', open: { label: 'E-Cargo Bike Commons idea', idea: 'E-Cargo Bike Commons' } },
                { name: 'Food forest acre', what: 'Seven-layer planting of fruit and nut trees, shrubs, herbs and ground cover on vacant or public land.', spec: 'About 60 trees and 200 shrubs per acre, sheet-mulched, drip irrigated, with a tool shed.', open: { label: 'Beacon Food Forest (Seattle)', url: 'https://beaconfoodforest.org/about-us' } },
                { name: 'Neighborhood grocery co-op', what: 'From year 3 the pantry becomes a member-owned shop with sliding-scale prices.', spec: '800-1,500 sq ft shop, members pay $50 a year or work shifts; free baskets stay free.' },
            ],
            build: [
                { title: 'Sign up donors and pantries', detail: 'Start with 20 grocers, restaurants and school kitchens and 5 pantries that agree to same-day pickups.' },
                { title: 'Fit out the hubs', detail: 'Install coolers, freezers, scales and tablets; buy and brand the cargo bikes.' },
                { title: 'Launch the app', detail: 'Run it with volunteer riders for 8 weeks, then pay riders per shift.' },
                { title: 'Plant the food forests', detail: 'Secure land by lease or land trust, sheet-mulch in autumn, plant in the dormant season.' },
                { title: 'Open the co-ops', detail: 'Once each hub has steady supply, open the shop and sign up members.' },
            ],
        },
        budget: {
            capex: [
                c('E-cargo bikes with insulated boxes', 10, 'bikes', 7500, { source: 'Typical 2026 cargo e-bike price' }),
                c('Walk-in cooler, installed', 5, 'coolers', 14000),
                c('Chest freezer', 5, 'freezers', 1800),
                c('Food forest establishment (trees, shrubs, mulch, drip)', 5, 'acres', 28000, { note: 'Land by lease, donation or land trust; not bought.' }),
                c('Tool shed and tools', 5, 'sheds', 6000),
                c('Scales, tablets and label printers', 5, 'kits', 2500),
                c('Co-op shop fit-out (shelves, till, signage)', 5, 'shops', 35000),
                c('Matching app build (open source)', 1, 'app', 40000, { ...FIXED, note: 'Can be built with TribeCode by volunteers to cut this cost.' }),
            ],
            opex: [
                o('Hub coordinators (1 per hub, with benefits)', 260000),
                o('Paid neighborhood growers (1 per hub)', 225000),
                o('Rider pay (shifts)', 90000),
                o('Power, insurance and upkeep', 40000),
                o('App hosting and upkeep', 24000, FIXED),
            ],
        },
        income: [
            inc('City food-waste diversion and food security contract', 'public', [150000, 150000, 150000, 150000, 150000]),
            inc('Donor pickup fees (grocers save disposal costs)', 'earned', [30000, 60000, 60000, 60000, 60000]),
            inc('Foundation grants', 'grant', [300000, 250000, 200000, 150000, 100000], FIXED),
            inc('Co-op shop margin (from year 3)', 'earned', [0, 0, 120000, 200000, 260000]),
            inc('Produce sales from food forests and gardens', 'earned', [0, 10000, 40000, 70000, 90000]),
            inc('Co-op memberships', 'members', [0, 30000, 30000, 30000, 30000]),
        ],
        startup: [{ source: 'Foundation and city grants', share: 0.6 }, { source: 'Community fundraising and sponsors', share: 0.25 }, { source: 'In-kind equipment donations', share: 0.15 }],
        timeline: [
            { when: 'Months 1-3', title: 'Donors, hubs and land', detail: 'Sign donors and pantries, choose 5 hubs, secure land leases.' },
            { when: 'Months 4-6', title: 'Rescue goes live', detail: 'Coolers in, bikes on the road, app in daily use.' },
            { when: 'Months 7-12', title: 'Plant', detail: 'First food forest acres planted; growers hired.' },
            { when: 'Year 2', title: 'Pay the riders', detail: 'Rider shifts paid; donor fees cover part of the cost.' },
            { when: 'Year 3', title: 'Co-ops open', detail: 'Pantries become member grocery shops; first harvests sold.' },
            { when: 'Years 4-5', title: 'Hand over', detail: 'Co-ops and the city contract carry most running costs; grants fall away.' },
        ],
        risks: [
            { risk: 'Food safety incident', mitigation: 'Cold-chain logging, trained hub staff, a written food safety plan, liability cover. In the US, the Good Samaritan Food Donation Act protects donors.' },
            { risk: 'Donors stop posting', mitigation: 'Show each donor their disposal savings and tax-deduction totals every month.' },
            { risk: 'Land lease ends', mitigation: 'Put food forest land into a community land trust where possible.' },
            { risk: 'Co-op shops lose money', mitigation: 'Open only where the hub already serves 400+ households; keep shops small.' },
        ],
        kpis: ['Pounds rescued per week', 'Hours from post to pickup', 'Households reporting food insecurity (surveyed twice a year)', 'Grower and rider income', 'Share of running costs paid by co-ops and contracts'],
        team: [{ role: 'Hub coordinator', count: 5 }, { role: 'Neighborhood grower', count: 5 }, { role: 'Riders (part time)', count: 15 }, { role: 'App developer (volunteer or contract)', count: 2 }, { role: 'Food safety lead', count: 1 }],
        audiences: ['grower', 'organizer', 'developer', 'city', 'funder'],
        tags: ['hunger', 'food rescue', 'food forests', 'co-ops'],
        sources: [
            { label: 'The State of Food Security and Nutrition in the World 2025 (FAO, WHO and partners)', url: 'https://www.who.int/publications/m/item/the-state-of-food-security-and-nutrition-in-the-world-2025' },
            { label: 'Beacon Food Forest (a working public food forest)', url: 'https://beaconfoodforest.org/about-us' },
            { label: 'USDA: Good Samaritan Food Donation Act', url: 'https://www.usda.gov/foodlossandwaste/donating' },
        ],
    },

    // ------------------------------------------------------------------ water
    {
        slug: 'clean-water-commons',
        ideaTitle: 'Clean Water Commons',
        title: 'Clean Water Commons',
        kind: 'project', theme: 'planet', category: 'sustainability', icon: '💧',
        tagline: 'Solar water kiosks owned by the villages they serve, with sensors that report a broken pump the same day.',
        readiness: { level: 'Proven approach', note: 'Solar pumping, kiosk sales and remote pump monitoring are all running at scale in East Africa and South Asia.' },
        place: 'One rural district in East Africa (about 15,000 people)',
        scale: { unit: 'water kiosks', one: 'kiosk', base: 10, min: 2, max: 200, step: 1 },
        summary: 'Each kiosk pumps groundwater with solar power, treats it, stores it in a tank and sells it for about 3 US cents per 20-liter jerrycan. A village water committee owns the kiosk and keeps the money. Flow sensors text the district mechanic when output drops, so a broken pump is fixed in days, not months.',
        why: [
            'About 2 billion people lack safely managed drinking water (WHO/UNICEF).',
            'Many rural hand pumps stand broken because nobody knows they failed and there is no money to fix them.',
            'Small, steady water sales can pay for repairs when the money stays in a local fund.',
        ],
        outcomes: [
            { label: 'People with safe water nearby', perUnit: 1500 },
            { label: 'Liters of safe water a day', perUnit: 30000 },
            { label: 'Paid local jobs', perUnit: 1.3 },
        ],
        blueprint: {
            flow: ['Borehole', 'Solar pump (3 kWp array)', 'Sand filter + cartridge + UV', '10 m³ elevated tank', 'Kiosk taps (prepaid tokens)', 'Revenue to village water fund', 'District mechanic and spare parts depot'],
            components: [
                { name: 'Solar pumping', what: 'A submersible DC pump runs straight off a 3 kWp solar array; no batteries to replace.', spec: 'Borehole 60-100 m, pump sized for 30 m³ a day at the local head.', open: { label: 'Appropedia: solar water pumping', url: 'https://www.appropedia.org/Solar_water_pumping' } },
                { name: 'Treatment train', what: 'Slow sand filter, 5-micron cartridge and UV lamp, tested monthly.', spec: 'Meets WHO guideline values for E. coli; turbidity under 5 NTU.', open: { label: 'CAWST water treatment resources', url: 'https://washresources.cawst.org' } },
                { name: 'Storage and kiosk', what: 'Elevated tank feeds four taps in a lockable kiosk run by a paid operator.', spec: '10 m³ tank on a 4 m tower; prepaid tokens or mobile money.' },
                { name: 'Pump sensor', what: 'A flow meter with a cellular modem reports output every hour.', spec: 'Alerts when daily output drops below 60% of normal.', build: 'water-point-monitor' },
                { name: 'District repair network', what: 'Three trained mechanics on motorbikes and a shared spare-parts depot.', spec: 'Target: any kiosk back in service within 72 hours.' },
            ],
            build: [
                { title: 'Survey and site', detail: 'Hydrogeology survey, community meetings, choose sites at least 1 km apart.' },
                { title: 'Form water committees', detail: 'Elected committees with at least half women; open a bank or mobile money account per kiosk.' },
                { title: 'Drill and install', detail: 'Drill or rehabilitate boreholes, install pumps, arrays, tanks and kiosks.' },
                { title: 'Train', detail: 'Operators, committee treasurers and district mechanics trained before opening.' },
                { title: 'Monitor and fix', detail: 'Sensors live; a monthly public dashboard shows uptime per kiosk.' },
            ],
        },
        budget: {
            capex: [
                c('Borehole drilling and development', 10, 'boreholes', 9000, { note: 'Less if rehabilitating an existing borehole.' }),
                c('Solar pump with 3 kWp array and controller', 10, 'systems', 12000),
                c('Treatment (sand filter, cartridge, UV)', 10, 'units', 6500),
                c('10 m³ tank on tower', 10, 'tanks', 4500),
                c('Kiosk building and taps', 10, 'kiosks', 5000),
                c('Flow sensor with cellular modem', 10, 'sensors', 350),
                c('District spare-parts depot', 1, 'depot', 25000, FIXED),
                c('Mechanic motorbikes', 3, 'motorbikes', 2500),
                c('Water quality test kits', 1, 'set', 4000, FIXED),
            ],
            opex: [
                o('Kiosk operators (part time)', 12000),
                o('District mechanics', 10800),
                o('Filter media and UV lamps', 8000),
                o('Sensor data plans', 600),
                o('District coordinator', 9000, FIXED),
                o('Lab water testing', 3000, FIXED),
                o('Repair reserve (3% of equipment a year)', 12000),
            ],
        },
        income: [
            inc('Water sales (about $0.03 per 20 L)', 'earned', [50000, 80000, 80000, 80000, 80000]),
            inc('District government maintenance grant', 'public', [6000, 6000, 6000, 6000, 6000], FIXED),
        ],
        startup: [{ source: 'Grants from water foundations', share: 0.7 }, { source: 'District and national government', share: 0.2 }, { source: 'Community contribution (labor and cash)', share: 0.1 }],
        timeline: [
            { when: 'Months 1-2', title: 'Survey and committees', detail: 'Sites chosen, committees elected.' },
            { when: 'Months 3-6', title: 'Drill and build', detail: 'Boreholes, pumps, tanks and kiosks installed.' },
            { when: 'Month 6', title: 'First water sold', detail: 'Operators trained; sensors live.' },
            { when: 'Year 1', title: 'Repair network', detail: 'Mechanics on call; depot stocked.' },
            { when: 'Years 2-5', title: 'Self-funding', detail: 'Water sales cover all running costs and build a replacement fund.' },
        ],
        risks: [
            { risk: 'Borehole runs dry or is contaminated', mitigation: 'Hydrogeology survey first, test water before building, monitor output.' },
            { risk: 'Committee money goes missing', mitigation: 'Mobile money with two signers, public monthly accounts read out at a meeting.' },
            { risk: 'People keep using free unsafe sources', mitigation: 'Price kept below the cost of boiling; hygiene sessions with health workers.' },
            { risk: 'Theft of panels', mitigation: 'Anti-theft bolts, fenced arrays, community guards paid from sales.' },
        ],
        kpis: ['Kiosk uptime (target 95%)', 'Days to repair', 'Liters sold per person per day', 'E. coli tests passed', 'Months of repair reserve in each fund'],
        team: [{ role: 'Kiosk operator', count: 10 }, { role: 'District mechanic', count: 3 }, { role: 'Water engineer', count: 1 }, { role: 'District coordinator', count: 1 }],
        audiences: ['builder', 'organizer', 'funder', 'researcher'],
        tags: ['water', 'solar', 'sensors', 'sanitation'],
        sources: [
            { label: 'WHO/UNICEF Joint Monitoring Programme', url: 'https://washdata.org' },
            { label: 'CAWST: biosand filter and treatment costing', url: 'https://washresources.cawst.org/en/resources/951324be/biosand-filter-costing-spreadsheet' },
            { label: 'Appropedia: solar water pumping', url: 'https://www.appropedia.org/Solar_water_pumping' },
        ],
    },

    // ------------------------------------------------------------------ energy
    {
        slug: 'solar-commons',
        ideaTitle: 'Solar Commons: Neighborhood-Owned Microgrids',
        title: 'Solar Commons microgrid',
        kind: 'project', theme: 'planet', category: 'energy', icon: '⚡',
        tagline: 'A resident-owned energy co-op: solar on every good roof, a shared battery at the school, and power that stays on in a storm.',
        readiness: { level: 'Piloted', note: 'Community solar co-ops and school resilience hubs run in Puerto Rico and across the US; linking them into an islandable microgrid is newer.' },
        place: 'San Juan, Puerto Rico: one neighborhood of 300 homes',
        scale: { unit: 'homes', one: 'home', base: 300, min: 50, max: 5000, step: 50 },
        summary: 'An energy co-op owned by the residents puts 5 kW of solar on about 180 suitable roofs and a 500 kWh battery at the local school. Members buy their solar power from the co-op for less than the utility rate. When the main grid fails, the microgrid islands and keeps the school, clinic and members\' fridges and medical devices running.',
        why: [
            'Outages in Puerto Rico and many storm-hit places now last days or weeks.',
            'Power bills send money out of the neighborhood every month.',
            'Roughly 650-700 million people worldwide still have no electricity at all (IEA).',
        ],
        outcomes: [
            { label: 'kW of rooftop solar', perUnit: 3 },
            { label: 'MWh of clean power a year', perUnit: 4.35 },
            { label: 'dollars a year saved on members\' bills', perUnit: 300 },
            { label: 'Hours of backup for the school hub', fixed: 72 },
        ],
        blueprint: {
            flow: ['Rooftop solar (5 kW per roof)', 'Smart meters', 'Neighborhood feeder', 'School battery (500 kWh)', 'Microgrid controller', 'Island switch to the utility grid', 'Co-op billing and member dashboard'],
            components: [
                { name: 'Rooftop arrays', what: '5 kW per roof on about 60% of homes, sized from a roof survey.', spec: 'Hurricane-rated racking (wind load to local code), string or micro inverters with grid-forming support.', open: { label: 'PVWatts calculator (US national lab)', url: 'https://pvwatts.nlr.gov' } },
                { name: 'Resilience hub battery', what: 'A 500 kWh battery at the school keeps the hub, clinic and critical loads running.', spec: 'LFP chemistry, 250 kW inverter, 72 hours for critical loads.' },
                { name: 'Microgrid controller', what: 'Decides when to island, which loads to keep, and how to share power fairly.', spec: 'Open protocols (IEEE 2030.7/2030.8 style); manual override at the school.' },
                { name: 'Member dashboard', what: 'Shows each member their production, use, savings and share of the battery.', spec: 'Open-source web app reading the smart meters.', build: 'microgrid-dashboard' },
                { name: 'Co-op', what: 'One member, one vote; members buy a $100 share and elect a board.', spec: 'Bylaws modeled on existing energy co-ops.' },
            ],
            build: [
                { title: 'Form the co-op', detail: 'Door-to-door sign-ups, founding meeting, legal setup.' },
                { title: 'Roof and grid survey', detail: 'Structural check of every roof; utility interconnection study.' },
                { title: 'Finance', detail: 'Grants, green bank loan and member shares.' },
                { title: 'Install', detail: 'Train local installers; install roofs block by block; battery at the school.' },
                { title: 'Go live and island', detail: 'Test an island event with the utility before storm season.' },
            ],
        },
        budget: {
            capex: [
                c('Rooftop solar, installed (5 kW per roof)', 900, 'kW', 2200, { note: '180 roofs x 5 kW at the base size.', source: 'US DOE PV cost benchmarks' }),
                c('School battery, installed', 500, 'kWh', 500),
                c('Smart meters', 300, 'meters', 400),
                c('Microgrid controller and switchgear', 1, 'system', 180000, FIXED),
                c('Co-op setup, legal and engineering studies', 1, 'package', 90000, FIXED),
                c('Local installer training', 1, 'program', 40000, FIXED),
            ],
            opex: [
                o('Loan repayment (15 years at 6%)', 123000),
                o('Operations and maintenance', 16200),
                o('Insurance', 13000),
                o('Co-op manager', 70000, FIXED),
                o('Battery replacement reserve', 12000),
                o('Billing software and data', 12000, FIXED),
            ],
        },
        income: [
            inc('Member power purchases (about $0.20/kWh, below the utility rate)', 'earned', [200000, 261000, 261000, 261000, 261000]),
            inc('Resilience service contract (school and clinic)', 'public', [15000, 15000, 15000, 15000, 15000], FIXED),
            inc('Member shares ($100 each, yearly sign-ups)', 'members', [18000, 3000, 3000, 3000, 3000]),
        ],
        startup: [{ source: 'Green bank or co-op loan', share: 0.45 }, { source: 'Clean energy grants and tax credits where available', share: 0.4 }, { source: 'Member shares and local investors', share: 0.15 }],
        timeline: [
            { when: 'Months 1-4', title: 'Co-op and surveys', detail: 'Co-op formed; roofs and grid surveyed.' },
            { when: 'Months 5-8', title: 'Money and permits', detail: 'Loan and grants closed; interconnection approved.' },
            { when: 'Months 9-15', title: 'Install', detail: 'Roof arrays, meters and the school battery installed.' },
            { when: 'Month 16', title: 'Island test', detail: 'A planned outage proves the microgrid works.' },
            { when: 'Years 2-5', title: 'Grow', detail: 'More roofs join; link with a neighboring co-op.' },
        ],
        risks: [
            { risk: 'Utility slows interconnection', mitigation: 'Start the study in month 1; bring the public regulator in early.' },
            { risk: 'Hurricane damage', mitigation: 'Hurricane-rated racking, insurance, spare parts on the island.' },
            { risk: 'Rate rules change', mitigation: 'Model the co-op at lower export rates; keep member price below the utility rate either way.' },
            { risk: 'Members move away', mitigation: 'Shares transfer with the home; the co-op owns the equipment.' },
        ],
        kpis: ['MWh produced', 'Member savings', 'Hours of outage avoided at the school', 'Debt service cover ratio', 'Members (target: 80% of the neighborhood)'],
        team: [{ role: 'Co-op manager', count: 1 }, { role: 'Solar installers (trained locally)', count: 8 }, { role: 'Electrical engineer', count: 1 }, { role: 'Board (elected members)', count: 7 }],
        audiences: ['builder', 'organizer', 'funder', 'city', 'developer'],
        tags: ['solar', 'microgrid', 'co-op', 'resilience'],
        sources: [
            { label: 'US DOE: solar PV system cost benchmarks', url: 'https://www.energy.gov/eere/solar/solar-photovoltaic-system-cost-benchmarks' },
            { label: 'PVWatts calculator (US national lab)', url: 'https://pvwatts.nlr.gov' },
            { label: 'IEA: access to electricity', url: 'https://www.iea.org/reports/sdg7-data-and-projections/access-to-electricity' },
        ],
    },

    // ------------------------------------------------------------------ housing
    {
        slug: 'community-land-trust',
        ideaTitle: 'Community Land Trusts at Scale',
        title: 'Community land trust homes',
        kind: 'project', theme: 'cities', category: 'economics', icon: '🏡',
        tagline: 'Take land off the speculative market for good, so homes built on it stay affordable for every family after.',
        readiness: { level: 'Proven approach', note: 'Hundreds of community land trusts run in the US and UK, some for over 40 years.' },
        place: 'One US city: 24 homes on scattered infill lots',
        scale: { unit: 'homes', one: 'home', base: 24, min: 6, max: 500, step: 6 },
        summary: 'A resident-governed nonprofit buys land and holds it forever. Families buy only the home on it, at about 40% below market, and agree to resell at a capped price so the next family gets the same deal. Homes are factory-framed for speed and built to near net-zero energy.',
        why: [
            'Land is the fastest-rising part of a home\'s price.',
            'Subsidized homes often turn market-rate after 15-30 years; land trust homes stay affordable.',
            'Land trust homeowners had far fewer foreclosures than other owners in the 2008 crash.',
        ],
        outcomes: [
            { label: 'Permanently affordable homes', perUnit: 1 },
            { label: 'People housed', perUnit: 2.6 },
            { label: 'dollars a month each family saves vs market', fixed: 1200 },
        ],
        blueprint: {
            flow: ['Land trust buys scattered lots', 'Factory-framed homes', 'Income-qualified families buy the home', 'Ground lease (99 years)', 'Capped resale formula', 'Next family buys at an affordable price'],
            components: [
                { name: 'Land trust', what: 'Nonprofit with a board of one-third residents, one-third neighbors, one-third public members.', spec: 'Classic CLT structure; holds land in perpetuity.', open: { label: 'Grounded Solutions Network: CLT tools', url: 'https://groundedsolutions.org/strengthening-neighborhoods/community-land-trusts' } },
                { name: 'Homes', what: '1,100 sq ft, 3-bedroom homes, factory-framed panels assembled on site.', spec: 'Heat pump, solar-ready roof, high insulation; panel systems such as WikiHouse can be adapted.', open: { label: 'WikiHouse open building system', url: 'https://www.wikihouse.cc' } },
                { name: 'Ground lease', what: 'A 99-year renewable lease that sets the resale formula and a small monthly fee.', spec: 'Resale price grows with area median income, not the market.' },
                { name: 'Stewardship', what: 'The trust helps owners with repairs, refinancing and resales.', spec: 'Half-time steward per 24-50 homes.' },
            ],
            build: [
                { title: 'Set up the trust', detail: 'Incorporate, elect the board, adopt a ground lease.' },
                { title: 'Assemble land', detail: 'Buy tax-foreclosed and vacant lots; ask the city for surplus land.' },
                { title: 'Design once, build many', detail: 'One permit-ready design in 2-3 sizes, reused on every lot.' },
                { title: 'Qualify buyers', detail: 'Homebuyer classes, savings help, income checks.' },
                { title: 'Sell and steward', detail: 'Families buy; the trust supports them for the life of the lease.' },
            ],
        },
        budget: {
            capex: [
                c('Land (scattered infill lots)', 24, 'lots', 45000),
                c('Home construction (1,100 sq ft)', 24, 'homes', 255000, { note: 'About $230 per sq ft.' }),
                c('Site work and utility hookups', 24, 'lots', 25000),
                c('Design, permits and fees', 1, 'package', 350000, FIXED),
                c('Trust setup and legal', 1, 'package', 80000, FIXED),
            ],
            opex: [
                o('Stewardship staff (half time)', 45000, FIXED),
                o('Legal and accounting', 12000, FIXED),
                o('Land insurance and taxes on common land', 6000),
                o('Homebuyer education', 8000, FIXED),
            ],
        },
        income: [
            inc('Ground lease fees ($35 per home a month)', 'earned', [5000, 10000, 10000, 10000, 10000]),
            inc('City stewardship grant', 'public', [50000, 50000, 50000, 50000, 50000], FIXED),
            inc('Resale fees (1% when homes resell)', 'earned', [0, 0, 2000, 2000, 4000]),
            inc('Rent from one corner shop space', 'earned', [0, 12000, 24000, 24000, 24000], FIXED),
        ],
        startup: [{ source: 'Home sales to families (about $210,000 each)', share: 0.6 }, { source: 'Public housing funds and city land', share: 0.3 }, { source: 'Philanthropy and land donations', share: 0.1 }],
        timeline: [
            { when: 'Months 1-6', title: 'Trust and land', detail: 'Trust incorporated; first 12 lots bought.' },
            { when: 'Months 6-12', title: 'Design and permits', detail: 'One design approved for all lots.' },
            { when: 'Year 2', title: 'First 12 homes', detail: 'Built and sold to families.' },
            { when: 'Year 3', title: 'Next 12 homes', detail: 'Second batch; corner shop opens.' },
            { when: 'Years 4-5', title: 'Scale', detail: 'City adds surplus land; first resales test the formula.' },
        ],
        risks: [
            { risk: 'Construction costs rise', mitigation: 'Fixed-price factory panels; build in batches of 12.' },
            { risk: 'Lenders unfamiliar with ground leases', mitigation: 'Use lenders already working with land trusts; standard lease rider.' },
            { risk: 'Owners resent the resale cap', mitigation: 'Explain it plainly before purchase; owners still build equity.' },
        ],
        kpis: ['Homes in the trust', 'Price vs market', 'Foreclosure rate', 'Resales kept affordable', 'Owner satisfaction'],
        team: [{ role: 'Executive director / steward', count: 1 }, { role: 'Board (residents, neighbors, public)', count: 9 }, { role: 'Architect', count: 1 }, { role: 'General contractor', count: 1 }],
        audiences: ['organizer', 'city', 'funder', 'builder'],
        tags: ['housing', 'land trust', 'affordability', 'modular'],
        sources: [
            { label: 'Grounded Solutions Network: community land trusts', url: 'https://groundedsolutions.org/strengthening-neighborhoods/community-land-trusts' },
            { label: 'National League of Cities: CLT guide for local governments', url: 'https://www.nlc.org/wp-content/uploads/2021/08/Community-Land-Trusts_A-Guide-for-Local-Governments_Report-1.pdf' },
            { label: 'WikiHouse', url: 'https://www.wikihouse.cc' },
        ],
    },

    // ------------------------------------------------------------------ health
    {
        slug: 'health-every-village',
        ideaTitle: 'Health in Every Village',
        title: 'Health in Every Village',
        kind: 'project', theme: 'health', category: 'health', icon: '🩺',
        tagline: 'Paid, trained community health workers with a triage app, test kits and a nurse on video, for every few hundred households.',
        readiness: { level: 'Proven approach', note: 'National community health programs in Liberia, Ethiopia and Rwanda cut child deaths with this model.' },
        place: 'One rural district (about 100,000 people)',
        scale: { unit: 'health workers', one: 'health worker', base: 100, min: 10, max: 2000, step: 10 },
        summary: 'Each paid community health worker serves about 1,000 neighbors. They visit homes, test and treat malaria, pneumonia and diarrhea in children, check blood pressure and pregnancies, and refer serious cases. A phone app guides every visit and a nurse joins by video when needed.',
        why: [
            'Half the world lacks full coverage of essential health services (WHO).',
            'Most deaths from treatable illness happen far from a clinic.',
            'Paid, supervised health workers do much better than volunteers.',
        ],
        outcomes: [
            { label: 'People covered', perUnit: 1000 },
            { label: 'Home visits a year', perUnit: 1200 },
            { label: 'Child illnesses treated within 24 hours', perUnit: 150 },
        ],
        blueprint: {
            flow: ['Household visit', 'App-guided check (symptoms, rapid tests)', 'Treat at home (malaria, pneumonia, diarrhea)', 'Refer or video call a nurse', 'Emergency transport', 'District health data (DHIS2)'],
            components: [
                { name: 'Health worker kit', what: 'Backpack with rapid malaria tests, thermometer, blood pressure cuff, glucometer, arm tape for malnutrition and first medicines.', spec: 'Restocked monthly by the supervisor.', open: { label: 'Hesperian open health guides', url: 'https://hesperian.org' } },
                { name: 'Triage app', what: 'Step-by-step checks that follow WHO integrated community case management.', spec: 'Built on the open-source Community Health Toolkit; works offline.', open: { label: 'Community Health Toolkit', url: 'https://communityhealthtoolkit.org' } },
                { name: 'Supervisors', what: 'One nurse-supervisor per 10 workers, on a motorbike, visiting every week.', spec: 'Checks records, restocks kits, coaches.' },
                { name: 'Tele-nurse hub', what: 'Three nurses on call by video for hard cases.', spec: 'Covers 8 am-8 pm, with an emergency line after hours.' },
                { name: 'Data link', what: 'Visits flow into the national health system so the ministry can take it over.', spec: 'DHIS2 integration.', open: { label: 'DHIS2', url: 'https://dhis2.org' } },
            ],
            build: [
                { title: 'Agree with the ministry', detail: 'Work inside the national community health policy so the program can be taken over.' },
                { title: 'Recruit locally', detail: 'Communities nominate candidates; at least half women.' },
                { title: 'Train', detail: 'Six weeks of training, then refreshers every quarter.' },
                { title: 'Equip and pay', detail: 'Kits, phones, bicycles; pay on time by mobile money.' },
                { title: 'Supervise and measure', detail: 'Weekly supervision; monthly public results.' },
            ],
        },
        budget: {
            capex: [
                c('Initial training (6 weeks)', 100, 'workers', 600),
                c('Phone with triage app', 100, 'phones', 180),
                c('Health worker kit', 100, 'kits', 220),
                c('Bicycle', 100, 'bicycles', 150),
                c('Solar phone charger', 100, 'chargers', 40),
                c('Supervisor motorbike', 10, 'motorbikes', 2500),
                c('App setup and data link', 1, 'system', 30000, FIXED),
            ],
            opex: [
                o('Health worker pay ($80 a month)', 96000, { source: 'Last Mile Health costing study' }),
                o('Supervisor pay', 36000),
                o('Medicines and rapid tests', 150000),
                o('Refresher training', 15000),
                o('Phone data', 6000),
                o('Tele-nurse hub', 21600, FIXED),
                o('Emergency transport fund', 20000),
            ],
        },
        income: [
            inc('Ministry of health co-financing (rising each year)', 'public', [34000, 69000, 120000, 172000, 224000]),
            inc('Global health funders and philanthropy', 'grant', [311000, 276000, 225000, 173000, 121000]),
        ],
        startup: [{ source: 'Global health funders', share: 0.75 }, { source: 'Ministry of health', share: 0.15 }, { source: 'Local and diaspora donors', share: 0.1 }],
        timeline: [
            { when: 'Months 1-3', title: 'Agreement and recruiting', detail: 'Signed with the ministry; workers nominated.' },
            { when: 'Months 4-5', title: 'Training', detail: 'First cohort trained and equipped.' },
            { when: 'Month 6', title: 'Visits start', detail: 'Every household gets a first visit within 3 months.' },
            { when: 'Years 2-3', title: 'Prove it', detail: 'Independent check of treatment speed and child deaths.' },
            { when: 'Years 4-5', title: 'Hand over', detail: 'Ministry pays two-thirds of costs by year 5.' },
        ],
        risks: [
            { risk: 'Medicine stock-outs', mitigation: 'Supervisors restock weekly; buffer stock at the district.' },
            { risk: 'Late pay causes drop-out', mitigation: 'Mobile money on a fixed date; funder reserve of 3 months.' },
            { risk: 'Government cannot take over', mitigation: 'Co-financing rises yearly; costs kept within national norms.' },
        ],
        kpis: ['Households visited each month', 'Children treated within 24 hours', 'Referral completion', 'Stock-out days', 'Ministry share of costs'],
        team: [{ role: 'Community health worker', count: 100 }, { role: 'Nurse-supervisor', count: 10 }, { role: 'Tele-nurse', count: 3 }, { role: 'Program manager', count: 1 }],
        audiences: ['organizer', 'funder', 'researcher', 'developer'],
        tags: ['health', 'community health workers', 'primary care', 'mobile'],
        sources: [
            { label: 'Last Mile Health: costing study of Liberia\'s program', url: 'https://lastmilehealth.org/2021/07/27/costing-study-liberia-program/' },
            { label: 'Exemplars in Global Health: community health workers in Liberia', url: 'https://www.exemplars.health/topics/community-health-workers/liberia' },
            { label: 'Community Health Toolkit (open source)', url: 'https://communityhealthtoolkit.org' },
        ],
    },

    // ------------------------------------------------------------------ heat
    {
        slug: 'cool-cities',
        ideaTitle: 'Cool Cities: Shade, Green Roofs and Cool Streets',
        title: 'Cool Blocks for hot cities',
        kind: 'project', theme: 'cities', category: 'urban', icon: '🌳',
        tagline: 'Shade trees, cool roofs, cool pavement and shaded bus stops, starting on the hottest, poorest blocks.',
        readiness: { level: 'Piloted', note: 'Phoenix has measured cool pavement and run tree programs for years; the new part is doing every measure block by block with paid resident tree stewards.' },
        place: 'Phoenix, Arizona: 20 of the hottest blocks',
        scale: { unit: 'blocks', one: 'block', base: 20, min: 5, max: 500, step: 5 },
        summary: 'Map street heat block by block, then do everything at once on the worst blocks: 30 desert-adapted shade trees per block with drip irrigation, cool coatings on 25 roofs per block, cool pavement on the street, and a shaded bus stop. Residents are paid to look after the trees for their first three summers.',
        why: [
            'Extreme heat kills more people than any other weather hazard in many US cities.',
            'Low-income blocks are often much hotter than leafy ones because they have fewer trees.',
            'Phoenix measured lower surface temperatures on cool-coated streets.',
        ],
        outcomes: [
            { label: 'New shade trees', perUnit: 30 },
            { label: 'Cool roofs', perUnit: 25 },
            { label: 'Households on treated blocks', perUnit: 80 },
            { label: 'Shaded bus stops', perUnit: 1 },
        ],
        blueprint: {
            flow: ['Heat sensors and tree equity map', 'Pick the hottest, lowest-canopy blocks', 'Trees + cool roofs + cool pavement + shade', 'Paid resident tree stewards', 'Measure street temperature every summer'],
            components: [
                { name: 'Heat map', what: 'Cheap sensors on poles plus Tree Equity Score data pick the blocks.', spec: '1 sensor per block, logging every 10 minutes.', open: { label: 'Tree Equity Score', url: 'https://www.treeequityscore.org' } },
                { name: 'Shade trees', what: '30 desert-adapted trees per block (mesquite, palo verde, ironwood) with drip lines.', spec: '15-gallon stock, basins sized for rainwater harvesting.', open: { label: 'Harvesting Rainwater for Drylands', url: 'https://www.harvestingrainwater.com' } },
                { name: 'Cool roofs', what: 'Reflective coating on 25 roofs per block, free to residents.', spec: 'Rated coatings with high solar reflectance.', open: { label: 'Cool Roof Rating Council', url: 'https://coolroofs.org' } },
                { name: 'Cool pavement', what: 'Reflective seal coat on residential streets.', spec: 'Applied with the city\'s street maintenance cycle.', open: { label: 'Phoenix Cool Pavement Program', url: 'https://www.phoenix.gov/administration/departments/streets/initiatives/pavement-maintenance/cool-pavement-program.html' } },
                { name: 'Shade stops', what: 'Shade structure and water at the block\'s bus stop.', spec: 'Solar lighting; misting optional.' },
                { name: 'Tree steward app', what: 'Stewards log watering and tree health; residents report problems.', spec: 'Map of every tree with its watering schedule.', build: 'tree-steward-app' },
            ],
            build: [
                { title: 'Map the heat', detail: 'Sensors up in May; pick blocks by heat, canopy and income.' },
                { title: 'Ask the block', detail: 'Door-knock every home; residents pick tree spots and sign up for roofs.' },
                { title: 'Hire stewards', detail: 'Hire residents of each block; train with the city forestry team.' },
                { title: 'Plant in autumn', detail: 'Plant October to March so roots grow before summer.' },
                { title: 'Coat and shade', detail: 'Roofs and streets in spring; bus stop shade before June.' },
            ],
        },
        budget: {
            capex: [
                c('Shade trees, planted with drip and basins', 600, 'trees', 1800),
                c('Cool roof coating (about 1,500 sq ft each)', 500, 'roofs', 3500),
                c('Cool pavement seal coat', 20, 'blocks', 40000),
                c('Shaded bus stop with water', 20, 'stops', 25000),
                c('Heat sensors', 20, 'sensors', 350),
            ],
            opex: [
                o('Paid resident tree stewards', 240000),
                o('Tree watering', 36000),
                o('Program manager', 85000, FIXED),
                o('Tree replacement reserve', 18000),
                o('Sensor data and upkeep', 5000),
            ],
        },
        income: [
            inc('City heat and forestry budget', 'public', [200000, 200000, 200000, 200000, 200000]),
            inc('State and federal heat and forestry grants', 'grant', [150000, 150000, 150000, 0, 0]),
            inc('Utility cool roof and peak savings program', 'public', [50000, 50000, 50000, 50000, 50000]),
            inc('Business tree sponsorships', 'earned', [60000, 60000, 60000, 60000, 60000]),
        ],
        startup: [{ source: 'City capital budget', share: 0.5 }, { source: 'Federal and state grants', share: 0.35 }, { source: 'Business and foundation sponsors', share: 0.15 }],
        timeline: [
            { when: 'May-Sept', title: 'Map the heat', detail: 'Sensors and door-knocking.' },
            { when: 'Oct-March', title: 'Plant', detail: 'All trees in the ground before spring.' },
            { when: 'Spring', title: 'Coat and shade', detail: 'Roofs, streets and bus stops done.' },
            { when: 'Years 1-3', title: 'Steward', detail: 'Paid stewards water every tree through three summers.' },
            { when: 'Years 4-5', title: 'Scale', detail: 'Next 100 blocks using measured results.' },
        ],
        risks: [
            { risk: 'Young trees die in the first summers', mitigation: 'Drip irrigation, paid stewards, replacement reserve.' },
            { risk: 'Water use worries', mitigation: 'Desert species, rainwater basins, drip only.' },
            { risk: 'Cooling drives up rents', mitigation: 'Pair with tenant protections and land trust homes.' },
        ],
        kpis: ['Street and surface temperature at 3 pm', 'Tree survival after 3 summers', 'Canopy cover', 'Heat-related 911 calls on treated blocks'],
        team: [{ role: 'Resident tree stewards', count: 6 }, { role: 'Program manager', count: 1 }, { role: 'City forester (partner)', count: 1 }, { role: 'Roof crew (contract)', count: 4 }],
        audiences: ['city', 'organizer', 'grower', 'researcher', 'funder'],
        tags: ['heat', 'trees', 'cool roofs', 'phoenix'],
        sources: [
            { label: 'City of Phoenix Cool Pavement Program', url: 'https://www.phoenix.gov/administration/departments/streets/initiatives/pavement-maintenance/cool-pavement-program.html' },
            { label: 'ASU: Cool Pavement pilot reports', url: 'https://globalfutures.asu.edu/sustainabilitysolutions/cool-pavement-pilot-program/' },
            { label: 'American Forests: Tree Equity Score', url: 'https://www.treeequityscore.org' },
        ],
    },

    // ------------------------------------------------------------------ invention: plastic
    {
        slug: 'plastic-to-bricks',
        ideaTitle: 'Plastic to Bricks',
        title: 'Plastic to Bricks workshop',
        kind: 'invention', theme: 'planet', category: 'sustainability', icon: '🧱',
        tagline: 'Pay waste pickers fairly, and turn mixed plastic and sand into pavers and blocks in a small local factory.',
        readiness: { level: 'Piloted', note: 'Small plastic-sand paver makers run in Kenya, Cameroon and India; Precious Plastic publishes open machine designs.' },
        place: 'One city neighborhood workshop (East Africa)',
        scale: { unit: 'tonnes of plastic a year', one: 'tonne', base: 200, min: 50, max: 2000, step: 50 },
        summary: 'Collectors bring sorted plastic to drop-off points and get a guaranteed price per kilo. The workshop shreds and washes it, heats it with sand into a dough, and presses it into pavers that are sold to builders, schools and the city. One 200-tonne workshop makes enough pavers for about 11,000 square meters of paths a year.',
        why: [
            'Only a small share of plastic is ever recycled; millions of tonnes reach rivers and the sea.',
            'Informal waste pickers do most recycling for very low pay.',
            'Mixed, dirty plastic that recyclers refuse works fine in sand pavers.',
        ],
        outcomes: [
            { label: 'Kg of plastic kept out of rivers and dumps', perUnit: 1000 },
            { label: 'Square meters of paving made', perUnit: 58 },
            { label: 'dollars a year paid to waste collectors', perUnit: 150 },
        ],
        blueprint: {
            flow: ['Collectors and drop-off points', 'Sort (PE and PP only)', 'Shred and wash', 'Heat and mix with sand (about 30:70)', 'Press into paver molds', 'Cure and test', 'Sell to builders, schools, city'],
            components: [
                { name: 'Drop-off points', what: 'Six weighing points where collectors are paid on the spot by mobile money.', spec: 'Price posted publicly; at least $0.15 per kg.' },
                { name: 'Shredder and washer', what: 'Cuts plastic into flakes and washes off dirt and labels.', spec: 'Open designs available from Precious Plastic; industrial shredder for this volume.', open: { label: 'Precious Plastic starter kits', url: 'https://preciousplastic.com/starterkits/buy' } },
                { name: 'Heated mixer', what: 'Melts flakes and coats sand into a stiff dough.', spec: 'Mixer at about 300°C with fume extraction; PVC and PS excluded (toxic fumes).' },
                { name: 'Hydraulic press and molds', what: 'Presses dough into pavers and blocks.', spec: 'Paver molds 200 x 100 x 60 mm; strength-tested every batch.' },
                { name: 'Safety', what: 'Fume extraction, masks, burns training.', spec: 'Workplace air tested quarterly.' },
            ],
            build: [
                { title: 'Test the recipe', detail: 'Lab-test strength and water absorption with local plastic and sand.' },
                { title: 'Set up drop-off points', detail: 'Recruit collectors, set a fair price, pay by mobile money.' },
                { title: 'Fit out the workshop', detail: 'Install machines with fume extraction; train the team.' },
                { title: 'Win first buyers', detail: 'Schools and city paths first; publish test results.' },
                { title: 'Share the design', detail: 'Publish the recipe, molds and test data under an open license.' },
            ],
        },
        budget: {
            capex: [
                c('Industrial shredder', 1, 'machine', 18000),
                c('Washing line', 1, 'line', 8000),
                c('Heated mixer with fume extraction', 1, 'machine', 22000),
                c('Hydraulic press and paver molds', 1, 'set', 15000),
                c('Collection truck or cargo tricycle', 1, 'vehicle', 12000),
                c('Drop-off points (scale and shelter)', 6, 'points', 1500),
                c('Workshop fit-out', 1, 'workshop', 30000, FIXED),
                c('Safety gear and first aid', 1, 'set', 9000, FIXED),
            ],
            opex: [
                o('Payments to collectors ($0.15 per kg)', 30000),
                o('Workshop team (10 people)', 36000),
                o('Electricity', 18000),
                o('Sand', 7000),
                o('Rent', 6000, FIXED),
                o('Machine maintenance', 5000),
                o('Manager', 9000, FIXED),
            ],
        },
        income: [
            inc('Paver and block sales', 'earned', [46000, 81000, 116000, 116000, 116000]),
            inc('Waste diversion payments (city or producer scheme)', 'public', [8000, 8000, 8000, 8000, 8000]),
            inc('Startup and climate grants', 'grant', [40000, 20000, 0, 0, 0], FIXED),
        ],
        startup: [{ source: 'Impact investors and climate grants', share: 0.6 }, { source: 'City or producer responsibility scheme', share: 0.25 }, { source: 'Founders and community', share: 0.15 }],
        timeline: [
            { when: 'Months 1-2', title: 'Recipe testing', detail: 'Strength tests at a local university lab.' },
            { when: 'Months 3-5', title: 'Workshop', detail: 'Machines in, team trained.' },
            { when: 'Month 6', title: 'First pavers sold', detail: 'School path pilot.' },
            { when: 'Year 2', title: 'Full shifts', detail: 'Two shifts; 200 tonnes a year.' },
            { when: 'Years 3-5', title: 'Copy it', detail: 'Open playbook lets other towns open workshops.' },
        ],
        risks: [
            { risk: 'Toxic fumes', mitigation: 'Only PE and PP; fume extraction; air tests.' },
            { risk: 'Microplastics as pavers wear', mitigation: 'Use for low-wear paths first; publish abrasion tests; research binders.' },
            { risk: 'Builders distrust the product', mitigation: 'Independent strength certificates; free pilot paths.' },
        ],
        kpis: ['Tonnes processed', 'Collector income', 'Compressive strength (MPa) per batch', 'Square meters sold', 'Workplace air tests passed'],
        team: [{ role: 'Workshop crew', count: 10 }, { role: 'Manager', count: 1 }, { role: 'Collectors (independent)', count: 60 }, { role: 'Materials engineer (adviser)', count: 1 }],
        audiences: ['builder', 'maker', 'organizer', 'researcher', 'funder'],
        tags: ['plastic', 'recycling', 'building materials', 'waste pickers', 'invention'],
        sources: [
            { label: 'Precious Plastic starter kits (open machines)', url: 'https://preciousplastic.com/starterkits/buy' },
            { label: 'World Bank: a Kenyan maker turning plastic into pavers', url: 'https://www.worldbank.org/en/news/feature/2021/03/11/battling-kenya-plastic-waste-young-kenyan-woman-transforming-waste-into-sustainable-and-affordable-building-materials' },
            { label: 'MIT Solve: Gjenge pavers', url: 'https://solve.mit.edu/solutions/83169' },
        ],
    },

    // ------------------------------------------------------------------ invention: farm robot
    {
        slug: 'open-farm-robots',
        ideaTitle: 'Open-Source Farm Robots',
        title: 'Open-source weeding robot',
        kind: 'invention', theme: 'tech', category: 'robotics', icon: '🦾',
        tagline: 'A solar weeding robot small farms can build, repair and improve themselves, for a fraction of commercial prices.',
        readiness: { level: 'Prototype', note: 'Open farm robots such as Acorn and FarmBot exist; a field-ready open weeder for small vegetable farms is still being proven.' },
        place: '10 small vegetable farms with 2 partner makerspaces',
        scale: { unit: 'robots', one: 'robot', base: 10, min: 2, max: 200, step: 2 },
        summary: 'A four-wheel, solar-charged rover drives crop rows with RTK GPS, spots weeds with a camera and removes them mechanically, with no chemicals. Makerspaces build the robots from an open bill of materials and teach farmers to repair them. Every improvement is shared back to the open design.',
        why: [
            'Hand weeding is one of the biggest costs on small organic farms.',
            'Commercial weeding robots are priced for very large farms.',
            'Open hardware means farmers can fix and adapt their own machines.',
        ],
        outcomes: [
            { label: 'Farms using a robot', perUnit: 1 },
            { label: 'Hours of hand weeding saved a season', perUnit: 300 },
            { label: 'Herbicide used (liters)', fixed: 0 },
        ],
        blueprint: {
            flow: ['Solar canopy + battery', 'In-wheel motor drive', 'RTK GPS + camera', 'Onboard computer (weed detection)', 'Mechanical weeding tool', 'Farmer app (rows, schedules)', 'Shared open designs'],
            components: [
                { name: 'Chassis and drive', what: 'Aluminum frame with four in-wheel motors; adjustable track width.', spec: 'Fits 1.2-1.8 m beds; 15 km/h max.', open: { label: 'Twisted Fields Acorn (open design)', url: 'https://twistedfields.readthedocs.io' } },
                { name: 'Navigation', what: 'RTK GPS for centimeter accuracy along rows.', spec: 'Base station shared by nearby farms.' },
                { name: 'Weed detection', what: 'Camera and open machine-learning model tell crop from weed.', spec: 'Edge computer; model trained on shared, labeled farm photos.', build: 'weed-photo-labeler' },
                { name: 'Weeding tool', what: 'Finger weeders and a small hoe that move in and out around crops.', spec: 'No sprays, no lasers.' },
                { name: 'Power', what: 'Solar canopy charges the battery while working.', spec: '48 V LiFePO4 pack, 4-6 hours a charge.' },
                { name: 'Garden-scale sibling', what: 'For backyards and school gardens, a gantry robot plants, waters and weeds.', spec: 'FarmBot is open source with a published bill of materials.', open: { label: 'FarmBot Genesis bill of materials', url: 'https://genesis.farm.bot/v1.7/bom' } },
            ],
            build: [
                { title: 'Fork the open design', detail: 'Start from an existing open rover; adapt to local bed sizes.' },
                { title: 'Build 2 prototypes', detail: 'At the partner makerspaces with farmer input.' },
                { title: 'Train the weed model', detail: 'Farmers upload and label photos with the shared labeler.' },
                { title: 'Field trials', detail: 'Two seasons on 10 farms; measure weeding hours saved.' },
                { title: 'Kit and teach', detail: 'Sell kits at cost plus margin; repair classes at makerspaces.' },
            ],
        },
        budget: {
            capex: [
                c('Frame and in-wheel drive', 10, 'robots', 4500),
                c('RTK GPS kit', 10, 'kits', 1200),
                c('Edge computer and cameras', 10, 'sets', 1100),
                c('Weeding tools', 10, 'sets', 600),
                c('Battery and solar canopy', 10, 'sets', 2200),
                c('Wiring and electronics', 10, 'sets', 900),
                c('Design and testing engineering', 1, 'program', 120000, FIXED),
                c('Makerspace tooling (CNC, welder)', 1, 'set', 35000, FIXED),
                c('Build guides and training videos', 1, 'set', 20000, FIXED),
            ],
            opex: [
                o('Engineers and maintainers (2)', 130000, FIXED),
                o('Parts and repairs', 6000),
                o('Makerspace time', 12000, FIXED),
                o('Farm trial stipends', 10000),
            ],
        },
        income: [
            inc('Robot service fee from partner farms', 'earned', [9000, 18000, 18000, 18000, 18000]),
            inc('Kit sales margin ($2,500 a kit)', 'earned', [0, 25000, 62500, 100000, 150000], FIXED),
            inc('Sustainable farming research grants', 'grant', [150000, 120000, 80000, 40000, 0], FIXED),
        ],
        startup: [{ source: 'Agricultural research grants', share: 0.55 }, { source: 'Crowdfunding from farmers and makers', share: 0.25 }, { source: 'Makerspace and university partners (in kind)', share: 0.2 }],
        timeline: [
            { when: 'Months 1-6', title: 'Prototypes', detail: 'Two robots built and tested on one farm.' },
            { when: 'Season 1', title: 'Trials', detail: '10 robots on 10 farms.' },
            { when: 'Season 2', title: 'Improve', detail: 'Design changes from farmer feedback.' },
            { when: 'Year 3', title: 'Kits', detail: 'Kits for sale; makerspace build classes.' },
            { when: 'Years 4-5', title: 'Spread', detail: 'Regional builders in other countries.' },
        ],
        risks: [
            { risk: 'Weed model hurts crops', mitigation: 'Conservative settings; farmer approves each new model.' },
            { risk: 'Too fiddly to maintain', mitigation: 'Standard parts, repair classes, spare kits at makerspaces.' },
            { risk: 'Theft', mitigation: 'GPS tracking; robots stored in sheds.' },
        ],
        kpis: ['Weeding hours saved per acre', 'Crop damage rate', 'Robot uptime', 'Kits built by others', 'Design contributions merged'],
        team: [{ role: 'Robotics engineer', count: 2 }, { role: 'Farmers (trial partners)', count: 10 }, { role: 'Makerspace instructors', count: 2 }, { role: 'Machine-learning volunteer', count: 2 }],
        audiences: ['maker', 'builder', 'developer', 'grower', 'researcher'],
        tags: ['robotics', 'open hardware', 'farming', 'invention'],
        sources: [
            { label: 'Twisted Fields Acorn documentation', url: 'https://twistedfields.readthedocs.io' },
            { label: 'FarmBot Genesis bill of materials', url: 'https://genesis.farm.bot/v1.7/bom' },
            { label: 'Farm Hack (open farm tools community)', url: 'https://farmhack.org' },
        ],
    },

    // ------------------------------------------------------------------ heat pumps
    {
        slug: 'heat-pumps-every-home',
        ideaTitle: 'Heat Pumps for Every Home',
        title: 'Neighborhood heat pump switch',
        kind: 'project', theme: 'planet', category: 'energy', icon: '🔥',
        tagline: 'Bulk-buy heat pumps by neighborhood, train local apprentices, and let families pay from their savings on the utility bill.',
        readiness: { level: 'Proven approach', note: 'Group-buy campaigns and on-bill repayment programs run in many US states and in Europe.' },
        place: 'One cold-climate US town where most homes heat with oil or propane: 500 homes',
        scale: { unit: 'homes', one: 'home', base: 500, min: 50, max: 10000, step: 50 },
        summary: 'A town runs one big contractor tender for cold-climate heat pumps, cutting the price through volume. Homes get air sealing first so a smaller unit does the job. Families pay nothing up front: a revolving fund pays the installer and families repay on their utility bill from the money they save on oil, propane or gas. Ten local apprentices learn the trade on the job.',
        why: [
            'Heating buildings with oil and gas is a large share of emissions in cold places.',
            'Heat pumps move 2-4 units of heat per unit of electricity.',
            'Up-front cost and too few installers are the main barriers.',
        ],
        outcomes: [
            { label: 'Homes switched', perUnit: 1 },
            { label: 'Tonnes of CO₂ avoided a year', perUnit: 2.5 },
            { label: 'dollars saved per home each year (average)', fixed: 900 },
        ],
        blueprint: {
            flow: ['Home energy check', 'Air sealing and insulation', 'Bulk-tendered cold-climate heat pump', 'Installed by contractor + apprentices', 'Revolving fund pays installer', 'Family repays on the utility bill'],
            components: [
                { name: 'Home energy check', what: 'Blower-door test and right-sizing, free to every home.', spec: 'Manual J load calculation.' },
                { name: 'Heat pump', what: 'Cold-climate air-source heat pump, ducted or ductless.', spec: 'Rated for heat at -15°F (-26°C); backup kept for the coldest days if needed.', open: { label: 'EnergySage: heat pump costs', url: 'https://www.energysage.com/heat-pumps/costs-and-benefits-air-source-heat-pumps/' } },
                { name: 'Revolving fund', what: 'Pays installers; repayments refill it for the next homes.', spec: 'Payments set below expected savings so bills fall from month one.' },
                { name: 'Apprenticeship', what: 'Ten paid apprentices learn on the job with contractors.', spec: 'Stipend plus contractor wage; certification at the end.' },
                { name: 'Savings tracker', what: 'Shows each home its energy use and savings before and after.', spec: 'Reads utility data with consent.', build: 'home-energy-tracker' },
            ],
            build: [
                { title: 'Sign up homes', detail: 'Door-knock campaign; 500 homes register interest.' },
                { title: 'Tender', detail: 'One contractor tender with fixed prices per home type.' },
                { title: 'Set up the fund', detail: 'Green bank or utility on-bill program.' },
                { title: 'Install in waves', detail: '100 homes per wave, air sealing first.' },
                { title: 'Measure savings', detail: 'Publish real savings after the first winter.' },
            ],
        },
        budget: {
            capex: [
                c('Cold-climate heat pump, installed', 500, 'homes', 14500, { source: 'EnergySage 2025-2026 install costs' }),
                c('Air sealing and insulation', 500, 'homes', 2500),
                c('Electrical panel upgrade (about 40% of homes)', 200, 'homes', 3000),
                c('Program setup and tender', 1, 'package', 60000, FIXED),
                c('Apprentice training equipment', 1, 'set', 45000, FIXED),
            ],
            opex: [
                o('Fund repayment (20 years at 5%)', 332000, { years: [166000, 332000, 332000, 332000, 332000] }),
                o('Program staff (3)', 225000, FIXED),
                o('Apprentice stipends', 80000, FIXED),
                o('Outreach', 40000, { years: [40000, 40000, 10000, 10000, 10000], scales: false }),
                o('Loan servicing', 20000),
            ],
        },
        income: [
            inc('On-bill repayments from families (about $680 a year each)', 'earned', [170000, 340000, 340000, 340000, 340000]),
            inc('Contractor program fee (2% of jobs)', 'earned', [100000, 50000, 0, 0, 0]),
            inc('Utility efficiency incentives', 'public', [50000, 50000, 50000, 50000, 50000]),
            inc('State energy office program grant', 'grant', [250000, 250000, 250000, 250000, 250000], FIXED),
        ],
        startup: [{ source: 'Green bank revolving fund', share: 0.45 }, { source: 'State and utility rebates', share: 0.45 }, { source: 'Homeowner co-pay (optional)', share: 0.1 }],
        timeline: [
            { when: 'Months 1-3', title: 'Sign-ups and tender', detail: 'Homes registered; contractors picked.' },
            { when: 'Months 4-6', title: 'Fund ready', detail: 'On-bill repayment live.' },
            { when: 'Months 6-18', title: 'Install in waves', detail: '100 homes per wave.' },
            { when: 'After winter 1', title: 'Publish savings', detail: 'Real bills before and after.' },
            { when: 'Years 2-5', title: 'Next towns', detail: 'Fund refills; copy the tender.' },
        ],
        risks: [
            { risk: 'Savings smaller than promised', mitigation: 'Repayments set below conservative savings; insulation first.' },
            { risk: 'Installer quality', mitigation: 'Commissioning checks on every install; warranty in the tender.' },
            { risk: 'Electricity prices rise', mitigation: 'Pair with community solar (see Solar Commons).' },
        ],
        kpis: ['Homes switched', 'Bill change per home', 'Repayment rate', 'Apprentices certified', 'CO₂ avoided'],
        team: [{ role: 'Program manager', count: 1 }, { role: 'Energy advisors', count: 2 }, { role: 'Apprentices', count: 10 }, { role: 'Contractors (tender)', count: 3 }],
        audiences: ['city', 'builder', 'funder', 'organizer'],
        tags: ['heat pumps', 'energy', 'buildings', 'jobs'],
        sources: [
            { label: 'EnergySage: air-source heat pump costs', url: 'https://www.energysage.com/heat-pumps/costs-and-benefits-air-source-heat-pumps/' },
            { label: 'US DOE: heat pump systems', url: 'https://www.energy.gov/energysaver/heat-pump-systems' },
        ],
    },

    // ------------------------------------------------------------------ connectivity
    {
        slug: 'community-mesh',
        ideaTitle: 'Universal Basic Connectivity',
        title: 'Community internet network',
        kind: 'project', theme: 'tech', category: 'infrastructure', icon: '📡',
        tagline: 'A neighbor-built wireless network with a public fiber link, where people pay what they can and nobody is left offline.',
        readiness: { level: 'Proven approach', note: 'Community networks like NYC Mesh, guifi.net and Detroit\'s Equitable Internet Initiative have run for years.' },
        place: 'One town or district: 2,000 homes',
        scale: { unit: 'homes', one: 'home', base: 2000, min: 200, max: 50000, step: 200 },
        summary: 'Rooftop antennas link each home to a nearby hub, and the hubs link to a supernode with a fiber line to the internet. Members pay a suggested $20 a month, and about 40% of homes pay nothing. Refurbished laptops and library classes make sure people can use it.',
        why: [
            'About a third of humanity is still offline (ITU), and many more cannot afford good service.',
            'School, jobs, health care and government services are moving online.',
            'Community networks keep money and control local.',
        ],
        outcomes: [
            { label: 'Homes connected', perUnit: 0.9 },
            { label: 'Free connections for low-income homes', perUnit: 0.36 },
            { label: 'Laptops given', perUnit: 0.3 },
        ],
        blueprint: {
            flow: ['Fiber link to the internet', 'Supernode', 'Hubs on tall buildings (1 per 150 homes)', 'Rooftop antenna on each home', 'Home Wi-Fi', 'Library digital skills lab'],
            components: [
                { name: 'Supernode', what: 'A data room with the fiber link, routers and the network\'s core.', spec: '10 Gbps uplink; open routing (BGP/OSPF).', open: { label: 'NYC Mesh network design', url: 'https://docs.nycmesh.net/networking/mesh/' } },
                { name: 'Hubs', what: 'Sector antennas on tall buildings serving about 150 homes each.', spec: 'Powered and hosted by volunteers or the building owner.' },
                { name: 'Home node', what: 'A small rooftop antenna aimed at the nearest hub, plus a home router.', spec: 'Installed in about 2 hours by a trained volunteer or paid installer.', open: { label: 'NYC Mesh: typical installs', url: 'https://wiki.mesh.nycmesh.net/link/87' } },
                { name: 'Network map', what: 'Shows nodes, hubs and coverage; neighbors check if they can join.', spec: 'Open-source map and sign-up tool.', build: 'mesh-coverage-map' },
                { name: 'Skills lab', what: 'Library classes and refurbished laptops.', spec: 'Digital skills trainers twice a week.' },
            ],
            build: [
                { title: 'Find the high points', detail: 'Survey rooftops and line of sight; sign up building owners.' },
                { title: 'Light the supernode', detail: 'Fiber contract and core routers.' },
                { title: 'Train installers', detail: 'Volunteer and paid installers learn safe rooftop work.' },
                { title: 'Connect in waves', detail: 'Hub by hub; low-income homes first.' },
                { title: 'Teach and support', detail: 'Library classes; a help line run by members.' },
            ],
        },
        budget: {
            capex: [
                c('Home node (antenna, mount, cable, router)', 2000, 'homes', 220),
                c('Hub sector antennas and power', 13, 'hubs', 6000),
                c('Supernode with fiber link', 1, 'supernode', 60000, FIXED),
                c('Core routers and servers', 1, 'set', 25000, FIXED),
                c('Refurbished laptops', 600, 'laptops', 180),
                c('Installer training and safety gear', 1, 'program', 15000, FIXED),
                c('Library skills lab', 1, 'lab', 20000, FIXED),
            ],
            opex: [
                o('Internet transit', 36000),
                o('Network technicians (3)', 165000),
                o('Hub rooftop power', 1300),
                o('Equipment replacement', 35000),
                o('Digital skills trainers (2)', 90000, FIXED),
            ],
        },
        income: [
            inc('Member contributions (suggested $20 a month)', 'members', [115000, 216000, 288000, 288000, 288000]),
            inc('Public broadband program', 'public', [150000, 150000, 150000, 50000, 50000]),
            inc('Library partnership', 'public', [30000, 30000, 30000, 30000, 30000], FIXED),
        ],
        startup: [{ source: 'Public broadband grants', share: 0.55 }, { source: 'Foundations', share: 0.25 }, { source: 'Member founding donations', share: 0.2 }],
        timeline: [
            { when: 'Months 1-3', title: 'Survey and supernode', detail: 'Rooftops mapped; fiber ordered.' },
            { when: 'Months 4-6', title: 'First hubs', detail: 'Three hubs live; first 300 homes.' },
            { when: 'Year 1', title: '800 homes', detail: 'Low-income homes first.' },
            { when: 'Year 2', title: '1,500 homes', detail: 'Member contributions cover most costs.' },
            { when: 'Year 3+', title: 'Full coverage', detail: 'Self-funding with a small public grant.' },
        ],
        risks: [
            { risk: 'Line of sight blocked', mitigation: 'More hubs; short fiber runs where needed.' },
            { risk: 'Rooftop safety', mitigation: 'Trained installers, harnesses, insurance.' },
            { risk: 'Too few paying members', mitigation: 'Clear suggested amount; business members pay more.' },
        ],
        kpis: ['Homes connected', 'Median speed', 'Uptime', 'Share of low-income homes online', 'Class attendance'],
        team: [{ role: 'Network technicians', count: 3 }, { role: 'Volunteer installers', count: 30 }, { role: 'Digital skills trainers', count: 2 }, { role: 'Coordinator', count: 1 }],
        audiences: ['developer', 'builder', 'organizer', 'city', 'educator'],
        tags: ['internet', 'mesh network', 'digital inclusion'],
        sources: [
            { label: 'NYC Mesh FAQ', url: 'https://nycmesh.net/faq' },
            { label: 'NYC Mesh network design', url: 'https://docs.nycmesh.net/networking/mesh/' },
            { label: 'ITU: Facts and Figures', url: 'https://www.itu.int/itu-d/reports/statistics/facts-figures-2025/' },
        ],
    },
];

const BY_SLUG = Object.fromEntries(FLAGSHIPS.map((f) => [f.slug, f]));
const BY_TITLE = Object.fromEntries(FLAGSHIPS.map((f) => [f.ideaTitle.toLowerCase(), f]));

export const getFlagship = (slug) => BY_SLUG[slug] || null;

/** The flagship plan for an idea, if it has one (by idea_data.flagship, else by title). */
export function flagshipForIdea(idea) {
    if (!idea) return null;
    let data = idea.idea_data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { data = null; } }
    const slug = data?.flagship || idea.flagship;
    if (slug && BY_SLUG[slug]) return BY_SLUG[slug];
    return BY_TITLE[String(idea.title || '').toLowerCase()] || null;
}

export const READINESS = {
    'Proven approach': { tone: 'go', hint: 'Working at scale somewhere today.' },
    'Proven parts': { tone: 'go', hint: 'Each part works today; combining them is new.' },
    Piloted: { tone: 'info', hint: 'Pilots exist; scale is still being proven.' },
    Prototype: { tone: 'warn', hint: 'Early builds exist; needs field proof.' },
};
