# Nominatim points: dry_run

Run 2026-12-15 19:55 UTC by scripts/nominatim-apply.sh. Points where OpenStreetMap and the user's ArcGIS run agree within 50 m, healthcare places and plain buildings only (the user's rule, 2026-12-15). Written only to listings still without a pin, within 25 miles of their ZIP's centre. Dry run: rolled back, nothing written. Points © OpenStreetMap contributors (ODbL).

- Agreeing within 50 m: 1811
- Healthcare places and plain buildings: 1166
- Left out, kind not on the list: 645
- No longer in the directory: 3
- Left out, more than 25 miles from the ZIP's centre: 36
- Left out, already pinned since the pass: 148
- written, clinics=61
- written, provider_individuals=918
- Listings that would be pinned: **979**
