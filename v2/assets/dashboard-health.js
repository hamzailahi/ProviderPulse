// dashboard-health.js: part 4 of 8 of the market dashboard's own script (PLACES health measures, CMS county utilization, HPSA, county layer, charts).
// Moved verbatim out of index.html on 2026-12-15 (UX plan 3.5). These are plain scripts that share
// one global scope, loaded in order by index.html: a top-level statement here can use only what
// this part or an earlier one defines, so keep load-time code below the definitions it calls.
        // --- PLACES HEALTH METRICS ---
        async function fetchPLACESData(zips) {
            // The Health tab's summary (dashboard-v3.js) reads our own cdc_places
            // for the same ZIPs; this function keeps filling the full list below it.
            if (window.ppHealth) window.ppHealth.load(zips || []);
            if (!zips || zips.length === 0) {
                document.getElementById('placesMetrics').innerHTML = '<em style="color: var(--text-muted);">No ZIPs found for this county.</em>';
                return;
            }

            document.getElementById('placesMetrics').innerHTML = '<em style="color: var(--text-muted);">Loading health data...</em>';

            try {
                // 100 ZIPs per request with SoQL in(): one OR clause for a whole
                // state (1,381 ZIPs for TX) made a URL the browser refused
                // (ERR_FAILED, 2026-10-20 live audit). Failed groups are counted
                // and shown, never read as "no data".
                const ids = [...new Set(zips.map(z => String(z).padStart(5, '0')))];
                const groups = [];
                for (let i = 0; i < ids.length; i += 100) groups.push(ids.slice(i, i + 100));
                let rows = [], placesFailed = 0;
                const runGroup = async (g) => {
                    try {
                        const where = 'locationid in(' + g.map(z => `'${z}'`).join(',') + ')';
                        const response = await fetch(`https://data.cdc.gov/resource/qnzd-25i4.json?$where=${encodeURIComponent(where)}&$limit=50000`);
                        if (!response.ok) { placesFailed++; return; }
                        const part = await response.json();
                        if (Array.isArray(part)) rows = rows.concat(part); else placesFailed++;
                    } catch (e) { placesFailed++; }
                };
                for (let i = 0; i < groups.length; i += 4) await Promise.all(groups.slice(i, i + 4).map(runGroup));
                if (!rows.length && placesFailed) throw new Error('CDC PLACES did not answer for ' + placesFailed + ' of ' + groups.length + ' ZIP groups');

                if (!rows || rows.length === 0) {
                    document.getElementById('placesMetrics').innerHTML = '<em style="color: var(--text-muted);">No PLACES data found for these ZIPs.</em>';
                    return;
                }

                // Average values per measure across all ZIPs in county
                const totals = {}, counts = {}, meta = {};
                rows.forEach(row => {
                    if (!row.measure || row.data_value == null) return;
                    const v = parseFloat(row.data_value);
                    if (isNaN(v)) return;
                    const key = row.measure;
                    totals[key] = (totals[key] || 0) + v;
                    counts[key] = (counts[key] || 0) + 1;
                    if (!meta[key]) meta[key] = {
                        category: row.category || 'Other',
                        short: row.short_question_text || row.measure,
                        unit: row.data_value_unit || '%'
                    };
                });

                // Define category display order and colors
                const CATEGORY_ORDER = [
                    'Health Outcomes',
                    'Prevention',
                    'Health Risk Behaviors',
                    'Disability',
                    'Health Status',
                    'Health-Related Social Needs',
                    'Other'
                ];

                const CATEGORY_COLORS = {
                    'Health Outcomes':              '#f85149',
                    'Prevention':                   '#3fb950',
                    'Health Risk Behaviors':        '#f0883e',
                    'Disability':                   '#79c0ff',
                    'Health Status':                '#d2a8ff',
                    'Health-Related Social Needs':  '#ffa657',
                    'Other':                        '#8b949e'
                };

                // Group by category
                const byCategory = {};
                Object.keys(totals).forEach(key => {
                    const avg = (totals[key] / counts[key]);
                    const cat = meta[key].category;
                    if (!byCategory[cat]) byCategory[cat] = [];
                    byCategory[cat].push({
                        measure: key,
                        short: meta[key].short,
                        value: avg,
                        unit: meta[key].unit
                    });
                });

                // Sort each category by value descending
                Object.values(byCategory).forEach(arr => arr.sort((a, b) => b.value - a.value));

                // Color code value based on severity (higher = worse for most measures)
                function valueColor(v) {
                    if (v >= 40) return '#f85149';
                    if (v >= 25) return '#f0883e';
                    if (v >= 15) return '#e3b341';
                    return '#3fb950';
                }

                let html = `<div style="font-size:10px;color:var(--text-muted);margin-bottom:10px;">
                    ${zips.length} ZIP code${zips.length > 1 ? 's' : ''} · Averaged across county · % of adults unless noted
                </div>`;

                const orderedCats = [
                    ...CATEGORY_ORDER.filter(c => byCategory[c]),
                    ...Object.keys(byCategory).filter(c => !CATEGORY_ORDER.includes(c))
                ];

                orderedCats.forEach(category => {
                    const measures = byCategory[category];
                    const color = CATEGORY_COLORS[category] || '#8b949e';
                    html += `
                    <div style="margin-bottom:14px;">
                        <div style="font-size:11px;font-weight:600;color:${color};text-transform:uppercase;letter-spacing:0.05em;margin-bottom:6px;padding-bottom:4px;border-bottom:1px solid ${color}33;">
                            ${category} <span style="font-weight:400;font-size:10px;color:var(--text-muted);">(${measures.length})</span>
                        </div>
                        <table style="width:100%;border-collapse:collapse;font-size:11px;">`;

                    measures.forEach(m => {
                        const pct = m.value.toFixed(1);
                        const barW = Math.min(m.value, 100);
                        html += `
                            <tr style="border-bottom:1px solid var(--border);">
                                <td style="padding:5px 4px;color:var(--text-secondary);max-width:160px;">${m.short || m.measure}</td>
                                <td style="padding:5px 4px;width:80px;">
                                    <div style="background:var(--bg-elevated);border-radius:2px;height:6px;overflow:hidden;">
                                        <div style="width:${barW}%;height:100%;background:${valueColor(m.value)};border-radius:2px;"></div>
                                    </div>
                                </td>
                                <td style="padding:5px 4px;text-align:right;font-weight:600;color:${valueColor(m.value)};white-space:nowrap;">${pct}${m.unit === '%' ? '%' : ' ' + m.unit}</td>
                            </tr>`;
                    });

                    html += `</table></div>`;
                });

                html += `<div style="font-size:10px;color:var(--text-muted);margin-top:4px;">Source: CDC PLACES 2024 release (2022 BRFSS data)</div>`;
                // Cache for AI context
                window.placesDataCache = {};
                Object.keys(byCategory || {}).forEach(cat => {
                    (byCategory[cat] || []).forEach(m => {
                        window.placesDataCache[m.short || m.measure] = m.value;
                    });
                });

                document.getElementById('placesMetrics').innerHTML = (placesFailed ? `<div style="font-size:11px;color:var(--orange);margin-bottom:8px;">${placesFailed} of ${groups.length} ZIP groups did not load from CDC PLACES, so these averages leave some ZIPs out.</div>` : '') + html;

            } catch (err) {
                console.warn('PLACES fetch error:', err);
                document.getElementById('placesMetrics').innerHTML = `<em style="color: var(--orange);">Error loading PLACES data: ${err.message}</em>`;
            }
        }

        // --- CMS COUNTY UTILIZATION ---
        async function fetchCMSCountyData(fips, countyName) {
            if (window.ppHealth && fips) window.ppHealth.pickCounty(String(fips).padStart(5, '0'), countyName);
            const el = document.getElementById('cmsMetrics');
            el.innerHTML = '<em style="color:var(--text-muted);">Loading Medicare utilization data...</em>';

            if (!fips) {
                el.innerHTML = '<em style="color:var(--text-muted);">County FIPS code not available.</em>';
                return;
            }

            try {
                const res = await fetch(
                    `${SUPABASE_URL}/rest/v1/cms_county_utilization?fips=eq.${fips}&select=*`,
                    { headers: { 'apikey': SUPABASE_KEY, 'Accept': 'application/json' } }
                );
                const data = await res.json();
                if (!data || data.length === 0) {
                    el.innerHTML = '<em style="color:var(--text-muted);">No CMS data found for this county.</em>';
                    return;
                }
                const d = data[0];
                const fmt = v => v != null ? Number(v).toLocaleString() : 'N/A';
                const fmtR = (v, dec=1) => v != null ? Number(v).toFixed(dec) : 'N/A';

                // Cache for AI context
                window.cmsDataCache = {
                    county: d.county_name,
                    total_beneficiaries: d.total_beneficiaries,
                    er_visits: d.er_visits,
                    er_visits_per_1000: d.er_visits_per_1000,
                    ip_stays: d.ip_stays,
                    readmissions: d.readmissions,
                    readmission_rate: d.readmission_rate,
                    dialysis_users: d.dialysis_users,
                    snf_users: d.snf_users,
                    home_health_users: d.home_health_users,
                    hospice_users: d.hospice_users,
                    per_capita_payment: d.per_capita_payment
                };

                el.innerHTML = `
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;">
                    <div style="background:var(--bg-elevated);border:1px solid var(--border);border-radius:6px;padding:10px;">
                        <div style="font-size:18px;font-weight:600;color:#58a6ff;">${fmt(d.total_beneficiaries)}</div>
                        <div style="font-size:10px;color:var(--text-muted);margin-top:2px;">Medicare Beneficiaries</div>
                    </div>
                    <div style="background:var(--bg-elevated);border:1px solid var(--border);border-radius:6px;padding:10px;">
                        <div style="font-size:18px;font-weight:600;color:#f0883e;">$${fmtR(d.per_capita_payment, 0)}</div>
                        <div style="font-size:10px;color:var(--text-muted);margin-top:2px;">Per Capita Payment</div>
                    </div>
                </div>

                <div style="font-size:11px;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:8px;">Utilization</div>
                <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:12px;">
                    ${[
                        ['ER Visits', fmt(d.er_visits), `${fmtR(d.er_visits_per_1000)} per 1,000`],
                        ['Hospital Stays', fmt(d.ip_stays), `${fmtR(d.ip_stays_per_1000)} per 1,000`],
                        ['Readmissions', fmt(d.readmissions), `${fmtR(d.readmission_rate * 100)}% rate`],
                        ['Dialysis Users', fmt(d.dialysis_users), `${fmtR(d.dialysis_visits_per_1000)} visits/1,000`],
                        ['Home Health', fmt(d.home_health_users), ''],
                        ['Skilled Nursing', fmt(d.snf_users), ''],
                        ['Hospice', fmt(d.hospice_users), ''],
                    ].map(([label, val, sub]) => `
                        <tr style="border-bottom:1px solid var(--border);">
                            <td style="padding:6px 4px;color:var(--text-secondary);">${label}</td>
                            <td style="padding:6px 4px;text-align:right;font-weight:500;">${val}</td>
                            <td style="padding:6px 4px;text-align:right;color:var(--text-muted);font-size:10px;">${sub}</td>
                        </tr>`).join('')}
                </table>

                <div style="font-size:10px;color:var(--text-muted);margin-top:8px;">Source: CMS Medicare Geographic Variation 2024 · Medicare FFS beneficiaries only</div>`;

            } catch(e) {
                el.innerHTML = `<em style="color:var(--orange);">Error loading CMS data: ${e.message}</em>`;
            }
        }

        const STATE_NAMES = {
            'AL':'Alabama','AK':'Alaska','AZ':'Arizona','AR':'Arkansas','CA':'California',
            'CO':'Colorado','CT':'Connecticut','DE':'Delaware','DC':'District of Columbia',
            'FL':'Florida','GA':'Georgia','HI':'Hawaii','ID':'Idaho','IL':'Illinois',
            'IN':'Indiana','IA':'Iowa','KS':'Kansas','KY':'Kentucky','LA':'Louisiana',
            'ME':'Maine','MD':'Maryland','MA':'Massachusetts','MI':'Michigan','MN':'Minnesota',
            'MS':'Mississippi','MO':'Missouri','MT':'Montana','NE':'Nebraska','NV':'Nevada',
            'NH':'New Hampshire','NJ':'New Jersey','NM':'New Mexico','NY':'New York',
            'NC':'North Carolina','ND':'North Dakota','OH':'Ohio','OK':'Oklahoma','OR':'Oregon',
            'PA':'Pennsylvania','RI':'Rhode Island','SC':'South Carolina','SD':'South Dakota',
            'TN':'Tennessee','TX':'Texas','UT':'Utah','VT':'Vermont','VA':'Virginia',
            'WA':'Washington','WV':'West Virginia','WI':'Wisconsin','WY':'Wyoming','PR':'Puerto Rico'
        };

        // --- HPSA SHORTAGE AREA DATA ---
        async function fetchHPSAData(countyName, stateName) {
            const el = document.getElementById('hpsaMetrics');
            if (!el) return;
            el.innerHTML = '<em style="color:var(--text-muted);font-size:11px;">Loading shortage area data...</em>';

            try {
                const county = countyName.replace(/ County.*$/, '').trim();
                const fullState = STATE_NAMES[stateName] || stateName;
                const res = await fetch(
                    `${SUPABASE_URL}/rest/v1/hpsa_designations?county=eq.${encodeURIComponent(county)}&state=eq.${encodeURIComponent(fullState)}&select=*`,
                    { headers: { 'apikey': SUPABASE_KEY, 'Accept': 'application/json' } }
                );
                const data = await res.json();

                if (!data || data.length === 0) {
                    el.innerHTML = '<em style="color:var(--text-muted);font-size:11px;">No HPSA designations found for this county.</em>';
                    return;
                }

                // Group by discipline
                const byDisc = {};
                data.forEach(row => {
                    const d = row.discipline || 'Other';
                    if (!byDisc[d]) byDisc[d] = [];
                    byDisc[d].push(row);
                });

                const DISC_COLORS = {
                    'Primary Care': '#3fb950',
                    'Mental Health': '#d2a8ff',
                    'Dental Health': '#79c0ff'
                };


                // Medicare bonus badge — Primary Care Geographic HPSA = 10% Medicare bonus
                const hasMedicareBonus = data.some(r =>
                    r.discipline === 'Primary Care' && r.hpsa_type === 'Geographic Area'
                );

                let html = '';

                if (hasMedicareBonus) {
                    html += `<div style="background:rgba(63,185,80,0.1);border:1px solid #3fb950;border-radius:6px;padding:8px 10px;margin-bottom:12px;font-size:11px;">
                        <span style="color:#15803D;font-weight:600;">Medicare bonus payment area</span><br>
                        <span style="color:var(--text-muted);font-size:10px;">Providers in this area qualify for a 10% Medicare bonus payment on outpatient services</span>
                    </div>`;
                }

                Object.keys(byDisc).sort().forEach(disc => {
                    const rows = byDisc[disc];
                    const color = DISC_COLORS[disc] || '#8b949e';
                    const avgScore = rows.reduce((s, r) => s + (r.hpsa_score || 0), 0) / rows.length;
                    const maxScore = Math.max(...rows.map(r => r.hpsa_score || 0));
                    const geoDesig = rows.filter(r => r.hpsa_type === 'Geographic Area');
                    const popDesig = rows.filter(r => r.hpsa_type === 'Population Group');
                    const facDesig = rows.filter(r => r.hpsa_type === 'Facility');

                    html += `
                    <div style="margin-bottom:14px;border:1px solid ${color}44;border-radius:6px;overflow:hidden;">
                        <div style="background:${color}18;padding:8px 10px;border-bottom:1px solid ${color}33;display:flex;justify-content:space-between;align-items:center;">
                            <span style="font-size:12px;font-weight:600;color:${color};">${disc}</span>
                            <span style="font-size:10px;color:var(--text-muted);">${rows.length} designation${rows.length > 1 ? 's' : ''}</span>
                        </div>
                        <div style="padding:8px 10px;">
                            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:8px;">
                                <div style="text-align:center;">
                                    <div style="font-size:16px;font-weight:700;color:${color};">${maxScore.toFixed(0)}</div>
                                    <div style="font-size:9px;color:var(--text-muted);">Max Score</div>
                                </div>
                                <div style="text-align:center;">
                                    <div style="font-size:16px;font-weight:700;color:${color};">${avgScore.toFixed(1)}</div>
                                    <div style="font-size:9px;color:var(--text-muted);">Avg Score</div>
                                </div>
                                <div style="text-align:center;">
                                    <div style="font-size:14px;font-weight:700;color:${color};">${rows.some(r => (r.rural_status || '').includes('Rural')) ? 'Rural' : 'Not rural'}</div>
                                    <div style="font-size:11px;color:var(--text-muted);">${escHtml(rows[0]?.rural_status || 'Status not given')}</div>
                                </div>
                            </div>
                            <div style="font-size:10px;color:var(--text-muted);line-height:1.8;">
                                ${geoDesig.length > 0 ? `<span style="color:${color};">●</span> ${geoDesig.length} Geographic Area designation${geoDesig.length > 1 ? 's' : ''}<br>` : ''}
                                ${popDesig.length > 0 ? `<span style="color:${color};">●</span> ${popDesig.length} Population Group designation${popDesig.length > 1 ? 's' : ''}<br>` : ''}
                                ${facDesig.length > 0 ? `<span style="color:${color};">●</span> ${facDesig.length} Facility designation${facDesig.length > 1 ? 's' : ''}<br>` : ''}
                                ${rows[0]?.designation_population ? `<span style="color:var(--text-secondary);">${Math.round(rows[0].designation_population).toLocaleString()} designated population</span>` : ''}
                            </div>
                        </div>
                    </div>`;
                });

                html += `<div style="font-size:10px;color:var(--text-muted);margin-top:4px;">
                    Source: HRSA Health Workforce Shortage Areas · As of ${data[0]?.created_at?.split('T')[0] || '2025'} ·
                    HPSA Score: 0-25 (higher = greater need) ·
                    <a href="https://data.hrsa.gov/tools/shortage-area/hpsa-find" target="_blank" style="color:var(--accent);">data.hrsa.gov</a>
                </div>`;

                el.innerHTML = html;


            } catch(e) {
                el.innerHTML = `<em style="color:var(--orange);font-size:11px;">Error loading HPSA data: ${e.message}</em>`;
            }
        }
        function attachCountyHover(feature, layer) {
            const label = feature.properties._countyLabel || feature.properties.NAME || 'County';
            layer.bindTooltip(label, { sticky: true, opacity: 0.85, className: '' });

            layer.on('mouseover', function() {
                if (lockedCountyLayer !== layer) {
                    layer.setStyle({ color: '#f0883e', weight: 2, fillOpacity: 0.12, fillColor: '#f0883e' });
                }
            });
            layer.on('mouseout', function() {
                if (lockedCountyLayer !== layer) {
                    countyGeoJSONLayer.resetStyle(layer);
                }
            });
            layer.on('click', function(e) {
                L.DomEvent.stopPropagation(e);
                if (lockedCountyLayer === layer) {
                    countyGeoJSONLayer.resetStyle(layer);
                    lockedCounty = null; lockedCountyLayer = null;
                    document.getElementById('searchInput').value = '';
                    renderMap();
                    return;
                }
                if (lockedCountyLayer) countyGeoJSONLayer.resetStyle(lockedCountyLayer);
                lockedCounty = label; lockedCountyLayer = layer;
                layer.setStyle({ color: '#f0883e', weight: 2.5, fillOpacity: 0.18, fillColor: '#f0883e' });

                // Only fetch PLACES data — do NOT filter clinics by county
                // Pan to county
                fitMap(layer.getBounds(), { maxZoom: 19 });

                // Fetch PLACES data + CMS county utilization data
                const countyBounds = layer.getBounds();
                const zipsInCounty = new Set();
                if (zipGeoJSONLayer) {
                    zipGeoJSONLayer.eachLayer(zipLayer => {
                        if (countyBounds.intersects(zipLayer.getBounds())) {
                            const zip = zipLayer.feature.properties.ZCTA5CE10;
                            if (zip) zipsInCounty.add(String(zip).padStart(5, '0'));
                        }
                    });
                }
                const fips = feature.properties._fips || feature.properties.GEOID || feature.properties.FIPS || '';
                panelNarrowed = 'county';
                fetchPLACESData(Array.from(zipsInCounty));
                fetchCMSCountyData(fips, label);
                // Extract county and state from label e.g. "Shelby, TN"
                const labelParts = label.split(',').map(s => s.trim());
                const countyForHPSA = labelParts[0];
                const stateForHPSA = labelParts[1] || '';
                fetchHPSAData(countyForHPSA, stateForHPSA);
                if (window.ppCountyLoaded) window.ppCountyLoaded(label);   // the details open under Area facts
                fetchProceduresData(Array.from(zipsInCounty));
            });
        }

        // --- COUNTY TOGGLE ---
        document.getElementById('toggleCountiesBtn').addEventListener('change', function() {
            showCounties = this.checked;
            document.getElementById('county-note-line').textContent = 'With county lines on, click a county for its shortage score and Medicare use.';
            if (countyGeoJSONLayer) {
                // Loaded only when asked for: the file covers every county in the country.
                if (showCounties) { map.addLayer(countyGeoJSONLayer); activeStatesInCSV.forEach(loadCountyState); }
                else map.removeLayer(countyGeoJSONLayer);
            }
        });

        document.getElementById('closePanelBtn').onclick = function() {
            if (lockedLayer) zipGeoJSONLayer.resetStyle(lockedLayer);
            lockedZip = null; lockedLayer = null; 
            updateDemographics();
        };

        // --- UNIVERSAL CHART DRAWING LOGIC ---
        // A count as people read it: full digits up to a million, then 1.2M.
        function fmtCount(n) {
            if (n == null || !isFinite(n)) return '--';
            n = Math.round(n);
            return Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n.toLocaleString();
        }
        // Chart tooltips: the count, then its share of the bar or of a total.
        function countTip(totalOf) {
            return c => {
                const v = Number(c.raw) || 0;
                const tot = totalOf ? totalOf(c) : c.chart.data.datasets.reduce((a, d) => a + (Number(d.data[c.dataIndex]) || 0), 0);
                return c.dataset.label + ': ' + Math.round(v).toLocaleString() + (tot ? ' (' + (v / tot * 100).toFixed(1) + '%)' : '');
            };
        }
        const countTicks = v => Math.abs(v) >= 1e6 ? (v / 1e6) + 'M' : Math.abs(v) >= 1e3 ? (v / 1e3) + 'k' : v;

        function renderDashboard(r) {
            if (!r || Object.keys(r).length === 0 || (r['Total Population'] || 0) === 0) {
                document.getElementById('kpi-pop').textContent = '--'; 
                document.getElementById('kpi-rate').textContent = '--'; 
                document.getElementById('kpi-uninsured').textContent = '--';
                document.getElementById('kpi-hh').textContent = '--';
                document.getElementById('kpi-rate-sub').textContent = '';
                document.getElementById('kpi-uninsured-sub').textContent = '';
                if(dashCharts.age) dashCharts.age.destroy(); 
                if(dashCharts.inc) dashCharts.inc.destroy(); 
                if(dashCharts.race) dashCharts.race.destroy();
                renderAcsDetail();   // the Census rows do not depend on demographics_raw
                // A clicked ZIP with no population still gets its own answer, which says so.
                if (lockedZip) renderVerdict(String(lockedZip).padStart(5, '0'));
                return;
            }

            const getV = (key) => safeParseNum(r[key]);
            document.getElementById('legacy-charts').hidden = false;   // hidden for a ZIP with no population
            const totalPop = Math.max(getV('Total Population'), 1);
            const totalInsured = getV('Insured Population');
            // The insured share is of the people the insurance question covers, not of everyone.
            const insuredBase = Math.max(getV(r[Population.INSURED_BASE] == null ? 'Total Population' : Population.INSURED_BASE), 1);
            const uninsuredPop = Math.max(insuredBase - totalInsured, 0);
            const insuredRate = ((totalInsured / insuredBase) * 100).toFixed(1);
            const totalHH = getV('Total: HH Income Pop');

            // Numbers first, the share small underneath (the user's call, 2026-10-20).
            document.getElementById('kpi-pop').textContent = fmtCount(totalPop);
            document.getElementById('kpi-rate').textContent = fmtCount(totalInsured);
            document.getElementById('kpi-rate-sub').textContent = insuredRate + '% of residents';
            document.getElementById('kpi-uninsured').textContent = fmtCount(uninsuredPop);
            document.getElementById('kpi-uninsured-sub').textContent = (100 - insuredRate).toFixed(1) + '% of residents';
            document.getElementById('kpi-hh').textContent = fmtCount(totalHH);

            dashCharts = drawDashboardCharts(r, 'ageChart', 'incomeChart', 'raceChart', dashCharts);
            renderAcsDetail();

            // Lead with the verdict for whichever ZIP this panel is showing
            var vz = (lockedZip || (r['ZIP Code'] || r['zip'] || '')).toString().padStart(5, '0');
            renderVerdict(vz);
        }

