-- 072: never publish a street address without evidence that it is a workplace
-- (2026-12-28, the owner's rule before the beta; docs/SECURITY.md).
--
-- NPPES and Medicare files give many clinicians' homes as their practice address.
-- From here on a row in clinics, provider_individuals, clinic_secondary_locations or
-- clinician_medicare_sites holds only what a visitor may see:
--   workplace     everything, as before
--   unknown       no street and no pin. The coordinates are the middle of the ZIP
--                 code, so counts and area searches still find the listing.
--   home          the same, and no phone or fax either
-- address_hidden says which rows are held back. The originals move to
-- listing_private, which only the server can read. The rule is a trigger, so it
-- holds for every job and every key, including ones written later, and a check
-- constraint refuses a row that says hidden but still carries a street.
--
-- Applying this hides nothing by itself. New rows start hidden at once; the rows
-- already there change when address-rule.yml runs (evidence first, then apply).
-- To undo: address-rule.yml with mode undo, which puts every original back.
--
-- Safe to re-run. Order: this file, then the site that reads address_hidden, then
-- address-rule.yml.

begin;
set local lock_timeout = '10s';

-- ---------------------------------------------------------------- 1. tables
-- Originals of every held-back row. key: the NPI, the location's id, or
-- npi|zip|md5(address) for a Medicare office.
create table if not exists public.listing_private (
  tbl text not null check (tbl in ('clinics', 'provider_individuals', 'clinic_secondary_locations', 'clinician_medicare_sites')),
  key text not null,
  npi text not null,
  class text not null check (class in ('workplace', 'unknown', 'home')),
  addr_key text,
  address text, address2 text, latitude double precision, longitude double precision,
  phone text, fax text, org_fax text, org_fax_npi text, org_fax_name text, affiliated_clinic_npi text,
  nppes_key text, nppes_address text, nppes_latitude double precision, nppes_longitude double precision,
  primary key (tbl, key)
);
create index if not exists listing_private_addr_idx on public.listing_private (addr_key);
create index if not exists listing_private_npi_idx on public.listing_private (npi);

-- Addresses with evidence of a workplace, rebuilt by address-rule.yml. strong: a
-- hospital or a facility that cannot be a home, or ten or more unrelated clinicians.
create table if not exists public.workplace_addresses (
  addr_key text primary key, reason text not null, strong boolean not null default false
);
-- Addresses someone said are a home: hidden for every listing registered there.
create table if not exists public.home_addresses (
  addr_key text primary key, set_at timestamptz not null default now()
);
-- What a person said about one listing's address. Outlives every refresh.
create table if not exists public.address_choices (
  npi text not null check (npi ~ '^[0-9]{10}$'), addr_key text not null,
  choice text not null check (choice in ('home', 'workplace')),
  source text not null check (source in ('visitor', 'provider', 'admin')),
  set_at timestamptz not null default now(),
  primary key (npi, addr_key)
);
-- "This is my home address", for the owner's review. No name, account or IP.
create table if not exists public.address_marks (
  id bigint generated always as identity primary key,
  npi text not null check (npi ~ '^[0-9]{10}$'),
  source text not null check (source in ('visitor', 'provider')),
  hid boolean not null, why text,
  addr_keys text[] not null default '{}',
  status text not null default 'open' check (status in ('open', 'kept', 'undone')),
  created_at timestamptz not null default now(), reviewed_at timestamptz
);
create index if not exists address_marks_open_idx on public.address_marks (created_at) where status = 'open';
create unique index if not exists address_marks_one_open on public.address_marks (npi) where status = 'open';
-- One row. enforce false is the undo: only addresses a person marked stay hidden.
create table if not exists public.address_rule (only_row boolean primary key default true check (only_row), enforce boolean not null default true);
insert into public.address_rule values (true, true) on conflict do nothing;
-- The exact middle point of each ZIP and code's listings, for the drive-time job.
-- listing_counts_zip is public, and there a single listing's "middle" is its pin.
create table if not exists public.listing_counts_exact (k text primary key, lat double precision, lng double precision);

do $$ declare t text; begin
  foreach t in array array['listing_private', 'workplace_addresses', 'home_addresses', 'address_choices', 'address_marks', 'address_rule', 'listing_counts_exact'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- ------------------------------------------------------ 2. reading an address
-- One spelling per building: ZIP, then the street without its suite or unit.
create or replace function public.addr_street(a text) returns text language plpgsql immutable parallel safe set search_path = '' as $$
declare s text := upper(coalesce(a, '')); w text[];
begin
  s := regexp_replace(regexp_replace(s, '[.,''"]', '', 'g'), '[^A-Z0-9#/&-]+', ' ', 'g');
  s := regexp_replace(s, ' (SUITE|STE|UNIT|APARTMENT|APT|ROOM|RM|TRLR|PMB|BSMT|PENTHOUSE)( .*|[0-9#].*|$)', '');
  s := regexp_replace(s, ' ?#.*$', '');
  s := regexp_replace(s, '( [0-9]+(ST|ND|RD|TH))? (FLOOR|FL|BUILDING|BLDG|LOT|SPC|PH|OFFICE|OFC|DEPT)( ?[0-9A-Z]{1,4})?$', '');
  if s ~ '\m(STREET|AVENUE|ROAD|DRIVE|BOULEVARD|LANE|COURT|PARKWAY|HIGHWAY|NORTH|SOUTH|EAST|WEST)\M' then
  foreach w slice 1 in array array[['STREET','ST'],['AVENUE','AVE'],['ROAD','RD'],['DRIVE','DR'],['BOULEVARD','BLVD'],['LANE','LN'],['COURT','CT'],['PARKWAY','PKWY'],['HIGHWAY','HWY'],['NORTH','N'],['SOUTH','S'],['EAST','E'],['WEST','W']] loop
    s := regexp_replace(s, '\m' || w[1] || '\M', w[2], 'g');
  end loop;
  end if;
  return trim(s);
end $$;
create or replace function public.zip5(z text) returns text language sql immutable parallel safe set search_path = '' as $$
  select case when z ~ '^[0-9]' then lpad(left(substring(z from '^[0-9]+'), 5), 5, '0') end
$$;
create or replace function public.addr_key(a text, z text) returns text language sql immutable parallel safe set search_path = '' as $$
  select case when public.addr_street(a) <> '' and public.zip5(z) is not null then public.zip5(z) || '|' || public.addr_street(a) end
$$;
-- The first word for a part of a building: 'apt' (words used where people live),
-- 'unit', 'number' (#), 'suite', 'part' (a floor, a room) or null.
create or replace function public.addr_unit(a text, a2 text) returns text language sql immutable parallel safe set search_path = '' as $$
  select case when w in ('APARTMENT', 'APT', 'TRLR', 'TRAILER', 'BSMT', 'BASEMENT', 'PENTHOUSE') then 'apt'
    when w = 'UNIT' then 'unit' when w in ('STE', 'SUITE') then 'suite' when w = '#' then 'number' when w is not null then 'part' end
  from (select coalesce(substring(regexp_replace(upper(coalesce(a, '')), '[^A-Z0-9#]+', ' ', 'g') || ' ' from p.re),
    substring(' ' || regexp_replace(upper(coalesce(a2, '')), '[^A-Z0-9#]+', ' ', 'g') || ' ' from p.re)) w
    from (select ' (SUITE|STE|UNIT|APARTMENT|APT|TRAILER|TRLR|BASEMENT|BSMT|PENTHOUSE|ROOM|RM|FLOOR|FL|BUILDING|BLDG|LOT|SPC|PH|OFFICE|OFC|PMB|#)(?:[ #0-9])' re) p) x
$$;

-- The one decision. Order: what a person said, then the address itself, then evidence.
create or replace function public.address_class(p_npi text, p_address text, p_address2 text, p_zip text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare k text := public.addr_key(p_address, p_zip); c text;
begin
  select choice into c from public.address_choices where npi = p_npi and addr_key = k;
  if c is not null then return c; end if;
  if exists (select 1 from public.home_addresses where addr_key = k) then return 'home'; end if;
  if not coalesce((select enforce from public.address_rule), true) then return 'workplace'; end if;
  if public.addr_unit(p_address, p_address2) = 'apt' then return 'home'; end if;
  if exists (select 1 from public.workplace_addresses where addr_key = k) then return 'workplace'; end if;
  if exists (select 1 from public.address_choices where npi = p_npi and choice = 'home') then return 'home'; end if;
  if public.addr_unit(p_address, p_address2) = 'unit' then return 'home'; end if;   -- a numbered unit, and no sign of work there
  return 'unknown';
end $$;

-- Where a held-back listing is placed: its ZIP's middle, else a point rounded to
-- about seven miles. Nothing for a listing that had no pin, so counts stay the same.
create or replace function public.hidden_point(p_zip text, p_lat double precision, p_lng double precision, out lat double precision, out lng double precision)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_lat is null or p_lng is null then return; end if;
  select g.lat, g.lon into lat, lng from public.zip_geo g where g.zip = public.zip5(p_zip) and g.lat is not null and g.lon is not null limit 1;
  if lat is null then lat := round(p_lat::numeric, 1); lng := round(p_lng::numeric, 1); end if;
end $$;

-- ------------------------------------------------------------- 3. the columns
-- false for the rows already there (they hold their street until the job runs),
-- true for every new one.
alter table public.clinics add column if not exists address_hidden boolean not null default false;
alter table public.provider_individuals add column if not exists address_hidden boolean not null default false;
alter table public.clinic_secondary_locations add column if not exists address_hidden boolean not null default false;
alter table public.clinics alter column address_hidden set default true;
alter table public.provider_individuals alter column address_hidden set default true;
alter table public.clinic_secondary_locations alter column address_hidden set default true;

alter table public.clinics drop constraint if exists clinics_hidden_has_no_street;
alter table public.clinics add constraint clinics_hidden_has_no_street check (not address_hidden or address is null) not valid;
alter table public.provider_individuals drop constraint if exists provider_individuals_hidden_has_no_street;
alter table public.provider_individuals add constraint provider_individuals_hidden_has_no_street check (not address_hidden or address is null) not valid;
alter table public.clinic_secondary_locations drop constraint if exists clinic_secondary_locations_hidden_has_no_street;
alter table public.clinic_secondary_locations add constraint clinic_secondary_locations_hidden_has_no_street check (not address_hidden or (address is null and address2 is null)) not valid;

-- ------------------------------------------------------------ 4. the triggers
-- A held-back row reads as blanks. A job that writes a value to one is giving a new
-- original; a blank or the ZIP's middle written back is no change.
create or replace function public.hide_clinic() returns trigger language plpgsql security definer set search_path = '' as $$
declare o public.listing_private; p record; was boolean := false; c text;
begin
  if tg_op = 'INSERT' then
    -- An upsert of a listing already held: the update that follows decides.
    if exists (select 1 from public.clinics where npi = new.npi) then new.address_hidden := false; return new; end if;
  else was := old.address_hidden; end if;
  o.tbl := 'clinics'; o.key := new.npi; o.npi := new.npi;
  if was then select * into o from public.listing_private where tbl = 'clinics' and key = old.npi; end if;
  if not was or new.address is distinct from old.address then o.address := new.address; end if;
  if not was or new.latitude is distinct from old.latitude or new.longitude is distinct from old.longitude then o.latitude := new.latitude; o.longitude := new.longitude; end if;
  if not was or o.class is distinct from 'home' or new.phone is distinct from old.phone then o.phone := new.phone; end if;
  if not was or o.class is distinct from 'home' or new.fax is distinct from old.fax then o.fax := new.fax; end if;
  if not was or o.class is distinct from 'home' or new.org_fax is distinct from old.org_fax then o.org_fax := new.org_fax; o.org_fax_npi := new.org_fax_npi; o.org_fax_name := new.org_fax_name; end if;
  c := public.address_class(new.npi, o.address, null, new.zip);
  if tg_op = 'INSERT' and c = 'workplace' and coalesce((select enforce from public.address_rule), true) then c := 'unknown'; end if;
  new.phone := o.phone; new.fax := o.fax; new.org_fax := o.org_fax; new.org_fax_npi := o.org_fax_npi; new.org_fax_name := o.org_fax_name;
  if c = 'workplace' then
    new.address := o.address; new.latitude := o.latitude; new.longitude := o.longitude; new.address_hidden := false;
    if was then delete from public.listing_private where tbl = 'clinics' and key = old.npi; end if;
    return new;
  end if;
  o.tbl := 'clinics'; o.key := new.npi; o.npi := new.npi; o.class := c; o.addr_key := public.addr_key(o.address, new.zip);
  if o.npi is not null then
    delete from public.listing_private where tbl = 'clinics' and key = o.key;
    insert into public.listing_private select (o).*;
  end if;
  select * into p from public.hidden_point(new.zip, o.latitude, o.longitude);
  new.address := null; new.latitude := p.lat; new.longitude := p.lng; new.address_hidden := true;
  if c = 'home' then new.phone := null; new.fax := null; new.org_fax := null; new.org_fax_npi := null; new.org_fax_name := null; end if;
  return new;
end $$;

create or replace function public.hide_individual() returns trigger language plpgsql security definer set search_path = '' as $$
declare o public.listing_private; was_o public.listing_private; p record; was boolean := false; had boolean := false; hid_nppes boolean := false; c text; cn text;
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.provider_individuals where npi = new.npi) then new.address_hidden := false; return new; end if;
  else
    was := old.address_hidden;
    select * into o from public.listing_private where tbl = 'provider_individuals' and key = old.npi;
    had := found; was_o := o;
    hid_nppes := had and o.nppes_address is not null and old.nppes_address is null;
  end if;
  if not was or new.address is distinct from old.address then o.address := new.address; end if;
  if not was or new.latitude is distinct from old.latitude or new.longitude is distinct from old.longitude then o.latitude := new.latitude; o.longitude := new.longitude; end if;
  if not was or o.class is distinct from 'home' or new.phone is distinct from old.phone then o.phone := new.phone; end if;
  if not was or o.class is distinct from 'home' or new.fax is distinct from old.fax then o.fax := new.fax; end if;
  if not was or o.class is distinct from 'home' or new.org_fax is distinct from old.org_fax then o.org_fax := new.org_fax; o.org_fax_npi := new.org_fax_npi; o.org_fax_name := new.org_fax_name; end if;
  if not was or new.affiliated_clinic_npi is distinct from old.affiliated_clinic_npi then o.affiliated_clinic_npi := new.affiliated_clinic_npi; end if;
  -- The registry's own address of a clinician shown at a Medicare one.
  if not hid_nppes or new.nppes_address is not null then o.nppes_address := new.nppes_address; end if;
  if not hid_nppes or new.nppes_latitude is not null then o.nppes_latitude := new.nppes_latitude; o.nppes_longitude := new.nppes_longitude; end if;
  -- The monthly Medicare job swaps the two inside the database, where a held-back
  -- one reads as blank. The original moves with it.
  if tg_op = 'UPDATE' and old.address_source is null and new.address_source is not null and was then
    o.nppes_address := was_o.address; o.nppes_latitude := was_o.latitude; o.nppes_longitude := was_o.longitude;
  elsif tg_op = 'UPDATE' and old.address_source is not null and new.address_source is null and hid_nppes and new.address is null then
    o.address := was_o.nppes_address; o.latitude := was_o.nppes_latitude; o.longitude := was_o.nppes_longitude;
  end if;
  if new.address_source is null then o.nppes_address := null; o.nppes_latitude := null; o.nppes_longitude := null; end if;

  c := public.address_class(new.npi, o.address, null, new.zip);
  if tg_op = 'INSERT' and c = 'workplace' and coalesce((select enforce from public.address_rule), true) then c := 'unknown'; end if;
  cn := case when o.nppes_address is null then 'workplace' else public.address_class(new.npi, o.nppes_address, null, new.nppes_zip) end;
  new.phone := o.phone; new.fax := o.fax; new.org_fax := o.org_fax; new.org_fax_npi := o.org_fax_npi; new.org_fax_name := o.org_fax_name;
  new.affiliated_clinic_npi := o.affiliated_clinic_npi;
  new.address := o.address; new.latitude := o.latitude; new.longitude := o.longitude; new.address_hidden := false;
  new.nppes_address := o.nppes_address; new.nppes_latitude := o.nppes_latitude; new.nppes_longitude := o.nppes_longitude;
  if had then delete from public.listing_private where tbl = 'provider_individuals' and key = old.npi; end if;
  if c = 'workplace' and cn = 'workplace' then return new; end if;

  o.tbl := 'provider_individuals'; o.key := new.npi; o.npi := new.npi; o.class := c;
  o.addr_key := public.addr_key(o.address, new.zip); o.nppes_key := public.addr_key(o.nppes_address, new.nppes_zip);
  insert into public.listing_private select (o).*;
  if cn <> 'workplace' then new.nppes_address := null; new.nppes_latitude := null; new.nppes_longitude := null; end if;
  if c <> 'workplace' then
    select * into p from public.hidden_point(new.zip, o.latitude, o.longitude);
    new.address := null; new.latitude := p.lat; new.longitude := p.lng; new.address_hidden := true; new.affiliated_clinic_npi := null;
    if c = 'home' then new.phone := null; new.fax := null; new.org_fax := null; new.org_fax_npi := null; new.org_fax_name := null; end if;
  end if;
  return new;
end $$;

create or replace function public.hide_location() returns trigger language plpgsql security definer set search_path = '' as $$
declare o public.listing_private; p record; was boolean := false; c text;
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.clinic_secondary_locations where parent_npi = new.parent_npi and address = new.address and zip = new.zip) then new.address_hidden := false; return new; end if;
    -- Its street is blank here, so the table's own unique rule cannot see a repeat.
    if exists (select 1 from public.listing_private l join public.clinic_secondary_locations s on s.id::text = l.key
      where l.npi = new.parent_npi and l.tbl = 'clinic_secondary_locations' and l.address = new.address and s.zip = new.zip) then return null; end if;
  else was := old.address_hidden; end if;
  if was then select * into o from public.listing_private where tbl = 'clinic_secondary_locations' and key = old.id::text; end if;
  if not was or new.address is distinct from old.address then o.address := new.address; end if;
  if not was or new.address2 is distinct from old.address2 then o.address2 := new.address2; end if;
  if not was or new.latitude is distinct from old.latitude or new.longitude is distinct from old.longitude then o.latitude := new.latitude; o.longitude := new.longitude; end if;
  c := public.address_class(new.parent_npi, o.address, o.address2, new.zip);
  if tg_op = 'INSERT' and c = 'workplace' and coalesce((select enforce from public.address_rule), true) then c := 'unknown'; end if;
  if was then delete from public.listing_private where tbl = 'clinic_secondary_locations' and key = old.id::text; end if;
  if c = 'workplace' then
    new.address := o.address; new.address2 := o.address2; new.latitude := o.latitude; new.longitude := o.longitude; new.address_hidden := false;
    return new;
  end if;
  o.tbl := 'clinic_secondary_locations'; o.key := new.id::text; o.npi := new.parent_npi; o.class := c; o.addr_key := public.addr_key(o.address, new.zip);
  insert into public.listing_private select (o).*;
  select * into p from public.hidden_point(new.zip, o.latitude, o.longitude);
  new.address := null; new.address2 := null; new.latitude := p.lat; new.longitude := p.lng; new.address_hidden := true;
  return new;
end $$;

-- The address is part of this table's key, so the words stand in for it. The
-- monthly job empties and refills the table, so its rows are judged as they arrive.
create or replace function public.hide_office() returns trigger language plpgsql security definer set search_path = '' as $$
declare c text; k text;
begin
  if new.address = 'Exact address not shown' then return new; end if;
  c := public.address_class(new.npi, new.address, null, new.zip);
  if c = 'workplace' then return new; end if;
  k := new.npi || '|' || coalesce(new.zip, '') || '|' || md5(new.address);
  delete from public.listing_private where tbl = 'clinician_medicare_sites' and key = k;
  insert into public.listing_private (tbl, key, npi, class, addr_key, address)
    values ('clinician_medicare_sites', k, new.npi, c, public.addr_key(new.address, new.zip), new.address);
  if exists (select 1 from public.clinician_medicare_sites where npi = new.npi and zip = new.zip and address = 'Exact address not shown') then
    return null;
  end if;
  new.address := 'Exact address not shown';
  return new;
end $$;

create or replace function public.forget_private() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'TRUNCATE' then delete from public.listing_private where tbl = tg_table_name; return null; end if;
  delete from public.listing_private where tbl = tg_table_name
    and key = case when tg_table_name = 'clinic_secondary_locations' then to_jsonb(old) ->> 'id' else to_jsonb(old) ->> 'npi' end;
  return null;
end $$;

drop trigger if exists hide_address on public.clinics;
create trigger hide_address before insert or update on public.clinics for each row execute function public.hide_clinic();
drop trigger if exists hide_address on public.provider_individuals;
create trigger hide_address before insert or update on public.provider_individuals for each row execute function public.hide_individual();
drop trigger if exists hide_address on public.clinic_secondary_locations;
create trigger hide_address before insert or update on public.clinic_secondary_locations for each row execute function public.hide_location();
drop trigger if exists hide_address on public.clinician_medicare_sites;
create trigger hide_address before insert on public.clinician_medicare_sites for each row execute function public.hide_office();
drop trigger if exists forget_private on public.clinics;
create trigger forget_private after delete on public.clinics for each row execute function public.forget_private();
drop trigger if exists forget_private on public.provider_individuals;
create trigger forget_private after delete on public.provider_individuals for each row execute function public.forget_private();
drop trigger if exists forget_private on public.clinic_secondary_locations;
create trigger forget_private after delete on public.clinic_secondary_locations for each row execute function public.forget_private();
drop trigger if exists forget_private on public.clinician_medicare_sites;
create trigger forget_private after truncate on public.clinician_medicare_sites for each statement execute function public.forget_private();

-- ------------------------------------------- 5. the other places a street stood
-- Medicare billing rows carry each clinician's street. No page needs it.
revoke select on public.cms_procedures_full from anon, authenticated;
grant select (id, npi, provider_name, first_name, credentials, entity_code, city, state, zip, fips, ruca, ruca_desc, specialty,
  medicare_participating, hcpcs_cd, hcpcs_desc, hcpcs_drug_ind, place_of_service, tot_benes, tot_srvcs, tot_bene_day_srvcs,
  avg_sbmtd_chrg, avg_mdcr_alowd_amt, avg_mdcr_pymt_amt, avg_mdcr_stdzd_amt, created_at) on public.cms_procedures_full to anon, authenticated;
-- The Medicare lookup cache keeps a street and a phone: cms-provider.js reads it now.
drop policy if exists cms_provider_cache_public_read on public.cms_provider_cache;
revoke all on public.cms_provider_cache from anon, authenticated;

-- --------------------------------------------- 6. what the server may ask and do
-- [{npi, address, address2, zip}] -> each one's class, in order.
create or replace function public.address_classes(p jsonb) returns table (i integer, class text) language sql stable security definer set search_path = '' as $$
  select (e.ord - 1)::int, public.address_class(e.v ->> 'npi', e.v ->> 'address', e.v ->> 'address2', e.v ->> 'zip')
  from jsonb_array_elements(p) with ordinality e(v, ord) where jsonb_typeof(p) = 'array' order by e.ord limit 500
$$;

-- Writing a row back unchanged makes its trigger decide again.
create or replace function public.address_recheck(p_npis text[]) returns void language sql security definer set search_path = '' as $$
  update public.clinics set zip = zip where npi = any (p_npis);
  update public.provider_individuals set zip = zip where npi = any (p_npis);
  update public.clinic_secondary_locations set zip = zip where parent_npi = any (p_npis);
$$;

-- Every address a listing has, originals included.
create or replace function public.listing_keys(p_npi text) returns table (addr_key text, main boolean) language sql stable security definer set search_path = '' as $$
  select k, bool_or(m) from (
    select public.addr_key(address, zip) k, true m from public.clinics where npi = p_npi
    union all select public.addr_key(address, zip), true from public.provider_individuals where npi = p_npi
    union all select public.addr_key(nppes_address, nppes_zip), true from public.provider_individuals where npi = p_npi
    union all select public.addr_key(address, zip), false from public.clinic_secondary_locations where parent_npi = p_npi
    union all select public.addr_key(address, zip), false from public.clinician_medicare_sites where npi = p_npi and address <> 'Exact address not shown'
    union all select l.addr_key, l.tbl in ('clinics', 'provider_individuals') from public.listing_private l where l.npi = p_npi
    union all select l.nppes_key, true from public.listing_private l where l.npi = p_npi) x
  where k is not null group by k
$$;

-- "This is my home address". A visitor's mark hides at once, except at a hospital or
-- another strong workplace, or past p_cap hides in a day: those wait for the owner.
create or replace function public.address_mark_home(p_npi text, p_source text, p_cap integer default 200, p_force boolean default false, p_places jsonb default '[]')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare person boolean; keys text[]; at_home text[]; others text[]; blocked text;
begin
  if p_npi !~ '^[0-9]{10}$' or p_source not in ('visitor', 'provider', 'admin') then raise exception 'bad request'; end if;
  perform pg_advisory_xact_lock(7201);
  person := exists (select 1 from public.provider_individuals where npi = p_npi);
  if p_source = 'visitor' and not person and not exists (select 1 from public.clinics where npi = p_npi) then return jsonb_build_object('found', false); end if;
  if p_source = 'visitor' and not p_force then
    if exists (select 1 from public.listing_keys(p_npi) l join public.workplace_addresses w using (addr_key) where l.main and w.strong) then blocked := 'strong_workplace';
    elsif exists (select 1 from public.address_choices where npi = p_npi and choice = 'workplace' and source in ('provider', 'admin')) then blocked := 'confirmed_by_owner';
    elsif (select count(*) from public.address_marks where hid and source = 'visitor' and created_at > now() - interval '1 day') >= p_cap then blocked := 'daily_limit'; end if;
  end if;
  -- A clinician's every address goes, unless it is a strong workplace; an organization's own.
  select array_agg(l.addr_key) into keys from public.listing_keys(p_npi) l left join public.workplace_addresses w using (addr_key)
    where l.main or (person and not coalesce(w.strong, false));
  -- An address the owner typed in the portal may not be in the directory at all.
  select array_agg(distinct k) into keys from (select unnest(keys) k union select public.addr_key(v ->> 'address', v ->> 'zip') from jsonb_array_elements(p_places) v) x where k is not null;
  keys := coalesce(keys, array['']);   -- no street on file: the phone still goes
  if p_source <> 'admin' then
    -- The owner of a listing needs no review.
    insert into public.address_marks (npi, source, hid, why, addr_keys, status, reviewed_at)
      values (p_npi, p_source, blocked is null, blocked, keys, case p_source when 'provider' then 'kept' else 'open' end, case p_source when 'provider' then now() end)
      on conflict (npi) where status = 'open' do update set hid = public.address_marks.hid or excluded.hid,
        why = case when public.address_marks.hid or excluded.hid then null else excluded.why end, addr_keys = excluded.addr_keys;
  end if;
  if blocked is not null then return jsonb_build_object('found', true, 'hidden', false); end if;
  insert into public.address_choices (npi, addr_key, choice, source) select p_npi, k, 'home', p_source from unnest(keys) k
    on conflict (npi, addr_key) do update set choice = 'home', source = excluded.source, set_at = now();
  -- Others registered at the same address (often the person's own company) would give it away.
  select array_agg(k) into at_home from unnest(keys) k where k <> '' and not exists (select 1 from public.workplace_addresses w where w.addr_key = k);
  insert into public.home_addresses (addr_key) select k from unnest(at_home) k on conflict do nothing;
  select array_agg(distinct npi) into others from public.listing_private where addr_key = any (at_home) or nppes_key = any (at_home);
  perform public.address_recheck(array_append(coalesce(others, '{}'), p_npi));
  perform public.offices_recheck(p_npi);
  return jsonb_build_object('found', true, 'hidden', true);
end $$;

create or replace function public.offices_recheck(p_npi text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.clinician_medicare_sites;
begin
  for r in delete from public.clinician_medicare_sites where npi = p_npi and address <> 'Exact address not shown' returning * loop
    insert into public.clinician_medicare_sites select (r).* on conflict do nothing;
  end loop;
end $$;

-- The owner of a listing, or the site's owner, says an address is a workplace.
create or replace function public.address_confirm_work(p_npi text, p_source text, p_places jsonb default '[]')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare keys text[];
begin
  if p_npi !~ '^[0-9]{10}$' or p_source not in ('provider', 'admin') then raise exception 'bad request'; end if;
  select array_agg(distinct public.addr_key(v ->> 'address', v ->> 'zip')) into keys from jsonb_array_elements(p_places) v where public.addr_key(v ->> 'address', v ->> 'zip') is not null;
  if keys is null then return jsonb_build_object('confirmed', 0); end if;
  insert into public.address_choices (npi, addr_key, choice, source) select p_npi, k, 'workplace', p_source from unnest(keys) k
    on conflict (npi, addr_key) do update set choice = 'workplace', source = excluded.source, set_at = now();
  perform public.address_recheck(array[p_npi]);
  return jsonb_build_object('confirmed', cardinality(keys));
end $$;

-- The review: keep a mark, undo it, or hide one that waited.
create or replace function public.address_review(p_id bigint, p_action text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.address_marks; others text[];
begin
  select * into m from public.address_marks where id = p_id and status = 'open' for update;
  if not found then return jsonb_build_object('found', false); end if;
  if p_action = 'keep' then
    if not m.hid then perform public.address_mark_home(m.npi, 'admin', 0, true); end if;
    update public.address_marks set status = 'kept', hid = true, reviewed_at = now() where id = p_id;
  elsif p_action = 'undo' then
    update public.address_marks set status = 'undone', reviewed_at = now() where id = p_id;
    if m.hid then
      delete from public.address_choices where npi = m.npi and choice = 'home' and source = m.source and addr_key = any (m.addr_keys);
      delete from public.home_addresses where addr_key = any (m.addr_keys)
        and not exists (select 1 from public.address_choices c where c.addr_key = home_addresses.addr_key and c.choice = 'home');
      select array_agg(distinct npi) into others from public.listing_private where addr_key = any (m.addr_keys) or nppes_key = any (m.addr_keys);
      perform public.address_recheck(array_append(coalesce(others, '{}'), m.npi));
    end if;
  else raise exception 'bad request'; end if;
  return jsonb_build_object('found', true, 'npi', m.npi);
end $$;

-- Functions here are open to everyone unless closed one by one.
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in
    ('addr_street', 'zip5', 'addr_key', 'addr_unit', 'address_class', 'hidden_point', 'hide_clinic', 'hide_individual', 'hide_location', 'hide_office',
     'forget_private', 'address_classes', 'address_recheck', 'offices_recheck', 'listing_keys', 'address_mark_home', 'address_confirm_work', 'address_review') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

commit;

-- Check: 7 tables with RLS on, 0 policies, 0 rights for anon and authenticated.
select c.relname, c.relrowsecurity as rls,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = c.relname) as policies,
  has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select') as visitor_can_read
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('listing_private', 'workplace_addresses', 'home_addresses', 'address_choices', 'address_marks', 'address_rule', 'listing_counts_exact') order by 1;
