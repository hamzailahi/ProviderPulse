"""Which Nominatim matches get pinned (2026-12-15, the user's rule): within
50 m of the ArcGIS point and a healthcare place or a plain building."""
import importlib.util, os, sys
spec = importlib.util.spec_from_file_location('pick', os.path.join(os.path.dirname(__file__), 'nominatim-pick.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
ok = fail = 0
def check(c, msg):
    global ok, fail
    if c: ok += 1
    else: fail += 1; print('FAIL', msg)
row = lambda kind, d='10', tbl='clinics', npi='1234567890', lat='35.1': {'tbl': tbl, 'npi': npi, 'osm_kind': kind, 'dist_m': d, 'lat': lat, 'lng': '-90.1'}
for k in ['amenity/hospital', 'amenity/clinic', 'amenity/doctors', 'amenity/dentist', 'amenity/pharmacy', 'building/hospital',
          'healthcare/optometrist', 'building/yes', 'building/commercial', 'building/office', 'building/retail', 'shop/chemist', 'office/healthcare']:
    check(len(m.pick([row(k)])[0]) == 1, k + ' is pinned')
for k in ['office/lawyer', 'amenity/restaurant', 'amenity/post_office', 'amenity/library', 'place/house', 'building/university',
          'amenity/school', 'building/apartments', 'building/house', 'shop/supermarket', 'amenity/prison', 'building/industrial']:
    check(len(m.pick([row(k)])[0]) == 0, k + ' is left out')
check(len(m.pick([row('amenity/hospital', d='51')])[0]) == 0, 'over 50 m is left out')
check(len(m.pick([row('amenity/hospital', lat='')])[0]) == 0, 'no point, nothing pinned')
check(len(m.pick([row('amenity/hospital', tbl='clinic_secondary_locations')])[0]) == 0, 'only the two listing tables')
check(len(m.pick([row('amenity/hospital', npi='12;drop')])[0]) == 0, 'an NPI must be digits')
src = open(os.path.join(os.path.dirname(__file__), 'nominatim-apply.sh')).read()
check('c.latitude is null and c.longitude is null' in src and 'rollback' in src and 'FAR_MILES' in src, 'apply writes only unpinned rows, near their ZIP, and a dry run rolls back')
print(f'{ok} passed, {fail} failed'); sys.exit(1 if fail else 0)
