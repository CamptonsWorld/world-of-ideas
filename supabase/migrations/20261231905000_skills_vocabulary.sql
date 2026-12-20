-- Shared skills list: one vocabulary for profiles, plan tasks, commitments,
-- roles and portfolio work (and next, Open Work listings and vouches).
--
--   skills                    the list (slug, display name, family, aliases)
--   woi_skill_key(text)       normalizes typed text the same way as src/data/skills.js
--   woi_skill_slug(text)      any text, name or alias -> slug, or null when unknown
--   woi_canonical_skills(..)  text[] -> display names, unknown kept, duplicates removed
--   skill_demand(..)          per skill: open roles, open plan tasks, members who have it
--
-- Triggers rewrite skills arrays to display names on save, so "web dev",
-- "React" and "Web Development" all become "Web development" and matching
-- works across the site. Unknown skills are kept as typed (trimmed).
-- The same list lives in src/data/skills.js; `npm run test:skills` checks both match.

create table public.skills (
  slug       text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 40),
  name       text not null check (length(name) between 2 and 40),
  family     text not null check (family in ('build', 'grow', 'care', 'teach', 'code', 'design', 'words',
                                              'organize', 'money', 'civic', 'science', 'business', 'trades')),
  aliases    text[] not null default '{}',
  esco_uri   text check (esco_uri is null or esco_uri ~ '^http://data\.europa\.eu/esco/skill/[0-9a-f-]+$'),
  sort       integer not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index idx_skills_name on public.skills (lower(name));

alter table public.skills enable row level security;
create policy skills_read on public.skills for select using (true);
revoke insert, update, delete on public.skills from anon, authenticated;

-- Lowercase, & -> and, single spaces. Must match skillKey() in src/data/skills.js.
create function public.woi_skill_key(p_text text)
returns text language sql immutable set search_path = public as $$
  select trim(regexp_replace(replace(lower(coalesce(p_text, '')), '&', ' and '), '\s+', ' ', 'g'));
$$;

create function public.woi_skill_slug(p_text text)
returns text language sql stable set search_path = public as $$
  select s.slug from public.skills s, (select public.woi_skill_key(p_text) k) x
  where s.is_active and x.k <> ''
    and (s.slug = x.k or s.slug = replace(x.k, ' ', '-') or replace(s.slug, '-', ' ') = x.k
         or public.woi_skill_key(s.name) = x.k or x.k = any (s.aliases))
  order by (public.woi_skill_key(s.name) = x.k) desc, s.sort
  limit 1;
$$;

create function public.woi_canonical_skills(p_skills text[], p_max integer default null)
returns text[] language sql stable set search_path = public as $$
  select coalesce(array_agg(name order by first_pos), '{}')
  from (
    select (array_agg(name order by ord))[1] as name, min(ord) as first_pos
    from (
      select coalesce((select s.name from public.skills s where s.slug = public.woi_skill_slug(t)),
                      left(trim(regexp_replace(t, '\s+', ' ', 'g')), 40)) as name,
             ord
      from unnest(coalesce(p_skills, '{}')) with ordinality u(t, ord)
      where length(trim(coalesce(t, ''))) >= 2
    ) named
    group by lower(name)
    order by min(ord)
    limit coalesce(p_max, 100)
  ) kept;
$$;

-- Generic BEFORE trigger: each argument names a text[] column to rewrite.
-- An optional last argument 'max=N' caps the list.
create function public.woi_skills_canonical_trg()
returns trigger language plpgsql set search_path = public as $$
declare
  v_row jsonb := to_jsonb(new);
  v_patch jsonb := '{}'::jsonb;
  v_max integer := null;
  v_col text;
  i integer;
begin
  for i in 0 .. tg_nargs - 1 loop
    if tg_argv[i] like 'max=%' then v_max := substr(tg_argv[i], 5)::integer; end if;
  end loop;
  for i in 0 .. tg_nargs - 1 loop
    v_col := tg_argv[i];
    continue when v_col like 'max=%' or jsonb_typeof(v_row -> v_col) is distinct from 'array';
    if tg_op = 'UPDATE' and (to_jsonb(old) -> v_col) = (v_row -> v_col) then continue; end if;
    v_patch := v_patch || jsonb_build_object(v_col, to_jsonb(public.woi_canonical_skills(
      array(select jsonb_array_elements_text(v_row -> v_col)), v_max)));
  end loop;
  if v_patch <> '{}'::jsonb then
    new := jsonb_populate_record(new, v_patch);
  end if;
  return new;
end $$;

create trigger trg_skills_canonical before insert or update of skills, expertise on public.profiles
  for each row execute function public.woi_skills_canonical_trg('skills', 'expertise');
create trigger trg_skills_canonical before insert or update of skills on public.commitments
  for each row execute function public.woi_skills_canonical_trg('skills');
create trigger trg_skills_canonical before insert or update of skills on public.plan_tasks
  for each row execute function public.woi_skills_canonical_trg('skills');
create trigger trg_skills_canonical before insert or update of skills on public.roles
  for each row execute function public.woi_skills_canonical_trg('skills', 'max=8');
create trigger trg_skills_canonical before insert or update of skills on public.portfolio_items
  for each row execute function public.woi_skills_canonical_trg('skills', 'max=8');

-- Where people are needed: per skill, open roles and open plan tasks that ask
-- for it, and how many real members list it. Anyone can read it (counts only).
create function public.skill_demand(p_family text default null, p_limit integer default 50)
returns table (slug text, name text, family text, open_roles integer, open_tasks integer, members integer)
language sql stable security definer set search_path = public as $$
  with need as (
    select lower(x) k, 'role' kind from public.roles r, unnest(r.skills) x where r.status = 'open'
    union all
    select lower(x), 'task' from public.plan_tasks t, unnest(t.skills) x where t.status = 'open'
  ), have as (
    select lower(x) k, p.id from public.profiles p, unnest(p.skills || p.expertise) x
    where not p.is_seed and not p.is_banned
  )
  select d.slug, d.name, d.family, d.open_roles, d.open_tasks, d.members from (
    select s.slug, s.name, s.family,
           (select count(*)::integer from need n where n.k = lower(s.name) and n.kind = 'role') as open_roles,
           (select count(*)::integer from need n where n.k = lower(s.name) and n.kind = 'task') as open_tasks,
           (select count(distinct h.id)::integer from have h where h.k = lower(s.name)) as members,
           s.sort
    from public.skills s
    where s.is_active and (p_family is null or s.family = p_family)
  ) d
  order by d.open_roles + d.open_tasks desc, d.members desc, d.sort
  limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;

-- The list (generated by scripts/build-skills-sql.mjs from src/data/skills.js).
insert into public.skills (slug, name, family, aliases, sort) values
  ('carpentry', 'Carpentry', 'build', array['woodworking', 'joinery', 'framing'], 10),
  ('construction', 'Construction', 'build', array['building', 'general contracting', 'construction work'], 20),
  ('electrical-work', 'Electrical work', 'build', array['electrician', 'electrical', 'wiring'], 30),
  ('plumbing', 'Plumbing', 'build', array['plumber'], 40),
  ('solar-installation', 'Solar installation', 'build', array['solar', 'solar panels', 'pv install', 'solar pv'], 50),
  ('home-repair', 'Home repair', 'build', array['handyman', 'diy', 'fixing things', 'repairs'], 60),
  ('electronics-repair', 'Electronics repair', 'build', array['electronics', 'soldering', 'repair cafe'], 70),
  ('3d-printing', '3D printing', 'build', array['3d print', 'additive manufacturing', 'cad printing'], 80),
  ('weatherization', 'Weatherization', 'build', array['insulation', 'home energy retrofit', 'retrofits'], 90),
  ('accessibility-modifications', 'Accessibility modifications', 'build', array['ramps', 'home modifications'], 100),
  ('gardening', 'Gardening', 'grow', array['garden', 'community garden', 'horticulture'], 110),
  ('urban-farming', 'Urban farming', 'grow', array['urban agriculture', 'farming', 'agriculture'], 120),
  ('composting', 'Composting', 'grow', array['compost', 'soil building'], 130),
  ('tree-planting', 'Tree planting', 'grow', array['trees', 'reforestation', 'urban forestry', 'arborist'], 140),
  ('permaculture', 'Permaculture', 'grow', array['regenerative agriculture', 'agroecology'], 150),
  ('beekeeping', 'Beekeeping', 'grow', array['bees', 'apiculture', 'pollinators'], 160),
  ('habitat-restoration', 'Habitat restoration', 'grow', array['restoration', 'native plants', 'rewilding', 'conservation'], 170),
  ('water-harvesting', 'Water harvesting', 'grow', array['rainwater harvesting', 'greywater', 'irrigation'], 180),
  ('cleanup-crews', 'Cleanups', 'grow', array['litter pickup', 'beach cleanup', 'park cleanup', 'cleanup'], 190),
  ('first-aid', 'First aid', 'care', array['cpr', 'first responder', 'emergency response'], 200),
  ('mental-health-support', 'Mental health support', 'care', array['peer support', 'counseling', 'crisis support', 'mental health'], 210),
  ('elder-care', 'Elder care', 'care', array['senior care', 'caregiving', 'eldercare'], 220),
  ('child-care', 'Child care', 'care', array['childcare', 'babysitting', 'youth work'], 230),
  ('nursing', 'Nursing', 'care', array['nurse', 'rn', 'clinical care'], 240),
  ('community-health', 'Community health', 'care', array['public health', 'health outreach', 'community health worker'], 250),
  ('nutrition', 'Nutrition', 'care', array['dietetics', 'healthy eating', 'nutritionist'], 260),
  ('disability-support', 'Disability support', 'care', array['disability services', 'accessibility support'], 270),
  ('harm-reduction', 'Harm reduction', 'care', array['street outreach'], 280),
  ('tutoring', 'Tutoring', 'teach', array['tutor', 'homework help'], 290),
  ('teaching', 'Teaching', 'teach', array['teacher', 'education', 'instruction'], 300),
  ('curriculum-design', 'Curriculum design', 'teach', array['instructional design', 'lesson planning', 'course design'], 310),
  ('mentoring', 'Mentoring', 'teach', array['mentor', 'mentorship'], 320),
  ('coaching', 'Coaching', 'teach', array['coach', 'life coaching', 'career coaching'], 330),
  ('workshop-facilitation', 'Running workshops', 'teach', array['workshops', 'training', 'trainer'], 340),
  ('digital-literacy', 'Digital literacy', 'teach', array['computer skills', 'tech help', 'digital skills'], 350),
  ('youth-programs', 'Youth programs', 'teach', array['youth mentoring', 'after school', 'scouting'], 360),
  ('web-development', 'Web development', 'code', array['web dev', 'frontend', 'front-end', 'react', 'javascript', 'html', 'css', 'websites', 'full stack', 'fullstack'], 370),
  ('mobile-apps', 'Mobile apps', 'code', array['ios', 'android', 'mobile development', 'react native', 'flutter', 'swift', 'kotlin'], 380),
  ('backend-development', 'Backend development', 'code', array['backend', 'back-end', 'apis', 'node', 'python', 'server', 'software engineering', 'programming', 'coding'], 390),
  ('databases', 'Databases', 'code', array['sql', 'postgres', 'postgresql', 'database', 'supabase'], 400),
  ('data-analysis', 'Data analysis', 'code', array['analytics', 'spreadsheets', 'excel', 'data analyst', 'statistics'], 410),
  ('data-science', 'Data science', 'code', array['data scientist', 'modeling'], 420),
  ('machine-learning', 'Machine learning', 'code', array['ml', 'deep learning', 'ai engineering'], 430),
  ('ai-tools', 'AI tools', 'code', array['ai', 'prompting', 'prompt engineering', 'llms', 'chatgpt', 'claude', 'ai agents'], 440),
  ('cybersecurity', 'Cybersecurity', 'code', array['security', 'infosec', 'appsec', 'pentesting'], 450),
  ('devops', 'DevOps and hosting', 'code', array['devops', 'cloud', 'hosting', 'infrastructure', 'sysadmin', 'it support', 'it'], 460),
  ('gis-mapping', 'Maps and GIS', 'code', array['gis', 'mapping', 'qgis', 'arcgis', 'openstreetmap', 'maps'], 470),
  ('open-source', 'Open source', 'code', array['open source maintenance', 'github', 'git'], 480),
  ('hardware-iot', 'Hardware and sensors', 'code', array['arduino', 'raspberry pi', 'iot', 'sensors', 'embedded'], 490),
  ('graphic-design', 'Graphic design', 'design', array['design', 'graphics', 'branding', 'logo design', 'canva', 'visual design'], 500),
  ('ux-design', 'UX design', 'design', array['ui', 'ux', 'ui/ux', 'product design', 'figma', 'user research', 'interaction design'], 510),
  ('illustration', 'Illustration', 'design', array['drawing', 'art', 'comics'], 520),
  ('photography', 'Photography', 'design', array['photos', 'photographer'], 530),
  ('video-production', 'Video production', 'design', array['video', 'video editing', 'filmmaking', 'videography'], 540),
  ('animation', 'Animation', 'design', array['motion graphics', 'motion design'], 550),
  ('audio-podcasting', 'Audio and podcasts', 'design', array['podcasting', 'podcast', 'audio editing', 'sound'], 560),
  ('music', 'Music', 'design', array['musician', 'songwriting', 'music production'], 570),
  ('architecture', 'Architecture', 'design', array['architect', 'urban design', 'landscape architecture'], 580),
  ('writing', 'Writing', 'words', array['writer', 'content writing', 'blogging'], 590),
  ('editing', 'Editing', 'words', array['editor', 'proofreading', 'copy editing'], 600),
  ('grant-writing', 'Grant writing', 'words', array['grants', 'grant applications', 'proposal writing'], 610),
  ('journalism', 'Journalism', 'words', array['reporting', 'reporter', 'news'], 620),
  ('translation', 'Translation', 'words', array['translator', 'interpreting', 'interpreter', 'localization'], 630),
  ('storytelling', 'Storytelling', 'words', array['narrative', 'story'], 640),
  ('social-media', 'Social media', 'words', array['social media management', 'content creation', 'tiktok', 'instagram', 'twitter'], 650),
  ('technical-writing', 'Technical writing', 'words', array['documentation', 'docs', 'how-to guides'], 660),
  ('project-management', 'Project management', 'organize', array['pm', 'project manager', 'planning', 'agile', 'scrum'], 670),
  ('event-planning', 'Event planning', 'organize', array['events', 'event organizing', 'event management'], 680),
  ('community-organizing', 'Community organizing', 'organize', array['organizing', 'organizer', 'grassroots', 'mobilizing'], 690),
  ('volunteer-coordination', 'Volunteer coordination', 'organize', array['volunteer management', 'volunteer coordinator'], 700),
  ('facilitation', 'Facilitation', 'organize', array['meeting facilitation', 'mediation', 'conflict resolution'], 710),
  ('fundraising', 'Fundraising', 'organize', array['crowdfunding', 'donor relations'], 720),
  ('partnerships', 'Partnerships', 'organize', array['partnership building', 'coalition building', 'networking'], 730),
  ('public-speaking', 'Public speaking', 'organize', array['speaking', 'presentations', 'public speaker'], 740),
  ('leadership', 'Leadership', 'organize', array['team leadership', 'management', 'team lead'], 750),
  ('moderation', 'Community moderation', 'organize', array['moderator', 'content moderation', 'trust and safety'], 760),
  ('bookkeeping', 'Bookkeeping', 'money', array['bookkeeper', 'quickbooks'], 770),
  ('accounting', 'Accounting', 'money', array['accountant', 'cpa', 'taxes', 'tax prep'], 780),
  ('budgeting', 'Budgeting', 'money', array['budgets', 'financial modeling', 'finance'], 790),
  ('financial-literacy', 'Financial literacy', 'money', array['money coaching', 'personal finance'], 800),
  ('legal-research', 'Legal research', 'money', array['law', 'legal', 'paralegal', 'lawyer', 'attorney'], 810),
  ('nonprofit-admin', 'Nonprofit admin', 'money', array['nonprofit management', 'compliance', 'board governance'], 820),
  ('advocacy', 'Advocacy', 'civic', array['activism', 'campaigning', 'campaigns'], 830),
  ('policy-research', 'Policy research', 'civic', array['policy', 'policy analysis', 'policy writing', 'public policy'], 840),
  ('voter-outreach', 'Voter outreach', 'civic', array['voter registration', 'civic engagement', 'get out the vote'], 850),
  ('local-government', 'Local government', 'civic', array['city council', 'public comment', 'municipal'], 860),
  ('community-research', 'Community surveys', 'civic', array['surveys', 'needs assessment', 'canvassing'], 870),
  ('research', 'Research', 'science', array['academic research', 'scientist', 'literature review'], 880),
  ('climate-science', 'Climate science', 'science', array['climate', 'climate change', 'carbon accounting'], 890),
  ('environmental-science', 'Environmental science', 'science', array['ecology', 'environment', 'biology'], 900),
  ('water-quality', 'Water quality testing', 'science', array['water testing', 'water quality'], 910),
  ('energy-efficiency', 'Energy efficiency', 'science', array['energy audits', 'clean energy', 'renewable energy', 'energy'], 920),
  ('waste-reduction', 'Waste reduction', 'science', array['recycling', 'zero waste', 'circular economy', 'upcycling'], 930),
  ('engineering', 'Engineering', 'science', array['engineer', 'mechanical engineering', 'civil engineering', 'electrical engineering'], 940),
  ('citizen-science', 'Citizen science', 'science', array['field data', 'species counts', 'air quality monitoring'], 950),
  ('marketing', 'Marketing', 'business', array['growth', 'digital marketing', 'seo', 'email marketing'], 960),
  ('sales', 'Sales', 'business', array['business development', 'selling'], 970),
  ('customer-support', 'Customer support', 'business', array['customer service', 'help desk', 'support'], 980),
  ('operations', 'Operations', 'business', array['ops', 'admin', 'administration', 'office management'], 990),
  ('logistics', 'Logistics', 'business', array['supply chain', 'inventory', 'warehousing', 'distribution'], 1000),
  ('entrepreneurship', 'Starting a business', 'business', array['entrepreneur', 'startup', 'founder', 'small business'], 1010),
  ('product-management', 'Product management', 'business', array['product manager', 'product'], 1020),
  ('business-planning', 'Business planning', 'business', array['business plans', 'strategy', 'consulting'], 1030),
  ('cooperatives', 'Co-ops and shared ownership', 'business', array['co-op', 'coop', 'cooperative', 'worker cooperative'], 1040),
  ('driving', 'Driving', 'trades', array['driver', 'rides', 'transport'], 1050),
  ('delivery', 'Delivery', 'trades', array['deliveries', 'courier', 'food delivery'], 1060),
  ('bike-repair', 'Bike repair', 'trades', array['bicycle repair', 'bike mechanic', 'bikes'], 1070),
  ('auto-mechanics', 'Auto mechanics', 'trades', array['mechanic', 'car repair', 'ev repair'], 1080),
  ('welding', 'Welding', 'trades', array['welder', 'metalwork', 'fabrication'], 1090),
  ('sewing', 'Sewing', 'trades', array['tailoring', 'mending', 'textiles'], 1100),
  ('cooking', 'Cooking', 'trades', array['cook', 'chef', 'meal prep', 'food prep'], 1110),
  ('food-safety', 'Food safety', 'trades', array['food handling', 'servsafe', 'food bank'], 1120),
  ('cleaning', 'Cleaning', 'trades', array['janitorial', 'housekeeping'], 1130),
  ('moving-help', 'Moving and heavy lifting', 'trades', array['moving', 'lifting', 'heavy lifting'], 1140)
on conflict (slug) do update set name = excluded.name, family = excluded.family,
  aliases = excluded.aliases, sort = excluded.sort, is_active = true;

-- Rewrite skills already saved. Only rows that change are touched.
update public.profiles set skills = public.woi_canonical_skills(skills), expertise = public.woi_canonical_skills(expertise)
  where skills is distinct from public.woi_canonical_skills(skills) or expertise is distinct from public.woi_canonical_skills(expertise);
update public.commitments set skills = public.woi_canonical_skills(skills)
  where skills is distinct from public.woi_canonical_skills(skills);
update public.plan_tasks set skills = public.woi_canonical_skills(skills)
  where skills is distinct from public.woi_canonical_skills(skills);
update public.roles set skills = public.woi_canonical_skills(skills, 8)
  where skills is distinct from public.woi_canonical_skills(skills, 8);
update public.portfolio_items set skills = public.woi_canonical_skills(skills, 8)
  where skills is distinct from public.woi_canonical_skills(skills, 8);

revoke all on function public.woi_skills_canonical_trg() from public, anon, authenticated;
grant execute on function public.woi_skill_key(text), public.woi_skill_slug(text),
  public.woi_canonical_skills(text[], integer), public.skill_demand(text, integer) to anon, authenticated;
