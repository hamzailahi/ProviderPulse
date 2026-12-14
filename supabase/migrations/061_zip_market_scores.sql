-- 061: precomputed market scores per ZIP and specialty (UX plan 1.3,
-- "Where should I open?", 2026-12-14, the user's choice of a precomputed
-- table over live calls). Written only by zip-scores.yml
-- (scripts/zip-scores.sh / zip-scores.mjs), which calls market-score.js
-- itself for each ZIP, so every row is exactly what the live card showed on
-- run_date. A ZIP whose score failed keeps its last rows; a ZIP the model
-- cannot score (available:false) has none. Public data only, public read,
-- like market_benchmarks. Safe to re-run.

create table if not exists public.zip_market_scores (
  zip            text not null check (zip ~ '^[0-9]{5}$'),
  specialty      text not null,
  state          text,
  lat            double precision,
  lng            double precision,
  adults         integer,
  score          smallint,
  archetype      text,
  archetype_name text,
  confidence     text,
  patient_need   smallint,
  viability      smallint,
  access         smallint,
  access_per_1k  numeric,
  national_per_1k numeric,
  access_basis   text,
  clinicians     numeric,
  nearest_competitor_mi numeric,
  pay_yield_pct  smallint,
  catchment_zips smallint,
  catchment_miles numeric,
  run_date       date not null,
  primary key (zip, specialty)
);

-- The dashboard asks for one specialty inside a box around a ZIP.
create index if not exists zip_market_scores_spec_geo on public.zip_market_scores (specialty, lat, lng);

alter table public.zip_market_scores enable row level security;
drop policy if exists zip_market_scores_read on public.zip_market_scores;
create policy zip_market_scores_read on public.zip_market_scores for select to anon, authenticated using (true);
revoke insert, update, delete on public.zip_market_scores from anon, authenticated;
grant select on public.zip_market_scores to anon, authenticated;
