// Ready-made missions. Picking one fills in the title, details, type, effort,
// spots, proof and a safe meeting spot, so posting takes a city and one tap.
// Every field stays editable. `ask` is an optional sponsor ask for gear.
// Keep these safe by default: public places, no homes, no wading, no tools
// beyond hand tools, and partner sign-up where a place needs it.

export const TEMPLATE_GROUPS = [
    { id: 'outdoors', label: 'Outdoors' },
    { id: 'neighbors', label: 'Neighbors' },
    { id: 'anywhere', label: 'From anywhere' },
];

export const MISSION_TEMPLATES = [
    {
        id: 'beach-cleanup', group: 'outdoors', emoji: '🏖️', name: 'Beach cleanup', blurb: 'One bag, one hour, on the tide line.',
        title: 'Beach cleanup: one bag, one hour', category: 'cleanup', effort: 'hour', slots: 10,
        place: 'Public beach access', bring: 'Gloves, a bag, water and sun protection',
        description: 'Meet at the beach access, grab a bag and gloves, and fill it in an hour. Stay above the waterline. Leave needles, glass and anything that looks hazardous where it is and tell the organizer. Shells, plants and nests stay where they are.',
        proof: 'A photo of your filled bags, and a rough count of what you picked up.',
        ask: { title: 'Gloves and bags for a beach cleanup', whatFor: 'Gloves, grabbers and heavy-duty bags for everyone who shows up, plus water.', goal: 150 },
    },
    {
        id: 'park-cleanup', group: 'outdoors', emoji: '🌳', name: 'Park or trail cleanup', blurb: 'Clear litter from a park or trail.',
        title: 'Park cleanup: an hour on the paths', category: 'cleanup', effort: 'hour', slots: 8,
        place: 'Park main entrance', bring: 'Gloves, a bag and water',
        description: 'Walk the paths in pairs and pick up litter. Stay on the paths, leave anything sharp or hazardous for park staff, and sort recycling if there are bins for it.',
        proof: 'A photo of the bags, and which paths you covered.',
        ask: { title: 'Gloves and bags for a park cleanup', whatFor: 'Gloves, grabbers and bags for the group.', goal: 100 },
    },
    {
        id: 'creek-cleanup', group: 'outdoors', emoji: '💧', name: 'River or creek cleanup', blurb: 'Litter along the bank, from dry land.',
        title: 'Creek cleanup from the bank', category: 'water', effort: 'hour', slots: 8,
        place: 'Trailhead by the creek', bring: 'Gloves, a bag, boots and water',
        description: 'Pick up litter along the bank. Work from dry land only: nobody wades in, and nobody goes near fast or deep water. Leave anything heavy or hazardous and note where it is so the city can collect it.',
        proof: 'A photo of the bags, and a note on anything you left for the city to collect.',
        ask: { title: 'Gear for a creek cleanup', whatFor: 'Gloves, grabbers and bags, plus a first-aid kit.', goal: 150 },
    },
    {
        id: 'tree-planting', group: 'outdoors', emoji: '🌱', name: 'Tree planting', blurb: 'Plant trees where the landowner said yes.',
        title: 'Plant trees with the neighborhood', category: 'planting', effort: 'day', slots: 12,
        place: 'Park or schoolyard (with the owner\u2019s OK)', bring: 'Gloves, closed shoes and water',
        description: 'Plant young trees where the park department, school or landowner has agreed. The organizer brings the trees and shovels and shows everyone how to plant and water them. Plan to come back for watering in the first summer.',
        proof: 'Photos of the planted trees, and how many went in the ground.',
        ask: { title: 'Saplings and mulch for a tree planting', whatFor: 'Young trees, mulch and a few shovels.', goal: 400 },
    },
    {
        id: 'garden-day', group: 'outdoors', emoji: '🥕', name: 'Community garden day', blurb: 'Weed, plant and water a shared garden.',
        title: 'Community garden work day', category: 'planting', effort: 'hour', slots: 8,
        place: 'Community garden gate', bring: 'Gloves and water',
        description: 'Help weed, plant and water the community garden. The garden coordinator will show you what goes where. Wash your hands before you eat.',
        proof: 'A before and after photo of the beds you worked on.',
        ask: { title: 'Seeds and tools for the community garden', whatFor: 'Seedlings, compost and hand tools.', goal: 200 },
    },
    {
        id: 'wildlife-count', group: 'outdoors', emoji: '🐦', name: 'Bird or pollinator count', blurb: 'Count and log what you see.',
        title: 'Bird count in the park', category: 'wildlife', effort: 'hour', slots: 6,
        place: 'Park visitor center', bring: 'A phone with eBird or iNaturalist, binoculars if you have them',
        description: 'Walk a set route and count the birds or pollinators you see, then log them in eBird or iNaturalist so scientists can use the data. Keep your distance and never touch nests.',
        proof: 'A link to your eBird checklist or iNaturalist observations.',
    },
    {
        id: 'food-drive', group: 'neighbors', emoji: '🥫', name: 'Food drive', blurb: 'Collect food for a local food bank.',
        title: 'Food drive for the local food bank', category: 'food', effort: 'day', slots: 6,
        place: 'Library or community center entrance', bring: 'Boxes and a table',
        description: 'Collect canned and dry food at a busy public spot and take it to a local food bank. Check with the food bank first for what it needs most and when it takes drop-offs. No fresh food or home cooking.',
        proof: 'A photo of the drop-off, or the food bank\u2019s receipt with the weight.',
        ask: { title: 'Boxes and a van for a food drive', whatFor: 'Sturdy boxes and help getting the food to the food bank.', goal: 100 },
    },
    {
        id: 'food-bank-shift', group: 'neighbors', emoji: '📦', name: 'Food bank shift', blurb: 'Sort and pack with a food bank.',
        title: 'Sort and pack at the food bank', category: 'food', effort: 'hour', slots: 6,
        place: 'Food bank front door', bring: 'Closed shoes',
        description: 'Join a shift sorting and packing food. Sign up with the food bank too, so they know you\u2019re coming. They\u2019ll give you a short safety talk.',
        proof: 'A photo of the team, or the shift lead\u2019s note.',
    },
    {
        id: 'repair-cafe', group: 'neighbors', emoji: '🔧', name: 'Repair café', blurb: 'Fix things together instead of throwing them out.',
        title: 'Repair café: bring something broken', category: 'repair', effort: 'day', slots: 6,
        place: 'Library or community center', bring: 'Hand tools, sewing kits, a soldering iron if you know how',
        description: 'Set up tables where neighbors bring broken lamps, clothes, bikes and toys, and fix them together. Fixers only take on what they know how to repair safely. Nothing that plugs in gets opened unless a qualified fixer does it.',
        proof: 'A photo of the tables, and how many things got fixed.',
        ask: { title: 'Tools and spare parts for a repair café', whatFor: 'Hand tools, thread, fuses and bike tubes.', goal: 200 },
    },
    {
        id: 'shelter-help', group: 'neighbors', emoji: '🐾', name: 'Animal shelter help', blurb: 'Walk dogs or clean up with a shelter.',
        title: 'Help out at the animal shelter', category: 'animals', effort: 'hour', slots: 4,
        place: 'Animal shelter front desk', bring: 'Clothes that can get dirty',
        description: 'Walk dogs, socialize cats or help clean kennels. Sign up with the shelter too: most ask for a short orientation first, and they\u2019ll say which animals you can handle.',
        proof: 'The shelter coordinator\u2019s note, or a photo with their OK.',
    },
    {
        id: 'blood-drive', group: 'neighbors', emoji: '🩸', name: 'Blood drive helpers', blurb: 'Greet donors and hand out snacks.',
        title: 'Help at a blood drive', category: 'health', effort: 'hour', slots: 4,
        place: 'Where the blood service is holding it', bring: 'Nothing',
        description: 'Help the blood service run a drive: greet donors, hand out snacks and keep the line moving. The blood service staff handle anything medical.',
        proof: 'A photo of the drive, or the staff lead\u2019s note.',
    },
    {
        id: 'teach-skill', group: 'neighbors', emoji: '📚', name: 'Teach a free skill', blurb: 'An hour at the library on something you know.',
        title: 'Free skills hour at the library', category: 'teach', effort: 'hour', slots: 2,
        place: 'Library meeting room', bring: 'Your notes, and handouts if you have them',
        description: 'Teach a free hour on something you know: budgeting, CVs, basic coding, bike repair, cooking on a budget. Book the room with the library. Sessions are open to everyone; under-18s come with a parent.',
        proof: 'A photo of the room, and how many people came.',
    },
    {
        id: 'access-map', group: 'neighbors', emoji: '♿', name: 'Map step-free entrances', blurb: 'Walk a street and note what\u2019s accessible.',
        title: 'Map step-free entrances on one street', category: 'research', effort: 'hour', slots: 4,
        place: 'Start of the street', bring: 'A phone',
        description: 'Walk one street and note which shops, clinics and offices have step-free entrances, ramps and accessible toilets. Add them to OpenStreetMap or Wheelmap so everyone can use them. Photograph entrances, not people.',
        proof: 'A link to your edits, or a list of what you mapped.',
    },
    {
        id: 'meetup-host', group: 'neighbors', emoji: '🎉', name: 'Host a meetup', blurb: 'Two hours, a public place, one next date.',
        title: 'Meetup: meet the people near you', category: 'outreach', effort: 'hour', slots: 25,
        place: 'Caf\u00e9 or library meeting room', bring: 'Name stickers, a pen, and the site on your phone',
        description: 'A two-hour meetup in a public place. Ten minutes of hellos (name, street, one thing you care about), pick one local idea from the site, and set one next date before anyone leaves. Adults host in-person meetups; under-18s come with a parent or join online.',
        proof: 'A group photo (with everyone\u2019s OK) and how many people came.',
    },
    {
        id: 'idea-jam-team', group: 'anywhere', emoji: '💡', name: 'Host an idea jam team', blurb: 'Three days, one problem, one plan.',
        title: 'Idea jam team: fix one thing in our city', category: 'design', effort: 'day', slots: 5, remote: true,
        description: 'An online team of 2 to 6. Day 1: everyone walks their block and brings one problem. Day 2: pick one and write the plan together with the plan builder. Day 3: post it as an idea and pick a date for the first crew. Talk on the site; nobody needs to share personal contact details.',
        proof: 'A link to the idea your team posted.',
    },
    {
        id: 'town-hall-notes', group: 'anywhere', emoji: '🏛️', name: 'Town hall notes', blurb: 'Watch a public meeting and share plain notes.',
        title: 'Take plain-language notes at a public meeting', category: 'civic', effort: 'hour', slots: 2, remote: true,
        description: 'Watch a city council, school board or town hall meeting (most stream online) and write a short, neutral summary: what was decided, what\u2019s coming up, and how people can comment. Facts only, no opinions about people or parties.',
        proof: 'A link to your notes, and the meeting date.',
    },
    {
        id: 'translate-guide', group: 'anywhere', emoji: '🌐', name: 'Translate a guide', blurb: 'Make a plan or guide readable in another language.',
        title: 'Translate an idea\u2019s guide', category: 'translate', effort: 'day', slots: 2, remote: true,
        description: 'Translate a short guide, flyer or plan summary so more people can join in. Keep names and numbers as they are, and say which language you translated into.',
        proof: 'A link to the translated doc.',
    },
    {
        id: 'design-flyer', group: 'anywhere', emoji: '🎨', name: 'Design a flyer', blurb: 'A poster or social card for a mission or event.',
        title: 'Design a flyer for a local event', category: 'design', effort: 'hour', slots: 2, remote: true,
        description: 'Design a simple flyer or social card: what, where, when and how to sign up. Use free fonts and images you have the rights to.',
        proof: 'A link to the finished flyer.',
    },
];

export const getTemplate = (id) => MISSION_TEMPLATES.find((t) => t.id === id) || null;
