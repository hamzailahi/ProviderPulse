-- 069: a practice's own "My specialists" list (2026-12-23).
--
-- The account and the NPI it saved, nothing else: no note, date, search, reason or
-- anything about a patient. There is no notes column on purpose, because people
-- would type patient details into one.
--
-- RLS on, no policies, anon and authenticated revoked: my-specialists.js reads and
-- writes it under the service role, always filtered to the caller's own account.
-- Nothing publishes it and no search order reads it. Rows go with the account.
-- Safe to re-run: no row is changed or lost. The site works before this is applied:
-- the referral finder searches, and the saved list stays hidden.

create table if not exists public.saved_specialists (
  account_id uuid not null references auth.users(id) on delete cascade,
  npi        text not null check (npi ~ '^[0-9]{10}$'),
  primary key (account_id, npi)
);

alter table public.saved_specialists enable row level security;
revoke all on public.saved_specialists from public, anon, authenticated;
grant select, insert, delete on public.saved_specialists to service_role;
