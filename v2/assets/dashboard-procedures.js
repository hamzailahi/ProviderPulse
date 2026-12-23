// dashboard-procedures.js: part 7 of 8 of the market dashboard's own script (Procedures tab: Medicare, Medicaid, hospital sources, pasted code lists).
// Moved verbatim out of index.html on 2026-12-15 (UX plan 3.5). These are plain scripts that share
// one global scope, loaded in order by index.html: a top-level statement here can use only what
// this part or an earlier one defines, so keep load-time code below the definitions it calls.
        /* ---- Procedures: Medicaid and Medicare hospital sources (migration 036) ----
           Read from the public aggregate tables the "Procedure tables" job loads.
           Every value placed in HTML goes through escHtml. */
        let procSource = 'medicare';
        try { const v = localStorage.getItem('pp.dash.procSource'); if (['medicare', 'outpatient', 'inpatient', 'medicaid'].includes(v)) procSource = v; } catch (e) {}
        let procZips = [];
        let otherProcData = null;        // { source, groups: {name: [rows]}, year }
        // Every source loaded for the area in view, so one search can say where
        // else a code appears without reloading (2026-10-20). Keyed by the ZIP
        // list; a failed load is dropped, never cached (it would read as "none").
        let procCache = { key: '', data: {}, failed: {} };
        let procPendingFilter = '';      // a search carried into another source
        const PROC_ALL = ['medicare', 'outpatient', 'inpatient', 'medicaid'];
        const PROC_CROSS_MAX_ZIPS = 100; // above this, other sources load only when picked
        function procKey() { return procZips.map(z => String(z).padStart(5, '0')).sort().join(','); }
        function procLabel(src) { return src === 'medicare' ? 'Medicare clinicians' : PROC_SOURCES[src].label; }
        function takePendingFilter() { const f = procPendingFilter.trim().toLowerCase(); procPendingFilter = ''; return f; }
        // A load that failed, even in part, is returned once and not kept: the
        // next pick of that source asks again. `failed` stops the "also in"
        // line from re-asking on every keystroke.
        function procLoad(src) {
            if (procCache.key !== procKey()) procCache = { key: procKey(), data: {}, failed: {} };
            const { data, failed } = procCache;
            if (!data[src]) {
                const entry = data[src] = {};
                const drop = () => { if (data[src] === entry) delete data[src]; failed[src] = true; };
                entry.promise = (src === 'medicare' ? loadMedicareProcedures(procZips) : loadOtherProcedures(src, procZips))
                    .then(v => { if (v && v.failedBatches) drop(); else { entry.value = v; delete failed[src]; } return v; },
                          e => { drop(); return { error: (e && e.message) || String(e) }; });
            }
            return data[src].promise;
        }
        // {group, code, description} for every row a loaded source holds.
        function procItems(src, v) {
            const out = [];
            if (src === 'medicare') Object.keys(v.bySpec).forEach(g => Object.values(v.bySpec[g]).forEach(p => out.push({ group: g, code: p.hcpcs_cd, description: p.hcpcs_desc })));
            else Object.keys(v.groups).forEach(g => v.groups[g].forEach(p => out.push({ group: g, code: p.code, description: p.description })));
            return out;
        }
        // Why a source can be empty for a search. Shown with every empty result.
        const PROC_WHY = {
            medicare: "Traditional Medicare covers people 65 and older and some younger people with disabilities, and CMS leaves out any code a clinician billed for fewer than 11 Medicare patients in the year, so pregnancy, newborn and most children's care barely appear. Each row sits at the address the clinician bills Medicare from, often a group's main office rather than every clinic.",
            medicaid: "HHS withholds any provider, code and month with fewer than 12 patients, and each row sits at the provider's listed ZIP.",
            hospital: 'Hospital data lists payment groups (APC for outpatient, DRG for inpatient), not CPT or HCPCS codes, and covers the nearest hospitals only. Search a word to compare.'
        };
        function procWhy(src) { return src === 'medicare' || src === 'medicaid' ? PROC_WHY[src] : PROC_WHY.hospital; }
        function procEmptyHtml(src, filter) {
            return `<div style="font-size:12px;color:var(--text-secondary);margin-bottom:6px;">Nothing in ${escHtml(procLabel(src))} matches "${escHtml(filter)}" in this area.</div>` +
                `<div style="font-size:11px;color:var(--text-muted);line-height:1.45;margin-bottom:10px;">${escHtml(procWhy(src))}</div><div id="procCross"></div>`;
        }
        // Pregnancy searches on Medicare get the reason up front, results or not.
        function procNoteFor(src, filter) {
            const preg = ['pregnancy', 'prenatal', 'obstetric', 'ob', 'delivery', 'c section', 'c-section', 'cesarean'];
            if (src !== 'medicare' || !ProcedureSearch.aliasesIn(filter).some(k => preg.includes(k))) return '';
            return `<div style="font-size:10px;color:var(--text-muted);line-height:1.45;margin-bottom:8px;">${escHtml(PROC_WHY.medicare)} Medicaid carries most pregnancy care.</div>`;
        }
        // "Also in other sources": how many codes match the search in each other
        // source for this area, as buttons that switch source and keep the search.
        function paintCross(filter) {
            const box = document.getElementById('procCross');
            if (!box || !filter || !procZips.length) return;
            const matches = ProcedureSearch.match(filter);
            const parts = [];
            PROC_ALL.filter(src => src !== procSource).forEach(src => {
                const c = procCache.key === procKey() ? procCache.data[src] : null;
                const label = escHtml(procLabel(src));
                if (c && c.value) {
                    const codes = new Set(procItems(src, c.value).filter(it => matches(it.code, it.description) || String(it.group).toLowerCase().includes(filter)).map(it => it.code));
                    parts.push(codes.size
                        ? `<button type="button" class="proc-src proc-cross" data-src="${src}">${label}: ${codes.size} code${codes.size !== 1 ? 's' : ''}</button>`
                        : `<span>${label}: none</span>`);
                } else if (procCache.key === procKey() && procCache.failed[src]) {
                    parts.push(`<button type="button" class="proc-src proc-cross" data-src="${src}">${label}: did not load, try there</button>`);
                } else if (procZips.length <= PROC_CROSS_MAX_ZIPS) {
                    parts.push(`<span>${label}: checking…</span>`);
                    procLoad(src).then(() => {
                        const now = (document.getElementById('proceduresSearch') || {}).value || '';
                        if (now.trim().toLowerCase() === filter) paintCross(filter);
                    });
                } else {
                    parts.push(`<button type="button" class="proc-src proc-cross" data-src="${src}">${label}: search there</button>`);
                }
            });
            const codeLike = /^[a-z]?\d{4,5}[a-z]?$/i.test(filter);
            box.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:10px;color:var(--text-muted);margin-bottom:10px;">Also in other sources: ${parts.join(' ')}</div>` +
                (codeLike && procSource !== 'outpatient' && procSource !== 'inpatient' ? '<div style="font-size:10px;color:var(--text-muted);margin:-4px 0 10px;">Hospital sources list payment groups (APC, DRG), not CPT or HCPCS codes, so a code search finds nothing there.</div>' : '');
            box.querySelectorAll('.proc-cross').forEach(b => b.addEventListener('click', () => setProcSource(b.dataset.src, filter)));
        }
        const PROC_SOURCES = {
            outpatient: { label: 'Medicare hospital outpatient', group: 'hospital', unitNote: 'Hospital outpatient services billed to traditional Medicare, by payment group (APC)',
                cols: [['patients', 'Pts', 'n'], ['services', 'Svcs', 'n'], ['avg_charge', 'Avg Billed', '$'], ['avg_allowed', 'Avg Allowed', '$'], ['avg_paid', 'Avg Paid', '$']],
                foot: 'Pts = unique Medicare patients · Svcs = services · Avg Billed = average hospital charge · Avg Allowed = average Medicare allowed amount · Avg Paid = average Medicare payment. Rows with fewer than 11 patients are withheld by CMS.' },
            inpatient: { label: 'Medicare hospital inpatient', group: 'hospital', unitNote: 'Inpatient stays billed to traditional Medicare, by diagnosis-related group (DRG)',
                cols: [['patients', 'Stays', 'n'], ['avg_charge', 'Avg Billed', '$'], ['avg_allowed', 'Avg Total Paid', '$'], ['avg_paid', 'Avg Medicare Paid', '$']],
                foot: 'Stays = discharges · Avg Billed = average covered charge · Avg Total Paid = average total payment (Medicare, patient and other payers) · Avg Medicare Paid = Medicare\'s share. DRGs with fewer than 11 stays at a hospital are withheld by CMS.' },
            medicaid: { label: 'Medicaid', group: 'specialty', unitNote: 'Medicaid and CHIP claims (fee-for-service and managed care), placed at each provider\'s listed ZIP',
                cols: [['claims', 'Claims', 'n'], ['patient_months', 'Pt-months', 'n'], ['paid', 'Total Paid', '$0'], ['per_claim', 'Paid/Claim', '$'], ['providers', 'Providers', 'n']],
                foot: 'Claims = claim lines · Pt-months = monthly unique patients added across months (a patient seen in three months counts three times, so it is not a head count) · Total Paid = Medicaid paid · Paid/Claim = Total Paid ÷ Claims (a claim line can carry several units, so this is not a price per service and is not comparable with Medicare\'s average). HHS withholds any provider-code-month with fewer than 12 patients, so small practices undercount. State data quality varies.' }
        };

        /* ---- Procedures: a pasted list of codes (2026-10-21) ----------------
           Two or more codes and nothing else in the search box ("43235, 43239,
           45385", or a column pasted from a spreadsheet) switch the panel to a
           code list over every ZIP on the map: Medicare clinicians and Medicaid
           for exactly those codes, by code, by clinician and by ZIP
           (assets/code-list.js). It asks only for those codes, so it is far
           lighter than the panel's whole-area load. A failed or capped request
           marks the result incomplete and is never cached. Hospital sources
           report APC/DRG groups, not codes, so they are not part of a list. */
        const CODE_LIST_MAX_ZIPS = 400;
        let codeListView = 'code';
        let codeListCache = { key: '', value: null };
        let codeListTimer = null, codeListSeq = 0, codeListShown = false;
        async function loadCodeList(codes, zips) {
            const padded = [...new Set(zips.map(z => String(z).padStart(5, '0')))];
            const key = padded.slice().sort().join(',') + '|' + codes.slice().sort().join(',');
            if (codeListCache.key === key && codeListCache.value) return codeListCache.value;
            const H = { 'apikey': SUPABASE_KEY, 'Accept': 'application/json' };
            let failed = 0, capped = false;
            const paged = async (path, maxPages) => {
                const out = [];
                for (let p = 0; p < maxPages; p++) {
                    let res;
                    try { res = await fetch(`${SUPABASE_URL}/rest/v1/${path}&limit=1000&offset=${p * 1000}`, { headers: H }); } catch (e) { failed++; return out; }
                    if (!res.ok) { failed++; return out; }
                    const b = await res.json();
                    if (!Array.isArray(b)) { failed++; return out; }
                    out.push(...b);
                    if (b.length < 1000) return out;
                }
                capped = true;
                return out;
            };
            const groups = n => { const g = []; for (let i = 0; i < padded.length; i += n) g.push(padded.slice(i, i + n)); return g; };
            const inParallel = async (gs, k, fn) => { const out = []; for (let i = 0; i < gs.length; i += k) (await Promise.all(gs.slice(i, i + k).map(fn))).forEach(r => out.push(...r)); return out; };
            const list = codes.map(encodeURIComponent).join(',');
            const sel = 'npi,provider_name,first_name,credentials,entity_code,city,zip,specialty,hcpcs_cd,hcpcs_desc,place_of_service,tot_benes,tot_srvcs,avg_mdcr_alowd_amt,avg_mdcr_pymt_amt';
            const [med, mcd, descRows] = await Promise.all([
                inParallel(groups(10), 4, g => paged(`cms_procedures_full?zip=in.(${g.join(',')})&hcpcs_cd=in.(${list})&select=${sel}&order=npi,hcpcs_cd,place_of_service,id`, 20)),
                inParallel(groups(50), 3, g => paged(`medicaid_procedures?zip=in.(${g.join(',')})&code=in.(${list})&select=zip,specialty,code,claims,paid,providers&order=zip,specialty,code`, 20)),
                paged(`procedure_codes?code=in.(${list})&select=code,description&order=code`, 1)
            ]);
            const desc = {};
            descRows.forEach(d => { desc[String(d.code).toUpperCase()] = d.description; });
            const value = { summary: CodeList.summarize(codes, med, mcd, desc), med, mcd, zips: padded.length, failed, capped };
            if (!failed && !capped) codeListCache = { key, value };
            return value;
        }
        function runCodeList(list, immediate) {
            if (codeListTimer) clearTimeout(codeListTimer);
            const seq = ++codeListSeq;
            const go = async () => {
                codeListTimer = null;
                const el = document.getElementById('proceduresContent');
                if (!procZips.length) { el.innerHTML = '<em style="color:var(--text-muted);font-size:12px;">Search a ZIP, city or state first; a code list covers every ZIP on the map.</em>'; return; }
                if (procZips.length > CODE_LIST_MAX_ZIPS) {
                    el.innerHTML = `<em style="color:var(--orange);font-size:12px;">The map holds ${procZips.length.toLocaleString()} ZIPs; a code list covers up to ${CODE_LIST_MAX_ZIPS}. Search a city or a ZIP and add neighbor rings.</em>`;
                    return;
                }
                el.innerHTML = `<em style="color:var(--text-muted);font-size:12px;">Loading ${list.codes.length} codes across ${procZips.length} ZIP${procZips.length === 1 ? '' : 's'}...</em>`;
                let r;
                try { r = await loadCodeList(list.codes, procZips); } catch (e) { r = { error: (e && e.message) || String(e) }; }
                if (seq !== codeListSeq) return;   // the box changed while loading
                codeListShown = true;
                renderCodeList(list, r);
            };
            if (immediate) go(); else codeListTimer = setTimeout(go, 350);
        }
        function renderCodeList(list, r) {
            const el = document.getElementById('proceduresContent');
            if (r.error) { el.innerHTML = `<em style="color:var(--orange);font-size:12px;">The code list did not load: ${escHtml(r.error)}</em>`; return; }
            const s = r.summary;
            const n = v => v != null && v !== 0 ? Math.round(v).toLocaleString() : (v === 0 ? '0' : '--');
            const d0 = v => v ? '$' + Math.round(v).toLocaleString() : '--';
            const d2 = v => v != null ? '$' + Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '--';
            const th = t => `<th style="text-align:right;padding:4px 6px;font-weight:600;color:var(--text-secondary);white-space:nowrap;border-bottom:1px solid var(--border);">${t}</th>`;
            const thL = t => `<th style="text-align:left;padding:4px 6px;font-weight:600;color:var(--text-secondary);white-space:nowrap;border-bottom:1px solid var(--border);">${t}</th>`;
            const td = v => `<td style="text-align:right;padding:4px 6px;white-space:nowrap;border-bottom:1px solid var(--border);">${v}</td>`;
            const tdL = (v, w) => `<td style="text-align:left;padding:4px 6px;border-bottom:1px solid var(--border);${w ? 'min-width:' + w + 'px;' : ''}">${v}</td>`;
            const table = (head, rows) => `<div style="overflow-x:auto;margin-bottom:10px;"><table style="border-collapse:collapse;font-size:11px;width:100%;color:var(--text-primary);"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
            const views = { code: 'By code', clinician: 'By clinician', zip: 'By ZIP' };
            const bad = r.failed || r.capped;
            let html = `<div style="font-size:12px;font-weight:600;margin-bottom:4px;">${s.codes.length} codes across ${r.zips} ZIP${r.zips === 1 ? '' : 's'} on the map</div>` +
                `<div style="font-size:11px;color:var(--text-secondary);line-height:1.5;margin-bottom:8px;">Medicare (2024): ${n(s.totals.billers)} clinicians and organizations, ${n(s.totals.services)} services, about ${d0(s.totals.paid)} paid. Medicaid (2024): ${n(s.totals.mcdClaims)} claim lines, ${d0(s.totals.mcdPaid)} paid.` +
                (list.ignored ? ` Only the first ${CodeList.MAX_CODES} codes are used.` : '') + `</div>` +
                (bad ? `<div style="font-size:11px;color:var(--orange);margin-bottom:8px;">Some requests ${r.failed ? 'failed or timed out' : 'hit the page limit'}, so these totals are incomplete (floors). <span id="codeListRetry" style="cursor:pointer;text-decoration:underline;">Try again</span></div>` : '') +
                `<div role="group" aria-label="Code list view" style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px;">` +
                Object.keys(views).map(v => `<button type="button" class="proc-src code-list-view" data-view="${v}" aria-pressed="${codeListView === v}">${views[v]}</button>`).join('') +
                `<button type="button" class="proc-src" id="codeListCopy">Copy as CSV</button>` +
                `<button type="button" class="proc-src" id="codeListDownload" title="One Excel file: Medicare by code, clinician and row, Medicaid, by ZIP, and the matching hospital groups">Download all (Excel)</button></div>`;
            if (procSource === 'outpatient' || procSource === 'inpatient') html += `<div style="font-size:11px;color:var(--text-secondary);line-height:1.45;margin-bottom:8px;">Hospitals report payment groups (${procSource === 'outpatient' ? 'APC' : 'DRG'}), not CPT codes, so a code list shows Medicare clinicians and Medicaid here. Download all adds the hospital groups that match your codes' topics.</div>`;
            if (codeListView === 'code') {
                html += table(thL('Code') + thL('Description') + th('Billers') + th('Patients') + th('Services') + th('Office / facility') + th('Avg allowed') + th('Avg paid') + th('Doctor fee') + th('Facility fee') + th('Est. Medicare paid') + th('Medicaid claims') + th('Medicaid paid'),
                    s.codes.map(c => '<tr>' + tdL(`<b>${escHtml(c.code)}</b>`) + tdL(escHtml(c.description || ''), 180) + td(n(c.billers)) + td(n(c.patients)) + td(n(c.services)) +
                        td(c.services ? `${n(c.office)} / ${n(c.facility)}` : '--') + td(d2(c.avgAllowed)) + td(d2(c.avgPaid)) + td(d2(c.clinicianAvgPaid)) + td(d2(c.orgAvgPaid)) + td(d0(c.paid)) + td(c.inMedicaid ? n(c.mcdClaims) : '--') + td(c.inMedicaid ? d0(c.mcdPaid) : '--') + '</tr>').join(''));
            } else if (codeListView === 'clinician') {
                const shown = s.clinicians.slice(0, 200);
                html += (s.clinicians.length > shown.length ? `<div style="font-size:10px;color:var(--text-muted);margin-bottom:6px;">Showing the top ${shown.length} of ${s.clinicians.length.toLocaleString()} by estimated Medicare paid. Copy as CSV has them all.</div>` : '') +
                    table(thL('Clinician or organization') + thL('Specialty') + thL('City') + th('Codes') + thL('Top code') + th('Patients') + th('Services') + th('Est. Medicare paid'),
                        shown.map(c => '<tr>' + tdL(`${escHtml(c.name)}${c.credentials ? ', ' + escHtml(c.credentials) : ''}<div style="font-size:10px;color:var(--text-muted);">NPI ${escHtml(c.npi)}${c.organization ? ' · organization' : ''}</div>`, 150) +
                            tdL(escHtml(c.specialty), 110) + tdL(escHtml(c.city) + ' ' + escHtml(c.zip)) + td(n(c.codes)) + tdL(escHtml(c.topCode || '')) + td(n(c.patients)) + td(n(c.services)) + td(d0(c.paid)) + '</tr>').join(''));
            } else {
                html += table(thL('ZIP') + th('Medicare billers') + th('Medicare services') + th('Est. Medicare paid') + th('Medicaid claims') + th('Medicaid paid'),
                    s.zips.map(z => '<tr>' + tdL(`<b>${escHtml(z.zip)}</b>`) + td(n(z.billers)) + td(n(z.services)) + td(d0(z.paid)) + td(n(z.mcdClaims)) + td(d0(z.mcdPaid)) + '</tr>').join('')) +
                    `<div style="font-size:10px;color:var(--text-muted);margin-bottom:8px;">${s.zips.length} of ${r.zips} ZIPs have rows for these codes; the rest show none in either source.</div>`;
            }
            const odd = s.codes.filter(c => c.mcdCheck);
            if (odd.length) html += `<div style="font-size:11px;color:var(--orange);line-height:1.45;margin-bottom:8px;"><b>Medicaid per claim line looks unreliable for ${odd.map(c => escHtml(c.code)).join(', ')}:</b> more than three times Medicare's average per service here, so those claim lines likely carry several units. Use their claim counts, not their amounts, as a rate.</div>`;
            if (s.missing.length) html += `<div style="font-size:11px;color:var(--text-secondary);line-height:1.45;margin-bottom:8px;"><b>No rows in this area:</b> ${s.missing.map(escHtml).join(', ')}. CMS leaves out any code a clinician billed for fewer than 11 Medicare patients, and HHS any provider-code-month under 12 Medicaid patients. Facility codes (such as C codes) are billed by hospitals and surgery centers, which report payment groups instead.</div>`;
            html += `<div style="font-size:10px;color:var(--text-muted);line-height:1.5;">Medicare is traditional Medicare only (65+ and some disabled), at the address each clinician bills from. Patients are summed across billers. One procedure can appear under several billers (the physician, the surgery center, anesthesia, pathology), so do not add services across codes as a count of procedures. Office / facility splits Medicare services by place of service. Avg paid blends every biller; Doctor fee is the clinicians' own average (entity I) and Facility fee the surgery centers' and other organizations' (entity O), so quote Doctor fee for what a physician is paid. Est. Medicare paid = services × average paid. Medicaid is the state's Medicaid and CHIP claims at the provider's ZIP, without clinician names; HHS withholds small counts, so these are floors, and a claim line can carry several units, so Medicaid paid per claim line is not a price per service. Hospital payment groups (APC, DRG) are on the hospital toggles.</div>`;
            el.innerHTML = html;
            el.querySelectorAll('.code-list-view').forEach(b => b.addEventListener('click', () => { codeListView = b.dataset.view; renderCodeList(list, r); }));
            const dl = document.getElementById('codeListDownload');
            if (dl) dl.addEventListener('click', () => downloadCodeList(list, r, dl));
            const retry = document.getElementById('codeListRetry');
            if (retry) retry.addEventListener('click', () => runCodeList(list, true));
            const copy = document.getElementById('codeListCopy');
            if (copy) copy.addEventListener('click', () => {
                const cols = codeListView === 'code'
                    ? [['Code', 'code'], ['Description', 'description'], ['Medicare billers', 'billers'], ['Medicare patients (summed)', 'patients'], ['Medicare services', 'services'], ['Office services', 'office'], ['Facility services', 'facility'], ['Avg allowed', 'avgAllowed'], ['Avg paid (blended)', 'avgPaid'], ['Clinician avg paid (doctor fee)', 'clinicianAvgPaid'], ['Organization avg paid (facility fee)', 'orgAvgPaid'], ['Est. Medicare paid', 'paid'], ['Medicaid claim lines', 'mcdClaims'], ['Medicaid paid', 'mcdPaid']]
                    : codeListView === 'clinician'
                        ? [['NPI', 'npi'], ['Name', 'name'], ['Credentials', 'credentials'], ['Specialty', 'specialty'], ['City', 'city'], ['ZIP', 'zip'], ['Codes billed', 'codes'], ['Top code', 'topCode'], ['Medicare patients (summed)', 'patients'], ['Medicare services', 'services'], ['Est. Medicare paid', 'paid']]
                        : [['ZIP', 'zip'], ['Medicare billers', 'billers'], ['Medicare services', 'services'], ['Est. Medicare paid', 'paid'], ['Medicaid claim lines', 'mcdClaims'], ['Medicaid paid', 'mcdPaid']];
                const rows = codeListView === 'code' ? s.codes : codeListView === 'clinician' ? s.clinicians : s.zips;
                const text = CodeList.toCsv(rows, cols);
                (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Copy failed'; });
            });
        }

        // Download all (2026-10-21): one Excel file with every view, the raw
        // rows and the hospital groups matched by topic (CodeList.workbook).
        // SheetJS loads only on the first click. Hospital sources load through
        // procLoad (cached per area); a failed load is written as a failed
        // load, never as "no hospital groups".
        let xlsxLib = null;
        function loadXlsx() {
            if (window.XLSX) return Promise.resolve(window.XLSX);
            if (!xlsxLib) xlsxLib = new Promise((resolve, reject) => {
                const js = document.createElement('script');
                js.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
                js.onload = () => window.XLSX ? resolve(window.XLSX) : reject(new Error('spreadsheet library missing'));
                js.onerror = () => { xlsxLib = null; reject(new Error('the spreadsheet library did not load')); };
                document.head.appendChild(js);
            });
            return xlsxLib;
        }
        async function downloadCodeList(list, r, btn) {
            const label = btn.textContent;
            btn.disabled = true; btn.textContent = 'Preparing…';
            try {
                const hospital = async src => {
                    const v = await procLoad(src);
                    if (!v || v.error || v.failedBatches) return { rows: [], failed: true };
                    const rows = [];
                    Object.keys(v.groups).forEach(g => v.groups[g].forEach(row => rows.push({ ...row, miles: v.groupOrder && v.groupOrder[g] >= 0 ? v.groupOrder[g] : null })));
                    return { rows, failed: false };
                };
                const [XLSX, outpatient, inpatient] = await Promise.all([loadXlsx(), hospital('outpatient'), hospital('inpatient')]);
                const place = ((document.getElementById('addressInput') || {}).value || '').trim();
                const sheets = CodeList.workbook({ place, zips: r.zips, year: 2024, codes: list.codes, summary: r.summary, med: r.med, mcd: r.mcd,
                    outpatient, inpatient, incomplete: !!(r.failed || r.capped) });
                const wb = XLSX.utils.book_new();
                sheets.forEach(sh => {
                    const ws = XLSX.utils.aoa_to_sheet(sh.rows);
                    const widths = (sh.rows[0] || []).map((_, i) => ({ wch: Math.min(48, Math.max(8, ...sh.rows.slice(0, 200).map(row => String(row[i] == null ? '' : row[i]).length))) }));
                    ws['!cols'] = sh.name === 'Notes' ? [{ wch: 110 }, { wch: 50 }] : widths;
                    XLSX.utils.book_append_sheet(wb, ws, sh.name);
                });
                const slug = (place || 'area').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'area';
                XLSX.writeFile(wb, `procedure-codes-${slug}-2024.xlsx`);
                btn.textContent = 'Downloaded';
            } catch (e) {
                btn.textContent = 'Download failed, try again';
                console.error('code list download', e);
            }
            btn.disabled = false;
            setTimeout(() => { btn.textContent = label; }, 4000);
        }

        // Children's care opens on Medicaid (2026-12-23, the user's choice). The
        // specialty only moves the source by itself; a source the reader picks
        // stands until the specialty changes, and only that pick is remembered.
        const MEDICAID_FIRST = ['Pediatrics (children)'];
        const MEDICAID_FIRST_WHY = 'Medicaid and CHIP come first for children\'s care. Traditional Medicare mostly covers people 65 and older, so it holds very little of it.';
        let procSpec = '', procBefore = null;
        function procForSpecialty(label) {
            label = label || '';
            if (label === procSpec) return;
            procSpec = label;
            if (MEDICAID_FIRST.includes(label)) {
                if (procSource !== 'medicaid') { procBefore = procSource; setProcSource('medicaid', (document.getElementById('proceduresSearch') || {}).value || '', true); }
                else if (otherProcData) renderOtherProcedures(((document.getElementById('proceduresSearch') || {}).value || '').trim().toLowerCase());
            } else if (procBefore) {
                const back = procBefore; procBefore = null;
                setProcSource(back, (document.getElementById('proceduresSearch') || {}).value || '', true);
            }
        }
        function procSpecNote() {
            return MEDICAID_FIRST.includes(procSpec) ? `<div class="proc-note">${escHtml(MEDICAID_FIRST_WHY)}</div>` : '';
        }
        function setProcSource(src, keepFilter, auto) {
            procSource = src;
            procPendingFilter = keepFilter || '';
            if (!auto) { procBefore = null; try { localStorage.setItem('pp.dash.procSource', src); } catch (e) {} }
            document.querySelectorAll('#procSourceToggle .proc-src').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.src === src)));
            const searchEl = document.getElementById('proceduresSearch');
            if (searchEl) {
                searchEl.value = procPendingFilter;
                searchEl.placeholder = src === 'medicare' || src === 'medicaid' ? 'colonoscopy, or codes: 11102, 99213'
                    : 'A word, a payment group, or a hospital';
            }
            procMeta();
            if (procZips.length) fetchProceduresData(procZips);
            else document.getElementById('proceduresContent').innerHTML =
                `<em style="color:var(--text-muted);font-size:12px;">Click a ZIP boundary or search a ZIP to load ${escHtml(src === 'medicare' ? 'Medicare' : PROC_SOURCES[src].label)} procedure data.</em>`;
        }
        document.querySelectorAll('#procSourceToggle .proc-src').forEach(b => {
            b.addEventListener('click', () => setProcSource(b.dataset.src, (document.getElementById('proceduresSearch') || {}).value || ''));
            b.setAttribute('aria-pressed', String(b.dataset.src === procSource));
        });
        // The design's source note and "Try" examples (2026-11-03). What each
        // source covers, in one line; the examples fill the box and search.
        const PROC_META = {
            medicare: 'What clinicians billed traditional Medicare, by the clinician\'s practice ZIP (CMS, 2024). Codes with fewer than 11 patients are left out by CMS.',
            outpatient: 'Hospital outpatient services billed to traditional Medicare, by payment group (APC), for the hospitals nearest the map. Fewer than 11 patients withheld.',
            inpatient: 'Inpatient stays billed to traditional Medicare, by diagnosis group (DRG), for the hospitals nearest the map. Fewer than 11 stays withheld.',
            medicaid: 'Medicaid and CHIP claims placed at each provider\'s listed ZIP (HHS, newest year). Cells under 12 patients are withheld.'
        };
        function procMeta() {
            const m = document.getElementById('proc-meta'); if (m) m.textContent = PROC_META[procSource] || '';
            const sub = document.getElementById('proc-sub');
            if (sub) sub.textContent = procZips && procZips.length ? 'Billed by providers in the ' + procZips.length.toLocaleString() + ' ZIP' + (procZips.length === 1 ? '' : 's') + ' on the map' : 'Search an area to load what its providers bill';
        }
        document.querySelectorAll('.pr-chip').forEach(b => b.addEventListener('click', () => {
            const box = document.getElementById('proceduresSearch');
            if (!box) return;
            box.value = b.dataset.q;
            filterProcedures(box.value);
        }));
        procMeta();

        async function procPaged(path) {
            let all = [], offset = 0;
            while (true) {
                const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}&limit=1000&offset=${offset}`, { headers: { 'apikey': SUPABASE_KEY, 'Accept': 'application/json' } });
                if (res.status === 404) throw new Error('not loaded yet');
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const batch = await res.json();
                all = all.concat(batch);
                if (batch.length < 1000 || all.length >= 50000) break;
                offset += 1000;
            }
            return all;
        }

        let hospitalRadius = null;       // miles searched for the hospital sources
        let groupOrder = {};             // hospital group name -> distance, for nearest-first order

        // Hospitals near the loaded ZIPs: the ZIPs' ZCTA centroids (CDC PLACES)
        // averaged to one centre, then medicare_hospitals (migration 037) within
        // a box, kept by true distance. Hospitals with no centroid still match by
        // exact ZIP. At most the 15 nearest.
        async function nearbyHospitals(zips) {
            const pad = zips.map(z => String(z).padStart(5, '0'));
            const pts = [];
            for (let i = 0; i < pad.length; i += 150) {
                (await procPaged(`cdc_places?measureid=eq.DENTAL&zip=in.(${pad.slice(i, i + 150).join(',')})&select=zip,lat,lon`))
                    .forEach(r => { if (r.lat != null && r.lon != null) pts.push([+r.lat, +r.lon]); });
            }
            const exact = await procPaged(`medicare_hospitals?zip=in.(${pad.slice(0, 300).join(',')})&select=ccn,hospital,zip,lat,lon`);
            if (!pts.length) return { radius: null, hospitals: exact.map(h => ({ ...h, miles: null })).slice(0, 15) };
            const lat = pts.reduce((a, p) => a + p[0], 0) / pts.length, lon = pts.reduce((a, p) => a + p[1], 0) / pts.length;
            const miles = (aLat, aLon, bLat, bLon) => {
                const R = 3958.8, r = Math.PI / 180, dLat = (bLat - aLat) * r, dLon = (bLon - aLon) * r;
                const x = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLon / 2) ** 2;
                return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
            };
            const dLat = 50 / 69, dLon = 50 / (69 * Math.max(0.2, Math.cos(lat * Math.PI / 180)));
            const box = await procPaged(`medicare_hospitals?lat=gte.${(lat - dLat).toFixed(4)}&lat=lte.${(lat + dLat).toFixed(4)}&lon=gte.${(lon - dLon).toFixed(4)}&lon=lte.${(lon + dLon).toFixed(4)}&select=ccn,hospital,zip,lat,lon`);
            const all = {};
            box.forEach(h => { all[h.ccn] = { ...h, miles: miles(lat, lon, +h.lat, +h.lon) }; });
            exact.forEach(h => { if (!all[h.ccn]) all[h.ccn] = { ...h, miles: h.lat != null ? miles(lat, lon, +h.lat, +h.lon) : null }; });
            const list = Object.values(all).sort((a, b) => (a.miles ?? -1) - (b.miles ?? -1));
            for (const radius of [25, 50]) {
                const inR = list.filter(h => h.miles == null || h.miles <= radius);
                if (inR.length) return { radius, hospitals: inR.slice(0, 15) };
            }
            return { radius: 50, hospitals: [] };
        }

        async function fetchOtherProcedures() {
            const src = procSource, cfg = PROC_SOURCES[src];
            const el = document.getElementById('proceduresContent');
            otherProcData = null; groupOrder = {}; hospitalRadius = null;
            if (!procZips.length) { el.innerHTML = '<em style="color:var(--text-muted);font-size:12px;">No ZIPs loaded.</em>'; return; }
            el.innerHTML = `<em style="color:var(--text-muted);font-size:12px;">Loading ${escHtml(cfg.label)} procedure data...</em>`;
            const area = procKey();
            const r = await procLoad(src);
            if (procSource !== src || procKey() !== area) return;   // switched source or area while loading
            if (r.error) {
                el.innerHTML = r.error === 'not loaded yet'
                    ? `<em style="color:var(--text-muted);font-size:12px;">${escHtml(cfg.label)} procedure data has not been loaded yet.</em>`
                    : `<em style="color:var(--orange);font-size:12px;">Error: ${escHtml(r.error)}</em>`;
                return;
            }
            if (!Object.keys(r.groups).length) {
                el.innerHTML = `<em style="color:var(--text-muted);font-size:12px;">No ${escHtml(cfg.label)} procedure data ${src === 'medicaid' ? 'for these ZIPs' : 'for hospitals within 50 miles'}.</em>`;
                return;
            }
            groupOrder = r.groupOrder; hospitalRadius = r.radius;
            otherProcData = { source: src, groups: r.groups, year: r.year };
            renderOtherProcedures(takePendingFilter());
        }

        // Loads one non-Part-B source for the ZIPs, without touching the page.
        async function loadOtherProcedures(src, zips) {
            const pad = [...new Set(zips.map(z => String(z).padStart(5, '0')))];
            const groups = {}, order = {}; let year = null, radius = null;
            if (src === 'medicaid') {
                // 50 ZIPs per request, four at a time: one request naming every
                // ZIP in a state is a URL too long to send and a query too slow.
                const chunks = [];
                for (let i = 0; i < pad.length; i += 50) chunks.push(pad.slice(i, i + 50));
                let rows = [];
                for (let i = 0; i < chunks.length; i += 4) {
                    (await Promise.all(chunks.slice(i, i + 4).map(c => procPaged(`medicaid_procedures?zip=in.(${c.join(',')})&select=specialty,code,claims,patient_months,paid,providers,year&order=specialty,code`))))
                        .forEach(r => { rows = rows.concat(r); });
                }
                const codes = [...new Set(rows.map(r => r.code))];
                const desc = {};
                for (let i = 0; i < codes.length; i += 150) {
                    const chunk = codes.slice(i, i + 150).map(c => encodeURIComponent(c)).join(',');
                    (await procPaged(`procedure_codes?code=in.(${chunk})&select=code,description`)).forEach(d => { desc[d.code] = d.description; });
                }
                const by = {};
                rows.forEach(r => {
                    year = r.year;
                    const k = r.specialty + '\u0000' + r.code;
                    const p = by[k] || (by[k] = { group: r.specialty, code: r.code, description: desc[r.code] || null, claims: 0, patient_months: 0, paid: 0, providers: 0 });
                    p.claims += Number(r.claims) || 0; p.patient_months += Number(r.patient_months) || 0;
                    p.paid += Number(r.paid) || 0; p.providers += Number(r.providers) || 0;
                });
                Object.values(by).forEach(p => { p.per_claim = p.claims ? p.paid / p.claims : null; (groups[p.group] = groups[p.group] || []).push(p); });
            } else {
                // Hospitals bill under one address per hospital (often a system's
                // parent campus), so most ZIPs hold none: list the nearest within
                // 25 miles of the area's centre (50 if none), not exact ZIP matches.
                // Outpatient and inpatient share one lookup per area.
                const data = procCache.data;
                if (!data.__near) data.__near = nearbyHospitals(zips).catch(e => { delete data.__near; throw e; });
                const near = await data.__near;
                radius = near.radius;
                if (near.hospitals.length) {
                    const byCcn = {}; near.hospitals.forEach(h => { byCcn[h.ccn] = h; });
                    const rows = await procPaged(`medicare_hospital_procedures?ccn=in.(${near.hospitals.map(h => encodeURIComponent(h.ccn)).join(',')})&setting=eq.${src}&select=ccn,hospital,code,description,patients,services,avg_charge,avg_allowed,avg_paid,year&order=ccn,code`);
                    rows.forEach(r => {
                        year = r.year;
                        const h = byCcn[r.ccn], d = h && h.miles != null ? h.miles : null;
                        const name = r.hospital + (d == null ? ' · in this ZIP' : ' · ' + (d < 1 ? 'under 1' : Math.round(d)) + ' mi');
                        (groups[name] = groups[name] || []).push({ ...r, group: name });
                        order[name] = d == null ? -1 : d;
                    });
                }
            }
            return { groups, year, radius, groupOrder: order };
        }

        function renderOtherProcedures(filter) {
            if (filter && CodeList.parse(filter).isList) { runCodeList(CodeList.parse(filter), true); return; }
            const el = document.getElementById('proceduresContent');
            if (!otherProcData || otherProcData.source !== procSource) return;
            const cfg = PROC_SOURCES[otherProcData.source];
            const sortKey = cfg.cols[0][0];
            const fmtN = v => v != null ? Math.round(v).toLocaleString() : '--';
            const fmtD = v => v != null ? '$' + Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '--';
            const fmtD0 = v => v != null ? '$' + Math.round(v).toLocaleString() : '--';
            const cell = (t, v) => t === '$' ? fmtD(v) : t === '$0' ? fmtD0(v) : fmtN(v);
            let html = '', shown = 0;
            const names = cfg.group === 'hospital'
                ? Object.keys(otherProcData.groups).sort((a, b) => (groupOrder[a] ?? 999) - (groupOrder[b] ?? 999))
                : Object.keys(otherProcData.groups).sort((a, b) =>
                    otherProcData.groups[b].reduce((s, p) => s + (p[sortKey] || 0), 0) - otherProcData.groups[a].reduce((s, p) => s + (p[sortKey] || 0), 0));
            // On Medicaid, a children's search reads its own specialty's codes first.
            if (cfg.group !== 'hospital' && MEDICAID_FIRST.includes(procSpec) && window.ppSpecialty) {
                const own = window.ppSpecialty.medicaidNames(procSpec);
                names.sort((a, b) => own.includes(b) - own.includes(a));
            }
            const matches = ProcedureSearch.match(filter);
            names.forEach(name => {
                const groupMatch = !filter || name.toLowerCase().includes(filter);
                const procs = otherProcData.groups[name]
                    .filter(p => groupMatch || matches(p.code, p.description))
                    .sort((a, b) => (b[sortKey] || 0) - (a[sortKey] || 0));
                if (!procs.length) return;
                shown += procs.length;
                const color = '#115E59';   // one ink for every group (design system, 2026-11-03)
                const max = procs[0][sortKey] || 1;
                html += `<div style="margin-bottom:18px;">
                    <div style="font-size:11px;font-weight:600;color:${color};text-transform:uppercase;letter-spacing:0.05em;margin-bottom:6px;padding-bottom:4px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;">
                        <span>${escHtml(name)}</span>
                        <span style="font-weight:400;font-size:10px;color:var(--text-muted);white-space:nowrap;">${procs.length} code${procs.length !== 1 ? 's' : ''}</span>
                    </div>
                    <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:10px;min-width:480px;">
                    <thead><tr style="background:var(--bg-surface);"><th style="text-align:left;padding:5px 4px;color:var(--text-muted);font-weight:500;border-bottom:1px solid var(--border);">Procedure</th>
                    ${cfg.cols.map(c => `<th style="text-align:right;padding:5px 4px;color:var(--text-muted);font-weight:500;border-bottom:1px solid var(--border);white-space:nowrap;">${escHtml(c[1])}</th>`).join('')}</tr></thead><tbody>
                    ${procs.map(p => `<tr style="border-bottom:1px solid var(--border);">
                        <td style="padding:5px 4px;max-width:200px;">
                            <div style="color:var(--text-muted);font-size:9px;">${escHtml(p.code)}</div>
                            <div style="color:var(--text-secondary);line-height:1.3;">${p.description ? escHtml(p.description) : '<span style="color:var(--text-muted);">No public description (often a state-specific Medicaid code)</span>'}</div>
                            <div style="background:var(--bg-elevated);border-radius:2px;height:2px;margin-top:3px;overflow:hidden;"><div style="width:${Math.min(100, Math.round((p[sortKey] || 0) / max * 100))}%;height:100%;background:${color};"></div></div>
                        </td>
                        ${cfg.cols.map((c, i) => `<td style="padding:5px 4px;text-align:right;white-space:nowrap;${i === 0 ? `font-weight:600;color:${color};` : 'color:var(--text-secondary);'}">${cell(c[2], p[c[0]])}</td>`).join('')}
                    </tr>`).join('')}
                    </tbody></table></div></div>`;
            });
            if (!html) { el.innerHTML = procEmptyHtml(otherProcData.source, filter); paintCross(filter); return; }
            const groupWord = cfg.group === 'hospital' ? 'hospitals' : 'specialties';
            const summary = filter
                ? `<div style="font-size:10px;color:var(--accent);margin-bottom:10px;">Showing ${shown} results for "${escHtml(filter)}". <span style="cursor:pointer;text-decoration:underline;" onclick="document.getElementById('proceduresSearch').value='';filterProcedures('')">Clear</span></div><div id="procCross"></div>`
                : procSpecNote() + `<div style="font-size:10px;color:var(--text-muted);margin-bottom:10px;">${cfg.group === 'hospital' && hospitalRadius ? `Nearest hospitals within ${hospitalRadius} miles, closest first (distance from the centre of the area in view; a hospital is listed at the address it bills Medicare under). ` : ''}${shown.toLocaleString()} code${shown !== 1 ? 's' : ''} across ${names.length} ${names.length !== 1 ? groupWord : groupWord.replace(/ies$/, 'y').replace(/s$/, '')} · ${escHtml(otherProcData.year || '')} ${escHtml(cfg.unitNote)}</div>`;
            el.innerHTML = summary + html + `<div style="font-size:10px;color:var(--text-muted);margin-top:8px;">${escHtml(cfg.foot)}</div>`;
            if (filter) paintCross(filter);
        }


