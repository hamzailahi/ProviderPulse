-- 063: privacy-safe product events (2026-12-15, UX plan 3.1, the user's go-ahead).
--
-- One row per day, page, kind and event name, holding a count. Nothing else:
-- no user id, no session, no IP, no free text, no ZIP. The names come from a
-- fixed list in v2/assets/track.js that track.js (the function) checks, so a
-- caller cannot write text here. Same rule as demand_log: what happened, never
-- who did it.
--
-- RLS on, no policies, anon and authenticated revoked: only the track
-- function (service role) writes, and only the staff status page reads,
-- through job-status.js. Do not add a policy.

create table if not exists public.product_events (
  day    date not null,
  page   text not null check (page ~ '^[a-z]{2,20}$'),
  kind   text not null check (kind in ('view', 'step', 'error')),
  name   text not null check (name ~ '^[a-z0-9_]{1,40}$'),
  n      bigint not null default 0 check (n >= 0),
  primary key (day, page, kind, name)
);

alter table public.product_events enable row level security;
revoke all on public.product_events from anon, authenticated;

-- Adds a batch of counts in one call. Called by track.js under the service
-- role only; the batch is a JSON array of {page, kind, name, n}. Rows that
-- break a check abort the whole batch, so nothing half-written.
create or replace function public.product_events_add(p_day date, p_rows jsonb)
returns void
language sql
security invoker
set search_path = public
as $$
  insert into public.product_events (day, page, kind, name, n)
  select p_day, r->>'page', r->>'kind', r->>'name', greatest(1, least(1000, (r->>'n')::int))
  from jsonb_array_elements(p_rows) r
  on conflict (day, page, kind, name) do update set n = public.product_events.n + excluded.n;
$$;

revoke all on function public.product_events_add(date, jsonb) from public, anon, authenticated;
grant execute on function public.product_events_add(date, jsonb) to service_role;
