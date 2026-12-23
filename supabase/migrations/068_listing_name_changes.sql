-- 068: a new public name waits for a person (2026-12-23).
--
-- An approved practice could rename itself to anything, and the new name went live
-- beside "Verified by ProviderPulse". From here the name patients see stays as it is
-- until an admin approves the new one (admin-review.js).
--
-- 1. listing_name_changes: the latest name asked for, one row per listing
--    (listing_id = provider_profiles.id or provider_npis.id). proposed_name null
--    means "show the registry's name". request_id is new each time a name is sent,
--    so a decision only ever counts for the name the reviewer was looking at.
--    RLS on, no policies, anon and authenticated revoked: the functions write it
--    under the service role after checking whose listing it is.
-- 2. The direct path is closed. Migration 043 let a signed-in owner update org_name
--    through the REST API; that column grant goes, and a trigger refuses the change
--    as well, so running 043 again cannot open it. Registration, admin-review.js and
--    the database owner do not write as `authenticated`, so they are unaffected.
--    provider_npis was never writable by anon or authenticated (migration 044).
--
-- ORDER: merge and deploy the site first, then apply this. The site before it saves
-- a name as the signed-in owner, which this refuses. The new site works either way:
-- while this table is missing, a name saves and goes live as it always has.
--
-- Safe to re-run: no name and no request is changed or lost.

create table if not exists public.listing_name_changes (
  listing_id    uuid primary key,
  account_id    uuid not null references auth.users(id) on delete cascade,
  npi           text not null check (npi ~ '^[0-9]{10}$'),
  proposed_name text check (char_length(proposed_name) between 1 and 120),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  request_id    uuid not null,
  requested_at  timestamptz not null default now(),
  decided_at    timestamptz
);
create index if not exists listing_name_changes_account_idx on public.listing_name_changes (account_id);
create index if not exists listing_name_changes_waiting_idx on public.listing_name_changes (requested_at) where status = 'pending';

alter table public.listing_name_changes enable row level security;
revoke all on public.listing_name_changes from public, anon, authenticated;
grant select, insert, update, delete on public.listing_name_changes to service_role;

revoke update (org_name) on public.provider_profiles from anon, authenticated;

create or replace function public.provider_name_guard() returns trigger
language plpgsql as $$
begin
  if current_user in ('anon', 'authenticated') and new.org_name is distinct from old.org_name then
    raise exception 'A new public name is reviewed first' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists trg_provider_name_guard on public.provider_profiles;
create trigger trg_provider_name_guard before update on public.provider_profiles
  for each row execute function public.provider_name_guard();
