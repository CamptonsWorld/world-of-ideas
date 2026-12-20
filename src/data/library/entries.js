// The Library: open blueprints, inventions, guides, planning tools, data and
// app build briefs for a fairer, greener world. This file is the curated core;
// members can suggest more (library_suggestions), which staff approve.
//
// Fields
//   kind       guide | invention | blueprint | planning | tool | data | course | build
//   themes     theme ids from src/data/categories.js (planet, health, cities, ...)
//   audiences  who it is most useful for (see LENSES in src/utils/libraryForYou.js)
//   level      start (no experience) | build (hands-on) | expert
//   weight     1-3, how strong a pick it is; used as a tie-breaker in For You
//   url        outside links only go to the organization's own site
//   body       guides written here: sections of { h, p } or { h, list }
//   related    flagship plan slugs (src/data/library/flagships.js)

export const KINDS = [
    { id: 'guide', label: 'Guide', plural: 'Guides', icon: '📘' },
    { id: 'invention', label: 'Invention', plural: 'Inventions', icon: '🛠️' },
    { id: 'blueprint', label: 'Open blueprint', plural: 'Open blueprints', icon: '📐' },
    { id: 'planning', label: 'City planning', plural: 'City planning', icon: '🏙️' },
    { id: 'tool', label: 'Tool', plural: 'Tools', icon: '🧰' },
    { id: 'data', label: 'Data', plural: 'Data', icon: '📊' },
    { id: 'course', label: 'Course', plural: 'Courses', icon: '🎓' },
    { id: 'build', label: 'App to build', plural: 'Apps to build with TribeCode', icon: '💻' },
];
export const KIND_BY_ID = Object.fromEntries(KINDS.map((k) => [k.id, k]));

export const LEVELS = { start: 'Start here', build: 'Hands-on', expert: 'Expert' };

export const TRIBECODE_URL = 'https://tribecode.org';

const g = (id, title, summary, meta, body) => ({ id, kind: 'guide', title, summary, ...meta, body, source: 'World of Ideas', license: 'CC BY-SA 4.0' });
const x = (kind, id, title, summary, url, source, meta) => ({ id, kind, title, summary, url, source, ...meta });
const b = (id, title, summary, meta) => ({ id, kind: 'build', title, summary, source: 'World of Ideas', license: 'MIT (suggested)', level: 'build', ...meta });

export const LIBRARY = [
    // ---------------------------------------------------------------- guides written here
    g('what-is-solarpunk', 'What solarpunk means here', 'A short, practical take: technology and nature working together, owned by the people who use it.', {
        themes: ['planet', 'culture', 'community'], audiences: ['learner', 'educator', 'organizer', 'maker'], level: 'start', weight: 3, tags: ['solarpunk', 'intro'],
    }, [
        { h: 'The short version', p: 'Solarpunk is a picture of the future worth building: clean energy, abundant food, green cities and strong communities, made with tools that ordinary people can understand, repair and own. It is hopeful, but it is about doing, not dreaming.' },
        { h: 'Three tests we use', list: ['Does it make life better for people with the least?', 'Can a community build, fix and govern it themselves?', 'Does it leave nature richer than before?'] },
        { h: 'What it is not', p: 'It is not a look (glass towers with plants on them) or a product to buy. A repair café, a food forest or a neighborhood solar co-op is more solarpunk than any gadget.' },
        { h: 'Where to start', list: ['Pick one flagship plan near your interests and read its blueprint.', 'Join a club working on it, or start one in your town.', 'Fork a blueprint and adapt it to your place.'] },
    ]),
    g('read-a-flagship-plan', 'How to read a flagship plan', 'What the blueprint, budget and five-year numbers mean, and how to adapt them to your town.', {
        themes: ['economy', 'community'], audiences: ['organizer', 'funder', 'city', 'learner'], level: 'start', weight: 3, tags: ['budget', 'financials', 'planning'],
    }, [
        { h: 'Planning estimates, not quotes', p: 'Every number is a rounded estimate for the pilot place named, from published costs (sources are listed on each plan). Prices differ a lot by country and year. Before raising money, get three local quotes for the biggest lines.' },
        { h: 'Start-up vs running costs', p: 'Start-up costs are paid once: equipment, building, training. Running costs repeat every year: pay, supplies, repairs. Many projects fail because they raise money for the first and forget the second.' },
        { h: 'The size slider', p: 'Lines that grow with size (bikes per hub, panels per home) change when you move the slider. Fixed lines (a manager, an app) do not. That is why cost per person usually falls as a plan grows.' },
        { h: 'Raise up front', p: 'This is the start-up cost plus a reserve big enough to cover the worst year before income catches up. If you raise less, plan a smaller pilot.' },
        { h: 'Take it with you', list: ['Download the budget and financials sheets (CSV) and open them in Excel, Numbers or Google Sheets (File > Import).', 'Change the numbers to local quotes.', 'Post your version as a fork of the idea so others can learn from it.'] },
    ]),
    g('ninety-day-pilot', 'The 90-day pilot playbook', 'Turn an idea into a small, real test in three months, with a budget you can raise from neighbors.', {
        themes: ['community', 'economy'], audiences: ['organizer', 'maker', 'learner', 'builder'], level: 'start', weight: 3, tags: ['pilot', 'getting started'],
    }, [
        { h: 'Shrink it', p: 'Pick the smallest version that still tests the riskiest part. Not "end hunger in the city" but "rescue food from 5 shops to 1 pantry for 8 weeks".' },
        { h: 'Write one sentence of success', p: 'For example: "By day 90, 2,000 lb of food rescued and 80 households served each week." Measure it from day one.' },
        { h: 'Weeks 1-3: people', list: ['Find 3-5 committed people with different skills.', 'Talk to 20 people who would use it. Write down their words.', 'Agree who decides what.'] },
        { h: 'Weeks 4-10: run it', list: ['Launch before it feels ready.', 'Meet weekly for 30 minutes: what worked, what broke, what next.', 'Post progress on the idea page so others can join.'] },
        { h: 'Weeks 11-13: decide', p: 'Keep going, change course or stop. All three are good outcomes if you write down what you learned and share it.' },
    ]),
    g('open-licenses-hardware', 'Open licenses for plans and hardware', 'How to share a design so anyone can build it, and improvements come back to everyone.', {
        themes: ['tech', 'civic'], audiences: ['maker', 'developer', 'researcher', 'builder'], level: 'build', weight: 2, tags: ['licenses', 'open source', 'open hardware'],
    }, [
        { h: 'Pick by goal', list: ['Want any use, including commercial, with credit? CC BY 4.0 for documents, MIT for code, CERN-OHL-P for hardware.', 'Want improvements shared back? CC BY-SA 4.0 for documents, GPL or AGPL for code, CERN-OHL-S for hardware.', 'Keep the brand name separate: licenses cover the design, not your name or logo.'] },
        { h: 'What makes hardware truly open', p: 'Publish the source files (CAD, schematics), a bill of materials with part numbers, assembly steps and test results. A PDF of a drawing alone is not enough to build from.' },
        { h: 'Certify it', p: 'The Open Source Hardware Association runs a free certification so others can trust the design is open.' },
        { h: 'On World of Ideas', p: 'Ideas default to CC BY 4.0. Forks of share-alike ideas stay share-alike. See the Field Guide chapter on licenses.' },
    ]),
    g('repair-cafe-start', 'Start a repair café', 'One Saturday a month, neighbors fix each other\'s things. Here is how to run the first one.', {
        themes: ['community', 'planet'], audiences: ['organizer', 'maker', 'learner', 'educator'], level: 'start', weight: 2, tags: ['repair', 'circular economy', 'events'], related: [],
    }, [
        { h: 'You need', list: ['A free room with tables and power (library, church hall, school).', '4-6 fixers: electronics, sewing, bikes, furniture.', 'A greeter with a sign-in sheet that records what came in and whether it was fixed.', 'Basic tools, extension leads, a first aid kit.'] },
        { h: 'Rules that keep it safe', list: ['The owner stays with their item and helps fix it.', 'No microwaves or anything with gas.', 'Fixers can say no.', 'A sign that says repairs are at the owner\'s risk.'] },
        { h: 'After the first one', p: 'Share your fix rate (often 60-70%) and the kilograms kept out of the bin. Those numbers win you a room, sponsors and more fixers.' },
        { h: 'Go further', p: 'The Repair Café Foundation offers a starter kit, and iFixit has free repair guides for thousands of devices.' },
    ]),
    g('rainwater-drylands', 'Rainwater harvesting for hot, dry cities', 'Slow, spread and sink the rain so trees grow without extra water. Written with desert cities like Phoenix in mind.', {
        themes: ['planet', 'cities'], audiences: ['grower', 'builder', 'organizer', 'city'], level: 'start', weight: 2, tags: ['water', 'desert', 'trees'], related: ['cool-cities'],
    }, [
        { h: 'The idea', p: 'In a dry city most rain runs off roofs and streets into drains. Small earthworks send it into the soil around trees instead, so they need far less piped water.' },
        { h: 'Three moves', list: ['Slow it: rock check dams and curb cuts.', 'Spread it: shallow, mulched basins around trees.', 'Sink it: plant where the water collects.'] },
        { h: 'Numbers to know', p: 'One inch of rain on 1,000 square feet of roof is about 620 gallons (2,350 liters). A small house roof can water several trees.' },
        { h: 'Check first', p: 'Call before you dig for buried lines, keep basins 10 feet from foundations, and check local rules on curb cuts and tanks.' },
    ]),
    g('food-forest-layers', 'Plan a food forest: the seven layers', 'Design a planting that feeds people for decades and mostly looks after itself.', {
        themes: ['health', 'planet'], audiences: ['grower', 'organizer', 'learner', 'educator'], level: 'start', weight: 2, tags: ['food forest', 'permaculture', 'trees'], related: ['zero-hunger-grid'],
    }, [
        { h: 'The layers', list: ['Canopy: large fruit and nut trees.', 'Small trees: dwarf fruit, nitrogen fixers.', 'Shrubs: berries, currants.', 'Herbs: perennials and herbs that feed insects.', 'Ground cover: strawberries, clover.', 'Roots: garlic, comfrey, potatoes.', 'Vines: grapes, beans, kiwi.'] },
        { h: 'Plan on paper first', p: 'Map sun, water and wind. Space trees for their full size. Put paths where people will actually walk.' },
        { h: 'The first three years', p: 'Sheet-mulch with cardboard and wood chips, plant in the dormant season, water young trees deeply and often. Expect small harvests in year two and real ones from year four.' },
        { h: 'Keep it public', p: 'Agree with the landowner who may pick, how harvests are shared, and who keeps it tidy. Signs help neighbors feel it is theirs.' },
    ]),
    g('heat-sensor-mapping', 'Map street heat with cheap sensors', 'Find the hottest blocks in your city with a few hundred dollars of sensors and volunteers.', {
        themes: ['cities', 'tech'], audiences: ['maker', 'researcher', 'organizer', 'city', 'learner'], level: 'build', weight: 2, tags: ['heat', 'sensors', 'citizen science'], related: ['cool-cities'],
    }, [
        { h: 'Kit', list: ['Temperature and humidity loggers in a white, vented shield (radiation shields matter more than the sensor).', 'Cable ties for mounting at about 2 m on poles, with permission.', 'A shared spreadsheet or the open heat map app.'] },
        { h: 'Method', list: ['Put one sensor per block, plus one in a park as a reference.', 'Log every 10 minutes from June to September.', 'Compare afternoon highs and night lows; nights matter most for health.'] },
        { h: 'Make it count', p: 'Overlay your results on tree canopy and income maps (Tree Equity Score is a good start) and bring the map to the city council.' },
    ]),
    g('energy-coop-first-90', 'Start an energy co-op: the first 90 days', 'Steps to go from a few neighbors to a legal co-op ready to install solar.', {
        themes: ['planet', 'economy', 'community'], audiences: ['organizer', 'funder', 'builder', 'city'], level: 'build', weight: 2, tags: ['solar', 'co-op', 'energy'], related: ['solar-commons'],
    }, [
        { h: 'Weeks 1-4', list: ['Gather 10 founding households.', 'Read your state or country rules on community solar and co-ops.', 'Ask the utility how interconnection works and how long it takes.'] },
        { h: 'Weeks 5-8', list: ['Pick a legal form (energy co-op or community benefit society).', 'Draft bylaws: one member, one vote.', 'Get a free roof survey with a tool like PVWatts and a local installer.'] },
        { h: 'Weeks 9-13', list: ['Hold a founding meeting; elect a board.', 'Sell founding shares.', 'Apply for grants and talk to a green bank or credit union.'] },
        { h: 'Use the flagship', p: 'The Solar Commons plan has a full budget and loan model you can adapt.' },
    ]),
    g('tool-library-start', 'Open a neighborhood tool library', 'Lend drills, ladders and tents like library books. Less buying, more doing.', {
        themes: ['community', 'planet'], audiences: ['organizer', 'learner', 'maker'], level: 'start', weight: 1, tags: ['sharing', 'library of things'],
    }, [
        { h: 'Start small', p: 'Fifty donated tools on shelves in a library, school or shed is enough. Ask neighbors what they would borrow most.' },
        { h: 'Run it', list: ['Members sign a simple agreement and give a contact.', 'Track loans with free lending software or a spreadsheet.', 'Open two fixed times a week with volunteers.', 'Check tools when they come back; retire unsafe ones.'] },
        { h: 'Pair it', p: 'A tool library and a repair café in the same place feed each other.' },
    ]),
    g('compost-block-scale', 'Compost at block scale', 'Turn a block\'s food scraps into soil for its gardens, without smell or rats.', {
        themes: ['planet', 'health', 'community'], audiences: ['grower', 'organizer', 'learner'], level: 'start', weight: 1, tags: ['compost', 'soil', 'waste'], related: ['zero-hunger-grid'],
    }, [
        { h: 'The recipe', p: 'About two to three parts "browns" (wood chips, leaves, cardboard) to one part "greens" (food scraps), kept as damp as a wrung-out sponge.' },
        { h: 'Set-up', list: ['Three-bay wooden bins with hardware-cloth floors keep rodents out.', 'A locked scraps drop-off with a browns bin next to it.', 'A volunteer rota to turn the pile weekly.'] },
        { h: 'Avoid', list: ['Meat, dairy and oils in open systems.', 'Piles that are too wet (smell) or too dry (nothing happens).'] },
    ]),

    // ---------------------------------------------------------------- inventions (open hardware)
    x('invention', 'gvcs', 'Global Village Construction Set', 'Open designs for 50 industrial machines a small community needs, from a tractor to a brick press, by Open Source Ecology.', 'https://www.opensourceecology.org', 'Open Source Ecology', { themes: ['tech', 'planet', 'economy'], audiences: ['maker', 'builder', 'grower'], level: 'expert', weight: 3, license: 'CC BY-SA', tags: ['machines', 'tractor', 'brick press'] }),
    x('invention', 'precious-plastic', 'Precious Plastic machines', 'Open-source shredder, extruder, injection and sheet press machines for small plastic recycling workshops.', 'https://preciousplastic.com', 'Precious Plastic', { themes: ['planet', 'tech'], audiences: ['maker', 'builder', 'organizer'], level: 'build', weight: 3, tags: ['plastic', 'recycling', 'machines'], related: ['plastic-to-bricks'] }),
    x('invention', 'farmbot', 'FarmBot', 'Open-source gantry robot that plants, waters and weeds a garden bed, run from a web app. Full bill of materials published.', 'https://farm.bot', 'FarmBot', { themes: ['tech', 'health'], audiences: ['maker', 'grower', 'educator', 'developer'], level: 'build', weight: 2, tags: ['robotics', 'gardening'], related: ['open-farm-robots'] }),
    x('invention', 'acorn-rover', 'Acorn farming rover', 'Open-source, solar-powered four-wheel rover for small farms, with published electronics and software.', 'https://twistedfields.readthedocs.io', 'Twisted Fields', { themes: ['tech', 'health'], audiences: ['maker', 'grower', 'developer', 'researcher'], level: 'expert', weight: 2, tags: ['robotics', 'farming'], related: ['open-farm-robots'] }),
    x('invention', 'biosand-filter', 'Biosand water filter', 'A concrete household filter that removes most germs and turbidity using sand and a natural biological layer. Free manuals and costing sheets.', 'https://washresources.cawst.org', 'CAWST', { themes: ['health', 'planet'], audiences: ['builder', 'organizer', 'maker', 'researcher'], level: 'build', weight: 3, tags: ['water', 'filter'], related: ['clean-water-commons'] }),
    x('invention', 'openflexure', 'OpenFlexure Microscope', 'A 3D-printable lab-grade microscope used in clinics and schools, with automated scanning.', 'https://openflexure.org', 'OpenFlexure', { themes: ['health', 'learning', 'tech'], audiences: ['maker', 'researcher', 'educator'], level: 'build', weight: 2, tags: ['microscope', '3d printing', 'diagnostics'] }),
    x('invention', 'enable-hands', 'e-NABLE 3D-printed hands', 'Free designs for 3D-printed prosthetic hands and a volunteer network that makes them for children and adults.', 'https://enablingthefuture.org', 'e-NABLE', { themes: ['health', 'community'], audiences: ['maker', 'learner', 'educator'], level: 'build', weight: 2, tags: ['prosthetics', '3d printing'] }),
    x('invention', 'libre-solar', 'Libre Solar electronics', 'Open-hardware charge controllers and battery management systems for DC solar systems and microgrids.', 'https://libre.solar', 'Libre Solar', { themes: ['planet', 'tech'], audiences: ['maker', 'builder', 'developer'], level: 'expert', weight: 2, tags: ['solar', 'batteries', 'electronics'], related: ['solar-commons'] }),
    x('invention', 'meshtastic', 'Meshtastic', 'Cheap LoRa radios that send text messages for kilometers with no phone network, for disasters and off-grid places.', 'https://meshtastic.org', 'Meshtastic', { themes: ['tech', 'community'], audiences: ['maker', 'developer', 'organizer'], level: 'build', weight: 2, tags: ['radio', 'disaster', 'off-grid'], related: ['community-mesh'] }),
    x('invention', 'air-sensor', 'DIY air quality sensor', 'Build a fine-dust sensor for about $40 and add it to a global open map of air quality.', 'https://sensor.community', 'Sensor.Community', { themes: ['health', 'cities', 'tech'], audiences: ['maker', 'learner', 'researcher', 'educator'], level: 'start', weight: 2, tags: ['air quality', 'citizen science'] }),
    x('invention', 'openenergymonitor', 'OpenEnergyMonitor', 'Open hardware and software to monitor home energy use, solar output and heat pump performance.', 'https://openenergymonitor.org', 'OpenEnergyMonitor', { themes: ['planet', 'tech'], audiences: ['maker', 'developer', 'builder', 'researcher'], level: 'build', weight: 2, tags: ['energy', 'monitoring', 'heat pumps'], related: ['heat-pumps-every-home', 'solar-commons'] }),
    x('invention', 'solar-cookers', 'Solar cookers', 'Box, panel and parabolic cookers that cook with sunlight; free plans and guidance on safe use.', 'https://www.solarcookers.org', 'Solar Cookers International', { themes: ['planet', 'health'], audiences: ['maker', 'learner', 'educator', 'organizer'], level: 'start', weight: 1, tags: ['cooking', 'solar'] }),
    x('invention', 'os-medical', 'Open Source Medical Supplies', 'A library of open designs for medical supplies that local makers can produce in a crisis.', 'https://opensourcemedicalsupplies.org', 'Open Source Medical Supplies', { themes: ['health', 'tech'], audiences: ['maker', 'researcher'], level: 'build', weight: 1, tags: ['medical', 'crisis'] }),

    // ---------------------------------------------------------------- open blueprints and knowledge bases
    x('blueprint', 'wikihouse', 'WikiHouse', 'An open building system: digitally cut timber parts that a small team can assemble into an energy-efficient home.', 'https://www.wikihouse.cc', 'WikiHouse', { themes: ['cities', 'tech'], audiences: ['builder', 'maker', 'city', 'organizer'], level: 'build', weight: 3, tags: ['housing', 'building system'], related: ['community-land-trust'] }),
    x('blueprint', 'appropedia', 'Appropedia', 'A wiki of sustainability and appropriate-technology projects, how-tos and designs, written by thousands of contributors.', 'https://www.appropedia.org', 'Appropedia', { themes: ['planet', 'tech', 'learning'], audiences: ['maker', 'learner', 'builder', 'researcher', 'educator'], level: 'start', weight: 3, tags: ['wiki', 'appropriate technology'] }),
    x('blueprint', 'low-tech-magazine', 'Low-tech Magazine', 'Deeply researched articles on old and new low-energy technology, from bike generators to thermal storage. Runs on a solar-powered server.', 'https://www.lowtechmagazine.com', 'Low-tech Magazine', { themes: ['planet', 'tech', 'learning'], audiences: ['learner', 'maker', 'researcher'], level: 'start', weight: 2, tags: ['low-tech', 'energy'] }),
    x('blueprint', 'farm-hack', 'Farm Hack', 'A community where farmers share open designs for the tools they build and modify themselves.', 'https://farmhack.org', 'Farm Hack', { themes: ['health', 'tech'], audiences: ['grower', 'maker'], level: 'build', weight: 2, tags: ['farm tools'], related: ['open-farm-robots'] }),
    x('blueprint', 'practical-action', 'Practical Action answers', 'Free technical briefs on water, energy, food processing and low-cost building for low-income places.', 'https://practicalaction.org', 'Practical Action', { themes: ['planet', 'health', 'economy'], audiences: ['builder', 'organizer', 'researcher'], level: 'build', weight: 2, tags: ['development', 'technical briefs'] }),
    x('blueprint', 'e4c', 'Engineering for Change solutions library', 'Searchable library of tested products and designs for water, energy, health and housing in low-resource settings.', 'https://www.engineeringforchange.org', 'Engineering for Change', { themes: ['tech', 'health', 'planet'], audiences: ['researcher', 'builder', 'funder'], level: 'build', weight: 2, tags: ['engineering', 'solutions'] }),
    x('blueprint', 'asknature', 'AskNature', 'Thousands of strategies from living things, organized by the problem they solve, for biomimicry design.', 'https://asknature.org', 'Biomimicry Institute', { themes: ['planet', 'tech', 'learning'], audiences: ['maker', 'researcher', 'educator', 'learner'], level: 'start', weight: 2, tags: ['biomimicry', 'design'] }),
    x('blueprint', 'harvesting-rainwater', 'Harvesting Rainwater for Drylands', 'Brad Lancaster\'s guides to water-harvesting earthworks and street trees in desert cities.', 'https://www.harvestingrainwater.com', 'Brad Lancaster', { themes: ['planet', 'cities'], audiences: ['grower', 'builder', 'organizer', 'city'], level: 'start', weight: 2, tags: ['water', 'desert'], related: ['cool-cities'] }),
    x('blueprint', 'watershed-mg', 'Watershed Management Group', 'Desert-city green infrastructure programs, classes and how-tos from Tucson.', 'https://watershedmg.org', 'Watershed Management Group', { themes: ['planet', 'cities'], audiences: ['grower', 'organizer', 'city', 'learner'], level: 'start', weight: 1, tags: ['water', 'green infrastructure', 'desert'], related: ['cool-cities'] }),
    x('blueprint', 'ifixit', 'iFixit repair guides', 'Free, step-by-step repair guides for phones, laptops, appliances and more, written by a community of fixers.', 'https://www.ifixit.com', 'iFixit', { themes: ['planet', 'community'], audiences: ['maker', 'learner', 'organizer'], level: 'start', weight: 2, tags: ['repair'] }),
    x('blueprint', 'repair-cafe', 'Repair Café Foundation', 'Starter kit and network for running free repair meetups; thousands run worldwide.', 'https://www.repaircafe.org', 'Repair Café Foundation', { themes: ['community', 'planet'], audiences: ['organizer', 'maker'], level: 'start', weight: 2, tags: ['repair', 'events'] }),
    x('blueprint', 'hesperian', 'Hesperian Health Guides', 'Free, plain-language health guides such as "Where There Is No Doctor", used by community health workers worldwide.', 'https://hesperian.org', 'Hesperian', { themes: ['health', 'learning'], audiences: ['organizer', 'learner', 'educator'], level: 'start', weight: 3, tags: ['health', 'community health'], related: ['health-every-village'] }),
    x('blueprint', 'osseeds', 'Open Source Seed Initiative', 'Seed varieties pledged to stay free to use, save and breed, so seeds remain a commons.', 'https://osseeds.org', 'OSSI', { themes: ['health', 'planet'], audiences: ['grower', 'researcher'], level: 'start', weight: 1, tags: ['seeds'] }),
    x('blueprint', 'seed-savers', 'Seed Savers Exchange', 'A seed bank and exchange keeping heirloom varieties alive, with seed-saving guides.', 'https://www.seedsavers.org', 'Seed Savers Exchange', { themes: ['health', 'planet'], audiences: ['grower', 'learner'], level: 'start', weight: 1, tags: ['seeds', 'heirloom'] }),
    x('blueprint', 'oshwa', 'Open Source Hardware Association', 'The definition of open hardware and a free certification for designs that meet it.', 'https://www.oshwa.org', 'OSHWA', { themes: ['tech', 'civic'], audiences: ['maker', 'developer', 'researcher'], level: 'build', weight: 1, tags: ['open hardware', 'licenses'] }),
    x('blueprint', 'fablabs', 'Fab Lab network', 'Find a digital fabrication lab near you: laser cutters, CNC and 3D printers open to the community.', 'https://www.fablabs.io', 'Fab Foundation', { themes: ['tech', 'learning'], audiences: ['maker', 'learner', 'educator'], level: 'start', weight: 1, tags: ['makerspace', 'fabrication'] }),

    // ---------------------------------------------------------------- city planning
    x('planning', 'nacto', 'NACTO street design guides', 'Street design guides used by cities to make streets safe for walking, cycling and transit.', 'https://nacto.org', 'NACTO', { themes: ['cities'], audiences: ['city', 'organizer', 'builder'], level: 'build', weight: 3, tags: ['streets', 'transport'] }),
    x('planning', 'streetmix', 'Streetmix', 'Design a street cross-section in your browser: lanes, trees, bike paths and sidewalks.', 'https://streetmix.net', 'Streetmix', { themes: ['cities'], audiences: ['organizer', 'city', 'learner', 'educator'], level: 'start', weight: 2, tags: ['streets', 'design tool'] }),
    x('planning', 'abstreet', 'A/B Street', 'An open-source traffic simulation game that lets you test changes to real city streets.', 'https://a-b-street.github.io/docs/software/abstreet.html', 'A/B Street', { themes: ['cities', 'tech'], audiences: ['city', 'developer', 'learner'], level: 'build', weight: 1, tags: ['traffic', 'simulation'] }),
    x('planning', 'strong-towns', 'Strong Towns', 'Ideas and tools for financially resilient towns: small, incremental development over big projects.', 'https://www.strongtowns.org', 'Strong Towns', { themes: ['cities', 'economy'], audiences: ['city', 'organizer'], level: 'start', weight: 2, tags: ['land use', 'municipal finance'] }),
    x('planning', 'pps', 'Project for Public Spaces', 'Placemaking guides: how to turn streets, parks and squares into places people love.', 'https://www.pps.org', 'Project for Public Spaces', { themes: ['cities', 'community'], audiences: ['organizer', 'city'], level: 'start', weight: 2, tags: ['placemaking', 'public space'] }),
    x('planning', 'grounded-solutions', 'Community land trust toolkits', 'Model ground leases, resale formulas and start-up guides for community land trusts.', 'https://groundedsolutions.org/strengthening-neighborhoods/community-land-trusts', 'Grounded Solutions Network', { themes: ['cities', 'economy'], audiences: ['organizer', 'city', 'funder'], level: 'build', weight: 2, tags: ['housing', 'land trust'], related: ['community-land-trust'] }),
    x('planning', 'participatory-budgeting', 'Participatory budgeting', 'Guides and support for letting residents decide directly how to spend part of a public budget.', 'https://www.participatorybudgeting.org', 'Participatory Budgeting Project', { themes: ['civic', 'cities'], audiences: ['city', 'organizer'], level: 'start', weight: 2, tags: ['democracy', 'budgets'] }),
    x('planning', 'decidim', 'Decidim', 'Free, open-source platform for participatory democracy, used by Barcelona and hundreds of cities.', 'https://decidim.org', 'Decidim', { themes: ['civic', 'tech'], audiences: ['city', 'developer', 'organizer'], level: 'build', weight: 2, tags: ['democracy', 'platform'] }),
    x('planning', 'tree-equity', 'Tree Equity Score', 'Block-level scores showing where tree cover is missing in US cities and what it would take to fix.', 'https://www.treeequityscore.org', 'American Forests', { themes: ['cities', 'planet'], audiences: ['city', 'organizer', 'researcher'], level: 'start', weight: 2, tags: ['trees', 'heat', 'equity'], related: ['cool-cities'] }),
    x('planning', 'itree', 'i-Tree', 'Free tools from the US Forest Service that estimate the benefits of trees: shade, stormwater, air quality.', 'https://www.itreetools.org', 'USDA Forest Service', { themes: ['cities', 'planet'], audiences: ['city', 'researcher', 'grower'], level: 'build', weight: 1, tags: ['trees', 'ecosystem services'], related: ['cool-cities'] }),

    // ---------------------------------------------------------------- tools
    x('tool', 'osm', 'OpenStreetMap', 'The free, editable map of the world. Map your neighborhood\'s trees, taps and paths for everyone to use.', 'https://www.openstreetmap.org', 'OpenStreetMap', { themes: ['tech', 'cities', 'community'], audiences: ['developer', 'learner', 'organizer', 'researcher'], level: 'start', weight: 3, tags: ['maps', 'open data'] }),
    x('tool', 'hot', 'Humanitarian OpenStreetMap Team', 'Volunteer mapping for disaster response and development; anyone can help from a laptop.', 'https://www.hotosm.org', 'HOT', { themes: ['tech', 'community'], audiences: ['learner', 'developer', 'organizer'], level: 'start', weight: 2, tags: ['maps', 'disaster', 'volunteering'] }),
    x('tool', 'qgis', 'QGIS', 'Free, professional mapping and spatial analysis software.', 'https://qgis.org', 'QGIS', { themes: ['tech', 'cities'], audiences: ['researcher', 'city', 'developer'], level: 'expert', weight: 1, tags: ['GIS', 'maps'] }),
    x('tool', 'kobo', 'KoboToolbox', 'Free survey tool that works offline on phones, built for field data in tough places.', 'https://www.kobotoolbox.org', 'KoboToolbox', { themes: ['tech', 'community'], audiences: ['organizer', 'researcher'], level: 'start', weight: 2, tags: ['surveys', 'field data'] }),
    x('tool', 'pvwatts', 'PVWatts calculator', 'Estimate how much power a solar array will make anywhere. Free, from the US national lab formerly called NREL.', 'https://pvwatts.nlr.gov', 'National Laboratory of the Rockies (formerly NREL)', { themes: ['planet', 'tech'], audiences: ['builder', 'organizer', 'learner'], level: 'start', weight: 2, tags: ['solar', 'calculator'], related: ['solar-commons'] }),
    x('tool', 'sam', 'System Advisor Model (SAM)', 'Free, open-source national lab software for detailed performance and finance models of solar, wind and storage projects.', 'https://github.com/NREL/SAM', 'US national lab (formerly NREL)', { themes: ['planet', 'economy'], audiences: ['researcher', 'funder', 'builder'], level: 'expert', weight: 1, tags: ['energy', 'finance model'], related: ['solar-commons'] }),
    x('tool', 'global-solar-atlas', 'Global Solar Atlas', 'Solar resource maps for every country, free from the World Bank.', 'https://globalsolaratlas.info', 'World Bank / Solargis', { themes: ['planet'], audiences: ['researcher', 'builder', 'funder'], level: 'start', weight: 1, tags: ['solar', 'maps'] }),
    x('tool', 'cht', 'Community Health Toolkit', 'Open-source software for community health workers, used by millions of people in many countries.', 'https://communityhealthtoolkit.org', 'Medic and partners', { themes: ['health', 'tech'], audiences: ['developer', 'organizer', 'researcher'], level: 'build', weight: 2, tags: ['health', 'mobile'], related: ['health-every-village'] }),
    x('tool', 'dhis2', 'DHIS2', 'Open-source health information system used by ministries of health in many countries.', 'https://dhis2.org', 'University of Oslo', { themes: ['health', 'tech'], audiences: ['developer', 'city', 'researcher'], level: 'expert', weight: 1, tags: ['health data'], related: ['health-every-village'] }),
    x('tool', 'kiwix', 'Kiwix', 'Wikipedia and other knowledge offline, on a phone, laptop or a small hotspot for a whole school.', 'https://kiwix.org', 'Kiwix', { themes: ['learning', 'tech'], audiences: ['educator', 'learner', 'developer'], level: 'start', weight: 2, tags: ['offline', 'education'], related: ['community-mesh'] }),
    x('tool', 'kolibri', 'Kolibri', 'Offline-first learning platform with free courses, for schools without reliable internet.', 'https://learningequality.org/kolibri/', 'Learning Equality', { themes: ['learning', 'tech'], audiences: ['educator', 'learner'], level: 'start', weight: 2, tags: ['offline', 'education'] }),
    x('tool', 'ushahidi', 'Ushahidi', 'Open-source platform for crowdsourced crisis reports and maps, by text, web or app.', 'https://www.ushahidi.com', 'Ushahidi', { themes: ['tech', 'civic', 'community'], audiences: ['organizer', 'developer'], level: 'build', weight: 1, tags: ['crisis', 'maps'] }),
    x('tool', 'loomio', 'Loomio', 'Group decision-making tool for co-ops and community groups: discuss, propose, vote.', 'https://www.loomio.com', 'Loomio', { themes: ['civic', 'community'], audiences: ['organizer'], level: 'start', weight: 1, tags: ['decisions', 'co-ops'] }),
    x('tool', 'open-food-network', 'Open Food Network', 'Open-source online marketplace for local food hubs and farmers.', 'https://openfoodnetwork.org', 'Open Food Network', { themes: ['health', 'economy'], audiences: ['grower', 'organizer', 'developer'], level: 'build', weight: 1, tags: ['food hubs', 'marketplace'], related: ['zero-hunger-grid'] }),

    x('tool', 'climatetriage', 'ClimateTriage', 'Good first issues in open-source climate and sustainability software. A quick way for coders to help.', 'https://climatetriage.com', 'Open Sustainable Technology', { themes: ['tech', 'planet'], audiences: ['developer', 'learner'], level: 'start', weight: 2, tags: ['open source', 'volunteering', 'code'] }),
    x('tool', 'open-sustainable-tech', 'Open Sustainable Technology directory', 'A curated list of about 2,800 open-source projects for climate, energy, biodiversity and more.', 'https://github.com/protontypes/open-sustainable-technology', 'Open Sustainable Technology', { themes: ['tech', 'planet'], audiences: ['developer', 'researcher', 'maker'], level: 'build', weight: 2, license: 'CC BY 4.0', tags: ['open source', 'directory'] }),

    // ---------------------------------------------------------------- data
    x('data', 'drawdown', 'Project Drawdown solutions', 'Ranked climate solutions with their potential and cost, from clean cooking to plant-rich diets.', 'https://drawdown.org', 'Project Drawdown', { themes: ['planet', 'learning'], audiences: ['learner', 'researcher', 'funder', 'educator'], level: 'start', weight: 3, tags: ['climate solutions'] }),
    x('data', 'owid', 'Our World in Data', 'Charts and data on poverty, health, energy, food and the environment, free to reuse.', 'https://ourworldindata.org', 'Our World in Data', { themes: ['learning', 'health', 'planet'], audiences: ['researcher', 'learner', 'educator', 'funder'], level: 'start', weight: 3, tags: ['data', 'charts'] }),
    x('data', 'gfw', 'Global Forest Watch', 'Near real-time maps of forest loss and fires worldwide.', 'https://www.globalforestwatch.org', 'World Resources Institute', { themes: ['planet'], audiences: ['researcher', 'organizer'], level: 'build', weight: 2, tags: ['forests', 'satellite'] }),
    x('data', 'climate-trace', 'Climate TRACE', 'Independent emissions data for factories, power plants and more, from satellites and AI.', 'https://climatetrace.org', 'Climate TRACE', { themes: ['planet', 'tech'], audiences: ['researcher', 'city', 'organizer'], level: 'build', weight: 2, tags: ['emissions'] }),
    x('data', 'openaq', 'OpenAQ', 'Open air quality data from thousands of monitors, with a free API.', 'https://openaq.org', 'OpenAQ', { themes: ['health', 'cities'], audiences: ['developer', 'researcher'], level: 'build', weight: 1, tags: ['air quality', 'API'] }),
    x('data', 'washdata', 'WHO/UNICEF water and sanitation data', 'Country data on access to safe water, sanitation and hygiene.', 'https://washdata.org', 'WHO/UNICEF JMP', { themes: ['health'], audiences: ['researcher', 'funder'], level: 'start', weight: 1, tags: ['water', 'sanitation'], related: ['clean-water-commons'] }),

    // ---------------------------------------------------------------- courses
    x('course', 'mit-ocw', 'MIT OpenCourseWare', 'Free course materials from MIT, including energy systems, urban planning and sustainable design.', 'https://ocw.mit.edu', 'MIT', { themes: ['learning', 'tech'], audiences: ['learner', 'educator', 'researcher'], level: 'build', weight: 2, tags: ['courses'] }),
    x('course', 'khan', 'Khan Academy', 'Free lessons from basic math to biology and economics, for any age.', 'https://www.khanacademy.org', 'Khan Academy', { themes: ['learning'], audiences: ['learner', 'educator'], level: 'start', weight: 1, tags: ['courses'] }),

    // ---------------------------------------------------------------- apps to build with TribeCode
    b('surplus-food-matcher', 'Surplus food matcher', 'Donors post surplus food with a photo; the app sends it to the nearest hub with room and plans the bike route.', {
        themes: ['health', 'tech'], audiences: ['developer', 'organizer'], weight: 3, related: ['zero-hunger-grid'], tags: ['food rescue', 'maps'],
        mvp: ['Donor posts food, photo, pickup window', 'Hub sees new posts nearby and claims them', 'Rider gets a route and marks pickup and drop-off', 'Weekly pounds-rescued report per donor'],
        data: 'Hub locations and opening hours; donor list. Maps from OpenStreetMap.',
    }),
    b('water-point-monitor', 'Water point monitor', 'Shows every kiosk\'s output from its flow sensor and texts the mechanic when one drops.', {
        themes: ['health', 'tech'], audiences: ['developer', 'maker'], weight: 2, related: ['clean-water-commons'], tags: ['water', 'IoT', 'alerts'],
        mvp: ['Receive hourly sensor readings', 'Map of kiosks colored by status', 'SMS alert below 60% of normal output', 'Public monthly uptime page'],
        data: 'Sensor readings (flow, pump on/off) via a simple HTTP endpoint.',
    }),
    b('microgrid-dashboard', 'Microgrid member dashboard', 'Each co-op member sees their solar, use, savings and share of the battery.', {
        themes: ['planet', 'tech'], audiences: ['developer', 'organizer'], weight: 2, related: ['solar-commons'], tags: ['energy', 'dashboard'],
        mvp: ['Member login', 'Daily solar and use chart', 'Money saved this month vs utility rate', 'Outage mode banner showing what is powered'],
        data: 'Smart meter readings (15-minute intervals); tariff table.',
    }),
    b('tree-steward-app', 'Tree steward app', 'Map of every new tree with its watering schedule; stewards log care, residents report problems.', {
        themes: ['cities', 'planet', 'tech'], audiences: ['developer', 'organizer', 'grower'], weight: 2, related: ['cool-cities'], tags: ['trees', 'maps'],
        mvp: ['Tree map with species and planting date', 'Watering reminders by tree', 'Photo log for each visit', 'Resident "this tree needs help" button'],
        data: 'Tree list from the planting crew; city tree inventory if open.',
    }),
    b('heat-map-app', 'Street heat map', 'Collects readings from cheap heat sensors and maps the hottest blocks against tree cover.', {
        themes: ['cities', 'tech'], audiences: ['developer', 'researcher', 'maker'], weight: 2, related: ['cool-cities'], tags: ['heat', 'sensors', 'maps'],
        mvp: ['Upload logger CSV files', 'Map of afternoon highs and night lows', 'Overlay tree canopy layer', 'Export a one-page block report'],
        data: 'Sensor CSVs; open canopy data.',
    }),
    b('weed-photo-labeler', 'Weed photo labeler', 'Farmers upload crop photos and mark weeds, building an open training set for weeding robots.', {
        themes: ['tech', 'health'], audiences: ['developer', 'grower', 'researcher'], weight: 2, related: ['open-farm-robots'], tags: ['machine learning', 'farming'],
        mvp: ['Upload photos from a phone', 'Draw boxes around weeds', 'Second person checks each label', 'Export the dataset under an open license'],
        data: 'Photos from partner farms.',
    }),
    b('home-energy-tracker', 'Home energy savings tracker', 'Shows a family their energy use and bills before and after a heat pump.', {
        themes: ['planet', 'tech'], audiences: ['developer', 'city'], weight: 1, related: ['heat-pumps-every-home'], tags: ['energy', 'savings'],
        mvp: ['Enter or import monthly bills', 'Weather-adjusted before and after chart', 'Savings vs on-bill repayment', 'Town-wide average (anonymous)'],
        data: 'Utility bills (with consent); local heating degree days.',
    }),
    b('mesh-coverage-map', 'Mesh coverage map and sign-up', 'Neighbors check if they can see a hub from their roof and request an install.', {
        themes: ['tech', 'community'], audiences: ['developer', 'organizer'], weight: 2, related: ['community-mesh'], tags: ['internet', 'maps'],
        mvp: ['Map of nodes and hubs', 'Address check: likely line of sight to a hub', 'Install request form', 'Installer queue with status'],
        data: 'Hub locations and heights; building heights from OpenStreetMap.',
    }),
    b('repair-cafe-log', 'Repair café log', 'Sign in items, match them to fixers, and count what was saved from the bin.', {
        themes: ['community', 'planet', 'tech'], audiences: ['developer', 'organizer', 'learner'], weight: 1, tags: ['repair', 'events'],
        mvp: ['Greeter signs in an item and its fault', 'Fixer queue by skill', 'Fixed / not fixed / advice result', 'Kg saved and fix rate per event'],
        data: 'None to start.',
    }),
    b('tool-library-app', 'Tool library lending app', 'Catalog, reserve and lend tools, with reminders and a condition check.', {
        themes: ['community', 'tech'], audiences: ['developer', 'organizer'], weight: 1, tags: ['sharing', 'lending'],
        mvp: ['Tool catalog with photos', 'Reserve and pick-up slots', 'Return reminders', 'Condition notes on return'],
        data: 'Tool list.',
    }),
];

const BY_ID = Object.fromEntries(LIBRARY.map((e) => [e.id, e]));
export const getLibraryEntry = (id) => BY_ID[id] || null;
