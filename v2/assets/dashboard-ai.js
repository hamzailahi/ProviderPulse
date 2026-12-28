// dashboard-ai.js: part 8 of 8 of the market dashboard's own script (the search box's routing and map clusters).
// Moved verbatim out of index.html on 2026-12-15 (UX plan 3.5). These are plain scripts that share
// one global scope, loaded in order by index.html: a top-level statement here can use only what
// this part or an earlier one defines, so keep load-time code below the definitions it calls.
        // 1b. UNIFIED OMNIBAR.
        //     There were two search boxes doing different jobs: this one only
        //     geocoded and panned, while the box that actually loads clinics was
        //     buried in the filter rail. Typing a ZIP up here moved the map and
        //     left the welcome screen up, which reads as "search is broken".
        //     One input now routes by what was typed.
        var omniRun = 0;
        function omniSearch(raw) {
            var q = Places.proper(raw, COUNTY_NAMES);     // the place's own name, everywhere it is shown
            if (!q) return;
            var asked = ++omniRun, was = searchRun;      // a search made during a lookup wins
            var street     = /^\d+\s+\S/.test(q);                       // "304 Majestic Trail"
            var zip        = /^\d{5}$/.test(q);
            var state      = /^[A-Za-z]{2}$/.test(q);
            var cityState  = /^[A-Za-z .'-]+,\s*[A-Za-z]{2}$/.test(q);
            var city       = /^[A-Za-z .'-]{3,}$/.test(q);
            var multiZip   = /^\s*\d{5}(\s*,\s*\d{5})+\s*$/.test(q);

            var input = document.getElementById('dbSearchInput');
            var btn   = document.getElementById('dbSearchBtn');
            function load() { input.value = q; btn.click(); }
            if (Places.within(q)) { load(); return; }
            // "Queens, New York City" and "Shelby County, Tennessee" name an area too, whatever their commas.
            var place = !street && !/\d/.test(q) && (Places.fixed(q, COUNTY_NAMES) || /, [A-Z]{2}$/.test(Places.tidy(q)) ||
                q.split(',').every(function (one) { return Places.fixed(one, COUNTY_NAMES); }));     // "Brooklyn, Queens"
            if (!street && (zip || state || cityState || city || multiZip || place)) {
                // Load the market: this is what dismisses the welcome overlay
                if (input && btn) { load(); return; }
            }
            // "Midtown, Memphis" is a neighborhood; "Broadway, Nashville" is a street, and stays an address.
            if (!street && !/\d/.test(q) && q.indexOf(',') > 0) {
                findPlace(q).then(function (p) { if (asked !== omniRun || was !== searchRun) return; if (p && (p.failed || p.zips && p.zips.length)) load(); else goToAddress(q); });
                return;
            }
            goToAddress(q);   // an address: just fly there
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
                setTimeout(function () { resolve(false); }, 10000);      // pins wait for it, but not for ever
                document.head.appendChild(js);
            });
            return clusterLib;
        }

        // Five digits run over the ring: 20,456 is "20k" there and whole in the tooltip.
        function shortCount(n) { return n < 10000 ? n.toLocaleString() : Math.floor(n / 1000) + 'k'; }
        function clusterIcon(cluster) {
            var n = cluster.getChildCount();
            // White on a dark slate at 13 px or more (contrast 12 to 1), and small
            // enough to leave the ZIP colors readable (2026-12-23).
            var size = n > 999 ? 54 : n > 500 ? 46 : n > 100 ? 40 : n > 20 ? 34 : 30;
            // The ring shows which provider groups are inside, in the key's colors.
            var by = {}, total = 0, from = 0;
            cluster.getAllChildMarkers().forEach(function (m) { (m.ppColors || []).forEach(function (c) { by[c] = (by[c] || 0) + 1; total++; }); });
            var ring = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; }).map(function (c) {
                var to = from + by[c] / total * 100, part = c + ' ' + from.toFixed(1) + '% ' + to.toFixed(1) + '%'; from = to; return part;
            }).join(',');
            return L.divIcon({
                className: 'pp-cl',
                iconSize: [size, size],
                html: '<div class="pp-cluster" title="' + n.toLocaleString() + ' addresses here. Click to zoom in." style="width:' + size + 'px;height:' + size + 'px' + (ring ? ';--ring:conic-gradient(' + ring + ')' : '') + '">' + shortCount(n) + '</div>'
            });
        }

