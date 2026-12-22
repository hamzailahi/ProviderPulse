-- 065: booking counts per claimed listing (2026-12-22, for the physician pilot).
--
-- 1. listing_events (064) also takes booking_link_open: a tap on a claimed
--    listing's "Book online" link. It is a click, not a booking.
-- 2. listing_booked: how many ProviderPulse patients a practice says booked.
--    The practice presses "+1 booked" in the portal. One row per listing and
--    UTC day holding a count from 0 to 50. Nothing else: no name, phone, note,
--    time of day, or who pressed it. Do not add a column that could hold any.
--
-- RLS on, no policies, anon and authenticated revoked. Only the service role
-- reads (listing-leads.js) or changes it (booked-count.js, which checks that
-- the listing is the caller's own and cleared). Do not add a policy.
-- Safe to re-run: no count is changed or lost. The site works before this is
-- applied: track.js sends booking clicks apart from the other counts, and the
-- portal hides the booked button until listing_booked exists.

-- One statement, so the table is never without its check.
alter table public.listing_events
  drop constraint if exists listing_events_event_check,
  add constraint listing_events_event_check
  check (event in ('sheet_open', 'call_tap', 'directions_open', 'booking_link_open'));

create table if not exists public.listing_booked (
  npi  text not null check (npi ~ '^[0-9]{10}$'),
  day  date not null,
  n    integer not null default 0 check (n between 0 and 50),
  primary key (npi, day)
);

alter table public.listing_booked enable row level security;
revoke all on public.listing_booked from public, anon, authenticated;
grant select, insert, update on public.listing_booked to service_role;

-- One press: p_step 1 adds, -1 takes one back. Returns the day's new count, or
-- null when nothing changed because the day is already at 50 or at 0. One
-- statement per press, so two presses at once cannot pass either limit.
create or replace function public.listing_booked_step(p_npi text, p_day date, p_step integer)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare v integer;
begin
  if p_step = 1 then
    insert into public.listing_booked as b (npi, day, n) values (p_npi, p_day, 1)
    on conflict (npi, day) do update set n = b.n + 1 where b.n < 50
    returning b.n into v;
  elsif p_step = -1 then
    update public.listing_booked b set n = b.n - 1
    where b.npi = p_npi and b.day = p_day and b.n > 0
    returning b.n into v;
  else
    raise exception 'p_step must be 1 or -1' using errcode = '22023';
  end if;
  return v;
end;
$$;

revoke all on function public.listing_booked_step(text, date, integer) from public, anon, authenticated;
grant execute on function public.listing_booked_step(text, date, integer) to service_role;
