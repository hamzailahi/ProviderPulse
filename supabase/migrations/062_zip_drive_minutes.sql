-- 062: ZIP-to-ZIP drive minutes for the patient app (UX plan 2.1, 2026-12-15,
-- the user's choice: nearby pairs only). Car drive time over OpenStreetMap
-- (OSRM) between population-weighted ZIP centres, from each ZIP to every ZIP
-- within 60 minutes, rounded to whole minutes. Written only by
-- access-dry-run.yml apply (scripts/access-dry-run.sh), one state of origin
-- ZIPs at a time. A pair with no row is unknown (over 60 minutes, unroutable,
-- or not run yet): the app then shows miles, never a guess. Re-runnable.
create table if not exists public.zip_drive_minutes (
  from_zip text not null,
  to_zip text not null,
  minutes smallint not null check (minutes between 1 and 60),
  state text not null,                -- the run that wrote it (origin state)
  computed_at timestamptz not null default now(),
  primary key (from_zip, to_zip)
);
create index if not exists zip_drive_minutes_state_idx on public.zip_drive_minutes (state);
comment on table public.zip_drive_minutes is 'Car drive minutes between ZIP centres, pairs within 60 minutes; written only by access-dry-run.yml apply';
alter table public.zip_drive_minutes enable row level security;
drop policy if exists zip_drive_minutes_read on public.zip_drive_minutes;
create policy zip_drive_minutes_read on public.zip_drive_minutes for select using (true);
revoke all on public.zip_drive_minutes from anon, authenticated;
grant select on public.zip_drive_minutes to anon, authenticated;
