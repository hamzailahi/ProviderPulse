// dashboard-ai.js: part 8 of 8 of the market dashboard's own script (the search box's routing, the compare tray and map clusters).
// Moved verbatim out of index.html on 2026-12-15 (UX plan 3.5). These are plain scripts that share
// one global scope, loaded in order by index.html: a top-level statement here can use only what
// this part or an earlier one defines, so keep load-time code below the definitions it calls.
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

