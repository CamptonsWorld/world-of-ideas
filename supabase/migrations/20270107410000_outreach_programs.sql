-- Outreach: one more kind of record, programs. Each is a project or campaign
-- with its steps and links, so the screen can say what to do next.
alter table public.outreach_docs drop constraint if exists outreach_docs_col_check;
alter table public.outreach_docs add constraint outreach_docs_col_check
  check (col in ('people','messages','links','groups','lists','campaigns','templates','settings','programs'));
