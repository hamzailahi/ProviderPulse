-- 064: leads per claimed listing (2026-12-22, for the physician pilot).
--
-- Extends the product counters (063). The same browser counter, track.js, now
-- names the listing for three patient-app events: a profile view (sheet_open),
-- a tap on its phone number (call_tap) and a tap on Directions
-- (directions_open). One row per listing, event and UTC day, holding a count.
-- Nothing else: no user, session, address, ZIP or time of day. The track
-- function writes only NPIs whose listing is claimed and cleared.
--
-- RLS on, no policies, anon and authenticated revoked: only track.js writes
-- and only listing-leads.js reads (service role), which gives a physician
-- their own listings and the admin all of them. Do not add a policy.
-- Safe to re-run. The site works before this is applied: product_events keeps
-- counting and the portal card says counting has not started.

create table if not exists public.listing_events (
  npi    text not null check (npi ~ '^[0-9]{10}$'),
  event  text not null check (event in ('sheet_open', 'call_tap', 'directions_open')),
  day    date not null,
  n      bigint not null default 0 check (n >= 0),
  primary key (npi, day, event)
);
create index if not exists listing_events_day_idx on public.listing_events (day);

alter table public.listing_events enable row level security;
revoke all on public.listing_events from anon, authenticated;
grant select, insert, update on public.listing_events to service_role;

-- Adds a batch of counts in one call, like product_events_add: a JSON array of
-- {npi, event, n}, one entry per listing and event. A row that breaks a check
-- aborts the whole batch.
create or replace function public.listing_events_add(p_day date, p_rows jsonb)
returns void
language sql
security invoker
set search_path = public
as $$
  insert into public.listing_events (npi, event, day, n)
  select r->>'npi', r->>'event', p_day, greatest(1, least(1000, (r->>'n')::int))
  from jsonb_array_elements(p_rows) r
  order by 1, 2   -- one lock order, so two sends at once cannot deadlock
  on conflict (npi, day, event) do update set n = public.listing_events.n + excluded.n;
$$;

revoke all on function public.listing_events_add(date, jsonb) from public, anon, authenticated;
grant execute on function public.listing_events_add(date, jsonb) to service_role;
