-- World of Ideas: licenses on the demo ideas.
--
-- Most demo ideas are shared openly so the license badges have something to
-- show; a few stay "all rights reserved", and some have no license chosen.
-- Safe to run more than once.
update public.ideas set license = case abs(hashtext(id::text)) % 5
    when 0 then 'cc-by-sa-4.0'
    when 1 then 'cc0-1.0'
    when 2 then 'all-rights-reserved'
    else 'cc-by-4.0' end
where is_seed and license is null and abs(hashtext(id::text || 'license')) % 6 <> 0;
