-- Earth Corps demo members (20270103400000_volunteer_program.sql). Two Example
-- accounts on the Green track in one demo crew, so the program page has
-- something to show before real members join. Run after seed.sql.
-- remove_seed.sql deletes these rows.
insert into public.program_enrollments (user_id, tracks, goals, hours_band, town, online_only, free_times, getting_around,
  skills_have, skills_want, is_seed)
values
  ('5eed0000-0000-4000-8000-000000000001', '{green,neighbors}', '{help,experience}', '2-4', 'Phoenix', false,
   '{weekend}', '{bike,transit}', '{Gardening}', '{First aid}', true),
  ('5eed0000-0000-4000-8000-000000000004', '{green}', '{help,mentor}', '1', 'Phoenix', false,
   '{evening}', '{car}', '{Event planning}', '{Mapping}', true)
on conflict (user_id) do nothing;

insert into public.program_crews (id, track, place_key, place_label, captain_id, is_seed)
values ('5eed0c00-0000-4000-8000-000000000001', 'green', 'phoenix', 'Phoenix', null, true)
on conflict (id) do nothing;

insert into public.program_crew_members (crew_id, user_id, is_seed) values
  ('5eed0c00-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-000000000001', true),
  ('5eed0c00-0000-4000-8000-000000000001', '5eed0000-0000-4000-8000-000000000004', true)
on conflict do nothing;
