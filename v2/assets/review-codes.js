// review-codes.js (2026-12-15, UX plan 3.2): one reading of a listing's
// review_reason, shared by the review queue (admin-review.js and its page) and
// the portal's pending banner (portal.js reviewBanner, UX plan 0.4), so the
// reviewer and the provider see the same reason in the same words.
//
// review_reason is written in two places: registration (auth-register-provider
// and provider-npis) and a reviewer's block note. The codes are read from that
// text; a reason nothing recognises is 'other', and an empty one 'unspecified'.
(function (root) {
  var LABELS = {
    oig_name: 'Name and state match the OIG exclusion list',
    name_mismatch: 'Registry name differs from the account holder',
    new_name: 'New public name',
    other: 'Other reason',
    unspecified: 'No reason recorded'
  };
  // What the provider is told for each code (never the LEIE detail itself).
  var PROVIDER_TEXT = {
    oig_name: 'Your name and state match at least one record on the federal exclusion list (HHS OIG). Shared names are common, so a person checks that the record is not you.',
    name_mismatch: 'The federal registry lists a different person for this NPI than the name on your account, so a person checks that it belongs to your practice.',
    new_name: 'We check a new name before patients see it.',
    other: 'A person checks the details against the federal registry.',
    unspecified: 'A person checks the details against the federal registry.'
  };
  function codes(reason) {
    var r = String(reason || '');
    if (!r.trim()) return ['unspecified'];
    var out = [];
    if (/\bOIG\b/i.test(r)) out.push('oig_name');
    if (/registry lists/i.test(r)) out.push('name_mismatch');
    if (!out.length) out.push('other');
    return out;
  }
  // Bulk approval is for rows a reviewer can judge from the queue alone: any
  // OIG name match needs its evidence opened one by one.
  function bulkOk(reason) { return codes(reason).indexOf('oig_name') < 0; }
  var api = { LABELS: LABELS, PROVIDER_TEXT: PROVIDER_TEXT, codes: codes, bulkOk: bulkOk };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReviewCodes = api;
})(this);
