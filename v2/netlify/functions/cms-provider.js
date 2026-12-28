const https = require('https');

// Read-through cache for CMS lookups (migration 017, cms_provider_cache).
// Without it, every map popup open fired a live request to data.cms.gov with
// no persistence beyond the browser tab's in-memory cmsCache -- gone on
// refresh, never shared across visitors, and repeated forever for NPIs CMS
// doesn't cover at all (a doula, a facility). CMS's own file only refreshes
// quarterly, so a found:true row is treated as fresh for CACHE_TTL_DAYS before
// refetching.
//
// found:false rows get a much shorter TTL. A "not found" answer is cheap to
// double-check, and the alternative is worse: a slow or failed CMS response
// and a genuine "CMS has never heard of this NPI" both used to collapse to
// the same value here, so one flaky request could get permanently cached as
// false for the full TTL. That already happened live on 2026-08-14 -- a real
// CMS record (confirmed by querying CMS directly) came back found:false from
// this function and stayed that way on repeat calls, because a fetch failure
// had been written to the cache as if it were a confirmed miss. The fix below
// is fetchFromCMS/fetchFromCMSGet now distinguishing "CMS answered and the
// result set was empty" from "we didn't get an answer" -- only the former is
// ever written to the cache. The short TTL on genuine misses is a second,
// independent safety margin on top of that, not a substitute for it.
//
// BLOCKED (checked 2026-12-22 from Netlify and from another cloud server): CMS's
// front door (Akamai) answers every call from our servers with 403 "Access
// Denied", in under a second, while the same query works from a home browser. Do
// not work around it. The patient page reads clinician_status instead; only the
// dashboard popup still calls this, and shows nothing when it fails.
const CACHE_TTL_DAYS = 90;
const CACHE_TTL_DAYS_NOT_FOUND = 7;

async function readCache(npi, env) {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
    try {
        const res = await fetch(
            `${env.SUPABASE_URL}/rest/v1/cms_provider_cache?npi=eq.${npi}&select=*&limit=1`,
            {
                headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
                signal: AbortSignal.timeout(1000)
            }
        );
        if (!res.ok) return null;          // table missing, etc. -- fall through to a live fetch
        const rows = await res.json();
        const row = rows && rows[0];
        if (!row) return null;
        const ttl = row.found ? CACHE_TTL_DAYS : CACHE_TTL_DAYS_NOT_FOUND;
        const ageDays = (Date.now() - new Date(row.fetched_at).getTime()) / 86400000;
        if (ageDays > ttl) return null;
        return row;
    } catch (e) {
        return null;                        // cache is an optimization, never a hard dependency
    }
}

async function writeCache(result, env) {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return;
    try {
        await fetch(`${env.SUPABASE_URL}/rest/v1/cms_provider_cache`, {
            method: 'POST',
            headers: {
                apikey: env.SUPABASE_SERVICE_ROLE_KEY,
                Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
                'Content-Type': 'application/json',
                Prefer: 'resolution=merge-duplicates'
            },
            body: JSON.stringify({ ...result, fetched_at: new Date().toISOString() }),
            signal: AbortSignal.timeout(1000)
        });
    } catch (e) {
        // A failed cache write must never fail the request -- the popup already
        // has its answer, this was only trying to save the next visitor a round trip.
    }
}

// A cache row's shape matches the API response exactly except for one thing:
// PostgREST returns secondary_specialties as a real array already, so this is
// only needed to strip the DB-only fetched_at field back off before sending.
function rowToResult(row, npi) {
    // Rows cached before 2026-12-28 carry an address and a phone. No page uses them,
    // and they may be a home's (migration 072), so they never leave here.
    const { fetched_at, address, phone, ...rest } = row;
    return { ...rest, npi };
}

// Why there was no answer (2026-12-22). Every failure used to read the same, so a
// refusal in half a second was shown to patients as "didn't answer in time".
// `failure` is one of timeout, blocked (CMS refused: 401, 403 or 429),
// error (any other status, or an answer we cannot read) or network. The
// status and CMS's own message go in the log and the reply; the request
// carries no key, so there is nothing secret in either.
function failed(failure, status, detail) {
    const e = new Error([failure, status, detail].filter(Boolean).join(' '));
    e.failure = failure; e.status = status || null;
    e.detail = String(detail || '').replace(/<(style|title)[\s\S]*?<\/\1>|<[^>]*>/gi, ' ').replace(/&#(\d+);/g, (m, n) => String.fromCharCode(n)).replace(/\s+/g, ' ').trim().slice(0, 200) || null;
    return e;
}
function read(res, data) {
    if (res.statusCode < 200 || res.statusCode >= 300) {
        return { error: failed([401, 403, 429].includes(res.statusCode) ? 'blocked' : 'error', res.statusCode, data) };
    }
    let parsed;
    try { parsed = JSON.parse(data); } catch (e) { return { error: failed('error', res.statusCode, 'not JSON: ' + data) }; }
    // Only a 2xx with a results array is an answer. Reading a CMS error as
    // "no results" once cached it as a confirmed miss for 7 days.
    if (!Array.isArray(parsed && parsed.results)) return { error: failed('error', res.statusCode, 'no results list') };
    return { confirmed: true, row: parsed.results[0] || null };
}

// Resolves { confirmed: true, row } when CMS actually answered (row is null
// for a genuine empty result set), or rejects when we don't have an answer at
// all (network error, timeout, bad JSON). The caller must never treat a
// rejection as "not found" -- that conflation is exactly what caused a live
// CMS record to get cached as missing.
function fetchFromCMS(npi) {
    return new Promise((resolve, reject) => {
        const body = JSON.stringify({
            conditions: [
                { property: 'NPI', value: npi, operator: '=' }
            ],
            limit: 1,
            offset: 0
        });

        const req = https.request({
            hostname: 'data.cms.gov',
            path: '/provider-data/api/1/datastore/query/mj5m-pzi6/0',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(body)
            }
        }, res => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => { const out = read(res, data); if (out.error) reject(out.error); else resolve(out); });
        });

        req.on('error', e => reject(failed('network', null, e.code || e.message)));
        // Budgeted against the function's 26s cap in netlify.toml (raised from 20s
        // on 2026-12-15, the user's ask after patients kept seeing "didn't answer in
        // time"): cache read (~1s) + this (14s) + the GET fallback (8s) + cache
        // write (~1s) = 24s, inside it.
        // A live database-wide check on 2026-08-14 found CMS regularly takes longer
        // than the previous 10s cap allowed at all -- a slow-but-real answer and an
        // outright failure looked identical to the caller. This is the primary path;
        // most of the budget belongs here, not the fallback.
        req.setTimeout(14000, () => { reject(failed('timeout', null, 'no answer in 14s')); req.destroy(); });
        req.write(body);
        req.end();
    });
}

function fetchFromCMSGet(npi) {
    return new Promise((resolve, reject) => {
        const path = '/provider-data/api/1/datastore/query/mj5m-pzi6/0?limit=1&offset=0'
            + '&conditions[0][property]=NPI&conditions[0][value]=' + npi + '&conditions[0][operator]=%3D';
        const req = https.request({ hostname: 'data.cms.gov', path, method: 'GET' }, res => {
            let data = '';
            res.on('data', c => data += c);
            res.on('end', () => { const out = read(res, data); if (out.error) reject(out.error); else resolve(out); });
        });
        req.on('error', e => reject(failed('network', null, e.code || e.message)));
        req.setTimeout(8000, () => { reject(failed('timeout', null, 'no answer in 8s')); req.destroy(); });
        req.end();
    });
}

exports.handler = async function(event) {
    if (event.httpMethod !== 'GET') return { statusCode: 405, body: 'Method not allowed' };

    const npi = event.queryStringParameters?.npi;
    if (!npi || !/^\d{10}$/.test(npi)) {
        return { statusCode: 400, body: JSON.stringify({ error: 'Valid 10-digit NPI required' }) };
    }

    const env = process.env;

    const cached = await readCache(npi, env);
    if (cached) {
        return {
            statusCode: 200,
            headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' },
            body: JSON.stringify(rowToResult(cached, npi))
        };
    }

    let confirmed = false, r = null, why = null;
    try {
        const out = await fetchFromCMS(npi);
        confirmed = out.confirmed; r = out.row;
    } catch (postErr) {
        console.log(`[CMS] POST failed: ${postErr.message}`);
        why = postErr;
        // A refusal is an answer: asking again a second way would be pressing on
        // a door CMS has closed.
        if (postErr.failure !== 'blocked') try {
            const out = await fetchFromCMSGet(npi);
            confirmed = out.confirmed; r = out.row;
        } catch (getErr) {
            console.log(`[CMS-GET] also failed: ${getErr.message}`);
            why = getErr;
        }
    }

    if (!confirmed) {
        // Neither attempt got an answer from CMS. Degrade quietly -- this popup just
        // shows no CMS box -- but do NOT write anything to the cache: writing here is
        // exactly the bug this function shipped with once already.
        return {
            statusCode: 200,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ found: false, npi, unavailable: true, failure: why.failure || 'error', status: why.status || null, detail: why.detail || null })
        };
    }

    if (!r) {
        const result = { found: false, npi };
        // Awaited, not fire-and-forget: Netlify (Lambda underneath) can freeze the
        // execution environment right after the response is sent, which would
        // silently drop an un-awaited write before it reaches Supabase.
        await writeCache(result, env);   // confirmed empty -- safe to cache, short TTL above
        return {
            statusCode: 200,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(result)
        };
    }

    // The CMS Data Dictionary documents these as "Provider First Name", "Pri_spec",
    // "Facility Name", etc., but the live datastore API actually returns lowercase
    // snake_case keys (provider_first_name, pri_spec, facility_name, ...) -- confirmed
    // 2026-08-13 via a direct query. Reading the dictionary's display names here meant
    // every field silently came back undefined except the ones that happened to already
    // be lowercase in both places (gndr, ind_assgn, num_org_mem, adr_ln_1) -- so a
    // provider's enrichment box would show only the Medicare badge and nothing else,
    // even though CMS actually had their facility, school, and specialty on file.
    const result = {
        found: true,
        npi,
        first_name: r['provider_first_name'] || null,
        last_name: r['provider_last_name'] || null,
        credential: r['cred'] || null,
        gender: r['gndr'] || null,
        primary_specialty: r['pri_spec'] || null,
        secondary_specialties: [r['sec_spec_1'], r['sec_spec_2'], r['sec_spec_3'], r['sec_spec_4']].filter(Boolean),
        medical_school: r['med_sch'] || null,
        graduation_year: r['grd_yr'] || null,
        telehealth: r['telehlth'] === 'Y',
        facility: r['facility_name'] || null,
        org_pac_id: r['org_pac_id'] || null,
        group_size: r['num_org_mem'] || null,
        medicare_participant: r['ind_assgn'] === 'Y' || r['ind_assgn'] === 'M',
        medicare_assignment: r['ind_assgn'] || null,  // Y=accepts full, M=may accept
    };

    await writeCache(result, env);

    return {
        statusCode: 200,
        headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'public, max-age=86400'
        },
        body: JSON.stringify(result)
    };
};
