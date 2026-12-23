// ── Nigerian account-name enquiry ────────────────────────────────────────────────
// Bammi, 2026-12-23: on the withdrawal page a Nigerian user types the 10-digit account
// number and must see the REAL account holder name before the money leaves, the way a
// bank transfer screen does. This module is the one place that asks a licensed bank
// account-number service for that name.
//
// It is deliberately provider-agnostic and OFF until a key is present:
//   OAT_NUBAN_KEY       the provider secret (kept on the server, never in the app)
//   OAT_NUBAN_PROVIDER  'paystack' (default) or 'nuban' for nuban.com.ng
//   OAT_NUBAN_URL       optional base URL override, used by the test mock
//
// With nothing configured, configured() is false and the app keeps EXACTLY the behaviour
// it has today (the profile name is revealed). That is the "if it is down one day, go back
// to how it was" path Bammi asked for: unset the key, or the provider fails, and the old
// flow returns on its own.

const CACHE_MS = 10 * 60 * 1000;          // a resolved name is reused for ten minutes
const BANK_MS = 24 * 60 * 60 * 1000;      // the bank list is reused for a day

const _acct = new Map();                  // "bank|account" -> { name, at }
let _banks = null, _banksAt = 0;

function env(k) { return String(process.env[k] || '').trim(); }
function provider() { return (env('OAT_NUBAN_PROVIDER') || 'paystack').toLowerCase(); }
function configured() { return !!(env('OAT_NUBAN_KEY') || env('OAT_NUBAN_URL')); }

function base() {
  const o = env('OAT_NUBAN_URL');
  if (o) return o.replace(/\/+$/, '');
  return provider() === 'nuban' ? 'https://app.nuban.com.ng/api' : 'https://api.paystack.co';
}

function normBank(s) {
  return String(s || '').toLowerCase()
    .replace(/\bplc\b|\blimited\b|\bltd\b|\bmicrol?finance\b|\bbank\b/g, ' ')
    .replace(/[^a-z0-9]/g, '');
}

async function getJson(url) {
  const headers = { Accept: 'application/json', 'User-Agent': 'OATTrades/1.0' };
  const key = env('OAT_NUBAN_KEY');
  if (key && provider() === 'paystack') headers.Authorization = 'Bearer ' + key;
  const ctl = new AbortController();
  const t = setTimeout(function () { ctl.abort(); }, 9000);
  try {
    const r = await fetch(url, { headers: headers, signal: ctl.signal });
    const txt = await r.text();
    let body = null;
    try { body = JSON.parse(txt); } catch (e) { body = null; }
    return { status: r.status, body: body };
  } finally { clearTimeout(t); }
}

// Paystack needs a numeric bank code, not the bank name, so the list is fetched once and
// the name the user tapped is matched to it. Name variants (Plc, Limited, Bank) are stripped.
async function bankList() {
  if (_banks && Date.now() - _banksAt < BANK_MS) return _banks;
  let url;
  if (env('OAT_NUBAN_URL') || provider() === 'nuban') url = base() + '/bank?country=nigeria&currency=NGN';
  else url = base() + '/bank?country=nigeria&currency=NGN&perPage=200';
  const r = await getJson(url);
  const list = (r.body && (r.body.data || r.body.banks || r.body)) || null;
  if (!Array.isArray(list)) return null;
  _banks = list.map(function (b) {
    return { code: String(b.code || b.bank_code || b.Code || ''), name: String(b.name || b.bank_name || b.Name || '') };
  }).filter(function (b) { return b.code && b.name; });
  _banksAt = Date.now();
  return _banks;
}

function matchBank(list, wanted) {
  const w = normBank(wanted);
  if (!w || !list) return null;
  let hit = list.find(function (b) { return normBank(b.name) === w; });
  if (hit) return hit;
  hit = list.find(function (b) { const n = normBank(b.name); return n && (n.indexOf(w) === 0 || w.indexOf(n) === 0); });
  if (hit) return hit;
  hit = list.find(function (b) { const n = normBank(b.name); return n && (n.indexOf(w) > -1 || w.indexOf(n) > -1); });
  return hit || null;
}

// resolve(bankName, accountNumber) -> { ok, name } | { ok:false, reason }
//   reason: 'not_found' | 'bank_unsupported' | 'unavailable' | 'bad_input'
async function resolve(bankName, accountNumber) {
  const acct = String(accountNumber || '').replace(/\D/g, '');
  if (acct.length !== 10) return { ok: false, reason: 'bad_input' };
  const cacheKey = normBank(bankName) + '|' + acct;
  const hit = _acct.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) return { ok: true, name: hit.name };

  if (!configured()) return { ok: false, reason: 'unconfigured' };

  try {
    let url, pick = null;
    if (provider() === 'nuban' && !env('OAT_NUBAN_URL')) {
      // nuban.com.ng takes the key in the path and the bank name or code as a query value
      const list = await bankList().catch(function () { return null; });
      pick = matchBank(list, bankName);
      const key = env('OAT_NUBAN_KEY');
      url = base() + '/' + encodeURIComponent(key) + '?account_number=' + acct + '&bank_code=' + encodeURIComponent(pick ? pick.code : normBank(bankName));
    } else {
      const list = await bankList();
      if (!list) return { ok: false, reason: 'unavailable' };
      pick = matchBank(list, bankName);
      if (!pick) return { ok: false, reason: 'bank_unsupported' };
      url = base() + '/bank/resolve?account_number=' + acct + '&bank_code=' + encodeURIComponent(pick.code);
    }
    const r = await getJson(url);
    const b = r.body || {};
    const d = b.data || b;
    const name = (d && (d.account_name || d.accountName || d.accountname || d.name)) || (b.account_name || b.name) || null;
    if (r.status === 200 && name) {
      const clean = String(name).trim().toUpperCase();
      _acct.set(cacheKey, { name: clean, at: Date.now() });
      if (_acct.size > 500) { const first = _acct.keys().next().value; _acct.delete(first); }
      return { ok: true, name: clean };
    }
    if (r.status === 200 && !name) return { ok: false, reason: 'not_found' };
    if (r.status === 404 || r.status === 422 || r.status === 400) return { ok: false, reason: 'not_found' };
    return { ok: false, reason: 'unavailable' };
  } catch (e) {
    return { ok: false, reason: 'unavailable' };
  }
}

module.exports = { configured, resolve, normBank, matchBank, _reset: function () { _acct.clear(); _banks = null; _banksAt = 0; } };
