#!/usr/bin/env python3
"""Figure (a): drive-time E2SFCA access for primary care by ZCTA, contiguous
US (Albers equal area, EPSG:5070). Values are access_e2sfca.per_1k (site-
weighted clinicians per 1,000 adults, car plus walking for households with no
vehicle), shown as a ratio to the site-weighted national rate in fixed bins.
ZCTAs with no stored value are grey. Alaska, Hawaii and Puerto Rico are left
off this panel and counted in the summary. Usage:
fig_access_map.py access.csv rate.csv cb_2020_us_zcta520_500k.zip OUT_DIR"""
import csv, os, sys
import geopandas as gpd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.colors import BoundaryNorm, ListedColormap
from matplotlib.patches import Patch

acc_p, rate_p, shp, out = sys.argv[1:5]
acc = {r['zip']: (float(r['per_1k']), r['state']) for r in csv.DictReader(open(acc_p)) if r['per_1k']}
rr = next(csv.DictReader(open(rate_p)))
rate = float(rr['rate_weighted'] or rr['rate'])
g = gpd.read_file('zip://' + shp)[['ZCTA5CE20', 'geometry']]
g['ratio'] = g['ZCTA5CE20'].map(lambda z: acc[z][0] / rate if z in acc else None)
g['st'] = g['ZCTA5CE20'].map(lambda z: acc[z][1] if z in acc else None)
OFF = ('AK', 'HI', 'PR')
off_zips = {z for z, (_, st) in acc.items() if st in OFF}
z3 = g['ZCTA5CE20'].str[:3].astype(int)
# Contiguous US by ZIP3: drops AK (995-999), HI (967-968), PR/VI (006-009), territories (969).
conus = g[~(z3.between(995, 999) | z3.between(967, 969) | z3.between(6, 9))].to_crs(5070)
# 33,000 full-resolution ZCTA outlines make a 137 MB SVG (over GitHub's 100 MB
# limit, 2026-12-01): simplify to 250 m, and embed the fills in the SVG as a
# 300 dpi raster (legend and text stay vector).
conus['geometry'] = conus.geometry.simplify(250, preserve_topology=True)
bins = [0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 1e9]
labels = ['0 to 0.25', '0.25 to 0.5', '0.5 to 0.75', '0.75 to 1', '1 to 1.5', '1.5 to 2', '2 or more']
# One hue, light to dark (sequential): low access light, high access dark.
cols = ['#f1f6fd', '#cfe1f8', '#a3c6f2', '#6fa6ea', '#3d86e3', '#1f62b5', '#123d73']
cmap, norm = ListedColormap(cols), BoundaryNorm(bins, len(cols))
plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 9, 'svg.fonttype': 'none'})
fig, ax = plt.subplots(figsize=(11, 7))
conus[conus['ratio'].isna()].plot(ax=ax, color='#d9d9d9', linewidth=0, rasterized=True)
conus[conus['ratio'].notna()].plot(ax=ax, column='ratio', cmap=cmap, norm=norm, linewidth=0, rasterized=True)
ax.set_axis_off()
h = [Patch(color=c, label=l) for c, l in zip(cols, labels)] + [Patch(color='#d9d9d9', label='No stored value')]
ax.legend(handles=h, title=f'Access / national rate ({rate:.2f} per 1,000 adults)', loc='lower left', frameon=False, fontsize=8, title_fontsize=8)
ax.set_title('Primary care: drive-time E2SFCA access by ZCTA (site-weighted, car + walking)', loc='left', fontsize=11, color='#191919')
fig.tight_layout()
os.makedirs(out, exist_ok=True)
fig.savefig(os.path.join(out, 'fig_a_primary_care_access_map.png'), dpi=300, facecolor='white')
fig.savefig(os.path.join(out, 'fig_a_primary_care_access_map.svg'), dpi=300, facecolor='white')
shown = conus['ratio'].notna().sum()
with open(os.path.join(out, 'fig_a_primary_care_access_map.md'), 'w') as f:
    f.write('# Figure (a) data summary\n\n'
            f'- ZCTAs with a stored primary care value: {len(acc):,}\n'
            f'- National site-weighted rate (market_benchmarks): {rate:.4f} per 1,000 adults\n'
            f'- Contiguous-US ZCTA shapes (Census 2020 cartographic boundary, 500k): {len(conus):,}; with a value: {shown:,}; grey (no stored value): {len(conus) - shown:,}\n'
            f'- Stored values left off this panel (AK, HI, PR): {len(off_zips):,}\n'
            f'- Stored ZCTAs with no 2020 shape: {len(set(acc) - set(g["ZCTA5CE20"])):,}\n'
            '- Drawing: ZCTA outlines simplified to 250 m; in the SVG the fills are a 300 dpi raster, legend and text vector\n'
            '- Bins (ratio to the national rate): ' + ', '.join(labels) + '\n')
print('done', len(acc), shown)
