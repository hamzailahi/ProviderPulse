-- 060: callback requests (2026-12-14, UX plan item 0.1, the user's go-ahead).
--
-- Patient sign-up stays closed until the vendors' BAAs are in place, so a
-- guest who finds a claimed practice could only phone it. This lets a guest
-- ask the practice to call them back. It stores a name, a 10-digit phone
-- number and a time of day, and nothing about health: no reason, no
-- condition, no free text. That keeps it out of the PHI paths.
--
-- account_id is the provider account that owns the listing (provider_profiles
-- .id, which is the auth user id), resolved by callback-request.js from a
-- cleared NPI under the service role; the browser never sends it.
--
-- RLS on, no policies, anon and authenticated revoked: only the function
-- (service role) reads and writes, after checking the caller owns the listing.
-- Same access model as listing_reports (041). Do not add a policy.

create table if not exists public.callback_requests (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null,
  npi         text not null check (npi ~ '^[0-9]{10}$'),
  name        text not null check (char_length(name) between 1 and 80),
  phone       text not null check (phone ~ '^[2-9][0-9]{2}[2-9][0-9]{6}$'),
  best_time   text not null check (best_time in ('morning', 'afternoon', 'evening', 'any')),
  status      text not null default 'new' check (status in ('new', 'called', 'closed')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists callback_requests_account_idx
  on public.callback_requests (account_id, created_at desc);

alter table public.callback_requests enable row level security;
revoke all on public.callback_requests from anon, authenticated;
