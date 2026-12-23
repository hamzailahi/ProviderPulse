// dashboard-zips.js: part 3 of 8 of the market dashboard's own script (ZIP hover and click, neighbouring ZIPs).
// Moved verbatim out of index.html on 2026-12-15 (UX plan 3.5). These are plain scripts that share
// one global scope, loaded in order by index.html: a top-level statement here can use only what
// this part or an earlier one defines, so keep load-time code below the definitions it calls.
        // --- ZIP HOVER & CLICK LOGIC ---
        // Simple logic: click ZIP = isolate demographics. Show Neighbors button loads adjacent ZIPs.
        let neighborZipSet = new Set(); // Currently loaded neighbor ZIPs
        let neighborSeedZip = null; // The ZIP that neighbors were loaded around
        // A city or multi-ZIP search selects no ZIP, so rings grow from every
        // searched ZIP instead (2026-11-04; before, "Add neighbors" did nothing
        // after a city search and the live audit's ring steps timed out).
        let ringBaseZips = null;
        const RING_BASE_MAX = 150;

        function showNeighborButtons(show) {
            const nb = document.getElementById('neighborsBtn');
            nb.textContent = neighborZipSet.size ? '+ Add next ring' : '+ Add Neighbors';
            nb.style.display = show ? 'inline-block' : 'none';
            document.getElementById('clearZipsBtn').style.display = show ? 'none' : 'none';
        }

        function clearNeighbors() {
            neighborZipSet.clear();
            neighborSeedZip = null;
            ringBaseZips = null;
            lockedZip = null; lockedLayer = null;
            // Back to the searched ZIPs, in the Health and Procedures tabs too.
            areaPanelZips = [...zipsWithClinics].map(z => String(z).padStart(5, '0')); panelNarrowed = 'rings';
            if (zipGeoJSONLayer) zipGeoJSONLayer.eachLayer(l => zipGeoJSONLayer.resetStyle(l));
            showNeighborButtons(false);
            document.getElementById('clearZipsBtn').style.display = 'none';
            updateDemographics();
        }

        function attachZipHover(feature, layer) {
            const zip = feature.properties.ZCTA5CE10;
            layer.on('click', function() {
                // If clicking the already-locked ZIP, unlock back to whichever aggregate is active
                if (lockedZip === zip) {
                    lockedZip = null; lockedLayer = null;
                    zipGeoJSONLayer.resetStyle(layer);
                    showNeighborButtons(false);
                    document.getElementById('clearZipsBtn').style.display = neighborZipSet.size > 0 ? 'inline-block' : 'none';
                    updateDemographics();
                    return;
                }

                // Reset previous locked layer
                if (lockedLayer) zipGeoJSONLayer.resetStyle(lockedLayer);

                lockedZip = zip;
                lockedLayer = layer;
                layer.setStyle({ weight: 3, color: '#58a6ff', fillOpacity: 0.4, fillColor: '#58a6ff' });

                // Show neighbors button
                showNeighborButtons(true);
                updateDemographics();
            });

            layer.on('mouseover', function() {
                if (lockedZip !== zip && !neighborZipSet.has(zip)) {
                    layer.setStyle({ weight: 2, color: '#58a6ff', fillOpacity: 0.2, fillColor: '#58a6ff' });
                }
            });

            layer.on('mouseout', function() {
                if (lockedZip !== zip && !neighborZipSet.has(zip)) {
                    zipGeoJSONLayer.resetStyle(layer);
                }
            });
        }

        const STATE_NEIGHBORS = {
            'AL':['FL','GA','MS','TN'],'AK':[],'AZ':['CA','CO','NM','NV','UT'],
            'AR':['LA','MO','MS','OK','TN','TX'],'CA':['AZ','NV','OR'],
            'CO':['AZ','KS','NE','NM','OK','UT','WY'],'CT':['MA','NY','RI'],
            'DE':['MD','NJ','PA'],'DC':['MD','VA'],'FL':['AL','GA'],
            'GA':['AL','FL','NC','SC','TN'],'HI':[],'ID':['MT','NV','OR','UT','WA','WY'],
            'IL':['IN','IA','KY','MO','WI'],'IN':['IL','KY','MI','OH'],
            'IA':['IL','MN','MO','NE','SD','WI'],'KS':['CO','MO','NE','OK'],
            'KY':['IL','IN','MO','OH','TN','VA','WV'],'LA':['AR','MS','TX'],
            'ME':['NH'],'MD':['DC','DE','PA','VA','WV'],'MA':['CT','NH','NY','RI','VT'],
            'MI':['IN','OH','WI'],'MN':['IA','ND','SD','WI'],'MS':['AL','AR','LA','TN'],
            'MO':['AR','IL','IA','KS','KY','NE','OK','TN'],'MT':['ID','ND','SD','WY'],
            'NE':['CO','IA','KS','MO','SD','WY'],'NV':['AZ','CA','ID','OR','UT'],
            'NH':['MA','ME','VT'],'NJ':['DE','NY','PA'],'NM':['AZ','CO','OK','TX','UT'],
            'NY':['CT','MA','NJ','PA','VT'],'NC':['GA','SC','TN','VA'],
            'ND':['MN','MT','SD'],'OH':['IN','KY','MI','PA','WV'],
            'OK':['AR','CO','KS','MO','NM','TX'],'OR':['CA','ID','NV','WA'],
            'PA':['DE','MD','NJ','NY','OH','WV'],'RI':['CT','MA'],
            'SC':['GA','NC'],'SD':['IA','MN','MT','ND','NE','WY'],
            'TN':['AL','AR','GA','KY','MS','MO','NC','VA'],
            'TX':['AR','LA','NM','OK'],'UT':['AZ','CO','ID','NV','NM','WY'],
            'VT':['MA','NH','NY'],'VA':['DC','KY','MD','NC','TN','WV'],
            'WA':['ID','OR'],'WV':['KY','MD','OH','PA','VA'],
            'WI':['IA','IL','MI','MN'],'WY':['CO','ID','MT','NE','SD','UT'],
            'PR':[]
        };

        // ZIPs that share a border with a set of source ZIP layers. Bounding
        // boxes are not enough: a large or oddly shaped ZIP's box covers ZIPs
        // that never touch it. Two ZCTAs touch when a vertex of one lies within
        // TOUCH_DEG of an edge of the other (the boundary files are simplified,
        // so shared edges don't always share exact vertices). Checked in both
        // directions, with a grid index so large ZIPs stay fast.
        const TOUCH_DEG = 0.0008;   // ~80 m
        function layerRings(layer) {
            const g = layer.feature && layer.feature.geometry;
            if (!g) return [];
            const polys = g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : [];
            const rings = [];
            polys.forEach(poly => poly.forEach(ring => rings.push(ring)));
            return rings;
        }
        function segmentIndex(rings) {
            const cell = 0.01, idx = new Map();
            rings.forEach(ring => {
                for (let i = 1; i < ring.length; i++) {
                    const a = ring[i - 1], b = ring[i];
                    const x0 = Math.floor((Math.min(a[0], b[0]) - TOUCH_DEG) / cell), x1 = Math.floor((Math.max(a[0], b[0]) + TOUCH_DEG) / cell);
                    const y0 = Math.floor((Math.min(a[1], b[1]) - TOUCH_DEG) / cell), y1 = Math.floor((Math.max(a[1], b[1]) + TOUCH_DEG) / cell);
                    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
                        const k = x + ':' + y;
                        if (!idx.has(k)) idx.set(k, []);
                        idx.get(k).push([a, b]);
                    }
                }
            });
            return { cell, idx };
        }
        function nearIndex(p, si) {
            const segs = si.idx.get(Math.floor(p[0] / si.cell) + ':' + Math.floor(p[1] / si.cell));
            if (!segs) return false;
            for (const [a, b] of segs) {
                const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy;
                const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
                const ex = a[0] + t * dx - p[0], ey = a[1] + t * dy - p[1];
                if (ex * ex + ey * ey <= TOUCH_DEG * TOUCH_DEG) return true;
            }
            return false;
        }
        function touchingZips(sourceZips) {
            const srcRings = [], exclude = new Set(sourceZips);
            let box = null;
            zipGeoJSONLayer.eachLayer(l => {
                const z = String(l.feature.properties.ZCTA5CE10).padStart(5, '0');
                if (!exclude.has(z)) return;
                layerRings(l).forEach(r => srcRings.push(r));
                box = box ? box.extend(l.getBounds()) : L.latLngBounds(l.getBounds().getSouthWest(), l.getBounds().getNorthEast());
            });
            if (!box) return null;
            const srcIdx = segmentIndex(srcRings), padded = box.pad(0.02), found = [];
            zipGeoJSONLayer.eachLayer(l => {
                const z = String(l.feature.properties.ZCTA5CE10).padStart(5, '0');
                if (exclude.has(z) || !padded.intersects(l.getBounds())) return;
                const rings = layerRings(l);
                let hit = rings.some(r => r.some(p => nearIndex(p, srcIdx)));
                if (!hit) {
                    const own = segmentIndex(rings);
                    hit = srcRings.some(r => r.some(p => nearIndex(p, own)));
                }
                if (hit) found.push({ zip: z, layer: l });
            });
            return found;
        }

        let neighborLoadInFlight = false;
        async function loadNeighboringZips() {
            // One run at a time: a double click used to start a second run that
            // found every ZIP already loaded and reported "No neighboring ZIPs".
            if (neighborLoadInFlight) return;
            let seedZip = lockedZip || neighborSeedZip;
            if (!seedZip) {
                // No selected ZIP: grow from the whole searched area.
                const base = [...zipsWithClinics].map(z => String(z).padStart(5, '0')).filter(z => !strayAreaZips.has(z));
                if (!base.length || base.length > RING_BASE_MAX) {
                    document.getElementById('dbStatus').textContent = base.length ? 'This area is too large to add rings to. Click a ZIP to grow from it.' : 'Search an area or click a ZIP first.';
                    return;
                }
                const withShape = new Set();
                if (zipGeoJSONLayer) zipGeoJSONLayer.eachLayer(l => withShape.add(String(l.feature.properties.ZCTA5CE10).padStart(5, '0')));
                seedZip = base.find(z => withShape.has(z));
                if (!seedZip) { document.getElementById('dbStatus').textContent = 'ZIP boundaries are still loading. Try again in a moment.'; return; }
                ringBaseZips = new Set(base.filter(z => withShape.has(z)));
            }
            neighborLoadInFlight = true;
            document.getElementById('neighborsBtn').style.display = 'none';
            try { await addNeighborRing(seedZip); }
            finally { neighborLoadInFlight = false; }
        }

        async function addNeighborRing(seedZip) {
            const seedPadded = String(seedZip).padStart(5, '0');
            const statusEl = document.getElementById('dbStatus');
            // The first ring grows from the clicked ZIP. Clicking again while
            // that ZIP is inside the loaded area grows the whole area by one
            // more ring. A clicked ZIP outside the area starts from itself.
            if (!neighborSeedZip) neighborSeedZip = seedPadded;
            const area = new Set([String(neighborSeedZip).padStart(5, '0'), ...neighborZipSet, ...(ringBaseZips || [])]);
            const sources = area.has(seedPadded) ? [...area] : [seedPadded];
            if (!area.has(seedPadded)) neighborZipSet.add(seedPadded);

            let seedBounds = null;
            let seedState = null;
            zipGeoJSONLayer.eachLayer(l => {
                const z = String(l.feature.properties.ZCTA5CE10).padStart(5, '0');
                if (z === seedPadded) seedBounds = l.getBounds();
            });

            if (!seedBounds) {
                statusEl.textContent = 'ZIP boundary not visible';
                document.getElementById('neighborsBtn').style.display = 'inline-block';
                return;
            }

            // Detect seed state from Supabase
            statusEl.textContent = 'Detecting state and loading neighboring boundaries...';
            try {
                const stateRes = await fetch(
                    `${SUPABASE_URL}/rest/v1/clinics?zip=eq.${seedPadded}&select=state&limit=1`,
                    { headers: { 'apikey': SUPABASE_KEY, 'Accept': 'application/json' } }
                );
                const stateData = stateRes.ok ? await stateRes.json() : [];
                if (stateData.length > 0) seedState = stateData[0].state;
            } catch(e) {}

            // Load neighboring state boundaries and properly await them
            if (seedState && STATE_NEIGHBORS[seedState]) {
                const neighborStates = STATE_NEIGHBORS[seedState];
                const loadPromises = neighborStates
                    .filter(st => !loadedStates.has(st))
                    .map(st => loadState(st));
                if (loadPromises.length > 0) {
                    statusEl.textContent = `Loading boundaries for neighboring states...`;
                    await Promise.all(loadPromises);
                }
            }

            statusEl.textContent = 'Finding neighboring ZIPs...';

            const foundNeighbors = touchingZips(sources) || [];
            if (foundNeighbors.length === 0) {
                // Not an error when an area is already loaded: say what's true.
                statusEl.textContent = neighborZipSet.size
                    ? 'ℹ️ Every ZIP bordering this area is already loaded'
                    : 'No bordering ZIP boundaries found for ' + seedPadded;
                if (neighborZipSet.size) document.getElementById('clearZipsBtn').style.display = 'inline-block';
                return;
            }

            // Highlight neighbor ZIP boundaries
            foundNeighbors.forEach(n => {
                n.layer.setStyle({ weight: 2, color: '#3fb950', fillOpacity: 0.2, fillColor: '#3fb950' });
                neighborZipSet.add(n.zip);
            });

            const neighborZipList = foundNeighbors.map(n => n.zip);
            statusEl.textContent = `Loading providers for ${neighborZipList.length} neighboring ZIPs...`;

            // Remember the filter as it was before new taxonomies arrive.
            const taxBefore = new Set(taxonomies);
            const filterWasAll = selectedTaxonomies.size === 0 || [...taxBefore].every(t => selectedTaxonomies.has(t));

            try {
                // Try both padded and stripped ZIP formats
                const zipVariants = [...new Set(neighborZipList.flatMap(z => [z, String(parseInt(z, 10))]))];
                const clinicData = await fetchProviderRows(() => `zip=in.(${zipVariants.join(',')})`);
                setLoadWarning(loadWarningFor(clinicData));

                // Fetch demographics for neighbor ZIPs
                const demRes = await fetch(
                    `${SUPABASE_URL}/rest/v1/demographics_raw?zip=in.(${zipVariants.join(',')})&select=*`,
                    { headers: { 'apikey': SUPABASE_KEY, 'Accept': 'application/json' } }
                );
                const demData = demRes.ok ? await demRes.json() : [];

                // Add demographics to zipDemographics
                demData.forEach(d => {
                    const z = String(d.zip).padStart(5, '0');
                    zipDemographics[z] = d;
                    zipDemographics[d.zip] = d;
                });

                // Add clinics to groupedData
                clinicData.forEach(c => {
                    if (!c.latitude || !c.longitude) return;
                    const key = c.address || `${c.latitude},${c.longitude}`;
                    if (!groupedData[key]) {
                        groupedData[key] = { lat: parseFloat(c.latitude), lng: parseFloat(c.longitude), practices: [] };
                    }
                    const exists = groupedData[key].practices.some(p => p['NPI'] === c.npi);
                    if (!exists) {
                        groupedData[key].practices.push({
                            'NPI': c.npi, 'Name': c.name,
                            'Primary Practice Address': c.address,
                            'Primary Taxonomy': c.primary_taxonomy,
                            'Taxonomy Code': c.taxonomy_code || '',
                            'ZIP Code': c.zip, 'State': c.state,
                            'Latitude': c.latitude, 'Longitude': c.longitude,
                            '_src': c._src
                        });
                    }
                    // Add taxonomy to color map if not already present
                    if (c.primary_taxonomy && !taxonomyColors[c.primary_taxonomy]) {
                        taxonomies.add(c.primary_taxonomy);
                    }
                });

                // Rebuild taxonomy colors to include any new taxonomies from neighbors
                const taxArray = Array.from(taxonomies).sort();
                colorTaxonomyNames();   // dropdown dots: the NUCC grouping colour of the listings carrying each name

                // Keep the user's filter. This used to reset to every taxonomy,
                // so a filtered map showed everything once neighbors loaded.
                // Unfiltered stays unfiltered (new taxonomies included). A
                // filtered map keeps its selection, and a taxonomy seen for the
                // first time joins it only if it matches the chosen specialty.
                if (filterWasAll) {
                    selectedTaxonomies = new Set(taxArray);
                } else {
                    const terms = activeSpecialtyTerms();
                    const next = new Set([...selectedTaxonomies].filter(t => t !== '\u0000no-match'));
                    // With the specialty picker, a new name joins when a listing carrying it has one of the specialty's codes.
                    const byCode = specialtyCodeSet ? namesWithCodes(specialtyCodeSet) : null;
                    taxArray.forEach(t => { if (!taxBefore.has(t) && (byCode ? byCode.has(t) : terms.length && taxonomyMatchesAny(t, terms))) next.add(t); });
                    selectedTaxonomies = next.size ? next : new Set(['\u0000no-match']);
                }
                // New taxonomies need checkboxes too, ticked to match the filter.
                buildTaxDropdown(taxArray);
                const boxes = document.querySelectorAll('.tax-chk');
                boxes.forEach(chk => { chk.checked = selectedTaxonomies.has(chk.value); });
                document.getElementById('chk-all').checked = [...boxes].every(chk => chk.checked);
                updateDropdownLabel();
                updateLegend();

                // Show aggregate demographics for the whole loaded area
                const allZips = [...new Set([String(neighborSeedZip).padStart(5, '0'), ...(ringBaseZips || []), ...neighborZipSet])];
                let agg = {};
                allZips.forEach(z => {
                    const row = zipDemographics[z] || zipDemographics[String(parseInt(z, 10))];
                    if (row) {
                        for (let key in row) {
                            if (key.includes('Total') || key.includes('Insured')) {
                                agg[key] = (agg[key] || 0) + safeParseNum(row[key]);
                            }
                        }
                    }
                });

                document.getElementById('dashboard-title').textContent = `${allZips.length} ZIP CODES`;
                document.getElementById('dashboard-context').innerHTML = `
                    <span style="color:var(--accent);font-weight:600;font-size:12px;">${ringBaseZips ? ringBaseZips.size + ' searched ZIPs' : neighborSeedZip} + ${neighborZipSet.size} neighbors</span>
                    <button onclick="clearNeighbors()" style="margin-left:8px;padding:3px 8px;font-size:11px;background:var(--bg-elevated);border:1px solid #da3633;color:#f85149;border-radius:4px;cursor:pointer;font-family:'DM Sans',sans-serif;">✕ Clear</button>
                    <br/><span style="font-size:10px;color:var(--text-muted);">Click any ZIP to see its individual demographics</span>`;
                document.getElementById('closePanelBtn').style.display = 'none';
                renderDashboard(agg);
                renderMap();

                // Auto-load procedures and PLACES for all loaded ZIPs
                const allNeighborZips = allZips;
                areaPanelZips = allZips;
                fetchProceduresData(allNeighborZips);
                fetchPLACESData(allNeighborZips);

                statusEl.textContent = `Added ${neighborZipList.length} bordering ZIP${neighborZipList.length === 1 ? '' : 's'} (${clinicData.length} listings). Area: ${allZips.length} ZIPs`;
                document.getElementById('clearZipsBtn').style.display = 'inline-block';
                const nb = document.getElementById('neighborsBtn');
                nb.textContent = '+ Add next ring';
                nb.style.display = 'inline-block';

            } catch(e) {
                statusEl.textContent = `${e.message}`;
                document.getElementById('neighborsBtn').style.display = 'inline-block';
            }
        }

        // The specialty chosen in the filter rail, or the taxonomy terms from a
        // #tax= deep link, as match terms. Empty when neither is set.
        function activeSpecialtyTerms() {
            const sel = document.getElementById('specialty-select');
            if (sel && sel.value && typeof SPECIALTIES !== 'undefined') {
                const spec = SPECIALTIES.find(s => s[0] === sel.value);
                if (spec) return spec[1].split(',').map(t => t.trim()).filter(Boolean);
            }
            const m = String(location.hash).match(/[#&]tax=([^&]*)/);
            return m ? decodeURIComponent(m[1]).split(',').map(t => t.trim()).filter(Boolean) : [];
        }
        // The shared word-boundary rule (see CLAUDE.md, taxonomy section).
        function taxonomyMatchesAny(stored, terms) {
            const norm = v => String(v || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
            const nt = ' ' + norm(stored);
            return terms.some(t => nt.includes(' ' + norm(t)));
        }

