// dashboard-ui.js: part 6 of 8 of the market dashboard's own script (the four places, NPPES popups, deep links, address search).
// Moved verbatim out of index.html on 2026-12-15 (UX plan 3.5). These are plain scripts that share
// one global scope, loaded in order by index.html: a top-level statement here can use only what
// this part or an earlier one defines, so keep load-time code below the definitions it calls.
        // --- THE FOUR PLACES (2026-12-23, docs/dashboard-rework.md) ---
        // Answer, Where, Area facts, Ask and reports. The older tab names stay as
        // the way in, so every link, button and Ask AI step that used one still works.
        const TAB_PLACE = { insights: 'answer', where: 'where', demographics: 'facts', health: 'facts', procedures: 'facts', care: 'facts', reports: 'ask', ai: 'ask' };
        const FACT_PANELS = { demographics: 'dashboard-panel', health: 'health-panel', procedures: 'procedures-panel', care: 'care-panel' };
        let curPlace = '', lastFacts = 'demographics', lastAsk = 'ai';

        // The words can be put away for the map alone (the arrow, dashboard-key.js).
        // Opening a place or searching brings them back.
        function showWords(on) {
            if (document.body.classList.contains('map-only') === !on) return;
            resizeMapKeepingView(() => document.body.classList.toggle('map-only', !on));
            const b = document.getElementById('words-toggle');
            if (b) { b.setAttribute('aria-expanded', String(on)); b.setAttribute('aria-label', on ? 'Hide the panel' : 'Show the panel'); }
        }
        function openPlace(name) {
            if (!document.getElementById('place-' + name)) return;
            showWords(true);
            const moved = curPlace !== name;
            curPlace = name;
            document.body.dataset.place = name;
            document.querySelectorAll('.place').forEach(p => {
                // Hidden with visibility, never display: the map keeps its size, so
                // results zoom correctly while Where is closed. inert keeps the
                // keyboard and screen readers out.
                const on = p.dataset.place === name;
                p.classList.toggle('on', on); p.inert = !on;
            });
            document.querySelectorAll('#places [data-go]').forEach(b => {
                if (b.dataset.go === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
            });
            homeMap();
            if (window.ppMapSize) window.ppMapSize();
            if (moved && window.ppPlaceOpened) window.ppPlaceOpened(name);
        }
        // One map, moved between places and never rebuilt (2026-12-23). On a wide
        // screen it stands beside Answer and Area facts. Everywhere else it waits in
        // Where, hidden with visibility, so it keeps its size.
        const WIDE_MAP = window.matchMedia('(min-width: 1000px)');
        function homeMap() {
            const dock = document.getElementById('map-dock');
            if (!dock) return;
            // Wide: the map fills the screen under every place. Narrow: it waits in Where.
            const host = document.getElementById(WIDE_MAP.matches ? 'app-body-v2' : 'place-where');
            if (dock.parentNode === host) return;
            resizeMapKeepingView(() => { host.insertBefore(dock, host.firstChild); });
        }
        WIDE_MAP.addEventListener('change', homeMap);
        // --- THE MAP'S SIZE (2026-12-26, the owner's request) ---
        // A divider between the map and the words: drag it, or use the arrow keys;
        // double-click or Enter goes back to the usual size. The width is kept in this
        // browser as a share of the screen, one for Where (map on the left) and one for
        // Answer and Area facts (map on the right). dashboard-places.css holds the limits.
        (function mapSize() {
            const split = document.getElementById('map-split'), body = document.getElementById('app-body-v2'), KEY = 'pp.dash.map.v2';
            if (!split || !body) return;
            let share = {};
            try { const s = JSON.parse(localStorage.getItem(KEY)) || {}; ['side', 'where'].forEach(k => { if (s[k] > 0 && s[k] < 1) share[k] = s[k]; }); } catch (e) { /* the usual size */ }
            const which = () => curPlace === 'where' ? 'where' : 'side';
            // On a wide screen the map lies under the words (2026-12-27), so its share is what the words leave.
            const width = () => {
                const all = body.clientWidth || 1, on = WIDE_MAP.matches && document.querySelector('.place.on');
                return on ? 1 - (on.getBoundingClientRect().right - body.getBoundingClientRect().left) / all
                    : document.getElementById('map-dock').getBoundingClientRect().width / all;
            };
            function apply() {
                if (share.side) body.style.setProperty('--map-side', (share.side * 100).toFixed(2) + '%'); else body.style.removeProperty('--map-side');
                if (share.where) body.style.setProperty('--cards', ((1 - share.where) * 100).toFixed(2) + '%'); else body.style.removeProperty('--cards');
                tell();
            }
            function tell() {
                const n = Math.round(width() * 100);
                split.setAttribute('aria-valuemin', '20'); split.setAttribute('aria-valuemax', '80'); split.setAttribute('aria-valuenow', String(n));
                split.setAttribute('aria-valuetext', 'Map uses ' + n + '% of the width');
            }
            // The page's own limits decide the real width, so keep that, not the pointer's.
            function save() { if (share[which()]) share[which()] = width(); try { localStorage.setItem(KEY, JSON.stringify(share)); } catch (e) { /* lasts until reload */ } }
            function set(v) { share[which()] = Math.min(0.9, Math.max(0.1, v)); apply(); }
            function change(f) { resizeMapKeepingView(f); save(); tell(); }
            const reset = () => change(() => { delete share[which()]; apply(); });
            let settle = null, grab = 0;
            split.addEventListener('pointerdown', e => {
                if (e.button) return;
                e.preventDefault(); split.focus({ preventScroll: true }); split.setPointerCapture(e.pointerId);
                const r = split.getBoundingClientRect(); grab = e.clientX - (r.left + r.width / 2);
                settle = holdMapView(); document.body.classList.add('sizing');
            });
            split.addEventListener('pointermove', e => {
                if (!settle) return;
                const r = body.getBoundingClientRect(), x = (e.clientX - grab - r.left) / r.width;
                set(1 - x);     // the map is on the right in every place
            });
            const end = () => { if (!settle) return; const done = settle; settle = null; document.body.classList.remove('sizing'); done(); save(); tell(); };
            split.addEventListener('pointerup', end); split.addEventListener('pointercancel', end); split.addEventListener('lostpointercapture', end);
            split.addEventListener('dblclick', reset);
            split.addEventListener('keydown', e => {
                const right = -1, v = { ArrowRight: right * 0.03, ArrowLeft: -right * 0.03, Home: -1, End: 1 }[e.key];
                if (e.key === 'Enter') { e.preventDefault(); reset(); return; }
                if (v === undefined) return;
                e.preventDefault(); change(() => set(width() + v));
            });
            window.addEventListener('resize', tell);
            window.ppMapSize = tell;
            apply();
        })();
        // Can the reader see the map now?
        function mapShowing() { const d = document.getElementById('map-dock'); return !!d && (d.parentNode.id === 'app-body-v2' || d.parentNode.id === 'place-' + curPlace); }
        function switchTab(tab, fromNav) {
            const place = TAB_PLACE[tab];
            if (!place) return;
            if (place === 'facts') {
                lastFacts = tab;
                Object.keys(FACT_PANELS).forEach(k => { const e = document.getElementById(FACT_PANELS[k]); if (e) e.style.display = k === tab ? 'block' : 'none'; });
                document.getElementById('place-facts').scrollTop = 0;
            }
            if (place === 'ask') { lastAsk = tab; document.getElementById('place-ask').dataset.tab = tab; }
            document.querySelectorAll('.subnav [data-tab]').forEach(b => {
                if (TAB_PLACE[b.dataset.tab] !== place) return;
                b.setAttribute('aria-current', String(b.dataset.tab === tab));
                // On a phone the row scrolls: bring the open one into view.
                if (b.dataset.tab === tab) b.parentNode.scrollLeft = b.offsetLeft - b.parentNode.offsetLeft - 16;
            });
            openPlace(place);
            if (fromNav) return;
            // A button inside one place opened another: the keyboard follows.
            const to = tab === 'ai' ? document.getElementById('ai-input') : document.getElementById('place-' + place);
            if (to && document.activeElement !== document.body) to.focus({ preventScroll: true });
        }
        document.querySelectorAll('#places [data-go]').forEach(b => b.addEventListener('click', () =>
            switchTab({ answer: 'insights', where: 'where', facts: lastFacts, ask: lastAsk }[b.dataset.go], true)));
        document.querySelectorAll('.subnav [data-tab]').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab, true)));
        document.addEventListener('keydown', e => {
            if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); switchTab('ai'); document.getElementById('ai-input')?.focus(); }
        });



        // Text -> HTML-safe string, for values interpolated into innerHTML/popups.
        function escHtml(v) {
            return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
                .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        }

        // --- NPPES ENRICHMENT ---
        const nppesCache = {}; // cache by NPI to avoid repeat calls
        const cmsCache = {}; // cache CMS provider data by NPI

        async function enrichWithCMS(npi) {
            const el = document.getElementById(`cms-${npi}`);
            if (!el) return;

            if (cmsCache[npi]) {
                renderCMSData(el, cmsCache[npi]);
                return;
            }

            try {
                const res = await fetch(`/.netlify/functions/cms-provider?npi=${npi}`);
                const data = await res.json();
                if (!data.found) { cmsCache[npi] = null; return; }
                cmsCache[npi] = data;
                renderCMSData(el, data);
            } catch(e) {
                // silent fail — CMS data is supplementary
            }
        }

        function renderCMSData(el, data) {
            if (!el || !data) return;
            const badges = [];
            if (data.medicare_participant) badges.push('<span style="background:#1a3a1a;color:#3fb950;padding:1px 5px;border-radius:3px;font-size:10px;">✓ Medicare</span>');
            if (data.telehealth) badges.push('<span style="background:#1a2a3a;color:var(--accent);padding:1px 5px;border-radius:3px;font-size:10px;">Telehealth</span>');
            let html = badges.length ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:3px;">${badges.join('')}</div>` : '';
            if (data.facility) html += `<span style="color:var(--text-secondary);font-size:10px;">${data.facility}</span><br/>`;
            if (data.medical_school) html += `<span style="color:var(--text-secondary);font-size:10px;">${data.medical_school}${data.graduation_year ? ' (' + data.graduation_year + ')' : ''}</span><br/>`;
            if (data.secondary_specialties?.length) html += `<span style="color:var(--text-muted);font-size:10px;">Also: ${data.secondary_specialties.slice(0,2).join(', ')}</span><br/>`;
            if (html) el.innerHTML = html;
        }

        async function enrichWithNPPES(npi) {
            const el = document.getElementById(`nppes-${npi}`);
            if (!el) return;

            // Use cache if available
            if (nppesCache[npi]) {
                renderNPPESData(el, nppesCache[npi]);
                return;
            }

            // Stored NPPES phone and fax (migration 047) first: one indexed
            // read, shown before the slower live registry lookup.
            const stored = await storedContact(npi);
            if (stored && (stored.phone || stored.fax || stored.org_fax)) renderNPPESData(el, stored);

            try {
                const res = await fetch(`/.netlify/functions/nppes-lookup?npi=${npi}`);
                const data = await res.json();
                const result = data?.results?.[0];

                if (!result) {
                    if (stored && (stored.phone || stored.fax)) return;
                    el.innerHTML = '<em style="color:var(--text-muted);">No NPPES record found</em>';
                    return;
                }

                // Extract useful fields
                const basic = result.basic || {};
                const addresses = result.addresses || [];
                const practiceAddr = addresses.find(a => a.address_purpose === 'LOCATION') || addresses[0] || {};
                const mailingAddr = addresses.find(a => a.address_purpose === 'MAILING') || {};

                const info = {
                    npi,
                    type: result.enumeration_type === 'NPI-1' ? 'Individual Provider' : 'Organization',
                    name: basic.name || `${basic.first_name || ''} ${basic.last_name || ''}`.trim(),
                    credential: basic.credential || null,
                    gender: basic.gender || null,
                    authorized_official: basic.authorized_official_first_name
                        ? `${basic.authorized_official_first_name} ${basic.authorized_official_last_name}${basic.authorized_official_credential ? ', ' + basic.authorized_official_credential : ''}`
                        : null,
                    authorized_title: basic.authorized_official_title_or_position || null,
                    phone: practiceAddr.telephone_number || stored?.phone || null,
                    fax: practiceAddr.fax_number || stored?.fax || null,
                    org_fax: stored?.org_fax || null,
                    org_fax_name: stored?.org_fax_name || null,
                    last_updated: result.last_updated || null,
                    status: basic.status || null,
                };

                nppesCache[npi] = info;
                renderNPPESData(el, info);

            } catch(e) {
                if (el && !(stored && (stored.phone || stored.fax))) el.innerHTML = `<em style="color:var(--text-muted);">Contact info unavailable</em>`;
            }
        }

        // phone and fax stored on clinics / provider_individuals by NPI. Null on
        // failure (never "none"), so the live lookup still runs.
        async function storedContact(npi) {
            if (!/^\d{10}$/.test(String(npi))) return null;
            const one = async (table) => {
                const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}?npi=eq.${npi}&select=${table === 'clinics' ? 'phone,fax' : 'phone,fax,org_fax,org_fax_name'}&limit=1`,
                    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }, signal: AbortSignal.timeout(5000) });
                if (!r.ok) throw new Error(String(r.status));
                const rows = await r.json();
                return Array.isArray(rows) && rows[0] ? rows[0] : null;
            };
            try {
                const [a, b] = await Promise.all([one('clinics'), one('provider_individuals')]);
                const row = a || b;
                return row ? { phone: fmtTel(row.phone), fax: fmtTel(row.fax), org_fax: fmtTel(row.org_fax), org_fax_name: row.org_fax_name || null } : null;
            } catch (e) { return null; }
        }
        function fmtTel(v) {
            const d = String(v || '').replace(/\D/g, '');
            return d.length === 10 ? `(${d.slice(0,3)}) ${d.slice(3,6)}-${d.slice(6)}` : (v || null);
        }

        function renderNPPESData(el, info) {
            if (!el) return;
            const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
            let html = '';
            if (info.phone) html += `Phone <a href="tel:${esc(String(info.phone).replace(/[^\d+]/g,''))}" style="color:var(--accent);text-decoration:none;">${esc(info.phone)}</a><br/>`;
            if (info.fax) html += `Fax ${esc(info.fax)}<br/>`;
            else if (info.org_fax) html += `Fax ${esc(info.org_fax)} <span style="color:var(--text-muted);font-size:10px;">via ${esc(info.org_fax_name || 'their organization')}</span><br/>`;
            if (info.authorized_official) html += `${info.authorized_official}${info.authorized_title ? ` · ${info.authorized_title}` : ''}<br/>`;
            if (info.type) html += `<span style="color:var(--text-muted);font-size:10px;">${info.type}${info.status ? ' · ' + info.status : ''}</span>`;
            if (!html) html = '<em style="color:var(--text-muted);font-size:10px;">No additional contact info</em>';
            el.innerHTML = html;
        }

        // --- MOBILE BOTTOM SHEET ---
        // Deep link from care navigator: #goto=<address>, #pin=<lat>,<lng>,<name>,
        // or #zip=<zip>&tax=<taxonomy,list>&rec=<npi,list> for a whole search area;
        // #q=<search>&spec=<label> is the dashboard's own remembered search.
        // &place=answer|where|facts|ask says which of the four places to open; without
        // it a link that points at the map or names listings opens Where, others Answer.
        function linkPlace(h) {
            const m = h.match(/[&#]place=(answer|where|facts|ask)(&|$)/);
            if (m) return m[1];
            return /^#(pin|goto)=/.test(h) || (/^#zip=/.test(h) && /&(rec|pins)=[^&]/.test(h)) ? 'where' : 'answer';
        }
        // Runs on whichever of DOMContentLoaded / load happens first, and guards
        // against running twice. Binding only to `load` meant a slow or blocked
        // CDN script (Leaflet, Chart.js, TopoJSON are all third-party) could delay
        // this for seconds or, if the page was restored from bfcache, skip it —
        // leaving the visitor staring at an empty search box with no idea a deep
        // link was ever involved.
        let deepLinkRan = false;
        const runDeepLink = () => {
            if (deepLinkRan) return;
            deepLinkRan = true;

            const h = location.hash || '';
            const isPin = h.indexOf('#pin=') === 0;
            const isGoto = h.indexOf('#goto=') === 0;
            const isArea = h.indexOf('#zip=') === 0;
            // #q=<search>&spec=<label>: what dashboard-v3.js writes after each
            // search, so a reload, Back or a shared link reopens the same area
            const isQuery = h.indexOf('#q=') === 0;
            if (!isPin && !isGoto && !isArea && !isQuery) return;
            console.log('[deeplink] hash detected:', h);
            openPlace(linkPlace(h));

            const whenReady = (fn, tries) => {
                tries = tries || 0;
                if (typeof L !== 'undefined' && typeof map !== 'undefined' && map && map.setView) {
                    try { fn(); } catch (err) { console.error('[deeplink] failed:', err); }
                    return;
                }
                if (tries > 60) { console.warn('[deeplink] map never became ready'); return; }
                setTimeout(() => whenReady(fn, tries + 1), 150);
            };

            if (isQuery) {
                const params = new URLSearchParams(h.slice(1));
                const q = (params.get('q') || '').trim().slice(0, 200);
                const spec = (params.get('spec') || '').trim();
                if (!q) return;
                whenReady(() => {
                    // The picker's value is re-applied after the load (the
                    // processData wrapper), so set it before searching. An
                    // unknown label leaves the picker on All.
                    // type= is the exact types a search asked for, and only=1 a map of the pick alone.
                    if (window.ppSpecialty) window.ppSpecialty.preset(spec, (params.get('type') || '').split(',').filter(c => TaxonomyMap.has(c)));
                    window.ppEveryone = !(params.get('only') === '1' && window.ppSpecialty && (window.ppSpecialty.chosen() || window.ppSpecialty.types()));
                    const box = document.getElementById('addressInput');
                    if (box) box.value = q;
                    omniSearch(q);
                });
                return;
            }

            if (isArea) {
                const params = new URLSearchParams(h.slice(1));
                const zip = (params.get('zip') || '').trim();
                const wantTax = (params.get('tax') || '').split(',').map(s => s.trim()).filter(Boolean);
                const recNPIs = (params.get('rec') || '').split(',').map(s => s.trim()).filter(Boolean);
                if (!/^\d{5}$/.test(zip)) { console.warn('[deeplink] bad zip:', h); return; }
                // renderMap reads this to badge/enlarge the navigator's picks
                window._recommendedNPIs = new Set(recNPIs);
                // lat,lng,npi,name pairs for the recommended providers themselves
                window._recommendedPins = (params.get('pins') || '').split('|').filter(Boolean).map(s => {
                    const [lat, lng, npi, ...rest] = s.split(',');
                    return { lat: parseFloat(lat), lng: parseFloat(lng), npi: (npi || '').trim(), name: rest.join(',').trim() };
                }).filter(p => !isNaN(p.lat) && !isNaN(p.lng));
                whenReady(() => runAreaDeepLink(zip, wantTax));
                return;
            }

            if (isPin) {
                const parts = h.slice(5).split(',');
                const lat = parseFloat(parts[0]);
                const lng = parseFloat(parts[1]);
                const name = decodeURIComponent(parts.slice(2).join(',') || 'Provider');
                if (isNaN(lat) || isNaN(lng)) { console.warn('[deeplink] bad coords:', h); return; }
                whenReady(() => {
                    hideWelcome();
                    centerMap([lat, lng], 16);
                    const mk = L.marker([lat, lng]).addTo(map);
                    mk.bindPopup('<b>' + name.replace(/</g, '&lt;') + '</b>').openPopup();
                    console.log('[deeplink] pin placed at', lat, lng, name);
                });
            } else {
                const addr = decodeURIComponent(h.slice(6));
                whenReady(() => goToAddress(addr));
            }
        };

        if (document.readyState === 'complete' || document.readyState === 'interactive') runDeepLink();
        else document.addEventListener('DOMContentLoaded', runDeepLink);
        window.addEventListener('load', runDeepLink);
        // Arriving at an already-open tab via a new deep link should re-run it
        window.addEventListener('hashchange', () => { deepLinkRan = false; runDeepLink(); });

        // Care-navigator area deep link: run the normal ZIP search, then narrow the
        // taxonomy filter to the specialties the navigator searched with, so the map
        // shows every matching clinic in the area rather than only the recommended few.
        async function runAreaDeepLink(zip, wantTax) {
            const statusEl = document.getElementById('dbStatus');
            document.getElementById('dbSearchInput').value = zip;
            // A link's types can be one of our specialties: then it is the page's
            // specialty, so the pickers name what the map shows. Other types clear
            // the picker, and no types leave it as it was.
            const S = window.ppSpecialty, spec = S && wantTax.length ? S.forTerms(wantTax) : '';
            if (S && wantTax.length) S.preset(spec);
            // A link to particular providers, or to types we have no specialty for, asks to see
            // those alone. Any other opens on everyone, with the specialty one press away.
            if (wantTax.length && (!spec || (window._recommendedPins || []).length || (window._recommendedNPIs || new Set()).size)) window.ppEveryone = false;
            // Say what is happening straight away. Without this the visitor sees an
            // apparently idle page for several seconds and assumes the link did nothing.
            if (statusEl) statusEl.textContent = 'Opening your results for ' + zip + '…';
            document.getElementById('dbSearchBtn').click();

            // The search is an async Supabase fetch (clinics, then demographics per ZIP),
            // so wait for processData to land instead of assuming a fixed delay.
            const loaded = await new Promise(resolve => {
                let tries = 0;
                const poll = () => {
                    if ((bigArea || Object.keys(groupedData).length > 0) && taxonomies.size > 0) return resolve(true);
                    if (++tries > 140) return resolve(false);
                    setTimeout(poll, 150);
                };
                poll();
            });
            if (!loaded) {
                console.warn('[deeplink] clinics never loaded for ZIP', zip);
                // Never fail silently: the ZIP is already in the box, so tell them to retry
                if (statusEl) statusEl.textContent = 'Could not load ' + zip + '. Press Search to try again.';
                return;
            }

            if (S && spec) { S.apply(spec); return; }
            if (!wantTax.length && S && S.chosen()) return;      // the picker's choice is already on the map
            applyNavigatorTaxonomyFilter(wantTax);
        }

        // The navigator searches NPPES by taxonomy description ("Internal Medicine"),
        // while clinics.primary_taxonomy stores a role-suffixed form of the same value
        // ("Internal Medicine Physician"), so match the term as a prefix of the stored
        // value. The leading space anchors it to a word boundary, without which
        // "Urology Physician" would match "NeUROLOGY PHYSICIAN"; the absent trailing
        // space still lets "Dentist" match "General Practice Dentistry".
        // Stored names carried by at least one loaded listing whose code is in the set.
        function namesWithCodes(codeSet) {
            const out = new Set();
            if (bigArea) { bigArea.names.forEach((name, code) => { if (codeSet.has(code)) out.add(name); }); return out; }
            for (const addr in groupedData) {
                groupedData[addr].practices.forEach(p => { if (p['Primary Taxonomy'] && codeSet.has(p['Taxonomy Code'])) out.add(p['Primary Taxonomy']); });
            }
            return out;
        }

        // codes (optional): the specialty picker's NUCC codes. Without them the
        // terms match stored names, as #tax= deep links always have.
        // label: what to call the listings in the status line.
        function applyNavigatorTaxonomyFilter(wantTax, codes, label) {
            const norm = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
            const wanted = wantTax.map(norm).filter(Boolean);
            specialtyCodeSet = codes && codes.length ? new Set(codes) : null;

            // No terms asked for means "show me this whole market" — a link like
            // #zip=38017 with no tax=. Without this guard the no-match branch
            // below fires and hides every clinic, landing the visitor on an
            // empty map.
            if (!wanted.length) {
                renderMap();
                sayCount('every', partLoaded);
                return;
            }
            const matched = specialtyCodeSet ? namesWithCodes(specialtyCodeSet) : new Set();
            if (!specialtyCodeSet) {
                for (const t of taxonomies) {
                    const nt = ' ' + norm(t);
                    if (wanted.some(w => nt.includes(' ' + w))) matched.add(t);
                }
            }

            const statusEl = document.getElementById('dbStatus');
            const pins = window._recommendedPins || [];
            if (matched.size === 0) {
                // Showing every clinic here would make all of them read as the requested
                // specialty. Hide them instead; the recommended pins below still render.
                // (An empty selectedTaxonomies means "no filter" to renderMap, so use a
                // sentinel value that no real taxonomy can equal.)
                console.warn('[deeplink] no stored taxonomy matched', wantTax);
                selectedTaxonomies = new Set(['\u0000no-match']);
                document.querySelectorAll('.tax-chk').forEach(chk => { chk.checked = false; });
                const chkAll = document.getElementById('chk-all');
                if (chkAll) chkAll.checked = false;
                updateDropdownLabel(); updateLegend();
                if (statusEl) {
                    statusEl.textContent = pins.length
                        ? `Showing the ${pins.length} recommended provider${pins.length === 1 ? '' : 's'} — no other ${wantTax[0] || 'matching'} clinics in this ZIP`
                        : `No ${isJob(label) ? label : (label || wantTax[0] || 'matching') + ' listings'} found ${inPlace()}`;
                }
            } else {
                selectedTaxonomies = matched;
                const boxes = document.querySelectorAll('.tax-chk');
                boxes.forEach(chk => { chk.checked = matched.has(chk.value); });
                document.getElementById('chk-all').checked = matched.size === boxes.length;
                updateDropdownLabel(); updateLegend();
            }

            renderMap();
            if (matched.size && statusEl) {
                // Listings, not kinds of listing (2026-12-23), at how many addresses, and where.
                sayCount(label, partLoaded);
            }

            // Frame whatever ended up visible after filtering
            const pts = markers.map(m => m.getLatLng()).map(p => [p.lat, p.lng]);
            pins.forEach(p => pts.push([p.lat, p.lng]));
            if (areaInfo && areaInfo.ring && searchCircle) fitMap(searchCircle.getBounds(), { maxZoom: 13 });
            else if (bigArea && !pins.length) fitMap(bigFit(), { maxZoom: 13 });
            else if (pts.length) fitMap(areaPoints(pts), { maxZoom: 13 });
        }

        // A pin that is not one of the listings being counted (2026-12-23). It goes
        // straight on the map, never into a numbered circle, and sayCount leaves it out,
        // so the note and the circles count the same addresses.
        function addExtraPin(marker) {
            marker.extraPin = true;
            marker.addTo(map);
            markers.push(marker);
        }

        // The navigator's picks come from the national registry, so some have no row
        // in the clinics table and would otherwise never appear. Pin them directly,
        // skipping any that renderMap already drew so they are not doubled up.
        function drawRecommendedPins() {
            const pins = window._recommendedPins || [];
            if (!pins.length) return;
            const onMap = new Set();
            for (const addr in groupedData) {
                for (const pr of groupedData[addr].practices) onMap.add(String(pr['NPI'] || ''));
            }
            pins.forEach(p => {
                if (p.npi && onMap.has(p.npi)) return;
                const icon = L.divIcon({
                    className: 'multi-tax-icon pp-pin keep',
                    html: `<div style="width:20px;height:20px;border-radius:50%;background:var(--orange);border:2.5px solid var(--bg-base);box-shadow:0 0 8px 2px rgba(240,136,62,0.75);"></div>`,
                    iconSize: [20, 20], iconAnchor: [10, 10]
                });
                const label = (p.name || 'Recommended provider').replace(/</g, '&lt;');
                const marker = L.marker([p.lat, p.lng], { icon })
                    .bindTooltip(label, { direction: 'top', offset: [0, -10], opacity: 0.9 })
                    .bindPopup(`<div class="popup-content" style="min-width:180px;">
                        <div style="display:inline-block;margin-bottom:3px;padding:1px 6px;border-radius:8px;background:#f0883e;color:#0d1117;font-size:9px;font-weight:700;">★ RECOMMENDED FOR YOU</div><br/>
                        <strong style="font-size:12px;">${label}</strong><br/>
                        <span style="color:var(--text-muted);font-size:10px;">NPI: ${p.npi || '—'}</span>
                    </div>`, { maxWidth: 260 });
                addExtraPin(marker);
            });
        }



        function drawLocationPins() {
            if (!Object.keys(registeredProviders || {}).length) return;

            // Which claimed providers are actually on this map, and where a pin
            // already sits. Same groupedData walk drawRecommendedPins uses.
            const npisOnMap = new Set();
            const pinnedAt = new Set();
            for (const addr in groupedData) {
                const g = groupedData[addr];
                if (g.lat && g.lng) pinnedAt.add((+g.lat).toFixed(4) + ',' + (+g.lng).toFixed(4));
                for (const pr of g.practices) npisOnMap.add(String(pr['NPI'] || ''));
            }
            if (!npisOnMap.size) return;

            Object.keys(registeredProviders).forEach(npi => {
                // registeredProviders is every claimed listing in the country.
                // Only draw extra sites for a provider already on screen.
                if (!npisOnMap.has(String(npi))) return;
                const rp = registeredProviders[npi] || {};
                (rp.locations || []).forEach(loc => {
                    // No coordinates means geocoding never ran or failed. There
                    // is nowhere to put the pin, so skip rather than guess.
                    if (!loc.latitude || !loc.longitude || !loc.address_line) return;   // no street shown, no pin
                    const key = (+loc.latitude).toFixed(4) + ',' + (+loc.longitude).toFixed(4);
                    if (pinnedAt.has(key)) return;   // the clinics row already covers it
                    pinnedAt.add(key);

                    const verified = !!loc.verified;
                    const size = verified ? 17 : 15;
                    const html = verified
                        ? '<div style="width:17px;height:17px;border-radius:50%;background:var(--accent);border:2px solid var(--bg-base);box-shadow:0 0 6px 1px rgba(45,212,191,0.6);"></div>'
                        : '<div style="width:15px;height:15px;border-radius:50%;background:transparent;border:2px solid var(--accent);box-shadow:0 0 5px rgba(45,212,191,0.35);"></div>';

                    const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
                    const name = esc(rp.name || 'Claimed listing');
                    const label = loc.label ? name + ', ' + esc(loc.label) : name;
                    const addr = [loc.address_line, loc.city, loc.state, loc.zip].filter(Boolean).map(esc).join(', ');
                    const badge = verified
                        ? '<div style="display:inline-block;margin-bottom:3px;padding:1px 6px;border-radius:8px;background:var(--accent);color:#0d1117;font-size:9px;font-weight:700;">&#10003; NPPES VERIFIED</div>'
                        : '<div style="display:inline-block;margin-bottom:3px;padding:1px 6px;border-radius:8px;background:var(--text-muted);color:#0d1117;font-size:9px;font-weight:700;">SELF-REPORTED ADDRESS</div>';

                    const marker = L.marker([loc.latitude, loc.longitude], {
                        icon: L.divIcon({ className: 'multi-tax-icon pp-pin keep', html: html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] })
                    })
                    .bindTooltip(label, { direction: 'top', offset: [0, -9], opacity: 0.9 })
                    .bindPopup('<div class="popup-content" style="min-width:180px;">' + badge +
                        '<br/><strong style="font-size:12px;">' + label + '</strong><br/>' +
                        (addr ? '<span style="color:var(--text-muted);font-size:10px;">' + addr + '</span><br/>' : '') +
                        '<span style="color:var(--text-muted);font-size:10px;">NPI: ' + esc(npi) + '</span></div>', { maxWidth: 260 });

                    addExtraPin(marker);
                });
            });
        }

        let addressPin = null;

        // The "choose a place" cover leaves the map once there is something on it.
        function hideWelcome() { const w = document.getElementById('welcome-overlay'); if (w) w.style.display = 'none'; }

        async function goToAddress(query) {
            const statusEl = document.getElementById('addressStatus');
            const btn = document.getElementById('addressGoBtn');
            if (!query.trim()) return;

            statusEl.hidden = false;
            statusEl.style.color = 'var(--text-muted)';
            statusEl.textContent = 'Searching...';
            btn.disabled = true;

            try {
                // Bias to the US. Photon is worldwide and unbiased, so a bare
                // "38017" matched Kocasinan, Kayseri, TURKEY — a 5-digit string
                // is a valid postcode in dozens of countries. Bias to the
                // continental US centroid and append the country for ZIPs.
                const isZip = /^\d{5}$/.test(query.trim());
                const q = isZip ? query.trim() + ', USA' : query;
                const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}`
                          + `&limit=5&lang=en&lat=39.5&lon=-98.35`;
                const res = await fetch(url);
                const data = await res.json();
                const features = data?.features;

                if (!features || features.length === 0) {
                    statusEl.style.color = 'var(--orange)';
                    statusEl.textContent = 'Address not found. Try adding city or ZIP.';
                    btn.disabled = false;
                    return;
                }

                // Prefer a US hit even if the geocoder ranked something else first
                const usFirst = features.find(f =>
                    ['United States', 'United States of America', 'USA'].includes(
                        (f.properties && f.properties.country) || '')) || features[0];
                const [lng, lat] = usFirst.geometry.coordinates;
                const props = usFirst.properties;
                const label = [props.name, props.street, props.city, props.state, props.country]
                    .filter(Boolean).join(', ');

                // Remove existing pin
                if (addressPin) map.removeLayer(addressPin);

                // Drop a pin and fly to it
                const pinIcon = L.divIcon({
                    className: '',
                    html: `<div class="addr-pin"></div>`,
                    iconSize: [24, 24],
                    iconAnchor: [12, 24]
                });

                addressPin = L.marker([lat, lng], { icon: pinIcon })
                    .addTo(map)
                    .bindPopup(`<div style="font-size:11px;max-width:200px;"><strong>Address</strong><br>${escHtml(label)}</div>`)
                    .openPopup();

                hideWelcome();
                switchTab('where', true);
                centerMap([lat, lng], 16, { animate: true, duration: 1.2 });

                statusEl.style.color = 'var(--accent)';
                statusEl.textContent = label;

            } catch(e) {
                statusEl.style.color = 'var(--orange)';
                statusEl.textContent = 'The address search did not load. Try again, or search a ZIP or city.';
            }

            btn.disabled = false;
        }

        let proceduresRawData = {}; // store for search filtering
        let procPartial = '';       // set when some ZIP batches failed

        function filterProcedures(query) {
            const list = CodeList.parse(query);
            if (list.isList) { runCodeList(list); return; }
            if (codeListTimer) { clearTimeout(codeListTimer); codeListTimer = null; }
            codeListSeq++;
            // Leaving a code list: the panel's own load was skipped for it, so
            // load (or reuse) the source and apply what is now in the box.
            if (codeListShown) { codeListShown = false; if (procZips.length) { procPendingFilter = query; fetchProceduresData(procZips); return; } }
            if (procSource !== 'medicare') { renderOtherProcedures(query.trim().toLowerCase()); return; }
            if (!proceduresRawData || Object.keys(proceduresRawData).length === 0) return;
            const q = query.trim().toLowerCase();
            renderProceduresHTML(proceduresRawData, q);
        }

        function renderProceduresHTML(bySpec, filter) {
            if (filter && CodeList.parse(filter).isList) { runCodeList(CodeList.parse(filter), true); return; }
            const el = document.getElementById('proceduresContent');
            const fmt  = v => v != null ? Math.round(v).toLocaleString() : '--';
            const fmtD = v => v != null ? '$' + Number(v).toFixed(2) : '--';

            const tables = [];
            let totalShown = 0;

            const sortedSpecs = Object.keys(bySpec).sort();

            // Typed words reach CMS's own wording through procedure-search.js
            // ("colonoscopy" finds "large bowel using an endoscope").
            const matches = ProcedureSearch.match(filter);
            sortedSpecs.forEach(specialty => {
                // Filter by specialty name or procedure
                const specMatch = !filter || specialty.toLowerCase().includes(filter);
                let procs = Object.values(bySpec[specialty])
                    .map(p => ({
                        ...p,
                        avg_sbmtd_chrg:    p.count > 0 ? p.avg_sbmtd_chrg / p.count : 0,
                        avg_mdcr_alowd_amt: p.count > 0 ? p.avg_mdcr_alowd_amt / p.count : 0,
                        avg_mdcr_pymt_amt:  p.count > 0 ? p.avg_mdcr_pymt_amt / p.count : 0,
                    }))
                    .filter(p => {
                        if (!filter) return true;
                        if (specMatch) return true;
                        return matches(p.hcpcs_cd, p.hcpcs_desc);
                    })
                    .sort((a, b) => b.tot_benes - a.tot_benes);

                if (!procs.length) return;
                totalShown += procs.length;

                const color = "#1D2F9E";   // one ink for every specialty (design system, 2026-11-03)
                const maxBenes = procs[0]?.tot_benes || 1;

                tables.push(`
                <div style="margin-bottom:18px;">
                    <div style="font-size:11px;font-weight:600;color:${color};text-transform:uppercase;
                        letter-spacing:0.05em;margin-bottom:6px;padding-bottom:4px;
                        border-bottom:1px solid ${color}44;display:flex;justify-content:space-between;align-items:center;">
                        <span>${escHtml(specialty)}</span>
                        <span style="font-weight:400;font-size:10px;color:var(--text-muted);">${procs.length} procedure${procs.length !== 1 ? 's' : ''}</span>
                    </div>
                    <div style="overflow-x:auto;">
                    <table style="width:100%;border-collapse:collapse;font-size:10px;min-width:480px;">
                        <thead>
                            <tr style="background:var(--bg-surface);">
                                <th style="text-align:left;padding:5px 4px;color:var(--text-muted);font-weight:500;border-bottom:1px solid var(--border);">Procedure</th>
                                <th style="text-align:right;padding:5px 4px;color:var(--text-muted);font-weight:500;border-bottom:1px solid var(--border);white-space:nowrap;">Pts</th>
                                <th style="text-align:right;padding:5px 4px;color:var(--text-muted);font-weight:500;border-bottom:1px solid var(--border);white-space:nowrap;">Svcs</th>
                                <th style="text-align:right;padding:5px 4px;color:var(--text-muted);font-weight:500;border-bottom:1px solid var(--border);white-space:nowrap;">Avg Billed</th>
                                <th style="text-align:right;padding:5px 4px;color:var(--text-muted);font-weight:500;border-bottom:1px solid var(--border);white-space:nowrap;">Avg Allowed</th>
                                <th style="text-align:right;padding:5px 4px;color:var(--text-muted);font-weight:500;border-bottom:1px solid var(--border);white-space:nowrap;">Avg Paid</th>
                            </tr>
                        </thead>
                        <tbody>
                        ${procs.map(p => {
                            const barW = Math.min(Math.round((p.tot_benes / maxBenes) * 100), 100);
                            const highlight = filter && !specialty.toLowerCase().includes(filter);
                            const cdHighlight = highlight && p.hcpcs_cd.toLowerCase().includes(filter)
                                ? `background:rgba(88,166,255,0.15);border-radius:2px;` : '';
                            return `<tr style="border-bottom:1px solid var(--border);" onmouseover="this.style.background='var(--bg-elevated)'" onmouseout="this.style.background=''">
                                <td style="padding:5px 4px;max-width:180px;">
                                    <div style="color:var(--text-muted);font-size:9px;${cdHighlight}">${escHtml(p.hcpcs_cd)}</div>
                                    <div style="color:var(--text-secondary);line-height:1.3;">${p.hcpcs_desc ? escHtml(p.hcpcs_desc) : '--'}</div>
                                    <div style="background:var(--bg-elevated);border-radius:2px;height:2px;margin-top:3px;overflow:hidden;">
                                        <div style="width:${barW}%;height:100%;background:${color};border-radius:2px;"></div>
                                    </div>
                                </td>
                                <td style="padding:5px 4px;text-align:right;font-weight:600;color:${color};white-space:nowrap;">${fmt(p.tot_benes)}</td>
                                <td style="padding:5px 4px;text-align:right;color:var(--text-secondary);white-space:nowrap;">${fmt(p.tot_srvcs)}</td>
                                <td style="padding:5px 4px;text-align:right;color:var(--text-muted);white-space:nowrap;">${fmtD(p.avg_sbmtd_chrg)}</td>
                                <td style="padding:5px 4px;text-align:right;color:var(--text-muted);white-space:nowrap;">${fmtD(p.avg_mdcr_alowd_amt)}</td>
                                <td style="padding:5px 4px;text-align:right;color:#3fb950;white-space:nowrap;">${fmtD(p.avg_mdcr_pymt_amt)}</td>
                            </tr>`;
                        }).join('')}
                        </tbody>
                    </table>
                    </div>
                </div>`);
            });

            if (!tables.length) {
                el.innerHTML = procEmptyHtml('medicare', filter);
                paintCross(filter);
                return;
            }

            const summary = filter
                ? `<div style="font-size:10px;color:var(--accent);margin-bottom:10px;">Showing ${totalShown} results for "${escHtml(filter)}". <span style="cursor:pointer;text-decoration:underline;" onclick="document.getElementById('proceduresSearch').value='';filterProcedures('')">Clear</span></div>` +
                  procNoteFor('medicare', filter) + '<div id="procCross"></div>'
                : procSpecNote() + `<div style="font-size:10px;color:var(--text-muted);margin-bottom:10px;">${totalShown.toLocaleString()} procedures across ${Object.keys(bySpec).length} specialties · 2024 Medicare FFS Part B</div>` +
                  (procPartial ? `<div style="font-size:10px;color:var(--orange);margin-bottom:10px;">${escHtml(procPartial)}</div>` : '');

            // A big city has thousands of rows, and adding them in one go held the page up. The
            // first specialties go in now and the rest a few at a time. A list that has been
            // replaced in the meantime is no longer on the page, so its rest is dropped.
            el.innerHTML = summary + '<div class="proc-tables">' + tables.splice(0, 4).join('') + '</div>' +
                `<div style="font-size:10px;color:var(--text-muted);margin-top:8px;">
                    Pts = unique Medicare patients · Svcs = total services · Avg Billed = avg submitted charge ·
                    Avg Allowed = avg Medicare allowed amount · Avg Paid = avg Medicare payment
                </div>`;
            const list = el.querySelector('.proc-tables');
            const more = () => {
                if (!tables.length || !list.isConnected) return;
                list.insertAdjacentHTML('beforeend', tables.splice(0, 4).join(''));
                setTimeout(more, 30);
            };
            setTimeout(more, 30);
            if (filter) paintCross(filter);
        }
        async function fetchProceduresData(zips) {
            const el = document.getElementById('proceduresContent');
            const searchEl = document.getElementById('proceduresSearch');
            // A pasted code list stays in the box when the area changes.
            if (!procPendingFilter && searchEl && CodeList.parse(searchEl.value).isList) procPendingFilter = searchEl.value;
            if (searchEl) searchEl.value = procPendingFilter;
            proceduresRawData = {};
            procPartial = '';
            procZips = zips || [];
            procMeta();
            // A code list needs only its own rows, not the whole area's load.
            const pendingList = CodeList.parse(procPendingFilter);
            if (pendingList.isList && procZips.length) { procPendingFilter = ''; runCodeList(pendingList, true); return; }
            if (procSource !== 'medicare') return fetchOtherProcedures();

            if (!zips || zips.length === 0) {
                el.innerHTML = '<em style="color:var(--text-muted);font-size:12px;">No ZIPs loaded.</em>';
                return;
            }
            el.innerHTML = '<em style="color:var(--text-muted);font-size:12px;">Loading Medicare procedure data...</em>';
            const area = procKey();
            const r = await procLoad('medicare');
            if (procSource !== 'medicare' || procKey() !== area) return;   // switched source or area while loading
            if (r.error) { el.innerHTML = `<em style="color:var(--orange);font-size:12px;">Error: ${escHtml(r.error)}</em>`; return; }
            if (!Object.keys(r.bySpec).length) {
                el.innerHTML = r.failedBatches
                    ? '<em style="color:var(--orange);font-size:12px;">Medicare procedure data did not load in time. Try again, or select fewer ZIPs.</em>'
                    : '<em style="color:var(--text-muted);font-size:12px;">No Medicare procedure data found for these ZIPs.</em>';
                return;
            }
            procPartial = r.partial;
            proceduresRawData = r.bySpec;
            renderProceduresHTML(r.bySpec, takePendingFilter());
        }

        // Ten ZIPs per request: one request for a whole state (84 ZIPs for RI)
        // timed out (57014), and the old loop read the error body as a page of
        // rows whose length was undefined, so it re-asked the database without
        // end (2026-10-20). Errors now stop that batch and are reported; the
        // order carries tie-breakers so offset paging cannot skip or repeat.
        // Large areas read medicare_procedures_zip (migration 046, 2026-11-04):
        // the same rows already summed per ZIP, specialty and code, so a state
        // or a dense ZIP no longer times out. Its figures equal the row load's
        // (row_count and the sums of each row's averages), but it does not say
        // which clinician billed, so smaller areas keep the row load for the
        // Insights card, and fall back to the summary when a batch times out.
        // An empty or failed summary (not yet loaded) falls back to the rows.
        const PROC_SUMMARY_MIN_ZIPS = 100;
        async function loadMedicareSummary(padded) {
            const batches = [];
            for (let i = 0; i < padded.length; i += 10) batches.push(padded.slice(i, i + 10));
            const bySpec = {};
            let rows = 0, failedBatches = 0;
            const runBatch = async (list) => {
                for (let offset = 0, pages = 0; pages < 50; offset += 1000, pages++) {
                    let res;
                    try {
                        res = await fetch(
                            `${SUPABASE_URL}/rest/v1/medicare_procedures_zip?zip=in.(${list.join(',')})&select=specialty,hcpcs_cd,hcpcs_desc,row_count,tot_benes,tot_srvcs,sum_avg_charge,sum_avg_allowed,sum_avg_paid&order=zip,specialty,hcpcs_cd&limit=1000&offset=${offset}`,
                            { headers: { 'apikey': SUPABASE_KEY, 'Accept': 'application/json' } });
                    } catch (e) { failedBatches++; return; }
                    if (!res.ok) { failedBatches++; return; }
                    const batch = await res.json();
                    if (!Array.isArray(batch)) { failedBatches++; return; }
                    rows += batch.length;
                    batch.forEach(row => {
                        const sp = row.specialty || 'Unknown', cd = row.hcpcs_cd;
                        const g = bySpec[sp] || (bySpec[sp] = {});
                        const p = g[cd] || (g[cd] = { hcpcs_cd: cd, hcpcs_desc: row.hcpcs_desc, tot_benes: 0, tot_srvcs: 0,
                            avg_sbmtd_chrg: 0, avg_mdcr_alowd_amt: 0, avg_mdcr_pymt_amt: 0, count: 0 });
                        if (!p.hcpcs_desc && row.hcpcs_desc) p.hcpcs_desc = row.hcpcs_desc;
                        p.tot_benes += Number(row.tot_benes) || 0;
                        p.tot_srvcs += Number(row.tot_srvcs) || 0;
                        p.avg_sbmtd_chrg += Number(row.sum_avg_charge) || 0;
                        p.avg_mdcr_alowd_amt += Number(row.sum_avg_allowed) || 0;
                        p.avg_mdcr_pymt_amt += Number(row.sum_avg_paid) || 0;
                        p.count += Number(row.row_count) || 0;
                    });
                    if (batch.length < 1000) return;
                }
                failedBatches++;               // still more after 50 pages: a floor, not a total
            };
            for (let i = 0; i < batches.length; i += 6) await Promise.all(batches.slice(i, i + 6).map(runBatch));
            return { bySpec, rows, failedBatches, batches: batches.length };
        }
        async function loadMedicareProcedures(zips) {
            const padded = [...new Set(zips.map(z => String(z).padStart(5, '0')))];
            if (padded.length > PROC_SUMMARY_MIN_ZIPS) {
                const sm = await loadMedicareSummary(padded);
                if (sm.rows && !sm.failedBatches) return { bySpec: sm.bySpec, flat: null, summary: true, failedBatches: 0, partial: '' };
            }
            const rowsLoad = await loadMedicareRows(padded);
            if (rowsLoad.failedBatches) {
                const sm = await loadMedicareSummary(padded);
                if (sm.rows && !sm.failedBatches) return { bySpec: sm.bySpec, flat: rowsLoad.flat, flatPartial: true, summary: true, failedBatches: 0, partial: '' };
            }
            return rowsLoad;
        }
        async function loadMedicareRows(padded) {
            const batches = [];
            for (let i = 0; i < padded.length; i += 10) batches.push(padded.slice(i, i + 10));
            let allRows = [], failedBatches = 0;
            const runBatch = async (list) => {
                for (let offset = 0, pages = 0; pages < 50; offset += 1000, pages++) {
                    let res;
                    try {
                        res = await fetch(
                            `${SUPABASE_URL}/rest/v1/cms_procedures_full?zip=in.(${list.join(',')})&select=npi,specialty,hcpcs_cd,hcpcs_desc,tot_benes,tot_srvcs,avg_sbmtd_chrg,avg_mdcr_alowd_amt,avg_mdcr_pymt_amt&order=specialty,tot_benes.desc,npi,hcpcs_cd,place_of_service&limit=1000&offset=${offset}`,
                            { headers: { 'apikey': SUPABASE_KEY, 'Accept': 'application/json' } });
                    } catch (e) { failedBatches++; return; }
                    if (!res.ok) { failedBatches++; return; }
                    const batch = await res.json();
                    if (!Array.isArray(batch)) { failedBatches++; return; }
                    allRows = allRows.concat(batch);
                    if (batch.length < 1000) return;
                }
            };
            for (let i = 0; i < batches.length; i += 4) await Promise.all(batches.slice(i, i + 4).map(runBatch));

            // `flat` keeps each row's NPI for the Insights procedures card, which
            // picks a specialty's clinicians by their own NUCC code (2026-10-20).
            const bySpec = {}, flat = [];
            allRows.forEach(row => {
                flat.push([String(row.npi || ''), row.hcpcs_cd, row.hcpcs_desc, Number(row.tot_benes) || 0, Number(row.tot_srvcs) || 0,
                    Number(row.avg_mdcr_alowd_amt) || 0, Number(row.avg_mdcr_pymt_amt) || 0]);
                const sp = row.specialty || 'Unknown';
                if (!bySpec[sp]) bySpec[sp] = {};
                const cd = row.hcpcs_cd;
                if (!bySpec[sp][cd]) {
                    bySpec[sp][cd] = {
                        hcpcs_cd: cd, hcpcs_desc: row.hcpcs_desc,
                        tot_benes: 0, tot_srvcs: 0,
                        avg_sbmtd_chrg: 0, avg_mdcr_alowd_amt: 0,
                        avg_mdcr_pymt_amt: 0, count: 0
                    };
                }
                const p = bySpec[sp][cd];
                p.tot_benes          += parseFloat(row.tot_benes || 0);
                p.tot_srvcs          += parseFloat(row.tot_srvcs || 0);
                p.avg_sbmtd_chrg     += parseFloat(row.avg_sbmtd_chrg || 0);
                p.avg_mdcr_alowd_amt += parseFloat(row.avg_mdcr_alowd_amt || 0);
                p.avg_mdcr_pymt_amt  += parseFloat(row.avg_mdcr_pymt_amt || 0);
                p.count += 1;
            });
            return {
                bySpec, flat, failedBatches,
                partial: failedBatches ? failedBatches + ' of ' + batches.length + ' ZIP batches did not load in time, so totals are incomplete.' : ''
            };
        }
