// The full guides for the projects that end hunger and houselessness in one
// town: what to do in order, what it costs, how to pay for it, the legal side, how
// to get people moving, what to post, and what people get back.
// Shown on each core campaign page (src/causes/CorePage.jsx) and inside a group
// that takes the project on (src/redesign/club/ProjectTab.jsx).
//
// Every price and rule has a source and a date. "Our estimate" means ours.
// Checked 2026-12-22. Laws and prices move: check again before changing a number.
// Stage ids are saved in the database (group_projects.done), so never rename one.

const src = (text, url) => ({ text, url });
export const SOURCES = {
    village: src('SquareOne Villages, Opportunity Village', 'https://www.squareonevillages.org/opportunity-faq'),
    emerald: src('SquareOne Villages, Emerald Village', 'https://www.squareonevillages.org/emerald'),
    pallet: src('Pallet, December 2020', 'https://palletshelter.com/blog/minimum-design-requirements/'),
    lawrence: src('Lawrence Journal-World, February 2024', 'https://www2.ljworld.com/announcements/2024/feb/24/a-look-at-the-finances-of-the-citys-shelter-village-for-the-homeless-64-square-foot-homes-at-more-than-40k-each'),
    icc: src('International Code Council', 'https://www.iccsafe.org/wp-content/uploads/23-22330_CORP_Tiny_Homes_White_Paper_RPT_FINAL_HIRES.pdf'),
    boise: src('City of Boise, tiny houses', 'https://cityofboise.org/departments/planning-and-development-services/building/tiny-houses/'),
    wood: src('Earth911, pallet wood', 'https://earth911.com/living-well-being/health/how-to-safely-use-pallet-wood/'),
    byname: src('Bloomberg Cities, functional zero', 'https://bloombergcities.jhu.edu/news/reaching-functional-zero-homelessness-heres-how-communities-are-getting-there'),
    preapproved: src('Arizona law 9-461.20', 'https://www.azleg.gov/ars/9/00461-20.htm'),
    phxcode: src('City of Phoenix, building code', 'https://www.phoenix.gov/administration/departments/pdd/tools-resources/codes-ordinance/building-code.html'),
    earthcost: src('Arizona Agenda, December 2025', 'https://www.arizonaagenda.com/p/dirt-cheap-housing-literally'),
    tempe: src('Maricopa County, Tempe Micro Estates', 'https://www.maricopa.gov/CivicAlerts.aspx?AID=2662'),
    phxmoney: src('City of Phoenix, October 2026', 'https://www.phoenix.gov/newsroom/housing-news/phoenix-city-council-expands-affordable-housing-by-approving-hou.html'),
    canelo: src('The Canelo Project', 'https://caneloproject.com/'),
    ncstate: src('NC State Extension', 'https://content.ces.ncsu.edu/funding-and-resources'),
    aces: src('Alabama Extension, starting a garden', 'https://www.aces.edu/blog/topics/business-community-urban/a-guide-to-starting-a-community-garden/'),
    epa: src('EPA, gardens on old sites', 'https://www.epa.gov/brownfields/steps-creating-community-garden-or-expand-urban-agriculture-brownfields-site'),
    newark: src('The New York Times, by way of The Star, November 2026', 'https://www.thestar.com.my/lifestyle/living/2026/11/21/to-avoid-waste-this-us-food-pantry-recast-itself-to-look-like-a-grocery-store'),
    choice: src('Kentucky’s choice pantry guide', 'https://www.chfs.ky.gov/agencies/dph/dpqi/cdpb/hpdocs/Choice%20Guide%20Final_SLCM.pdf'),
    emerson: src('NRDC, food donation law fact sheet', 'https://www.nrdc.org/sites/default/files/2023-09/emerson-act-legal-fact-sheet-202306.pdf'),
    azfood: src('Arizona law 36-916', 'https://www.azleg.gov/ars/36/00916.htm'),
    volunteers: src('Volunteer Protection Act', 'https://www.law.cornell.edu/uscode/text/42/14503'),
    irs: src('IRS, Form 1023-EZ', 'https://www.irs.gov/instructions/i1023ez'),
    sponsor: src('Cooley GO, ways to form a charity', 'https://www.cooleygo.com/four-fast-ways-to-form-a-charity-in-the-u-s/'),
    ftc: src('FTC, posting with a reward', 'https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking'),
    nifa: src('USDA, Community Food Projects 2026', 'https://www.nifa.usda.gov/sites/default/files/2026-06/FY26-CFPCGP-NOFO-P.pdf'),
};

const stage = (id, title, when, text, todo) => ({ id, title, when, text, todo });
const cost = (what, price, note, from) => ({ what, price, note, from });
const item = (title, text, from) => ({ title, text, from });

// --- Shared by all three ---------------------------------------------------------------------
const MONEY_HOME = [
    item('Borrow a charity first', 'Ask a church, food bank or neighborhood nonprofit to hold the money and the insurance. They can often say yes in one meeting.'),
    item('Or use a fiscal sponsor', 'A sponsor is a charity that takes donations for your project, keeps a percentage and pays your bills. Setup often takes three to four weeks.', 'sponsor'),
    item('Your own charity comes later', 'The short IRS form, 1023-EZ, is only for groups that expect $50,000 a year or less and own $250,000 or less.', 'irs'),
];
const LEGAL_ALL = [
    item('Money', 'Never take donations into your own bank account. Tell people a gift is tax deductible only when a charity or sponsor takes it. Many states make groups register before they ask the public for money, so check with your attorney general or secretary of state. No money moves through World of Ideas.'),
    item('Volunteers', 'Federal law protects a nonprofit’s volunteers from many claims. It doesn’t protect the group itself, or anyone driving. So the group needs liability insurance, and drivers need their own.', 'volunteers'),
    item('Raffles', 'In many states a raffle counts as gambling and needs a permit. Ask first, or sell dinner tickets.'),
];
export const PEOPLE = [
    item('Ask one person at a time', 'Text or talk to people by name. “Can you hold a drill on Saturday at 9?” works. “We need volunteers” doesn’t.'),
    item('Give everyone a job they can finish', 'Ninety minutes, one clear task, done today. People come back when they can point at what they did.'),
    item('Put the people it’s for in charge', 'Ask people who are hungry or without a home to help design it, and to lead it if they want to. They know what works.'),
    item('Recruit groups', 'One church, union hall, scout troop, trade class or office brings ten people at once. Ask each for one Saturday.'),
    item('Name three ralliers', 'Each one brings five friends and checks in with them the night before. That’s fifteen people without one post.'),
    item('Set the next day before anyone leaves', 'Say the date out loud and write down who’s coming. Then thank every person that same night.'),
];
export const REWARDS = [
    item('A record that counts', 'Log what you did. When two people who saw it confirm it, it’s on your profile.'),
    item('Badges you can show', 'Food and homes: Bronze, Silver and Gold for confirmed days of work. Campaign lead: for the person who gets others moving.'),
    item('Your name on something real', 'A painted board with every builder’s name, for those who want it. Name a garden bed or a door after a team.'),
    item('Skills and a reference', 'People learn framing, growing or running a store. A leader writes a short letter for anyone who gives 20 hours.'),
    item('Thanks from local shops', 'Ask a cafe for breakfast, a hardware store for a tool, a gym for a day pass. Give them to the team that turned up.'),
];
export const REWARD_RULES = 'Never make anyone work, post or pray to get food or a bed. If someone gets a reward for posting, they say so in the post.';
export const POST_RULES = [
    'Change the words so every one is true for your town. Never post a first harvest you haven’t had.',
    'Show the work, the hands and the food. Never show the faces of people getting help, their homes or where they sleep.',
    'Get a yes from everyone in the picture. For anyone under 18, get it from a parent.',
    'Label made-up pictures “Concept”. Show the real before and after from the same spot.',
    'If you got something for posting, say it: “They gave me breakfast for this.”',
    'End every post with one thing to do and a date.',
];
const video = (title, beats) => ({ title, beats });

export const PROJECTS = [
    // =================================================================================================
    {
        key: 'homes', slug: 'micro-homes', group: 'micro-homes', emoji: '🏠', name: 'Micro-home village',
        size: 'Start with 5 to 10 homes', time: 'Usually months of permits, then a few weekends of building',
        intro: 'Small, warm rooms with a door that locks, around a shared kitchen, showers and toilets. It’s a safe place to sleep now, and a way to a permanent home.',
        stages: [
            stage('listen', 'Ask the people who need it', 'Week 1', 'Talk with people living outside and with the groups that already help them. Ask what would make them say yes.', ['Find your local homeless services group, often called a Continuum of Care', 'Ask if your town keeps a by-name list: a live list of everyone without a home', 'Invite two people who’ve lived outside to help lead']),
            stage('partner', 'Find a home for the project', 'Weeks 2 to 4', 'A church or nonprofit holds the money, the insurance and the agreements. Many already own land.', ['Ask three churches or nonprofits', 'Agree in writing who’s responsible for what', 'Find one builder and one lawyer who’ll give a few hours']),
            stage('land', 'Find the land', 'Months 1 to 3', 'Look for a flat lot near a bus stop, with water, sewer and power at the street. City and church land is best.', ['List five lots and who owns them', 'Ask for a lease. Opportunity Village pays its city $1 a year', 'Meet the neighbors before they hear it from someone else']),
            stage('permit', 'Get the city’s yes', 'Months 2 to 6', 'Ask for a meeting with planning, building and the fire marshal together. Bring one page and a drawing.', ['Ask which path fits: emergency shelter, religious land use or a tiny-house code', 'Ask what they need for spacing, power, toilets and fire trucks', 'Bring ten neighbors to the public hearing']),
            stage('model', 'Build one', 'One or two weekends', 'Build one home and let the inspector, neighbors and future residents walk through it. Fix what they find.', ['Frame, insulate and wire it to the approved plan', 'Fit a smoke alarm, a carbon monoxide alarm and an extinguisher', 'Ask someone to spend a night and tell you what’s wrong']),
            stage('build', 'Build the rest in teams', 'A few weekends', 'One team per home, ten people each, with a skilled lead. Panels made ahead go up fast.', ['Pour or level the pads, then set power and water', 'Put up walls and roofs, one home per team', 'Build beds, planters and fences from safe pallets']),
            stage('open', 'Open it well', 'Opening month', 'Nobody moves in until the inspector signs off. Residents write the rules together.', ['Sign a simple written agreement with each resident', 'Hold a residents’ meeting every week', 'Set a help line for repairs and for trouble at night']),
            stage('onward', 'Help people move on', 'Every week after', 'The village is a step. Count how many people move into a permanent home, and fill the empty room the same week.', ['Link each person with a housing worker', 'Track move-outs with the by-name list', 'Share the plans so the next town can copy you']),
        ],
        pallets: 'Use pallets for beds, planters, decks and fences. Use only ones stamped HT, for heat treated. Leave any that are stamped MB, stained or unmarked. For the walls people sleep inside, use framed and insulated panels built to an approved plan. A home made only of loose pallets can burn fast and usually won’t pass inspection.',
        costs: [
            cost('A simple volunteer-built room, 60 to 80 sq ft', 'About $2,000 in materials', 'No plumbing. Older price, so expect more today.', 'village'),
            cost('A factory-made 64 sq ft shelter', '$7,000 to $11,000', '2020 prices. The higher one has heat, power and delivery.', 'pallet'),
            cost('A whole 50-room village, land and pipes too', 'About $2.2 million', 'About two thirds went on land and site work, not the rooms.', 'lawrence'),
            cost('A permanent tiny home with its own kitchen and bath', 'About $55,000 each', '22 homes in Eugene, Oregon, with the land.', 'emerald'),
            cost('Running it', 'About $5 a person a night', 'Run by residents, 2016. Paid staff costs a lot more.', 'village'),
        ],
        costNote: 'The land, pipes and power usually cost more than the homes. Free land by the street with sewer nearby can save more than any building trick.',
        fund: [
            item('Sponsor a door', 'One team, church or business pays for one home and helps build it. Share a real price list: a door, a window, a mattress, a whole home.'),
            item('Ask for things, not cash', 'Opportunity Village started with about $98,000 in cash and about $114,000 in donated materials and work. Ask lumber yards, roofers and electricians.', 'village'),
            item('Ask the city for land and pipes', 'That’s the big cost, and the city can give it. Ask about federal housing and community development money it already gets.'),
            item('Sell a dinner or a tour', 'Sell tickets to see the first home and eat with the builders. The charity partner takes the money.'),
            item('Plan for running it', 'Raise the first year of running costs before you open. A half-full village that lasts beats a big one that closes.'),
            ...MONEY_HOME,
        ],
        legal: [
            item('Zoning', 'Your city decides what can be on a lot. A few micro homes might count as an emergency shelter, a campground or housing. Get the answer in writing before you pay for anything.'),
            item('Building code', 'Many cities use the tiny-house part of the national home code (Appendix Q in 2018, AQ in 2021), if they’ve adopted it. In Boise it covers homes up to 400 sq ft and asks for a permanent foundation and ceilings of at least 6 feet 8 inches.', 'boise'),
            item('Fire safety', 'Ask the fire marshal about space between homes. One maker says at least 10 feet, and room for a fire truck. No propane heaters or cooking inside a sleeping room.', 'pallet'),
            item('Health', 'Toilets, showers, clean water and trash pickup have to be there on day one. The health department may need to approve a shared kitchen.'),
            item('Residents’ rights', 'People living there may have the same rights as renters. Fair housing and disability law can apply too, so plan step-free homes and bathrooms. Have a lawyer read your resident agreement.'),
            ...LEGAL_ALL,
        ],
        posts: [
            'It’s 40 degrees tonight. A door that locks changes everything. We’re building one. Then ten.',
            'We need one thing: a flat piece of land with water at the street. Do you know who owns one? Tag them.',
            'Nobody on our team was a builder on Saturday morning. By four o’clock we had a wall up.',
            'What would you put on your list if you had one small room of your own? Ours is a lock, a light and a warm bed.',
            'The city votes on our homes this month. We need ten neighbors in the room. Will you be one?',
        ],
        videos: [
            video('One wall, thirty seconds', ['Empty ground. “This was nothing this morning.”', 'Fast cuts: carry, lift, drill, cheer', 'The wall stands. Everyone touches it', '“Next Saturday, 9 o’clock. Come build the next one.”']),
            video('The size of a home', ['Tape out 8 by 12 feet on a parking lot', 'Put in a bed, a shelf and a lamp', 'A neighbor walks in and stops talking', '“It’s this small. It’s this possible.”']),
        ],
        event: { title: 'Build day: beds and planters', bring: 'Closed shoes, gloves, water and one friend' },
    },
    // =================================================================================================
    {
        key: 'earth', slug: 'earth-homes', group: 'earth-homes', emoji: '🧱', name: 'Earth homes',
        size: 'Start with one home of about 600 sq ft', time: 'Months for the plan and permits, then weeks of wall building in dry weather',
        intro: 'Solid homes with thick walls of clay and straw. Neighbors can do much of the wall work. The first one takes the longest. After that, the plan is there for everyone.',
        stages: [
            stage('team', 'Find two people first', 'Month 1', 'You need one engineer or architect, and one charity that can hold the money, the land and the insurance. Nothing else matters until you have both.', ['Ask ten builders, teachers and engineers for one name each', 'Ask three charities, churches or land trusts', 'Say plainly what you don’t have yet']),
            stage('residents', 'Ask who will live there', 'Month 1', 'Talk with people who need a home and the groups that already help them. The charity decides who lives there, by fair rules written down before you build.', ['Invite two people who’ve been without a home to help lead', 'Ask what the home must have: steps, a bath, room for a pet', 'Write down how the home stays affordable for the next person']),
            stage('plan', 'Pick one small plan', 'Months 2 and 3', 'A simple box with a wide roof is easiest to build and approve. Let the engineer choose the wall for your weather and soil.', ['Ask if your town has a preapproved plan program and who can submit', 'Ask which wall your code already covers: straw-clay, straw bale, cob or adobe', 'Get a written price for drawings with an engineer’s seal']),
            stage('practice', 'Build a practice wall', 'One Saturday', 'Build a garden wall or a bench first. Everyone learns, and the engineer sees your mix. It isn’t part of a home.', ['Get the owner’s written yes', 'Have someone who’s done it before teach the mix', 'Film the same spot before and after']),
            stage('land', 'Get the land in writing', 'Months 3 to 6', 'Look for a lot with water, sewer and power at the street. A backyard, a church lot, a city lot or a land trust can all work.', ['Ask the city for a list of land it owns', 'Ask a community land trust how it keeps homes affordable', 'Call 811 before anyone digs']),
            stage('permit', 'Get the plan approved', 'Months 4 to 9', 'The engineer or architect submits the plan. The city’s answer decides when you build, so don’t set a date before it.', ['Submit the plan and answer every comment', 'Ask how many inspections there are and when', 'Ask an insurer about the walls before you start']),
            stage('build', 'Build it in dry weather', 'A few weeks, plus drying time', 'Put the base and roof up first, then pack the walls under cover. Licensed people do the wiring, pipes and roof.', ['Keep straw and walls dry the whole time', 'Give each team one wall and one skilled lead', 'Wear a dust mask when you mix dry clay']),
            stage('share', 'Move in, then give it away', 'After the final inspection', 'Someone moves in only after the inspector signs off. Then share the plan, the real costs and the mistakes with the next town.', ['Celebrate with the person’s okay, and don’t show their face or address', 'Post what every part really cost', 'Help one other town start']),
        ],
        costs: [
            cost('Straw bale materials', '$15 to $40 a sq ft', 'A rough estimate from Arizona locals. No pipes or power.', 'earthcost'),
            cost('Adobe materials', '$15 to $25 a sq ft', 'Same source. The work is slow and heavy.', 'earthcost'),
            cost('Wood frame materials, to compare', '$50 to $100 a sq ft', 'Same source.', 'earthcost'),
            cost('A well, if there’s no water at the street', '$30,000 to $80,000', 'This is why land with pipes nearby matters so much.', 'earthcost'),
            cost('13 finished homes of 600 sq ft, land and pipes too', 'About $255,000 each', 'Regular homes in Tempe, Arizona: $3,314,499 for all 13.', 'tempe'),
        ],
        costNote: 'Cheap walls don’t make a cheap home. Land, plans, pipes, power and the roof cost more than the clay. Free land and donated trades save the most.',
        fund: [
            item('Split the house into parts', 'Ask one giver for each part: the plan, the land, the base, the roof, the pipes, the windows. Nobody is asked for a whole house.'),
            item('Ask the city for the plan and the land', 'Phoenix set aside $1 million for preapproved plans that are free to owners, and $4 million to build homes on city land. Ask what your city has.', 'phxmoney'),
            item('Ask a land trust', 'A community land trust keeps the land so the home stays affordable. In Tempe, 13 small homes sit on a 99-year land trust.', 'tempe'),
            item('Ask trades for one day', 'One day from an electrician, a plumber and a roofer is worth more than most cash gifts. Get their license number and thank them by name if they like.'),
            item('Teach it', 'Your charity can sell seats at a weekend wall class with a skilled teacher. People already pay to learn this.', 'canelo'),
            ...MONEY_HOME,
        ],
        legal: [
            item('Preapproved plans', 'In Arizona, a city can’t limit who submits a plan to its preapproved plan program, and it must post the plans it approves. Other Arizona cities may use them too. You still need a permit for each home.', 'preapproved'),
            item('Which walls the code covers', 'Phoenix’s home code includes the chapters on light straw-clay (BI) and straw bale (BJ). It doesn’t list cob (BK). A wall outside the code usually needs its own engineered design. Your town may differ, so ask.', 'phxcode'),
            item('No permit, no home', 'Some rural counties let owners build with fewer inspections. That can make loans, insurance and selling hard. Don’t use it for a home you give to someone else.'),
            item('Fair housing', 'The rules for who gets the home must be fair and written down. The charity applies them, not the builders. Have a lawyer read them.'),
            item('Taxes for the person moving in', 'A free or cheap home can affect taxes and benefits. Have the charity check before anyone signs.'),
            ...LEGAL_ALL,
        ],
        posts: [
            'We want to give away a house plan. First we need one engineer. Who do you know?',
            'This wall is clay and straw. It started this morning as a pile on the ground.',
            'You don’t need to know how to build. Can you stomp in mud? Saturday at 9.',
            'We need one lot with water at the street. Do you know who owns one? Tag them.',
            'One plan. One home. Then any town can use it. Here’s how far we are.',
        ],
        videos: [
            video('Mud to wall, ten seconds', ['A pile of clay and straw on a tarp', 'Bare feet mixing it, one laugh', 'The same spot at noon: a wall', '“Next Saturday, 9 o’clock. Bring one friend.”']),
            video('Who do you know?', ['One person holds up a hand-drawn house plan', '“We want to give this away.”', '“An engineer has to stamp it first.”', '“Send this to one person who builds for a living.”']),
        ],
        event: { title: 'Build a practice wall', bring: 'Old clothes, closed shoes, gloves, water and one friend' },
    },
    // =================================================================================================
    {
        key: 'garden', slug: 'food-gardens', group: 'food-garden', emoji: '🥕', name: 'Free food garden',
        size: 'Start with 6 to 10 raised beds', time: 'About two months to the first harvest',
        intro: 'Turn an empty lot into food anyone can pick up for free. It feeds people, cools the block and gives neighbors a reason to meet.',
        stages: [
            stage('land', 'Find the spot', 'Week 1', 'Look for 6 to 8 hours of sun, a water tap and a bus stop or homes close by. Schools, churches and clinics often say yes.', ['List three spots and who owns them', 'Check for shade at 9, 12 and 3', 'Ask the people who live next to it what they’d eat']),
            stage('agree', 'Get it in writing', 'Weeks 2 and 3', 'Ask for at least three years. Many gardens pay $1 a year.', ['Write down who pays for water', 'Say who holds the insurance', 'Agree what happens if the owner wants the land back']),
            stage('soil', 'Test the soil', 'Weeks 2 to 4', 'Old lots can have lead in them. Send a sample to your county extension office and ask for lead and heavy metals, not just plant food.', ['Look up what used to be there', 'Send the sample and wait for the result', 'If you’re not sure, use raised beds with clean soil, or pick another spot']),
            stage('beds', 'Build the beds', 'One Saturday', 'Ten people can build and fill six beds in a morning.', ['Call 811 before you dig. It’s free', 'Build beds 4 feet wide, so you can reach the middle', 'Make two beds waist high for people who can’t kneel']),
            stage('plant', 'Plant what people eat', 'The same week', 'Plant what neighbors asked for and what grows this month where you live. Greens and herbs come up fast.', ['Ask your extension office for a planting calendar', 'Put a sign on each bed: what it is and when to pick it', 'Set up drip water on a timer']),
            stage('crew', 'Set the watering crew', 'Week 6', 'Gardens fail in August, not April. Give each week of the year a name.', ['Fill a list with one family or team a week', 'Pick two people who hold the tap key', 'Meet once a week, same time, with something to eat']),
            stage('harvest', 'Give it away', 'From about week 8', 'Weigh it, write it down and share it the same day.', ['Set a free table with no questions asked', 'Take the rest to a food bank or a free store', 'Log the pounds here']),
            stage('grow', 'Do the next one', 'Season two', 'Plant fruit trees, save seed and help the next block start.', ['Add trees with the owner’s yes', 'Teach one class a month', 'Give the next garden your extra seedlings and your notes']),
        ],
        pallets: 'Pallets stamped HT make good compost bins, fences and benches. Don’t grow food in ones that are stamped MB, stained or unmarked.',
        costs: [
            cost('A basic garden on a quarter acre', '$1,000 to $5,000', 'Beds, soil, tools and water. No paid staff.', 'ncstate'),
            cost('Running it each year', 'Often under $1,000', 'Seeds, water and repairs.', 'ncstate'),
            cost('Land', 'Often $1 a year', 'On a lease of at least three years.', 'aces'),
        ],
        costNote: 'Water is the one to settle first. A lot with no tap can cost more to connect than the whole garden.',
        fund: [
            item('Sponsor a bed', 'A family, shop or class pays for one bed and gets its name on it. Price it from your own list, wood and soil included.'),
            item('Sell plants in spring', 'Grow extra tomato and pepper plants. Take orders in winter, hand them over in April, and the garden pays for itself. The charity partner takes the money.'),
            item('Ask for soil, wood and mulch', 'Tree crews often give away wood chips. Ask a garden center for last season’s seeds.'),
            item('Big grants, later', 'USDA’s Community Food Projects gave $25,000 to $50,000 for planning and up to $400,000 for projects in 2026, to nonprofits that match it one for one. That round closed July 16, 2026. Watch for the next.', 'nifa'),
            ...MONEY_HOME,
        ],
        legal: [
            item('The land', 'Get the owner’s written permission, the dates and who’s responsible if someone gets hurt. The owner may ask you to carry insurance.', 'aces'),
            item('City rules', 'Ask if gardens are allowed on that lot, and about sheds, fences, bees and chickens. Most cities have a page for this.'),
            item('Soil', '“Clean fill” isn’t the same as safe garden soil. Buy soil from a supplier who can show a test.', 'epa'),
            item('Giving food away', 'Federal law protects people who give good food in good faith to a nonprofit that hands it out. States can add more. Arizona also covers giving to “any other person”.', 'azfood'),
            item('Keep it simple', 'Give whole fruit and vegetables. Cutting, cooking or canning brings in health department rules.'),
            ...LEGAL_ALL,
        ],
        posts: [
            'This lot has been empty for years. By spring it’s lunch. Who’s in?',
            'Six beds. One morning. Ten people. Come get your hands dirty on Saturday.',
            'First harvest today. We gave all of it away before noon. Want to help with the next one?',
            'What did your grandmother grow? Tell us and we’ll plant it.',
            'We need someone to water for one week in August. Just one. Will you take it?',
        ],
        videos: [
            video('Dirt to dinner', ['The empty lot from one spot', 'Same spot, beds going in', 'Same spot, green everywhere', 'A full bag handed over. “Free. Take what you need.”']),
            video('One bed, one minute', ['Boards on the ground', 'Screws, soil, seedlings', 'Water', '“That’s 90 minutes and four people. We need five more beds.”']),
        ],
        event: { title: 'Build and plant the first two beds', bring: 'Gloves, a hat, water and one friend' },
    },
    // =================================================================================================
    {
        key: 'store', slug: 'free-groceries', group: 'free-grocery', emoji: '🛒', name: 'Free grocery store',
        size: 'Start with one table, once a week', time: 'A first table in two weeks, a shop in 6 to 12 months',
        intro: 'It looks like a grocery store. People take a basket and choose what they want. The price is zero, and nobody asks why they came.',
        stages: [
            stage('ask', 'Find the gap', 'Week 1', 'Call the food bank and 211. Ask which part of town has nothing nearby, and which days nobody’s open.', ['Map every pantry and its hours', 'Ask ten people what they can’t get', 'Pick the day and the place nobody covers']),
            stage('partner', 'Join the food bank', 'Weeks 1 to 8', 'Food banks give food to partner groups. They’ll want a charity or church in charge, a food safety class and safe storage.', ['Ask how to become a partner', 'If you can’t be one yet, work under one that is', 'Take the food handler class. It’s a few hours']),
            stage('table', 'Run one free table', 'Week 2', 'One folding table outside a church or library. Sealed food and whole vegetables. See who comes and what goes first.', ['Get the owner’s yes', 'Bring food that keeps: rice, beans, fruit', 'Write down what ran out']),
            stage('supply', 'Line up the food', 'Months 1 to 3', 'Stores, bakeries and farms have good food they can’t sell. Ask for a set day and always turn up.', ['Ask five shops for a weekly pickup', 'Get coolers, a thermometer and two drivers', 'Ask food gardens near you for their extra']),
            stage('room', 'Find the room', 'Months 3 to 6', 'A classroom, an empty shop or a church hall. It needs a door at street level, power for fridges and a bus stop.', ['Ask for a year free or cheap', 'Check with the city and the health department before you sign', 'Plan one loop: come in, choose, pack, leave']),
            stage('setup', 'Make it feel like a store', 'One weekend', 'Shelves, baskets, price tags that say “free”, good light, music. No line outside.', ['Put fruit and vegetables first', 'Use signs with pictures, in the languages people speak', 'Set limits by what’s in stock, the same for everyone']),
            stage('open', 'Open the doors', 'Opening day', 'Start with two short shifts a week and keep the same hours. Greet people by name.', ['No ID, no proof, no questions about why', 'Check fridges and dates every shift', 'Let shoppers join the team if they want to']),
            stage('last', 'Make it last', 'Every month', 'Count shopping trips, pounds and what you threw away. Show it to the people who fund you.', ['Keep three months of costs in the bank', 'Ask shoppers what to change', 'Help the next neighborhood start its table']),
        ],
        costs: [
            cost('One table, once a week', 'A few hundred dollars', 'Our estimate: table, coolers, thermometer, signs and first food.'),
            cost('A small shop run by volunteers', '$1,500 to $5,000 a month', 'Our estimate: rent, power, insurance, fuel and food you buy. Free space cuts it a lot.'),
            cost('A full market with staff', 'About $500,000 a year', 'The Market at UCC in Newark, New Jersey. It serves about 60 households a day.', 'newark'),
        ],
        costNote: 'Letting people choose costs more in staff and space. People who run them say much less gets thrown away.',
        fund: [
            item('Sponsor a shelf', 'A business pays for one shelf for a month: rice, diapers, fruit. A small sign says thank you.'),
            item('Round up at the till', 'Ask a local shop to let customers round up for one month. The money goes to your charity partner.'),
            item('Monthly givers', 'A hundred people at $10 a month is $1,000 you can count on. Start there before you sign a lease.'),
            item('Hospitals and health plans', 'Good food keeps people well. Ask your local hospital who runs its community benefit money.'),
            item('Food bank grants', 'Many food banks help partners pay for fridges, shelves and vans. Ask on day one.'),
            ...MONEY_HOME,
        ],
        legal: [
            item('Giving food away', 'Federal law protects people and shops who give good food in good faith to a nonprofit that gives it out free. It doesn’t cover gross carelessness. Shops, farms and restaurants can also give straight to people. A private person is covered by giving through a nonprofit.', 'emerson'),
            item('Health permit', 'Ask the county health department before the first table. Sealed food and whole vegetables are the easy start. Fridges, cut fruit and hot food usually need more.'),
            item('Food safety', 'Keep cold food at 41°F or below, check recalls each week, and don’t take home-canned food. Many foods are fine past a “best by” date. Baby formula isn’t.'),
            item('Free means free', 'Don’t ask for money, work, prayer or an ID in return. That keeps you inside the food donation law, and it’s right.', 'emerson'),
            item('Treat people the same', 'If your food comes from the government, there are extra rules on fairness and on showing the notice. Your food bank will train you.'),
            ...LEGAL_ALL,
        ],
        posts: [
            'It looks like a grocery store. You take a basket. The price is zero. We’re opening one here.',
            'Someone on your street skipped dinner so their kids could eat. We can fix that with one table.',
            'We don’t ask why you came. We ask if you like ripe bananas or green ones.',
            'Do you own a shop? What do you throw out at closing? We’ll pick it up at 8, every night.',
            'Our first free table is this Saturday. Bring a bag of rice, or bring yourself.',
        ],
        videos: [
            video('The price is zero', ['A hand picks up a tomato and turns the tag', 'The tag says “free”', 'A full basket at the door, no till', '“Opening soon. Help us stock it.”']),
            video('Closing time', ['Bread going into a trash bag at a bakery', 'A driver catches it at the door', 'The same bread on our shelf next morning', '“One stop. Forty loaves. Who can drive on Tuesdays?”']),
        ],
        event: { title: 'One free grocery table', bring: 'One bag of rice or beans if you can, and one friend' },
    },
];

export const getProject = (key) => PROJECTS.find((p) => p.key === key) || null;
export const projectForGroup = (starterId) => PROJECTS.find((p) => p.group === starterId) || null;

export const LEGAL_NOTE = 'This is general information for the United States, checked in December 2026. It isn’t legal advice, and rules differ by city and state. Ask a lawyer before you sign a lease, open a building or let anyone move in. Law school clinics and bar associations often help community groups for free.';
