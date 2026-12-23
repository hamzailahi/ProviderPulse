-- 067: when a practice last said "These details are still right" (2026-12-23).
--
-- One row per listing: the account's own NPI (listing_id = provider_profiles.id),
-- an added NPI (provider_npis.id) or a further location (provider_locations.id),
-- each confirmed separately. Holds the date only: not what the details were,
-- the time of day, or anything about a patient.
--
-- RLS on, no policies, anon and authenticated revoked, so the date can only come
-- from listing-confirm.js, which sets it itself after checking that the listing
-- is the caller's own and approved. providers-public.js publishes it. A column on
-- the listing tables was not used: a signed-in owner can write those directly.
-- Safe to re-run: no date is changed or lost. The site works before this is
-- applied: the portal hides the card and the public page shows no date.

create table if not exists public.listing_confirmations (
  listing_id    uuid primary key,
  account_id    uuid not null references auth.users(id) on delete cascade,
  npi           text not null check (npi ~ '^[0-9]{10}$'),
  confirmed_on  date not null
);
create index if not exists listing_confirmations_account_idx on public.listing_confirmations (account_id);
create index if not exists listing_confirmations_npi_idx on public.listing_confirmations (npi);

alter table public.listing_confirmations enable row level security;
revoke all on public.listing_confirmations from public, anon, authenticated;
grant select, insert, update on public.listing_confirmations to service_role;
