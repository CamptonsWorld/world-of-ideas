// The shared skills list: one vocabulary for profiles, plan tasks, commitments,
// roles, portfolio work and (next) Open Work listings and vouches.
//
// The database holds the same list in public.skills (migration
// 20261231905000_skills_vocabulary.sql). `npm run test:skills` fails if the two
// drift, so change both together: edit this file, then run
// `node scripts/build-skills-sql.mjs` and paste its output into a NEW migration
// (never edit a migration that already ran on the live database).
//
// Rules for entries:
//   slug     lowercase kebab, never renamed once live (vouches and filters store it)
//   name     what people see, sentence case, 2-40 characters
//   family   one of SKILL_FAMILIES
//   aliases  lowercase words people type that mean the same skill

export const SKILL_FAMILIES = [
    { id: 'build', name: 'Build and repair' },
    { id: 'grow', name: 'Grow and restore land' },
    { id: 'care', name: 'Care and health' },
    { id: 'teach', name: 'Teach and mentor' },
    { id: 'code', name: 'Code and data' },
    { id: 'design', name: 'Design and media' },
    { id: 'words', name: 'Words and languages' },
    { id: 'organize', name: 'Organize and lead' },
    { id: 'money', name: 'Money and law' },
    { id: 'civic', name: 'Civic and policy' },
    { id: 'science', name: 'Science and environment' },
    { id: 'business', name: 'Business and operations' },
    { id: 'trades', name: 'Everyday trades' },
];

const s = (slug, name, family, aliases = []) => ({ slug, name, family, aliases });

export const SKILLS = [
    // Build and repair
    s('carpentry', 'Carpentry', 'build', ['woodworking', 'joinery', 'framing']),
    s('construction', 'Construction', 'build', ['building', 'general contracting', 'construction work']),
    s('electrical-work', 'Electrical work', 'build', ['electrician', 'electrical', 'wiring']),
    s('plumbing', 'Plumbing', 'build', ['plumber']),
    s('solar-installation', 'Solar installation', 'build', ['solar', 'solar panels', 'pv install', 'solar pv']),
    s('home-repair', 'Home repair', 'build', ['handyman', 'diy', 'fixing things', 'repairs']),
    s('electronics-repair', 'Electronics repair', 'build', ['electronics', 'soldering', 'repair cafe']),
    s('3d-printing', '3D printing', 'build', ['3d print', 'additive manufacturing', 'cad printing']),
    s('weatherization', 'Weatherization', 'build', ['insulation', 'home energy retrofit', 'retrofits']),
    s('accessibility-modifications', 'Accessibility modifications', 'build', ['ramps', 'home modifications']),

    // Grow and restore land
    s('gardening', 'Gardening', 'grow', ['garden', 'community garden', 'horticulture']),
    s('urban-farming', 'Urban farming', 'grow', ['urban agriculture', 'farming', 'agriculture']),
    s('composting', 'Composting', 'grow', ['compost', 'soil building']),
    s('tree-planting', 'Tree planting', 'grow', ['trees', 'reforestation', 'urban forestry', 'arborist']),
    s('permaculture', 'Permaculture', 'grow', ['regenerative agriculture', 'agroecology']),
    s('beekeeping', 'Beekeeping', 'grow', ['bees', 'apiculture', 'pollinators']),
    s('habitat-restoration', 'Habitat restoration', 'grow', ['restoration', 'native plants', 'rewilding', 'conservation']),
    s('water-harvesting', 'Water harvesting', 'grow', ['rainwater harvesting', 'greywater', 'irrigation']),
    s('cleanup-crews', 'Cleanups', 'grow', ['litter pickup', 'beach cleanup', 'park cleanup', 'cleanup']),

    // Care and health
    s('first-aid', 'First aid', 'care', ['cpr', 'first responder', 'emergency response']),
    s('mental-health-support', 'Mental health support', 'care', ['peer support', 'counseling', 'crisis support', 'mental health']),
    s('elder-care', 'Elder care', 'care', ['senior care', 'caregiving', 'eldercare']),
    s('child-care', 'Child care', 'care', ['childcare', 'babysitting', 'youth work']),
    s('nursing', 'Nursing', 'care', ['nurse', 'rn', 'clinical care']),
    s('community-health', 'Community health', 'care', ['public health', 'health outreach', 'community health worker']),
    s('nutrition', 'Nutrition', 'care', ['dietetics', 'healthy eating', 'nutritionist']),
    s('disability-support', 'Disability support', 'care', ['disability services', 'accessibility support']),
    s('harm-reduction', 'Harm reduction', 'care', ['street outreach']),

    // Teach and mentor
    s('tutoring', 'Tutoring', 'teach', ['tutor', 'homework help']),
    s('teaching', 'Teaching', 'teach', ['teacher', 'education', 'instruction']),
    s('curriculum-design', 'Curriculum design', 'teach', ['instructional design', 'lesson planning', 'course design']),
    s('mentoring', 'Mentoring', 'teach', ['mentor', 'mentorship']),
    s('coaching', 'Coaching', 'teach', ['coach', 'life coaching', 'career coaching']),
    s('workshop-facilitation', 'Running workshops', 'teach', ['workshops', 'training', 'trainer']),
    s('digital-literacy', 'Digital literacy', 'teach', ['computer skills', 'tech help', 'digital skills']),
    s('youth-programs', 'Youth programs', 'teach', ['youth mentoring', 'after school', 'scouting']),

    // Code and data
    s('web-development', 'Web development', 'code', ['web dev', 'frontend', 'front-end', 'react', 'javascript', 'html', 'css', 'websites', 'full stack', 'fullstack']),
    s('mobile-apps', 'Mobile apps', 'code', ['ios', 'android', 'mobile development', 'react native', 'flutter', 'swift', 'kotlin']),
    s('backend-development', 'Backend development', 'code', ['backend', 'back-end', 'apis', 'node', 'python', 'server', 'software engineering', 'programming', 'coding']),
    s('databases', 'Databases', 'code', ['sql', 'postgres', 'postgresql', 'database', 'supabase']),
    s('data-analysis', 'Data analysis', 'code', ['analytics', 'spreadsheets', 'excel', 'data analyst', 'statistics']),
    s('data-science', 'Data science', 'code', ['data scientist', 'modeling']),
    s('machine-learning', 'Machine learning', 'code', ['ml', 'deep learning', 'ai engineering']),
    s('ai-tools', 'AI tools', 'code', ['ai', 'prompting', 'prompt engineering', 'llms', 'chatgpt', 'claude', 'ai agents']),
    s('cybersecurity', 'Cybersecurity', 'code', ['security', 'infosec', 'appsec', 'pentesting']),
    s('devops', 'DevOps and hosting', 'code', ['devops', 'cloud', 'hosting', 'infrastructure', 'sysadmin', 'it support', 'it']),
    s('gis-mapping', 'Maps and GIS', 'code', ['gis', 'mapping', 'qgis', 'arcgis', 'openstreetmap', 'maps']),
    s('open-source', 'Open source', 'code', ['open source maintenance', 'github', 'git']),
    s('hardware-iot', 'Hardware and sensors', 'code', ['arduino', 'raspberry pi', 'iot', 'sensors', 'embedded']),

    // Design and media
    s('graphic-design', 'Graphic design', 'design', ['design', 'graphics', 'branding', 'logo design', 'canva', 'visual design']),
    s('ux-design', 'UX design', 'design', ['ui', 'ux', 'ui/ux', 'product design', 'figma', 'user research', 'interaction design']),
    s('illustration', 'Illustration', 'design', ['drawing', 'art', 'comics']),
    s('photography', 'Photography', 'design', ['photos', 'photographer']),
    s('video-production', 'Video production', 'design', ['video', 'video editing', 'filmmaking', 'videography']),
    s('animation', 'Animation', 'design', ['motion graphics', 'motion design']),
    s('audio-podcasting', 'Audio and podcasts', 'design', ['podcasting', 'podcast', 'audio editing', 'sound']),
    s('music', 'Music', 'design', ['musician', 'songwriting', 'music production']),
    s('architecture', 'Architecture', 'design', ['architect', 'urban design', 'landscape architecture']),

    // Words and languages
    s('writing', 'Writing', 'words', ['writer', 'content writing', 'blogging']),
    s('editing', 'Editing', 'words', ['editor', 'proofreading', 'copy editing']),
    s('grant-writing', 'Grant writing', 'words', ['grants', 'grant applications', 'proposal writing']),
    s('journalism', 'Journalism', 'words', ['reporting', 'reporter', 'news']),
    s('translation', 'Translation', 'words', ['translator', 'interpreting', 'interpreter', 'localization']),
    s('storytelling', 'Storytelling', 'words', ['narrative', 'story']),
    s('social-media', 'Social media', 'words', ['social media management', 'content creation', 'tiktok', 'instagram', 'twitter']),
    s('technical-writing', 'Technical writing', 'words', ['documentation', 'docs', 'how-to guides']),

    // Organize and lead
    s('project-management', 'Project management', 'organize', ['pm', 'project manager', 'planning', 'agile', 'scrum']),
    s('event-planning', 'Event planning', 'organize', ['events', 'event organizing', 'event management']),
    s('community-organizing', 'Community organizing', 'organize', ['organizing', 'organizer', 'grassroots', 'mobilizing']),
    s('volunteer-coordination', 'Volunteer coordination', 'organize', ['volunteer management', 'volunteer coordinator']),
    s('facilitation', 'Facilitation', 'organize', ['meeting facilitation', 'mediation', 'conflict resolution']),
    s('fundraising', 'Fundraising', 'organize', ['crowdfunding', 'donor relations']),
    s('partnerships', 'Partnerships', 'organize', ['partnership building', 'coalition building', 'networking']),
    s('public-speaking', 'Public speaking', 'organize', ['speaking', 'presentations', 'public speaker']),
    s('leadership', 'Leadership', 'organize', ['team leadership', 'management', 'team lead']),
    s('moderation', 'Community moderation', 'organize', ['moderator', 'content moderation', 'trust and safety']),

    // Money and law
    s('bookkeeping', 'Bookkeeping', 'money', ['bookkeeper', 'quickbooks']),
    s('accounting', 'Accounting', 'money', ['accountant', 'cpa', 'taxes', 'tax prep']),
    s('budgeting', 'Budgeting', 'money', ['budgets', 'financial modeling', 'finance']),
    s('financial-literacy', 'Financial literacy', 'money', ['money coaching', 'personal finance']),
    s('legal-research', 'Legal research', 'money', ['law', 'legal', 'paralegal', 'lawyer', 'attorney']),
    s('nonprofit-admin', 'Nonprofit admin', 'money', ['nonprofit management', 'compliance', 'board governance']),

    // Civic and policy
    s('advocacy', 'Advocacy', 'civic', ['activism', 'campaigning', 'campaigns']),
    s('policy-research', 'Policy research', 'civic', ['policy', 'policy analysis', 'policy writing', 'public policy']),
    s('voter-outreach', 'Voter outreach', 'civic', ['voter registration', 'civic engagement', 'get out the vote']),
    s('local-government', 'Local government', 'civic', ['city council', 'public comment', 'municipal']),
    s('community-research', 'Community surveys', 'civic', ['surveys', 'needs assessment', 'canvassing']),

    // Science and environment
    s('research', 'Research', 'science', ['academic research', 'scientist', 'literature review']),
    s('climate-science', 'Climate science', 'science', ['climate', 'climate change', 'carbon accounting']),
    s('environmental-science', 'Environmental science', 'science', ['ecology', 'environment', 'biology']),
    s('water-quality', 'Water quality testing', 'science', ['water testing', 'water quality']),
    s('energy-efficiency', 'Energy efficiency', 'science', ['energy audits', 'clean energy', 'renewable energy', 'energy']),
    s('waste-reduction', 'Waste reduction', 'science', ['recycling', 'zero waste', 'circular economy', 'upcycling']),
    s('engineering', 'Engineering', 'science', ['engineer', 'mechanical engineering', 'civil engineering', 'electrical engineering']),
    s('citizen-science', 'Citizen science', 'science', ['field data', 'species counts', 'air quality monitoring']),

    // Business and operations
    s('marketing', 'Marketing', 'business', ['growth', 'digital marketing', 'seo', 'email marketing']),
    s('sales', 'Sales', 'business', ['business development', 'selling']),
    s('customer-support', 'Customer support', 'business', ['customer service', 'help desk', 'support']),
    s('operations', 'Operations', 'business', ['ops', 'admin', 'administration', 'office management']),
    s('logistics', 'Logistics', 'business', ['supply chain', 'inventory', 'warehousing', 'distribution']),
    s('entrepreneurship', 'Starting a business', 'business', ['entrepreneur', 'startup', 'founder', 'small business']),
    s('product-management', 'Product management', 'business', ['product manager', 'product']),
    s('business-planning', 'Business planning', 'business', ['business plans', 'strategy', 'consulting']),
    s('cooperatives', 'Co-ops and shared ownership', 'business', ['co-op', 'coop', 'cooperative', 'worker cooperative']),

    // Everyday trades
    s('driving', 'Driving', 'trades', ['driver', 'rides', 'transport']),
    s('delivery', 'Delivery', 'trades', ['deliveries', 'courier', 'food delivery']),
    s('bike-repair', 'Bike repair', 'trades', ['bicycle repair', 'bike mechanic', 'bikes']),
    s('auto-mechanics', 'Auto mechanics', 'trades', ['mechanic', 'car repair', 'ev repair']),
    s('welding', 'Welding', 'trades', ['welder', 'metalwork', 'fabrication']),
    s('sewing', 'Sewing', 'trades', ['tailoring', 'mending', 'textiles']),
    s('cooking', 'Cooking', 'trades', ['cook', 'chef', 'meal prep', 'food prep']),
    s('food-safety', 'Food safety', 'trades', ['food handling', 'servsafe', 'food bank']),
    s('cleaning', 'Cleaning', 'trades', ['janitorial', 'housekeeping']),
    s('moving-help', 'Moving and heavy lifting', 'trades', ['moving', 'lifting', 'heavy lifting']),
];

const BY_SLUG = new Map(SKILLS.map((k) => [k.slug, k]));

// Same rule as public.woi_skill_key: lowercase, single spaces, & -> and.
export const skillKey = (text) => String(text ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\s+/g, ' ')
    .trim();

const BY_KEY = new Map();
for (const k of SKILLS) {
    for (const key of [k.slug, k.slug.replace(/-/g, ' '), skillKey(k.name), ...k.aliases]) {
        if (!BY_KEY.has(key)) BY_KEY.set(key, k.slug);
    }
}

// Any free text, name or alias -> its slug, or null when it is not on the list.
export const skillSlug = (text) => {
    const key = skillKey(text);
    return BY_KEY.get(key) || BY_KEY.get(key.replace(/ /g, '-')) || null;
};

export const skillName = (slug) => BY_SLUG.get(slug)?.name || null;
export const skillBySlug = (slug) => BY_SLUG.get(slug) || null;

// Display names in the order given, unknown entries kept (trimmed, 40 chars),
// duplicates removed. Mirrors public.woi_canonical_skills.
export const canonicalSkills = (list, max = null) => {
    const out = [];
    const seen = new Set();
    for (const raw of Array.isArray(list) ? list : []) {
        const trimmed = String(raw ?? '').replace(/\s+/g, ' ').trim();
        if (trimmed.length < 2) continue;
        const slug = skillSlug(trimmed);
        const name = slug ? skillName(slug) : trimmed.slice(0, 40);
        const k = name.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(name);
        if (max && out.length >= max) break;
    }
    return out;
};

// Suggestions for a picker: name or alias starts with / contains the text.
export const searchSkills = (text, limit = 8) => {
    const key = skillKey(text);
    if (!key) return [];
    const scored = [];
    for (const k of SKILLS) {
        const name = k.name.toLowerCase();
        let score = 0;
        if (name.startsWith(key)) score = 3;
        else if (k.aliases.some((a) => a.startsWith(key))) score = 2;
        else if (name.includes(key) || k.aliases.some((a) => a.includes(key))) score = 1;
        if (score) scored.push({ k, score });
    }
    return scored.sort((a, b) => b.score - a.score || a.k.name.localeCompare(b.k.name)).slice(0, limit).map((x) => x.k);
};
