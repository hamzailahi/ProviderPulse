-- 066: whether a clinician accepts Medicare's rates (2026-12-23).
--
-- clinician_status.medicare_assignment, from the ind_assgn column of the same
-- CMS Doctors and Clinicians file (051):
--   Y     accepts Medicare's approved amount as full payment
--   M     may charge more than Medicare's approved amount
--   null  not stated, or the file says both: the page shows nothing
-- Neither value means a clinician does not take Medicare. Never read by search
-- order or by any market score.
--
-- Adds one empty column; no row is changed and the table is not rewritten.
-- Filled by dac-load.yml (mode apply). Table grants and the public read policy
-- from 051 already cover it. Safe to re-run: nothing happens the second time,
-- and values already loaded stay. The page works before this is applied.
alter table public.clinician_status
  add column if not exists medicare_assignment text
  constraint clinician_status_assignment_check check (medicare_assignment in ('Y', 'M'));

comment on column public.clinician_status.medicare_assignment is
  'CMS ind_assgn: Y accepts Medicare''s approved amount as full payment, M may charge more, null unknown';
