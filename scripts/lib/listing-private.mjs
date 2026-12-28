// The originals of listings whose street is held back (migration 072). The directory
// shows a job blanks and the middle of the ZIP; a job that compares or keeps an
// address must put the originals back first, or it would read every hidden listing as
// moved. Writing an original back is safe: the table's trigger hides it again.
// Never print what this returns.
const KEYS = { clinics: 'npi', provider_individuals: 'npi', clinic_secondary_locations: 'id' };
const FIELDS = ['address', 'latitude', 'longitude', 'phone', 'fax', 'org_fax', 'org_fax_npi', 'org_fax_name', 'affiliated_clinic_npi'];

// row: as read from the table. p: its listing_private row, or undefined.
export function original(row, p) {
  if (!p) return row;
  const out = { ...row };
  if (p.class !== 'workplace') {
    for (const f of FIELDS) if (f in out && (p.class === 'home' || !/^(phone|fax|org_fax)/.test(f))) out[f] = p[f] ?? null;
    if ('address2' in out) out.address2 = p.address2 ?? null;
  }
  for (const f of ['nppes_address', 'nppes_latitude', 'nppes_longitude']) if (f in out && p.nppes_address) out[f] = p[f] ?? null;
  return out;
}

// get(path) -> rows, throwing with "HTTP 404" when the table is missing (before 072).
export async function withOriginals(get, table, rows, { batch = 200 } = {}) {
  const k = KEYS[table], ids = [...new Set(rows.map(r => String(r[k])))], by = new Map();
  for (let i = 0; i < ids.length; i += batch) {
    let got;
    try { got = await get(`listing_private?tbl=eq.${table}&key=in.(${ids.slice(i, i + batch).join(',')})&select=*&limit=1000`); }
    catch (e) { if (/HTTP 404/.test(String(e.message))) return rows; throw e; }
    for (const p of got) by.set(p.key, p);
  }
  return rows.map(r => original(r, by.get(String(r[k]))));
}
