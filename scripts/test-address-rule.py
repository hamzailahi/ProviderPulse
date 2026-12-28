#!/usr/bin/env python3
"""The evidence rule of address-rule.py (2026-12-28) on invented people and streets."""
import csv, importlib.util, os, sys, tempfile
import duckdb
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('rule', os.path.join(os.path.dirname(__file__), 'address-rule.py'))
R = importlib.util.module_from_spec(spec); spec.loader.exec_module(R)
fails = passed = 0
def ok(c, m):
    global fails, passed
    if c: passed += 1
    else: fails += 1; print('FAIL', m)

n = [0]; L, O, G = [], [], []
def person(name, k, phone='', unit='', group=None):
    n[0] += 1; npi = str(1000000000 + n[0]); L.append(['1', npi, name, '207Q00000X', phone, k, unit])
    if group: O.append([npi, k, unit]); G.append([npi, group])
def org(code, k, unit=''):
    n[0] += 1; L.append(['2', str(1000000000 + n[0]), 'INVENTED LLC', code, '', k, unit])

person('ANN ONE', 'house|1 A ST'); org('207Q00000X', 'house|1 A ST')                    # one person and their own company
person('ANN SAME', 'couple|2 A ST', '5550100'); person('BOB SAME', 'couple|2 A ST', '5550100'); person('CAL SAME', 'couple|2 A ST', '5550100')
for s in ('RED', 'BLUE'): person('X ' + s, 'two|3 A ST', '5550101')                      # two is not several
for s in ('RED', 'BLUE', 'GREEN'): person('X ' + s, 'phone|4 A ST', '5550102', 'unit')
for s in ('RED', 'BLUE', 'GREEN'): person('X ' + s, 'people|5 A ST')
for s in ('RED', 'BLUE', 'GREEN'): person('X ' + s, 'block|6 A ST', '', 'number' if s == 'RED' else '')
for s in ('RED', 'BLUE', 'GREEN'): person('X ' + s, 'group|7 A ST', '', 'unit', 'G1')
person('ANN SOLO', 'member|8 A ST', '', '', 'G1')                                        # a group member alone at home
person('ANN SUITE', 'suite|9 A ST', '', 'suite')
org('282N00000X', 'hosp|10 A ST'); org('3336C0003X', 'pharm|11 A ST'); org('251E00000X', 'homehealth|12 A ST')
for s in ('RED', 'BLUE', 'GREEN'): person('X ' + s, 'flats|13 A ST', '5550103', 'apt')
org('332H00000X', 'flats|13 A ST')
person('ANN CMS', 'cms|14 A ST', '', 'apt')
for i in range(10): person('X NAME' + chr(65 + i), 'big|15 A ST', '5550104')
for s in ('RED', 'BLUE', 'GREEN'): person('X ' + s, 'box|PO BOX')                        # no number in the street
person('ANN SMITH JR', 'jr|16 A ST'); person('BOB SMITH', 'jr|16 A ST'); person('CAL SMITH-JONES', 'jr|16 A ST')
person('NO STREET', '')

d = tempfile.mkdtemp()
def w(name, rows):
    p = os.path.join(d, name)
    with open(p, 'w', newline='') as f: csv.writer(f).writerows(rows)
    return p
db = duckdb.connect()
R.evidence(db, w('l', L), w('o', O), w('g', G), w('c', [['cms|14 A ST'], ['']]))
got = {k.split('|')[0]: (r, s) for k, r, s in db.execute('select * from workplace').fetchall()}
for k, why in {'phone': 'phone', 'people': 'people', 'group': 'group', 'suite': 'suite', 'hosp': 'facility', 'pharm': 'facility', 'cms': 'cms', 'big': 'phone'}.items():
    ok(got.get(k, ('',))[0] == why, f'{k}: shown because of {why}, got {got.get(k)}')
for k, why in {'house': 'one person and their company', 'couple': 'three who share a surname', 'two': 'two people', 'block': 'three with a unit number among them', 'member': 'a Medicare group member alone',
               'homehealth': 'an organization of a kind that can be at home', 'flats': 'apartments, whatever else is there', 'box': 'a street without a number', 'jr': 'a family name with JR'}.items():
    ok(k not in got, f'not evidence: {why}')
ok({k for k, v in got.items() if v[1]} == {'cms', 'big'}, 'strong: a CMS list, or ten people on one phone')

src = open(R.__file__).read()
ok("stderr.decode" in src and "split('DETAIL')" in src, 'a database error never prints the row it quotes')
ok(not any(x in src.split('def main')[1] for x in ('name, npi', 'select address')), 'the job prints counts only')
print(f'{passed} passed, {fails} failed'); sys.exit(1 if fails else 0)
