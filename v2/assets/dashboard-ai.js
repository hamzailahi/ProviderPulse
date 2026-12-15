// dashboard-ai.js: part 8 of 8 of the market dashboard's own script (AI query and the remaining dashboard wiring).
// Moved verbatim out of index.html on 2026-12-15 (UX plan 3.5). These are plain scripts that share
// one global scope, loaded in order by index.html: a top-level statement here can use only what
// this part or an earlier one defines, so keep load-time code below the definitions it calls.
        // --- AI QUERY ---
        function toggleFilterRail() {
            const rail = document.getElementById('filter-rail');
            const btn = document.getElementById('railFiltersBtn');
            rail.classList.toggle('open');
            btn.classList.toggle('active', rail.classList.contains('open'));
        }











    
        /* ====================================================================
           REDESIGN WIRING
           Kept in one block at the end so it can be read (or reverted) as a
           unit. It only adds behaviour no existing function is replaced.
           ==================================================================== */

        // 1. Relocate the omnibar into the topbar. Doing this in JS rather than
        //    moving the markup keeps every existing #controls / #dbSearchInput
        //    reference valid, and leaves the row intact if this block ever fails.
        (function mountOmnibar() {
            var slot = document.getElementById('omnibar-slot');
            var row  = document.getElementById('omnibar-row');
            if (slot && row) slot.appendChild(row);
        })();

        // 1b. UNIFIED OMNIBAR.
        //     There were two search boxes doing different jobs: this one only
        //     geocoded and panned, while the box that actually loads clinics was
        //     buried in the filter rail. Typing a ZIP up here moved the map and
        //     left the welcome screen up, which reads as "search is broken".
        //     One input now routes by what was typed.
        function omniSearch(raw) {
            var q = String(raw || '').trim();
            if (!q) return;
            var street     = /^\d+\s+\S/.test(q);                       // "304 Majestic Trail"
            var zip        = /^\d{5}$/.test(q);
            var state      = /^[A-Za-z]{2}$/.test(q);
            var cityState  = /^[A-Za-z .'-]+,\s*[A-Za-z]{2}$/.test(q);
            var city       = /^[A-Za-z .'-]{3,}$/.test(q);
            var multiZip   = /^\s*\d{5}(\s*,\s*\d{5})+\s*$/.test(q);

            if (!street && (zip || state || cityState || city || multiZip)) {
                // Load the market: this is what dismisses the welcome overlay
                var input = document.getElementById('dbSearchInput');
                var btn   = document.getElementById('dbSearchBtn');
                if (input && btn) { input.value = q; btn.click(); return; }
            }
            goToAddress(q);   // an address: just fly there
        }

        // 3. Compare tray — holds ZIPs for territory comparison.
        var compareZips = [];
        var compareArmed = false;
        function armCompareAdd() {
            compareArmed = !compareArmed;
            var b = document.getElementById('compare-add');
            if (b) b.classList.toggle('armed', compareArmed);
            if (compareArmed) {
                var st = document.getElementById('dbStatus');
                if (st) st.textContent = 'Click a ZIP on the map to add it to the comparison';
            }
        }
        function addCompareZip(zip) {
            if (!/^\d{5}$/.test(String(zip || ''))) return;
            if (compareZips.indexOf(zip) === -1) compareZips.push(zip);
            if (compareZips.length > 4) compareZips.shift();
            compareArmed = false;
            var b = document.getElementById('compare-add');
            if (b) b.classList.remove('armed');
            paintCompare();
        }
        function paintCompare() {
            var tray = document.getElementById('compare-tray');
            var wrap = document.getElementById('compare-chips');
            if (!tray || !wrap) return;
            wrap.innerHTML = '';
            compareZips.forEach(function (z, i) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'cc' + (i === compareZips.length - 1 ? ' on' : '');
                b.textContent = z;
                b.title = 'Remove ' + z;
                b.onclick = function () {
                    compareZips = compareZips.filter(function (x) { return x !== z; });
                    paintCompare();
                };
                wrap.appendChild(b);
            });
            tray.hidden = false;
        }

        // 4. Verdict card — the answer before the numbers. Reads /market-score,
        //    which computes from real data and refuses to score a ZIP with no
        //    population rather than inventing a confident-looking number.
        var verdictReq = 0;
        function renderVerdict(zip) {
            var card = document.getElementById('verdict-card');
            if (!card) return;
            if (!/^\d{5}$/.test(String(zip || ''))) { card.hidden = true; return; }

            var mine = ++verdictReq;
            fetch('/.netlify/functions/market-score?zip=' + encodeURIComponent(zip))
                .then(function (r) { return r.json(); })
                .then(function (d) {
                    if (mine !== verdictReq) return;             // a newer ZIP won
                    if (!d || !d.available) { card.hidden = true; return; }

                    var cls = d.score >= 70 ? 'under' : d.score >= 50 ? 'balanced' : 'served';
                    var circ = 2 * Math.PI * 31;
                    var dash = Math.max(0, Math.min(1, d.score / 100)) * circ;

                    card.innerHTML = '';
                    var ring = document.createElement('div');
                    ring.className = 'ring';
                    ring.innerHTML =
                        '<svg width="74" height="74" viewBox="0 0 74 74">' +
                        '<circle cx="37" cy="37" r="31" fill="none" stroke="var(--hairline-2)" stroke-width="6"></circle>' +
                        '<circle cx="37" cy="37" r="31" fill="none" stroke="var(--a1)" stroke-width="6" stroke-linecap="round"' +
                        ' stroke-dasharray="' + dash.toFixed(1) + ' ' + circ.toFixed(1) + '" transform="rotate(-90 37 37)"></circle></svg>';
                    var inner = document.createElement('span');
                    var sc = document.createElement('span'); sc.className = 'vscore'; sc.textContent = d.score;
                    var cap = document.createElement('span'); cap.className = 'vcap'; cap.textContent = 'OPPORTUNITY';
                    inner.appendChild(sc); inner.appendChild(cap);
                    ring.appendChild(inner);

                    var body = document.createElement('div');
                    body.className = 'vbody';
                    var lab = document.createElement('span');
                    lab.className = 'vlabel ' + cls; lab.textContent = d.label;
                    var find = document.createElement('div');
                    find.className = 'vfind'; find.textContent = d.finding || '';
                    body.appendChild(lab); body.appendChild(find);

                    // Breakdown behind the total: as of 2026-08-19 `providers`
                    // is organizations + individual physicians merged, so this
                    // makes that checkable instead of one opaque number. See
                    // market-score.js's file header for why the merge happened.
                    // DOM methods, not innerHTML -- same rule the Insights tab
                    // follows just above: every string here comes from the API.
                    var m = d.metrics || {};
                    if (m.organizations != null && m.individual_physicians != null) {
                        var supply = document.createElement('div');
                        supply.className = 'vsupply';
                        var b1 = document.createElement('b'); b1.textContent = m.organizations.toLocaleString();
                        var b2 = document.createElement('b'); b2.textContent = m.individual_physicians.toLocaleString();
                        supply.appendChild(b1);
                        supply.appendChild(document.createTextNode(' organizations · '));
                        supply.appendChild(b2);
                        supply.appendChild(document.createTextNode(' individual physicians'));
                        body.appendChild(supply);
                    }

                    // Medicare Advantage vs. Original Medicare split, ZIP-level via
                    // the HUD county crosswalk when available (d.medicare.level ===
                    // 'zip'), else the state-wide aggregate -- see market-score.js.
                    // Absent (not zero, not guessed) until an import has run.
                    if (d.medicare && d.medicare.available) {
                        var medicare = document.createElement('div');
                        medicare.className = 'vmedicare';
                        var b3 = document.createElement('b'); b3.textContent = d.medicare.medicare_advantage_pct + '%';
                        medicare.appendChild(b3);
                        var scopeWord = d.medicare.level === 'zip' ? 'in this ZIP' : 'statewide';
                        medicare.appendChild(document.createTextNode(
                            ' of Medicare beneficiaries ' + scopeWord + ' are on Medicare Advantage (' + d.medicare.as_of + ')'));
                        body.appendChild(medicare);
                    }

                    var src = document.createElement('div');
                    src.className = 'vsrc';
                    src.textContent = 'Sources: ' + (d.sources || []).join(' · ');
                    body.appendChild(src);

                    card.appendChild(ring); card.appendChild(body);
                    // The per-specialty breakdown lives in the Insights tab (dashboard-v3.js).
                    card.hidden = false;
                })
                .catch(function () { card.hidden = true; });
        }

        // 5. Cluster the markers. 1,500 individually-placed pins stacked into an
        //    unreadable pile; this groups them by proximity and only resolves to
        //    individual dots once zoomed in. markercluster is loaded lazily so
        //    the page does not pay for it before a search happens.
        var clusterLib = null;
        function ensureClusterLib() {
            if (window.L && L.markerClusterGroup) return Promise.resolve(true);
            if (clusterLib) return clusterLib;
            clusterLib = new Promise(function (resolve) {
                var css = document.createElement('link');
                css.rel = 'stylesheet';
                css.href = 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css';
                document.head.appendChild(css);
                var js = document.createElement('script');
                js.src = 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js';
                js.onload = function () { resolve(!!(window.L && L.markerClusterGroup)); };
                js.onerror = function () { resolve(false); };   // fall back to plain markers
                document.head.appendChild(js);
            });
            return clusterLib;
        }

        function clusterIcon(cluster) {
            var n = cluster.getChildCount();
            var size = n > 500 ? 74 : n > 100 ? 60 : n > 20 ? 48 : 38;
            var label = size >= 60 ? '<small>PROVIDERS</small>' : '';
            return L.divIcon({
                className: '',
                iconSize: [size, size],
                html: '<div class="pp-cluster" style="width:' + size + 'px;height:' + size + 'px;font-size:' +
                      Math.round(size * 0.26) + 'px">' + n + label + '</div>'
            });
        }

