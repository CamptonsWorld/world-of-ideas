-- World of Ideas: starter cause campaigns for the launch simulation.
--
-- Run after the 20270104100000_cause_campaigns migration. Adds one draft
-- campaign for each cause agent. Drafts are hidden from members: an admin
-- reads each one in Founder home > Causes, edits the words and dates, and
-- sets it live. Nothing here is real progress; real totals come only from
-- members logging what they did.
--
-- Rows are flagged is_seed. remove_seed.sql removes the ones still in draft;
-- a campaign an admin has launched is real and stays. Safe to run more than once.

insert into public.cause_campaigns (id, agent_key, cause, title, goal, action_label, unit, target,
  flagship_slug, how_to, safety_note, is_seed)
values
  (md5('seed-cause-hunger')::uuid, 'hunger', 'World hunger', '10,000 meals shared',
   'Get 10,000 meals to people who need them, one food bank shift, meal drive or community fridge at a time.',
   'meals shared', 'meals', 10000, null,
   'Sign up for a shift at your local food bank or pantry, cook for a community fridge, or run a small food drive with neighbors. Log the meals you helped serve or the food you gave (about 1.2 pounds of food is one meal).',
   'Go through a food bank or pantry for anything you cook or collect, so it''s handled safely. Never post photos of the people you serve.',
   true),
  (md5('seed-cause-water')::uuid, 'water', 'Clean water', '1,000 storm drains cleared',
   'Clear 1,000 storm drains of leaves and trash before the next big rain, so it doesn''t flow straight into rivers and the sea.',
   'storm drains cleared', 'drains', 1000, 'cleanup-weekend',
   'Pick a drain on your street, rake leaves and trash off the grate (never lift it), and bag it. Many cities run adopt-a-drain programs you can join.',
   'Wear gloves, stay out of the road, and never open or climb into a drain. Skip it when it''s raining.',
   true),
  (md5('seed-cause-trees')::uuid, 'trees', 'Trees and climate', '5,000 trees planted and cared for',
   'Plant or care for 5,000 trees with parks, schools and local nurseries, and keep them alive through their first summer.',
   'trees planted or cared for', 'trees', 5000, 'forest-day',
   'Join a park or city planting day, plant a native tree where you have permission, or water and mulch young street trees. Log each tree you planted or cared for.',
   'Only plant where you have permission. Call your local "call before you dig" line before digging.',
   true),
  (md5('seed-cause-oceans')::uuid, 'oceans', 'Oceans and cleanups', '20,000 pounds of trash out of the water',
   'Pull 20,000 pounds of trash from beaches, rivers and dry washes. Inland counts: trash in a wash ends up in the sea.',
   'pounds of trash removed', 'pounds', 20000, 'oceans-day',
   'Grab a bag and gloves, clean a stretch of shore, riverbank or wash, and weigh what you collect (a full kitchen bag is about 10 pounds).',
   'Wear gloves and closed shoes, leave needles and anything hazardous for the city to collect, and never go alone near fast water.',
   true),
  (md5('seed-cause-learning')::uuid, 'learning', 'Learning for all', '2,000 hours of tutoring and reading',
   'Give 2,000 hours of free tutoring, reading help and skills teaching, in public places or online.',
   'hours taught', 'hours', 2000, null,
   'Volunteer with a library, school or literacy group, or teach a skill online. Log the hours you spent teaching.',
   'Meet young people only through a school, library or program that checks volunteers, and in public places.',
   true),
  (md5('seed-cause-shelter')::uuid, 'shelter', 'Homes and shelter', '3,000 warm kits delivered',
   'Pack and deliver 3,000 warm kits (socks, a hat, gloves, a blanket, water) through local shelters this winter.',
   'warm kits delivered', 'kits', 3000, 'day-of-service',
   'Ask your local shelter what they need most, pack kits with friends, and drop them off with the shelter so they reach the right people.',
   'Hand kits to shelters and outreach teams. Never post photos or names of the people who receive them.',
   true),
  (md5('seed-cause-blood')::uuid, 'blood', 'Health and blood donation', '500 blood donations',
   'Get 500 people to give blood at licensed blood centers and drives.',
   'blood donations', 'donations', 500, null,
   'Check your eligibility on your blood center''s site, book a time, and give. Log one donation per visit.',
   'Follow your blood center''s eligibility rules. This campaign never gives medical advice.',
   true),
  (md5('seed-cause-civic')::uuid, 'civic', 'Local democracy', '1,000 public comments at local meetings',
   'Help 1,000 people speak up at city council, school board and county meetings, on any topic they care about.',
   'public comments made', 'comments', 1000, null,
   'Find your next local meeting, sign up for public comment (in person or in writing), and say your piece in your own words.',
   'This campaign is strictly nonpartisan. It never backs a party, candidate or ballot side.',
   true),
  (md5('seed-cause-welcome')::uuid, 'welcome', 'Welcome team', '1,000 newcomers welcomed',
   'Help 1,000 new members post their first idea, join a club or find a crew in their first week.',
   'newcomers welcomed', 'newcomers', 1000, null,
   'Answer a new member''s first post, invite them to a club, or help them shape their first idea. Log each person you helped get started.',
   'Be kind and patient. Never ask newcomers for personal details.',
   true)
on conflict (id) do nothing;
