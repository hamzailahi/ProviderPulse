#!/usr/bin/env python3
"""Figure (b) of the methods paper: per specialty, Spearman rho of the
"patients need care here" score and of the HPSA score against county
preventable hospital stays, with analytic 95% intervals (Fisher z, Bonett and
Wright 2000 SE), sorted by score rho minus HPSA rho. Reads only the committed
supabase/reference/backtest-entry-stats.json (outcomes[].pqi: n, rs, ciS, rh,
ciH). Usage: fig_backtest_dotplot.py OUT_DIR"""
import json, os, sys
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

out = sys.argv[1] if len(sys.argv) > 1 else 'docs/figures'
S = json.load(open('supabase/reference/backtest-entry-stats.json'))
rows = [o for o in S['outcomes'] if o.get('pqi')]
rows.sort(key=lambda o: o['pqi']['rs'] - o['pqi']['rh'])
SCORE, HPSA, INK, MUTED, GRID = '#257de0', '#f47230', '#191919', '#666666', '#e6e6e6'
plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 9, 'svg.fonttype': 'none'})
fig, ax = plt.subplots(figsize=(7.5, 0.28 * len(rows) + 1.6))
off = 0.17
for i, o in enumerate(rows):
    q = o['pqi']
    ax.plot(q['ciH'], [i - off] * 2, color=HPSA, lw=2, solid_capstyle='round')
    ax.plot(q['ciS'], [i + off] * 2, color=SCORE, lw=2, solid_capstyle='round')
    ax.plot(q['rh'], i - off, 'o', ms=6, color=HPSA, mec='white', mew=1.2)
    ax.plot(q['rs'], i + off, 'o', ms=6, color=SCORE, mec='white', mew=1.2)
ax.set_yticks(range(len(rows)))
ax.set_yticklabels([f"{o['label']} (n={o['pqi']['n']:,})" for o in rows], color=INK)
ax.axvline(0, color=MUTED, lw=0.8)
ax.grid(axis='x', color=GRID, lw=0.8); ax.set_axisbelow(True)
for s in ('top', 'right', 'left'): ax.spines[s].set_visible(False)
ax.spines['bottom'].set_color(MUTED); ax.tick_params(axis='y', length=0); ax.tick_params(axis='x', colors=MUTED)
ax.set_xlabel("Spearman's rho with county preventable hospital stays (95% CI)", color=INK)
ax.set_ylim(-0.7, len(rows) - 0.3)
from matplotlib.lines import Line2D
ax.legend(handles=[Line2D([], [], color=SCORE, marker='o', lw=2, label='"Patients need care here" score'),
                   Line2D([], [], color=HPSA, marker='o', lw=2, label='HPSA score (county, matching discipline)')],
          loc='lower left', bbox_to_anchor=(0, 1.0), ncol=1, frameon=False, borderaxespad=0.3)
fig.suptitle('Sorted by score rho minus HPSA rho (largest advantage at top)', x=0.02, ha='left', fontsize=9, color=MUTED)
fig.tight_layout()
os.makedirs(out, exist_ok=True)
for ext in ('png', 'svg'):
    fig.savefig(os.path.join(out, f'fig_b_score_vs_hpsa_rho.{ext}'), dpi=300 if ext == 'png' else None, facecolor='white')
print(len(rows), 'specialties')
