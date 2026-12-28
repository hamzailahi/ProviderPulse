// dashboard-bigarea.js: places as ZIPs, and areas with more listings than the map can hold (2026-12-28).
// A plain script like the other parts: it shares their global scope, and is loaded after dashboard-zips.js.
//
// Until now such an area loaded 25,000 clinicians and stopped, an arbitrary quarter of Manhattan's.
// Now nothing is ever shown in part:
//   - every ZIP is one circle with its full count (listing_counts_zip), and the key uses the same counts;
//   - zoomed in to a few ZIPs, those ZIPs' listings are loaded whole and drawn as pins;
//   - with a specialty or exact type chosen, only those codes are loaded, for every ZIP.
        const AREA_HOLD = 25000;         // listings loaded at once
        const VIEW_HOLD = 12000;         // zoomed in: every ZIP in view, when together they have no more than this
        const VIEW_FEW = 3;              // or when no more than this many are in view, up to AREA_HOLD. Close up, the ones nearest the middle

        // The area being shown by counts, or null. zips: every ZIP; counts: ListingCounts;
        // codes: the Set whose listings are loaded for every ZIP; picked: those rows;
        // full: ZIP -> all its rows; shown: the ZIPs drawn as pins and not as a circle.
        let bigArea = null, nextBig = null;
        let areaInfo = null;             // { name, zips, near } for a place turned into ZIPs, fitted on the map or not
        let nextInfo = null;
        let searchRun = 0;               // a slower, earlier search never replaces a later one
        let bigTally = null;             // what renderMap last drew as circles

        const zip5 = v => String(v || '').trim().split('-')[0].padStart(5, '0');
        const typeName = code => { const e = TaxonomyMap.get(code); return e ? e.displayName : ''; };
        const kindOf = (() => {
            const seen = {};
            return code => {
                if (code in seen) return seen[code];
                const e = TaxonomyMap.has(code) ? TaxonomyMap.get(code) : null;
                return seen[code] = e && { name: e.displayName, on: e.showOnMap, key: groupingKey(e), c: groupingKey(e, false), i: groupingKey(e, true) };
            };
        })();

        // ---- reading -----------------------------------------------------------------
        async function readRows(path, opts) {
            try {
                const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: Object.assign({ 'apikey': SUPABASE_KEY, 'Accept': 'application/json' }, opts && opts.count ? { 'Prefer': 'count=exact' } : {}), signal: AbortSignal.timeout(12000) });
                const rows = r.ok ? await r.json() : null;
                if (!Array.isArray(rows)) return null;
                const all = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
                return { rows, total: all ? Number(all[1]) : null };
            } catch (e) { return null; }
        }
        const countPage = path => readRows(path, { count: /offset=0$/.test(path) });
        const GEO = 'https://api.maptiler.com/geocoding/';
        async function geo(path) {
            try {
                const r = await fetch(`${GEO}${path}&key=${MAPTILER_KEY}`, { signal: AbortSignal.timeout(4000) });
                const d = r.ok ? await r.json() : null;
                return (d && d.features) || null;
            } catch (e) { return null; }
        }
        const placeAsked = {};
        // Kept only when it was answered: a failure is asked again.
        function findPlace(q) {
            const key = q.toLowerCase();
            return placeAsked[key] || (placeAsked[key] = Places.find(q, {
                counties: COUNTY_NAMES,
                get: async path => { const r = await readRows(path); return r && r.rows; },
                geocode: async t => { const f = await geo(encodeURIComponent(t) + '.json?country=us&limit=5&language=en&autocomplete=false'); if (!f) delete placeAsked[key]; return f; },
                zipAt: async at => { const f = await geo(`${at[1]},${at[0]}.json?types=postal_code&limit=1`); return f && f[0] && /^\d{5}$/.test(f[0].text) ? f[0].text : null; }
            }).then(p => { if (p && p.failed) delete placeAsked[key]; return p; }, () => { delete placeAsked[key]; return null; }));
        }

        // Every listing of these ZIPs, of these codes only when given, from the three tables.
        // counts says how many to expect, so each request is a piece that fits in one answer.
        // Second offices are not counted there, so those are paged. Like fetchProviderRows,
        // a table with a missing piece is named in .failed.
        async function loadListings(zips, codes, counts, onProgress) {
            const list = codes ? `&taxonomy_code=in.(${[...codes].join(',')})` : '';
            const out = [], failed = new Set(), jobs = [];
            const bySrc = { clinic: 'c', individual: 'i' };
            PROVIDER_SOURCES.forEach(src => {
                const parts = bySrc[src.src] ? ListingCounts.parts(counts, zips, codes, bySrc[src.src])
                    : zips.reduce((g, z, i) => { if (i % 25 === 0) g.push({ zips: [], pages: 1 }); g[g.length - 1].zips.push(z); return g; }, []);
                parts.forEach(p => { for (let i = 0; i < p.pages; i++) jobs.push({ src, zips: p.zips, page: i, last: i === p.pages - 1 }); });
            });
            await ListingCounts.run(jobs, async job => {
                const forms = [...new Set(job.zips.flatMap(z => [z, String(parseInt(z, 10))]))].join(',');
                // The last page expected goes on until one comes back short.
                for (let at = job.page * 1000; ; at += 1000) {
                    const path = `${job.src.table}?zip=in.(${forms})${list}&select=${job.src.select}&limit=1000&offset=${at}`;
                    const r = await readRows(path) || await readRows(path);
                    if (!r) { failed.add(job.src.table); return; }
                    r.rows.forEach(x => { x._src = job.src.src; out.push(x); });
                    if (onProgress) onProgress(out.length);
                    if (!job.last || r.rows.length < 1000) return;
                }
            });
            out.failed = [...failed]; out.capped = [];
            return out;
        }

        // ---- opening an area -----------------------------------------------------------
        const areaWords = info => info.ring ? info.name : `${info.name} (${info.zips.length.toLocaleString()} ZIP${info.zips.length === 1 ? '' : 's'})`;
        const listWords = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
        // What the person should know about how the place was read.
        function placeNote(info) {
            if (!info || !info.near) return ['', ''];
            return [`The map service gives a center for ${info.name} and no edges, so this is the ZIP that holds the center and its close neighbors: ${listWords(info.zips)}. To change it, search the ZIPs you want, with commas between them.`,
                `${info.name}: ZIP${info.zips.length === 1 ? '' : 's'} ${listWords(info.zips)}`];
        }
        // One short line, and the rest behind Details: how the place was read, and what the counts hold.
        function areaNote(info, big) {
            const [note, line] = placeNote(info);
            if (!big) return [note, line];
            const d = new Date(big.counts.asOf), day = isNaN(d) ? '' : ' as of ' + d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
            const lost = big.zips.reduce((n, z) => n + (big.counts.zips[z].at ? 0 : bigCount(big, null, [z])), 0);
            return [[`The circles and the map key count every listing${day}. Where ZIPs are close together one circle counts several, and it splits as you zoom in. They leave out organizations' second offices, which are added once you zoom in or choose a specialty.`,
                lost ? `${lost.toLocaleString()} listing${lost === 1 ? ' is' : 's are'} in ZIPs with no known place on the map: counted in the key, with no circle.` : '', note].filter(Boolean).join(' '),
                line || `Full counts${day}`];
        }
        const FIRST_HOLD = 2000;
        function hideCover() {
            document.getElementById('welcome-overlay').style.opacity = '0';
            setTimeout(() => document.getElementById('welcome-overlay').style.display = 'none', 500);
        }

        // Shows the listings of these ZIPs, or their counts when there are too many. Returns
        // false when the counts did not load, and nothing was shown.
        async function openArea(info, counts, run) {
            const statusEl = document.getElementById('dbStatus');
            const now = () => run === searchRun, called = info.name || 'these ZIPs';
            statusEl.textContent = `Counting the providers in ${called}...`;
            counts = counts || await ListingCounts.load(ListingCounts.zipFilters(info.zips), countPage, (n, all) => { if (now() && all) statusEl.textContent = `Counting the providers in ${called}: ${Math.min(99, Math.round(n / all * 100))}%...`; });
            if (!now()) return true;
            if (!counts) return false;
            const zips = Object.keys(ListingCounts.fill(counts, info.zips).zips).sort();
            if (!zips.length) { statusEl.textContent = 'No providers found'; return true; }
            const [note, line] = placeNote(info);
            nextInfo = info.name ? info : null;
            const demographics = demographicsByZip([...new Set(zips.flatMap(z => [z, String(parseInt(z, 10))]))]);

            if (counts.n <= AREA_HOLD) {
                const rows = await loadListings(zips, null, counts, n => { if (now()) statusEl.textContent = `Loaded ${n.toLocaleString()} providers...`; });
                const dem = await demographics;
                if (!now()) return true;
                if (!rows.length) { statusEl.textContent = rows.failed.length ? 'The directory did not answer in time. Try again.' : 'No providers found'; return true; }
                setLoadWarning([loadWarningFor(rows), note].filter(Boolean).join(' '), loadLineFor(rows) || line);
                countWhenDrawn(rows);
                hideCover();
                oneCity = !info.state && !info.many;
                await processData(listingRows(rows, dem));
                if (now()) drawRing(info);
                return true;
            }

            const big = { counts, zips, codes: null, picked: [], full: new Map(), shown: new Set(), asked: '', failedAt: 0 };
            // A specialty already chosen: its listings are what was asked for, so they come first.
            const spec = window.ppSpecialty && window.ppSpecialty.chosen(), types = window.ppSpecialty && window.ppSpecialty.types && window.ppSpecialty.types();
            const codes = types ? new Set(types.codes) : spec ? new Set(TaxonomyMap.codesFor(spec)) : null;
            const wanted = codes ? bigCount(big, codes) : 0;
            // A whole state's cardiologists take half a minute: the counts and colors come first then,
            // and the listings as they do when a specialty is chosen on an open map (bigAsk).
            if (wanted && wanted <= FIRST_HOLD) {
                const rows = await loadListings(zips, codes, counts, n => { if (now()) statusEl.textContent = `Loaded ${n.toLocaleString()} of about ${wanted.toLocaleString()} listings...`; });
                if (!now()) return true;
                if (!rows.failed.length) { big.codes = codes; big.picked = rows.map(bigRow); }
                else { big.failedAt = Date.now(); }
            }
            const dem = await demographics;
            if (!now()) return true;
            if (codes) window.ppEveryone = false;
            setLoadWarning(...areaNote(info, big));
            countWhenDrawn({ failed: [], capped: [] });
            hideCover();
            oneCity = !info.state && !info.many;
            nextBig = big;
            // One row for each ZIP, with its census figures and no address.
            await processData(zips.map(z => {
                const row = { 'ZIP Code': z, 'State': ZipState.stateOf(z) || '' }, d = dem[z] || dem[String(parseInt(z, 10))] || {};
                Object.keys(d).forEach(k => { if (!NOT_FIGURES.has(k)) row[k] = d[k]; });
                return row;
            }));
            if (now()) drawRing(info);
            return true;
        }

        function drawRing(info) {
            if (!info.ring) return;
            drawCircle(info.ring.at, info.ring.miles);
            if (window.ppRingDrawn) window.ppRingDrawn(info.ring.miles);
            sayCount((countNote && countNote.label) || 'every', partLoaded);
        }
        // "within 5 miles of Upper East Side": the ZIPs that reach into the circle load, and the
        // circle keeps the listings inside it. The answer is for the ZIP at its center.
        async function openWithin(ring, run) {
            const statusEl = document.getElementById('dbStatus'), now = () => run === searchRun, zip = /^\d{5}$/.test(ring.of) ? ring.of : '';
            statusEl.textContent = `Finding ${ring.of}...`;
            const box = (at, mi) => { const a = mi / 69, o = a / Math.cos(at[0] * Math.PI / 180); return `lat=gte.${(at[0] - a).toFixed(4)}&lat=lte.${(at[0] + a).toFixed(4)}&lon=gte.${(at[1] - o).toFixed(4)}&lon=lte.${(at[1] + o).toFixed(4)}`; };
            let at = null, failed = false;
            if (zip) { const r = await readRows(`zip_geo?zip=eq.${zip}&select=lat,lon&limit=1`); failed = !r; if (r && r.rows[0]) at = [Number(r.rows[0].lat), Number(r.rows[0].lon)]; }
            if (!at && !failed) { const f = await geo(encodeURIComponent(ring.of) + '.json?country=us&limit=5&language=en&autocomplete=false'); failed = !f; at = zip ? null : Places.centerOf(ring.of, f); }
            if (!now()) return;
            if (!at) { statusEl.textContent = failed ? 'The map service did not answer in time. Try again.' : `We can\u2019t search around \u201c${ring.of}\u201d: the map service did not find it.`; return; }
            const [near, home] = await Promise.all([
                (async () => { const all = []; for (let o = 0; o < 10000; o += 1000) { const r = await readRows(`zip_geo?${box(at, ring.miles + 27)}&select=zip,lat,lon&order=zip&limit=1000&offset=${o}`); if (!r) return null; all.push(...r.rows); if (r.rows.length < 1000) break; } return all; })(),
                zip || geo(`${at[1]},${at[0]}.json?types=postal_code&limit=1`).then(f => f && f[0] && /^\d{5}$/.test(f[0].text) ? f[0].text : '')]);
            if (!now()) return;
            const zips = near && Places.ringZips(at, ring.miles, near);
            if (!zips) { statusEl.textContent = 'The directory did not answer in time. Try again.'; return; }
            if (!zips.length) { statusEl.textContent = 'No providers found'; return; }
            const info = { name: `within ${ring.miles.toLocaleString()} mile${ring.miles === 1 ? '' : 's'} of ${ring.of}`, at: Object.fromEntries(near.map(z => [zip5(z.zip), [Number(z.lat), Number(z.lon)]])), zips, many: true, home: home || zips[0], ring: { at, miles: ring.miles } };
            if (!await openArea(info, null, run)) statusEl.textContent = 'The directory did not answer in time. Try again, or search a ZIP.';
        }

        // A named place. false: it is not one, and the city field should be searched.
        async function openPlaceByName(q, run) {
            const statusEl = document.getElementById('dbStatus');
            const p = await findPlace(q);
            if (run !== searchRun) return true;
            if (!p) return false;
            if (p.ask) { statusEl.textContent = p.ask; return true; }
            if (p.failed) { statusEl.textContent = `The ZIPs of ${p.name} did not load. Try again.`; return true; }
            if (!p.zips.length) return false;
            if (!await openArea(p, null, run)) statusEl.textContent = 'The directory did not answer in time. Try again, or search a ZIP.';
            return true;
        }
        // Is a neighborhood's name also its mailing city? Then the city field finds it whole
        // ("Dorchester, MA"), and stays the search. "Hollywood, CA" finds 137 of thousands. Judged
        // by the ZIP that holds its center: the ZIPs beside Roxbury hold Boston's biggest hospitals.
        async function fewOf(rows, place) {
            const counts = await ListingCounts.load(ListingCounts.zipFilters(place.zips), countPage);
            const home = counts && counts.zips[place.zips[0]];
            return counts && counts.n && (!rows.length || (home && rows.length < home.n * 0.25)) ? counts : null;
        }

        // ---- what is on the map ----------------------------------------------------------
        // Listings of these codes (null for all) that the map shows, of the kinds switched on.
        function bigCount(big, codes, zips) {
            let n = 0;
            (zips || big.zips).forEach(z => ['c', 'i'].forEach(s => { const by = big.counts.zips[z][s]; for (const k in by) if ((!codes || codes.has(k)) && (kindOf(k) || {}).on) n += by[k]; }));
            return n;
        }
        // The codes chosen by a specialty or by exact type, or null for everyone.
        function chosenCodes() {
            if (!bigArea || (!specialtyCodeSet && selectedTaxonomies.size >= taxonomies.size)) return null;
            return new Set([...bigArea.names.keys()].filter(k => (!specialtyCodeSet || specialtyCodeSet.has(k)) && (!selectedTaxonomies.size || selectedTaxonomies.has(bigArea.names.get(k)))));
        }
        const bigHas = codes => !!codes && !!bigArea.codes && [...codes].every(k => bigArea.codes.has(k));
        // A listing in the shape the map reads. Its type is named by its code, as the
        // filter list is here: a few carry an older name.
        function bigRow(c) {
            const r = listingRows([c], {})[0];
            r['Primary Taxonomy'] = typeName(c.taxonomy_code) || r['Primary Taxonomy'];
            return r;
        }
        // groupedData for this area: ZIPs drawn as pins, then the chosen codes everywhere else.
        function bigGroups() {
            groupedData = {};
            const add = r => {
                const lat = parseFloat(r['Latitude']), lng = parseFloat(r['Longitude']), addr = r['Primary Practice Address'].trim();
                if (!addr) return;
                let key = addr, g = groupedData[key];
                // Two towns can both have a 100 Broadway.
                if (g && zip5(g.practices[0]['ZIP Code']) !== zip5(r['ZIP Code'])) g = groupedData[key = addr + ', ' + zip5(r['ZIP Code'])];
                if (!g) g = groupedData[key] = { practices: [], lat: null, lng: null };
                if (!isNaN(lat) && !isNaN(lng)) { g.lat = lat; g.lng = lng; }
                g.practices.push(r);
            };
            bigArea.shown.forEach(z => bigArea.full.get(z).forEach(add));
            bigArea.picked.forEach(r => { if (!bigArea.shown.has(zip5(r['ZIP Code']))) add(r); });
        }
        // Called by processData once the last area is cleared.
        function startBig() {
            bigArea = nextBig; areaInfo = nextInfo; nextBig = nextInfo = null; bigTally = null;
            if (bigArea) bigNames();
        }
        function bigNames() {
            const names = bigArea.names = new Map();
            bigArea.zips.forEach(z => ['c', 'i'].forEach(s => Object.keys(bigArea.counts.zips[z][s]).forEach(k => { const e = kindOf(k); if (e && !names.has(k)) names.set(k, e.name); })));
            names.forEach((name, k) => { taxonomies.add(name); const g = GROUPING_BY_KEY[kindOf(k).key]; if (g) taxonomyColors[name] = g.color; });
        }
        const bigPoints = () => bigArea.zips.map(z => bigArea.counts.zips[z].at).filter(Boolean);

        // Whether ZIPs are circles now, and what is chosen.
        function bigView() {
            if (!bigArea) return null;
            const codes = chosenCodes();
            return { codes, circles: window.ppEveryone || !codes || !bigHas(codes) };
        }
        // Circles, and the key's numbers: from the same counts whether a ZIP is a circle or pins.
        function drawBig(view, groupingCounts, keyTotals) {
            const drawn = [], srcs = [['c', 'clinic'], ['i', 'individual']].filter(x => selectedSources.has(x[1]));
            let n = 0; const who = { c: 0, i: 0 };
            const lone = window.ppEveryone ? null : view.codes;
            if (view.circles) keyTotals.picked = 0;
            keyTotals.all = 0;
            bigArea.zips.forEach(z => {
                const c = bigArea.counts.zips[z];
                if (searchCircle && circleCenter && (!c.at || map.distance(circleCenter, L.latLng(c.at)) > circleRadiusMiles * 1609.34)) return;
                const colors = {}; let here = 0;
                srcs.forEach(([s]) => {
                    for (const k in c[s]) {
                        const e = kindOf(k);
                        if (!e || !e.on) continue;
                        keyTotals.all += c[s][k];
                        const mine = !view.codes || view.codes.has(k);
                        if (!view.circles) continue;
                        if (mine) keyTotals.picked += c[s][k];
                        if (lone && !mine) continue;
                        groupingCounts[e[s]] = (groupingCounts[e[s]] || 0) + c[s][k];
                        if (hiddenGroupings.has(e[s])) continue;
                        const col = (GROUPING_BY_KEY[e.key] || {}).color || '#3b82f6';
                        colors[col] = (colors[col] || 0) + c[s][k]; here += c[s][k]; who[s] += c[s][k];
                    }
                });
                n += here;
                if (!view.circles || !here || bigArea.shown.has(z)) return;
                if (!c.at) return;     // areaNote says how many
                drawn.push({ zip: z, at: c.at, n: here, colors });
            });
            // Once they are loaded, the listings say how many, without second offices.
            if (view.circles && bigHas(view.codes)) keyTotals.picked = bigArea.picked.filter(r => r._src !== 'secondary' && r['Primary Practice Address'].trim() && selectedSources.has(r._src) && view.codes.has(r['Taxonomy Code']) && (kindOf(r['Taxonomy Code']) || {}).on).length;
            bigTally = view.circles ? { n, i: who.i, o: who.c, circles: drawn.length, per: Object.fromEntries(drawn.map(d => [d.zip, d.n])) } : null;
            bigArea.drawn = drawn.sort((a, b) => b.n - a.n);
            placeCircles();
        }
        // One circle for each ZIP, and one for several where theirs would touch at this zoom
        // (2026-12-28): Manhattan's one-building ZIPs covered the big circles and most had no
        // room for a number. Every circle now shows its count, and splits as the map zooms in.
        function placeCircles() {
            markers = markers.filter(m => { if (m.zipCircle) map.removeLayer(m); return !m.zipCircle; });
            const zoom = map.getZoom(), list = CircleMerge.merge((bigArea.drawn || []).map(d => { const p = map.project(d.at, zoom); return { x: p.x, y: p.y, n: d.n, colors: d.colors, zips: [d.zip], pts: [d.at] }; }));
            list.forEach((d, i) => {
                const one = d.zips.length === 1, name = one ? 'ZIP ' + d.zips[0] : d.zips.length.toLocaleString() + ' ZIPs', count = `${d.n.toLocaleString()} listing${d.n === 1 ? '' : 's'}`;
                const m = L.marker(map.unproject([d.x, d.y], zoom), { icon: zipCircle(d, Math.round(d.r * 2)), zIndexOffset: i * 10, keyboard: true, alt: `${name}: ${count}. Zoom in.` });
                m.bindTooltip(`${name}: ${count}`, { direction: 'top', offset: [0, -10], opacity: 0.9 });
                m.on('click', () => openCircle(d));
                m.zipCircle = d.zips.join();
                m.addTo(map);
                markers.push(m);
            });
        }
        // A ZIP opens on its listings. Several open far enough to come apart.
        function openCircle(d) {
            const z = map.getZoom();
            if (d.zips.length === 1) { centerMap(d.pts[0], Math.max(z + 2, 14)); return; }
            fitMap(d.pts, { maxZoom: 15 });
            if (map.getZoom() <= z) centerMap(map.unproject([d.x, d.y], z), Math.min(z + 2, 18));
        }
        function zipCircle(d, size) {
            let from = 0;
            const ring = Object.keys(d.colors).sort((a, b) => d.colors[b] - d.colors[a]).map(c => { const to = from + d.colors[c] / d.n * 100, p = `${c} ${from.toFixed(1)}% ${to.toFixed(1)}%`; from = to; return p; }).join(',');
            return L.divIcon({ className: 'pp-cl pp-zc', iconSize: [size, size],
                html: `<div class="pp-cluster" style="width:${size}px;height:${size}px;--ring:conic-gradient(${ring})">${CircleMerge.words(d.n)}</div>` });
        }
        // Where the map opens: on the ZIPs that hold nine listings in ten, when that is closer
        // than the whole area. The rest is a short drag away, and its circles are drawn.
        function bigFit() {
            const all = bigPoints(), z = bigArea.counts.zips;
            // With a specialty on, on the ZIPs that hold it.
            const s = window.ppSpecialty, spec = s && s.chosen(), types = s && s.types();
            const codes = window.ppEveryone ? null : types ? new Set(types.codes) : spec ? new Set(TaxonomyMap.codesFor(spec)) : null, num = k => (codes && codes.size ? ListingCounts.of(z[k], codes, 'c') + ListingCounts.of(z[k], codes, 'i') : z[k].n);
            const list = bigArea.zips.filter(k => z[k].at).map(k => ({ at: z[k].at, n: num(k) })).filter(x => x.n);
            return areaPoints(MapFit.bulk(list, map.getSize().x < 500 ? 0.75 : 0.85) || all);
        }

        // The line on the map. It says what a circle is, and how to see the listings.
        function bigSay(label) {
            const view = bigView(), t = bigTally, where = mapPlaceWords();
            const what = !window.ppEveryone && !!view.codes;
            const has = whoWords({ i: t.i, o: t.o, s: 0 }) + (what ? ofWhat(label === 'every' ? 'matching' : label) : '');
            if (bigArea.busy) return `Loading the listings: ${has} ${inPlace(where)}…`;
            const shown = [...bigArea.shown];
            if (shown.length) return `Every listing in ${shown.length === 1 ? 'ZIP ' + shown[0] : 'the ' + shown.length + ' ZIPs ' + (bigArea.someInView ? 'nearest the middle' : 'in view')} is on the map. The other ZIPs ${inPlace(where)} are counted in the circles.`;
            const tooMany = what && t.n > AREA_HOLD;
            return `${has} ${searchCircle ? 'in the ZIPs centered inside your circle' : inPlace(where)}.${window.innerWidth <= 768 ? '' : ' A circle adds up the ZIPs under it.'} Zoom in${tooMany || what || window.innerWidth <= 768 ? '' : ' or choose a specialty'} to see the listings.`;
        }

        // ---- loading listings when they are asked for ----------------------------------------
        // After each redraw: a specialty or type was chosen and its listings are not here yet.
        let bigTimer = null;
        function bigAsk() {
            clearTimeout(bigTimer);
            bigTimer = setTimeout(() => { loadPicked(); showInView(); }, 150);
        }
        async function loadPicked() {
            const big = bigArea, codes = big && chosenCodes();
            if (!codes || !codes.size || bigHas(codes)) return;
            const n = bigCount(big, codes), key = [...codes].sort().join();
            if (!n || n > AREA_HOLD || big.asked === key || Date.now() - big.failedAt < 4000) return;
            const mine = big.pickRun = (big.pickRun || 0) + 1;
            big.asked = key; big.busy = true;
            sayCount((countNote && countNote.label) || 'matching');
            const rows = await loadListings(big.zips, codes, big.counts);
            if (big !== bigArea || big.pickRun !== mine) return;     // another area, or another choice
            big.asked = ''; big.busy = false;
            if (rows.failed.length) { big.failedAt = Date.now(); bigFailed(); renderMap(); return; }
            big.codes = codes; big.picked = rows.map(bigRow);
            bigGroups(); renderMap(); bigChanged();
        }
        function bigFailed() {
            if (window.Track) { try { Track.error('dashboard', 'load_partial'); } catch (e) {} }
            setLoadWarning('The listings did not load in time, so the map still shows a count for each ZIP. Move the map or choose the specialty again to try once more.', 'The listings did not load. The counts are whole.');
        }
        function bigChanged() {
            if (loadNote.line === 'The listings did not load. The counts are whole.') setLoadWarning(...areaNote(areaInfo, bigArea));
            if (window.ppListingsChanged) window.ppListingsChanged();
        }

        // Zoomed in to a few ZIPs, those are loaded whole. Zoomed out again, they are circles.
        function zipsToShow() {
            const b = map.getBounds(), c = map.getCenter(), z = bigArea.counts.zips;
            let inView = bigArea.zips.filter(k => z[k].at && b.contains(z[k].at));
            const from = k => map.distance(c, z[k].at);
            if (!inView.length && map.getZoom() >= 13) inView = bigArea.zips.filter(k => z[k].at).sort((x, y) => from(x) - from(y)).slice(0, 1);
            const total = inView.reduce((t, k) => t + z[k].n, 0);
            const few = inView.length <= VIEW_FEW;
            bigArea.someInView = false;
            if (total > VIEW_HOLD && !few && map.getZoom() < 14) return [];
            // Whole ZIPs only, the nearest to the middle first. That one always fits: the largest has 21,000.
            let room = few ? AREA_HOLD : VIEW_HOLD;
            const list = [];
            for (const k of inView.sort((x, y) => from(x) - from(y))) { if (list.length && z[k].n > room) break; room -= z[k].n; list.push(k); }
            bigArea.someInView = list.length < inView.length;
            return list;
        }
        map.on('zoomend', () => { if (bigArea && bigTally) placeCircles(); });
        map.on('moveend', () => { if (bigArea) bigAsk(); });
        async function showInView() {
            const big = bigArea, view = big && bigView();
            if (!view || !view.circles || big.busy) return;
            const want = zipsToShow(), same = want.length === big.shown.size && want.every(z => big.shown.has(z));
            const list = want.join();
            if (big.viewWant === list) return;                      // on its way
            const mine = big.viewRun = (big.viewRun || 0) + 1;      // an older view's listings are no longer wanted
            const had = big.viewWant; big.viewWant = '';
            if (same) { if (had) sayCount((countNote && countNote.label) || 'every'); return; }
            const need = want.filter(z => !big.full.has(z));
            if (need.length) {
                if (Date.now() - big.failedAt < 4000) return;
                big.viewWant = list;
                document.getElementById('dbStatus').textContent = `Loading every listing in ${need.length === 1 ? 'ZIP ' + need[0] : need.length + ' ZIPs'}…`;
                const rows = await loadListings(need, null, big.counts);
                if (big !== bigArea || mine !== big.viewRun) return;
                big.viewWant = '';
                if (rows.failed.length) { big.failedAt = Date.now(); bigFailed(); renderMap(); return; }
                need.forEach(z => big.full.set(z, []));
                rows.forEach(r => { const l = big.full.get(zip5(r.zip)); if (l) l.push(bigRow(r)); });
            }
            big.shown = new Set(want);
            // Keep what is on the map and a little more.
            let kept = 0;
            [...big.full.keys()].reverse().forEach(z => { kept += big.full.get(z).length; if (kept > AREA_HOLD * 2 && !big.shown.has(z)) big.full.delete(z); });
            bigGroups(); renderMap(); bigChanged();
        }

        // ---- neighbors ------------------------------------------------------------------------
        // Adds ZIPs to the area by count when the whole is too much to load. True when it did.
        async function growBig(more, loaded) {
            const area = bigArea ? [] : [...zipsWithClinics].map(zip5).concat([...neighborZipSet]);
            const add = [...new Set(more.map(zip5).concat(area))].filter(z => !bigArea || !bigArea.counts.zips[z]);
            if (!bigArea && more.length < 2) return false;
            const was = bigArea;
            const extra = await ListingCounts.load(ListingCounts.zipFilters(add), countPage);
            if (!extra || was !== bigArea) return false;      // not loaded, or another area was opened
            if (!bigArea) {
                if (extra.n <= AREA_HOLD * 1.5 && loaded + more.reduce((t, z) => t + ((extra.zips[zip5(z)] || {}).n || 0), 0) <= AREA_HOLD * 1.5) return false;
                bigArea = { counts: extra, zips: [], codes: null, picked: [], full: new Map(), shown: new Set(), asked: '', failedAt: 0 };
                groupedData = {}; partLoaded = false;
            } else { bigArea.counts = ListingCounts.join(bigArea.counts, extra); bigArea.pickRun = (bigArea.pickRun || 0) + 1; bigArea.asked = ''; bigArea.busy = false; bigArea.codes = null; bigArea.picked = []; bigGroups(); }
            bigArea.zips = Object.keys(ListingCounts.fill(bigArea.counts, add).zips).sort();
            bigNames();
            setLoadWarning(...areaNote(null, bigArea));
            return true;
        }

        // ---- the other ways into a big area ------------------------------------------------------
        // A state, by the first digits of its ZIPs. False when it is small enough to load, or the counts did not come.
        async function openState(code, run) {
            const statusEl = document.getElementById('dbStatus');
            const ranges = ZipState.ranges(code);
            if (!ranges.length) return false;
            statusEl.textContent = `Counting the providers in ${Places.proper(code)}...`;
            const counts = await ListingCounts.load(ListingCounts.rangeFilters(ranges), countPage, (n, all) => { if (run === searchRun && all) statusEl.textContent = `Counting the providers in ${Places.proper(code)}: ${Math.min(99, Math.round(n / all * 100))}%...`; });
            if (run !== searchRun) return true;
            if (!counts) return false;
            Object.keys(counts.zips).forEach(z => { if (ZipState.stateOf(z) !== code) { counts.n -= counts.zips[z].n; delete counts.zips[z]; } });
            if (counts.n <= AREA_HOLD) return false;
            return openArea({ name: Places.proper(code), zips: Object.keys(counts.zips), state: true }, counts, run);
        }
        // A search that filled a table: the same place by counts, from the ZIPs of its organizations.
        async function openCapped(name, rows, run) {
            const named = {};
            rows.forEach(r => { if (r._src === 'clinic') { const z = zip5(r.zip); named[z] = (named[z] || 0) + 1; } });
            const zips = Object.keys(named).filter(z => /^\d{5}$/.test(z) && named[z] >= 3);
            const counts = zips.length ? await ListingCounts.load(ListingCounts.zipFilters(zips), countPage) : null;
            if (run !== searchRun) return true;
            if (!counts) return false;
            const all = {};
            zips.forEach(z => { all[z] = ListingCounts.of(counts.zips[z], null, 'c'); });
            const keep = Places.cityZips(named, all), out = { zips: {}, n: 0, asOf: counts.asOf };
            keep.forEach(z => { if (counts.zips[z]) { out.zips[z] = counts.zips[z]; out.n += counts.zips[z].n; } });
            return out.n ? openArea({ name, zips: Object.keys(out.zips), many: true }, out, run) : false;
        }
        // "Brooklyn, Queens": when every one is a list of ZIPs, they are one area.
        async function openSeveral(list, run) {
            const found = await Promise.all(list.map(q => Places.fixed(q, COUNTY_NAMES) ? findPlace(q) : null));
            if (run !== searchRun) return true;
            if (!found.some(Boolean)) return false;
            const bad = found.find(p => p && (p.failed || p.ask));
            if (bad) { document.getElementById('dbStatus').textContent = bad.ask || `The ZIPs of ${bad.name} did not load. Try again.`; return true; }
            const zips = new Set(found.flatMap(p => (p ? p.zips : [])));
            // An ordinary city among them gives its ZIPs through its organizations.
            const rest = list.filter((q, i) => !found[i]);
            for (const q of rest) {
                const s = Places.split(q), named = {}, all = {};
                const path = `clinics?or=(${cityEqOr(s.base)})${s.state ? '&state=eq.' + s.state : ''}&select=zip&limit=1000&offset=`;
                for (let at = 0; ; at += 1000) {
                    const r = await readRows(path + at);
                    if (!r) return false;
                    r.rows.forEach(x => { const z = zip5(x.zip); named[z] = (named[z] || 0) + 1; });
                    if (r.rows.length < 1000) break;
                }
                const near = Object.keys(named).filter(z => named[z] >= 3);
                const c = near.length ? await ListingCounts.load(ListingCounts.zipFilters(near), countPage) : { zips: {} };
                if (!c) return false;
                near.forEach(z => { all[z] = ListingCounts.of(c.zips[z], null, 'c'); });
                Places.cityZips(named, all).forEach(z => zips.add(z));
            }
            if (run !== searchRun) return true;
            return openArea({ name: listWords(list), zips: [...zips], many: true }, null, run);
        }
