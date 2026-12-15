"""Picks the Nominatim matches the user chose to pin (2026-12-15): OSM and
ArcGIS within 50 m (the pass only keeps a point when they agree), and the OSM
object a healthcare place or a plain building. Writes tbl,npi,lat,lng,osm_kind
and prints the counts. Usage: nominatim-pick.py results.csv load.csv"""
import csv, sys, collections

KINDS = {
    'amenity/hospital', 'amenity/clinic', 'amenity/doctors', 'amenity/dentist', 'amenity/pharmacy',
    'building/hospital', 'office/healthcare', 'shop/chemist',
    'building/yes', 'building/commercial', 'building/office', 'building/retail',
}

def wanted(kind):
    return kind in KINDS or kind.startswith('healthcare/')

def pick(rows):
    out, skipped = [], collections.Counter()
    for r in rows:
        if not r.get('lat') or not r.get('lng'):
            continue
        try:
            d = float(r.get('dist_m') or 'nan')
        except ValueError:
            d = float('nan')
        if not d <= 50:
            skipped['over 50 m'] += 1; continue
        if r['tbl'] not in ('clinics', 'provider_individuals') or not r['npi'].isdigit():
            skipped['bad row'] += 1; continue
        if not wanted(r['osm_kind']):
            skipped['kind not on the list'] += 1; continue
        out.append({'tbl': r['tbl'], 'npi': r['npi'], 'lat': r['lat'], 'lng': r['lng'], 'osm_kind': r['osm_kind']})
    return out, skipped

if __name__ == '__main__':
    src, dst = sys.argv[1:3]
    rows = list(csv.DictReader(open(src)))
    out, skipped = pick(rows)
    with open(dst, 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=['tbl', 'npi', 'lat', 'lng', 'osm_kind'], lineterminator='\n')
        w.writeheader(); w.writerows(out)
    agree = sum(1 for r in rows if r.get('lat'))
    print(f'Agreeing within 50 m: {agree}')
    print(f'Healthcare places and plain buildings: {len(out)}')
    for k, v in sorted(skipped.items()): print(f'Left out, {k}: {v}')
