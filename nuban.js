// Nigerian bank account name enquiry (Bammi, 2026-12-23).
// One place that asks a licensed provider "who owns this account number?".
// Providers: Monnify (default when its keys are set), Paystack, or any compatible
// base URL in OAT_NUBAN_URL for testing. Nothing is called until a key exists.
//
//   Monnify : OAT_MONNIFY_API_KEY + OAT_MONNIFY_SECRET_KEY
//             (optional OAT_MONNIFY_BASE, defaults to live, sandbox = https://sandbox.monnify.com)
//   Paystack: OAT_PAYSTACK_SECRET_KEY
//   Test    : OAT_NUBAN_URL (e.g. http://127.0.0.1:4999)
//
// Returns { ok:true, name } or { ok:false, reason } where reason is one of
// 'unconfigured' | 'not_found' | 'bank_unsupported' | 'bad_input' | 'unavailable'.

const TIMEOUT_MS = 9000;
const NAME_TTL_MS = 10 * 60 * 1000;   // a resolved name is good for ten minutes
const BANK_TTL_MS = 24 * 60 * 60 * 1000;

const nameCache = new Map();          // bank|account -> { name, at }
const bankCache = new Map();          // provider -> { list, at }
let monnifyToken = null;              // { token, at, ttl }

function env(k) { return String(process.env[k] || '').trim(); }

function provider() {
  if (env('OAT_NUBAN_URL')) return 'url';
  if (env('OAT_MONNIFY_API_KEY') && env('OAT_MONNIFY_SECRET_KEY')) return 'monnify';
  if (env('OAT_PAYSTACK_SECRET_KEY')) return 'paystack';
  return null;
}

function configured() { return !!provider(); }

function normBank(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

// The app says GTBank, the provider says Guaranty Trust Bank; the app says UBA, the
// provider says United Bank for Africa. This map is what stops a real bank being
// reported as unsupported. Keys are the app's names, values the provider's.
const BANK_ALIAS = {
  gtbank:'guarantytrustbank', gtb:'guarantytrustbank', guarantytrustbank:'guarantytrustbank',
  uba:'unitedbankforafrica', unitedbankforafrica:'unitedbankforafrica',
  firstbank:'firstbankofnigeria', firstbankofnigeria:'firstbankofnigeria',
  fcmb:'firstcitymonumentbank', firstcitymonumentbank:'firstcitymonumentbank',
  access:'accessbank', accessbank:'accessbank',
  zenith:'zenithbank', zenithbank:'zenithbank',
  stanbic:'stanbicibtcbank', stanbicibtc:'stanbicibtcbank', stanbicibtcbank:'stanbicibtcbank',
  ecobank:'ecobanknigeria', ecobanknigeria:'ecobanknigeria',
  union:'unionbankofnigeria', unionbank:'unionbankofnigeria', unionbankofnigeria:'unionbankofnigeria',
  wema:'wemabank', wemabank:'wemabank', sterling:'sterlingbank', sterlingbank:'sterlingbank',
  fidelity:'fidelitybank', fidelitybank:'fidelitybank', polaris:'polarisbank', polarisbank:'polarisbank',
  providus:'providusbank', providusbank:'providusbank', keystone:'keystonebank', keystonebank:'keystonebank',
  unity:'unitybank', unitybank:'unitybank', heritage:'heritagebank', heritagebank:'heritagebank',
  jaiz:'jaizbank', jaizbank:'jaizbank', suntrust:'suntrustbank', suntrustbank:'suntrustbank',
  parallex:'parallexbank', parallexbank:'parallexbank', lotus:'lotusbank', lotusbank:'lotusbank',
  optimus:'optimusbank', optimusbank:'optimusbank', premiumtrust:'premiumtrustbank',
  premiumtrustbank:'premiumtrustbank', signature:'signaturebank', signaturebank:'signaturebank',
  globus:'globusbank', globusbank:'globusbank', coronation:'coronationmerchantbank',
  citibank:'citibanknigeria', citibanknigeria:'citibanknigeria',
  standardchartered:'standardcharteredbank', standardcharteredbank:'standardcharteredbank',
  opay:'opay', palmpay:'palmpay', kuda:'kuda', moniepoint:'moniepoint', paga:'paga',
  fairmoney:'fairmoney', sparkle:'sparkle', carbon:'carbon', vfd:'vfd', titan:'titan',
  eyowo:'eyowo', firstmonie:'firstmonie', smartcash:'smartcash', gomoney:'gomoney'
};
function bankKey(name) { const k = normBank(name); return BANK_ALIAS[k] || k; }
function bankCore(name) {
  return bankKey(name).replace(/plc$|limited$|ltd$|nigeria$|ofnigeria$/g, '').replace(/bank$/, '');
}
function matchBank(list, bankName) {
  const want = bankKey(bankName), core = bankCore(bankName);
  let hit = list.find(b => bankKey(b.name) === want);
  if (hit) return hit;
  hit = list.find(b => bankCore(b.name) === core && core.length >= 4);
  if (hit) return hit;
  hit = list.find(b => bankKey(b.name).includes(want) || want.includes(bankKey(b.name)));
  if (hit) return hit;
  return list.find(b => bankCore(b.name).includes(core) && core.length >= 4) || null;
}
function cleanAcct(s) { return String(s || '').replace(/\s+/g, ''); }

// Monnify's firewall answers 403 to unknown agents, so every call goes out looking like a browser.
// Without this the name lookup fails even with correct keys (seen 2027-01-01).
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function json(url, opts) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const o = opts || {};
    const headers = Object.assign({ 'User-Agent': UA, 'Accept': 'application/json' }, o.headers || {});
    const r = await fetch(url, Object.assign({}, o, { signal: ctl.signal, headers }));
    let body = null;
    try { body = await r.json(); } catch (e) { body = null; }
    return { status: r.status, body };
  } finally {
    clearTimeout(timer);
  }
}

// ── Monnify ──────────────────────────────────────────────────────────────────
function monnifyBase() { return (env('OAT_MONNIFY_BASE') || 'https://api.monnify.com').replace(/\/+$/, ''); }

async function monnifyAuth() {
  if (monnifyToken && Date.now() - monnifyToken.at < monnifyToken.ttl) return monnifyToken.token;
  const basic = Buffer.from(env('OAT_MONNIFY_API_KEY') + ':' + env('OAT_MONNIFY_SECRET_KEY')).toString('base64');
  const r = await json(monnifyBase() + '/api/v1/auth/login', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + basic, 'Content-Type': 'application/json' }
  });
  const b = r.body || {};
  const token = b.responseBody && b.responseBody.accessToken;
  if (!token) throw new Error('monnify auth failed: ' + (b.responseMessage || r.status));
  // the token lasts an hour; refresh a minute early
  const ttl = Math.max(60, Number(b.responseBody.expiresIn || 3600) - 60) * 1000;
  monnifyToken = { token, at: Date.now(), ttl };
  return token;
}

async function monnifyBanks() {
  const hit = bankCache.get('monnify');
  if (hit && Date.now() - hit.at < BANK_TTL_MS) return hit.list;
  const token = await monnifyAuth();
  // v1/banks is the classic list; some accounts only expose the NIP list, so try both
  const urls = ['/api/v1/banks', '/api/v1/sdk/transactions/banks'];
  for (const u of urls) {
    try {
      const r = await json(monnifyBase() + u, { headers: { Authorization: 'Bearer ' + token } });
      const list = (r.body && r.body.responseBody) || [];
      const clean = (Array.isArray(list) ? list : []).map(x => ({
        name: String(x.name || x.bankName || '').trim(),
        code: String(x.code || x.bankCode || '').trim()
      })).filter(x => x.name && x.code);
      if (clean.length) { bankCache.set('monnify', { list: clean, at: Date.now() }); return clean; }
    } catch (e) { /* try the next list */ }
  }
  return [];
}

async function monnifyResolve(bankName, accountNumber) {
  const banks = await monnifyBanks();
  if (!banks.length) return { ok: false, reason: 'unavailable' };
  const hit = matchBank(banks, bankName);
  if (!hit) return { ok: false, reason: 'bank_unsupported' };

  const token = await monnifyAuth();
  const q = '?accountNumber=' + encodeURIComponent(accountNumber) + '&bankCode=' + encodeURIComponent(hit.code);
  // v2 is what the current API reference lists; v1 is kept as a fallback
  for (const path of ['/api/v2/disbursements/account/validate', '/api/v1/disbursements/account/validate']) {
    const r = await json(monnifyBase() + path + q, { headers: { Authorization: 'Bearer ' + token } });
    const b = r.body || {};
    const body = b.responseBody || {};
    const name = body.accountName || body.account_name || '';
    if (b.requestSuccessful && name) return { ok: true, name: String(name).toUpperCase() };
    if (r.status === 404) continue;                       // wrong version, try the other
    const msg = String(b.responseMessage || '').toLowerCase();
    if (/invalid|not found|no record|could not|does not exist|mismatch/.test(msg)) return { ok: false, reason: 'not_found' };
    if (/unauthor|forbidden|expired|token/.test(msg)) { monnifyToken = null; return { ok: false, reason: 'unavailable' }; }
    return { ok: false, reason: 'not_found' };
  }
  return { ok: false, reason: 'unavailable' };
}

// ── Paystack ─────────────────────────────────────────────────────────────────
async function paystackBanks() {
  const hit = bankCache.get('paystack');
  if (hit && Date.now() - hit.at < BANK_TTL_MS) return hit.list;
  const r = await json('https://api.paystack.co/bank?country=nigeria&currency=NGN', {
    headers: { Authorization: 'Bearer ' + env('OAT_PAYSTACK_SECRET_KEY') }
  });
  const list = ((r.body && r.body.data) || []).map(x => ({ name: String(x.name || '').trim(), code: String(x.code || '').trim() }))
    .filter(x => x.name && x.code);
  if (list.length) bankCache.set('paystack', { list, at: Date.now() });
  return list;
}

async function paystackResolve(bankName, accountNumber) {
  const banks = await paystackBanks();
  if (!banks.length) return { ok: false, reason: 'unavailable' };
  const hit = matchBank(banks, bankName);
  if (!hit) return { ok: false, reason: 'bank_unsupported' };
  const r = await json('https://api.paystack.co/bank/resolve?account_number=' + encodeURIComponent(accountNumber) + '&bank_code=' + encodeURIComponent(hit.code), {
    headers: { Authorization: 'Bearer ' + env('OAT_PAYSTACK_SECRET_KEY') }
  });
  const b = r.body || {};
  if (b.status && b.data && b.data.account_name) return { ok: true, name: String(b.data.account_name).toUpperCase() };
  if (r.status === 422 || /could not resolve|not found|invalid/i.test(String(b.message || ''))) return { ok: false, reason: 'not_found' };
  return { ok: false, reason: 'unavailable' };
}

// ── Test base URL (same shapes as Paystack) ───────────────────────────────────
async function urlBanks() {
  const base = env('OAT_NUBAN_URL').replace(/\/+$/, '');
  const hit = bankCache.get('url');
  if (hit && Date.now() - hit.at < BANK_TTL_MS) return hit.list;
  const r = await json(base + '/bank?country=nigeria&currency=NGN', {});
  const list = ((r.body && r.body.data) || []).map(x => ({ name: String(x.name || '').trim(), code: String(x.code || '').trim() }))
    .filter(x => x.name && x.code);
  if (list.length) bankCache.set('url', { list, at: Date.now() });
  return list;
}

async function urlResolve(bankName, accountNumber) {
  const banks = await urlBanks();
  if (!banks.length) return { ok: false, reason: 'unavailable' };
  const hit = matchBank(banks, bankName);
  if (!hit) return { ok: false, reason: 'bank_unsupported' };
  const base = env('OAT_NUBAN_URL').replace(/\/+$/, '');
  const r = await json(base + '/bank/resolve?account_number=' + encodeURIComponent(accountNumber) + '&bank_code=' + encodeURIComponent(hit.code), {});
  const b = r.body || {};
  if (b.status && b.data && b.data.account_name) return { ok: true, name: String(b.data.account_name).toUpperCase() };
  if (r.status === 422 || /could not resolve|not found|invalid/i.test(String(b.message || ''))) return { ok: false, reason: 'not_found' };
  return { ok: false, reason: 'unavailable' };
}

// ── The one call the app makes ────────────────────────────────────────────────
async function resolve(bankName, accountNumber) {
  const p = provider();
  if (!p) return { ok: false, reason: 'unconfigured' };
  const acct = cleanAcct(accountNumber);
  const bank = String(bankName || '').trim();
  if (!/^\d{10}$/.test(acct) || !bank) return { ok: false, reason: 'bad_input' };

  const key = p + '|' + normBank(bank) + '|' + acct;
  const hit = nameCache.get(key);
  if (hit && Date.now() - hit.at < NAME_TTL_MS) return { ok: true, name: hit.name };

  try {
    const r = p === 'monnify' ? await monnifyResolve(bank, acct)
            : p === 'paystack' ? await paystackResolve(bank, acct)
            : await urlResolve(bank, acct);
    if (r.ok) nameCache.set(key, { name: r.name, at: Date.now() });
    return r;
  } catch (e) {
    console.warn('[NUBAN] lookup failed:', e.message);
    return { ok: false, reason: 'unavailable' };
  }
}

module.exports = { configured, resolve, provider, _normBank: normBank };
