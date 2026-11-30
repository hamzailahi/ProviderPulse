#!/usr/bin/env python3
"""Counts for a total addressable market model (2026-11-30, read only).

Input: the CSVs scripts/tam-counts.sh copied out of the database plus CMS's
Doctors and Clinicians file. Output: <out>/counts.md (every query, with the
date of the data it read) and the top-50 lists as CSV. Nothing is written to
the database. Usage: tam-counts.py WORK_DIR OUT_DIR
"""
import csv, json, os, sys
import duckdb

work, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
con = duckdb.connect()
LOG = []  # every DuckDB query, in order


def q(sql, label=None):
    LOG.append((label or '', sql.strip()))
    return con.execute(sql).fetchall()


def ex(sql, label=None):
    LOG.append((label or '', sql.strip()))
    con.execute(sql)


def f(p):
    return os.path.join(work, p).replace("'", "''")


def fmt(n):
    return '' if n is None else f'{int(n):,}'


md = []


def table(head, rows):
    md.append('| ' + ' | '.join(head) + ' |')
    md.append('|' + '---|' * len(head))
    for r in rows:
        md.append('| ' + ' | '.join('' if v is None else (fmt(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else str(v)) for v in r) + ' |')
    md.append('')


# ---- helpers in SQL ---------------------------------------------------------
ex(r"""create macro norm(a) as upper(trim(regexp_replace(coalesce(a, ''), '\s+', ' ', 'g')))""", 'address: uppercase, trimmed, spaces collapsed, suite kept')
ex(r"""create macro zip5(z) as case
  when length(regexp_replace(coalesce(z, ''), '[^0-9]', '', 'g')) in (4, 8) then left('0' || regexp_replace(z, '[^0-9]', '', 'g'), 5)
  else left(regexp_replace(coalesce(z, ''), '[^0-9]', '', 'g'), 5) end""", 'ZIP: first five digits, a dropped leading zero restored')
ex("""create macro bucket(n) as case when n = 1 then '1' when n = 2 then '2' when n <= 5 then '3-5' when n <= 10 then '6-10'
  when n <= 24 then '11-24' when n <= 49 then '25-49' else '50+' end""")
ex("""create macro sbucket(n) as case when n = 1 then '1' when n <= 4 then '2-4' when n <= 9 then '5-9' when n <= 24 then '10-24' else '25+' end""")
BUCKETS = ['1', '2', '3-5', '6-10', '11-24', '25-49', '50+']
SBUCKETS = ['1', '2-4', '5-9', '10-24', '25+']

# ---- load -------------------------------------------------------------------
ex(f"create table tm as select * from read_csv('{f('taxonomy_map.csv')}', all_varchar=true, header=true)")
ex(f"create table ind_raw as select * from read_csv('{f('individuals.csv')}', all_varchar=true, header=true)")
ex(f"create table cli as select * from read_csv('{f('clinics.csv')}', all_varchar=true, header=true)")
ex(f"create table sec as select * from read_csv('{f('secondary.csv')}', all_varchar=true, header=true)")
ex(f"create table act as select * from read_csv('{f('npi_activity.csv')}', all_varchar=true, header=true)")
ex(f"create table cs as select * from read_csv('{f('clinician_status.csv')}', all_varchar=true, header=true)")
ex(f"create table cms_sites as select * from read_csv('{f('clinician_medicare_sites.csv')}', all_varchar=true, header=true)")
ex(f"""create table dac_raw as select * from read_csv('{f('dac.csv')}', all_varchar=true, header=true, quote='"', escape='"', ignore_errors=false)""")

ex("""create table kinds as select nucc_code as code,
  case when grouping = 'Allopathic & Osteopathic Physicians' then 'physician'
       when grouping = 'Dental Providers' and classification = 'Dentist' then 'dentist'
       when grouping = 'Physician Assistants & Advanced Practice Nursing Providers' then 'app' end as kind
  from tm""", 'clinician kind by NUCC code: physician = grouping Allopathic & Osteopathic Physicians; dentist = grouping Dental Providers, classification Dentist (general and specialists); APP = grouping Physician Assistants & Advanced Practice Nursing Providers')

ex("""create table ind as select r.npi, r.taxonomy_code as code, k.kind,
  norm(case when r.address_source = 'medicare' then coalesce(r.nppes_address, r.address) else r.address end) as addr,
  zip5(case when r.address_source = 'medicare' then coalesce(r.nppes_zip, r.zip) else r.zip end) as z,
  upper(trim(case when r.address_source = 'medicare' then coalesce(r.nppes_state, r.state) else r.state end)) as st
  from ind_raw r left join kinds k on k.code = r.taxonomy_code""", 'clinicians at their NPPES practice address (the stored NPPES copy for those shown at a Medicare address)')

ex("""create table medactive as select distinct npi from act
  where try_cast(last_medicare_activity_year as int) >= 2023 or lower(pecos_enrolled) in ('t', 'true')""",
   'Medicare-active: last_medicare_activity_year >= 2023 or pecos_enrolled')

ex("""create table hosp as
  select distinct norm(c.address) as addr, zip5(c.zip) as z from cli c join tm on tm.nucc_code = c.taxonomy_code where tm.grouping = 'Hospitals'
  union
  select distinct norm(s.address), zip5(s.zip) from sec s join tm on tm.nucc_code = s.taxonomy_code where s.entity_type = '2' and tm.grouping = 'Hospitals'""",
   'hospital addresses: street line 1 + ZIP of every NPI-2 (clinics and secondary sites) with a NUCC Hospitals code')

ex("""create table dac as select NPI as npi, org_pac_id as org, "Facility Name" as fac,
  norm(adr_ln_1 || ' ' || coalesce(adr_ln_2, '')) as site, zip5("ZIP Code") as z, upper(trim("State")) as st
  from dac_raw""", 'CMS Doctors and Clinicians rows: site = address lines 1 and 2 + ZIP')

ex("""create table dental_codes as select nucc_code as code from tm
  where (grouping = 'Dental Providers' and classification = 'Dentist') or nucc_code = '261QD0000X'""",
   'dental organization codes: an NPI-2 under a Dentist code, or Clinic/Center, Dental (261QD0000X)')

SCOPES = [
    ('United States', None),
    ('Tennessee', ['TN']),
    ('TX, FL, GA, MS, AR, AL, KY, NC', ['TX', 'FL', 'GA', 'MS', 'AR', 'AL', 'KY', 'NC']),
]


def scope_sql(col, states):
    return 'true' if not states else f"{col} in ({', '.join(repr(s) for s in states)})"


# ---- data dates -------------------------------------------------------------
md.append('# Total addressable market counts (read only)')
md.append('')
dates = list(csv.reader(open(os.path.join(work, 'data_dates.csv'))))[1:]
state = json.load(open(os.path.join(work, 'nppes-state.json')))
dac_url, dac_mod = (open(os.path.join(work, 'dac-source.txt')).read().split('\n') + ['', ''])[:2]
ro = open(os.path.join(work, 'readonly.txt')).read().strip()
md.append(f'Run {os.environ.get("RUN_DATE", "")} in GitHub Actions. Database session `default_transaction_read_only` = `{ro}` (set inside every session); every database statement was a SELECT copied out to CSV, and all counting ran on the runner in DuckDB. Nothing was written to the database.')
md.append('')
md.append('## Data read and its date')
md.append('')
table(['Source', 'Newest date in it', 'Rows'], [(d[0], d[1], int(d[2]) if d[2] else None) for d in dates] + [
    ('NPPES weekly refresh: last week applied', state.get('last_week_end', 'unknown'), None),
    ('NPPES full monthly file applied', ' on '.join(x for x in [(state.get('full_done') or {}).get('file'), (state.get('full_done') or {}).get('date')] if x) or 'unknown', None),
    ('CMS Doctors and Clinicians file (streamed, not stored)', 'modified ' + dac_mod, q("select count(*) from dac")[0][0]),
])
md.append(f'CMS file: {dac_url}')
md.append('')

# ---- Q1 ---------------------------------------------------------------------
md.append('## 1. Clinicians (active)')
md.append('')
md.append('Method: distinct NPI-1 in `provider_individuals` by its own NUCC code. "Active" = present in the table: the weekly NPPES refresh deletes deactivated NPIs, so every row was active as of the last week applied (above). Medicare-active adds `npi_activity.last_medicare_activity_year >= 2023 OR pecos_enrolled`.')
md.append('')
rows = []
for name, sts in SCOPES:
    r = q(f"""select
      count(distinct npi) filter (where kind = 'physician'),
      count(distinct npi) filter (where kind = 'dentist'),
      count(distinct npi) filter (where kind = 'app'),
      count(distinct npi) filter (where kind = 'physician' and npi in (select npi from medactive)),
      count(distinct npi) filter (where kind = 'dentist' and npi in (select npi from medactive)),
      count(distinct npi) filter (where kind = 'app' and npi in (select npi from medactive))
      from ind where {scope_sql('st', sts)}""", f'Q1 {name}')[0]
    rows.append((name,) + r)
table(['Area', 'Physicians', 'Dentists', 'APPs', 'Physicians, Medicare-active', 'Dentists, Medicare-active', 'APPs, Medicare-active'], rows)
nocode = q("select count(*) filter (where code is null or code = ''), count(*) filter (where code is not null and code <> '' and kind is null and code not in (select nucc_code from tm)) from ind", 'Q1 uncoded rows')[0]
md.append(f'Rows with no taxonomy code: {fmt(nocode[0])}; with a code not in taxonomy_map: {fmt(nocode[1])} (neither counted).')
md.append('')

# ---- Q2 + Q3 ----------------------------------------------------------------
SETS = [('Physicians', "('physician')"), ('Dentists', "('dentist')"), ('Physicians + APPs', "('physician','app')")]


def by_address(set_sql, sts, med, label):
    medf = 'and npi in (select npi from medactive)' if med else ''
    ex(f"""create or replace temp table locs as
      select l.addr, l.z, l.n, (h.addr is not null) as hosp from (
        select addr, z, count(distinct npi) as n from ind
        where kind in {set_sql} and addr <> '' and length(z) = 5 and {scope_sql('st', sts)} {medf}
        group by addr, z) l
      left join hosp h on h.addr = l.addr and h.z = l.z""", label)
    res = dict((r[0], r[1:]) for r in q("""select bucket(n), count(*), sum(n), count(*) filter (where hosp), coalesce(sum(n) filter (where hosp), 0),
        count(*) filter (where not hosp), coalesce(sum(n) filter (where not hosp), 0) from locs group by 1""", label + ' buckets'))
    skipped = q(f"""select count(distinct npi) from ind where kind in {set_sql} and (addr = '' or length(z) <> 5) and {scope_sql('st', sts)} {medf}""", label + ' no usable address')[0][0]
    return res, skipped


def q2_section(sts, name, with_hosp):
    for med in (False, True):
        for sname, sset in SETS:
            res, skipped = by_address(sset, sts, med, f'Q2 {name} {sname} {"Medicare-active" if med else "all active"}')
            md.append(f'**{sname}, {name}, {"Medicare-active" if med else "all active"}**')
            md.append('')
            if with_hosp:
                head = ['Clinicians at the address', 'Locations', 'Clinicians', 'Locations at a hospital address', 'Clinicians there', 'Locations, hospitals removed', 'Clinicians, hospitals removed']
                rows = [(b,) + tuple(res.get(b, (0,) * 6)) for b in BUCKETS]
                tot = tuple(sum((r[i] or 0) for r in rows) for i in range(1, 7))
            else:
                head = ['Clinicians at the address', 'Locations', 'Clinicians', 'Locations, hospital addresses removed', 'Clinicians, hospital addresses removed']
                rows = [(b,) + tuple(res.get(b, (0,) * 6)[i] for i in (0, 1, 4, 5)) for b in BUCKETS]
                tot = tuple(sum((r[i] or 0) for r in rows) for i in range(1, 5))
            table(head, rows + [('Total',) + tot])
            md.append(f'Clinicians left out for having no usable address or ZIP: {fmt(skipped)}.')
            md.append('')


md.append('## 2 and 3. Practice size by address (method A, NPPES), with hospital addresses')
md.append('')
md.append('Method: each clinician at their NPPES practice address (for the 138,150 shown at a Medicare address, the stored NPPES copy); a location is distinct street line 1 (uppercase, trimmed, spaces collapsed) + 5-digit ZIP; locations are bucketed by how many clinicians of the set list that address. Hospital address = a location whose street line 1 and ZIP equal those of an NPI-2 (in `clinics` or `clinic_secondary_locations`) with a NUCC Hospitals code.')
md.append('')
q2_section(None, 'United States', True)
hk = q("select count(*) from hosp", 'Q3 hospital addresses')[0][0]
md.append(f'Distinct hospital addresses (street + ZIP): {fmt(hk)}.')
md.append('')

# ---- Q4 ---------------------------------------------------------------------
def q4_section(sts, name):
    for pop, popf in (('all Medicare clinicians', 'true'),
                      ('physicians + APPs (by their NPPES code)', "npi in (select npi from ind where kind in ('physician','app'))")):
        lab = f'Q4 {name} {pop}'
        ex(f"""create or replace temp table g as select org, count(distinct npi) as clin, count(distinct site || '|' || z) as sites
          from dac where org <> '' and {scope_sql('st', sts)} and {popf} group by org""", lab)
        res = dict((r[0], r[1:]) for r in q("""select bucket(clin), count(*), sum(clin), sum(sites) from g group by 1""", lab + ' buckets'))
        distinct_sites = dict(q(f"""select bucket(g.clin), count(distinct d.site || '|' || d.z) from dac d join g on g.org = d.org
          where {scope_sql('d.st', sts)} and {popf.replace('npi in', 'd.npi in')} group by 1""", lab + ' distinct sites per bucket'))
        nog = q(f"""select count(*) from (select npi, max(case when org <> '' then 1 else 0 end) as has from dac
          where {scope_sql('st', sts)} and {popf} group by npi) where has = 0""", lab + ' no group')[0][0]
        allc = q(f"select count(distinct npi) from dac where {scope_sql('st', sts)} and {popf}", lab + ' clinicians')[0][0]
        md.append(f'**{name}, {pop}**')
        md.append('')
        rows = [(b,) + tuple(res.get(b, (0, 0, 0))) + (distinct_sites.get(b, 0),) for b in BUCKETS]
        table(['Clinicians in the group', 'Groups', 'Clinicians (summed over groups)', 'Sites (summed over groups)', 'Distinct sites'],
              rows + [('Total',) + tuple(sum(r[i] for r in rows) for i in range(1, 4)) + (None,)])
        md.append(f'Distinct clinicians in the file here: {fmt(allc)}; with no group on any row: {fmt(nog)}.')
        md.append('')


md.append('## 4. Practice size by Medicare group (method B)')
md.append('')
md.append('Method: CMS Doctors and Clinicians file (one row per clinician per group per address). A group is an `org_pac_id`; its clinicians are distinct NPIs; its sites are distinct address lines 1 + 2 + ZIP. Sites come from the CMS file, not `clinician_medicare_sites`, which holds only the extra offices of clinicians with a same-state other-ZIP match (its row count is in the dates table). A clinician in two groups counts in both, so summed clinicians exceed distinct clinicians; in a regional cut only the group\'s rows in that area count.')
md.append('')
q4_section(None, 'United States')
cs = q("select count(*), count(*) filter (where try_cast(n_groups as int) = 0) from cs", 'Q4 clinician_status')[0]
notin = q("select count(distinct npi) from ind where kind in ('physician','app') and npi not in (select npi from dac)", 'Q4 directory physicians+APPs not in CMS file')[0][0]
md.append(f'`clinician_status` (stored copy of the same file): {fmt(cs[0])} clinicians, {fmt(cs[1])} with no group. Physicians + APPs in the directory who are not in the CMS file at all (not Medicare-enrolled clinicians): {fmt(notin)}.')
md.append('')

# ---- Q5 ---------------------------------------------------------------------
md.append('## 5. Organizations by type (distinct NPI-2 in `clinics`)')
md.append('')
md.append('Each organization is counted once, under the first type that fits, in this order. NPPES lets an organization register under any taxonomy, so physician practices registered under a physician specialty code are shown beside the two group-practice codes.')
md.append('')
rows = q("""select case
    when c.taxonomy_code = '193200000X' then 'Physician group practice, multi-specialty (193200000X)'
    when c.taxonomy_code = '193400000X' then 'Physician group practice, single specialty (193400000X)'
    when tm.grouping = 'Allopathic & Osteopathic Physicians' then 'Organization under a physician specialty code'
    when tm.grouping = 'Physician Assistants & Advanced Practice Nursing Providers' then 'Organization under a PA or advanced practice nursing code'
    when c.taxonomy_code in (select code from dental_codes) then 'Dental organization (Dentist codes or 261QD0000X)'
    when c.taxonomy_code = '261QU0200X' then 'Urgent care (261QU0200X)'
    when tm.grouping = 'Hospitals' then 'Hospital (grouping Hospitals)'
    when tm.classification = 'Clinic/Center' then 'Other clinic or center (classification Clinic/Center)'
    when c.taxonomy_code is null or c.taxonomy_code = '' then 'No taxonomy code'
    else 'Every other NPI-2 type (broken down below)' end as t, count(distinct c.npi)
  from cli c left join tm on tm.nucc_code = c.taxonomy_code group by 1 order by 2 desc""", 'Q5')
table(['Type', 'Organizations'], rows + [('Total', sum(r[1] for r in rows))])
rows = q("""select coalesce(tm.grouping, 'code not in taxonomy_map'), count(distinct c.npi) from cli c left join tm on tm.nucc_code = c.taxonomy_code
  where not (c.taxonomy_code in ('193200000X', '193400000X', '261QU0200X') or c.taxonomy_code in (select code from dental_codes)
    or coalesce(tm.grouping, '') in ('Allopathic & Osteopathic Physicians', 'Physician Assistants & Advanced Practice Nursing Providers', 'Hospitals')
    or coalesce(tm.classification, '') = 'Clinic/Center' or coalesce(c.taxonomy_code, '') = '')
  group by 1 order by 2 desc""", 'Q5 every other, by NUCC grouping')
md.append('"Every other NPI-2 type", by NUCC grouping:')
md.append('')
table(['NUCC grouping', 'Organizations'], rows)
rows = q("""select tm.classification, count(distinct c.npi) from cli c join tm on tm.nucc_code = c.taxonomy_code
  where tm.grouping = 'Allopathic & Osteopathic Physicians' group by 1 order by 2 desc limit 15""", 'Q5 physician-code organizations by classification, top 15')
md.append('Organizations under a physician specialty code, top 15 classifications:')
md.append('')
table(['Classification', 'Organizations'], rows)

# ---- Q6 ---------------------------------------------------------------------
def q6_section(sts, name, slug, top_n):
    lab = f'Q6 {name} Medicare groups'
    ex(f"""create or replace temp table g6 as select org, count(distinct site || '|' || z) as sites, count(distinct npi) as clin,
        count(distinct st) as states, mode(fac) as name from dac where org <> '' and {scope_sql('st', sts)} group by org""", lab)
    res = dict((r[0], r[1:]) for r in q("select sbucket(sites), count(*), sum(sites), sum(clin) from g6 group by 1", lab + ' buckets'))
    md.append(f'**Medicare groups by number of sites, {name}**')
    md.append('')
    rows = [(b,) + tuple(res.get(b, (0, 0, 0))) for b in SBUCKETS]
    table(['Sites', 'Groups', 'Sites (summed)', 'Clinicians (summed)'], rows + [('Total',) + tuple(sum(r[i] for r in rows) for i in range(1, 4))])
    top = q("select org, name, sites, clin, states from g6 order by sites desc, clin desc, org limit 50", lab + ' top 50')
    with open(os.path.join(out, f'top50-medicare-groups-{slug}.csv'), 'w', newline='') as fh:
        w = csv.writer(fh); w.writerow(['org_pac_id', 'name', 'sites', 'clinicians', 'states']); w.writerows(top)
    md.append(f'Top {top_n} by sites (all 50 in `top50-medicare-groups-{slug}.csv`):')
    md.append('')
    table(['#', 'Group (CMS facility name, most common)', 'org_pac_id', 'Sites', 'Clinicians', 'States'],
          [(str(i + 1), t[1], t[0], t[2], t[3], t[4]) for i, t in enumerate(top[:top_n])])

    lab = f'Q6 {name} dental organizations'
    ex(f"""create or replace temp table d6 as
      with orgs as (select npi, max(name) as name from cli where taxonomy_code in (select code from dental_codes) group by npi),
      sites as (
        select c.npi, norm(c.address) as addr, zip5(c.zip) as z, upper(trim(c.state)) as st from cli c join orgs o on o.npi = c.npi
        union
        select s.parent_npi, norm(s.address), zip5(s.zip), upper(trim(s.state)) from sec s join orgs o on o.npi = s.parent_npi where s.entity_type = '2')
      select o.npi, o.name, count(distinct s.addr || '|' || s.z) as sites, count(distinct s.st) as states
      from orgs o join sites s on s.npi = o.npi where s.addr <> '' and {scope_sql('s.st', sts)} group by o.npi, o.name""", lab)
    res = dict((r[0], r[1:]) for r in q("select sbucket(sites), count(*), sum(sites) from d6 group by 1", lab + ' buckets'))
    md.append(f'**Dental organizations (NPI-2) by number of sites, {name}**')
    md.append('')
    rows = [(b,) + tuple(res.get(b, (0, 0))) for b in SBUCKETS]
    table(['Sites', 'Organizations', 'Sites (summed)'], rows + [('Total',) + tuple(sum(r[i] for r in rows) for i in range(1, 3))])
    top = q("select npi, name, sites, states from d6 order by sites desc, npi limit 50", lab + ' top 50')
    with open(os.path.join(out, f'top50-dental-orgs-{slug}.csv'), 'w', newline='') as fh:
        w = csv.writer(fh); w.writerow(['npi', 'name', 'sites', 'states']); w.writerows(top)
    md.append(f'Top {top_n} by sites (all 50 in `top50-dental-orgs-{slug}.csv`). Clinician counts are not available for these: NPPES does not tie dentists to an organization NPI.')
    md.append('')
    table(['#', 'Organization (NPPES name)', 'NPI', 'Sites', 'States'], [(str(i + 1), t[1], t[0], t[2], t[3]) for i, t in enumerate(top[:top_n])])


md.append('## 6. Multi-site organizations')
md.append('')
md.append('Medicare groups: sites are distinct CMS address lines 1 + 2 + ZIP per `org_pac_id`; name is the most common CMS facility name on its rows. Dental organizations: an NPI-2 with a dental code; sites are its own address plus its NPPES secondary practice locations (`clinic_secondary_locations.parent_npi`), distinct street line 1 + ZIP.')
md.append('')
q6_section(None, 'United States', 'us', 50)

# ---- Q7 ---------------------------------------------------------------------
md.append('## 7. Regional repeats (questions 2, 4 and 6)')
md.append('')
md.append('A clinician belongs to the area of their NPPES practice state; a group or organization is cut to its rows and sites in the area.')
md.append('')
for name, sts in SCOPES[1:]:
    slug = 'tn' if sts == ['TN'] else 'southeast8'
    md.append(f'### {name}')
    md.append('')
    md.append('#### Question 2 (with the hospital split)')
    md.append('')
    q2_section(sts, name, True)
    md.append('#### Question 4')
    md.append('')
    q4_section(sts, name)
    md.append('#### Question 6')
    md.append('')
    q6_section(sts, name, slug, 20)

# ---- caveats and queries ----------------------------------------------------
md.append('## Caveats')
md.append('')
for c in [
    'Shared medical buildings: method A counts everyone listing one street address as one location, so a medical office building or hospital campus with many separate practices reads as one large practice. The hospital split removes only addresses that also hold a hospital NPI-2; medical office buildings next to a hospital, and campuses that bill under a parent hospital elsewhere, stay in.',
    'Suites: `clinics` and `provider_individuals` store only street line 1, so a suite counts only when NPPES wrote it on that line. Two practices in different suites of one building usually merge here.',
    'NPPES addresses are self-reported and often stale (some records untouched since 2007); clinicians who moved state were checked against Medicare for 138,150 people, and method A deliberately uses their NPPES address.',
    'Method B covers Medicare-enrolled clinicians only (CMS publishes no file for others), so dentists and clinicians who do not bill Medicare are mostly absent. A clinician can belong to several groups.',
    'Active: every directory row is active as of the last NPPES week applied; npi_activity reads only NPI-1 Medicare billing and PECOS enrollment.',
    'Dental organizations: many dental service organizations give each office its own NPI-2 rather than listing secondary locations, so their site counts here are floors and the same company can appear as many organizations.',
]:
    md.append(f'- {c}')
md.append('')
md.append('## Every query run')
md.append('')
md.append('### Database (read-only session, exported to CSV)')
md.append('')
md.append('```sql')
md.append(open(os.path.join(work, 'queries.sql')).read().strip())
md.append('```')
md.append('')
md.append('### DuckDB on the runner, over those CSVs and the CMS file')
md.append('')
md.append('```sql')
for lab, s in LOG:
    if lab:
        md.append(f'-- {lab}')
    md.append(s + ';')
    md.append('')
md.append('```')
open(os.path.join(out, 'counts.md'), 'w').write('\n'.join(md) + '\n')
print('wrote', os.path.join(out, 'counts.md'))
