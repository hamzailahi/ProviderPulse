#!/usr/bin/env python3
"""The home address rule (2026-12-28, migration 072; docs/SECURITY.md).

A street is shown only where there is evidence of a workplace. This job finds the
evidence and makes the directory's rows follow it. --mode:

  evidence  read only: how many rows would be shown, held back, or treated as a home
  apply     loads the evidence, switches the rule on and corrects every row that differs
  refresh   the weekly run: the same as apply, and only while the rule is already in use
  undo      switches the rule off and puts every original back, except where a person
            said "this is my home address"

What counts as evidence, each tested against building footprints on 2026-12-28 (the
share of addresses that are a house was 3 to 6%, as at CMS's own hospitals, against
27% where nothing is known):
  cms       on CMS's list of hospitals, nursing homes or dialysis centers
  facility  an organization of a kind that cannot be a home (FACILITY below)
  phone     three or more clinicians with different surnames share one phone there
  group     three or more, different surnames, see Medicare patients there for one group
  people    three or more, different surnames, and nobody there gave a unit number
  suite     somebody there gave a suite number
Tested and NOT trusted: an organization NPI, membership of a Medicare group, two people.
A street where a fifth of the listings gave an apartment counts only for `cms`.

Prints counts only: never a name, an NPI or an address.
"""
import argparse, csv, json, os, subprocess, sys, time, urllib.request
import duckdb

FACILITY = """(code similar to '(282|283|2865|281|284|287|273|275|276).*' or code like '3336%' or code in
  ('314000000X','3140N1450X','315D00000X','261QA1903X','261QE0700X','261QE0002X','261QF0400X','261QU0200X','261QD0000X','332H00000X'))"""
CMS = {'xubh-q36u': 'Address', '4pq5-n9py': 'Provider Address', '23ew-n7w9': 'Address Line 1'}
SHOWN = 'Exact address not shown'


def evidence(db, listings, offices, groups, cms):
    """Fills workplace(addr_key, reason, strong) from four CSV files."""
    read = lambda f, names: f"read_csv('{f}', header=false, all_varchar=true, columns={{{', '.join(repr(n) + ': ' + repr('VARCHAR') for n in names)}}})"
    db.execute(f"create table l as select *, nullif(regexp_extract(regexp_replace(upper(coalesce(name,'')), '[ ,]+(JR|SR|II|III|IV|MD|DO|PHD|RN|NP|PA|DDS|LCSW)\\.?$', ''), '([^ -]+)$', 1), '') s from {read(listings, ['ent', 'npi', 'name', 'code', 'phone', 'k', 'unit'])}")
    db.execute(f"create table o as select * from {read(offices, ['npi', 'k', 'unit'])}")
    db.execute(f"create table g as select * from {read(groups, ['npi', 'org'])}")
    db.execute(f"create table cms as select distinct k from {read(cms, ['k'])} where k <> ''")
    db.execute("create table nm as select npi, any_value(s) s from l where ent = '1' group by 1")
    db.execute("""create table a as
      select ent, npi, code, phone, k, unit, case when ent = '1' then s end s from l where k <> ''
      union all select '1', o.npi, null, null, o.k, o.unit, nm.s from o left join nm using (npi) where o.k <> ''""")
    db.execute("create table p3 as select k, max(c) p from (select k, phone, count(distinct s) c from a where ent = '1' and phone <> '' group by 1, 2) group by 1")
    db.execute("create table g3 as select k, max(c) g from (select o.k, g.org, count(distinct nm.s) c from o join g using (npi) join nm using (npi) where o.k <> '' group by 1, 2) group by 1")
    db.execute(f"""create table w as select k, count(distinct s) surnames, coalesce(bool_or(ent = '2' and {FACILITY}), false) facility,
        bool_or(coalesce(unit, '') = 'suite') suite, avg((coalesce(unit, '') = 'apt')::int) apt, bool_or(coalesce(unit, '') in ('apt', 'unit', 'number')) units,
        coalesce(any_value(p), 0) p, coalesce(any_value(g), 0) g, bool_or(cms.k is not null) cms
      from a left join p3 using (k) left join g3 using (k) left join cms using (k) group by 1""")
    db.execute("""create table workplace as select k addr_key, reason, coalesce(cms or (surnames >= 10 and (p >= 3 or g >= 3)), false) strong from (
      select *, case when cms then 'cms' when apt >= 0.2 then null when facility then 'facility' when p >= 3 then 'phone' when g >= 3 then 'group'
        when not regexp_matches(split_part(k, '|', 2), '[0-9]') then null
        when surnames >= 3 and not units then 'people' when suite then 'suite' end reason from w) where reason is not null""")
    return db.execute("select reason, strong, count(*) from workplace group by all order by 3 desc").fetchall()


def psql(sql, out=None):
    url = os.environ.get('SUPABASE_DB_URL') or sys.exit('SUPABASE_DB_URL is not set')
    cmd = ['psql', url, '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-A', '-t']
    # On stdin, so each statement runs by itself: a timeout set in one string with the
    # query it is for would come too late. A database error can quote the row it failed on, so it is never printed.
    run = lambda **k: subprocess.run(cmd, input=('set statement_timeout = 0;\n' + sql.strip().rstrip(';') + ';\n').encode(), stderr=subprocess.PIPE, **k)
    if out:
        with open(out, 'wb') as f: r = run(stdout=f)
    else: r = run(stdout=subprocess.PIPE)
    if r.returncode:
        first = r.stderr.decode(errors='replace').split('\n')[0]
        sys.exit('The database refused a step: ' + first.split('DETAIL')[0][:200])
    return None if out else r.stdout.decode().strip()


ORIGINAL = {
    'clinics': ("'2'", 'npi', 'npi', 'null'), 'provider_individuals': ("'1'", 'npi', 'npi', 'null'),
    'clinic_secondary_locations': ('t.entity_type', 'parent_npi', 'id::text', 't.address2')}


def export(work):
    ro = 'set default_transaction_read_only = on;\ncopy ('
    end = ') to stdout with (format csv)'
    parts = []
    for t, (ent, npi, key, a2) in ORIGINAL.items():
        a = 'case when t.address_hidden then h.address else t.address end'
        b = 'null' if a2 == 'null' else 'case when t.address_hidden then h.address2 else t.address2 end'
        ph = 'null' if t == 'clinic_secondary_locations' else "case when t.address_hidden and h.class = 'home' then h.phone else t.phone end"
        parts.append(f"select {ent}, t.{npi}, t.name, t.taxonomy_code, {ph}, public.addr_key({a}, t.zip), public.addr_unit({a}, {b}) from public.{t} t left join public.listing_private h on h.tbl = '{t}' and h.key = t.{key}")
    n = "coalesce(t.nppes_address, h.nppes_address)"
    parts.append(f"select '1', t.npi, t.name, t.taxonomy_code, t.phone, public.addr_key({n}, t.nppes_zip), public.addr_unit({n}, null) from public.provider_individuals t left join public.listing_private h on h.tbl = 'provider_individuals' and h.key = t.npi where t.address_source is not null and {n} is not null")
    f = {x: os.path.join(work, x + '.csv') for x in ('listings', 'offices', 'groups', 'cms')}
    psql(ro + ' union all '.join(parts) + end, out=f['listings'])
    psql(ro + f"""select npi, public.addr_key(address, zip), public.addr_unit(address, null) from public.clinician_medicare_sites where address <> '{SHOWN}'
      union all select npi, addr_key, public.addr_unit(address, null) from public.listing_private where tbl = 'clinician_medicare_sites'""" + end, out=f['offices'])
    psql(ro + "select npi, unnest(org_pac_ids) from public.clinician_status" + end, out=f['groups'])
    raw = os.path.join(work, 'cms-raw.csv')
    with open(raw, 'w', newline='') as out:
        w = csv.writer(out)
        for item, col in CMS.items():
            meta = json.load(urllib.request.urlopen(f'https://data.cms.gov/provider-data/api/1/metastore/schemas/dataset/items/{item}', timeout=60))
            text = urllib.request.urlopen(meta['distribution'][0]['downloadURL'], timeout=120).read().decode('utf-8-sig', errors='replace')
            rows = [(r[col], r['ZIP Code']) for r in csv.DictReader(text.splitlines())]
            if len(rows) < 3000: sys.exit(f'CMS list {item} came back short: {len(rows)} rows')
            w.writerows(rows)
    keys = psql(f"create temp table c (a text, z text);\n\\copy c from '{raw}' with (format csv)\nselect distinct public.addr_key(a, z) from c where public.addr_key(a, z) is not null;\n")
    with open(f['cms'], 'w', newline='') as out: csv.writer(out).writerows([k] for k in keys.split('\n') if k)
    return f


def report(db):
    q = """select ent, case when unit = 'apt' then 'likely home' when w.addr_key is not null then 'workplace' when unit = 'unit' then 'likely home' else 'unknown' end c, count(*)
      from l left join workplace w on w.addr_key = l.k group by all order by 1, 3 desc"""
    print('| Rows | Class | Count |\n|---|---|---|')
    for e, c, n in db.execute(q).fetchall(): print(f"| {'People' if e == '1' else 'Organizations'} | {c} | {n:,} |")


# Only rows that differ are written: a write makes the row's trigger decide again.
def recheck(table, npi, key, a2, step):
    lo = 1000000000
    changed = 0
    cond = f"""(not t.address_hidden and public.address_class(t.{npi}, t.address, {a2}, t.zip) <> 'workplace')
      or (t.address_hidden and exists (select 1 from public.listing_private h where h.tbl = '{table}' and h.key = t.{key}
        and public.address_class(t.{npi}, h.address, h.address2, t.zip) <> h.class))"""
    if table == 'provider_individuals':
        cond += """ or (t.address_source is not null and ((t.nppes_address is not null and public.address_class(t.npi, t.nppes_address, null, t.nppes_zip) <> 'workplace')
          or (t.nppes_address is null and exists (select 1 from public.listing_private h where h.tbl = 'provider_individuals' and h.key = t.npi and h.nppes_address is not null
            and public.address_class(t.npi, h.nppes_address, null, t.nppes_zip) = 'workplace'))))"""
    while lo < 2100000000:
        hi = lo + step
        n = int(psql(f"with u as (update public.{table} t set zip = t.zip where t.{npi} >= '{lo}' and t.{npi} < '{hi}' and ({cond}) returning 1) select count(*) from u"))
        changed += n
        if n > 20000: psql(f'vacuum public.{table}')
        lo = hi
    psql(f'vacuum (analyze) public.{table}')
    print(f'{table}: {changed:,} rows changed')
    return changed


def offices():
    # The address is part of this table's key, so rows are taken out and put back.
    return psql(f"""begin;
create temp table back on commit drop as
  select s.npi, h.address, s.city, s.state, s.zip, s.facility, s.release_date, h.key from public.listing_private h
  join public.clinician_medicare_sites s on s.npi = h.npi and s.address = '{SHOWN}' and split_part(h.key, '|', 2) = s.zip
  where h.tbl = 'clinician_medicare_sites' and public.address_class(h.npi, h.address, null, s.zip) = 'workplace';
delete from public.listing_private h using back b where h.tbl = 'clinician_medicare_sites' and h.key = b.key;
insert into public.clinician_medicare_sites (npi, address, city, state, zip, facility, release_date)
  select npi, address, city, state, zip, facility, release_date from back on conflict do nothing;
delete from public.clinician_medicare_sites s using back b where s.npi = b.npi and s.zip = b.zip and s.address = '{SHOWN}'
  and not exists (select 1 from public.listing_private h where h.tbl = 'clinician_medicare_sites' and h.npi = s.npi and split_part(h.key, '|', 2) = s.zip);
create temp table gone on commit drop as select * from public.clinician_medicare_sites s
  where s.address <> '{SHOWN}' and public.address_class(s.npi, s.address, null, s.zip) <> 'workplace';
delete from public.clinician_medicare_sites s using gone g where s.npi = g.npi and s.address = g.address and s.zip = g.zip;
insert into public.clinician_medicare_sites select * from gone on conflict do nothing;
select 'Medicare offices: ' || (select count(*) from gone) || ' held back, ' || (select count(*) from back) || ' shown again';
commit;
""")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--mode', choices=['evidence', 'apply', 'refresh', 'undo'], default='evidence')
    ap.add_argument('--work', default='/tmp/address-rule')
    a = ap.parse_args()
    os.makedirs(a.work, exist_ok=True)
    if psql("select to_regclass('public.address_rule') is not null") != 't':
        if a.mode == 'refresh': return print('Migration 072 is not applied yet: nothing to do.')
        sys.exit('Apply migration 072 first.')
    if a.mode == 'refresh' and psql("select enforce and exists (select 1 from public.workplace_addresses) from public.address_rule") != 't':
        return print('The rule is not in use: nothing to do.')
    if a.mode in ('apply', 'undo') and float(os.environ.get('DISK_FREE_GB') or 0) < 4:
        sys.exit('Needs disk_free_gb of at least 4 (about 2.5 million rows are rewritten).')
    t0 = time.time()
    if a.mode == 'undo':
        psql('update public.address_rule set enforce = false')
    else:
        db = duckdb.connect()
        f = export(a.work)
        kinds = evidence(db, f['listings'], f['offices'], f['groups'], f['cms'])
        print('| Evidence | Strong | Addresses |\n|---|---|---|')
        for r, s, n in kinds: print(f"| {r} | {'yes' if s else ''} | {n:,} |")
        report(db)
        total = sum(k[2] for k in kinds)
        if a.mode == 'evidence': return print(f'Read only. {time.time() - t0:.0f}s')
        if total < 400000: sys.exit(f'Refusing: only {total:,} workplaces were found, about 560,000 were expected.')
        out = os.path.join(a.work, 'workplace.csv')
        db.execute(f"copy workplace to '{out}' (header false, delimiter ',')")
        psql(f"""begin;
create temp table n (addr_key text primary key, reason text, strong boolean) on commit drop;
\\copy n from '{out}' with (format csv)
delete from public.workplace_addresses w where not exists (select 1 from n where n.addr_key = w.addr_key);
insert into public.workplace_addresses select * from n on conflict (addr_key) do update set reason = excluded.reason, strong = excluded.strong
  where (public.workplace_addresses.reason, public.workplace_addresses.strong) is distinct from (excluded.reason, excluded.strong);
{'update public.address_rule set enforce = true;' if a.mode == 'apply' else ''}
commit;
analyze public.workplace_addresses;
""")
    for t, (_, npi, key, a2) in ORIGINAL.items():
        recheck(t, npi, key, a2, 20000000 if t == 'provider_individuals' else 50000000)
    print(offices())
    left = psql("""select (select count(*) from public.clinics where address_hidden) || ' organizations, ' ||
      (select count(*) from public.provider_individuals where address_hidden) || ' clinicians and ' ||
      (select count(*) from public.clinic_secondary_locations where address_hidden) || ' second offices have no street shown'""")
    print(f'{left}. {time.time() - t0:.0f}s')


if __name__ == '__main__':
    main()
