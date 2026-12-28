// dashboard-map.js: part 2 of 8 of the market dashboard's own script (filters, radius tools, claimed listings, map render and NUCC groupings, routing).
// Moved verbatim out of index.html on 2026-12-15 (UX plan 3.5). These are plain scripts that share
// one global scope, loaded in order by index.html: a top-level statement here can use only what
// this part or an earlier one defines, so keep load-time code below the definitions it calls.
        // --- Filters & Dropdowns ---
        document.getElementById('searchInput').addEventListener('input', debounce(renderMap, 300));
        
        function buildTaxDropdown(taxArray) {
            const container = document.getElementById('tax-options-container'); container.innerHTML = '';
            taxArray.forEach(t => {
                const label = document.createElement('label'); label.className = 'tax-option';
                const dot = `<span style="width:10px;height:10px;border-radius:50%;background:${taxonomyColors[t]};display:inline-block;flex-shrink:0;"></span>`;
                label.innerHTML = `<input type="checkbox" class="tax-chk" value="${escHtml(t)}" checked /> ${dot} <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${escHtml(t)}">${escHtml(t)}</span>`;
                container.appendChild(label);
            });
            document.getElementById('chk-all').checked = true;
            updateDropdownLabel();      // the last search's "29 of 401 selected" is not this one's
        }

        document.getElementById('taxSearchInput').addEventListener('input', function(e) {
            const term = e.target.value.toLowerCase();
            document.querySelectorAll('#tax-options-container .tax-option').forEach(label => {
                label.style.display = label.textContent.toLowerCase().includes(term) ? 'flex' : 'none';
            });
        });

        // The box sits in the search form: Enter narrows the list, it does not search again.
        document.getElementById('taxSearchInput').addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
        document.getElementById('tax-dropdown-btn').addEventListener('click', e => { e.stopPropagation(); document.getElementById('tax-dropdown-list').classList.toggle('open'); });
        document.getElementById('tax-dropdown-list').addEventListener('click', e => e.stopPropagation());
        document.addEventListener('click', () => document.getElementById('tax-dropdown-list').classList.remove('open'));

        document.getElementById('chk-all').addEventListener('change', function() {
            const checked = this.checked; 
            document.querySelectorAll('#tax-options-container .tax-option').forEach(label => {
                if(label.style.display !== 'none') label.querySelector('.tax-chk').checked = checked;
            });
            updateSelectedTaxonomiesSet();
        });

        document.getElementById('tax-options-container').addEventListener('change', function(e) {
            if (!e.target.classList.contains('tax-chk')) return;
            updateSelectedTaxonomiesSet();
        });

        document.querySelectorAll('.src-chk').forEach(chk => {
            chk.addEventListener('change', function () {
                selectedSources = new Set(
                    Array.from(document.querySelectorAll('.src-chk')).filter(c => c.checked).map(c => c.value)
                );
                renderMap();
            });
        });

        function updateSelectedTaxonomiesSet() {
            selectedTaxonomies.clear(); let allChecked = true;
            document.querySelectorAll('.tax-chk').forEach(chk => { if (chk.checked) selectedTaxonomies.add(chk.value); else allChecked = false; });
            document.getElementById('chk-all').checked = allChecked;
            updateDropdownLabel(); updateLegend(); renderMap();
        }

        function updateDropdownLabel() {
            const total = document.querySelectorAll('.tax-chk').length, selected = selectedTaxonomies.size;
            document.getElementById('tax-dropdown-btn').textContent = selected === 0 ? 'None selected' : selected === total ? 'All types' : `${selected} of ${total} selected`;
        }

        // Despite the name, this is not just legend UI -- it also recomputes the
        // marker color map renderMap() reads via window._displayColors, reassigning
        // colors across only the active taxonomies when filtered so the remaining
        // markers stay maximally distinct. The visible legend list itself was
        // removed (it kept overlapping other sidebar panels when the filter rail
        // was resized narrow), but this recomputation still has to run.
        function updateLegend() {
            // When filtered, reassign colors across only active taxonomies for max distinction
            const allTax = Object.keys(taxonomyColors);
            const activeTax = allTax.filter(t => selectedTaxonomies.size === 0 || selectedTaxonomies.has(t));
            const isFiltered = selectedTaxonomies.size > 0 && selectedTaxonomies.size < allTax.length;

            // Build display color map — use dynamic colors when filtered
            // Colours are the specialty GROUP (see taxonomyColors) and must not
            // change when a filter is applied, or the map legend stops being true.
            const displayColors = {};
            allTax.forEach(t => { displayColors[t] = taxonomyColors[t]; });

            // Update marker colors to match display
            window._displayColors = displayColors;
        }

        // --- Radius Tools ---
        // The circle filters the loaded listings and outlines the ZIPs it touches.
        // It is drawn around the searched ZIP (dashboard-where.js) or a center the
        // reader picks: a click on the map, or Enter for the middle of the map.
        function showPlacing(on) {
            isPlacingCircle = on;
            document.getElementById('map').classList.toggle('placing', on);
            const b = document.getElementById('drawRadiusBtn');
            b.setAttribute('aria-pressed', String(on));
            b.textContent = on ? 'Cancel' : 'Choose a different center';
        }
        function clearCircle(quiet) {
            if (searchCircle) map.removeLayer(searchCircle);
            if (centerMarker) map.removeLayer(centerMarker);
            searchCircle = null; circleCenter = null; centerMarker = null; circleRadiusMiles = 0; circleZips = new Set();
            showPlacing(false);
            if (window.ppCircleChanged) window.ppCircleChanged();
            if (!quiet) renderMap();
        }
        function drawCircle(center, miles) {
            if (searchCircle) map.removeLayer(searchCircle);
            if (centerMarker) map.removeLayer(centerMarker);
            showPlacing(false);
            circleRadiusMiles = miles; circleCenter = L.latLng(center);
            searchCircle = L.circle(circleCenter, { color: '#B45309', fill: false, radius: miles * 1609.34, weight: 2, dashArray: '5, 5', interactive: false }).addTo(map);
            centerMarker = L.circleMarker(circleCenter, { radius: 5, color: '#fff', fillColor: '#B45309', fillOpacity: 1, weight: 2, interactive: false }).addTo(map);
            lockedZip = null; lockedLayer = null;
            if (window.ppCircleChanged) window.ppCircleChanged();
            renderMap();
            fitMap(searchCircle.getBounds(), { maxZoom: 13 });
            const statusEl = document.getElementById('dbStatus'), prev = statusEl.textContent;
            statusEl.textContent = 'Loading ZIP outlines for the circle...';
            loadOutlines([], searchCircle.getBounds()).then(() => {
                statusEl.textContent = prev;
                if (searchCircle) updateDemographics();
            });
        }

        map.on('click', e => { if (isPlacingCircle) drawCircle(e.latlng, circleRadiusMiles || 5); });
        map.getContainer().addEventListener('keydown', e => {
            if (isPlacingCircle && e.key === 'Enter' && e.target === map.getContainer()) { e.preventDefault(); drawCircle(map.getCenter(), circleRadiusMiles || 5); }
        });

        // --- REGISTERED PROVIDERS (claimed listings) ---
        // Clinics come from bulk NPPES data, which cannot say whether a practice is
        // taking new patients or which payers it accepts. Providers who registered and
        // verified their NPI supply that themselves; join it in by NPI at render time
        // so the clinics table stays untouched.
        let registeredProviders = {};

        async function loadRegisteredProviders() {
            try {
                const res = await fetch('/.netlify/functions/providers-public?all=1');
                if (!res.ok) return;
                const data = await res.json();
                const was = JSON.stringify(registeredProviders);
                registeredProviders = data.providers || {};
                const n = Object.keys(registeredProviders).length;
                if (!n) return;
                console.log(`[providers] ${n} registered listing(s) loaded`);
                // Drawing Houston again takes a while: only when a claimed listing is on this map.
                const same = JSON.stringify(registeredProviders) === was;
                if (!same && Object.values(groupedData).some(g => g.practices.some(p => registeredProviders[p['NPI']]))) renderMap();
            } catch (e) {
                console.warn('[providers] enrichment unavailable', e);
            }
        }

        // Extra popup detail for a claimed listing. Returns '' for unregistered NPIs,
        // so unclaimed clinics render exactly as before.
        function registeredPopupHtml(npi) {
            const p = registeredProviders[npi];
            if (!p) return '';
            const chip = (text, bg, fg) =>
                `<span style="display:inline-block;margin:2px 3px 0 0;padding:1px 6px;border-radius:8px;background:${bg};color:${fg};font-size:9px;font-weight:700;">${text}</span>`;
            let html = '<div style="margin-top:5px;padding-top:5px;border-top:1px solid var(--border);">';
            html += chip('✓ VERIFIED PROVIDER', '#2dd4bf', '#04211d');
            if (p.accepting_new_patients === true) html += chip('ACCEPTING PATIENTS', '#4ade80', '#04211d');
            if (p.accepting_new_patients === false) html += chip('NOT ACCEPTING', '#484f58', '#e5eaf0');
            if (p.telehealth) html += chip('TELEHEALTH', '#3b82f6', '#fff');
            if (p.payers && p.payers.length) {
                html += `<div style="margin-top:5px;font-size:10px;color:var(--text-secondary);">Accepts: <span style="color:var(--text-primary);">${
                    p.payers.slice(0, 8).map(x => String(x).replace(/</g, '&lt;')).join(', ')
                }${p.payers.length > 8 ? ` +${p.payers.length - 8} more` : ''}</span></div>`;
            }
            if (p.office_hours) {
                const open = EnhancedListing.weekLine(p.office_hours);   // built from parsed times and day names: safe to place in HTML
                if (open !== 'Not listed') html += `<div style="margin-top:5px;font-size:10px;color:var(--text-secondary);">Hours: <span style="color:var(--text-primary)">${open}</span></div>`;
            }
            if (p.hours_note) html += `<div style="margin-top:3px;font-size:10px;color:var(--text-muted);">${String(p.hours_note).slice(0,90).replace(/</g,'&lt;')}</div>`;
            if (p.bio) html += `<div style="margin-top:4px;font-size:10px;color:var(--text-secondary);">${String(p.bio).slice(0, 220).replace(/</g, '&lt;')}</div>`;
            html += '</div>';
            return html;
        }

        // --- MAP RENDER & MULTI-TAXONOMY PINS ---
        // --- NUCC groupings (taxonomy codes phase 2) ---
        // Every listing is classified by its own NUCC code (taxonomy_code, migration
        // 029) through the generated assets/taxonomy-map.js: the official Grouping,
        // verbatim, with no keyword matching and no default bucket. Individual
        // groupings take a vivid colour family and organizational ones a muted one,
        // assigned by position in TaxonomyMap.groupings, so a new NUCC release needs
        // no code change. A code the map hides (show_on_map=false, e.g. Student) is
        // left off the map on purpose. A missing or unknown code is hidden and
        // reported (console error naming it, a count under the map key), never
        // reassigned to a guessed group.
        const GROUPING_PALETTE = {
            individual: ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#db2777', '#ca8a04', '#4f46e5',
                         '#059669', '#e11d48', '#7c3aed', '#0d9488', '#65a30d', '#c026d3', '#b45309', '#1e40af', '#be123c'],
            organization: ['#78716c', '#64748b', '#a1887f', '#8091ab', '#9ca3af', '#a8a29e', '#7c8b7a', '#94a3b8',
                           '#8b7d9b', '#a3937a', '#6b7f8e', '#9e8a8a']
        };
        const GROUPINGS = (window.TaxonomyMap ? TaxonomyMap.groupings : []).map((g, i, all) => {
            const family = g.individual ? 'individual' : 'organization';
            const idx = all.slice(0, i).filter(x => x.individual === g.individual).length;
            const pal = GROUPING_PALETTE[family];
            return { key: (g.individual ? 'I|' : 'O|') + g.grouping, grouping: g.grouping, individual: g.individual,
                     color: pal[idx % pal.length] };
        });
        // A person or an organization is what the federal registry says the NPI is, and that is the table
        // the listing came from; the code only says the group. 693 of New York City's 696 cardiology
        // organizations carry a doctor's code, and the key called them Physicians (2026-12-28). So each
        // group can stand in both halves of the key, in one color.
        GROUPINGS.slice().forEach(g => {
            const key = (g.individual ? 'O|' : 'I|') + g.grouping;
            if (!GROUPINGS.some(x => x.key === key)) GROUPINGS.push({ key, grouping: g.grouping, individual: !g.individual, color: g.color });
        });
        const GROUPING_BY_KEY = Object.fromEntries(GROUPINGS.map(g => [g.key, g]));
        window.MAP_GROUPINGS = GROUPINGS;
        window.ppEveryone = true;                 // every provider, or only the chosen specialty (dashboard-key.js)
        let hiddenGroupings = new Set();       // grouping keys the map key has unchecked
        const _reportedMissingCode = new Set();

        // The NUCC entry for a row, or null when its code is missing or unknown.
        // TaxonomyMap.get logs an unknown code once; a missing code is logged here.
        function taxEntry(p) {
            if (p._tx !== undefined) return p._tx;
            const code = String(p['Taxonomy Code'] || '').trim();
            let e = null;
            if (!code) {
                const npi = String(p['NPI'] || '');
                if (!_reportedMissingCode.has(npi)) {
                    _reportedMissingCode.add(npi);
                    console.error('[taxonomy-map] listing has no taxonomy code: NPI ' + npi + ' (' + (p['Primary Taxonomy'] || 'no name') + ')');
                }
            } else if (window.TaxonomyMap) {
                e = TaxonomyMap.get(code);
            }
            p._tx = e;
            return e;
        }
        // person: true, false, or undefined where the row does not say (the code decides then).
        function personOf(p) { return p._src === 'individual' ? true : p._src === 'clinic' ? false : p._src === 'secondary' && p['Entity'] ? p['Entity'] === '1' : undefined; }
        function groupingKey(e, person) { return ((person === undefined ? e.individual : person) ? 'I|' : 'O|') + e.grouping; }
        function groupingKeyOf(p) { const e = taxEntry(p); return e ? groupingKey(e, personOf(p)) : null; }
        function practiceColor(p) { const g = GROUPING_BY_KEY[groupingKeyOf(p)]; return g ? g.color : '#3b82f6'; }
        function hierarchyText(e) {
            return [e.grouping, e.classification, e.specialization].filter(Boolean).join(' › ');
        }
        window.setGroupingVisible = function (key, visible) {
            if (visible) hiddenGroupings.delete(key); else hiddenGroupings.add(key);
            renderMap();
        };
        // The taxonomy dropdown is still keyed by stored name (specialty filters and
        // deep links match names until phase 3); its dot shows the grouping colour of
        // the first listing carrying that name.
        function colorTaxonomyNames() {
            for (const addr in groupedData) {
                groupedData[addr].practices.forEach(p => {
                    const t = p['Primary Taxonomy'];
                    if (t && !taxonomyColors[t] && groupingKeyOf(p)) taxonomyColors[t] = practiceColor(p);
                });
            }
            taxonomies.forEach(t => { if (!taxonomyColors[t]) taxonomyColors[t] = '#9ca3af'; });
        }

        // The layer that groups nearby pins, made once its library is in.
        // provider_individuals outnumbers clinics 5-10x in most areas, so chunkedLoading
        // adds the pins across frames instead of all at once. Clustering stays on at every
        // zoom: a tight pile fans out (spiderfy) when it cannot be split any further.
        let pinsWait = false, noClusters = false, pinCanvas = null, pinsGoingIn = false;
        function clusterReady() {
            if (window.clusterLayer) return true;
            if (!window.L || !L.markerClusterGroup) return noClusters;
            const layer = L.markerClusterGroup({ iconCreateFunction: clusterIcon, showCoverageOnHover: false, maxClusterRadius: 55, spiderfyDistanceMultiplier: 1.5, chunkedLoading: true,
                chunkProgress: (done, all) => { if (done === all && window.clusterLayer === layer) { pinsGoingIn = false; spreadSoon(); } } });
            window.clusterLayer = layer.addTo(map);
            layer.on('animationend', spreadSoon);
            return true;
        }
        // The library puts a circle at the middle of its addresses, so two can lie partly over each
        // other. They are moved just clear of each other, by the margin that centers the icon.
        let spreadT = null;
        function spreadSoon() { clearTimeout(spreadT); spreadT = setTimeout(spreadCircles, 30); }
        function spreadCircles() {
            const layer = window.clusterLayer;
            if (!layer || !layer._featureGroup || layer._inZoomAnimation) return;
            const view = map.getBounds().pad(0.3), list = [];
            layer._featureGroup.eachLayer(m => {
                if (!m.getChildCount || !m._icon || !view.contains(m.getLatLng())) return;
                const at = map.latLngToLayerPoint(m.getLatLng());
                list.push({ el: m._icon, x: at.x, y: at.y, r: m._icon.offsetWidth / 2 });
            });
            CircleMerge.apart(list).forEach((by, i) => { const c = list[i]; c.el.style.marginLeft = (by.dx - c.r) + 'px'; c.el.style.marginTop = (by.dy - c.r) + 'px'; });
        }
        map.on('zoomend moveend', spreadSoon);

        // The library goes on adding a batch after its layer is cleared, so a redraw part way
        // through (a specialty applied as Houston loads) counted thousands of addresses twice
        // in the circles (2026-12-27). A layer still being filled is dropped for a new one.
        function clearPins() {
            const old = window.clusterLayer;
            if (!old) return;
            if (!pinsGoingIn) { old.clearLayers(); return; }
            // The rest of its batch goes nowhere, and nothing is drawn when it ends.
            old._addLayer = old._topClusterLevel._recursivelyAddChildrenToMap = () => {};
            map.removeLayer(old);
            window.clusterLayer = null; pinsGoingIn = false;
        }

        function renderMap() {
            // Markers live in a cluster layer when markercluster is available.
            // 1,500 individually-placed pins stacked into an unreadable column;
            // clustering is the single biggest legibility win on this screen.
            clearPins();
            markers.forEach(m => { try { map.removeLayer(m); } catch (e) {} }); markers = []; currentlyVisiblePractices = [];
            const searchTerm = document.getElementById('searchInput').value.toLowerCase();

            // Check if search term matches a county name, get its bounds for spatial filter
            let countyFilterBounds = null;
            if (searchTerm.length > 2 && countyGeoJSONLayer) {
                countyGeoJSONLayer.eachLayer(l => {
                    const lbl = (l.feature.properties._countyLabel || l.feature.properties.NAME || '').toLowerCase();
                    if (!countyFilterBounds && lbl.includes(searchTerm)) {
                        countyFilterBounds = l.getBounds();
                        // Highlight matched county
                        countyGeoJSONLayer.resetStyle(l);
                        l.setStyle({ color: '#f0883e', weight: 2.5, fillOpacity: 0.18, fillColor: '#f0883e' });
                    }
                });
            }

            let coordGroups = {};
            // Per-grouping counts of what passes every other filter, for the map key.
            const groupingCounts = {};
            let hiddenUnknown = 0;
            unplacedCount = 0;
            const keyTotals = window.ppKeyTotals = { all: 0, picked: 0 };   // everyone, and the chosen specialty
            const big = bigView();                // an area shown by counts (dashboard-bigarea.js), or null

            for (let addr in groupedData) {
                const node = groupedData[addr]; 
                // A listing with no place on the map is counted all the same, where the search holds it.
                const unplaced = node.lat === null || node.lng === null;
                if (unplaced && (searchCircle || countyFilterBounds)) continue;
                if (circleCenter && searchCircle && map.distance(circleCenter, L.latLng(node.lat, node.lng)) > circleRadiusMiles * 1609.34) continue;
                // If searching by county name, restrict to providers within that county's bounds
                if (countyFilterBounds && !countyFilterBounds.contains(L.latLng(node.lat, node.lng))) continue;
                
                const filtered = node.practices.filter(p => {
                    const nameMatch = (p['Name'] || '').toLowerCase().includes(searchTerm) || addr.toLowerCase().includes(searchTerm);
                    // If countyFilterBounds matched, show all providers inside it regardless of name match
                    const passSearch = countyFilterBounds ? true : nameMatch;
                    // Rows with no _src tag predate the source split (e.g. recommended-pin
                    // injections) and should never be hidden by a source toggle.
                    const passSource = !p._src || selectedSources.has(p._src);
                    if (!passSearch || !passSource) return false;
                    // While ZIPs are circles, only the ZIPs drawn as pins have listings on the map.
                    if (big && big.circles && p._src && !bigArea.shown.has(zip5(p['ZIP Code']))) return false;
                    const isPicked = (selectedTaxonomies.size === 0 || selectedTaxonomies.has(p['Primary Taxonomy'])) &&
                        (!p._src || !specialtyCodeSet || specialtyCodeSet.has(p['Taxonomy Code']));
                    // A second office is on the map, and its owner is counted once (2026-12-28).
                    const again = p._src === 'secondary' && !(selectedSources.size === 1 && selectedSources.has('secondary'));
                    if (p._src && !again) { const t = taxEntry(p); if (t && t.showOnMap) { keyTotals.all++; if (isPicked) keyTotals.picked++; } }
                    if (!window.ppEveryone && !isPicked) return false;
                    // Rows with no _src (navigator injections) are never hidden by grouping.
                    if (!p._src) return true;
                    const e = taxEntry(p);
                    if (!e) { hiddenUnknown++; return false; }
                    if (!e.showOnMap) return false;
                    const gk = groupingKey(e, personOf(p));
                    if (!big || !big.circles) groupingCounts[gk] = (groupingCounts[gk] || 0) + (again ? 0 : 1);
                    return !hiddenGroupings.has(gk);
                });
                if (filtered.length === 0) continue;
                
                currentlyVisiblePractices.push(...filtered);
                if (unplaced) { unplacedCount += filtered.length; continue; }

                const coordKey = `${node.lat.toFixed(5)}|${node.lng.toFixed(5)}`;
                if (!coordGroups[coordKey]) coordGroups[coordKey] = { lat: node.lat, lng: node.lng, items: [] };
                filtered.forEach(p => coordGroups[coordKey].items.push({ practice: p, address: addr }));
            }

            // NPIs the care navigator recommended, when arrived via an area deep link
            const recSet = window._recommendedNPIs || new Set();

            // Markers used to be added to the cluster layer one at a time inside the loop
            // below via clusterLayer.addLayer(marker). Leaflet.markercluster's chunkedLoading
            // option (enabled above) only batches the *bulk* addLayers() call -- repeated
            // single addLayer() calls always run synchronously. With provider_individuals now
            // routinely outnumbering clinics 5-10x per area, that per-marker loop could block
            // the tab long enough that unchecking "Clinics" (leaving only the much larger
            // Individual Physicians / Secondary Locations sets) looked like the map had
            // rendered nothing. Markers are collected here and added in one addLayers() call
            // after the loop instead.
            const newMarkers = [];
            // No pin goes on the page before the grouping layer is there. Houston used to put
            // 12,929 of them on it one by one, then take them all off again, and the page
            // stopped answering for most of a minute (2026-12-27).
            if (!clusterReady()) {
                coordGroups = {};
                if (!pinsWait) {
                    pinsWait = true;
                    ensureClusterLib().then(ok => { pinsWait = false; noClusters = !ok; renderMap(); });
                }
            }
            // Without the library, a big area gets light dots drawn on one canvas.
            const light = !window.clusterLayer && Object.keys(coordGroups).length > 1000;
            if (light && !pinCanvas) pinCanvas = L.canvas({ padding: 0.3 });

            for (let key in coordGroups) {
                const group = coordGroups[key], items = group.items;
                const isRecommended = items.some(i => recSet.has(String(i.practice['NPI'] || '')));

                // No stored affiliation link exists yet (migration 015's coordinate-match
                // stage hasn't been uploaded to production), so a physician sharing this
                // exact coordinate group with a clinic org is a live inference, not a fact.
                // Listings whose street is not shown only share a ZIP, so nothing is inferred.
                const clinicHere = items.find(i => i.practice._src === 'clinic' && !noStreet(i.address));

                // Popup content used to be built eagerly for every marker, even though most
                // popups are never opened -- with thousands of individual-physician markers
                // in a single render that string-building work ran synchronously right
                // alongside the addLayer cost above. Leaflet supports passing a function to
                // bindPopup() so the HTML is only built the first time a given popup opens.
                function buildPopupHtml() {
                    let popupHtml = `<div class="popup-content" style="min-width:220px;">
                    <b style="font-size:12px;">${items.length === 1 ? escHtml(items[0].address) : items.every(i => noStreet(i.address)) ? escHtml(items[0].address) + '. This dot is the middle of the ZIP, not where they are.' : 'Multiple Practices at this Location'}</b>
                    <hr style="margin:5px 0;border-color:var(--border);"/>`;

                    items.forEach(item => {
                        const npi = item.practice['NPI'] || '';
                        const recBadge = recSet.has(String(npi))
                            ? `<div style="display:inline-block;margin-bottom:3px;padding:1px 6px;border-radius:8px;background:#f0883e;color:#0d1117;font-size:9px;font-weight:700;">★ RECOMMENDED FOR YOU</div><br/>`
                            : '';
                        const secondaryBadge = item.practice._src === 'secondary'
                            ? `<div style="display:inline-block;margin-bottom:3px;padding:1px 6px;border-radius:8px;background:var(--bg-hover,#21293a);color:var(--text-secondary);font-size:9px;">ADDITIONAL PRACTICE LOCATION</div><br/>`
                            : '';
                        const affiliationNote = (item.practice._src === 'individual' && !noStreet(item.address) && clinicHere && clinicHere.practice['Name'] !== item.practice['Name'])
                            ? `<span style="color:var(--text-muted);font-size:10px;">May practice at ${escHtml(clinicHere.practice['Name'])}</span><br/>`
                            : '';
                        popupHtml += `
                    <div style="margin-bottom:10px;" id="clinic-${npi}">
                        ${recBadge}${secondaryBadge}
                        <strong style="font-size:12px;">${escHtml(item.practice['Name'] || '—')}</strong><br/>
                        ${(() => { const e = taxEntry(item.practice); return e
                            ? `<span style="color:var(--text-secondary);font-size:11px;">${escHtml(hierarchyText(e))}</span><br/><span style="color:var(--text-muted);font-size:10px;">Specialty code ${escHtml(e.code)}</span><br/>`
                            : `<span style="color:var(--text-secondary);font-size:11px;">${escHtml(item.practice['Primary Taxonomy'] || '—')}</span><br/>`; })()}
                        ${items.length > 1 ? `<span style="color:var(--text-muted);font-size:10px;">${escHtml(item.address)}</span><br/>` : ''}
                        ${affiliationNote}
                        <span style="color:var(--text-muted);font-size:10px;">NPI: ${npi}</span><br/>
                        <div id="nppes-${npi}" style="margin-top:4px;font-size:11px;color:var(--text-secondary);">
                            <em>Loading contact info...</em>
                        </div>
                        <div id="cms-${npi}" style="margin-top:3px;font-size:11px;"></div>
                        ${registeredPopupHtml(npi) || (npi ? `<div style="margin-top:5px;font-size:10px;">
                            <a href="/providers#npi=${npi}" target="_blank" style="color:var(--accent);">Is this your practice? Claim this listing →</a>
                        </div>` : '')}
                    </div>`;
                    });
                    popupHtml += `</div>`;
                    return popupHtml;
                }

                // One colour per NUCC grouping present at this spot (not per raw name).
                const uniqueColors = [...new Set(items.map(i => practiceColor(i.practice)))];
                let gradientStr = uniqueColors.length === 1
                    ? uniqueColors[0]
                    : `conic-gradient(${uniqueColors.map((c, idx) => `${c} ${idx * (100/uniqueColors.length)}% ${(idx + 1) * (100/uniqueColors.length)}%`).join(', ')})`;
                // Rings, in priority order: amber = recommended to this patient,
                // teal = a claimed and NPI-verified listing. Both keep the taxonomy fill.
                // A secondary-location row is aliased to its parent's NPI (migration 014),
                // so it must not borrow the parent's verified ring -- that address was never
                // the one NPPES confirmed, only a different bulk-imported site for the same NPI.
                const isRegistered = items.some(i => {
                    if (i.practice._src === 'secondary') return false;
                    const rp = registeredProviders[String(i.practice['NPI'] || '')];
                    return rp && rp.verified;
                });
                const dotSize = isRecommended ? 20 : (isRegistered ? 17 : 14);
                const iconHtml = isRecommended
                    ? `<div style="width:20px; height:20px; border-radius:50%; background:${gradientStr}; border: 2.5px solid var(--orange); box-shadow: 0 0 8px 2px rgba(240,136,62,0.75);"></div>`
                    : isRegistered
                    ? `<div style="width:17px; height:17px; border-radius:50%; background:${gradientStr}; border: 2px solid var(--accent); box-shadow: 0 0 6px 1px rgba(45,212,191,0.6);"></div>`
                    : `<div style="width:14px; height:14px; border-radius:50%; background:${gradientStr}; border: 1.5px solid var(--bg-base); box-shadow: 0 0 4px rgba(0,0,0,0.4);"></div>`;

                const marker = (light ? L.circleMarker([group.lat, group.lng], { renderer: pinCanvas, radius: 6, color: '#fff', weight: 1.5, fillColor: uniqueColors[0], fillOpacity: 1 }) : L.marker([group.lat, group.lng], {
                    icon: L.divIcon({ className: 'multi-tax-icon pp-pin' + (isRecommended || isRegistered ? ' keep' : ''), html: iconHtml, iconSize: [dotSize, dotSize], iconAnchor: [dotSize / 2, dotSize / 2] })
                }))
                .bindTooltip(items.length === 1
                    ? (() => { const e = taxEntry(items[0].practice);
                        return escHtml(items[0].practice['Name'] || '') + (e ? `<br/><span style="font-size:10px;">${escHtml(hierarchyText(e))} · ${escHtml(e.code)}</span>` : ''); })()
                    : items.every(i => noStreet(i.address)) ? `${items.length} providers in this ZIP. Exact address not shown` : `${items.length} Providers Here`, { direction: 'top', offset: [0, -8], opacity: 0.9 })
                // maxHeight makes Leaflet add its own .leaflet-popup-scrolled class (overflow-y:auto)
                // once content exceeds it -- without it a same-coordinate group of 200 individuals
                // (now routine with provider_individuals merged in) renders a popup taller than the
                // viewport with no way to reach the rest.
                .bindPopup(buildPopupHtml, { maxWidth: 280, maxHeight: 360 });

                // Fetch NPPES data when popup opens
                marker.on('popupopen', () => {
                    items.forEach(item => {
                        const npi = item.practice['NPI'];
                        if (!npi) return;
                        enrichWithNPPES(npi);
                        enrichWithCMS(npi);
                    });
                });

                marker.ppColors = items.map(i => practiceColor(i.practice));   // for the ring around a numbered circle
                newMarkers.push(marker);
                markers.push(marker);
            }

            if (window.clusterLayer) { pinsGoingIn = true; clusterLayer.addLayers(newMarkers); }
            else newMarkers.forEach(m => m.addTo(map));

            if (big) drawBig(big, groupingCounts, keyTotals);

            // Re-added on every render because renderMap clears the marker list, and
            // the navigator's picks must survive the user changing the taxonomy filter.
            drawRecommendedPins();
            drawLocationPins();

            if (zipGeoJSONLayer) markers.forEach(m => { if (m && typeof m.bringToFront === 'function') m.bringToFront(); });
            if (countyGeoJSONLayer && showCounties && map.hasLayer(countyGeoJSONLayer)) countyGeoJSONLayer.bringToFront();
            markers.forEach(m => { if (m && typeof m.bringToFront === 'function') m.bringToFront(); });
            // A switch or a circle changes the counts, so the note that states them follows.
            if (typeof window.onExtraPins === 'function') window.onExtraPins(markers.filter(m => m.extraPin).length);
            const said = document.getElementById('dbStatus');
            if (said && countNote && !pinsWait && said.textContent === countNote.text) sayCount(countNote.label, countNote.atLeast);
            else if (big && !pinsWait) sayCount((countNote && countNote.label) || 'every');
            if (big) bigAsk();
            updateDemographics();
            // The map key (dashboard-v3.js) lists each grouping with its count and
            // reports listings hidden for a missing or unknown code.
            if (typeof window.onGroupingCounts === 'function') window.onGroupingCounts(groupingCounts, hiddenUnknown, hiddenGroupings);
        }

        // --- DASHBOARD ROUTING LOGIC ---
        // Fetch demographics_raw rows for any ZIPs not already cached in zipDemographics.
        // Mirrors the same fetch pattern used by the initial load and the neighbors flow,
        // since the radius circle can capture ZIPs that have no clinic (and so were never fetched).
        async function ensureDemographicsLoaded(zipList) {
            const missing = [...zipList].filter(z => {
                const padded = String(z).padStart(5, '0');
                const row = zipDemographics[z] || zipDemographics[padded];
                return !row || row['Total Population'] === undefined;
            });
            if (missing.length === 0) return false;

            const zipVariants = [...new Set(missing.flatMap(z => [String(z).padStart(5, '0'), String(parseInt(z, 10))]))];
            let fetchedAny = false;
            for (let i = 0; i < zipVariants.length; i += 50) {
                const batch = zipVariants.slice(i, i + 50);
                try {
                    const data = await demographicRows(batch);
                    if (!data) continue;
                    data.forEach(d => {
                        const z = String(d.zip).padStart(5, '0');
                        zipDemographics[z] = d;
                        zipDemographics[d.zip] = d;
                        // A population that did not load is asked for again on the
                        // next redraw, not in a loop from this one.
                        if (d['Total Population'] !== undefined) fetchedAny = true;
                    });
                } catch (e) {
                    console.warn('Demographics fetch failed for batch', batch, e);
                }
            }
            return fetchedAny;
        }

        // Where the listings on the map are. The score counts a wider area, so a
        // map count always names its own.
        // "64 dental listings at 28 addresses, in ZIP 38017" (2026-12-23). The bubbles on
        // the map count addresses, so the note gives both numbers. An address is one
        // listing pin (extra pins are left out): "Ln N" and "LANE NORTH" at the same place are one address, not two.
        // Listings on the map, as pins or inside a ZIP's circle.
        function shownCount() { return currentlyVisiblePractices.length + (bigTally ? Object.values(bigTally.per).reduce((t, n) => t + n, 0) : 0); }
        let countNote = null, partLoaded = false;     // partLoaded: some listings of this area are missing
        // A finished search does not say how many rows it read: a few have no spot on the map or
        // are of a kind it does not show, so that number never matched the key's (2026-12-27).
        // renderMap puts the real count in place of this line as it draws.
        function countWhenDrawn(rows) {
            const text = 'Putting the providers on the map...';
            partLoaded = !!((rows.failed || []).length || (rows.capped || []).length);
            countNote = { label: 'every', atLeast: partLoaded, text };
            document.getElementById('dbStatus').textContent = text;
        }
        // People, not rows (2026-12-28): a doctor with three offices was three "listings".
        // i: clinicians, o: organizations, s: second offices, whose owners may be based elsewhere.
        function whoShown() {
            const seen = { individual: new Set(), clinic: new Set() }, c = { i: 0, o: 0, s: 0 };
            currentlyVisiblePractices.forEach((p, k) => { if (p._src === 'secondary') c.s++; else if (seen[p._src]) seen[p._src].add(p['NPI'] || 'row' + k); });
            c.i = seen.individual.size; c.o = seen.clinic.size;
            return c;
        }
        function whoWords(c) {
            const say = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
            if (!c.i && !c.o && c.s) return say(c.s, 'second office');
            return [c.i || !c.o ? say(c.i, 'clinician') : '', c.o ? say(c.o, 'organization') : ''].filter(Boolean).join(' and ');
        }
        // Whether the map leaves out a kind of listing the score counts, given the scored
        // specialty's codes: 'types' (fewer types were asked for), 'some' (a filter or the
        // key hides them) or ''. Second offices are not counted by the score.
        function mapFewer(codes) {
            const all = new Set(codes), every = window.ppEveryone;
            if (!every && specialtyCodeSet) {
                const on = codes.filter(c => specialtyCodeSet.has(c)).length;
                if (!on) return '';                      // another specialty is on the map, which the answer already says
                if (on < all.size) return 'types';
            }
            const names = !every && selectedTaxonomies.size && selectedTaxonomies.size < taxonomies.size;
            if (!names && !hiddenGroupings.size && selectedSources.has('clinic') && selectedSources.has('individual')) return '';
            const out = (code, name, src) => all.has(code) && (!selectedSources.has(src) || (names && !selectedTaxonomies.has(name)) || hiddenGroupings.has(groupingKey(TaxonomyMap.get(code), src === 'individual')));
            if (bigArea) return bigArea.zips.some(z => [['c', 'clinic'], ['i', 'individual']].some(([s, src]) => Object.keys(bigArea.counts.zips[z][s]).some(k => out(k, bigArea.names.get(k), src)))) ? 'some' : '';
            for (const addr in groupedData) if (groupedData[addr].practices.some(p => (p._src === 'clinic' || p._src === 'individual') && out(p['Taxonomy Code'], p['Primary Taxonomy'], p._src))) return 'some';
            return '';
        }
        let unplacedCount = 0;               // listings renderMap counted and could not draw
        const isJob = label => /(ists|ians|iners|eons|tors|tioners|lors|nurses|workers|midwives)$/.test(label || '');     // "cardiologists", and not "heart / cardiology"
        const ofWhat = label => !label || label === 'every' ? '' : label === 'matching' ? ' of the types you chose' : (isJob(label) ? ' listed as ' : ' in ') + label;
        function sayCount(said, atLeast) {
            if (bigArea && bigTally) {
                sayOffices(0);
                countNote = { label: said, atLeast: false, text: bigSay(said) };
                document.getElementById('dbStatus').textContent = countNote.text;
                return;
            }
            const narrowed = !window.ppEveryone && (!!specialtyCodeSet || selectedTaxonomies.size < taxonomies.size);
            const label = window.ppEveryone ? 'every' : said === 'every' && narrowed ? 'matching' : said;
            const c = whoShown(), hid = currentlyVisiblePractices.filter(p => noStreet(p['Primary Practice Address']));
            // A ZIP's middle dot holds listings whose street is not shown: it is not an address.
            const a = markers.filter(m => !m.extraPin).length - new Set(hid.map(p => p['Primary Practice Address'])).size;
            const text = `${atLeast ? 'At least ' : ''}${whoWords(c)}${ofWhat(label)}` +
                `${currentlyVisiblePractices.length && a ? `, at ${a.toLocaleString()} address${a === 1 ? '' : 'es'}` : currentlyVisiblePractices.length ? (hid.length ? '' : ', none of them on the map') : ' on the map'}, ${inPlace()}${hid.length ? `. ${hid.length.toLocaleString()} listing${hid.length === 1 ? ' has' : 's have'} no exact address shown` : ''}`;
            sayOffices(c.i || c.o ? c.s : 0, unplacedCount);
            countNote = { label: said, atLeast, text };
            document.getElementById('dbStatus').textContent = text;
        }
        // "in Queens (63 ZIPs)", and "within 5 miles of 38017" as it is.
        function inPlace(w) { w = w || mapPlaceWords(); return /^within /.test(w) ? w : 'in ' + w; }
        function mapPlaceWords() {
            const z = new Set([...zipsWithClinics, ...neighborZipSet].map(x => String(x).padStart(5, '0')));
            if (areaInfo && areaInfo.ring) return searchCircle && circleRadiusMiles === areaInfo.ring.miles && !neighborZipSet.size ? areaInfo.name : 'this area';
            if (areaInfo && !neighborZipSet.size && areaInfo.zips.length > 1) return areaWords(areaInfo);
            return z.size === 1 ? 'ZIP ' + [...z][0] : z.size ? 'the ' + z.size.toLocaleString() + ' ZIPs loaded' : 'this area';
        }

        function updateDemographics() {
            if (lockedZip) {
                const inCircle = !!searchCircle;
                const inNeighbors = neighborZipSet.size > 0;
                const backLabel = inCircle ? 'Back to your circle' : (inNeighbors ? 'Back to the whole area' : 'Clear ZIP');

                document.getElementById('dashboard-title').textContent = `ZIP ${lockedZip}`;
                document.getElementById('dashboard-context').textContent = "Figures for this ZIP alone.";
                document.getElementById('closePanelBtn').style.display = 'block';
                document.getElementById('closePanelBtn').textContent = backLabel + ' ✕';
                let r = zipDemographics[lockedZip] || zipDemographics[String(lockedZip).padStart(5,'0')] || null;
                const hasRealData = r && r['Total Population'] !== undefined;
                acsView = [String(lockedZip).padStart(5, '0')];
                renderDashboard(hasRealData ? r : null);
                if (!hasRealData) {
                    ensureDemographicsLoaded([lockedZip]).then(fetchedAny => {
                        if (fetchedAny && lockedZip) updateDemographics();
                    });
                }
                // Load PLACES data for this ZIP
                const zipPadded = String(lockedZip).padStart(5,'0');
                // Once per ZIP: this runs on every map redraw, and reloading then
                // cleared whatever had been typed in the procedure search.
                if (panelNarrowed !== zipPadded) {
                    panelNarrowed = zipPadded;
                    fetchPLACESData([zipPadded]);
                    fetchProceduresData([zipPadded]);
                }
                document.getElementById('cmsMetrics').innerHTML = '<em style="color:var(--text-muted);">Medicare use is by county. Turn on county lines under Map options, then click a county.</em>';
                return;
            }

            document.getElementById('closePanelBtn').style.display = 'none';
            // This runs on every map redraw. Until 2026-12-23 it put the "click a
            // ZIP" prompts back each time, so re-applying the specialty after a
            // search wiped procedures that had loaded. Now the prompts stand only
            // while nothing is loaded, and leaving a clicked ZIP or county brings
            // the searched area's figures back.
            if (!lockedCounty || panelNarrowed !== 'county') {
                document.getElementById('cmsMetrics').innerHTML = '<em style="color:var(--text-muted);">Medicare use is by county. Turn on county lines under Map options, then click a county.</em>';
                document.getElementById('hpsaMetrics').innerHTML = '<em style="color:var(--text-muted);">Shortage scores are by county. Turn on county lines under Map options, then click a county.</em>';
                if (panelNarrowed) {
                    panelNarrowed = '';
                    if (areaPanelZips.length) { fetchPLACESData(areaPanelZips); fetchProceduresData(areaPanelZips); }
                }
            }
            if (!areaPanelZips.length && !procZips.length) {
                document.getElementById('placesMetrics').innerHTML = '<em style="color: var(--text-muted);">Search an area to load health measures from CDC PLACES.</em>';
                document.getElementById('proceduresContent').innerHTML = '<em style="color:var(--text-muted);font-size:12px;">Search a ZIP to load procedure data.</em>';
            }

            function aggregateZips(zipList) {
                let agg = {};
                zipList.forEach(z => {
                    let row = zipDemographics[z] || zipDemographics[String(z).padStart(5,'0')];
                    if (row) {
                        for (let key in row) {
                            if (key.includes('Total') || key.includes('Insured')) {
                                agg[key] = (agg[key] || 0) + safeParseNum(row[key]);
                            }
                        }
                    }
                });
                return agg;
            }

            if (searchCircle) {
                const circleBounds = searchCircle.getBounds();
                let capturedZips = new Set();

                if (zipGeoJSONLayer) {
                    zipGeoJSONLayer.eachLayer(layer => {
                        if (circleBounds.intersects(layer.getBounds())) capturedZips.add(layer.feature.properties.ZCTA5CE10);
                    });
                    circleZips = new Set([...capturedZips].map(z => String(z).padStart(5, '0')));
                    restyleZips();
                }

                const agg = aggregateZips(capturedZips);

                document.getElementById('dashboard-title').textContent = "Inside your circle";
                document.getElementById('dashboard-context').innerHTML = `<span style="color:var(--accent);font-weight:600;font-size:13px;">${shownCount().toLocaleString()} loaded listing${currentlyVisiblePractices.length === 1 ? '' : 's'}</span> inside it. Figures cover the ${capturedZips.size} ZIPs it touches.`;
                acsView = [...capturedZips].map(z => String(z).padStart(5, '0'));
                renderDashboard(agg);

                ensureDemographicsLoaded(capturedZips).then(fetchedAny => {
                    if (fetchedAny && searchCircle) updateDemographics();
                });

            } else if (neighborZipSet.size > 0) {
                if (zipGeoJSONLayer) {
                    restyleZips();
                }

                const allZips = new Set([...neighborZipSet, ...(ringBaseZips || [])]);
                if (neighborSeedZip) allZips.add(String(neighborSeedZip).padStart(5, '0'));
                const agg = aggregateZips(allZips);

                document.getElementById('dashboard-title').textContent = "Your area and its neighbors";
                document.getElementById('dashboard-context').innerHTML = `<span style="color:var(--accent);font-weight:600;font-size:13px;">${shownCount().toLocaleString()} listings</span> across ${allZips.size} ZIPs, neighbors included.`;
                acsView = [...allZips];
                renderDashboard(agg);

                ensureDemographicsLoaded(allZips).then(fetchedAny => {
                    if (fetchedAny && neighborZipSet.size > 0) updateDemographics();
                });

            } else {
                restyleZips();

                // Every ZIP loaded, not only those with a listing passing the
                // filters: choosing a specialty does not change who lives here.
                const uniqueZips = bigArea ? bigArea.zips.filter(z => zipDemographics[z]) : [...new Set(Object.values(groupedData).flatMap(g => g.practices).map(p => String(p['ZIP Code'] || p['Zipcode'] || '').trim().split('-')[0].padStart(5, '0')))].filter(z => z !== '00000' && (zipDemographics[z] || zipDemographics[String(z).padStart(5,'0')]));

                const agg = aggregateZips(uniqueZips);

                acsView = uniqueZips.slice();
                // The map's own note counts the listings, so this heading stays empty.
                document.getElementById('dashboard-title').textContent = '';
                document.getElementById('dashboard-context').textContent = '';
                renderDashboard(agg);
            }
        }

