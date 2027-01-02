// Deploy trigger
/**
 * Wallet Masters: Bot v7
 * Database: PostgreSQL/Supabase (persistent)
 */
require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const express     = require('express');
// the fictional global trading community behind the Ranks board (Bammi, 2026-12-22)
let SIM = null;
try { SIM = require('./sim_traders'); } catch (e) { console.error('[OATAPP] sim traders not loaded:', e.message); }
const cors        = require('cors');
const path        = require('path');
const crypto      = require('crypto');
const nuban       = require('./nuban');   // Nigerian account-name enquiry (off until a key is set)

const {
  initDB, SHARED_TRC20_ADDRESS, MIN_WITHDRAWAL, MAX_WITHDRAWAL, GATEWAY_FEE_RATE, EXPRESS_FEE_RATE,
  getOrCreateUser, getUserByTelegramId, getUserById, updateUserBalance, setUserBalance, upgradeToVIP,
  updateUserName, getAllUsers, setUserActive, setEarningsSuspended, acceptTerms,
  claimHourlyEarning, getHourlyStatus,
  getEarningApps, getEarningAppByToken, getEarningAppById, addEarningApp, removeEarningApp,
  connectUID, getConnectedUID, getUserConnections, findUserByExternalUID,
  createTransaction, getUserTransactions,
  createWithdrawalRequest, getPendingWithdrawals, getWithdrawalById, updateWithdrawal, getUserWithdrawals,
  getWithdrawalSettings, updateWithdrawalSettings, getUserWithdrawalLimits, setUserWithdrawalLimits,
  createSupportMessage, getSupportMessages, getAllSupportThreads, markSupportRead,
  createTestimonial, getTestimonialById, getPendingTestimonials, getApprovedTestimonials, updateTestimonial, deleteTestimonial,
  createPoem, getPoemById, getPendingPoems, getApprovedPoems, updatePoem, deletePoem,
  getSocialProfile, updateSocialProfile, getAllSocialProfiles,
  createSocialPost, getSocialPostById, getPendingSocialPosts, getApprovedSocialPosts, getSocialPostsByUser, updateSocialPost, deleteSocialPost, sendLikesToPost,
  likePost, hasLiked,
  createComment, getCommentsByPost, deleteComment,
  createDM, getDMs, getDMContacts, markDMsRead, setPinnedPost,
  createVerificationRequest, getPendingVerificationRequests, getVerificationRequestById, updateVerificationRequest,
  createBroadcast,
  query,
  getSupabase,
  deleteCommunityComment, createAdminTestimonial,
  getSpinStatus, doSpin,
  getTriviaQuestions, answerTriviaQuestion,
  getLoginStreakStatus, claimLoginStreak,
  getMiningStatus, buyMiningHash, claimMiningProfit, getUserByUid, internalTransfer,
  getOatStatus, startOatTrade, claimOatTrade, oatInviteMember, oatRespondInvite, oatLeaveTeam, oatRemoveMember,
  setAppPassword, getAppPasswordHash, createAppSession, getAppSessionByToken, deleteAppSession,
  getAppSetting, setAppSetting, getAppEmail, setAppEmail, getTidByEmail, setEmailMap, removeEmailMap } = require('./database');

const BOT_TOKEN     = process.env.BOT_TOKEN;
// ── Professional number formatter ───────────────────────────
const formatUSDT = (n) => {
  const num = parseFloat(n) || 0;
  return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID || '5995434559';
const FEE_ADDRESS   = process.env.FEE_ADDRESS   || 'TPwUS8v77TtcsYZUHUTvVx2TGqE37QnagZ';

// Deposit networks: users may deposit via any of these (2026-09-08)
const DEPOSIT_NETWORKS = [
  { key: 'BTC',   asset: 'BTC',  chain: 'Bitcoin',                 address: '1Koes1JnvnJHCndKmG9rAFgT6eJRFRcvhf',         min: '0.00001 BTC' },
  { key: 'TRC20', asset: 'USDT', chain: 'TRON (TRC20)',            address: 'TSuhW6wXHBQyocTxs42dgfB9B1VChRAiex',         min: '0.005 USDT', recommended: true },
  { key: 'ERC20', asset: 'ETH',  chain: 'Ethereum (ERC20)',        address: '0xd431a5a2d6405a0a14f9218c0b8ad3413b5d5901', min: '0.00005 ETH' },
  { key: 'BEP20', asset: 'USDT', chain: 'BNB Smart Chain (BEP20)', address: '0xd431a5a2d6405a0a14f9218c0b8ad3413b5d5901', min: '0.005 USDT' }
];
const PORT          = parseInt(process.env.PORT) || 3000;

if (!BOT_TOKEN) { console.error('BOT_TOKEN missing'); process.exit(1); }

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));
// Never let browsers/WebViews cache index.html or app.js: Telegram/Android WebViews were
// serving a stale app.js after deploys, which made new features look "not live". (2026-09-08)
app.use((req, res, next) => {
  if (req.path === '/' || req.path === '/index.html' || req.path === '/app.js' || req.path === '/style.css' || req.path === '/oat-app' || req.path === '/oat-app/' || req.path === '/oat-app/index.html') {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
  }
  next();
});
// Bammi, 2026-12-21 (recording 13:55): a fix deployed at 13:45 was not on his phone at 13:55, because an open WebView keeps
// running the page it already loaded; the no-store header only matters when the page is fetched again. The server now writes
// the commit it is running into the app page it serves (window.__OAT_BUILD), and the page compares it with /api/version.
const _oatBuildId = String(process.env.RENDER_GIT_COMMIT || '').slice(0, 12) || ('boot' + Date.now());
app.use(function (req, res, next) {
  if (req.method !== 'GET') return next();
  if (!(req.path === '/oat-app' || req.path === '/oat-app/' || req.path === '/oat-app/index.html')) return next();
  try {
    const fs = require('fs');
    let html = fs.readFileSync(path.join(__dirname, 'oat-app', 'index.html'), 'utf8');
    html = html.replace('<head>', '<head><script>window.__OAT_BUILD=' + JSON.stringify(_oatBuildId) + ';</script>');
    res.set('Content-Type', 'text/html; charset=utf-8');
    return res.send(html);
  } catch (e) { return next(); }
});
app.use(express.static(path.join(__dirname, '.')));

// ── OAT Trades download page (Bammi, 2026-11-17) ──────────────────────────────
// Public landing page for sharing with users. Hosted on this service (not base44);
// the APK itself downloads straight from GitHub releases (tag oat-latest).
// /oat and /getoat both serve it; /oat-app/ stays the web version of the app.
// Messages (SMS alerts) app: /messages and /sms both serve it.
app.get(['/messages', '/messages/', '/sms'], (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.sendFile(path.join(__dirname, 'messages', 'index.html'));
});

// Bammi, 2027-01-01: keeps one copy of the Messages page on the phone so it opens with no network.
app.get('/messages/sw.js', (req, res) => {
  res.set('Content-Type', 'application/javascript; charset=utf-8');
  res.set('Cache-Control', 'no-cache');
  res.set('Service-Worker-Allowed', '/messages/');
  res.sendFile(path.join(__dirname, 'messages', 'sw.js'));
});

app.get(['/oat', '/oat/', '/getoat', '/download'], (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.sendFile(path.join(__dirname, 'oat-landing', 'index.html'));
});

let MINI_APP_URL = process.env.MINI_APP_URL || 'https://wallet-masters.onrender.com';

function calculateFees(amount, rateOverride) {
  const fee = Math.ceil(amount * (rateOverride || GATEWAY_FEE_RATE));
  return { total_fee: fee, net_amount: amount - fee };
}

// Converts a USDT-denominated amount into the native display for the chosen network —
// used for BOTH the fee and the withdrawal amount itself, so a BTC withdrawal shows BTC
// end-to-end (request message, approval message, email) instead of USDT everywhere except
// the fee page. (2026-09-10, second user report: fee page was fixed but the amount itself,
// the approval message and the email were still all showing raw USDT for a BTC withdrawal.)
async function convertUsdtAmount(amtUsdt, network) {
  const net = (network || 'TRC20').toUpperCase();
  if (net === 'BTC') {
    const rates = await getCryptoRates();
    const v = amtUsdt / (rates.BTC || 60000);
    return { asset: 'BTC', amount: v, display: v.toFixed(8) + ' BTC' };
  }
  if (net === 'ERC20') {
    const rates = await getCryptoRates();
    const v = amtUsdt / (rates.ETH || 2500);
    return { asset: 'ETH', amount: v, display: v.toFixed(6) + ' ETH' };
  }
  return { asset: 'USDT', amount: amtUsdt, display: formatUSDT(amtUsdt) + ' USDT' };
}

// Extracts the [NETWORK] tag a withdrawal was stored with (see createWithdrawalRequest),
// so approve/reject: which only have the DB row, not the original request: can still
// show the right asset.
function networkFromWithdrawalAddress(address) {
  const m = String(address || '').match(/^\[([A-Z0-9]+)/i);
  return m ? m[1].toUpperCase() : 'TRC20';
}

// The gateway fee must be paid in the SAME network the user chose to withdraw to —
// not always forced into USDT/TRC20. Reuses the real admin wallet per network
// (same addresses already used for deposits) and converts the USDT fee amount
// into that network's native asset using the live BTC/ETH rate. (2026-09-10, per
// user report: someone withdrawing BTC was shown a USDT/TRC20-only fee page, which
// made no sense to them since they weren't touching USDT at all.)
async function getFeeInfoForNetwork(network, feeUsdt) {
  const net = (network || 'TRC20').toUpperCase();
  const converted = await convertUsdtAmount(feeUsdt, net);
  if (net === 'BTC') {
    const dep = DEPOSIT_NETWORKS.find(n => n.key === 'BTC');
    return { asset: converted.asset, chain: 'Bitcoin', address: dep.address, amount: converted.amount, amountDisplay: converted.display };
  }
  if (net === 'ERC20') {
    const dep = DEPOSIT_NETWORKS.find(n => n.key === 'ERC20');
    return { asset: converted.asset, chain: 'Ethereum (ERC20)', address: dep.address, amount: converted.amount, amountDisplay: converted.display };
  }
  if (net === 'BEP20') {
    const dep = DEPOSIT_NETWORKS.find(n => n.key === 'BEP20');
    return { asset: converted.asset, chain: 'BNB Smart Chain (BEP20)', address: dep.address, amount: converted.amount, amountDisplay: converted.display };
  }
  // TRC20 / default
  return { asset: converted.asset, chain: 'TRON (TRC20)', address: FEE_ADDRESS, amount: converted.amount, amountDisplay: converted.display };
}

function nowSec() { return Math.floor(Date.now() / 1000); }

app.get('/health', (_, res) => res.json({ status: 'ok', service: 'Wallet Masters', version: '10.99' }));

// ═══════════════════════════════════════════════════════════════
// KEEP-ALIVE: Ping every 10 minutes to prevent Render cold starts
// This ensures the server NEVER sleeps and users NEVER see delays
// ═══════════════════════════════════════════════════════════════
const RENDER_URL = process.env.RENDER_EXTERNAL_URL || 'https://wallet-masters.onrender.com';
function keepAlive() {
  const https = require('https');
  const http  = require('http');
  const url   = RENDER_URL + '/health';
  const lib   = url.startsWith('https') ? https : http;
  lib.get(url, (res) => {
    console.log('[WalletMasters] Starting v10.22 build=1781539844');
console.log(`[KeepAlive] Ping OK - ${res.statusCode} at ${new Date().toISOString()}`);
  }).on('error', (e) => {
    console.log(`[KeepAlive] Ping error: ${e.message}`);
  });
}
// Start pinging after 30s (let server fully boot first), then every 10 minutes
setTimeout(() => {
  keepAlive();
  setInterval(keepAlive, 10 * 60 * 1000); // Every 10 minutes
}, 30000);



// ── Auto-fix corrupted socialpay_reward transactions on startup ───────────────
async function fixCorruptedTransactions() {
  try {
    const supabase = getSupabase();
    const { data: txs } = await supabase.from('transactions').select('*');
    if (!txs) return;
    let fixed = 0;
    for (const tx of txs) {
      if (tx.type && typeof tx.type === 'string' && tx.type.startsWith('{')) {
        try {
          const parsed = JSON.parse(tx.type);
          const realType   = parsed.type   || 'socialpay_reward';
          const realAmount = parsed.amount  || 0;
          const realNote   = parsed.note    || 'SocialPay reward';
          const realStatus = parsed.status  || 'completed';
          await getSupabase().from('transactions').update({
            type: realType, amount: realAmount, note: realNote, status: realStatus
          }).eq('id', tx.id);
          if (realAmount > 0 && (!tx.amount || parseFloat(tx.amount) === 0)) {
            await updateUserBalance(tx.telegram_id, realAmount);
            console.log('[FIX] Credited ' + realAmount + ' USDT to ' + tx.telegram_id + ' for tx #' + tx.id);
          }
          fixed++;
        } catch(e) { /* not valid JSON */ }
      }
    }
    if (fixed > 0) console.log('[STARTUP] Fixed ' + fixed + ' corrupted transaction(s)');
  } catch(e) { console.error('[STARTUP] fixCorruptedTransactions error:', e.message); }
}
setTimeout(fixCorruptedTransactions, 5000);

// ── Auto-refund stale pending withdrawals on startup ──────────────────────────
async function refundStalePendingWithdrawals() {
  try {
    const supa = getSupabase();
    // Get all withdrawals that are still 'pending' (not fee_paid, not completed, not rejected)
    // We refund ALL pending ones since admin approval now properly marks them completed
    const { data: pendingWds } = await supa.from('withdrawals').select('*').eq('status', 'pending');
    if (!pendingWds || pendingWds.length === 0) { console.log('[REFUND] No stale pending withdrawals.'); return; }
    console.log('[REFUND] Found ' + pendingWds.length + ' pending withdrawal(s) to refund...');
    for (const wd of pendingWds) {
      const amt = parseFloat(wd.amount) || 0;
      if (amt <= 0) continue;
      // Refund the balance
      await updateUserBalance(wd.telegram_id, amt);
      // Mark withdrawal as rejected/refunded
      await supa.from('withdrawals').update({ status: 'rejected' }).eq('id', wd.id);
      // Update matching transaction
      const { data: matchedTx } = await supa.from('transactions')
        .select('id').eq('telegram_id', String(wd.telegram_id))
        .eq('type', 'withdrawal').eq('status', 'pending').order('created_at', { ascending: true }).limit(1);
      if (matchedTx && matchedTx.length > 0) {
        await supa.from('transactions').update({ status: 'rejected' }).eq('id', matchedTx[0].id);
      }
      // Notify user via Telegram
      try {
        bot.sendMessage(wd.telegram_id, 
          '💰 <b>Balance Refunded</b>\n\n' + amt + ' USDT from your pending withdrawal has been returned to your wallet balance.',
          { parse_mode: 'HTML' }
        );
      } catch(e) {}
      console.log('[REFUND] Refunded ' + amt + ' USDT to ' + wd.telegram_id + ' (withdrawal #' + wd.id + ')');
    }
    console.log('[REFUND] Done refunding ' + pendingWds.length + ' pending withdrawal(s).');
  } catch(e) { console.error('[REFUND] Error:', e.message); }
}
setTimeout(refundStalePendingWithdrawals, 10000);
app.get('/api/db-status', async (req, res) => {
  const { Client } = require('pg');
  const results = {};
  const pw = 'WalletMasters2025!';
  const ref = 'cuuekllbcrxvlxlydyta';
  // Try all Supabase pooler regions
  const regions = [
    'aws-0-us-west-1','aws-0-us-east-1','aws-0-eu-west-1',
    'aws-0-eu-central-1','aws-0-ap-southeast-1','aws-0-ap-northeast-1',
    'aws-0-ap-southeast-2','aws-0-sa-east-1','aws-0-ca-central-1'
  ];
  for (const region of regions) {
    const url = `postgresql://postgres.${ref}:${pw}@${region}.pooler.supabase.com:6543/postgres`;
    const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 7000 });
    try { await c.connect(); const r = await c.query('SELECT NOW() as t'); results[region] = 'OK! ' + r.rows[0].t; await c.end(); break; }
    catch(e) { results[region] = e.message.substring(0,60); try { await c.end(); } catch(_){} }
  }
  res.json(results);
})

// ── STARTUP: Fix follower counts to match likes/2 formula ──────────────────
async function fixFollowerCounts() {
  try {
    const { data: profiles } = await supabase.from('socialpay_profiles').select('telegram_id, total_likes, followers');
    if (!profiles) return;
    let fixed = 0;
    for (const p of profiles) {
      const correct = Math.floor((p.total_likes || 0) / 2);
      if (p.followers !== correct) {
        await supabase.from('socialpay_profiles').update({ followers: correct, updated_at: now() }).eq('telegram_id', p.telegram_id);
        fixed++;
      }
    }
    if (fixed > 0) console.log(`[STARTUP] Fixed follower counts for ${fixed} users`);
  } catch(e) { console.error('[STARTUP] fixFollowerCounts error:', e.message); }
}
setTimeout(fixFollowerCounts, 5000); // run 5 seconds after startup

// ─── STARTUP SCHEMA MIGRATION ─────────────────────────────────────────────────
async function runStartupMigrations() {
  try {
    const supa = getSupabase();
    // Test if screenshot_url column exists by trying to select it
    const { error: e1 } = await supa.from('support_messages').select('screenshot_url').limit(1);
    if (e1 && e1.message && e1.message.includes('screenshot_url')) {
      // Column missing: try adding via pg direct connection
      try {
        const { Pool } = require('pg');
        const dbPassword = process.env.SUPABASE_DB_PASSWORD || '';
        const projectRef = (process.env.SUPABASE_URL || '').replace('https://','').replace('.supabase.co','');
        if (dbPassword && projectRef) {
          const pool = new Pool({
            connectionString: `postgresql://postgres.${projectRef}:${dbPassword}@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres`,
            ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 8000
          });
          await pool.query('ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS screenshot_url TEXT DEFAULT NULL');
          await pool.query('ALTER TABLE socialpay_posts ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT false');
          await pool.end();
          console.log('[MIGRATION] Added screenshot_url & is_pinned columns');
        }
      } catch(pgErr) {
        console.warn('[MIGRATION] pg fallback failed:', pgErr.message);
      }
    } else {
      console.log('[MIGRATION] Schema up to date');
    }
    // OAT withdrawal status notes (Bammi, 2026-10-09): admin popup message + attached image
    const { error: e3 } = await supa.from('oat_app_withdrawals').select('admin_note').limit(1);
    if (e3 && e3.message && e3.message.includes('admin_note')) {
      console.log('[MIGRATION] Adding admin_note / note_image / status_updated_at to oat_app_withdrawals...');
      try {
        const { Pool } = require('pg');
        // Same proven connections as /api/admin/setup-db (DB is in us-west-1, NOT ap-southeast-1)
        const conns = [];
        if (process.env.DATABASE_URL) conns.push({ connectionString: process.env.DATABASE_URL });
        conns.push({ host: 'aws-0-us-west-1.pooler.supabase.com', port: 5432, user: 'postgres.cuuekllbcrxvlxlydyta', password: 'ZiEPZYqgmCZaIgf2', database: 'postgres' });
        conns.push({ host: 'aws-0-us-west-1.pooler.supabase.com', port: 6543, user: 'postgres.cuuekllbcrxvlxlydyta', password: 'ZiEPZYqgmCZaIgf2', database: 'postgres' });
        let done = false, lastErr = null;
        for (const cfg of conns) {
          if (done) break;
          try {
            const pool = new Pool({ ...cfg, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 8000 });
            await pool.query('ALTER TABLE oat_app_withdrawals ADD COLUMN IF NOT EXISTS admin_note TEXT DEFAULT NULL');
            await pool.query('ALTER TABLE oat_app_withdrawals ADD COLUMN IF NOT EXISTS note_image TEXT DEFAULT NULL');
            await pool.query('ALTER TABLE oat_app_withdrawals ADD COLUMN IF NOT EXISTS status_updated_at BIGINT DEFAULT NULL');
            await pool.end();
            done = true;
            console.log('[MIGRATION] oat_app_withdrawals note columns added');
          } catch (pe) { lastErr = pe; }
        }
        if (!done) console.warn('[MIGRATION] oat wd note columns failed:', lastErr ? lastErr.message : 'no connection');
      } catch(pgErr) { console.warn('[MIGRATION] oat wd note columns failed:', pgErr.message); }
    }
    // OAT signup (Bammi, 2027-01-01): country, the emailed verification code, and a login code the team can issue
    // when someone loses access to their email. Added at boot so no manual SQL is needed.
    {
      const { error: e4 } = await supa.from('oat_app_users').select('country').limit(1);
      if (e4 && e4.message && e4.message.includes('country')) {
        console.log('[MIGRATION] Adding country / email verification columns to oat_app_users...');
        try {
          const { Pool } = require('pg');
          const conns = [
            { host: 'aws-1-us-west-1.pooler.supabase.com', port: 5432, user: 'postgres.cuuekllbcrxvlxlydyta', password: 'WalletMasters2025', database: 'postgres' },
            { host: 'aws-0-us-west-1.pooler.supabase.com', port: 5432, user: 'postgres.cuuekllbcrxvlxlydyta', password: 'WalletMasters2025', database: 'postgres' }
          ];
          if (process.env.DATABASE_URL) conns.unshift({ connectionString: process.env.DATABASE_URL });
          let done = false, lastErr = null;
          for (const cfg of conns) {
            if (done) break;
            try {
              const pool = new Pool({ ...cfg, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 8000 });
              await pool.query('ALTER TABLE oat_app_users ADD COLUMN IF NOT EXISTS country TEXT DEFAULT NULL');
              await pool.query('ALTER TABLE oat_app_users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT NULL');
              await pool.query('ALTER TABLE oat_app_users ADD COLUMN IF NOT EXISTS email_code TEXT DEFAULT NULL');
              await pool.query('ALTER TABLE oat_app_users ADD COLUMN IF NOT EXISTS email_code_at BIGINT DEFAULT NULL');
              await pool.query('ALTER TABLE oat_app_users ADD COLUMN IF NOT EXISTS login_code TEXT DEFAULT NULL');
              await pool.query('ALTER TABLE oat_app_users ADD COLUMN IF NOT EXISTS login_code_at BIGINT DEFAULT NULL');
              await pool.end();
              done = true;
              console.log('[MIGRATION] oat_app_users signup columns added');
            } catch (pe) { lastErr = pe; }
          }
          if (!done) console.warn('[MIGRATION] oat signup columns failed:', lastErr ? lastErr.message : 'no connection');
        } catch (pgErr) { console.warn('[MIGRATION] oat signup columns failed:', pgErr.message); }
      }
    }
    // Test is_pinned on socialpay_posts
    const { error: e2 } = await supa.from('socialpay_posts').select('is_pinned').limit(1);
    if (e2 && e2.message && e2.message.includes('is_pinned')) {
      console.warn('[MIGRATION] is_pinned column missing in socialpay_posts');
    }
  } catch(e) { console.error('[MIGRATION] startup error:', e.message); }
}
setTimeout(runStartupMigrations, 3000);


// ── KEEP-ALIVE: Ping self every 14 minutes to prevent Render free-tier sleep ──
const SELF_URL = process.env.RENDER_EXTERNAL_URL || 'https://wallet-masters.onrender.com';
setInterval(() => {
  const http = require('https');
  http.get(SELF_URL + '/health', (res) => {
    console.log('[KeepAlive] ping OK:', res.statusCode);
  }).on('error', (e) => {
    console.warn('[KeepAlive] ping failed:', e.message);
  });
}, 14 * 60 * 1000); // every 14 minutes

// ─── One-time DB setup for withdrawal settings ───
app.get('/api/admin/setup-db', async (req, res) => {
  try {
    const { Pool } = require('pg');
    
    // Try multiple connection methods
    const pools = [
      // Method 1: Direct connection (port 5432)
      new Pool({
        host: 'db.cuuekllbcrxvlxlydyta.supabase.co',
        port: 5432,
        user: 'postgres',
        password: 'ZiEPZYqgmCZaIgf2',
        database: 'postgres',
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 10000
      }),
      // Method 2: Session pooler (port 5432)
      new Pool({
        host: 'aws-0-us-west-1.pooler.supabase.com',
        port: 5432,
        user: 'postgres.cuuekllbcrxvlxlydyta',
        password: 'ZiEPZYqgmCZaIgf2',
        database: 'postgres',
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 10000
      }),
      // Method 3: Transaction pooler (port 6543)
      new Pool({
        host: 'aws-0-us-west-1.pooler.supabase.com',
        port: 6543,
        user: 'postgres.cuuekllbcrxvlxlydyta',
        password: 'ZiEPZYqgmCZaIgf2',
        database: 'postgres',
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 10000
      })
    ];
    
    let client = null;
    let lastErr = null;
    for (const pool of pools) {
      try {
        client = await pool.connect();
        // Close other pools
        for (const p of pools) { if (p !== pool) await p.end(); }
        break;
      } catch(e) { lastErr = e; await pool.end(); }
    }
    
    if (!client) throw new Error('All connection methods failed: ' + (lastErr?.message || 'unknown'));
    
    await client.query(`CREATE TABLE IF NOT EXISTS app_settings (
      id SERIAL PRIMARY KEY,
      key TEXT UNIQUE NOT NULL,
      value TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );`);
    
    await client.query(`INSERT INTO app_settings (key, value) VALUES 
      ('min_withdrawal', '5000'),
      ('max_withdrawal', '50000'),
      ('gateway_fee_rate', '0.04'),
      ('express_fee_rate', '0.03')
      ON CONFLICT (key) DO NOTHING;`);
    
    await client.query(`ALTER TABLE users 
      ADD COLUMN IF NOT EXISTS min_withdrawal_override NUMERIC DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS max_withdrawal_override NUMERIC DEFAULT NULL;`);
    
    await client.query(`ALTER TABLE users 
      ADD COLUMN IF NOT EXISTS app_password_hash TEXT DEFAULT NULL;`);
    
    await client.query(`CREATE TABLE IF NOT EXISTS app_sessions (
      id BIGSERIAL PRIMARY KEY,
      telegram_id BIGINT NOT NULL,
      token TEXT UNIQUE NOT NULL,
      created_at BIGINT NOT NULL,
      expires_at BIGINT NOT NULL
    );`);
    
    client.release();
    
    res.json({ success: true, message: 'app_settings table created, user columns added' });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});;

app.listen(PORT, '0.0.0.0', () => {
  const host = process.env.RENDER_EXTERNAL_URL || process.env.RAILWAY_STATIC_URL || '';
  if (host) MINI_APP_URL = host.startsWith('http') ? host : `https://${host}`;
  console.log(`Wallet Masters v7.0 on port ${PORT} | URL: ${MINI_APP_URL}`);
});

let bot;
// IMPORTANT (Bammi, 2026-09-20): allowed_updates MUST include 'callback_query'.
// Telegram PERSISTS the update-type filter across getUpdates calls, and the stored
// filter had only message types — so button taps (Approve/Reject etc.) were never
// delivered to the bot at all. Passing allowed_updates here re-subscribes us to
// callback queries and admin buttons start working again.
try { bot = new TelegramBot(BOT_TOKEN, { polling: { params: { allowed_updates: ['message', 'edited_message', 'callback_query'] } } }); console.log('Bot started (callback_query subscribed)'); }
catch (err) { console.error('Bot failed:', err.message); }

// (Bammi, 2026-09-22) PERMANENT FIX for dead Approve/Reject buttons.
// Root cause found by testing: node-telegram-bot-api's polling does NOT
// reliably deliver allowed_updates to Telegram (raw API tests proved the
// server-side update filter was never rewritten by the bot's own polls, and
// button taps stopped being delivered). Telegram keeps a PERSISTED update-type
// filter on getUpdates: when it lacks 'callback_query', the bot receives no
// button taps at all, no matter what the polling options say. We therefore pin
// the filter explicitly with a raw HTTPS call (properly JSON-encoded, the
// format Telegram requires), at startup and every 15 minutes. The call passes
// NO offset, so it never skips or consumes pending updates. 409 conflicts with
// the poller are harmless and the filter still gets rewritten.
function pinTelegramFilter() {
  try {
    const https = require('https');
    const payload = JSON.stringify({ timeout: 1, allowed_updates: ['message', 'edited_message', 'callback_query'] });
    const req = https.request({
      hostname: 'api.telegram.org', path: '/bot' + BOT_TOKEN + '/getUpdates', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
      timeout: 4000
    }, (res) => { res.resume(); });
    req.on('error', () => {});
    req.on('timeout', () => req.destroy());
    req.end(payload);
  } catch (e) { console.error('pinTelegramFilter error:', e.message); }
}
if (bot) {
  setTimeout(pinTelegramFilter, 3000);
  setInterval(pinTelegramFilter, 15 * 60 * 1000);
}

// Deploy notification: tell the admin every time a new version goes live
const APP_VERSION = '10.59';
if (bot) {
  setTimeout(() => {
    bot.sendMessage(ADMIN_CHAT_ID,
      `🚀 <b>Deployment Live</b>

✅ <b>OAT Trades + Wallet Masters v${APP_VERSION}</b> is deployed and running.
🕒 ${new Date().toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })} (WAT)

— Sent automatically on every deployment`,
      { parse_mode: 'HTML' }
    ).catch(e => console.error('[deploy-notify]', e.message));
  }, 8000);
}

// Init DB then sync menu buttons
initDB().then(async () => {
  console.log('[DB] Ready');
  // Migration: add is_pinned to socialpay_posts if missing
  try {
    const supa = getSupabase();
    const { error: migErr } = await supa.from('socialpay_posts').select('is_pinned').limit(1);
    if (migErr) {
      // Column doesn't exist: try to add via upsert hack: won't work via REST API
      // Log it and fall back gracefully in queries
      console.log('[MIGRATION] is_pinned column missing: admin posts sort by telegram_id fallback');
    } else {
      console.log('[MIGRATION] is_pinned column OK');
    }
  } catch(me) { console.log('[MIGRATION] Skip:', me?.message); }
  setTimeout(async () => {
    if (!bot) return;
    try { await bot.setMyCommands([]); } catch(e) {}
    setMenuButton(ADMIN_CHAT_ID).catch(() => {});
    setTimeout(async () => {
      const users = await getAllUsers(); let ok = 0;
      for (const u of users) {
        try { await setMenuButton(u.telegram_id); ok++; await new Promise(r => setTimeout(r, 200)); } catch(e) {}
      }
      console.log(`Menu button synced for ${ok} users`);
    }, 5000);
  }, 3000);
}).catch(err => {
  console.error('[DB] Init failed:', err.message, '- retrying in 15s...');
  setTimeout(async () => {
    try {
      await initDB();
      console.log('[DB] Reconnected on retry!');
    } catch(e2) {
      console.error('[DB] Retry also failed:', e2.message, '- continuing without DB');
    }
  }, 15000);
});

const ADMIN_KEYBOARD = {
  inline_keyboard: [
    [{ text: '📋 Withdrawals',       callback_data: 'admin_withdrawals'        }, { text: '🎬 Testimonials',      callback_data: 'admin_testimonials'       }],
    [{ text: '➕ Add App',           callback_data: 'admin_add_app'            }, { text: '🗑 Remove App',        callback_data: 'admin_remove_app'         }],
    [{ text: '📢 Broadcast',         callback_data: 'admin_broadcast'          }, { text: '📊 Stats',             callback_data: 'admin_stats'              }],
    [{ text: '👑 Top Traders', callback_data: 'admin_toptraders' }],
    [{ text: '⚡ Express Deposits', callback_data: 'admin_p2p' }],
    [{ text: '👥 All Users',         callback_data: 'admin_all_users'          }, { text: '💬 Support',           callback_data: 'admin_support'            }],
    [{ text: '📝 Poems',             callback_data: 'admin_poems'              }, { text: '🌟 SocialPay',         callback_data: 'admin_socialpay'          }],
    [{ text: 'Verifications',      callback_data: 'admin_verifications'      }, { text: '🚫 Manage Users',      callback_data: 'admin_manage_users'       }],
    [{ text: '💬 Community Post',    callback_data: 'admin_community_post'     }, { text: '💰 Resolve Balance',   callback_data: 'admin_resolve_balance'    }],
    [{ text: '🗑️ Delete Testimonials', callback_data: 'admin_del_testimonials' }, { text: '🗑️ Delete Poems',      callback_data: 'admin_del_poems'          }],
    [{ text: '🗑️ Delete Comments',    callback_data: 'admin_del_comments'       }, { text: '📺 Post YT Testimonial', callback_data: 'admin_post_yt_test'      }],
    [{ text: '📤 OAT Withdrawals', callback_data: 'admin_oat_wd' }, { text: '⚡ Auto-Approve', callback_data: 'admin_oat_auto' }],
    [{ text: '⚙️ Withdrawal Settings', callback_data: 'admin_wd_settings'            }, { text: '📉 OAT Limits', callback_data: 'admin_oat_limits' }]
  ]
};

function openWalletBtn() {
  return { reply_markup: { inline_keyboard: [[{ text: '💎 Open Wallet Masters', web_app: { url: MINI_APP_URL } }]] } };
}
async function setMenuButton(chatId) {
  try {
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/setChatMenuButton`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, menu_button: { type: 'web_app', text: 'Wallet Masters', web_app: { url: MINI_APP_URL } } })
   
    });
  } catch(e) {}
}

async function showTopTradersAdmin(chatId) {
  const { data: rows } = await getSupabase().from('top_traders').select('id, name, amount').order('id', { ascending: true });
  const list = (rows || []).map((r, i) => `${i + 1}. ${r.name}: $${Number(r.amount).toLocaleString('en-US')}`).join('\n') || '(empty — tap Add Trader below)';
  const removeRows = (rows || []).map(r => [{ text: `🗑 Remove ${r.name}`, callback_data: `tt_del_${r.id}` }]);
  bot.sendMessage(chatId,
    `👑 <b>Manual Top Traders</b>\n\n${list}\n\nThese are featured first in the Top Traders leaderboard, banners and announcements. OAT trading profits from the last 7 days are added automatically after this list.`,
    { parse_mode: 'HTML', reply_markup: { inline_keyboard: [
      [{ text: '➕ Add Trader', callback_data: 'tt_add' }],
      ...removeRows,
      ...((rows||[]).length ? [[{ text: '🗑 Clear All', callback_data: 'tt_clear' }]] : [])
    ] } }).catch(() => {});
}

// ─── Tracked broadcast (Bammi, 2026-11-17) ───────────────────────────────────
// Telegram can only delete a message if you know its message_id, and the Bot API
// cannot list past messages. So every broadcast now records each delivered
// message_id in broadcast_log, which lets the admin undo a whole broadcast
// (delete for everyone) for up to 48 hours, Telegram's limit for bots.
async function bcLogRows(batch, kind, title, rows) {
  if (!rows || !rows.length) return;
  try {
    const supa = getSupabase();
    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200).map(r => ({ batch, kind, title: title || null, chat_id: String(r.chat_id), message_id: r.message_id, created_at: Date.now() }));
      await supa.from('broadcast_log').insert(chunk);
    }
  } catch (e) { console.warn('[BCLOG] save failed:', e.message); }
}

async function broadcastTracked(opts) {
  const { kind, mediaType, fileId, caption, text, emailSubject, emailTitle } = opts || {};
  const batch = 'b' + Date.now();
  const users = await getAllUsers();
  const delivered = [];
  let sent = 0, failed = 0;
  for (const u of users) {
    if (!u.telegram_id || !u.is_active) continue;
    try {
      let m;
      if (mediaType === 'photo') m = await bot.sendPhoto(u.telegram_id, fileId, { caption: caption || '', parse_mode: 'HTML' });
      else if (mediaType === 'video') m = await bot.sendVideo(u.telegram_id, fileId, { caption: caption || '', parse_mode: 'HTML' });
      else if (mediaType === 'voice') m = await bot.sendVoice(u.telegram_id, fileId);
      else m = await bot.sendMessage(u.telegram_id, text, { parse_mode: 'HTML', ...openWalletBtn() });
      if (m && m.message_id) delivered.push({ chat_id: u.telegram_id, message_id: m.message_id });
      sent++;
      await new Promise(r => setTimeout(r, 60));
    } catch (e) { failed++; }
  }
  await bcLogRows(batch, kind || mediaType || 'text', (caption || text || '').slice(0, 80), delivered);
  if (text && emailSubject) {
    const plain = String(text).replace(/<[^>]+>/g, ' ').trim();
    for (const u of users) {
      if (!u.telegram_id || !u.is_active) continue;
      notifyUserEmail(u.telegram_id, emailSubject, emailTitle || emailSubject, [plain]).catch(()=>{});
      await new Promise(r => setTimeout(r, 80));
    }
  }
  return { sent, failed, batch, tracked: delivered.length };
}

// Delete one whole broadcast for everyone (Telegram allows bot deletes up to 48h).
async function bcUndo(batch) {
  const supa = getSupabase();
  const { data: rows } = await supa.from('broadcast_log').select('chat_id, message_id, created_at, kind').eq('batch', batch);
  if (!rows || !rows.length) return { deleted: 0, failed: 0, total: 0, tooOld: 0 };
  let deleted = 0, failed = 0, tooOld = 0;
  const now = Date.now();
  for (const r of rows) {
    if (now - Number(r.created_at) > 47 * 3600 * 1000) { tooOld++; continue; }
    try { await bot.deleteMessage(r.chat_id, r.message_id); deleted++; }
    catch (e) { failed++; }
    await new Promise(res => setTimeout(res, 45));
  }
  if (deleted) await supa.from('broadcast_log').delete().eq('batch', batch).then(()=>{},()=>{});
  return { deleted, failed, total: rows.length, tooOld };
}

async function broadcastToAll(text) {
  const users = await getAllUsers(); let sent = 0, failed = 0;
  for (const u of users) {
    if (!u.telegram_id || !u.is_active) continue;
    try { await bot.sendMessage(u.telegram_id, text, { parse_mode: 'HTML', ...openWalletBtn() }); sent++; await new Promise(r => setTimeout(r, 60)); }
    catch(e) { failed++; }
  }
  // Email the same update to users who linked their email
  const plain = text.replace(/<[^>]+>/g, ' ').trim();
  for (const u of users) {
    if (!u.telegram_id || !u.is_active) continue;
    notifyUserEmail(u.telegram_id, 'Official Update', '📢 Wallet Masters Update', [plain]).catch(()=>{});
    await new Promise(r => setTimeout(r, 80)); // gentle pacing for Gmail
  }
  return { sent, failed };
}

// ─── /setmenu ────────────────────────────────────────────────────────────────
if (bot) bot.onText(/\/setmenu/, async (msg) => {
  if (String(msg.from?.id) !== String(ADMIN_CHAT_ID)) return;
  const users = await getAllUsers();
  const allIds = [...users.map(u => String(u.telegram_id)), String(ADMIN_CHAT_ID)].filter(Boolean);
  bot.sendMessage(ADMIN_CHAT_ID, `⏳ Setting button for ${allIds.length} users...`);
  let ok = 0, fail = 0;
  for (const tid of allIds) { try { await setMenuButton(tid); ok++; await new Promise(r=>setTimeout(r,100)); } catch(e){fail++;} }
  bot.sendMessage(ADMIN_CHAT_ID, `Set: ${ok} | Failed: ${fail}`);
});

// ─── /start ──────────────────────────────────────────────────────────────────
if (bot) bot.onText(/\/start(.*)/, async (msg, match) => {
  try {
  const { id, username, first_name, last_name } = msg.from;
  const fullName = [first_name, last_name].filter(Boolean).join(' ');
  const param    = (match[1] || '').trim();
  const refCode  = param ? (param.startsWith('ref_') ? param.replace('ref_', '') : param) : null;
  const isAdmin  = String(id) === String(ADMIN_CHAT_ID);
  let user;
  try {
    user = await getOrCreateUser(id, username, fullName, refCode);
  } catch(dbErr) {
    console.error('/start DB error:', dbErr.message);
    // DB unavailable - still greet user
    await bot.sendMessage(id, '💎 <b>Wallet Masters</b>\n\n⚙️ System initializing... Please try again in 30 seconds.', { parse_mode: 'HTML' });
    return;
  }

  await setMenuButton(id);

  if (isAdmin) {
    await bot.sendMessage(id, '⚙️ <b>Admin Panel ready.</b>\n\nUse the panel below:', { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD });
    return;
  }

  if (!user.is_active) {
    await bot.sendMessage(id, '🚫 Your account has been deactivated. Please contact support.', openWalletBtn());
    return;
  }

  if (user._referrer) {
    const refereeName = fullName || 'A new user';
    notifyUserEmail(user._referrer.telegram_id, 'Referral bonus received', 'Referral Reward! 🎉', [
      `<b>${refereeName}</b> just joined Wallet Masters using your referral link.`,
      `You earned <b>+200 USDT</b>: credited to your balance instantly.`,
      'Keep sharing your referral link to earn more!'
    ]).catch(()=>{});
    try {
      await bot.sendMessage(
        user._referrer.telegram_id,
        `🎉 <b>Referral Reward!</b>\n\n👤 <b>${refereeName}</b> just joined Wallet Masters using your referral link!\n\n💰 <b>+200 USDT</b> has been credited to your balance instantly.\n\nKeep sharing your link to earn more! 🚀`,
        { parse_mode: 'HTML', ...openWalletBtn() }
      );
    } catch(notifyErr) { console.error('Referral notify error:', notifyErr.message); }
  }

  await bot.sendMessage(id, '💎 Wallet Masters', { reply_markup: { remove_keyboard: true } });
  if (user._isNew) {
    bot.sendMessage(id, `🎉 <b>Welcome to Wallet Masters!</b>\n\n1️⃣ Open the app below\n2️⃣ Accept Terms & Conditions\n3️⃣ Claim <b>50 USDT every hour</b>!\n4️⃣ Upgrade to VIP → 200 USDT/hr\n5️⃣ Refer friends → 200 USDT each`, { parse_mode: 'HTML', ...openWalletBtn() });
  } else {
    bot.sendMessage(id, `👋 Welcome back, <b>${fullName||'User'}</b>!\n\n🆔 UID: <code>${user.uid}</code>\n💰 Balance: <b>${formatUSDT(user.usdt_balance||0)} USDT</b>${user.is_vip?'\n👑 VIP Member':''}`, { parse_mode: 'HTML', ...openWalletBtn() });
  }
  } catch(startErr) { console.error('/start error:', startErr.message); bot.sendMessage(msg.from.id, '💎 Wallet Masters - Please try again in a moment.', openWalletBtn()).catch(()=>{}); }
});

// ─── Callbacks ────────────────────────────────────────────────────────────────
// Edit an admin notice in place. Falls back to editMessageCaption because notices
// that carry a photo or video (deposit receipts, KYC IDs, testimonial videos) cannot
// have their text edited with editMessageText — Telegram only allows caption edits.
function botEditNotice(chatId, msgId, text) {
  return bot.editMessageText(text, { chat_id: chatId, message_id: msgId, parse_mode: 'HTML' })
    .catch(() => bot.editMessageCaption(text, { chat_id: chatId, message_id: msgId, parse_mode: 'HTML', reply_markup: { inline_keyboard: [] } }).catch(() => {}));
}
if (bot) bot.on('callback_query', async (cq) => {
  const data    = cq.data || '';
  const chatId  = cq.message?.chat?.id;
  const msgId   = cq.message?.message_id;
  const isAdmin = String(chatId) === String(ADMIN_CHAT_ID);

  // Withdrawal approve/reject
  // ─── Admin: Withdrawal Settings ───
    if (data === 'admin_oat_limits') {
      try {
        const l = await getOatLimits();
        await bot.sendMessage(chatId,
          `📉 <b>OAT Trades Limits</b>\n\n` +
          `<b>Current (all users):</b>\n` +
          `📥 Min deposit: ${fmtN(l.minDeposit)} USDT\n` +
          `🏧 Min withdrawal: ${fmtN(l.minWithdraw)} USDT\n\n` +
          `<b>Global commands:</b>\n` +
          `<code>OATMIN:D 500</code>: set min deposit\n` +
          `<code>OATMIN:W 500</code>: set min withdrawal\n\n` +
          `<b>Per-user commands:</b>\n` +
          `<code>OATUSERMIN:UID:W:500</code>: user's min withdrawal\n` +
          `<code>OATUSERMIN:UID:D:500</code>: user's min deposit\n` +
          `<code>OATUSERMIN:UID</code>: show user's limits\n` +
          `<code>OATUSERMIN:UID:RESET</code>: back to global`,
          { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD }
        );
      } catch(e) {
        await bot.sendMessage(chatId, `❌ Error loading OAT limits: ${e.message}`, { reply_markup: ADMIN_KEYBOARD });
      }
    }
    if (data === 'admin_wd_settings') {
      try {
        const settings = await getWithdrawalSettings();
        await bot.sendMessage(chatId,
          `⚙️ <b>Withdrawal Settings</b>\n\n` +
          `<b>Current Global Limits:</b>\n` +
          `📉 Min: ${settings.minWithdrawal.toLocaleString()} USDT\n` +
          `📈 Max: ${settings.maxWithdrawal.toLocaleString()} USDT\n` +
          `💰 Fee: ${(settings.gatewayFeeRate * 100)}%\n\n` +
          `<b>Commands (reply with these):</b>\n` +
          `<code>SETMIN:5000</code>: Set global min\n` +
          `<code>SETMAX:50000</code>: Set global max\n` +
          `<code>SETFEE:0.04</code>: Set fee rate (e.g. 0.04 = 4%)\n` +
          `<code>SETUSERMIN:UID:amount</code>: Per-user min\n` +
          `<code>SETUSERMAX:UID:amount</code>: Per-user max\n` +
          `<code>CLEARUSERLIMITS:UID</code>: Reset user to global`,
          { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD }
        );
      } catch(e) {
        await bot.sendMessage(chatId, `❌ Error loading settings: ${e.message}`, { reply_markup: ADMIN_KEYBOARD });
      }
      return bot.answerCallbackQuery(cq.id);
    }

    if (data.startsWith('wd_approve_') || data.startsWith('wd_reject_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const parts = data.split('_'); const action = parts[1]; const wdId = parseInt(parts[2]);
    const wd = await getWithdrawalById(wdId);
    if (!wd) return bot.answerCallbackQuery(cq.id, { text: '❌ Not found' });
    if (action === 'approve') {
      await updateWithdrawal(wdId, { status: 'completed' });
      // Sync the SPECIFIC transaction by withdrawal ID stored in note
      try {
        const supa = getSupabase();
        // Match by withdrawal ID in note OR by amount (most recent pending match)
        const noteMatch = `Withdrawal #${wdId}`;
        const { data: byNote } = await supa.from('transactions')
          .select('id').eq('telegram_id', String(wd.telegram_id))
          .eq('type', 'withdrawal').ilike('note', `%${noteMatch}%`).limit(1);
        if (byNote && byNote.length > 0) {
          await supa.from('transactions').update({ status: 'completed' }).eq('id', byNote[0].id);
          console.log('[APPROVE] Updated tx by note match:', byNote[0].id);
        } else {
          // Fallback: match by amount: get most recent pending withdrawal tx with same amount
          const { data: byAmt } = await supa.from('transactions')
            .select('id').eq('telegram_id', String(wd.telegram_id))
            .eq('type', 'withdrawal').eq('status', 'pending').eq('amount', String(wd.amount))
            .order('created_at', { ascending: false }).limit(1);
          if (byAmt && byAmt.length > 0) {
            await supa.from('transactions').update({ status: 'completed' }).eq('id', byAmt[0].id);
            console.log('[APPROVE] Updated tx by amount match:', byAmt[0].id);
          } else {
            // Last resort: oldest pending withdrawal tx
            const { data: oldest } = await supa.from('transactions')
              .select('id').eq('telegram_id', String(wd.telegram_id))
              .eq('type', 'withdrawal').eq('status', 'pending')
              .order('created_at', { ascending: true }).limit(1);
            if (oldest && oldest.length > 0) {
              await supa.from('transactions').update({ status: 'completed' }).eq('id', oldest[0].id);
              console.log('[APPROVE] Updated tx by oldest match:', oldest[0].id);
            }
          }
        }
      } catch(e) { console.error('tx sync approve error:', e.message); }
      // Show the amount in the SAME asset the user actually withdrew (BTC/ETH), not always
      // USDT: the withdrawal record only stores a [NETWORK] tag on `address`, so recover it.
      const approveNet = networkFromWithdrawalAddress(wd.address);
      const approveInfo = await convertUsdtAmount(parseFloat(wd.amount) || 0, approveNet).catch(() => null);
      const approveDisplay = (approveInfo && approveInfo.display) || (formatUSDT(wd.amount) + ' USDT');
      const approveUsdtNote = (approveInfo && approveInfo.asset !== 'USDT') ? ` (≈ ${formatUSDT(wd.amount)} USDT)` : '';
      bot.sendMessage(wd.telegram_id, `<b>Withdrawal Approved!</b>\n\n💰 ${approveDisplay}${approveUsdtNote} has been processed and sent to your account.`, { parse_mode: 'HTML', ...openWalletBtn() });
      notifyUserEmail(wd.telegram_id, 'Withdrawal approved', 'Withdrawal Approved', [
        `Your withdrawal of <b>${approveDisplay}</b>${approveUsdtNote} has been approved and processed.`,
        'The funds are on their way to your account.'
      ]).catch(()=>{});
      bot.answerCallbackQuery(cq.id, { text: 'Approved & Completed!' });
    } else {
      await updateWithdrawal(wdId, { status: 'rejected' });
      await updateUserBalance(wd.telegram_id, parseFloat(wd.amount));
      // Fee-waived OAT earnings withdrawal rejected → give the fee-free
      // allowance back so the user can retry without losing the benefit.
      if (String(wd.address || '').includes('OAT-FREE')) {
        try {
          const supa = getSupabase();
          const { data: ru } = await supa.from('users').select('oat_free_withdraw').eq('telegram_id', String(wd.telegram_id)).single();
          const curFree = parseFloat(ru?.oat_free_withdraw) || 0;
          await supa.from('users').update({ oat_free_withdraw: curFree + parseFloat(wd.amount) }).eq('telegram_id', String(wd.telegram_id));
          console.log('[OAT] fee-free allowance restored on rejection:', wdId);
        } catch(e) { console.error('[OAT] restore error:', e.message); }
      }
      // Sync the SPECIFIC transaction by withdrawal ID
      try {
        const supa = getSupabase();
        const noteMatchR = `Withdrawal #${wdId}`;
        const { data: byNoteR } = await supa.from('transactions')
          .select('id').eq('telegram_id', String(wd.telegram_id))
          .eq('type', 'withdrawal').ilike('note', `%${noteMatchR}%`).limit(1);
        if (byNoteR && byNoteR.length > 0) {
          await supa.from('transactions').update({ status: 'rejected' }).eq('id', byNoteR[0].id);
        } else {
          const { data: byAmtR } = await supa.from('transactions')
            .select('id').eq('telegram_id', String(wd.telegram_id))
            .eq('type', 'withdrawal').eq('status', 'pending').eq('amount', String(wd.amount))
            .order('created_at', { ascending: false }).limit(1);
          if (byAmtR && byAmtR.length > 0) {
            await supa.from('transactions').update({ status: 'rejected' }).eq('id', byAmtR[0].id);
          } else {
            const { data: oldestR } = await supa.from('transactions')
              .select('id').eq('telegram_id', String(wd.telegram_id))
              .eq('type', 'withdrawal').eq('status', 'pending')
              .order('created_at', { ascending: true }).limit(1);
            if (oldestR && oldestR.length > 0) {
              await supa.from('transactions').update({ status: 'rejected' }).eq('id', oldestR[0].id);
            }
          }
        }
      } catch(e) { console.error('tx sync reject error:', e.message); }
      bot.sendMessage(wd.telegram_id, `❌ <b>Withdrawal Rejected</b>\n\n💰 ${wd.amount} USDT has been refunded to your wallet balance.`, { parse_mode: 'HTML', ...openWalletBtn() });
      notifyUserEmail(wd.telegram_id, 'Withdrawal rejected', 'Withdrawal Rejected ❌', [
        `Your withdrawal of <b>${formatUSDT(wd.amount)} USDT</b> was not approved.`,
        'The amount has been returned to your Wallet Masters balance.',
        'Contact support if you have questions about this decision.'
      ]).catch(()=>{});
      bot.answerCallbackQuery(cq.id, { text: '❌ Rejected & Balance Refunded' });
    }
    bot.editMessageReplyMarkup({ inline_keyboard: [] }, { chat_id: chatId, message_id: msgId }).catch(() => {});
    return;
  }

  // VIP approve/reject
  if (data.startsWith('vip_approve_') || data.startsWith('vip_reject_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const parts = data.split('_'); const action = parts[1]; const tid = parts.slice(2).join('_');
    if (action === 'approve') {
      await upgradeToVIP(tid);
      bot.sendMessage(tid, `👑 <b>You're now VIP!</b>\n\nDeposit verified.\n💎 Now earning 200 USDT/hour\n🏦 Bank withdrawals unlocked!`, { parse_mode: 'HTML', ...openWalletBtn() }).catch(()=>{});
      notifyUserEmail(tid, 'VIP activated', 'You\'re now VIP! 👑', [
        'Your 200 USDT VIP deposit has been verified and your account is now VIP.',
        'You now earn <b>200 USDT/hour</b> and bank withdrawals are unlocked.'
      ]).catch(()=>{});
      bot.answerCallbackQuery(cq.id, { text: '👑 VIP Activated!' });
    } else {
      bot.sendMessage(tid, `❌ VIP upgrade rejected. Please try again or contact support.`, openWalletBtn()).catch(()=>{});
      notifyUserEmail(tid, 'VIP upgrade rejected', 'VIP Upgrade Rejected ❌', [
        'Your 200 USDT VIP upgrade request was not approved.',
        'Please contact support if you believe this is a mistake, or try again.'
      ]).catch(()=>{});
      bot.answerCallbackQuery(cq.id, { text: '❌ Rejected' });
    }
    bot.editMessageReplyMarkup({ inline_keyboard: [] }, { chat_id: chatId, message_id: msgId }).catch(() => {});
    return;
  }

  // Testimonial approve/reject
  if (data.startsWith('test_approve_') || data.startsWith('test_reject_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const parts = data.split('_'); const action = parts[1]; const tId = parseInt(parts[2]);
    const tes = await getTestimonialById(tId);
    if (!tes) return bot.answerCallbackQuery(cq.id, { text: '❌ Not found' });
    if (action === 'approve') {
      const reward = tes.type === 'youtube' ? 2000 : 1000;
      await updateTestimonial(tId, { status: 'approved' });
      await updateUserBalance(tes.telegram_id, reward);
      await createTransaction(tes.telegram_id, 'testimonial_reward', reward, `Testimonial (${tes.type})`);
      bot.sendMessage(tes.telegram_id, `🎉 Testimonial Approved! +${reward} USDT added!`, { parse_mode: 'HTML', ...openWalletBtn() }).catch(()=>{});
      notifyUserEmail(tes.telegram_id, 'Testimonial approved', 'Testimonial Approved! 🎉', [
        `Your testimonial was approved and <b>${formatUSDT(reward)} USDT</b> has been added to your balance.`
      ]).catch(()=>{});
      bot.answerCallbackQuery(cq.id, { text: `+${reward} USDT` });
    } else {
      await updateTestimonial(tId, { status: 'rejected' });
      bot.sendMessage(tes.telegram_id, `❌ Testimonial rejected. Please try again.`, openWalletBtn()).catch(()=>{});
      notifyUserEmail(tes.telegram_id, 'Testimonial rejected', 'Testimonial Rejected ❌', [
        'Your submitted testimonial was not approved. Please review our guidelines and try again.'
      ]).catch(()=>{});
      bot.answerCallbackQuery(cq.id, { text: '❌ Rejected' });
    }
    bot.editMessageReplyMarkup({ inline_keyboard: [] }, { chat_id: chatId, message_id: msgId }).catch(() => {});
    return;
  }

  // Testimonial DELETE (from pending notification)
  if (data.startsWith('test_delete_live_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const tId = parseInt(data.split('_')[3]);
    const tes = await getTestimonialById(tId);
    if (!tes) return bot.answerCallbackQuery(cq.id, { text: '❌ Already deleted or not found' });
    await deleteTestimonial(tId);
    await bot.answerCallbackQuery(cq.id, { text: '🗑️ Testimonial removed from app!' });
    botEditNotice(chatId, msgId, `🗑️ <b>Testimonial #${tId} DELETED</b>\n\nRemoved from the live app. Users will no longer see it.`);
    return;
  }

  // Testimonial DELETE (from pending notification)
  if (data.startsWith('test_delete_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const tId = parseInt(data.split('_')[2]);
    const tes = await getTestimonialById(tId);
    if (!tes) return bot.answerCallbackQuery(cq.id, { text: '❌ Not found' });
    await deleteTestimonial(tId);
    await bot.answerCallbackQuery(cq.id, { text: '🗑️ Testimonial deleted!' });
    botEditNotice(chatId, msgId, `🗑️ <b>Testimonial #${tId} DELETED</b>\n\nThis testimonial has been permanently removed.`);
    return;
  }

  // Poem approve/reject
  if (data.startsWith('poem_approve_') || data.startsWith('poem_reject_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const parts = data.split('_'); const action = parts[1]; const pId = parseInt(parts[2]);
    const poem = await getPoemById(pId);
    if (!poem) return bot.answerCallbackQuery(cq.id, { text: '❌ Not found' });
    if (action === 'approve') {
      await updatePoem(pId, { status: 'approved' });
      await updateUserBalance(poem.telegram_id, 1000);
      await createTransaction(poem.telegram_id, 'poem_reward', 1000, 'Poem/Inspiration reward');
      bot.sendMessage(poem.telegram_id, `🎉 Your Poem/Inspiration was approved! +1,000 USDT added! ✨`, { parse_mode: 'HTML', ...openWalletBtn() }).catch(()=>{});
      notifyUserEmail(poem.telegram_id, 'Poem approved', 'Poem/Inspiration Approved! ✨', [
        'Your submitted poem/inspiration post was approved and <b>1,000 USDT</b> has been added to your balance.'
      ]).catch(()=>{});
      bot.answerCallbackQuery(cq.id, { text: 'Approved! +1,000 USDT' });
    } else {
      await updatePoem(pId, { status: 'rejected' });
      bot.sendMessage(poem.telegram_id, `❌ Your post was not approved. Please review guidelines and try again.`, openWalletBtn()).catch(()=>{});
      notifyUserEmail(poem.telegram_id, 'Poem rejected', 'Poem/Inspiration Rejected ❌', [
        'Your submitted poem/inspiration post was not approved. Please review our guidelines and try again.'
      ]).catch(()=>{});
      bot.answerCallbackQuery(cq.id, { text: '❌ Rejected' });
    }
    bot.editMessageReplyMarkup({ inline_keyboard: [] }, { chat_id: chatId, message_id: msgId }).catch(() => {});
    return;
  }

  // Poem DELETE (from live approved list)
  if (data.startsWith('poem_delete_live_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const pId = parseInt(data.split('_')[3]);
    const poem = await getPoemById(pId);
    if (!poem) return bot.answerCallbackQuery(cq.id, { text: '❌ Already deleted or not found' });
    await deletePoem(pId);
    await bot.answerCallbackQuery(cq.id, { text: '🗑️ Post removed from app!' });
    botEditNotice(chatId, msgId, `🗑️ <b>Poem/Inspiration #${pId} DELETED</b>\n\nRemoved from the live app. Users will no longer see it.`);
    return;
  }

  // Poem DELETE (from pending notification)
  if (data.startsWith('poem_delete_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const pId = parseInt(data.split('_')[2]);
    const poem = await getPoemById(pId);
    if (!poem) return bot.answerCallbackQuery(cq.id, { text: '❌ Not found' });
    await deletePoem(pId);
    await bot.answerCallbackQuery(cq.id, { text: '🗑️ Post deleted!' });
    botEditNotice(chatId, msgId, `🗑️ <b>Poem/Inspiration #${pId} DELETED</b>\n\nThis post has been permanently removed.`);
    return;
  }

  // SocialPay approve/reject
  if (data.startsWith('sp_approve_') || data.startsWith('sp_reject_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const parts = data.split('_'); const action = parts[1]; const spId = parseInt(parts[2]);
    const post = await getSocialPostById(spId);
    if (!post) return bot.answerCallbackQuery(cq.id, { text: '❌ Not found' });
    if (action === 'approve') {
      await updateSocialPost(spId, { status: 'approved' });
      await bot.answerCallbackQuery(cq.id, { text: 'Post approved!' });
      bot.sendMessage(String(post.telegram_id), '🌟 SocialPay Post Approved!\n\nYour post is now live in the feed!\n\n❤️ 1K likes → 100 USDT\n❤️ 10K → 1,000 USDT\n❤️ 100K → 10,000 USDT\n❤️ 1M → 100,000 USDT\n\nShare your post link and start earning!', { ...openWalletBtn() }).catch(e=>console.error('SP approve notify err:',e.message));
    } else {
      await updateSocialPost(spId, { status: 'rejected' });
      bot.sendMessage(post.telegram_id, `❌ SocialPay post rejected. Please review guidelines and try again.`, openWalletBtn());
      bot.answerCallbackQuery(cq.id, { text: '❌ Rejected' });
    }
    bot.editMessageReplyMarkup({ inline_keyboard: [] }, { chat_id: chatId, message_id: msgId }).catch(() => {});
    return;
  }

  // Send likes to post
  if (data.startsWith('sp_pin_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const pinPostId = parseInt(data.replace('sp_pin_',''));
    const post = await getSocialPostById(pinPostId);
    if (!post) { bot.answerCallbackQuery(cq.id, { text: '❌ Post not found' }); return; }
    const newPinned = !post.is_pinned;
    await setPinnedPost(pinPostId, newPinned);
    bot.answerCallbackQuery(cq.id, { text: newPinned ? '📌 Post pinned!' : '📌 Post unpinned!' });
    bot.sendMessage(chatId, `Post #${pinPostId} ${newPinned ? '📌 PINNED to top' : 'unpinned'}!`, { reply_markup: ADMIN_KEYBOARD });
    return;
  }
  if (data.startsWith('sp_likes_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const parts = data.split('_'); const spId = parseInt(parts[2]); const amount = parseInt(parts[3]);
    const result = await sendLikesToPost(spId, amount, bot);
    if (result.success) {
      bot.answerCallbackQuery(cq.id, { text: `${amount.toLocaleString()} likes sent!${result.earned>0?' +'+result.earned.toLocaleString()+' USDT paid':''}` });
      bot.editMessageReplyMarkup({ inline_keyboard: [] }, { chat_id: chatId, message_id: msgId }).catch(() => {});
    } else { bot.answerCallbackQuery(cq.id, { text: '❌ '+(result.error||'Failed') }); }
    return;
  }

  
  if (data === 'admin_post_yt_test') {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    bot.sendMessage(chatId,
      `📺 <b>Post YouTube Testimonial</b>\n\nSend your testimonial in this format:\n<code>YTTEST:https://youtube.com/...|Caption text here</code>\n\n<i>Example:</i>\n<code>YTTEST:https://youtu.be/abc123|This user earned $10,000 on Wallet Masters!</code>\n\n• The name will show as <b>Wallet Masters</b> with a verified badge\n• Caption is optional: leave blank after | if not needed`,
      { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD }
    );
    return;
  }


  if (data === 'admin_del_comments') {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const _supa = getSupabase();
    const { data: comments } = await _supa.from('community_comments').select('*').order('created_at', { ascending: false }).limit(30);
    if (!comments || !comments.length) {
      bot.sendMessage(chatId, 'No community comments to delete.', { reply_markup: ADMIN_KEYBOARD });
      return;
    }
    const rows = comments.map(c => [{
      text: `🗑️ #${c.id}: ${(c.name||'User').substring(0,18)}: ${(c.text||c.message||'').substring(0,30)}...`,
      callback_data: `del_comment_${c.id}`
    }]);
    bot.sendMessage(chatId, `🗑️ <b>Delete Community Comment</b>

Select a comment to delete:`, {
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: rows }
    });
    return;
  }

  if (data.startsWith('del_comment_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const commentId = parseInt(data.split('_')[2]);
    const ok = await deleteCommunityComment(commentId);
    bot.answerCallbackQuery(cq.id, { text: ok ? '🗑️ Comment deleted!' : '❌ Failed to delete' });
    botEditNotice(chatId, msgId, ok ? `🗑️ <b>Comment #${commentId} deleted successfully.</b>` : '❌ Delete failed.');
    return;
  }

// Verification approve/reject
  if (data.startsWith('ver_approve_') || data.startsWith('ver_reject_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const parts = data.split('_'); const action = parts[1]; const vId = parseInt(parts[2]);
    const vers = await getPendingVerificationRequests();
    const ver = await getVerificationRequestById(vId);
    if (!ver) return bot.answerCallbackQuery(cq.id, { text: '❌ Not found' });
    const isGold = ver.type === 'gold';
    if (action === 'approve') {
      await updateVerificationRequest(vId, 'approved');
      if (isGold) {
        await updateSocialProfile(ver.telegram_id, { is_gold_verified: true, gold_status: 'approved' });
        bot.sendMessage(ver.telegram_id, `🌟 <b>Gold Verified Badge Granted!</b>\n\nYou are now a Gold Verified Creator!\n\n🏅 Benefits:\n• Gold verified badge on your profile\n• Private DMs with other Gold users\n• Send voice messages & photos in DMs\n\nCongratulations! 🎉`, { parse_mode: 'HTML', ...openWalletBtn() });
        bot.answerCallbackQuery(cq.id, { text: '🌟 Gold badge granted!' });
      } else {
        await updateSocialProfile(ver.telegram_id, { is_verified: true, verification_status: 'approved' });
        bot.sendMessage(ver.telegram_id, `🟠 <b>Verified Badge Granted!</b>\n\nYou are now a Verified Creator!\nYour orange badge is live on your profile.\n\nYou can now comment on posts and apply for Gold when you reach 500K likes! 🌟`, { parse_mode: 'HTML', ...openWalletBtn() });
        bot.answerCallbackQuery(cq.id, { text: 'Verified badge granted!' });
      }
    } else {
      await updateVerificationRequest(vId, 'rejected');
      if (isGold) await updateSocialProfile(ver.telegram_id, { gold_status: 'rejected' });
      else await updateSocialProfile(ver.telegram_id, { verification_status: 'rejected' });
      bot.sendMessage(ver.telegram_id, `❌ Verification request rejected. Keep growing your likes and try again!`, openWalletBtn());
      bot.answerCallbackQuery(cq.id, { text: '❌ Rejected' });
    }
    bot.editMessageReplyMarkup({ inline_keyboard: [] }, { chat_id: chatId, message_id: msgId }).catch(() => {});
    return;
  }

  // Admin user management
  if (data.startsWith('adm_deactivate_') || data.startsWith('adm_activate_') || data.startsWith('adm_suspend_') || data.startsWith('adm_unsuspend_') || data.startsWith('adm_resolve_bal_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const parts = data.split('_'); const action = parts[1]; const tid = parts.slice(2).join('_');
    if (action === 'deactivate') {
      await setUserActive(tid, false);
      bot.answerCallbackQuery(cq.id, { text: '🚫 Account deactivated' });
      bot.sendMessage(tid, '🚫 Your account has been deactivated. Contact support.', openWalletBtn()).catch(()=>{});
    } else if (action === 'activate') {
      await setUserActive(tid, true);
      bot.answerCallbackQuery(cq.id, { text: 'Account activated' });
      bot.sendMessage(tid, 'Your account has been reactivated! Welcome back.', openWalletBtn()).catch(()=>{});
    } else if (action === 'suspend') {
      await setEarningsSuspended(tid, true);
      bot.answerCallbackQuery(cq.id, { text: '⚠️ Earnings suspended' });
    } else if (action === 'unsuspend') {
      await setEarningsSuspended(tid, false);
      bot.answerCallbackQuery(cq.id, { text: 'Earnings restored' });
    } else if (action === 'resolve' && parts[2] === 'bal') {
      // Resolve Balance: prompt admin to enter amount
      const tid2 = parts.slice(3).join('_');
      const u2 = await getUserByTelegramId(tid2);
      if (!u2) return bot.answerCallbackQuery(cq.id, { text: '❌ User not found' });
      bot.answerCallbackQuery(cq.id, { text: '💚 Enter amount below' });
      bot.sendMessage(chatId,
        `💚 <b>Resolve / Reverse Balance</b>\n\n👤 User: <b>${u2.full_name||'?'}</b>\n🆔 UID: <code>${u2.uid}</code>\n💰 Current Balance: <b>${formatUSDT(u2.usdt_balance||0)} USDT</b>\n\nType the amount to credit and send:\n<code>RESOLVE:${u2.uid}:AMOUNT</code>\n\n<i>Example: RESOLVE:${u2.uid}:500</i>`,
        { parse_mode: 'HTML' });
    }
    bot.editMessageReplyMarkup({ inline_keyboard: [] }, { chat_id: chatId, message_id: msgId }).catch(() => {});
    return;
  }

  // Community comment approval
  if (data.startsWith('cc_approve_') || data.startsWith('cc_reject_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const ccId = parseInt(data.replace('cc_approve_','').replace('cc_reject_',''));
    const status = data.startsWith('cc_approve_') ? 'approved' : 'rejected';
    const supa4 = getSupabase();
    await supa4.from('community_comments').update({ status }).eq('id', ccId);
    bot.answerCallbackQuery(cq.id, { text: status === 'approved' ? 'Comment approved' : '❌ Comment rejected' });
    bot.editMessageReplyMarkup({ inline_keyboard: [] }, { chat_id: chatId, message_id: msgId }).catch(()=>{});
    return;
  }

  if (data.startsWith('remove_app_')) {
    if (!isAdmin) return;
    const appId = parseInt(data.replace('remove_app_', ''));
    await removeEarningApp(appId);
    bot.answerCallbackQuery(cq.id, { text: 'App removed' });
    bot.editMessageReplyMarkup({ inline_keyboard: [] }, { chat_id: chatId, message_id: msgId }).catch(() => {});
    return;
  }

  if (data.startsWith('reply_user_')) {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const tid = data.replace('reply_user_', '');
    const u   = await getUserByTelegramId(tid);
    bot.answerCallbackQuery(cq.id, { text: 'Reply mode' });
    bot.sendMessage(chatId, `💬 Reply to ${u?.full_name||'User'} (${u?.uid||tid})\n\nType:\n<code>UID:${u?.uid||tid} Your message</code>`, { parse_mode: 'HTML' });
    return;
  }

  if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
  bot.answerCallbackQuery(cq.id);

  if (data === 'admin_stats') {
    const users = await getAllUsers();
    const wds   = await getPendingWithdrawals();
    const tests = await getPendingTestimonials();
    const poems = await getPendingPoems();
    const posts = await getPendingSocialPosts();
    const vers  = await getPendingVerificationRequests();
    const apps  = await getEarningApps();
    bot.sendMessage(chatId, `📊 <b>Stats</b>\n\n👥 Users: ${users.length} | 👑 VIP: ${users.filter(u=>u.is_vip).length}\n💸 Pending WDs: ${wds.length}\n📱 Apps: ${apps.length}\n🎬 Testimonials: ${tests.length}\n📝 Poems: ${poems.length}\n🌟 SocialPay: ${posts.length}\nVerifications: ${vers.length}\n🚫 Deactivated: ${users.filter(u=>!u.is_active).length}\n⚠️ Suspended: ${users.filter(u=>u.earnings_suspended).length}`, { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD });
    return;
  }
  if (data === 'admin_withdrawals') {
    const wds = await getPendingWithdrawals();
    if (!wds.length) { bot.sendMessage(chatId, 'No pending withdrawals.', { reply_markup: ADMIN_KEYBOARD }); return; }
    for (const wd of wds.slice(0,5)) {
      const u = await getUserByTelegramId(wd.telegram_id);
      bot.sendMessage(chatId, `💸 <b>Withdrawal #${wd.id}</b>\n👤 ${u?.full_name||'User'} (${u?.uid||wd.telegram_id})\n💰 ${wd.amount} USDT\n🏦 ${wd.bank_name||wd.method||'Crypto'}: ${wd.account_number||''}`, { parse_mode:'HTML', reply_markup:{inline_keyboard:[[{text:'Approve',callback_data:`wd_approve_${wd.id}`},{text:'❌ Reject',callback_data:`wd_reject_${wd.id}`}]]}});
    }
    return;
  }
  if (data === 'admin_testimonials') {
    const tests = await getPendingTestimonials();
    if (!tests.length) { bot.sendMessage(chatId, 'No pending testimonials.', { reply_markup: ADMIN_KEYBOARD }); return; }
    for (const t of tests.slice(0,5)) {
      const reward = t.type==='youtube'?2000:1000;
      bot.sendMessage(chatId, `🎬 <b>Testimonial #${t.id}</b>\n👤 ${t.name||'User'}\n📎 ${t.type||'video'}\n${t.video_url?'🔗 '+t.video_url+'\n':''}💬 ${t.message||'none'}\n💰 ${reward} USDT`, { parse_mode:'HTML', reply_markup:{inline_keyboard:[[{text:`Approve (+${reward})`,callback_data:`test_approve_${t.id}`},{text:'❌ Reject',callback_data:`test_reject_${t.id}`}],[{text:'🗑️ Delete',callback_data:`test_delete_${t.id}`}]]}});
    }
    return;
  }
  if (data === 'admin_poems') {
    const poems = await getPendingPoems();
    if (!poems.length) { bot.sendMessage(chatId, 'No pending poems.', { reply_markup: ADMIN_KEYBOARD }); return; }
    for (const p of poems.slice(0,5)) {
      const u = await getUserByTelegramId(p.telegram_id);
      bot.sendMessage(chatId, `📝 <b>Poem #${p.id}</b>\n👤 ${u?.full_name||'User'}\n📂 ${p.category||'General'}\n"${(p.content||'').substring(0,300)}..."\n💰 1,000 USDT`, { parse_mode:'HTML', reply_markup:{inline_keyboard:[[{text:'Approve (+1,000)',callback_data:`poem_approve_${p.id}`},{text:'❌ Reject',callback_data:`poem_reject_${p.id}`}],[{text:'🗑️ Delete',callback_data:`poem_delete_${p.id}`}]]}});
    }
    return;
  }
  // ── Delete APPROVED Testimonials ──────────────────────────────────────────
  if (data === 'admin_del_testimonials') {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const tests = await getApprovedTestimonials();
    if (!tests.length) {
      bot.sendMessage(chatId, 'No approved testimonials to delete.', { reply_markup: ADMIN_KEYBOARD });
      return;
    }
    bot.sendMessage(chatId, `🗑️ <b>Live Testimonials</b>: ${tests.length} approved

Tap DELETE to remove from the app:`, { parse_mode: 'HTML' });
    for (const t of tests.slice(0, 8)) {
      const preview = t.message ? t.message.substring(0, 120) : (t.video_url ? '🔗 ' + t.video_url.substring(0, 80) : 'No preview');
      bot.sendMessage(chatId,
        `🎬 <b>Testimonial #${t.id}</b>\n👤 ${t.name || 'User'}\n📎 ${t.type || 'video'}\n${t.video_url ? '🔗 ' + t.video_url + '\n' : ''}💬 ${preview}`,
        { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '🗑️ DELETE from App', callback_data: `test_delete_live_${t.id}` }]] } }
      );
    }
    if (tests.length > 8) bot.sendMessage(chatId, `...and ${tests.length - 8} more. Showing first 8.`);
    return;
  }

  // ── Delete APPROVED Poems / Inspirations ───────────────────────────────────
  if (data === 'admin_del_poems') {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    const poems = await getApprovedPoems();
    if (!poems.length) {
      bot.sendMessage(chatId, 'No approved poems/inspirations to delete.', { reply_markup: ADMIN_KEYBOARD });
      return;
    }
    bot.sendMessage(chatId, `🗑️ <b>Live Poems & Inspirations</b>: ${poems.length} approved

Tap DELETE to remove from the app:`, { parse_mode: 'HTML' });
    for (const p of poems.slice(0, 8)) {
      const u = await getUserByTelegramId(p.telegram_id);
      bot.sendMessage(chatId,
        `📝 <b>${p.title || 'Post'} #${p.id}</b>
👤 ${p.author || u?.full_name || 'User'}
📂 ${p.category || 'General'}
"${(p.content || '').substring(0, 200)}"`,
        { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '🗑️ DELETE from App', callback_data: `poem_delete_live_${p.id}` }]] } }
      );
    }
    if (poems.length > 8) bot.sendMessage(chatId, `...and ${poems.length - 8} more. Showing first 8.`);
    return;
  }

  if (data === 'admin_socialpay') {
    const posts = await getPendingSocialPosts();
    if (!posts.length) { bot.sendMessage(chatId, 'No pending SocialPay posts.', { reply_markup: ADMIN_KEYBOARD }); return; }
    for (const p of posts.slice(0,5)) {
      const u = await getUserByTelegramId(p.telegram_id);
      bot.sendMessage(chatId, `🌟 <b>SocialPay #${p.id}</b>\n👤 ${u?.full_name||'User'}\n💬 "${(p.caption||p.content||'').substring(0,200)}"`, { parse_mode:'HTML', reply_markup:{inline_keyboard:[
        [{text:'Approve',callback_data:`sp_approve_${p.id}`},{text:'❌ Reject',callback_data:`sp_reject_${p.id}`}],
        [{text:'❤️ 1K likes',callback_data:`sp_likes_${p.id}_1000`},{text:'❤️ 10K likes',callback_data:`sp_likes_${p.id}_10000`}],
        [{text:'❤️ 100K likes',callback_data:`sp_likes_${p.id}_100000`},{text:'❤️ 1M likes',callback_data:`sp_likes_${p.id}_1000000`}]
      ]}});
    }
    return;
  }
  if (data === 'admin_verifications') {
    const vers = await getPendingVerificationRequests();
    if (!vers.length) { bot.sendMessage(chatId, 'No pending verifications.', { reply_markup: ADMIN_KEYBOARD }); return; }
    for (const v of vers.slice(0,5)) {
      const u = await getUserByTelegramId(v.telegram_id);
      const prof = await getSocialProfile(v.telegram_id);
      bot.sendMessage(chatId, `${v.type==='gold'?'🌟 Gold':'Orange'} <b>Verification #${v.id}</b>\n👤 ${u?.full_name||'User'}\n❤️ ${(prof?.total_likes||0).toLocaleString()} likes`, { parse_mode:'HTML', reply_markup:{inline_keyboard:[[{text:`${v.type==='gold'?'🌟':'🟠'} Grant Badge`,callback_data:`ver_approve_${v.id}`},{text:'❌ Reject',callback_data:`ver_reject_${v.id}`}]]}});
    }
    return;
  }
  if (data === 'admin_manage_users') {
    bot.sendMessage(chatId, '🚫 <b>Manage Users</b>\n\nSend user UID to manage:\n<code>MANAGE:uid_here</code>', { parse_mode: 'HTML' }); return;

    } else if (data === 'admin_community_post') {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    bot.answerCallbackQuery(cq.id);
    bot.sendMessage(chatId,
      `💬 <b>Post Community Comment</b>\n\nYou can post a community comment with a custom name, location, and country flag.\n\nSend in this format:\n<code>COMMUNITY:Name|Location|🇳🇬|Comment text here</code>\n\n<i>Example:\nCOMMUNITY:Amina Bello|Lagos, Nigeria|🇳🇬|I earned 5,000 USDT this week on Wallet Masters! Best platform ever.</i>\n\nTo attach an image, send it as a photo with caption in this format:\n<code>COMMUNITY:Name|Location|🇳🇬|Comment text</code>`,
      { parse_mode: 'HTML' }); return;

    } else if (data === 'admin_resolve_balance') {
    if (!isAdmin) return bot.answerCallbackQuery(cq.id, { text: '❌ Not authorized' });
    bot.answerCallbackQuery(cq.id);
    bot.sendMessage(chatId,
      `💰 <b>Resolve / Set User Balance</b>\n\n<b>RESOLVE:UID:AMOUNT</b>: Sets balance to exact amount\n<b>ADD:UID:AMOUNT</b>: Adds amount to existing balance\n\nGet UID from 👥 All Users, then send:\n<code>RESOLVE:UID:AMOUNT</code>\n<code>ADD:UID:AMOUNT</code>\n\n<i>Example (set to 5000): RESOLVE:WMERHEX58DT:5000</i>\n<i>Example (add 500): ADD:WMERHEX58DT:500</i>`,
      { parse_mode: 'HTML' }); return;
  }
  if (data === 'admin_all_users') {
    const users = (await getAllUsers()).slice(-10).reverse();
    const lines = users.map(u => `• ${u.full_name||'?'} | ${u.uid} | ${formatUSDT(u.usdt_balance||0)} USDT${u.is_vip?' 👑':''}${!u.is_active?' 🚫':''}${u.earnings_suspended?' ⚠️':''}`).join('\n');
    bot.sendMessage(chatId, `👥 <b>Recent Users</b>\n\n${lines}`, { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD }); return;
  }
  if (data === 'admin_support') {
    try {
      const allMsgs = await getAllSupportThreads(); // returns array of latest msg per user
      if (!allMsgs || !allMsgs.length) {
        bot.sendMessage(chatId, 'No support messages yet.', { reply_markup: ADMIN_KEYBOARD });
        return;
      }
      // Group by telegram_id
      const grouped = {};
      for (const m of allMsgs) {
        if (!grouped[m.telegram_id]) grouped[m.telegram_id] = [];
        grouped[m.telegram_id].push(m);
      }
      const tids = Object.keys(grouped);
      if (!tids.length) { bot.sendMessage(chatId, 'No support messages.', { reply_markup: ADMIN_KEYBOARD }); return; }
      bot.sendMessage(chatId, `💬 <b>Support Inbox</b>\n${tids.length} user(s) have sent messages.`, { parse_mode: 'HTML' });
      for (const tid of tids.slice(0, 8)) {
        const u = await getUserByTelegramId(tid);
        const msgs = grouped[tid].filter(m => !m.from_admin).slice(-3);
        if (!msgs.length) continue;
        const preview = msgs.map(m => `"${(m.message||'').substring(0,120)}"`).join('\n');
        const hasScreenshot = msgs.some(m => m.screenshot_url);
        bot.sendMessage(chatId,
          `💬 <b>${u?.full_name||'User'} (${u?.uid||tid})</b>\n\n${preview}${hasScreenshot ? '\n📎 [Has screenshot attached]' : ''}`,
          { parse_mode:'HTML', reply_markup:{inline_keyboard:[[{text:'💬 Reply',callback_data:`reply_user_${tid}`}]]}}
        ).catch(()=>{});
      }
    } catch(e) {
      console.error('admin_support error:', e.message);
      bot.sendMessage(chatId, `❌ Error loading support: ${e.message}`, { reply_markup: ADMIN_KEYBOARD });
    }
    return;
  }
  if (data === 'admin_toptraders') { showTopTradersAdmin(chatId); return; }
  // ── OAT Trades: one-tap deposit / withdrawal / KYC approve-reject, support reply ──
  if (data.startsWith('oatdep_appr_') || data.startsWith('oatdep_rej_')) {
    const depId = data.split('_')[2];
    const supa = getSupabase();
    const { data: dep } = await supa.from('oat_app_deposits').select('*').eq('id', depId).maybeSingle();
    if (!dep) return bot.answerCallbackQuery(cq.id, { text: 'Not found' });
    if (dep.status !== 'pending') return bot.answerCallbackQuery(cq.id, { text: 'Already reviewed' });
    if (data.startsWith('oatdep_appr_')) {
      let usdt = Number(dep.amount);
      if (dep.asset !== 'USDT') {
        const rates = await getCryptoRates();
        const r = rates[dep.asset] || (rates.rates && rates.rates[dep.asset]) || 0;
        if (r <= 0) return bot.answerCallbackQuery(cq.id, { text: 'No live rate, try again shortly' });
        usdt = Number(dep.amount) * r;
      }
      usdt = Math.round(usdt * 100) / 100;
      const { data: ou } = await supa.from('oat_app_users').select('*').eq('uid', dep.uid).maybeSingle();
      await supa.from('oat_app_deposits').update({ status: 'approved', reviewed_at: Date.now() }).eq('id', depId);
      await supa.from('oat_app_users').update({ balance: Number(ou.balance) + usdt }).eq('uid', dep.uid);
      bot.answerCallbackQuery(cq.id, { text: 'Approved ✅' }).catch(()=>{});
      smsAfterDeposit(dep).catch(()=>{});
      botEditNotice(chatId, msgId, `✅ <b>Deposit #${depId} approved</b>\n🆔 <code>${dep.uid}</code>\nCredited: ${fmtN(usdt)} USDT (${fmtN(dep.amount)} ${dep.asset})`);
      {
        const dispAmt = await oatDisplayAmt(usdt, dep.uid);
        notifyOATUserEmail(dep.uid, 'Deposit approved', 'Deposit approved', [
          (String(dep.asset).toUpperCase() === 'USDT' ? `Your deposit of <b>${dispAmt}</b> has been approved and credited to your OAT Trades balance.` : `Your deposit of <b>${fmtN(dep.amount)} ${dep.asset}</b> (${dispAmt}) has been approved and credited to your OAT Trades balance.`),
          'Start a trade from the app: minimum 500 USDT, 2x payout after 24 hours.'
        ], null, 'approved').catch(()=>{});
      }
    } else {
      await supa.from('oat_app_deposits').update({ status: 'rejected', reviewed_at: Date.now() }).eq('id', depId);
      bot.answerCallbackQuery(cq.id, { text: 'Rejected' }).catch(()=>{});
      botEditNotice(chatId, msgId, `❌ <b>Deposit #${depId} rejected</b>\n🆔 <code>${dep.uid}</code>`);
      notifyOATUserEmail(dep.uid, 'Deposit rejected', 'Deposit rejected', [
        `Your deposit of ${fmtN(dep.amount)} ${dep.asset} could not be verified and was rejected.`,
        'Double-check the transaction ID and network, then submit again from the app.'
      ], null, 'rejected').catch(()=>{});
    }
    return;
  }
  // ── Broadcast confirmation gate (Bammi, 2026-11-17): nothing mass-sends without this ──
  if (data === 'bc_go' || data === 'bc_no') {
    const pend = adminBroadcastPending.get(String(chatId));
    adminBroadcastPending.delete(String(chatId));
    if (!pend) return bot.answerCallbackQuery(cq.id, { text: 'Nothing pending' }).catch(()=>{});
    if (data === 'bc_no') {
      bot.answerCallbackQuery(cq.id, { text: 'Cancelled' }).catch(()=>{});
      botEditNotice(chatId, msgId, '❌ Broadcast cancelled. Nothing was sent to users.');
      return;
    }
    if (Date.now() - pend.at > 30 * 60 * 1000) {
      return bot.answerCallbackQuery(cq.id, { text: 'Expired, send it again' }).catch(()=>{});
    }
    bot.answerCallbackQuery(cq.id, { text: 'Sending...' }).catch(()=>{});
    botEditNotice(chatId, msgId, '📤 Broadcasting (confirmed)...');
    try {
      if (pend.kind === 'media') {
        const result = await broadcastTracked({ mediaType: pend.mediaType, fileId: pend.fileId, caption: pend.caption });
        bot.sendMessage(chatId,
          `✅ Broadcast done! Sent: ${result.sent} | Failed: ${result.failed}\n\n`
          + `If you sent it by mistake, tap below within 48 hours to delete it for everyone.`,
          { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '🗑 Undo this broadcast (delete for everyone)', callback_data: 'bcundo_' + result.batch }]] } }).catch(()=>{});
      } else if (pend.kind === 'wm') {
        const result = await broadcastTracked({ text: `📢 <b>Wallet Masters Update</b>\n\n${pend.text}`, kind: 'wm', emailSubject: 'Official Update', emailTitle: '📢 Wallet Masters Update' });
        bot.sendMessage(chatId,
          `✅ Broadcast done! Sent: ${result.sent} | Failed: ${result.failed}\n\n`
          + `Emails were also sent and cannot be recalled.\nTap below within 48 hours to delete the Telegram copies for everyone.`,
          { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '🗑 Undo this broadcast (delete for everyone)', callback_data: 'bcundo_' + result.batch }]] } }).catch(()=>{});
      } else if (pend.kind === 'oat') {
        await getSupabase().from('oat_app_announcements').insert({ message: pend.text, created_at: Date.now() });
        const { count } = await getSupabase().from('oat_app_users').select('id', { count: 'exact', head: true });
        bot.sendMessage(chatId, `✅ Announcement posted in OAT Trades (${count || 0} users see it).`, { reply_markup: ADMIN_KEYBOARD }).catch(()=>{});
      }
    } catch (e) {
      bot.sendMessage(chatId, '❌ Broadcast error: ' + e.message, { reply_markup: ADMIN_KEYBOARD }).catch(()=>{});
    }
    return;
  }

  // ── Attach a screenshot to an Express request after the flow was lost ──
  if (data.startsWith('p2pattach_') || data === 'p2pdrop') {
    if (data === 'p2pdrop') {
      await p2pClearPendingMedia(chatId).catch(()=>{});
      bot.answerCallbackQuery(cq.id, { text: 'Dropped' }).catch(()=>{});
      botEditNotice(chatId, msgId, '❌ Nothing was sent to users.');
      return;
    }
    const rid = data.slice('p2pattach_'.length);
    const media = await p2pGetPendingMedia(chatId).catch(()=>null);
    if (!media) {
      bot.answerCallbackQuery(cq.id, { text: 'Screenshot expired, send it again' }).catch(()=>{});
      return;
    }
    bot.answerCallbackQuery(cq.id, { text: 'Attaching...' }).catch(()=>{});
    await p2pClearPendingMedia(chatId).catch(()=>{});
    await oatP2PSaveDetails(chatId, rid, media.fileId, media.caption);
    botEditNotice(chatId, msgId, `📎 Attached to Express #${rid}.`);
    return;
  }

  // ── Undo a broadcast: delete every copy for everyone (48h window) ──
  if (data.startsWith('bcundo_')) {
    const batch = data.slice('bcundo_'.length);
    bot.answerCallbackQuery(cq.id, { text: 'Deleting for everyone...' }).catch(()=>{});
    const r = await bcUndo(batch);
    botEditNotice(chatId, msgId, r.total
      ? `🗑 <b>Broadcast undone</b>\n\nDeleted for everyone: <b>${r.deleted}</b>\nCould not delete: ${r.failed}${r.tooOld ? `\nToo old for the bot to delete: ${r.tooOld}` : ''}`
      : 'No saved messages found for that broadcast.');
    return;
  }

  // ── Express deposits panel (Bammi, 2026-11-17) ──
  if (data === 'admin_p2p') {
    bot.answerCallbackQuery(cq.id).catch(()=>{});
    await showP2PAdmin(chatId);
    return;
  }
  if (data.startsWith('p2pview_')) {
    bot.answerCallbackQuery(cq.id).catch(()=>{});
    await showP2PDetail(chatId, data.split('_')[1]);
    return;
  }
  if (data.startsWith('p2preason_')) {
    const pid = data.split('_')[1];
    const supa = getSupabase();
    const { data: row } = await supa.from('oat_app_p2p_deposits').select('*').eq('id', pid).maybeSingle();
    if (!row) return bot.answerCallbackQuery(cq.id, { text: 'Not found' });
    if (['approved', 'rejected', 'cancelled'].includes(row.status)) return bot.answerCallbackQuery(cq.id, { text: 'Already closed' });
    await p2pSetReasonFlow(chatId, pid, 'cancel').catch(()=>{});
    bot.answerCallbackQuery(cq.id, { text: 'Send the reason' }).catch(()=>{});
    bot.sendMessage(chatId,
      `🚫 <b>Cancelling Express #${pid}</b>\n🆔 <code>${row.uid}</code> · ${fmtN(row.amount_usdt)} USDT\n\n`
      + `Type the reason the user will see in the app and in their email.\n`
      + `Example: <i>We cannot accept bank transfers from your country at the moment.</i>\n\n`
      + `/skip uses a general reason. /stop aborts.`,
      { parse_mode: 'HTML' }).catch(()=>{});
    return;
  }

  // ── Express (P2P) deposit: send payment details / confirm & credit / reject ──
  if (data.startsWith('p2pinfo_')) {
    const pid = data.split('_')[1];
    const supa = getSupabase();
    const { data: row } = await supa.from('oat_app_p2p_deposits').select('*').eq('id', pid).maybeSingle();
    if (!row) return bot.answerCallbackQuery(cq.id, { text: 'Not found' });
    if (['approved', 'rejected', 'cancelled'].includes(row.status)) return bot.answerCallbackQuery(cq.id, { text: 'Already closed' });
    oatP2PFlow.set(String(chatId), { id: Number(pid), text: null, fileId: null, at: Date.now() });
    oatP2PLastPrompt.set(String(chatId), Date.now());
    await p2pSetFlow(chatId, pid).catch(()=>{});
    bot.answerCallbackQuery(cq.id, { text: 'Send the details' }).catch(()=>{});
    bot.sendMessage(chatId,
      `📤 <b>Payment details for Express #${pid}</b>\n`
      + `🆔 <code>${row.uid}</code> · ${fmtN(row.amount_usdt)} USDT ≈ ${p2pCurSym(row.currency)}${fmtN(row.local_amount)} ${row.currency}\n\n`
      + `<b>How to send it:</b>\n`
      + `1. Attach the screenshot of the account to pay (the photo button).\n`
      + `2. Type your instructions in the <b>caption</b> of that same photo: account name, bank, account number, exact amount, reference.\n`
      + `3. Send. It goes to this user only, never to everyone.\n\n`
      + `You can also send the details as plain text, or /skip to clear.\n`
      + `If this prompt gets lost (for example after a restart), just send the photo and tap <b>Attach to this request</b>.`,
      { parse_mode: 'HTML' }).catch(()=>{});
    return;
  }
  if (data.startsWith('p2pappr_') || data.startsWith('p2prej_')) {
    const pid = data.split('_')[1];
    const supa = getSupabase();
    const { data: row } = await supa.from('oat_app_p2p_deposits').select('*').eq('id', pid).maybeSingle();
    if (!row) return bot.answerCallbackQuery(cq.id, { text: 'Not found' });
    if (['approved', 'rejected', 'cancelled'].includes(row.status)) return bot.answerCallbackQuery(cq.id, { text: 'Already closed' });
    if (data.startsWith('p2pappr_')) {
      const usdt = Math.round(Number(row.amount_usdt) * 100) / 100;
      const { data: ou } = await supa.from('oat_app_users').select('*').eq('uid', row.uid).maybeSingle();
      if (!ou) return bot.answerCallbackQuery(cq.id, { text: 'User not found' });
      await supa.from('oat_app_p2p_deposits').update({ status: 'approved', reviewed_at: Date.now() }).eq('id', pid);
      await supa.from('oat_app_users').update({ balance: Number(ou.balance) + usdt }).eq('uid', row.uid);
      bot.answerCallbackQuery(cq.id, { text: 'Credited ✅' }).catch(()=>{});
      botEditNotice(chatId, msgId, `✅ <b>Express Deposit #${pid} approved</b>\n🆔 <code>${row.uid}</code>\nCredited: ${fmtN(usdt)} USDT (${row.currency} ${fmtN(row.local_amount)} received)`);
      {
        const dispAmt = await oatDisplayAmt(usdt, row.uid);
        notifyOATUserEmail(row.uid, 'Express deposit approved', 'Express deposit approved', [
          `Your bank transfer of <b>${p2pCurSym(row.currency)}${fmtN(row.local_amount)} ${row.currency}</b> has been received and confirmed.`,
          `<b>${dispAmt}</b> has been added to your OAT Trades balance.`,
          'You can start a trade from the app right away.'
        ], null, 'approved').catch(()=>{});
      }
    } else {
      await p2pSetReasonFlow(chatId, pid, 'reject').catch(()=>{});
      bot.answerCallbackQuery(cq.id, { text: 'Send the reason' }).catch(()=>{});
      bot.sendMessage(chatId,
        `❌ <b>Rejecting Express #${pid}</b>\n🆔 <code>${row.uid}</code> · ${fmtN(row.amount_usdt)} USDT\n\n`
        + `Type the reason the user will see. /skip uses a general reason, /stop aborts.`,
        { parse_mode: 'HTML' }).catch(()=>{});
    }
    return;
  }
  if (data === 'admin_oat_wd' || data === 'admin_oat_auto') {
    bot.answerCallbackQuery(cq.id).catch(()=>{});
    try {
      if (data === 'admin_oat_wd') await oatWdListView(chatId);
      const av = await oatUsersView();
      await bot.sendMessage(chatId, av.text, { parse_mode: 'HTML', reply_markup: av.markup || undefined });
    } catch (e) {
      // never fail silently: Bammi taps a button and must see why nothing happened
      bot.sendMessage(chatId, '❌ Could not open that screen: ' + e.message).catch(()=>{});
    }
    return;
  }
  if (data.startsWith('oatauto_')) {
    const auid = data.slice('oatauto_'.length);
    try {
      const on = !(await oatAutoWdGet(auid));
      await oatAutoWdSet(auid, on);
      bot.answerCallbackQuery(cq.id, { text: on ? 'Auto-approve ON for ' + auid : 'Auto-approve OFF for ' + auid }).catch(()=>{});
      const view = await oatUsersView();
      bot.editMessageText(view.text, { chat_id: chatId, message_id: msgId, parse_mode: 'HTML', reply_markup: view.markup || undefined }).catch(()=>{});
    } catch (e) { bot.answerCallbackQuery(cq.id, { text: 'Failed: ' + e.message }).catch(()=>{}); }
    return;
  }
  if (data.startsWith('oatwd_appr_') || data.startsWith('oatwd_rej_')) {
    const wdId = data.split('_')[2];
    const supa = getSupabase();
    const { data: wd } = await supa.from('oat_app_withdrawals').select('*').eq('id', wdId).maybeSingle();
    if (!wd) return bot.answerCallbackQuery(cq.id, { text: 'Not found' });
    if (!['pending','under_review','processing'].includes(wd.status)) return bot.answerCallbackQuery(cq.id, { text: 'Already finalized' });
    if (data.startsWith('oatwd_appr_')) {
      await supa.from('oat_app_withdrawals').update({ status: 'approved', reviewed_at: Date.now() }).eq('id', wdId);
      bot.answerCallbackQuery(cq.id, { text: 'Approved ✅' }).catch(()=>{});
      smsAfterWithdrawal(wd, true).catch(()=>{});
      botEditNotice(chatId, msgId, `✅ <b>Withdrawal #${wdId} approved</b>\n🆔 <code>${wd.uid}</code>\n💰 ${fmtN(wd.amount)} USDT${wd.method === 'bank' ? ' → Bank transfer' : ' → ' + wd.asset}\n${oatWdDestLines(wd).detail}`);
      {
        const dispAmt = await oatDisplayAmt(wd.amount, wd.uid);
        const dl = oatWdDestLines(wd);
        notifyOATUserEmail(wd.uid, 'Withdrawal approved', 'Withdrawal approved', [
          `Your withdrawal of <b>${dispAmt}</b> has been approved${wd.method === 'bank' ? ' and is being processed to your bank account:' : ' and sent to:'}`,
          `<b>${wd.method === 'bank' ? dl.short : escHtml(wd.address)}</b>`
        ], null, 'approved').catch(()=>{});
      }
    } else {
      const { data: ou } = await supa.from('oat_app_users').select('balance').eq('uid', wd.uid).maybeSingle();
      await supa.from('oat_app_users').update({ balance: Number(ou.balance) + Number(wd.amount) }).eq('uid', wd.uid);
      await supa.from('oat_app_withdrawals').update({ status: 'rejected', reviewed_at: Date.now() }).eq('id', wdId);
      bot.answerCallbackQuery(cq.id, { text: 'Rejected & refunded' }).catch(()=>{});
      smsAfterWithdrawal(wd, false).catch(()=>{});
      botEditNotice(chatId, msgId, `❌ <b>Withdrawal #${wdId} rejected</b> — balance refunded\n🆔 <code>${wd.uid}</code>`);
      {
        const dispAmt = await oatDisplayAmt(wd.amount, wd.uid);
        notifyOATUserEmail(wd.uid, 'Withdrawal rejected', 'Withdrawal rejected', [
          `Your withdrawal request of ${dispAmt} was rejected.`,
          'The full amount has been refunded to your OAT Trades balance.'
        ], null, 'rejected').catch(()=>{});
      }
    }
    return;
  }
  if (data.startsWith('oatwd_review_') || data.startsWith('oatwd_proc_')) {
    const wdId = data.split('_')[2];
    const newStatus = data.startsWith('oatwd_review_') ? 'under_review' : 'processing';
    const supa = getSupabase();
    const { data: wd } = await supa.from('oat_app_withdrawals').select('*').eq('id', wdId).maybeSingle();
    if (!wd) return bot.answerCallbackQuery(cq.id, { text: 'Not found' });
    if (!['pending','under_review','processing'].includes(wd.status)) return bot.answerCallbackQuery(cq.id, { text: 'Already finalized' });
    oatWdNoteFlow.set(String(chatId), { wdId: Number(wdId), uid: wd.uid, amount: Number(wd.amount), status: newStatus, msg: null, step: 'msg', at: Date.now() });
    bot.answerCallbackQuery(cq.id, { text: 'Send the popup message' }).catch(()=>{});
    bot.sendMessage(chatId,
      `✍️ <b>Withdrawal #${wdId} → ${newStatus === 'under_review' ? '🔍 Under Review' : '⏳ Processing'}</b>\n🆔 <code>${wd.uid}</code> · ${fmtN(wd.amount)} USDT\n\nSend the popup message the user will see on their screen (why it's ${newStatus === 'under_review' ? 'under review' : 'processing'}).\nOr /skip to use the default message.`,
      { parse_mode: 'HTML' }).catch(()=>{});
    return;
  }
  if (data.startsWith('oatsup_reply_')) {
    const suid = data.slice('oatsup_reply_'.length);
    oatSupPendingReply.set(String(chatId), suid);
    bot.answerCallbackQuery(cq.id).catch(()=>{});
    bot.sendMessage(chatId, `✍️ Type your reply to <b>${suid}</b>:`, { parse_mode: 'HTML' }).catch(()=>{});
    return;
  }
  if (data.startsWith('oatkyc_appr_') || data.startsWith('oatkyc_rej_')) {
    const kuid = data.split('_')[2];
    const supa = getSupabase();
    if (data.startsWith('oatkyc_appr_')) {
      await supa.from('oat_app_users').update({ kyc_status: 'verified' }).eq('uid', kuid);
      bot.answerCallbackQuery(cq.id, { text: 'Verified ✅' }).catch(()=>{});
      botEditNotice(chatId, msgId, `✅ <b>KYC Verified</b>\n🆔 <code>${kuid}</code>`);
      notifyOATUserEmail(kuid, 'KYC verified', 'Identity verified', [
        'Your identity verification was successful.',
        'Your OAT Trades account is now fully verified.'
      ], null, 'approved').catch(()=>{});
    } else {
      await supa.from('oat_app_users').update({ kyc_status: 'rejected' }).eq('uid', kuid);
      bot.answerCallbackQuery(cq.id, { text: 'Rejected' }).catch(()=>{});
      botEditNotice(chatId, msgId, `❌ <b>KYC Rejected</b>\n🆔 <code>${kuid}</code>`);
      notifyOATUserEmail(kuid, 'KYC rejected', 'Verification rejected', [
        'Your identity verification could not be approved.',
        'Please resubmit clearer photos of your ID from the app and try again.'
      ], null, 'rejected').catch(()=>{});
    }
    return;
  }
  if (data === 'tt_add') {
    ttPendingAdd.set(String(chatId), { step: 'name' });
    bot.sendMessage(chatId, '✍️ Send the <b>full name</b> of the trader to add:', { parse_mode: 'HTML' }).catch(()=>{});
    return;
  }
  if (data === 'tt_clear') {
    await getSupabase().from('top_traders').delete().gte('id', 0);
    bot.answerCallbackQuery(cq.id, { text: 'Cleared' }).catch(()=>{});
    showTopTradersAdmin(chatId);
    return;
  }
  if (data.startsWith('tt_del_')) {
    const ttId = data.slice('tt_del_'.length);
    await getSupabase().from('top_traders').delete().eq('id', ttId);
    bot.answerCallbackQuery(cq.id, { text: 'Removed' }).catch(()=>{});
    showTopTradersAdmin(chatId);
    return;
  }
  if (data === 'admin_broadcast') { bot.sendMessage(chatId, '📢 Send: <code>BROADCAST: your message</code>', { parse_mode: 'HTML' }); return; }
  if (data === 'admin_add_app')   { bot.sendMessage(chatId, '➕ Send:\n<code>ADD_APP\nName: ...\nToken: ...</code>', { parse_mode: 'HTML' }); return; }
  if (data === 'admin_remove_app') {
    const apps = await getEarningApps();
    if (!apps.length) { bot.sendMessage(chatId, 'No apps.', { reply_markup: ADMIN_KEYBOARD }); return; }
    bot.sendMessage(chatId, '🗑 Select app:', { reply_markup: { inline_keyboard: apps.map(a=>[{text:`🗑 ${a.name}`,callback_data:`remove_app_${a.id}`}]) }});
    return;
  }
});

const ttPendingAdd = new Map(); // adminId -> { step: 'name'|'amount', name? }
const oatSupPendingReply = new Map(); // adminId -> uid awaiting reply text
const oatWdNoteFlow = new Map(); // adminId -> { wdId, uid, amount, status, msg, fileId, step, at } withdrawal status-note flow
const oatP2PFlow = new Map(); // adminId -> { id, text, fileId, at } express-deposit payment-details flow
const adminBroadcastPending = new Map(); // adminId -> { kind:'media'|'wm'|'oat', fileId?, caption?, at } awaiting a second confirmation
const oatP2PLastPrompt = new Map(); // adminId -> timestamp of the last 'Send Payment Details' prompt (guards against broadcast)

const OAT_WD_DEFAULT_NOTES = {
  under_review: 'Your withdrawal is under review by our team. We will update you shortly.',
  processing: 'Your withdrawal is being processed. Your funds will arrive shortly.'
};

// Save the payment details the admin sent for an Express (P2P) deposit request, then
// push the request to 'details_sent' so the app shows the account details + instructions.
// ── Durable admin flow store (Bammi, 2026-11-17) ───────────────────────────────
// The payment-details flow used to live only in memory, so any deploy restart made the
// next photo fall through to the broadcast path. It is now persisted in app_settings, so
// a restart, a slow reply or a bot reboot can never turn payment details into a broadcast.
// ── Typed bank details (Bammi, 2026-11-18) ──────────────────────────────────
// The admin can now type the account instead of sending a screenshot:
//   Name: Arun Kant Pandey
//   Account Number: 101398700009462
//   IFSC Code: YESB0001144
//   Amount: 40,000
// Each field is parsed into its own column so the app can render it as a row with
// its own copy button. Unknown "Label: value" lines are kept in pay_extra so nothing
// the admin types is ever silently dropped.
function p2pParseDetails(text) {
  const out = { name: null, account: null, code: null, bank: null, amount: null, extra: [] };
  const labelMap = {
    name: 'name', 'account name': 'name', 'account holder': 'name', 'beneficiary': 'name', 'beneficiary name': 'name',
    account: 'account', 'account number': 'account', 'account no': 'account', 'acct': 'account', 'acct no': 'account',
    'a/c': 'account', 'a/c no': 'account', 'ac number': 'account',
    ifsc: 'code', 'ifsc code': 'code', 'ifsc/code': 'code', swift: 'code', 'swift code': 'code', 'sort code': 'code',
    'sort/code': 'code', iban: 'code', 'routing number': 'code', routing: 'code', branch: 'code', upi: 'code', 'upi id': 'code',
    bank: 'bank', 'bank name': 'bank',
    amount: 'amount', 'amount to send': 'amount', 'amount (inr)': 'amount', total: 'amount'
  };
  const lines = String(text || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim().replace(/^[-*•]\s*/, '');
    if (!line) continue;
    const m = line.match(/^([A-Za-z][A-Za-z \/().]{1,28}?)\s*[:\-]\s*(.+)$/);
    if (!m) {
      if (line.length <= 120) out.extra.push(line);
      continue;
    }
    const label = m[1].trim().toLowerCase().replace(/\s+/g, ' ');
    const value = m[2].trim().replace(/\s{2,}/g, ' ');
    const key = labelMap[label] || (labelMap[label.replace(/[^a-z ]/g, '')] || null);
    if (key === 'name' && !out.name) out.name = value.slice(0, 80);
    else if (key === 'account' && !out.account) out.account = value.slice(0, 60);
    else if (key === 'code' && !out.code) out.code = value.slice(0, 60);
    else if (key === 'bank' && !out.bank) out.bank = value.slice(0, 60);
    else if (key === 'amount' && !out.amount) out.amount = value.slice(0, 40);
    else out.extra.push(line);
  }
  out.extra = out.extra.slice(0, 6);
  return out;
}

async function p2pSetFlow(chatId, requestId) {
  const v = JSON.stringify({ id: Number(requestId), at: Date.now() });
  await getSupabase().from('app_settings').upsert({ key: 'p2pflow_' + String(chatId), value: v }, { onConflict: 'key' });
}
async function p2pGetFlow(chatId) {
  try {
    const { data } = await getSupabase().from('app_settings').select('value').eq('key', 'p2pflow_' + String(chatId)).maybeSingle();
    if (!data || !data.value) return null;
    const j = JSON.parse(data.value);
    return (j && j.id) ? j : null;
  } catch (e) { return null; }
}
async function p2pClearFlow(chatId) {
  await getSupabase().from('app_settings').delete().eq('key', 'p2pflow_' + String(chatId));
}
// Stash the media the admin just sent while they confirm which request it belongs to.
async function p2pSetPendingMedia(chatId, fileId, caption) {
  const v = JSON.stringify({ fileId: fileId || null, caption: caption || '', at: Date.now() });
  await getSupabase().from('app_settings').upsert({ key: 'p2pmedia_' + String(chatId), value: v }, { onConflict: 'key' });
}
async function p2pGetPendingMedia(chatId) {
  try {
    const { data } = await getSupabase().from('app_settings').select('value').eq('key', 'p2pmedia_' + String(chatId)).maybeSingle();
    if (!data || !data.value) return null;
    const j = JSON.parse(data.value);
    return (j && Date.now() - Number(j.at) < 30 * 60 * 1000) ? j : null;
  } catch (e) { return null; }
}
async function p2pClearPendingMedia(chatId) {
  await getSupabase().from('app_settings').delete().eq('key', 'p2pmedia_' + String(chatId));
}

async function oatP2PSaveDetails(adminId, requestId, fileId, text) {
  // Accept explicit values so a flow can be resumed after a deploy restart (Bammi, 2026-11-17).
  let flow;
  if (requestId) {
    flow = { id: Number(requestId), fileId: fileId || null, text: text || null, at: Date.now() };
  } else {
    flow = oatP2PFlow.get(String(adminId));
    if (!flow) return;
    oatP2PFlow.delete(String(adminId));
  }
  await p2pClearFlow(adminId).catch(()=>{});
  try {
    const supa = getSupabase();
    let imageData = null;
    if (flow.fileId) {
      try {
        const fi = await bot.getFile(flow.fileId);
        if (fi && fi.file_path) {
          const https = require('https');
          const buf = await new Promise((resolve, reject) => {
            const rq = https.get(`https://api.telegram.org/file/bot${process.env.BOT_TOKEN || ''}/${fi.file_path}`, r => {
              if (r.statusCode !== 200) return reject(new Error('HTTP ' + r.statusCode));
              const chunks = [];
              r.on('data', c => chunks.push(c));
              r.on('end', () => resolve(Buffer.concat(chunks)));
            });
            rq.on('error', reject);
            rq.setTimeout(20000, () => { rq.destroy(); reject(new Error('timeout')); });
          });
          if (buf && buf.length && buf.length < 4 * 1024 * 1024) imageData = 'data:image/jpeg;base64,' + buf.toString('base64');
        }
      } catch (ie) { console.warn('[P2P details] image download failed:', ie.message); }
    }
    if (!imageData && !flow.text) {
      return bot.sendMessage(adminId, '⚠️ Nothing to send. Attach a screenshot or type the payment details.').catch(()=>{});
    }
    const { data: row } = await supa.from('oat_app_p2p_deposits').select('*').eq('id', flow.id).maybeSingle();
    if (!row) return bot.sendMessage(adminId, '❌ Request not found.').catch(()=>{});
    const patch = { details_text: flow.text || null, details_at: Date.now() };
    // Typed details become structured, individually copyable fields.
    if (flow.text) {
      const parsed = p2pParseDetails(flow.text);
      patch.pay_name = parsed.name;
      patch.pay_account = parsed.account;
      patch.pay_code = parsed.code;
      patch.pay_bank = parsed.bank;
      patch.pay_amount = parsed.amount;
      patch.pay_extra = parsed.extra.length ? parsed.extra.join('\n') : null;
    }
    if (imageData) patch.details_image = imageData;
    if (row.status === 'requested') patch.status = 'details_sent';
    const { error } = await supa.from('oat_app_p2p_deposits').update(patch).eq('id', flow.id);
    if (error) return bot.sendMessage(adminId, '❌ Save failed: ' + error.message).catch(()=>{});
    bot.sendMessage(adminId,
      `✅ <b>Payment details sent to the user</b> for Express #${flow.id}\n🆔 <code>${row.uid}</code>\n`
      + `${fmtN(row.amount_usdt)} USDT ≈ ${p2pCurSym(row.currency)}${fmtN(row.local_amount)} ${row.currency}\n\n`
      + `They now see ${imageData ? 'your screenshot' : 'your text'} in the app and can mark it as paid.\n`
      + (flow.text ? '\n<b>They will copy these fields:</b>\n' + [
          ['Name', p2pParseDetails(flow.text).name],
          ['Account number', p2pParseDetails(flow.text).account],
          ['IFSC / code', p2pParseDetails(flow.text).code],
          ['Bank', p2pParseDetails(flow.text).bank],
          ['Amount', p2pParseDetails(flow.text).amount]
        ].filter(function (r) { return r[1]; }).map(function (r) { return r[0] + ': <code>' + oatEsc(r[1]) + '</code>'; }).join('\n') + '\n' : '')
      + `Send the details again any time to change them.\n`
      + `Tap <b>Confirm & Credit</b> on the request notice once the money lands in your account.`,
      { parse_mode: 'HTML' }).catch(()=>{});
    notifyOATUserEmail(row.uid, 'Express deposit details ready', 'Payment details ready', [
      `Your Express deposit request of <b>${fmtN(row.amount_usdt)} USDT</b> is ready.`,
      `Open the app, Deposit, Express to see the account to pay (${row.currency} ${fmtN(row.local_amount)}).`,
      'After you transfer, tap "I have paid" so the team can confirm it.'
    ]).catch(()=>{});
  } catch (e) { console.error('[P2P details]', e.message); bot.sendMessage(adminId, '❌ Error: ' + e.message).catch(()=>{}); }
}

// Finalize the Under Review / Processing note flow: save status + popup message (+ image) to the withdrawal
async function oatWdFinalizeNote(adminId) {
  const flow = oatWdNoteFlow.get(String(adminId));
  if (!flow) return;
  oatWdNoteFlow.delete(String(adminId));
  try {
    const supa = getSupabase();
    let imageData = null;
    if (flow.fileId) {
      try {
        const fi = await bot.getFile(flow.fileId);
        if (fi && fi.file_path) {
          const https = require('https');
          const buf = await new Promise((resolve, reject) => {
            const rq = https.get(`https://api.telegram.org/file/bot${process.env.BOT_TOKEN || ''}/${fi.file_path}`, r => {
              if (r.statusCode !== 200) return reject(new Error('HTTP ' + r.statusCode));
              const chunks = [];
              r.on('data', c => chunks.push(c));
              r.on('end', () => resolve(Buffer.concat(chunks)));
            });
            rq.on('error', reject);
            rq.setTimeout(20000, () => { rq.destroy(); reject(new Error('timeout')); });
          });
          if (buf && buf.length && buf.length < 4 * 1024 * 1024) imageData = 'data:image/jpeg;base64,' + buf.toString('base64');
        }
      } catch (ie) { console.warn('[OATWD note] image download failed:', ie.message); }
    }
    const note = (flow.msg && flow.msg.trim()) ? flow.msg.trim() : OAT_WD_DEFAULT_NOTES[flow.status];
    const { error } = await supa.from('oat_app_withdrawals').update({
      status: flow.status, admin_note: note, note_image: imageData, status_updated_at: Date.now()
    }).eq('id', flow.wdId);
    if (error) return bot.sendMessage(adminId, '❌ Could not save: ' + error.message).catch(()=>{});
    bot.sendMessage(adminId,
      `✅ <b>Withdrawal #${flow.wdId} set to ${flow.status === 'under_review' ? '🔍 Under Review' : '⏳ Processing'}</b>\n🆔 <code>${flow.uid}</code> · ${fmtN(flow.amount)} USDT\n\n💬 <b>Popup message the user will see:</b>\n<i>${escHtml(note)}</i>\n${imageData ? '📸 Image attached' : '🖼 No image attached'}`,
      { parse_mode: 'HTML' }).catch(()=>{});
    // keep Approve / Reject / re-note buttons available
    const { data: wd } = await supa.from('oat_app_withdrawals').select('*').eq('id', flow.wdId).maybeSingle();
    if (wd) bot.sendMessage(ADMIN_CHAT_ID,
      `📤 <b>Withdrawal #${wd.id}</b> — ${wd.status === 'under_review' ? '🔍 Under Review' : '⏳ Processing'}\n🆔 <code>${wd.uid}</code>\n💰 ${fmtN(wd.amount)} USDT`,
      { parse_mode: 'HTML', reply_markup: { inline_keyboard: [
        [{ text: '✅ Approve', callback_data: `oatwd_appr_${wd.id}` },
         { text: '❌ Reject',  callback_data: `oatwd_rej_${wd.id}` }],
        [{ text: '🔍 Under Review', callback_data: `oatwd_review_${wd.id}` },
         { text: '⏳ Processing',   callback_data: `oatwd_proc_${wd.id}` }]
      ]}}).catch(()=>{});
  } catch (e) { console.error('[OATWD note] finalize:', e.message); bot.sendMessage(adminId, '❌ Error: ' + e.message).catch(()=>{}); }
}

// ─── Admin text ───────────────────────────────────────────────────────────────
// ─── OAT withdrawals screen (Bammi, 2026-11-26) ──────────────────────────────
// A real menu entry instead of a typed command, so he can approve by hand or
// jump to the auto-approve switches.
async function oatWdListView(chatId) {
  const { data: pend } = await getSupabase().from('oat_app_withdrawals')
    .select('*').in('status', ['pending','under_review','processing']).order('id', { ascending: true }).limit(20);
  if (!pend || !pend.length) {
    await bot.sendMessage(chatId, '📤 No OAT Trades withdrawals waiting for you.').catch(()=>{});
    return;
  }
  await bot.sendMessage(chatId, '📤 <b>OAT Trades withdrawals waiting</b>\nTap Approve or Reject on each one.', { parse_mode: 'HTML' }).catch(()=>{});
  for (const w of pend) {
    const st = w.status === 'under_review' ? '🔍 Under Review' : w.status === 'processing' ? '⏳ Processing' : '⏱ Pending';
    await bot.sendMessage(chatId,
      `📤 <b>Withdrawal #${w.id}</b> — ${st}\n🆔 <code>${w.uid}</code>\n💰 ${fmtN(w.amount)} USDT${w.method === 'bank' ? ' → Bank transfer' : ' → ' + w.asset}\n${oatWdDestLines(w).detail}`,
      { parse_mode: 'HTML', reply_markup: { inline_keyboard: [
        [{ text: '✅ Approve', callback_data: `oatwd_appr_${w.id}` }, { text: '❌ Reject', callback_data: `oatwd_rej_${w.id}` }],
        [{ text: '🔍 Under Review', callback_data: `oatwd_review_${w.id}` }, { text: '⏳ Processing', callback_data: `oatwd_proc_${w.id}` }]
      ]}}).catch(()=>{});
  }
}

async function oatUsersView() {
  const supa = getSupabase();
  const { data: ous } = await supa.from('oat_app_users')
    .select('uid, name, balance, team_leader_uid').order('id', { ascending: false }).limit(30);
  if (!ous || !ous.length) return { text: 'No OAT Trades users yet.', markup: null };
  const auto = new Set(await oatAutoWdList());
  const lines = ous.map(o => {
    const on = auto.has(o.uid);
    return (on ? '⚡' : '•') + ' <code>' + o.uid + '</code> ' + oatEsc(o.name) + ': '
      + Number(o.balance).toLocaleString('en-US') + ' USDT' + (on ? '  <b>AUTO</b>' : '');
  }).join('\n');
  const kb = ous.map(o => [{
    text: (auto.has(o.uid) ? '⚡ AUTO ON  ' : '○ AUTO OFF  ') + o.uid,
    callback_data: 'oatauto_' + o.uid
  }]);
  return {
    text: '📱 <b>OAT Trades users</b>\n\n' + lines
      + '\n\n⚡ AUTO means their withdrawal is approved instantly and you get no request notice.\nTap any row below to switch it on or off.',
    markup: { inline_keyboard: kb }
  };
}

if (bot) bot.on('message', async (msg) => {
  try {
  const id = String(msg.from?.id);
  if (id !== String(ADMIN_CHAT_ID)) return;
  if (msg.web_app_data) return;
  const isAdmin = true; // always true here: guard above already checked
  const text  = msg.text;
  const photo = msg.photo; const video = msg.video; const voice = msg.voice;

  const uidMatch = text?.match(/^UID:(\S+)\s+([\s\S]+)/);
  if (uidMatch) {
    const users = await getAllUsers(); const found = users.find(u => u.uid===uidMatch[1]||u.telegram_id===uidMatch[1]);
    if (found && uidMatch[2]) {
      await createSupportMessage(found.telegram_id, uidMatch[2], true);
      notifyUserEmail(found.telegram_id, 'New reply from Support', 'Support Team Reply 💬', [
        `Message: <b>${uidMatch[2].replace(/</g,'&lt;')}</b>`,
        'You can continue the conversation in the Wallet Masters app under Support.'
      ]).catch(()=>{});
      try {
        await bot.sendMessage(found.telegram_id, `💬 <b>Support Team</b>\n\n${uidMatch[2]}`, { parse_mode:'HTML', ...openWalletBtn() });
        return bot.sendMessage(id, `Reply sent (Telegram + email + in-app).`);
      } catch(e) {
        // App-only users have no real Telegram chat: that's fine, email + in-app inbox already delivered it above.
        if (/chat not found/i.test(e.message)) return bot.sendMessage(id, `Reply sent (delivered via email + in-app inbox: this user has no Telegram chat).`);
        return bot.sendMessage(id, `⚠️ Sent via email + in-app, but Telegram DM failed: ${e.message}`);
      }
    }
  }

  const manageMatch = text?.match(/^MANAGE:(\S+)/);
  if (manageMatch) {
    const users = await getAllUsers(); const u = users.find(usr => usr.uid===manageMatch[1]||usr.telegram_id===manageMatch[1]);
    if (!u) { bot.sendMessage(id, '❌ User not found'); return; }
    bot.sendMessage(id,
      `🔧 <b>Manage: ${u.full_name||'User'}</b>\n🆔 UID: ${u.uid}\n💰 Balance: ${formatUSDT(u.usdt_balance||0)} USDT\n👑 VIP: ${u.is_vip?'Yes':'No'}\nActive: ${u.is_active!==false?'Yes':'No'}\n⚠️ Suspended: ${u.earnings_suspended?'Yes':'No'}`,
      { parse_mode:'HTML', reply_markup:{inline_keyboard:[
        [{text:u.is_active!==false?'🚫 Deactivate Account':'Activate Account', callback_data:`adm_${u.is_active!==false?'deactivate':'activate'}_${u.telegram_id}`}],
        [{text:u.earnings_suspended?'Restore Earnings':'⚠️ Suspend Earnings', callback_data:`adm_${u.earnings_suspended?'unsuspend':'suspend'}_${u.telegram_id}`}],
        [{text:'💚 Resolve / Reverse Balance', callback_data:`adm_resolve_bal_${u.telegram_id}`}]
      ]}});
    return;
  }


  // ── YTTEST:url|caption: Admin posts YouTube testimonial as Wallet Masters ──
  if (text && text.startsWith('YTTEST:')) {
    // `id` is already verified as ADMIN above (line: if (id !== ADMIN_CHAT_ID) return;)
    const raw = text.slice(7).trim();
    const pipeIdx = raw.indexOf('|');
    const youtube_url = pipeIdx > -1 ? raw.slice(0, pipeIdx).trim() : raw.trim();
    const caption = pipeIdx > -1 ? raw.slice(pipeIdx + 1).trim() : '';
    if (!youtube_url) { bot.sendMessage(id, '❌ Please include a YouTube URL.\n\nFormat: YTTEST:https://youtu.be/xxx|Caption here', { reply_markup: ADMIN_KEYBOARD }); return; }
    try {
      const tes = await createAdminTestimonial({ youtube_url, caption });
      bot.sendMessage(id, `<b>YouTube Testimonial Posted!</b>\n\n📺 URL: ${youtube_url}\n💬 Caption: ${caption || 'none'}\n\nShows as: <b>Wallet Masters</b>\nStatus: Live immediately`, { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD });
    } catch(e) {
      console.error('YTTEST error:', e);
      bot.sendMessage(id, `❌ Failed to post: ${e.message}`, { reply_markup: ADMIN_KEYBOARD });
    }
    return;
  }

  // ── COMMUNITY: Name|Location|Flag|Comment: Admin posts community comment ──
  const communityMatch = text?.match(/^COMMUNITY:([^|]+)\|([^|]+)\|([^|]+)\|(.+)$/i);
  if (communityMatch) {  // Already verified as admin by guard above
    const [, name, location, flag, comment] = communityMatch;
    const supa = getSupabase();
    const now2 = Math.floor(Date.now()/1000);
    const { data: cc, error: ccErr } = await supa.from('community_comments').insert([{
      telegram_id: 'admin', user_name: `${flag} ${name.trim()}: ${location.trim()}`,
      text: comment.trim(), receipt_image: '', status: 'approved', is_admin: true, created_at: now2
    }]).select().single();
    if (ccErr || !cc) { bot.sendMessage(id, '❌ Error posting comment: ' + (ccErr?.message||'unknown')); return; }
    bot.sendMessage(id, `Community comment posted!\n\n👤 ${flag} ${name.trim()}: ${location.trim()}\n💬 "${comment.trim().substring(0,200)}"`);
    return;
  }


  // ── PIN:postId: Admin pins a SocialPay post ──────────────────────────────
  const pinMatch = text?.match(/^(PIN|UNPIN):(\d+)$/i);
  if (pinMatch) {
    const action = pinMatch[1].toUpperCase();
    const postId = parseInt(pinMatch[2]);
    const isPinned = action === 'PIN';
    const ok = await setPinnedPost(postId, isPinned);
    if (ok) {
      bot.sendMessage(id, `Post #${postId} has been ${isPinned ? '📌 PINNED' : '📌 UNPINNED'}!

${isPinned ? 'This post will always appear at the top of SocialPay.' : 'Post returned to normal order.'}`, { reply_markup: ADMIN_KEYBOARD });
    } else {
      bot.sendMessage(id, `❌ Failed to ${action.toLowerCase()} post #${postId}.

⚠️ The <code>is_pinned</code> column may be missing from your database.

Please run this SQL in your Supabase SQL Editor:
<code>ALTER TABLE socialpay_posts ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT false;</code>

Then try again.`, { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD });
    }
    return;
  }

  // ── RESOLVE: uid:amount: Admin credits a user's balance ──────────────────
  // ── RESOLVE:UID:AMOUNT: SETS balance to exact amount ─────────────────────
  // ── ADD:UID:AMOUNT: ADDS amount to existing balance ─────────────────────
  const resolveMatch = text?.match(/^(RESOLVE|ADD|SETBAL):([A-Z0-9]+):([\d.]+)$/i);
  if (resolveMatch) {  // already guarded: only admin can reach here (line 3)
    const cmd = resolveMatch[1].toUpperCase();
    const uid = resolveMatch[2].toUpperCase();
    const amount = parseFloat(resolveMatch[3]);
    if (isNaN(amount) || amount < 0) { bot.sendMessage(id, '❌ Invalid amount.'); return; }
    const allU = await getAllUsers();
    const target = allU.find(u => (u.uid||'').toUpperCase() === uid || u.telegram_id === uid);
    if (!target) { bot.sendMessage(id, `❌ User with UID <code>${uid}</code> not found.\n\nGet correct UID from 👥 All Users.`, { parse_mode: 'HTML' }); return; }
    const oldBal = parseFloat(target.usdt_balance || 0);
    let newBal;
    if (cmd === 'ADD') {
      // ADD: adds to existing balance
      newBal = await updateUserBalance(target.telegram_id, amount);
    } else {
      // RESOLVE / SETBAL: sets balance to exact amount
      newBal = await setUserBalance(target.telegram_id, amount);
    }
    const newBalStr = formatUSDT(newBal || amount);
    const action = cmd === 'ADD' ? `+${formatUSDT(amount)} USDT added` : `Set to ${newBalStr} USDT`;
    // Log transaction
    try {
      const txAmt = cmd === 'ADD' ? amount : Math.max(0, amount - oldBal);
      await createTransaction(target.telegram_id, 'balance_resolved', txAmt > 0 ? txAmt : amount,
        `${cmd === 'ADD' ? 'Balance added' : 'Balance set'} by Wallet Masters Team (${action})`, 'completed');
    } catch(e) { console.error('[RESOLVE] tx error:', e.message); }
    // Notify admin
    bot.sendMessage(id,
      `<b>Balance Updated!</b>\n\n👤 User: <b>${target.full_name||'?'}</b>\n🆔 UID: <code>${target.uid}</code>\n📋 Action: <b>${action}</b>\n💰 Old Balance: <b>${formatUSDT(oldBal)} USDT</b>\n💰 New Balance: <b>${newBalStr} USDT</b>`,
      { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD });
    // Notify user
    bot.sendMessage(target.telegram_id,
      `💚 <b>Balance Updated!</b>\n\nYour wallet balance has been updated by Wallet Masters Team.\n\n💰 New Balance: <b>${newBalStr} USDT</b>\n\n<i>If you have any questions contact support.</i>`,
      { parse_mode: 'HTML', ...openWalletBtn() }).catch(() => {});
    return;
  }

  if (!text) {
    if (photo || video) {
      const fid = photo ? photo[photo.length - 1].file_id : video.file_id;
      const cap = msg && msg.caption ? String(msg.caption).trim().slice(0, 1500) : '';
      // 1) flow held in memory (normal case)
      const memFlow = oatP2PFlow.get(String(id));
      if (memFlow && Date.now() - memFlow.at <= 60 * 60 * 1000 && !video) {
        oatP2PFlow.delete(String(id));
        bot.sendMessage(id, '📸 Saving the payment details for this user...').catch(()=>{});
        return oatP2PSaveDetails(id, memFlow.id, fid, cap);
      }
      if (memFlow && !video) oatP2PFlow.delete(String(id));
      // 2) flow resumed from the database, so a deploy restart cannot break it
      const dbFlow = await p2pGetFlow(id).catch(()=>null);
      if (dbFlow && Date.now() - Number(dbFlow.at) <= 60 * 60 * 1000 && !video) {
        bot.sendMessage(id, '📸 Saving the payment details for this user...').catch(()=>{});
        return oatP2PSaveDetails(id, dbFlow.id, fid, cap);
      }
      // 3) a prompt was issued recently but the flow is gone: offer to attach, never broadcast
      const lastP = oatP2PLastPrompt.get(String(id));
      const freshPrompt = (lastP && Date.now() - lastP < 90 * 60 * 1000) || (dbFlow && Date.now() - Number(dbFlow.at) < 90 * 60 * 1000);
      if (freshPrompt && !video) {
        await p2pSetPendingMedia(id, fid, cap).catch(()=>{});
        const rid = dbFlow ? dbFlow.id : null;
        const kb = rid
          ? { inline_keyboard: [[{ text: '📎 Attach to Express #' + rid, callback_data: 'p2pattach_' + rid }], [{ text: '❌ Do not send', callback_data: 'p2pdrop' }]] }
          : { inline_keyboard: [[{ text: '❌ Do not send', callback_data: 'p2pdrop' }]] };
        return bot.sendMessage(id,
          '🛑 <b>Not broadcast.</b>\n\nThis looks like payment details, but the request it belongs to is no longer open in the bot.\n'
          + (rid ? `Tap below to attach it to <b>Express #${rid}</b>.` : 'Open P2PLIST, tap Send Payment Details on the request, then send it again.'),
          { parse_mode: 'HTML', reply_markup: kb }).catch(()=>{});
      }
    }
    if (photo && oatWdNoteFlow.has(String(id))) {
      const flow = oatWdNoteFlow.get(String(id));
      if (Date.now() - flow.at > 15 * 60 * 1000) {
        oatWdNoteFlow.delete(String(id));
      } else {
        if (msg && msg.caption && flow.step === 'msg') flow.msg = String(msg.caption).trim().slice(0, 1000);
        flow.fileId = photo[photo.length - 1].file_id;
        flow.step = 'done';
        bot.sendMessage(id, '📸 Image received — saving...').catch(()=>{});
        return oatWdFinalizeNote(id);
      }
    }
    if (photo && msg.caption && (msg.caption.startsWith('COMMUNITY_IMG:') || msg.caption.startsWith('COMMUNITY:'))) {
      // COMMUNITY_IMG:Name|Location|Flag|Comment: Admin posts community receipt with image
      const capMatch = msg.caption.match(/^COMMUNITY(?:_IMG)?:([^|]+)\|([^|]+)\|([^|]+)\|(.+)$/i);
      if (capMatch) {
        const [, name, location, flag, comment] = capMatch;
        const fileId = photo[photo.length-1].file_id;
        let imageUrl = '';
        try {
          const fi = await bot.getFile(fileId);
          imageUrl = `https://api.telegram.org/file/bot${process.env.BOT_TOKEN || ''}/${fi.file_path}`;
        } catch(e) { console.warn('COMMUNITY_IMG: could not get file URL'); }
        const supa = getSupabase();
        const now2 = Math.floor(Date.now()/1000);
        const { data: cc, error: ccErr } = await supa.from('community_comments').insert([{
          telegram_id: 'admin',
          user_name: `${flag} ${name.trim()}: ${location.trim()}`,
          text: comment.trim(),
          receipt_image: imageUrl,
          status: 'approved',
          is_admin: true,
          created_at: now2
        }]).select().single();
        if (ccErr || !cc) {
          bot.sendMessage(id, '❌ Error posting community img: ' + (ccErr?.message||'unknown'));
        } else {
          bot.sendMessage(id, `Community receipt posted!\n\n👤 ${flag} ${name.trim()}: ${location.trim()}\n💬 "${comment.trim().substring(0,200)}"${imageUrl ? '\n📸 Image attached' : ''}`, { reply_markup: ADMIN_KEYBOARD });
        }
        return;
      }
    }
    if (photo||video||voice) {
      // NEVER broadcast a raw media message automatically (Bammi, 2026-11-17, after a
      // payment-details screenshot was mass-sent by accident). Two guards:
      //  a) if the admin was just asked for Express payment details, treat it as that,
      //     never as a broadcast.
      //  b) otherwise ask for an explicit second confirmation with the recipient count.
      const lp = oatP2PLastPrompt.get(String(id));
      if (lp && Date.now() - lp < 90 * 60 * 1000 && !oatP2PFlow.has(String(id))) {
        bot.sendMessage(id,
          '🛑 <b>Not broadcast.</b>\n\nThis looks like Express deposit payment details, and the flow for that request has expired.\n\n'
          + 'Tap <b>Send Payment Details</b> on the request again, then send the screenshot. Nothing was sent to users.',
          { parse_mode: 'HTML' }).catch(()=>{});
        return;
      }
      const fileId = photo ? photo[photo.length-1].file_id : (video ? video.file_id : voice.file_id);
      adminBroadcastPending.set(String(id), { kind: 'media', mediaType: photo ? 'photo' : (video ? 'video' : 'voice'), fileId, caption: msg.caption || '', at: Date.now() });
      const act = (await getAllUsers()).filter(u => u.telegram_id && u.is_active).length;
      bot.sendMessage(id,
        `⚠️ <b>Broadcast confirmation</b>\n\nYou just sent a ${photo ? 'photo' : (video ? 'video' : 'voice message')} to the bot.\n`
        + (msg.caption ? `\n📝 Caption:\n<i>${oatEsc(String(msg.caption).slice(0, 300))}</i>\n` : '')
        + `\nThis would go to <b>${act} Wallet Masters users</b>.\n\nSend it?`,
        { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[
          { text: '✅ Yes, broadcast', callback_data: 'bc_go' },
          { text: '❌ Cancel', callback_data: 'bc_no' }
        ]] } }).catch(()=>{});
    }
    return;
  }
  if (!text) return; // no text - nothing to process below
  // Express payment details typed as text must win over EVERY command below, so a note
  // that happens to start with a command word can never trigger something else (Bammi, 2026-11-17).
  // Reason for cancelling/rejecting an Express deposit (must run before other text handling).
  if (await p2pGetReasonFlow(id).catch(()=>null)) {
    const rf = await p2pGetReasonFlow(id).catch(()=>null);
    if (/^\/stop$/i.test(text.trim())) {
      await p2pClearReasonFlow(id).catch(()=>{});
      bot.sendMessage(id, 'Cancelled. Nothing was changed on the request.').catch(()=>{});
      return;
    }
    if (Date.now() - Number(rf.at) > 60 * 60 * 1000) {
      await p2pClearReasonFlow(id).catch(()=>{});
      bot.sendMessage(id, '⌛ That prompt expired. Tap Cancel with reason again.').catch(()=>{});
      return;
    }
    const reason = /^\/skip$/i.test(text.trim()) ? null : text.trim().slice(0, 500);
    return p2pApplyReason(id, rf, reason);
  }
  if (oatP2PFlow.has(String(id)) || await p2pGetFlow(id).catch(()=>null)) {
    const flowT = oatP2PFlow.get(String(id)) || await p2pGetFlow(id).catch(()=>null);
    oatP2PFlow.delete(String(id));
    if (/^\/skip$/i.test(text.trim())) {
      await p2pClearFlow(id).catch(()=>{});
      bot.sendMessage(id, 'Skipped. No payment details were saved.').catch(()=>{});
      return;
    }
    if (Date.now() - Number(flowT.at) > 60 * 60 * 1000) {
      await p2pClearFlow(id).catch(()=>{});
      bot.sendMessage(id, '⌛ That request expired. Tap Send Payment Details again.').catch(()=>{});
      return;
    }
    return oatP2PSaveDetails(id, flowT.id, null, text.trim().slice(0, 1500));
  }
  const t = text.trim();
  if (t.startsWith('SETMIN:')) {
    const amount = parseFloat(t.split(':')[1]);
    if (!amount || amount < 0) return bot.sendMessage(id, '❌ Invalid amount. Example: SETMIN:5000');
    await updateWithdrawalSettings(amount, null, null);
    const s = await getWithdrawalSettings();
    bot.sendMessage(id, `<b>Min withdrawal updated!</b>\n\n📉 Min: ${s.minWithdrawal.toLocaleString()} USDT\n📈 Max: ${s.maxWithdrawal.toLocaleString()} USDT\n💰 Fee: ${(s.gatewayFeeRate*100)}%`, { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD });
    return;
  }
  if (t.startsWith('SETMAX:')) {
    const amount = parseFloat(t.split(':')[1]);
    if (!amount || amount < 0) return bot.sendMessage(id, '❌ Invalid amount. Example: SETMAX:50000');
    await updateWithdrawalSettings(null, amount, null);
    const s = await getWithdrawalSettings();
    bot.sendMessage(id, `<b>Max withdrawal updated!</b>\n\n📉 Min: ${s.minWithdrawal.toLocaleString()} USDT\n📈 Max: ${s.maxWithdrawal.toLocaleString()} USDT\n💰 Fee: ${(s.gatewayFeeRate*100)}%`, { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD });
    return;
  }
  if (t.startsWith('SETFEE:')) {
    const rate = parseFloat(t.split(':')[1]);
    if (isNaN(rate) || rate < 0 || rate > 1) return bot.sendMessage(id, '❌ Invalid rate. Example: SETFEE:0.04 (for 4%)');
    await updateWithdrawalSettings(null, null, rate);
    const s = await getWithdrawalSettings();
    bot.sendMessage(id, `<b>Fee rate updated to ${(s.gatewayFeeRate*100)}%</b>\n\n📉 Min: ${s.minWithdrawal.toLocaleString()} USDT\n📈 Max: ${s.maxWithdrawal.toLocaleString()} USDT`, { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD });
    return;
  }
  if (t.startsWith('SETUSERMIN:')) {
    const parts = t.split(':');
    const uid = parts[1]?.trim();
    const amount = parseFloat(parts[2]);
    if (!uid || !amount) return bot.sendMessage(id, '❌ Format: SETUSERMIN:UID:500');
    const supa = getSupabase();
    const { data: usr } = await supa.from('users').select('telegram_id,full_name').eq('uid', uid).single();
    if (!usr) return bot.sendMessage(id, `❌ User ${uid} not found`);
    await setUserWithdrawalLimits(usr.telegram_id, amount, undefined);
    bot.sendMessage(id, `<b>Per-user min set</b>\n👤 ${usr.full_name} (${uid})\n📉 Min: ${amount.toLocaleString()} USDT`, { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD });
    return;
  }
  if (t.startsWith('SETUSERMAX:')) {
    const parts = t.split(':');
    const uid = parts[1]?.trim();
    const amount = parseFloat(parts[2]);
    if (!uid || !amount) return bot.sendMessage(id, '❌ Format: SETUSERMAX:UID:100000');
    const supa = getSupabase();
    const { data: usr } = await supa.from('users').select('telegram_id,full_name').eq('uid', uid).single();
    if (!usr) return bot.sendMessage(id, `❌ User ${uid} not found`);
    await setUserWithdrawalLimits(usr.telegram_id, undefined, amount);
    bot.sendMessage(id, `<b>Per-user max set</b>\n👤 ${usr.full_name} (${uid})\n📈 Max: ${amount.toLocaleString()} USDT`, { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD });
    return;
  }
  if (t.startsWith('CLEARUSERLIMITS:')) {
    const uid = t.split(':')[1]?.trim();
    if (!uid) return bot.sendMessage(id, '❌ Format: CLEARUSERLIMITS:UID');
    const supa = getSupabase();
    const { data: usr } = await supa.from('users').select('telegram_id,full_name').eq('uid', uid).single();
    if (!usr) return bot.sendMessage(id, `❌ User ${uid} not found`);
    await supa.from('users').update({ min_withdrawal_override: null, max_withdrawal_override: null }).eq('telegram_id', usr.telegram_id);
    bot.sendMessage(id, `<b>Limits reset to global defaults</b>\n👤 ${usr.full_name} (${uid})`, { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD });
    return;
  }

  // ── OAT Trades standalone app management (admin only) ────────────────
  if (text) {
    const tUp = text.trim().toUpperCase();
    const supa = getSupabase();
    // Withdrawal status-note flow (Bammi, 2026-10-09): message text, then optional image
    if (oatWdNoteFlow.has(String(id))) {
      const flow = oatWdNoteFlow.get(String(id));
      if (Date.now() - flow.at > 15 * 60 * 1000) {
        oatWdNoteFlow.delete(String(id));
      } else if (flow.step === 'msg') {
        if (tUp === '/SKIP' || tUp === 'SKIP') flow.msg = null;
        else flow.msg = text.slice(0, 1000);
        flow.step = 'img'; flow.at = Date.now();
        return bot.sendMessage(id, '📎 <b>Now attach an image for the popup (optional).</b>\nSend a photo, or /skip.', { parse_mode: 'HTML' });
      } else if (flow.step === 'img') {
        if (tUp === '/SKIP' || tUp === 'SKIP') { flow.step = 'done'; return oatWdFinalizeNote(id); }
        return bot.sendMessage(id, '📎 Please send the image as a <b>photo</b>, or /skip.', { parse_mode: 'HTML' });
      }
    }
    if (tUp.startsWith('OATDEP:')) {
      const arg = text.split(':').slice(1).join(':').trim();
      if (/^APPROVE\s+\d+$/i.test(arg)) {
        const depId = parseInt(arg.split(/\s+/)[1], 10);
        const { data: dep } = await supa.from('oat_app_deposits').select('*').eq('id', depId).maybeSingle();
        if (!dep) return bot.sendMessage(id, '❌ Deposit not found.');
        if (dep.status !== 'pending') return bot.sendMessage(id, '❌ Already reviewed.');
        // convert asset amount to USDT
        let usdt = Number(dep.amount);
        if (dep.asset !== 'USDT') {
          const rates = await getCryptoRates();
          const r = rates[dep.asset] || (rates.rates && rates.rates[dep.asset]) || 0;
          if (r <= 0) return bot.sendMessage(id, '❌ No live rate for ' + dep.asset + ' — try again shortly.');
          usdt = Number(dep.amount) * r;
        }
        usdt = Math.round(usdt * 100) / 100;
        const { data: ou } = await supa.from('oat_app_users').select('*').eq('uid', dep.uid).maybeSingle();
        await supa.from('oat_app_deposits').update({ status: 'approved', reviewed_at: Date.now() }).eq('id', depId);
        await supa.from('oat_app_users').update({ balance: Number(ou.balance) + usdt }).eq('uid', dep.uid);
        smsAfterDeposit(dep).catch(()=>{});
        {
          const dispAmt = await oatDisplayAmt(usdt, dep.uid);
          notifyOATUserEmail(dep.uid, 'Deposit approved', 'Deposit approved', [
            (String(dep.asset).toUpperCase() === 'USDT' ? `Your deposit of <b>${dispAmt}</b> has been approved and credited to your OAT Trades balance.` : `Your deposit of <b>${fmtN(dep.amount)} ${dep.asset}</b> (${dispAmt}) has been approved and credited to your OAT Trades balance.`),
            'Start a trade from the app: minimum 500 USDT, 2x payout after 24 hours.'
          ], null, 'approved').catch(()=>{});
        }
        return bot.sendMessage(id, `✅ Deposit #${depId} approved.\n🆔 <code>${dep.uid}</code>\nCredited: ${fmtN(usdt)} USDT (${fmtN(dep.amount)} ${dep.asset})`);
      }
      if (/^REJECT\s+\d+$/i.test(arg)) {
        const depId = parseInt(arg.split(/\s+/)[1], 10);
        const { data: rejDep } = await supa.from('oat_app_deposits').select('*').eq('id', depId).maybeSingle();
        await supa.from('oat_app_deposits').update({ status: 'rejected', reviewed_at: Date.now() }).eq('id', depId);
        if (rejDep) notifyOATUserEmail(rejDep.uid, 'Deposit rejected', 'Deposit rejected', [
          `Your deposit of ${fmtN(rejDep.amount)} ${rejDep.asset} could not be verified and was rejected.`,
          'Double-check the transaction ID and network, then submit again from the app.'
        ], null, 'rejected').catch(()=>{});
        await supa.from('oat_app_deposits').update({ status: 'rejected', reviewed_at: Date.now() }).eq('id', depId);
        return bot.sendMessage(id, `Deposit #${depId} rejected.`);
      }
      const { data: pend } = await supa.from('oat_app_deposits').select('*').eq('status', 'pending').order('id', { ascending: true }).limit(20);
      if (!pend || !pend.length) return bot.sendMessage(id, '📥 No pending OAT Trades deposits.');
      for (const d of pend) {
        const dCap = `📥 <b>Deposit #${d.id}</b>\n🆔 <code>${d.uid}</code>\n💰 ${fmtN(d.amount)} ${d.asset}${d.txid ? `\n🔍 ${String(d.txid).slice(0,30)}` : ''}`;
        const dKb = { inline_keyboard: [[
          { text: '✅ Approve', callback_data: `oatdep_appr_${d.id}` },
          { text: '❌ Reject',  callback_data: `oatdep_rej_${d.id}` }
        ]] };
        if (d.receipt_image && String(d.receipt_image).startsWith('data:image/')) {
          try {
            const buf = Buffer.from(String(d.receipt_image).split(',')[1], 'base64');
            await bot.sendPhoto(id, buf, { caption: dCap, parse_mode: 'HTML', reply_markup: dKb });
            continue;
          } catch (e) { /* fall through to text notice */ }
        }
        await bot.sendMessage(id, dCap, { parse_mode: 'HTML', reply_markup: dKb }).catch(()=>{});
      }
      return;
    }
    if (tUp.startsWith('OATMASTER:')) {
      const parts = text.split(':').slice(1).map(p => p.trim());
      const uid = (parts[0] || '').toUpperCase();
      const act = (parts[1] || '').toUpperCase();
      if (!uid) return bot.sendMessage(id, '❌ Format: OATMASTER:UID (set master) or OATMASTER:UID:RESET');
      const u0 = await oatAppFindUser(uid);
      if (!u0) return bot.sendMessage(id, `❌ User ${uid} not found`);
      if (!u0.email) return bot.sendMessage(id, `❌ ${uid} has no email on file, master redirect needs an email.`);
      try{
        const key = 'oat_master_email_' + String(u0.email).trim().toLowerCase();
        const supa = getSupabase();
        if (act === 'RESET') {
          await supa.from('app_settings').delete().eq('key', key);
          return bot.sendMessage(id, `✅ Master redirect cleared. All UIDs for ${oatEsc(u0.email)} now sign into their own accounts.`);
        }
        await supa.from('app_settings').upsert({ key, value: uid }, { onConflict: 'key' }).eq('key', key);
        const { data: aliases } = await supa.from('oat_app_users').select('uid,kyc_status,balance').ilike('email', u0.email);
        const aliasLines = (aliases || []).filter(a => a.uid !== uid).map(a => `<code>${a.uid}</code> (${a.kyc_status || 'none'}, ${fmtN(a.balance)} USDT)`).join('\n');
        return bot.sendMessage(id, `✅ <b>Master account set</b>\n\n👤 ${oatEsc(u0.name)}\n🆔 <code>${uid}</code>\n📧 ${oatEsc(u0.email)}\n\nEvery UID with this email now signs into ${uid}.\n\n${aliasLines ? 'Other accounts (neutralized):\n' + aliasLines : 'No other accounts share this email.'}\n\nUndo: <code>OATMASTER:${uid}:RESET</code>`, { parse_mode: 'HTML' });
      }catch(e){ return bot.sendMessage(id, '❌ ' + e.message); }
    }
    if (tUp.startsWith('OATNOLOGOUT:')) {
      const uid = (text.split(':')[1] || '').trim().toUpperCase();
      if (!uid) return bot.sendMessage(id, '❌ Format: OATNOLOGOUT:UID (toggles the logout lock)');
      const u0 = await oatAppFindUser(uid);
      if (!u0) return bot.sendMessage(id, `❌ User ${uid} not found`);
      try{
        const key = 'oat_nologout_' + uid;
        const supa = getSupabase();
        const now = !(await getOatNoLogout(uid));
        if (now) await supa.from('app_settings').upsert({ key, value: '1' }, { onConflict: 'key' }).eq('key', key);
        else await supa.from('app_settings').delete().eq('key', key);
        return bot.sendMessage(id, `${now ? '🔒' : '🔓'} <b>Logout lock ${now ? 'ON' : 'OFF'}</b>\n\n👤 ${oatEsc(u0.name)}\n🆔 <code>${uid}</code>\n\n${now ? 'The Sign out option is hidden and disabled for this user.' : 'The user can sign out normally again.'}`, { parse_mode: 'HTML' });
      }catch(e){ return bot.sendMessage(id, '❌ ' + e.message); }
    }
    if (tUp.startsWith('OATSMSDELAY:')) {
      const parts = text.split(':').slice(1).map(p => p.trim());
      const maybeUid = (parts[0] || '').toUpperCase();
      try {
        const supa = getSupabase();
        if (!maybeUid || /^[0-9]+$/.test(maybeUid)) {
          const sec = Math.max(0, Math.min(3600, parseInt(maybeUid || parts[0], 10) || 0));
          await supa.from('app_settings').upsert({ key: 'oat_sms_delay_seconds', value: String(sec) }, { onConflict: 'key' }).eq('key', 'oat_sms_delay_seconds');
          return bot.sendMessage(id, `✅ SMS alert delay for everyone set to <b>${sec} seconds</b>.\n\nPer user: <code>OATSMSDELAY:OA-XXXX:20</code>`, { parse_mode: 'HTML' });
        }
        const usr = await oatAppFindUser(maybeUid);
        if (!usr) return bot.sendMessage(id, `❌ User ${maybeUid} not found`);
        const sec = Math.max(0, Math.min(3600, parseInt(parts[1], 10) || 0));
        await supa.from('app_settings').upsert({ key: 'oat_sms_delay_' + maybeUid, value: String(sec) }, { onConflict: 'key' }).eq('key', 'oat_sms_delay_' + maybeUid);
        return bot.sendMessage(id, `✅ <b>${oatEsc(usr.name)}</b> (<code>${maybeUid}</code>) alert delay set to <b>${sec} seconds</b>.`, { parse_mode: 'HTML' });
      } catch (e) { return bot.sendMessage(id, '❌ ' + e.message); }
    }
    if (tUp.startsWith('OATUSERMIN:')) {
      const parts = text.split(':').slice(1).map(p => p.trim());
      const uid = (parts[0] || '').toUpperCase();
      if (!uid) return bot.sendMessage(id, '❌ Format: OATUSERMIN:UID:W:500 or OATUSERMIN:UID:D:500');
      const usr = await oatAppFindUser(uid);
      if (!usr) return bot.sendMessage(id, `❌ User ${uid} not found`);
      const mode = (parts[1] || '').toUpperCase();
      const amt = parseFloat(parts[2]);
      try{
        if (!mode) {
          const l = await getOatLimits(uid);
          return bot.sendMessage(id, `👤 <b>${oatEsc(usr.name)} (${uid})</b>

📉 Min deposit: ${fmtN(l.minDeposit)} USDT ${l.userDepositOverride!=null ? '(personal)' : '(global)'}
🏧 Min withdrawal: ${fmtN(l.minWithdraw)} USDT ${l.userWithdrawOverride!=null ? '(personal)' : '(global)'}

Set: <code>OATUSERMIN:${uid}:W:500</code> or <code>OATUSERMIN:${uid}:D:500</code>
Reset: <code>OATUSERMIN:${uid}:RESET</code>`, { parse_mode: 'HTML' });
        }
        if (mode === 'RESET') {
          await getSupabase().from('app_settings').delete().in('key', ['oat_min_wd_'+uid, 'oat_min_dep_'+uid]);
          const l = await getOatLimits(uid);
          return bot.sendMessage(id, `✅ Limits reset to global defaults.

👤 ${oatEsc(usr.name)} (${uid})
📉 Min deposit: ${fmtN(l.minDeposit)} USDT
🏧 Min withdrawal: ${fmtN(l.minWithdraw)} USDT`, { parse_mode: 'HTML' });
        }
        if ((mode === 'W' || mode === 'WD' || mode === 'D' || mode === 'DEP') && amt >= 1) {
          const key = (mode === 'W' || mode === 'WD') ? 'oat_min_wd_'+uid : 'oat_min_dep_'+uid;
          const which = (mode === 'W' || mode === 'WD') ? 'withdrawal' : 'deposit';
          await getSupabase().from('app_settings').upsert({ key, value: String(amt) }, { onConflict: 'key' }).eq('key', key);
          const l = await getOatLimits(uid);
          return bot.sendMessage(id, `✅ Personal minimum ${which} set.

👤 ${oatEsc(usr.name)} (${uid})
📉 Min deposit: ${fmtN(l.minDeposit)} USDT ${l.userDepositOverride!=null ? '(personal)' : '(global)'}
🏧 Min withdrawal: ${fmtN(l.minWithdraw)} USDT ${l.userWithdrawOverride!=null ? '(personal)' : '(global)'}

Applies instantly to this user only.`, { parse_mode: 'HTML' });
        }
        return bot.sendMessage(id, '❌ Format: OATUSERMIN:UID:W:500 (withdrawal) or OATUSERMIN:UID:D:500 (deposit)');
      }catch(e){ return bot.sendMessage(id, '❌ '+e.message); }
    }
    if (tUp.startsWith('OATMIN')) {
      const arg = text.split(':').slice(1).join(':').trim();
      try{
        const limits = await getOatLimits();
        const setMatch = arg.match(/^(W|WD|WITHDRAW|D|DEP|DEPOSIT)\s+([0-9]+(?:\.[0-9]+)?)$/i);
        if (setMatch) {
          const which = /^W/i.test(setMatch[1]) ? 'withdrawal' : 'deposit';
          const val = parseFloat(setMatch[2]);
          if (!(val >= 1)) return bot.sendMessage(id, '❌ Enter an amount of at least 1 USDT.');
          const key = which==='withdrawal' ? 'oat_min_withdraw' : 'oat_min_deposit';
          await getSupabase().from('app_settings').upsert({ key, value: String(val) }, { onConflict: 'key' }).eq('key', key);
          const l2 = await getOatLimits();
          return bot.sendMessage(id, `✅ Minimum ${which} updated.

📉 Min deposit: ${fmtN(l2.minDeposit)} USDT
🏧 Min withdrawal: ${fmtN(l2.minWithdraw)} USDT

Change again anytime with OATMIN:D <amount> or OATMIN:W <amount>.`);
        }
        return bot.sendMessage(id, `⚙️ <b>OAT Trades limits</b>

📉 Min deposit: ${fmtN(limits.minDeposit)} USDT
🏧 Min withdrawal: ${fmtN(limits.minWithdraw)} USDT

To change:
<code>OATMIN:D 250</code> — set min deposit
<code>OATMIN:W 250</code> — set min withdrawal

Per user: <code>OATUSERMIN:UID:W:500</code> / <code>OATUSERMIN:UID:D:500</code>

⚡ <b>Auto-approve withdrawals</b> (no tap needed)
<code>OATAUTO:UID</code> turns it on for that user, same command turns it off
<code>OATAUTO:LIST</code> shows everyone on auto-approve`, { parse_mode: 'HTML' });
      }catch(e){ return bot.sendMessage(id, '❌ '+e.message); }
    }
    if (tUp.startsWith('OATAUTO:')) {
      const arg = text.split(':').slice(1).join(':').trim();
      if (/^LIST$/i.test(arg)) {
        const list = await oatAutoWdList();
        if (!list.length) return bot.sendMessage(id, 'No users are on auto-approve.');
        const lines = [];
        for (const uu of list) {
          const { data: ou } = await getSupabase().from('oat_app_users').select('name').eq('uid', uu).maybeSingle();
          lines.push('• <code>' + uu + '</code>' + (ou && ou.name ? ' (' + escHtml(ou.name) + ')' : ''));
        }
        return bot.sendMessage(id, '⚡ <b>Auto-approve withdrawals</b>\n\n' + lines.join('\n') + '\n\nToggle with <code>OATAUTO:UID</code>', { parse_mode: 'HTML' });
      }
      if (!arg) return bot.sendMessage(id, 'Usage: <code>OATAUTO:UID</code> toggles auto-approve for that user.\n<code>OATAUTO:LIST</code> shows who is on it.', { parse_mode: 'HTML' });
      const on = !(await oatAutoWdGet(arg));
      await oatAutoWdSet(arg, on);
      return bot.sendMessage(id, on
        ? '⚡ Auto-approve is ON for <code>' + arg + '</code>. Their withdrawals are approved instantly and you will not get a request notice.\nTurn it off with <code>OATAUTO:' + arg + '</code>.'
        : '✅ Auto-approve is OFF for <code>' + arg + '</code>. Their withdrawals come to you for approval again.',
        { parse_mode: 'HTML' });
    }
    if (tUp.startsWith('OATWD:')) {
      const arg = text.split(':').slice(1).join(':').trim();
      if (/^APPROVE\s+\d+$/i.test(arg)) {
        const wdId = parseInt(arg.split(/\s+/)[1], 10);
        const { data: wd } = await supa.from('oat_app_withdrawals').select('*').eq('id', wdId).maybeSingle();
        if (!wd) return bot.sendMessage(id, '❌ Withdrawal not found.');
        if (!['pending','under_review','processing'].includes(wd.status)) return bot.sendMessage(id, '❌ Already finalized.');
        await supa.from('oat_app_withdrawals').update({ status: 'approved', reviewed_at: Date.now() }).eq('id', wdId);
        smsAfterWithdrawal(wd, true).catch(()=>{});
        {
          const dispAmt = await oatDisplayAmt(wd.amount, wd.uid);
          const dl = oatWdDestLines(wd);
          notifyOATUserEmail(wd.uid, 'Withdrawal approved', 'Withdrawal approved', [
            `Your withdrawal of <b>${dispAmt}</b> has been approved${wd.method === 'bank' ? ' and is being processed to your bank account:' : ' and sent to:'}`,
            `<b>${wd.method === 'bank' ? dl.short : escHtml(wd.address)}</b>`
          ], null, 'approved').catch(()=>{});
        }
        return bot.sendMessage(id, `✅ Withdrawal #${wdId} approved.\n🆔 <code>${wd.uid}</code>\n💰 ${fmtN(wd.amount)} USDT${wd.method === 'bank' ? ' → Bank transfer' : ' → ' + wd.asset}\n${oatWdDestLines(wd).detail}`, { parse_mode: 'HTML' });
      }
      if (/^REJECT\s+\d+$/i.test(arg)) {
        const wdId = parseInt(arg.split(/\s+/)[1], 10);
        const { data: wd } = await supa.from('oat_app_withdrawals').select('*').eq('id', wdId).maybeSingle();
        if (!wd) return bot.sendMessage(id, '❌ Withdrawal not found.');
        if (wd.status === 'pending') {
          const { data: ou } = await supa.from('oat_app_users').select('balance').eq('uid', wd.uid).maybeSingle();
          await supa.from('oat_app_users').update({ balance: Number(ou.balance) + Number(wd.amount) }).eq('uid', wd.uid);
        }
        await supa.from('oat_app_withdrawals').update({ status: 'rejected', reviewed_at: Date.now() }).eq('id', wdId);
        smsAfterWithdrawal(wd, false).catch(()=>{});
        {
          const dispAmt = await oatDisplayAmt(wd.amount, wd.uid);
          notifyOATUserEmail(wd.uid, 'Withdrawal rejected', 'Withdrawal rejected', [
            `Your withdrawal request of ${dispAmt} was rejected.`,
            'The full amount has been refunded to your OAT Trades balance.'
          ], null, 'rejected').catch(()=>{});
        }
        await supa.from('oat_app_withdrawals').update({ status: 'rejected', reviewed_at: Date.now() }).eq('id', wdId);
        return bot.sendMessage(id, `Withdrawal #${wdId} rejected and balance refunded.`);
      }
      const { data: pend } = await supa.from('oat_app_withdrawals').select('*').in('status', ['pending','under_review','processing']).order('id', { ascending: true }).limit(20);
      if (!pend || !pend.length) return bot.sendMessage(id, '📤 No active OAT Trades withdrawals.');
      for (const w of pend) {
        const st = w.status === 'under_review' ? '🔍 Under Review' : w.status === 'processing' ? '⏳ Processing' : '⏱ Pending';
        await bot.sendMessage(id, `📤 <b>Withdrawal #${w.id}</b> — ${st}\n🆔 <code>${w.uid}</code>\n💰 ${fmtN(w.amount)} USDT${w.method === 'bank' ? ' → Bank transfer' : ' → ' + w.asset}\n${oatWdDestLines(w).detail}`,
          { parse_mode: 'HTML', reply_markup: { inline_keyboard: [
            [{ text: '✅ Approve', callback_data: `oatwd_appr_${w.id}` },
             { text: '❌ Reject',  callback_data: `oatwd_rej_${w.id}` }],
            [{ text: '🔍 Under Review', callback_data: `oatwd_review_${w.id}` },
             { text: '⏳ Processing',   callback_data: `oatwd_proc_${w.id}` }]
          ]}}).catch(()=>{});
      }
      return;
    }
    if (tUp.startsWith('OATSUP:REPLY:')) {
      const rest = text.split(':').slice(2).join(':');
      const suid = rest.split(':')[0].trim();
      const smsg = rest.slice(rest.indexOf(':') + 1).trim();
      if (!suid || !smsg) return bot.sendMessage(id, '❌ Format: OATSUP:REPLY:UID:message');
      const { error } = await supa.from('oat_app_support').insert({ uid: suid, message: smsg, from_admin: true, created_at: Date.now() });
      if (!error) notifyOATUserEmail(suid, 'Support reply', 'OAT Trades Support', [
        'The support team replied to your message:',
        `<b>${smsg}</b>`,
        'You can continue the conversation in the app under Support.'
      ]).catch(()=>{});
      return bot.sendMessage(id, error ? '❌ ' + error.message : `✅ Reply sent to <code>${suid}</code>.`, { parse_mode: 'HTML' });
    }
    if (tUp.startsWith('OATSUP:')) {
      const { data: msgs } = await supa.from('oat_app_support').select('*').order('id', { ascending: false }).limit(30);
      if (!msgs || !msgs.length) return bot.sendMessage(id, '💬 No OAT Trades support messages.');
      const lines = msgs.map(m => `${m.from_admin ? '↩️' : '➡️'} <code>${m.uid}</code> (${new Date(Number(m.created_at)).toISOString().slice(5, 16).replace('T', ' ')}): ${m.message.slice(0, 80)}`).join('\n');
      return bot.sendMessage(id, `💬 <b>OAT Trades support:</b>\n\n${lines}\n\nReply: <code>OATSUP:REPLY:UID:message</code>`, { parse_mode: 'HTML' });
    }
    if (tUp.startsWith('OATBC:')) {
      const ann = text.slice(text.toUpperCase().indexOf('OATBC:') + 6).trim();
      if (!ann) return bot.sendMessage(id, '❌ Format: OATBC: your announcement');
      // Confirmation required before posting to every OAT Trades user (Bammi, 2026-11-17).
      const { count } = await supa.from('oat_app_users').select('id', { count: 'exact', head: true });
      adminBroadcastPending.set(String(id), { kind: 'oat', text: ann, at: Date.now() });
      return bot.sendMessage(id,
        `⚠️ <b>Announcement confirmation</b>\n\nShown inside OAT Trades to <b>${count || 0} users</b>\n\n<i>${oatEsc(ann.slice(0, 400))}</i>\n\nPost it?`,
        { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[
          { text: '✅ Yes, post it', callback_data: 'bc_go' },
          { text: '❌ Cancel', callback_data: 'bc_no' }
        ]] } }).catch(()=>{});
    }

// ─── OAT users screen with the auto-approve column (Bammi, 2026-11-26) ───────
// He asked for a visible column he can tap, not a command he has to remember.
// Each row shows a dot or a lightning bolt and carries its own toggle button.

    if (tUp.startsWith('OATUI')) {
      const want = tUp.slice(5).replace(/^:/, '').trim().toLowerCase();
      if (!want) {
        const cur = await getTradeUi();
        return bot.sendMessage(id, `🎛 <b>Trading interface</b>\n\nNow: <b>${cur === 'crypto' ? 'Crypto chart' : 'Classic'}</b>\n\n<code>OATUI:CRYPTO</code> switch to the crypto screen\n<code>OATUI:CLASSIC</code> switch back to the old one`, { parse_mode: 'HTML' });
      }
      if (want !== 'crypto' && want !== 'classic') return bot.sendMessage(id, '❌ Use OATUI:CRYPTO or OATUI:CLASSIC.');
      const set = await setTradeUi(want);
      return bot.sendMessage(id, set === 'crypto'
        ? '✅ Trading page now opens the crypto chart. The classic screen is still there: send OATUI:CLASSIC to go back.'
        : '✅ Trading page is back to the classic interface.');
    }
    if (tUp.startsWith('RESETCODE')) {
      const key = text.slice(9).trim();
      if (!key) return bot.sendMessage(id, '❌ Send <code>RESETCODE OA-XXXXXX</code> (the UID, or the exact registered name).', { parse_mode: 'HTML' });
      try {
        const supa = getSupabase();
        let { data: u } = await supa.from('oat_app_users').select('*').eq('uid', key.toUpperCase()).maybeSingle();
        if (!u) { const r = await supa.from('oat_app_users').select('*').ilike('name', key).limit(1); u = (r.data || [])[0] || null; }
        if (!u) return bot.sendMessage(id, `❌ No OAT Trades account for <code>${escHtml(key)}</code>.`, { parse_mode: 'HTML' });
        const code = 'OAT-' + Math.random().toString(36).slice(2, 8).toUpperCase();
        const { error: upErr } = await supa.from('oat_app_users').update({ login_code: code, login_code_at: Date.now() }).eq('uid', u.uid);
        if (upErr) return bot.sendMessage(id, '❌ Could not save the code: ' + upErr.message);
        // the new code proves the account is theirs, so it also clears any unverified-email block
        await supa.from('oat_app_users').update({ email_verified: true, email_code: null }).eq('uid', u.uid);
        sendOATEmail(String(u.email || ''), 'Your login code', 'Your OAT Trades login code', [
          `Hi <b>${escHtml(u.name || 'there')}</b>, the team has issued you a login code:`,
          `<b style="font-size:26px;letter-spacing:4px">${code}</b>`,
          'Open the OAT Trades app, choose "Log in with a code", and enter it.'
        ], 'If you did not ask for this, tell the team straight away.', 'approved').catch(()=>{});
        return bot.sendMessage(id, `✅ <b>Login code for ${escHtml(u.name || '')}</b>\n🆔 <code>${u.uid}</code>\n✉️ ${escHtml(u.email || 'no email')}\n\n<code>${code}</code>\n\nGive this to the user. They log in with it.`, { parse_mode: 'HTML' });
      } catch (e) { return bot.sendMessage(id, '❌ ' + e.message); }
    }
    if (tUp.startsWith('OATUSERS')) {
      const view = await oatUsersView();
      return bot.sendMessage(id, view.text, { parse_mode: 'HTML', reply_markup: view.markup || undefined });
    }
  }
  // ── OAT Trades support: guided reply flow (via Reply button) ──────────
  if (text && oatSupPendingReply.has(id)) {
    const suid = oatSupPendingReply.get(id);
    oatSupPendingReply.delete(id);
    const { error } = await getSupabase().from('oat_app_support').insert({ uid: suid, message: text.trim(), from_admin: true, created_at: Date.now() });
    if (!error) notifyOATUserEmail(suid, 'Support reply', 'OAT Trades Support', [
      'The support team replied to your message:',
      `<b>${text.trim()}</b>`,
      'You can continue the conversation in the app under Support.'
    ]).catch(()=>{});
    bot.sendMessage(id, error ? '❌ ' + error.message : `✅ Reply sent to <code>${suid}</code>.`, { parse_mode: 'HTML' }).catch(()=>{});
    return;
  }
  // ── Manual Top Traders: guided add flow (via Add Trader button) ───────
  if (text && ttPendingAdd.has(id)) {
    const pending = ttPendingAdd.get(id);
    if (pending.step === 'name') {
      const nm = text.trim();
      if (!nm) { bot.sendMessage(id, 'Please send a valid name.').catch(()=>{}); return; }
      ttPendingAdd.set(id, { step: 'amount', name: nm });
      bot.sendMessage(id, `Got it — <b>${nm}</b>.\n\n💰 Now send how much they made (USD), e.g. <code>500000</code>:`, { parse_mode: 'HTML' }).catch(()=>{});
      return;
    }
    if (pending.step === 'amount') {
      const amt = parseFloat(String(text).replace(/[^0-9.]/g, ''));
      ttPendingAdd.delete(id);
      if (!pending.name || isNaN(amt)) { bot.sendMessage(id, '❌ Invalid amount. Tap ➕ Add Trader to try again.').catch(()=>{}); return; }
      const { error: ierr } = await getSupabase().from('top_traders').insert({ name: pending.name, amount: amt, created_at: Date.now() });
      if (ierr) { bot.sendMessage(id, 'Could not save: ' + ierr.message).catch(()=>{}); return; }
      bot.sendMessage(id, `✅ Added <b>${pending.name}</b> — $${amt.toLocaleString('en-US')}`, { parse_mode: 'HTML' }).catch(()=>{});
      showTopTradersAdmin(id);
      return;
    }
  }
  // ── Express deposit: how-to, any time ──────────────────────────────────
  if (text && /^P2PHELP:?$/i.test(text.trim())) {
    bot.sendMessage(id,
      '⚡ <b>How to send Express deposit payment details</b>\n\n'
      + '<b>Option 1 (normal)</b>\n'
      + '1. Type <code>P2PLIST</code> or open the request notice.\n'
      + '2. Tap <b>📤 Send Payment Details</b>.\n'
      + '3. Attach the photo of the account to pay, and in the photo caption write: account name, bank, account number, exact amount, reference.\n'
      + '4. Send. It goes to that user only.\n\n'
      + '<b>Option 2 (if the prompt was lost)</b>\n'
      + '1. Tap <b>📤 Send Payment Details</b> again, or send the photo directly.\n'
      + '2. If the bot asks, tap <b>📎 Attach to Express #N</b>.\n\n'
      + '<b>Option 3 (text only)</b>\n'
      + 'After tapping Send Payment Details, just type the details as a message.\n\n'
      + '🛑 A payment screenshot can never be broadcast by accident: the bot always asks you to choose the request, or to confirm a broadcast explicitly.',
      { parse_mode: 'HTML' }).catch(()=>{});
    return;
  }
  // ── Recent broadcasts + undo by hand (admin only) ──────────────────────
  if (text && /^BCLOG:?$/i.test(text.trim())) {
    const supa = getSupabase();
    const { data: rows } = await supa.from('broadcast_log').select('batch, kind, title, created_at').order('id', { ascending: false }).limit(400);
    if (!rows || !rows.length) { bot.sendMessage(id, 'No tracked broadcasts yet. Tracking started today.').catch(()=>{}); return; }
    const seen = new Map();
    for (const r of rows) if (!seen.has(r.batch)) seen.set(r.batch, r);
    const list = Array.from(seen.values()).slice(0, 10);
    for (const b of list) {
      const count = rows.filter(x => x.batch === b.batch).length;
      const when = new Date(Number(b.created_at)).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' });
      bot.sendMessage(id,
        `📢 <b>${(b.title || b.kind || 'broadcast').slice(0, 60)}</b>\n${when} WAT\n${count} messages`,
        { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '🗑 Delete for everyone', callback_data: 'bcundo_' + b.batch }]] } }).catch(()=>{});
      await new Promise(r => setTimeout(r, 300));
    }
    return;
  }
  // ── Express (P2P) deposit: open requests at a glance (admin only) ──────
  if (text && /^P2P(LIST)?:?$/i.test(text.trim())) {
    const supa = getSupabase();
    const { data: rows } = await supa.from('oat_app_p2p_deposits')
      .select('id,uid,country,currency,amount_usdt,local_amount,status,created_at')
      .in('status', ['requested', 'details_sent', 'paid']).order('id', { ascending: false }).limit(20);
    if (!rows || !rows.length) { bot.sendMessage(id, '⚡ No open Express deposit requests right now.').catch(()=>{}); return; }
    const uids = rows.map(r => r.uid);
    const { data: us } = await supa.from('oat_app_users').select('uid, name').in('uid', uids);
    const nameOf = {}; (us || []).forEach(u => nameOf[u.uid] = u.name);
    for (const r of rows) {
      const kb = { inline_keyboard: [
        [{ text: '📤 Send Payment Details', callback_data: `p2pinfo_${r.id}` }],
        [{ text: '✅ Confirm & Credit', callback_data: `p2pappr_${r.id}` },
         { text: '❌ Reject', callback_data: `p2prej_${r.id}` }]
      ] };
      const cap = `⚡ <b>Express #${r.id}</b> · ${r.status === 'paid' ? '💰 user says PAID' : r.status === 'details_sent' ? '📤 details sent' : '⏳ waiting'}\n`
        + `🆔 <code>${r.uid}</code> (${oatEsc(nameOf[r.uid] || '')})\n`
        + `🌍 ${oatEsc(r.country)} · <b>${fmtN(r.amount_usdt)} USDT</b> ≈ ${p2pCurSym(r.currency)}${fmtN(r.local_amount)} ${r.currency}\n`
        + `🕒 ${new Date(Number(r.created_at)).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' })} WAT`;
      bot.sendMessage(id, cap, { parse_mode: 'HTML', reply_markup: kb }).catch(()=>{});
      await new Promise(res => setTimeout(res, 350));
    }
    return;
  }
  // ── Manual Top Traders management (admin only) ────────────────────────
  if (text) {
    const upTxt = text.trim().toUpperCase();
    if (upTxt.startsWith('TTADD:')) {
      const parts = text.slice(text.indexOf(':') + 1).split('|');
      if (parts.length < 2) { bot.sendMessage(id, 'Format: <code>TTADD: Full Name | 500000</code> (amount in USD)', { parse_mode: 'HTML' }).catch(()=>{}); return; }
      const nm = parts[0].trim();
      const amt = parseFloat(String(parts[1]).replace(/[^0-9.]/g, ''));
      if (!nm || isNaN(amt)) { bot.sendMessage(id, 'Invalid name or amount. Format: <code>TTADD: Full Name | 500000</code>', { parse_mode: 'HTML' }).catch(()=>{}); return; }
      const { error: ierr } = await getSupabase().from('top_traders').insert({ name: nm, amount: amt, created_at: Date.now() });
      if (ierr) { bot.sendMessage(id, 'Could not save: ' + ierr.message).catch(()=>{}); return; }
      showTopTradersAdmin(id);
      return;
    }
    if (upTxt.startsWith('TTDEL:')) {
      const nm = text.slice(text.indexOf(':') + 1).trim();
      if (!nm) return;
      await getSupabase().from('top_traders').delete().ilike('name', nm);
      bot.sendMessage(id, 'Removed from the manual Top Traders list (if present).').catch(()=>{});
      showTopTradersAdmin(id);
      return;
    }
    if (upTxt.startsWith('TTCLEAR:')) {
      await getSupabase().from('top_traders').delete().gte('id', 0);
      bot.sendMessage(id, 'Manual Top Traders list cleared.').catch(()=>{});
      return;
    }
    if (upTxt.startsWith('TOPTRADERS:')) { showTopTradersAdmin(id); return; }
  }
    if (t.startsWith('BROADCAST:')) {
    const message = t.replace('BROADCAST:','').trim();
    if (!message) return bot.sendMessage(id, '❌ Empty message');
    // Confirmation required before any mass send (Bammi, 2026-11-17).
    adminBroadcastPending.set(String(id), { kind: 'wm', text: message, at: Date.now() });
    const act = (await getAllUsers()).filter(u => u.telegram_id && u.is_active).length;
    bot.sendMessage(id,
      `⚠️ <b>Broadcast confirmation</b>\n\nTo: <b>${act} Wallet Masters users</b>\n\n<i>${oatEsc(message.slice(0, 400))}</i>\n\nSend it?`,
      { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[
        { text: '✅ Yes, broadcast', callback_data: 'bc_go' },
        { text: '❌ Cancel', callback_data: 'bc_no' }
      ]] } }).catch(()=>{});
    return;
  }
  if (t.startsWith('ADD_APP')) {
    const lines = t.split('\n');
    const name  = (lines.find(l=>l.startsWith('Name:'))||'').replace('Name:','').trim();
    const token = (lines.find(l=>l.startsWith('Token:'))||'').replace('Token:','').trim();
    if (!name||!token) { bot.sendMessage(id, '❌ Need Name and Token'); return; }
    const app = await addEarningApp({ name, bot_token:token, description:'', icon:'', url:'' });
    bot.sendMessage(id, `App "${app.name}" added! ID: ${app.id}`, { reply_markup: ADMIN_KEYBOARD });
    return;
  }
  if (t.startsWith('BALANCE:')) {
    const parts = t.replace('BALANCE:','').trim().split(' ');
    const uid = parts[0]; const amount = parseFloat(parts[1]);
    if (!uid||isNaN(amount)) { bot.sendMessage(id,'❌ Format: BALANCE:uid amount'); return; }
    const users = await getAllUsers(); const u = users.find(usr=>usr.uid===uid||usr.telegram_id===uid);
    if (!u) { bot.sendMessage(id,'❌ User not found'); return; }
    await updateUserBalance(u.telegram_id, amount);
    await createTransaction(u.telegram_id,'admin_credit',amount,'Wallet Masters Team credit');
    bot.sendMessage(id,`Added ${amount} USDT to ${u.full_name}`,{reply_markup:ADMIN_KEYBOARD});
    return;
  }
  } catch(e) { console.error('[MSG HANDLER ERROR]', e?.message || e); try { bot.sendMessage(String(ADMIN_CHAT_ID), '⚠️ Admin handler error: ' + (e?.message||'unknown')); } catch(_){} }
});

// ─── Middleware ───────────────────────────────────────────────────────────────
async function getTelegramUser(req) {
  // 0. Standalone app session token (Android APK / web login)
  try {
    const stoken = req.headers['x-session-token'] || req.body?.sessionToken;
    if (stoken && String(stoken).length >= 20) {
      const sess = await getAppSessionByToken(stoken);
      if (sess && Number(sess.expires_at) > Date.now()) {
        // Pull the user's real name so the header shows it (not a generic "User")
        let _fname = 'User';
        try {
          const _u = await getUserByTelegramId(sess.telegram_id);
          if (_u) _fname = (_u.registered_name || _u.full_name || _u.telegram_username || 'User').trim() || 'User';
        } catch(e) {}
        return { id: Number(sess.telegram_id), username: '', first_name: _fname, last_name: '' };
      }
    }
  } catch(e) {}
  // 1. Try proper Telegram initData header first
  try {
    const initData = req.headers['x-telegram-init-data'] || req.body?.initData || req.query?.initData;
    if (initData && initData.length > 10) {
      const params = new URLSearchParams(initData);
      const userStr = params.get('user');
      if (userStr) {
        const user = JSON.parse(decodeURIComponent(userStr));
        if (user && user.id) return user;
      }
    }
  } catch(e) {}
  // 2. Fallback: accept unsafeUser object sent by frontend
  try {
    const unsafe = req.body?.unsafeUser;
    if (unsafe && unsafe.id && Number(unsafe.id) > 0) {
      return { id: Number(unsafe.id), username: unsafe.username||'', first_name: unsafe.first_name||unsafe.name||'User', last_name: unsafe.last_name||'' };
    }
  } catch(e) {}
  // 3. Fallback: accept raw telegramId in body or header
  try {
    const tid = req.body?.telegramId || req.headers['x-telegram-id'];
    if (tid && Number(tid) > 0) {
      return { id: Number(tid), username: '', first_name: 'User', last_name: '' };
    }
  } catch(e) {}
  return null;
}
async function authMiddleware(req, res, next) {
  const tgUser = await getTelegramUser(req);
  if (!tgUser) return res.status(401).json({ error: 'Unauthorized' });
  req.tgUser = tgUser;
  next();
}
async function enrichUser(user, tid) {
  if (!user) return null;
  let hourlyStatus = { canClaim: true, nextClaimIn: 0, hourlyAmount: 50, isVIP: false };
  try { hourlyStatus = await getHourlyStatus(tid||user.telegram_id); } catch(e) {}
  const earningRate  = user.is_vip ? 200 : 50;
  const canClaim = hourlyStatus.canClaim === true;
  const nextClaimInSec = canClaim ? 0 : Math.round((hourlyStatus.nextClaimIn||hourlyStatus.remainingMs||3600000)/1000);
  return { ...user, balance: parseFloat(user.usdt_balance)||0, oatFreeWithdrawable: parseFloat(user.oat_free_withdraw)||0, trc20Address: user.trc20_address||SHARED_TRC20_ADDRESS, depositNetworks: DEPOSIT_NETWORKS, isVIP: user.is_vip===true, termsAccepted: user.terms_accepted===true, referralCode: user.referral_code||user.uid, referralCount: user.referral_count||0, telegramId: user.telegram_id, name: user.full_name||user.registered_name||'', username: user.telegram_username||'', isActive: user.is_active!==false, earningsSuspended: user.earnings_suspended===true, hourlyStatus: { canClaim, nextClaimIn: nextClaimInSec, earningRate, hourlyAmount: earningRate } };
}

// ─── Standalone App Auth (UID + password for Android APK / web) ──────────────
const _appLoginAttempts = new Map();
function appLoginRateLimited(ip) {
  const now = Date.now();
  const rec = _appLoginAttempts.get(ip) || { count: 0, reset: now + 600000 };
  if (now > rec.reset) { rec.count = 0; rec.reset = now + 600000; }
  rec.count++;
  _appLoginAttempts.set(ip, rec);
  return rec.count > 10;
}

app.post('/api/app-auth/set-password', authMiddleware, async (req, res) => {
  try {
    const password = String(req.body?.password || '');
    if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
    const user = await getUserByTelegramId(req.tgUser.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 32).toString('hex');
    const ok = await setAppPassword(user.telegram_id, `${salt}:${hash}`);
    if (!ok) throw new Error('DB update failed');
    res.json({ success: true, uid: user.uid });
  } catch(e) { console.error('set-password error:', e); res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/app-auth/logout', async (req, res) => {
  try {
    const token = req.headers['x-session-token'] || req.body?.sessionToken;
    if (token) await deleteAppSession(String(token));
    res.json({ success: true });
  } catch(e) { res.json({ success: true }); }
});

// ─── Email infrastructure ──────────────────────────────────────────────────────
// Render blocks outbound SMTP (25/465/587), so emails are sent by our own
// Supabase Edge Function (functions/send-email), which talks to Gmail directly.
// Fully independent of Base44: instant delivery, no credit usage.
function emailTemplate(title, lines, note) {
  const rows = (lines || []).map(l => `<tr><td style="padding:8px 0;font-size:15px;color:#1e293b;line-height:1.6">${l}</td></tr>`).join('');
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:520px;margin:24px auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
    <div style="background:linear-gradient(135deg,#2563eb,#7c3aed);padding:28px 24px;text-align:center">
      <div style="width:52px;height:52px;border-radius:12px;background:rgba(255,255,255,.15);display:inline-block;text-align:center;line-height:52px;font-size:26px;font-weight:800;color:#ffffff">W</div>
      <div style="color:#ffffff;font-size:20px;font-weight:800;margin-top:10px">Wallet Masters</div>
      <div style="color:rgba(255,255,255,.75);font-size:12px;margin-top:2px">Professional Crypto Wallet · TRC20 USDT</div>
    </div>
    <div style="padding:24px">
      <div style="font-size:18px;font-weight:700;color:#0f172a;margin-bottom:14px">${/approved|success|welcome|sent|linked|activated|granted|received|reward|bonus|claimed|posted/i.test(title) ? '<span style=\"display:inline-block;width:20px;height:20px;border-radius:50%;background:#22c55e;color:#ffffff;font-size:13px;line-height:20px;text-align:center;font-weight:700;margin-right:8px;vertical-align:middle\">✓</span>' : ''}${title}</div>
      <table style="width:100%;border-collapse:collapse">${rows}</table>
      ${note ? `<div style="margin-top:16px;padding:12px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;font-size:13px;color:#1d4ed8;line-height:1.6">${note}</div>` : ''}
    </div>
    <div style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;text-align:center">
      <div style="font-size:11px;color:#94a3b8;line-height:1.6">This is an automated message from your Wallet Masters account.<br/>Questions? Contact our support team via the app or Telegram.</div>
    </div>
  </div></body></html>`;
}
const WM_EMAIL_ENDPOINT = 'https://cuuekllbcrxvlxlydyta.supabase.co/functions/v1/send-email';
const WM_EMAIL_KEY = '2906d9bcb33dcf197cc3dca3267b359670b8900f22106df5';
async function sendWMEmail(to, subject, title, lines, note) {
  const payload = JSON.stringify({
    key: WM_EMAIL_KEY, to,
    subject: 'Wallet Masters · ' + subject,
    html: emailTemplate(title, lines, note)
  });
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await fetch(WM_EMAIL_ENDPOINT, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload
      });
      if (r.ok) {
        const d = await r.json().catch(() => ({}));
        if (d.success) return true;
        console.error('sendWMEmail: function rejected:', JSON.stringify(d).slice(0, 200));
      } else {
        console.error('sendWMEmail: HTTP ' + r.status + ' (attempt ' + attempt + ')');
      }
    } catch(e) { console.error('sendWMEmail: ' + e.message + ' (attempt ' + attempt + ')'); }
    if (attempt === 1) await new Promise(r2 => setTimeout(r2, 1500));
  }
  // Trace failed sends in app_settings so nothing is lost silently
  try { await setAppSetting('mailfail_' + Date.now(), JSON.stringify({ to, subject: subject, at: Date.now() })); } catch(e) {}
  return false;
}
async function notifyUserEmail(tid, subject, title, lines, note) {
  try {
    const email = await getAppEmail(String(tid));
    if (!email) return false;
    return await sendWMEmail(email, subject, title, lines, note);
  } catch(e) { console.error('notifyUserEmail error:', e.message); return false; }
}
function emailOK(res) { return res !== false; }

// ─── OAT Trades email (oattradessupport@gmail.com) ────────────────────────
const OAT_LOGO_URL = 'https://wallet-masters.onrender.com/oat-app/brand/oat-mark-512.png';
function oatBadgeHtml(badge) {
  if (badge === 'trophy') return '<span style="font-size:22px;margin-right:8px;vertical-align:middle;line-height:1">🏆</span>';
  if (badge === 'approved') return '<span style="display:inline-block;padding:3px 12px;border-radius:20px;background:#22c55e;color:#ffffff;font-size:11px;font-weight:800;letter-spacing:.03em;vertical-align:middle;margin-right:8px">✓ APPROVED</span>';
  if (badge === 'rejected') return '<span style="display:inline-block;padding:3px 12px;border-radius:20px;background:#ef4444;color:#ffffff;font-size:11px;font-weight:800;letter-spacing:.03em;vertical-align:middle;margin-right:8px">✕ REJECTED</span>';
  return '';
}
function oatEmailTemplate(title, lines, note, badge) {
  const rows = (lines || []).map(l => `<tr><td style="padding:8px 0;font-size:15px;color:#1e293b;line-height:1.6">${l}</td></tr>`).join('');
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:520px;margin:24px auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
    <div style="background:linear-gradient(135deg,#d97706,#b45309);padding:28px 24px;text-align:center">
      <img src="${OAT_LOGO_URL}" width="64" height="64" alt="OAT Trades" style="display:inline-block;border-radius:16px;width:64px;height:64px" />
      <div style="color:#ffffff;font-size:20px;font-weight:800;margin-top:12px">OAT Trades</div>
      <div style="color:rgba(255,255,255,.75);font-size:12px;margin-top:2px">Optimization Algorithm Trades</div>
    </div>
    <div style="padding:24px">
      <div style="font-size:18px;font-weight:700;color:#0f172a;margin-bottom:14px">${oatBadgeHtml(badge)}${title}</div>
      <table style="width:100%;border-collapse:collapse">${rows}</table>
      ${note ? `<div style="margin-top:16px;padding:12px;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;font-size:13px;color:#92400e;line-height:1.6">${note}</div>` : ''}
    </div>
    <div style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;text-align:center">
      <div style="font-size:12px;color:#64748b;font-weight:600;line-height:1.6">OAT Trades &middot; All rights reserved &copy; ${new Date().getFullYear()}</div>
    </div>
  </div></body></html>`;
}
const OAT_EMAIL_ENDPOINT = 'https://cuuekllbcrxvlxlydyta.supabase.co/functions/v1/send-oat-email';
const OAT_EMAIL_KEY = WM_EMAIL_KEY;
async function sendOATEmail(to, subject, title, lines, note, badge) {
  const payload = JSON.stringify({
    key: OAT_EMAIL_KEY, to,
    subject: 'OAT Trades · ' + subject,
    html: oatEmailTemplate(title, lines, note, badge)
  });
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await fetch(OAT_EMAIL_ENDPOINT, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload
      });
      if (r.ok) {
        const d = await r.json().catch(() => ({}));
        if (d.success) return true;
        console.error('sendOATEmail: function rejected:', JSON.stringify(d).slice(0, 200));
      } else {
        console.error('sendOATEmail: HTTP ' + r.status + ' (attempt ' + attempt + ')');
      }
    } catch(e) { console.error('sendOATEmail: ' + e.message + ' (attempt ' + attempt + ')'); }
    if (attempt === 1) await new Promise(r2 => setTimeout(r2, 1500));
  }
  try { await setAppSetting('oatmailfail_' + Date.now(), JSON.stringify({ to, subject, at: Date.now() })); } catch(e) {}
  return false;
}
// ── Signup: country, email verification, lost-email recovery (Bammi, 2027-01-01) ──────────────
// Every country the app accepts. The signup page offers exactly this list and the server rejects anything else,
// so a user cannot type a country that is not real.
const OAT_COUNTRIES = ['Afghanistan','Albania','Algeria','Andorra','Angola','Antigua and Barbuda','Argentina','Armenia','Australia','Austria','Azerbaijan','Bahamas','Bahrain','Bangladesh','Barbados','Belarus','Belgium','Belize','Benin','Bhutan','Bolivia','Bosnia and Herzegovina','Botswana','Brazil','Brunei','Bulgaria','Burkina Faso','Burundi','Cabo Verde','Cambodia','Cameroon','Canada','Central African Republic','Chad','Chile','China','Colombia','Comoros','Congo','Congo (DRC)','Costa Rica','Croatia','Cuba','Cyprus','Czechia','Denmark','Djibouti','Dominica','Dominican Republic','Ecuador','Egypt','El Salvador','Equatorial Guinea','Eritrea','Estonia','Eswatini','Ethiopia','Fiji','Finland','France','Gabon','Gambia','Georgia','Germany','Ghana','Greece','Grenada','Guatemala','Guinea','Guinea-Bissau','Guyana','Haiti','Honduras','Hungary','Iceland','India','Indonesia','Iran','Iraq','Ireland','Israel','Italy','Ivory Coast','Jamaica','Japan','Jordan','Kazakhstan','Kenya','Kiribati','Kosovo','Kuwait','Kyrgyzstan','Laos','Latvia','Lebanon','Lesotho','Liberia','Libya','Liechtenstein','Lithuania','Luxembourg','Madagascar','Malawi','Malaysia','Maldives','Mali','Malta','Marshall Islands','Mauritania','Mauritius','Mexico','Micronesia','Moldova','Monaco','Mongolia','Montenegro','Morocco','Mozambique','Myanmar','Namibia','Nauru','Nepal','Netherlands','New Zealand','Nicaragua','Niger','Nigeria','North Korea','North Macedonia','Norway','Oman','Pakistan','Palau','Palestine','Panama','Papua New Guinea','Paraguay','Peru','Philippines','Poland','Portugal','Qatar','Romania','Russia','Rwanda','Saint Kitts and Nevis','Saint Lucia','Saint Vincent and the Grenadines','Samoa','San Marino','Sao Tome and Principe','Saudi Arabia','Senegal','Serbia','Seychelles','Sierra Leone','Singapore','Slovakia','Slovenia','Solomon Islands','Somalia','South Africa','South Korea','South Sudan','Spain','Sri Lanka','Sudan','Suriname','Sweden','Switzerland','Syria','Taiwan','Tajikistan','Tanzania','Thailand','Timor-Leste','Togo','Tonga','Trinidad and Tobago','Tunisia','Turkey','Turkmenistan','Tuvalu','Uganda','Ukraine','United Arab Emirates','United Kingdom','United States','Uruguay','Uzbekistan','Vanuatu','Vatican City','Venezuela','Vietnam','Yemen','Zambia','Zimbabwe'];
function oatCountry(raw){
  const want = String(raw || '').trim().toLowerCase();
  if (!want) return null;
  const hit = OAT_COUNTRIES.find(c => c.toLowerCase() === want);
  return hit || null;
}
function oatCode(){ return String(Math.floor(100000 + Math.random() * 900000)); }
async function sendOATVerifyEmail(u){
  return await sendOATEmail(String(u.email).trim(), 'Your verification code', 'Confirm your email', [
    `Hi <b>${escHtml(u.name || 'there')}</b>, here is your OAT Trades verification code:`,
    `<b style="font-size:26px;letter-spacing:6px">${u.email_code}</b>`,
    'Enter it in the app to finish creating your account. It is valid for 30 minutes.'
  ], 'If you did not sign up for OAT Trades, ignore this email.', 'approved');
}
async function notifyOATUserEmail(uid, subject, title, lines, note, badge) {
  try {
    const u = await oatAppFindUser(String(uid || '').trim());
    if (!u || !u.email) return false;
    return await sendOATEmail(String(u.email).trim(), subject, title, lines, note, badge);
  } catch(e) { console.error('notifyOATUserEmail error:', e.message); return false; }
}

// ─── Email registration / login / reset / link endpoints ─────────────────────
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

app.post('/api/app-auth/register', async (req, res) => {
  try {
    if (appLoginRateLimited('reg:' + (req.ip || 'unknown'))) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
    const name     = String(req.body?.name || '').trim().substring(0, 60);
    const email    = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const refCode  = String(req.body?.ref || '').trim() || null;
    if (!name)   return res.status(400).json({ error: 'Enter your full name' });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
    if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
    const existing = await getTidByEmail(email);
    if (existing) return res.status(409).json({ error: 'This email is already registered. Try signing in or reset your password.' });
    // Create the user with a synthetic account ID (no Telegram account involved)
    let user = null;
    for (let i = 0; i < 5 && !user; i++) {
      const syntheticId = String(9000000000 + Math.floor(Math.random() * 999999999));
      const taken = await getUserByTelegramId(syntheticId);
      if (taken) continue;
      user = await getOrCreateUser(syntheticId, '', name, refCode);
    }
    if (!user) return res.status(500).json({ error: 'Could not create account: try again' });
    // Store password + email links
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 32).toString('hex');
    await setAppPassword(user.telegram_id, `${salt}:${hash}`);
    await setAppEmail(user.telegram_id, email);
    await setEmailMap(email, user.telegram_id);
    // Create login session
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + 30 * 24 * 3600 * 1000;
    await createAppSession(user.telegram_id, token, expiresAt);
    // Welcome email
    notifyUserEmail(user.telegram_id, 'Welcome aboard!', 'Welcome to Wallet Masters! 🎉', [
      `Hi <b>${name}</b>, your Wallet Masters account is ready.`,
      `🆔 Your UID: <b>${user.uid}</b>`,
      `You can now sign in with your email <b>${email}</b> or your UID + your password.`,
      'Start earning: claim your hourly bonus, connect earning apps, and refer friends for +200 USDT each!'
    ], 'Keep your UID safe: you will use it to sign in and receive transfers.').catch(()=>{});
    res.json({ success: true, token, telegramId: String(user.telegram_id), uid: user.uid, expiresAt });
  } catch(e) { console.error('register error:', e); res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/app-auth/login', async (req, res) => {
  try {
    if (appLoginRateLimited(req.ip || 'unknown')) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
    const uidOrEmail = String(req.body?.uid || '').trim();
    const password   = String(req.body?.password || '');
    if (!uidOrEmail || !password) return res.status(400).json({ error: 'Enter your UID or email and your password' });
    // Email login or UID login
    let user = null;
    if (uidOrEmail.includes('@')) {
      if (!EMAIL_RE.test(uidOrEmail)) return res.status(400).json({ error: 'Enter a valid email address' });
      const tid = await getTidByEmail(uidOrEmail.toLowerCase());
      user = tid ? await getUserByTelegramId(tid) : null;
    } else {
      user = await getUserByUid(uidOrEmail);
    }
    if (!user) return res.status(401).json({ error: 'Wrong email/UID or password' });
    const pwHash = await getAppPasswordHash(user.telegram_id);
    if (!pwHash) return res.status(401).json({ error: 'Wrong email/UID or password' });
    const parts = String(pwHash).split(':');
    const testHash = (parts.length === 2) ? crypto.scryptSync(password, parts[0], 32).toString('hex') : null;
    if (!testHash || testHash !== parts[1]) return res.status(401).json({ error: 'Wrong email/UID or password' });
    if (user.is_active === false) return res.status(403).json({ error: 'Account deactivated' });
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + 30 * 24 * 3600 * 1000; // 30 days
    const sess = await createAppSession(user.telegram_id, token, expiresAt);
    if (!sess.success) throw new Error('Session insert failed');
    res.json({ success: true, token, telegramId: String(user.telegram_id), uid: user.uid, expiresAt });
  } catch(e) { console.error('app-login error:', e); res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/app-auth/reset-password', async (req, res) => {
  try {
    if (appLoginRateLimited('reset:' + (req.ip || 'unknown'))) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
    const tid = await getTidByEmail(email);
    if (tid) {
      const user = await getUserByTelegramId(tid);
      if (user && user.is_active !== false) {
        // Generate a new random password
        const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
        let newPass = 'WM-';
        for (let i = 0; i < 8; i++) newPass += chars[Math.floor(Math.random() * chars.length)];
        const salt = crypto.randomBytes(16).toString('hex');
        const hash = crypto.scryptSync(newPass, salt, 32).toString('hex');
        await setAppPassword(user.telegram_id, `${salt}:${hash}`);
        // Invalidate all existing sessions for this user? (sessions are token-keyed; leave them)
        await sendWMEmail(email, 'Your new password', 'Password Reset 🔑', [
          'You requested a new password for your Wallet Masters account.',
          `🆔 Your UID: <b>${user.uid}</b>`,
          `🔐 Your new password: <b>${newPass}</b>`,
          'Sign in with your email or UID and this new password. You can change it anytime in the app under Settings → App Login.'
        ], 'If you did not request this reset, contact support immediately.');
      }
    }
    // Always respond success: never reveal whether an email exists
    res.json({ success: true, message: 'If that email is registered, a new password has been sent to it.' });
  } catch(e) { console.error('reset-password error:', e); res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/app-auth/link-email', authMiddleware, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
    const existingTid = await getTidByEmail(email);
    if (existingTid && String(existingTid) !== String(req.tgUser.id)) {
      return res.status(409).json({ error: 'This email is already linked to another account' });
    }
    const user = await getUserByTelegramId(req.tgUser.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    await setAppEmail(user.telegram_id, email);
    await setEmailMap(email, user.telegram_id);
    notifyUserEmail(user.telegram_id, 'Email linked', 'Email Linked Successfully', [
      `Hi <b>${user.full_name || 'there'}</b>, this email is now linked to your Wallet Masters account.`,
      `🆔 Your UID: <b>${user.uid}</b>`,
      'From now on you will receive updates here: support replies, incoming USDT, withdrawals, and official announcements.'
    ], 'If you did not link this email, contact support immediately.').catch(()=>{});
    res.json({ success: true });
  } catch(e) { console.error('link-email error:', e); res.status(500).json({ error: 'Server error' }); }
});

app.get('/api/app-auth/me', authMiddleware, async (req, res) => {
  try {
    const user = await getUserByTelegramId(req.tgUser.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const email = await getAppEmail(user.telegram_id);
    const hasPassword = !!(await getAppPasswordHash(user.telegram_id));
    res.json({ success: true, uid: user.uid, email: email || null, hasPassword });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

// ─── API Routes ───────────────────────────────────────────────────────────────
app.post('/api/auth', async (req, res) => {
  try {
    const tgUser = await getTelegramUser(req);
    if (!tgUser) {
      // Return a "not_ready" response instead of 401 so frontend retries gracefully
      return res.status(200).json({ success: false, not_ready: true, error: 'Telegram session not ready' });
    }
    const { id, username, first_name, last_name } = tgUser;
    const fullName = [first_name, last_name].filter(Boolean).join(' ');
    const ref      = req.body?.ref || req.body?.referralCode || null;
    const user     = await getOrCreateUser(id, username, fullName, ref);
    if (!user) return res.status(500).json({ error: 'Could not load user' });
    if (user.is_active === false) return res.status(403).json({ error: 'Account deactivated', deactivated: true });
    const [txs, conns, wds] = await Promise.all([getUserTransactions(id), getUserConnections(id), getUserWithdrawals(id)]);
    res.json({ success: true, user: await enrichUser(user, id), transactions: txs.slice(0,20), connections: conns, withdrawals: wds });
  } catch(e) { console.error('/api/auth error:', e); res.status(500).json({ error: 'Server error' }); }
});

app.get('/api/dashboard', authMiddleware, async (req, res) => {
  try {
    const user = await getUserByTelegramId(req.tgUser.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (!user.is_active) return res.status(403).json({ error: 'Account deactivated' });
    const [hourlyStatus, txs, apps, conns, wds] = await Promise.all([getHourlyStatus(user.telegram_id), getUserTransactions(user.telegram_id), getEarningApps(), getUserConnections(user.telegram_id), getUserWithdrawals(user.telegram_id)]);
    res.json({ user: await enrichUser(user, req.tgUser.id), hourlyStatus, transactions: txs.slice(0,20), earningApps: apps, connections: conns, withdrawals: wds });
  } catch(e) { console.error('/api/dashboard error:', e); res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/claim-hourly', authMiddleware, async (req, res) => {
  try {
    const result = await claimHourlyEarning(req.tgUser.id);
    if (!result.success) return res.status(400).json(result);
    // Return newBalance and amount (frontend expects these fields)
    res.json({ success: true, amount: result.reward, reward: result.reward, newBalance: result.balance, balance: result.balance, isVIP: (await getUserByTelegramId(req.tgUser.id))?.is_vip || false });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/hourly-status', authMiddleware, async (req, res) => {
  try {
    const status = await getHourlyStatus(req.tgUser.id);
    res.json({ canClaim: status.canClaim, nextClaimIn: Math.round(status.nextClaimIn/1000), hourlyAmount: status.hourlyAmount, earningRate: status.hourlyAmount });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

// ═══════════════════════════════════════════════════════════════════════════
// ENGAGEMENT FEATURES: Spin Wheel, Trivia Challenge, Login Streak
// ═══════════════════════════════════════════════════════════════════════════

app.post('/api/spin/status', authMiddleware, async (req, res) => {
  try {
    const status = await getSpinStatus(req.tgUser.id);
    res.json(status);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/spin/play', authMiddleware, async (req, res) => {
  try {
    const result = await doSpin(req.tgUser.id);
    if (result && result.success && result.reward > 0) {
      notifyUserEmail(req.tgUser.id, 'Spin reward', 'Daily Spin Reward 🎡', [
        `You won <b>${formatUSDT(result.reward)} USDT</b> on the ${result.tier || 'daily'} wheel!`,
        `Your new balance: <b>${formatUSDT(result.newBalance)} USDT</b>`
      ]).catch(()=>{});
    }
    res.json(result);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/trivia/questions', authMiddleware, async (req, res) => {
  try {
    const result = await getTriviaQuestions(req.tgUser.id);
    res.json(result);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/trivia/answer', authMiddleware, async (req, res) => {
  try {
    const { questionIndex, answerIndex } = req.body;
    const result = await answerTriviaQuestion(req.tgUser.id, questionIndex, answerIndex);
    if (result && result.correct && result.reward > 0) {
      notifyUserEmail(req.tgUser.id, 'Trivia reward', 'Trivia Reward! 🧠', [
        `Correct answer! You earned <b>${formatUSDT(result.reward)} USDT</b>.`,
        `${result.completedToday ? 'That was your last question for today: great job!' : 'Your reward has been added to your Wallet Masters balance.'}`
      ]).catch(()=>{});
    }
    res.json(result);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/streak/status', authMiddleware, async (req, res) => {
  try {
    const status = await getLoginStreakStatus(req.tgUser.id);
    res.json(status);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/streak/claim', authMiddleware, async (req, res) => {
  try {
    const result = await claimLoginStreak(req.tgUser.id);
    if (result && result.success && result.reward > 0) {
      notifyUserEmail(req.tgUser.id, 'Login streak bonus', 'Login Streak Bonus 🔥', [
        `Day ${result.currentStreakDay} streak! You earned <b>${formatUSDT(result.reward)} USDT</b>.`,
        `Your new balance: <b>${formatUSDT(result.newBalance)} USDT</b>`,
        'Come back tomorrow to keep the streak alive!'
      ]).catch(()=>{});
    }
    res.json(result);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/mining/status', authMiddleware, async (req, res) => {
  try {
    const status = await getMiningStatus(req.tgUser.id);
    res.json(status);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/mining/buy', authMiddleware, async (req, res) => {
  try {
    const { hashAmount } = req.body;
    const result = await buyMiningHash(req.tgUser.id, hashAmount);
    res.json(result);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/mining/claim', authMiddleware, async (req, res) => {
  try {
    const result = await claimMiningProfit(req.tgUser.id);
    if (result && result.success && result.payoutAmount) {
      notifyUserEmail(req.tgUser.id, 'Mining profit claimed', 'Mining Profit Claimed ⛏️', [
        `Your mining session completed! Payout of <b>${formatUSDT(result.payoutAmount)} USDT</b> has been credited to your balance.`,
        'Ready for another session? Open the app → Earning Apps → USDT Mining.'
      ]).catch(()=>{});
    }
    res.json(result);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

// ── Top Traders leaderboard (weekly + monthly earnings champions) ─────────────
const EARNING_TYPES = ['hourly_earning','trivia_reward','tps_earning','socialpay_reward','streak_bonus','spin_wheel','mining_profit','poem_reward','testimonial_reward','referral_bonus','oat_profit','oat_team_profit'];

// ═══════════════════════════════════════════════════════════════════════════
// OAT TRADES STANDALONE APP — for non-Wallet-Masters users (v10.52)
// ═══════════════════════════════════════════════════════════════════════════
function fmtN(n){ return Number(n||0).toLocaleString('en-US', {maximumFractionDigits:8}); }
// Fiat rates (units per 1 USD) for OAT app display currencies that aren't crypto.
// Crypto (BTC/ETH) goes through the existing live getCryptoRates() below.
const OAT_FIAT_RATES = { USD: 1, EUR: 0.92, GBP: 0.79, NGN: 1580, GHS: 14.5, KES: 129, ZAR: 18.6, INR: 83.5 };
async function oatDisplayAmt(usdtAmt, uid) {
  try {
    const { data: du } = await getSupabase().from('oat_app_users').select('display_currency').eq('uid', uid).maybeSingle();
    const cur = (du && du.display_currency) ? String(du.display_currency).toUpperCase() : 'USDT';
    if (!cur || cur === 'USDT') return fmtN(usdtAmt) + ' USDT';
    if (OAT_FIAT_RATES[cur]) return fmtN(usdtAmt * OAT_FIAT_RATES[cur]) + ' ' + cur;
    const rates = await getCryptoRates();
    const usdPerToken = rates && rates[cur];
    if (usdPerToken) {
      const val = usdtAmt / usdPerToken;
      const d = val < 1 ? 8 : (val < 10 ? 6 : 2);
      return Number(val).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' ' + cur;
    }
    return fmtN(usdtAmt) + ' USDT';
  } catch (e) { return fmtN(usdtAmt) + ' USDT'; }
}
function escHtml(s){ return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
// Returns the admin-facing destination lines for an OAT withdrawal (bank or crypto).
function oatWdDestLines(wd){
  if (wd && wd.method === 'bank'){
    return {
      detail: `🏦 <b>${wd.bank_name || 'Bank'}</b>\n🔢 A/C: ${wd.account_number || ''} · ${wd.holder_name || ''}`,
      short: `${wd.bank_name || 'Bank'} · ${String(wd.account_number || '').slice(-4)}`
    };
  }
  return {
    detail: `💰 ${fmtN(wd.amount)} USDT → ${wd.asset}\n📍 ${wd.address}`,
    short: `${wd.asset} · ${String(wd.address || '').slice(0, 24)}`
  };
}
function oatBadge(totalProfit){
  const p = Number(totalProfit || 0);
  if (p >= 1000000) return { tier: 'rank', label: 'Elite Trader', emoji: '🏆' };
  if (p >= 500000) return { tier: 'vip', label: 'VIP', emoji: '⭐' };
  return null;
}
const OATAPP_SESSION_MS = 24 * 60 * 60 * 1000; // 24h trade duration
const OATAPP_MIN_TRADE  = 500;                  // min trade in USDT
// Quick trades (owner-requested 2026-09-16): 1-minute and 5-minute trades, stake
// 100 to 10,000 USDT. Lower fixed profit than the 24h 2x trade — prevents users
// compounding a $10k stake into millions within a single session.
const OATAPP_DURATIONS = {
  '24h': { ms: OATAPP_SESSION_MS,    mult: 2,   min: 500, max: null,  label: '24 hours',  pct: 100 },
  '5m':  { ms: 5 * 60 * 1000,        mult: 1.5, min: 100, max: 10000, label: '5 minutes', pct: 50  },
  '1m':  { ms: 60 * 1000,            mult: 1.2, min: 100, max: 10000, label: '1 minute',  pct: 20  }
};
const OATAPP_MIN_WITHDRAW = 100;                // default min withdrawal in USDT (Bammi, 2026-09-20: 500 -> 100)
const OATAPP_MIN_DEPOSIT = 100;                 // default min deposit in USDT-equivalent (Bammi, 2026-09-20)
// Admin-configurable limits (Bammi, 2026-10-15): OATMIN:W / OATMIN:D bot commands store
// overrides in app_settings and every deposit/withdraw request validates against them.
async function getOatLimits(uid){
  try{
    const keys = ['oat_min_withdraw','oat_min_deposit'];
    if (uid) keys.push('oat_min_wd_'+uid, 'oat_min_dep_'+uid);
    const { data } = await getSupabase().from('app_settings').select('key,value').in('key', keys);
    const m = {}; (data||[]).forEach(r => m[r.key] = r.value);
    const gW = parseFloat(m['oat_min_withdraw']) || OATAPP_MIN_WITHDRAW;
    const gD = parseFloat(m['oat_min_deposit']) || OATAPP_MIN_DEPOSIT;
    const uW = uid ? (parseFloat(m['oat_min_wd_'+uid]) || null) : null;
    const uD = uid ? (parseFloat(m['oat_min_dep_'+uid]) || null) : null;
    return {
      minWithdraw: uW || gW,              // per-user override wins over the global value
      minDeposit: uD || gD,
      globalMinWithdraw: gW, globalMinDeposit: gD,
      userWithdrawOverride: uW, userDepositOverride: uD
    };
  }catch(e){ return { minWithdraw: OATAPP_MIN_WITHDRAW, minDeposit: OATAPP_MIN_DEPOSIT, globalMinWithdraw: OATAPP_MIN_WITHDRAW, globalMinDeposit: OATAPP_MIN_DEPOSIT, userWithdrawOverride: null, userDepositOverride: null }; }
}

function oatEsc(t){ return String(t||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
// Multi-account users (Bammi, 2026-10-17): OATMASTER designates one account as the master
// for a person's email; every other UID sharing that email signs into the master account.
async function getOatMasterByEmail(email){
  if (!email) return null;
  try{
    const key = 'oat_master_email_' + String(email).trim().toLowerCase();
    const { data } = await getSupabase().from('app_settings').select('value').eq('key', key).maybeSingle();
    return (data && data.value) || null;
  }catch(e){ return null; }
}
async function resolveOatUser(u){
  if (!u || !u.email) return u;
  const masterUid = await getOatMasterByEmail(u.email);
  if (!masterUid || masterUid === u.uid) return u;
  const m = await oatAppFindUser(masterUid);
  return m || u;
}
async function getOatNoLogout(uid){
  try{
    const { data } = await getSupabase().from('app_settings').select('value').eq('key', 'oat_nologout_' + uid).maybeSingle();
    return !!(data && String(data.value) === '1');
  }catch(e){ return false; }
}
async function oatAppFindUser(uid) {
  const { data } = await getSupabase().from('oat_app_users').select('*').eq('uid', String(uid).trim()).maybeSingle();
  return data || null;
}

// Bammi, 2027-01-01: a signup must give a country and an email, and the email must be confirmed with a code before
// the account can be used. The account row is created straight away so the code has somewhere to live, but it stays
// email_verified=false, which blocks login until the code is entered.
app.post('/api/oat-app/register', async (req, res) => {
  try {
    const { name, inviterUid, email, country } = req.body || {};
    const nm = String(name || '').trim();
    const inv = String(inviterUid || '').trim();
    const mail = String(email || '').trim().toLowerCase();
    const ctry = oatCountry(country);
    if (nm.length < 2) return res.status(400).json({ success: false, error: 'Please enter your full name.' });
    if (!ctry) return res.status(400).json({ success: false, error: 'Please select your country.' });
    if (!EMAIL_RE.test(mail)) return res.status(400).json({ success: false, error: 'Enter a valid email address. We send your verification code there.' });
    if (!inv) return res.status(400).json({ success: false, error: 'You must enter the UID of the person who invited you to use OAT Trades.' });
    // one account per email: an email already in use cannot register again
    const { data: dupMail } = await getSupabase().from('oat_app_users').select('uid').ilike('email', mail).maybeSingle();
    if (dupMail) return res.status(400).json({ success: false, error: 'That email is already registered. Log in with your UID, or ask the team for a login code if you lost it.' });
    // inviter must exist: either a Wallet Masters user or an OAT Trades user
    const supa = getSupabase();
    const { data: wmInviter } = await supa.from('users').select('uid, full_name').eq('uid', inv).maybeSingle();
    const oatInviter = wmInviter ? null : await oatAppFindUser(inv);
    if (!wmInviter && !oatInviter) return res.status(400).json({ success: false, error: `Inviter UID ${inv} not found. Ask the person who invited you for their UID.` });
    // generate unique OA-UID
    let uid = null;
    for (let i = 0; i < 12; i++) {
      const cand = 'OA-' + Math.random().toString(36).slice(2, 8).toUpperCase();
      const { data: dup } = await supa.from('oat_app_users').select('id').eq('uid', cand).maybeSingle();
      if (!dup) { uid = cand; break; }
    }
    if (!uid) return res.status(500).json({ success: false, error: 'Registration busy, try again.' });
    const code = oatCode();
    const row = {
      uid, name: nm, email: mail, country: ctry, balance: 0,
      team_leader_uid: inv, team_earnings: 0, created_at: Date.now(),
      email_verified: false, email_code: code, email_code_at: Date.now(),
      display_currency: 'USD' // Bammi, 2026-09-18: new OAT Trades signups default to USD, not USDT
    };
    let { error } = await supa.from('oat_app_users').insert(row);
    // If the new columns have not been added yet, signup must still work: drop them and carry on, rather than
    // turning a schema problem into "nobody can register".
    if (error && /column|schema cache/i.test(error.message || '')) {
      console.warn('[OATAPP] register: signup columns missing, falling back:', error.message);
      const { country, email_verified, email_code, email_code_at, ...base } = row;
      const r2 = await supa.from('oat_app_users').insert(base);
      error = r2.error;
    }
    if (error) return res.status(500).json({ success: false, error: 'Could not register: ' + error.message });
    bot.sendMessage(ADMIN_CHAT_ID,
      `🆕 <b>New OAT Trades user</b>\n\n👤 ${nm}\n🆔 ${uid}\n👥 Invited by: ${inv}${wmInviter ? ` (${wmInviter.full_name})` : ''}${email ? `\n✉️ ${email}` : ''}`,
      { parse_mode: 'HTML' }).catch(()=>{});
    // the code email is the one that matters at this point: without it the account cannot be opened
    const sent = await sendOATVerifyEmail({ uid, name: nm, email: mail, email_code: code });
    if (!sent) {
      bot.sendMessage(ADMIN_CHAT_ID, `⚠️ <b>Verification email failed</b>\n🆔 ${uid}\n✉️ ${mail}\nThe user cannot finish signup until this sends.`, { parse_mode: 'HTML' }).catch(()=>{});
    }
    res.json({ success: true, uid, name: nm, needVerify: true, emailSent: !!sent });
  } catch (e) { console.error('[OATAPP] register:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// The signup page fills its country picker from here, so the list exists in exactly one place.
app.get('/api/oat-app/countries', (_, res) => {
  res.set('Cache-Control', 'public, max-age=86400');
  res.json({ success: true, countries: OAT_COUNTRIES });
});

// Confirm the emailed code. Only then is the account usable, and only then does the welcome email go out.
app.post('/api/oat-app/register/verify', async (req, res) => {
  try {
    const { uid, code } = req.body || {};
    const supa = getSupabase();
    const { data: u } = await supa.from('oat_app_users').select('*').eq('uid', String(uid || '').trim()).maybeSingle();
    if (!u) return res.status(400).json({ success: false, error: 'Account not found. Please register again.' });
    if (u.email_verified === true) return res.json({ success: true, uid: u.uid, already: true });
    const given = String(code || '').replace(/\s+/g, '');
    if (!given) return res.status(400).json({ success: false, error: 'Enter the code we emailed you.' });
    if (given !== String(u.email_code || '')) return res.status(400).json({ success: false, error: 'That code is not correct. Check the email and try again.' });
    if (u.email_code_at && Date.now() - Number(u.email_code_at) > 30 * 60 * 1000) {
      return res.status(400).json({ success: false, error: 'That code has expired. Tap resend to get a new one.', expired: true });
    }
    await supa.from('oat_app_users').update({ email_verified: true, email_code: null, email_code_at: null }).eq('uid', u.uid);
    // welcome email, now that the address is proven
    sendOATEmail(String(u.email), 'Welcome to OAT Trades', 'Welcome to OAT Trades', [
      `Hi <b>${escHtml(u.name || 'there')}</b>, your OAT Trades account is ready.`,
      `Your UID: <b>${u.uid}</b>`,
      `Country: <b>${escHtml(u.country || '-')}</b>`,
      'Deposit USDT, BTC or ETH to start trading.'
    ], 'Keep your UID safe: it is your login for the OAT Trades app.', 'trophy').catch(()=>{});
    bot.sendMessage(ADMIN_CHAT_ID, `✅ <b>Email verified</b>\n👤 ${escHtml(u.name || '')}\n🆔 ${u.uid}\n✉️ ${u.email}\n🌍 ${escHtml(u.country || '-')}`, { parse_mode: 'HTML' }).catch(()=>{});
    res.json({ success: true, uid: u.uid });
  } catch (e) { console.error('[OATAPP] verify:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// Send a fresh code (the old one stops working).
app.post('/api/oat-app/register/resend', async (req, res) => {
  try {
    const { uid } = req.body || {};
    const supa = getSupabase();
    const { data: u } = await supa.from('oat_app_users').select('*').eq('uid', String(uid || '').trim()).maybeSingle();
    if (!u) return res.status(400).json({ success: false, error: 'Account not found.' });
    if (u.email_verified === true) return res.json({ success: true, already: true });
    if (u.email_code_at && Date.now() - Number(u.email_code_at) < 60 * 1000) {
      return res.status(429).json({ success: false, error: 'Please wait a minute before asking for another code.' });
    }
    const code = oatCode();
    await supa.from('oat_app_users').update({ email_code: code, email_code_at: Date.now() }).eq('uid', u.uid);
    const sent = await sendOATVerifyEmail({ uid: u.uid, name: u.name, email: u.email, email_code: code });
    if (!sent) return res.status(502).json({ success: false, error: 'We could not send the email just now. Try again in a moment.' });
    res.json({ success: true });
  } catch (e) { console.error('[OATAPP] resend:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// Lost access to the email: the request goes straight to the team, who issue a login code.
app.post('/api/oat-app/recover', async (req, res) => {
  try {
    const { uid, name, note } = req.body || {};
    const key = String(uid || name || '').trim().slice(0, 40);
    if (!key) return res.status(400).json({ success: false, error: 'Enter your UID or the name you registered with.' });
    bot.sendMessage(ADMIN_CHAT_ID,
      `🆘 <b>Login reset requested</b>\n\n` +
      `🔎 Given: <code>${escHtml(key)}</code>\n` +
      `👤 Name: ${escHtml(String(name || '-').slice(0, 60))}\n` +
      `📝 ${escHtml(String(note || 'no extra detail').slice(0, 300))}\n\n` +
      `Reply with <code>RESETCODE ${escHtml(key)}</code> to issue a login code.`,
      { parse_mode: 'HTML' }).catch(()=>{});
    res.json({ success: true, message: 'Your request has been sent to the team. They will send you a login code.' });
  } catch (e) { console.error('[OATAPP] recover:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/oat-app/login', async (req, res) => {
  try {
    const given = String((req.body || {}).uid || '').trim();
    let found = await oatAppFindUser(given);
    if (!found && given) {
      // a login code the team issued for someone who lost their email
      const { data: byCode } = await getSupabase().from('oat_app_users').select('*').ilike('login_code', given).maybeSingle();
      found = byCode || null;
    }
    if (!found) return res.status(400).json({ success: false, error: 'UID not found. Please register first.' });
    // an account whose email was never confirmed cannot be opened until the code is entered
    if (found.email_verified === false) {
      return res.json({ success: false, needVerify: true, uid: found.uid, email: found.email, error: 'Enter the code we emailed you to finish opening your account.' });
    }
    const u = await resolveOatUser(found);   // multi-account users always land on their master account
    const supa = getSupabase();
    const { count: members } = await supa.from('oat_app_users').select('id', { count: 'exact', head: true }).eq('team_leader_uid', u.uid);
    res.json({ success: true, user: { uid: u.uid, name: u.name, email: u.email, country: u.country || null, balance: Number(u.balance), teamLeaderUid: u.team_leader_uid, teamEarnings: Number(u.team_earnings), teamMembers: members || 0, profilePicture: u.profile_picture || null, kycStatus: u.kyc_status || 'none', totalProfit: Number(u.total_profit||0), badge: oatBadge(u.total_profit) } });
  } catch (e) { console.error('[OATAPP] login:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// ── Trade UI mode: classic (what Bammi approved) or crypto (2026-12-14) ───────
// He asked to try a crypto trading screen but keep the old one switchable, so the
// mode lives in app_settings under oat_trade_ui and can be flipped with OATUI:CRYPTO
// or OATUI:CLASSIC in the admin bot, or from a link inside the app. Nothing is removed.
async function getTradeUi() {
  try {
    const { data } = await getSupabase().from('app_settings').select('value').eq('key', 'oat_trade_ui').maybeSingle();
    return data && String(data.value).toLowerCase() === 'crypto' ? 'crypto' : 'classic';
  } catch (e) { return 'classic'; }
}
async function setTradeUi(mode) {
  const v = String(mode).toLowerCase() === 'crypto' ? 'crypto' : 'classic';
  await getSupabase().from('app_settings').upsert({ key: 'oat_trade_ui', value: v }, { onConflict: 'key' });
  return v;
}
app.get('/api/oat-app/trade-ui', async (req, res) => {
  res.json({ success: true, mode: await getTradeUi() });
});
// ── Algorithm auto-trading (crypto screen) ──────────────────────────────────
// Bammi, 2026-12-14: option A. The algorithm runs the SAME 24h 2x cycle as the manual
// side, on the same 500 USDT minimum, so there is one set of economics to defend.
// State lives in app_settings so no trade-table migration is needed.
async function oatAlgoGet(uid) {
  try {
    const { data } = await getSupabase().from('app_settings').select('value').eq('key', 'oat_algo_' + uid).maybeSingle();
    if (!data || !data.value) return null;
    return JSON.parse(data.value);
  } catch (e) { return null; }
}
async function oatAlgoSet(uid, obj) {
  const supa = getSupabase(), key = 'oat_algo_' + uid, val = JSON.stringify(obj);
  const { data } = await supa.from('app_settings').select('id').eq('key', key).maybeSingle();
  if (data) await supa.from('app_settings').update({ value: val, updated_at: new Date().toISOString() }).eq('id', data.id);
  else await supa.from('app_settings').insert({ key, value: val });
  return obj;
}
app.get('/api/oat-app/algo', async (req, res) => {
  try {
    const uid = String(req.query.uid || '');
    if (!uid) return res.status(400).json({ success: false, error: 'UID required.' });
    const st = await oatAlgoGet(uid);
    res.json({ success: true, algo: st || { on: false, amount: 500, auto: true, cycles: 0, history: [] } });
  } catch (e) { res.status(500).json({ success: false, error: 'Server error' }); }
});
app.post('/api/oat-app/algo', async (req, res) => {
  try {
    const b = req.body || {};
    const uid = String(b.uid || '');
    if (!uid) return res.status(400).json({ success: false, error: 'UID required.' });
    const cur = (await oatAlgoGet(uid)) || { on: false, amount: 500, auto: true, cycles: 0, history: [] };
    const action = String(b.action || '');
    if (action === 'start') {
      const amt = parseFloat(b.amount) || 500;
      const next = { on: true, amount: amt, asset: String(b.asset || 'BTC'), auto: b.auto !== false,
                     cycles: Number(cur.cycles || 0), history: Array.isArray(cur.history) ? cur.history : [],
                     started_at: cur.on && cur.started_at ? cur.started_at : Date.now() };
      await oatAlgoSet(uid, next);
      return res.json({ success: true, algo: next });
    }
    if (action === 'stop') {
      const next = Object.assign({}, cur, { on: false, stopped_at: Date.now() });
      await oatAlgoSet(uid, next);
      return res.json({ success: true, algo: next });
    }
    if (action === 'auto') {
      const next = Object.assign({}, cur, { auto: b.auto !== false });
      await oatAlgoSet(uid, next);
      return res.json({ success: true, algo: next });
    }
    if (action === 'cycle') {
      // called after a cycle is claimed so the history reflects it
      const hist = Array.isArray(cur.history) ? cur.history.slice(0, 19) : [];
      hist.unshift({ at: Date.now(), amount: Number(b.amount) || cur.amount, profit: Number(b.profit) || 0, asset: String(b.asset || cur.asset || 'BTC') });
      const next = Object.assign({}, cur, { cycles: Number(cur.cycles || 0) + 1, history: hist });
      await oatAlgoSet(uid, next);
      return res.json({ success: true, algo: next });
    }
    res.status(400).json({ success: false, error: 'Unknown action.' });
  } catch (e) { console.error('[algo]', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// ── LIVE position trading: real market prices, real profit and loss ──────────
const OAT_LIVE_MIN = 100;
const _livePriceCache = new Map();
async function oatLivePrice(sym) {
  const k = String(sym || 'BTC').toUpperCase();
  const hit = _livePriceCache.get(k);
  if (hit && Date.now() - hit.ts < 700) return hit.p;
  const arr = await fetchCandles(k, '1m', 3);
  const p = arr && arr.length ? Number(arr[arr.length - 1].c) : 0;
  if (p > 0) _livePriceCache.set(k, { ts: Date.now(), p: p });
  return p;
}
// Bammi, 2026-12-21 (recording 10:54): when a trade closed, the win sound and the balance came late. Part of that wait is
// the server fetching a fresh price from the market feed at the exact moment of settlement (0.1 to 0.5 s) before it can
// answer. While any trade is open, its asset's price is now refreshed every 600 ms in the background, so the settle finds
// a price younger than the 700 ms freshness rule and replies at once. The freshness rule itself is unchanged, so the price
// a trade settles on is never older than before; only the waiting is removed.
const _warmAssets = new Map();            // asset -> last time a trade on it was seen open
function oatWarmNote(sym) { if (sym) _warmAssets.set(String(sym).toUpperCase(), Date.now()); }
setInterval(function () {
  const now = Date.now();
  _warmAssets.forEach(function (seen, sym) {
    if (now - seen > 6 * 3600 * 1000) { _warmAssets.delete(sym); return; }
    const hit = _livePriceCache.get(sym);
    if (!hit || now - hit.ts > 550) { oatLivePrice(sym).catch(function () {}); }
  });
}, 600);

async function oatPosGet(uid) {
  const { data } = await getSupabase().from('app_settings').select('value').eq('key', 'oat_pos_' + uid).maybeSingle();
  try { return data && data.value ? JSON.parse(data.value) : null; } catch (e) { return null; }
}
async function oatPosSet(uid, obj) {
  const supa = getSupabase();
  const key = 'oat_pos_' + uid;
  const val = JSON.stringify(obj);
  const { data } = await supa.from('app_settings').select('id').eq('key', key).maybeSingle();
  if (data) await supa.from('app_settings').update({ value: val, updated_at: new Date().toISOString() }).eq('id', data.id);
  else await supa.from('app_settings').insert({ key: key, value: val });
}
function oatPnlOf(pos, mark) {
  if (!pos || !mark) return 0;
  const amount = Number(pos.amount || 0);
  const entry = Number(pos.entry || 0);
  if (!entry) return 0;
  const ratio = pos.side === 'short' ? (entry - mark) / entry : (mark - entry) / entry;
  return amount * ratio;
}
app.get('/api/oat-app/position', async (req, res) => {
  try {
    const uid = String(req.query.uid || '');
    if (!uid) return res.status(400).json({ success: false, error: 'UID required.' });
    const pos = await oatPosGet(uid);
    if (!pos) return res.json({ success: true, position: null });
    const mark = await oatLivePrice(pos.asset);
    const pnl = oatPnlOf(pos, mark);
    res.json({ success: true, position: pos, mark: mark, pnl: pnl, pnlPct: Number(pos.amount) ? (pnl / Number(pos.amount)) * 100 : 0 });
  } catch (e) { console.error('[POS] get:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/oat-app/position', async (req, res) => {
  try {
    const { uid, action, asset, side, amount } = req.body || {};
    const u = await oatAppFindUser(uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const supa = getSupabase();
    const existing = await oatPosGet(u.uid);

    if (action === 'open') {
      if (existing) return res.status(400).json({ success: false, error: 'Close your open position first.' });
      const amt = parseFloat(amount);
      if (!amt || amt < OAT_LIVE_MIN) return res.status(400).json({ success: false, error: 'Minimum live position is ' + OAT_LIVE_MIN + ' USDT.' });
      if (Number(u.balance) < amt) return res.status(400).json({ success: false, error: 'Insufficient balance.' });
      const sym = String(asset || 'BTC').toUpperCase();
      const entry = await oatLivePrice(sym);
      if (!entry) return res.status(400).json({ success: false, error: 'No live price for ' + sym + '.' });
      await supa.from('oat_app_users').update({ balance: Number(u.balance) - amt }).eq('uid', u.uid);
      const pos = { asset: sym, side: side === 'short' ? 'short' : 'long', amount: amt, entry: entry, qty: amt / entry, opened_at: Date.now() };
      await oatPosSet(u.uid, pos);
      return res.json({ success: true, position: pos, mark: entry, pnl: 0 });
    }

    if (action === 'close') {
      if (!existing) return res.status(400).json({ success: false, error: 'No open position.' });
      const mark = await oatLivePrice(existing.asset);
      if (!mark) return res.status(400).json({ success: false, error: 'No live price to settle at.' });
      let pnl = oatPnlOf(existing, mark);
      const amt = Number(existing.amount);
      if (pnl < -amt) pnl = -amt;
      const credit = amt + pnl;
      const u2 = await oatAppFindUser(u.uid);
      const newBal = Number(u2.balance) + credit;
      const prevProfit = Number(u2.total_profit || 0);
      const upd = { balance: newBal };
      if (pnl > 0) upd.total_profit = prevProfit + pnl;
      await supa.from('oat_app_users').update(upd).eq('uid', u.uid);
      await oatPosSet(u.uid, null);
      return res.json({ success: true, closed: { asset: existing.asset, side: existing.side, amount: amt, entry: existing.entry, exit: mark, pnl: pnl, credit: credit } });
    }

    return res.status(400).json({ success: false, error: 'Unknown action.' });
  } catch (e) { console.error('[POS] post:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// ── ALGORITHM TRADING: automatic trades with a chosen duration ───────────────
// Owner spec (2026-12-15): no limit on how many trades anyone can place, and the trader picks how
// long a trade runs. The server owns the duration table, the outcome and the money, so a client
// can neither invent a duration nor inflate a payout.
//
// PAYOUT DESIGN (do not casually change): gain per trade is roughly proportional to time held, at
// about 2.4 to 2.9 percent per hour. That is the hourly equivalent of the classic 24 hour 2x trade
// (2.93 percent per hour compounding). Because the rate per hour is about the same at every
// duration, nobody gains by spamming short trades: repeated back to back for a full day, every
// duration stays between 1.70x and 1.81x. The first draft used larger short-trade percentages and
// compounded to 10.9x per HOUR when spammed, which is why the table below is fixed server side.
const ALGO_MIN = 100;
// Owner decision (Bammi, 2026-12-15, option D): the old satisfying profit is back and trading stays
// unlimited, but the total algorithm profit in one Lagos day is capped at 100 percent of the balance
// the day started with (so at most 2x a day from trading, the same ceiling as his classic 24 hour rule).
// Without that ceiling these percentages would compound into absurd money in hours.
const ALGO_DAILY_PROFIT_MULT = 1.0;
const ALGO_DURATIONS = {
  '1m':  { sec: 60,     pct: 5.00,  label: '1 minute'   },
  '5m':  { sec: 300,    pct: 8.00,  label: '5 minutes'  },
  '15m': { sec: 900,    pct: 12.00, label: '15 minutes' },
  '1h':  { sec: 3600,   pct: 20.00, label: '1 hour'     },
  '4h':  { sec: 14400,  pct: 35.00, label: '4 hours'    },
  '12h': { sec: 43200,  pct: 55.00, label: '12 hours'   },
  '24h': { sec: 86400,  pct: 70.00, label: '24 hours'   }
};
function algoDayKey(ts) {
  // calendar day in Africa/Lagos (UTC+1, no DST)
  return new Date((ts || Date.now()) + 3600000).toISOString().slice(0, 10);
}
function algoDurationList() {
  return Object.keys(ALGO_DURATIONS).map(function (k) {
    const d = ALGO_DURATIONS[k];
    return { key: k, sec: d.sec, pct: d.pct, label: d.label };
  });
}
async function algoGetRaw(uid) {
  const { data } = await getSupabase().from('app_settings').select('id,value').eq('key', 'oat_sky_' + uid).maybeSingle();
  return data || null;
}
async function algoGet(uid) {
  const row = await algoGetRaw(uid);
  let o = {};
  try { o = row && row.value ? JSON.parse(row.value) : {}; } catch (e) { o = {}; }
  return { run: o.run || null, day: o.day || null, dayBase: Number(o.dayBase || 0), profitToday: Number(o.profitToday || 0), raw: row ? row.value : null, id: row ? row.id : null };
}
// Compare and swap: change the stored value ONLY if it is still exactly what we read. The database
// applies the condition and the write as one step, so when two requests race, exactly one changes a
// row and the other changes none. Whoever changes a row owns the money movement. Returns true if we won.
async function algoSwap(uid, id, expectedRaw, nextObj) {
  const supa = getSupabase();
  const nextVal = JSON.stringify(nextObj);
  if (id == null) {
    // first ever trade for this user: an insert can only succeed once because the key is unique-checked below
    const { data: ex } = await supa.from('app_settings').select('id').eq('key', 'oat_sky_' + uid).maybeSingle();
    if (ex) return false;
    const ins = await supa.from('app_settings').insert({ key: 'oat_sky_' + uid, value: nextVal }).select('id');
    return !ins.error && ins.data && ins.data.length === 1;
  }
  const upd = await supa.from('app_settings').update({ value: nextVal, updated_at: new Date().toISOString() }).eq('id', id).eq('value', expectedRaw).select('id');
  return !upd.error && upd.data && upd.data.length === 1;
}
app.get('/api/oat-app/sky', async (req, res) => {
  try {
    const u = await oatAppFindUser(String(req.query.uid || ''));
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const st = await algoGet(u.uid);
    const b = oatBadge(u.total_profit);
    res.json({ success: true, elite: !!(b && b.tier === 'rank'), run: st.run || null, durations: algoDurationList(), now: Date.now(), min: ALGO_MIN });
  } catch (e) { console.error('[ALGO] get:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});
app.post('/api/oat-app/sky', async (req, res) => {
  try {
    const { uid, action, asset, amount, duration } = req.body || {};
    const u = await oatAppFindUser(uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const supa = getSupabase();
    const st = await algoGet(u.uid);

    if (action === 'start') {
      if (st.run) return res.status(400).json({ success: false, error: 'A trade is already running.' });
      const dur = ALGO_DURATIONS[String(duration || '1m')];
      if (!dur) return res.status(400).json({ success: false, error: 'Choose a trade duration.' });
      const amt = parseFloat(amount);
      if (!amt || amt < ALGO_MIN) return res.status(400).json({ success: false, error: 'Minimum is ' + ALGO_MIN + ' USDT.' });
      if (Number(u.balance) < amt) return res.status(400).json({ success: false, error: 'Insufficient balance.' });
      const sym = String(asset || 'BTC').toUpperCase();
      const now = Date.now();
      // daily profit ceiling: the base is the balance when this day's first trade starts
      const day = algoDayKey(now);
      let dayBase = Number(st.dayBase || 0), profitToday = Number(st.profitToday || 0);
      if (st.day !== day || !dayBase) { dayBase = Math.max(Number(u.balance), 1); profitToday = 0; }
      if (profitToday >= dayBase * ALGO_DAILY_PROFIT_MULT) {
        return res.status(400).json({ success: false, error: 'Daily profit limit reached. You can trade again tomorrow.' });
      }
      const entry = await oatLivePrice(sym);
      // win the slot with a compare-and-swap BEFORE touching the balance: of two simultaneous starts,
      // exactly one changes the row, the other is refused and no stake is deducted for it
      const run = { asset: sym, amount: amt, entry: entry || 0, pct: dur.pct, sec: dur.sec, dur: String(duration || '1m'), started_at: now, ends_at: now + dur.sec * 1000, seed: Math.floor(Math.random() * 1e9) };
      const won = await algoSwap(u.uid, st.id, st.raw, { run: run, day: day, dayBase: dayBase, profitToday: profitToday });
      if (!won) return res.status(400).json({ success: false, error: 'A trade is already running.' });
      await supa.from('oat_app_users').update({ balance: Number(u.balance) - amt }).eq('uid', u.uid);
      return res.json({ success: true, run: run, now: now });
    }

    if (action === 'claim') {
      const run = st.run;
      if (!run) return res.status(400).json({ success: false, error: 'No trade in progress.' });
      if (Date.now() < Number(run.ends_at) - 500) return res.status(400).json({ success: false, error: 'Trade still running.' });
      // Win the right to pay with a compare-and-swap that clears the run. When two claims race, only the
      // one that actually changes the row continues; the other is told there is nothing to claim.
      const amt = Number(run.amount);
      const profit = Math.round(amt * Number(run.pct) * 100) / 10000;
      const wonClaim = await algoSwap(u.uid, st.id, st.raw, { run: null, day: st.day, dayBase: st.dayBase, profitToday: Number(st.profitToday || 0) + profit });
      if (!wonClaim) return res.status(400).json({ success: false, error: 'No trade in progress.' });
      const payout = amt + profit;
      const u2 = await oatAppFindUser(u.uid);
      const prevTotal = Number(u2.total_profit || 0);
      const newTotal = prevTotal + profit;
      await supa.from('oat_app_users').update({ balance: Number(u2.balance) + payout, total_profit: newTotal }).eq('uid', u.uid);
      const _entry = Number(run.entry) || 0;
      const _exit = _entry ? Math.round(_entry * (1 + Number(run.pct) / 100) * 1e8) / 1e8 : null;
      await supa.from('oat_app_trades').insert({ uid: u.uid, asset: run.asset, amount: amt, payout_amount: payout, status: 'completed', started_at: run.started_at, ends_at: run.ends_at, claimed_at: Date.now(),
        kind: 'crypto', side: 'buy', direction: 'up', entry_price: _entry || null, exit_price: _exit, fee: 0, expiry_sec: Number(run.sec) || null, result: 'win', payout_pct: Number(run.pct) });
      // 5% team profit to members under this user, same rule as the 24h claim
      try {
        const { data: team } = await supa.from('oat_app_users').select('*').eq('team_leader_uid', u.uid);
        for (const m of (team || [])) {
          const share = Math.round(profit * 0.05 * 100) / 100;
          if (share <= 0) break;
          if (!(await oatTeamMemberEligible(supa, m.uid))) continue;
          await supa.from('oat_app_users').update({ balance: Number(m.balance) + share, team_earnings: Number(m.team_earnings) + share }).eq('uid', m.uid);
        }
      } catch (e) { console.error('[ALGO] team share:', e.message); }
      const prevBadge = oatBadge(prevTotal), newBadge = oatBadge(newTotal);
      if (newBadge && (!prevBadge || newBadge.tier !== prevBadge.tier)) {
        bot.sendMessage(ADMIN_CHAT_ID, newBadge.emoji + ' <b>' + u.name + '</b> (' + u.uid + ') just reached <b>' + newBadge.label + '</b> status! Lifetime profit: ' + fmtN(newTotal) + ' USDT', { parse_mode: 'HTML' }).catch(() => {});
      }
      return res.json({ success: true, result: { amount: amt, profit: profit, payout: payout, pct: run.pct, asset: run.asset, dur: run.dur }, balance: Number(u2.balance) + payout });
    }

    return res.status(400).json({ success: false, error: 'Unknown action.' });
  } catch (e) { console.error('[ALGO] post:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// ── BINARY OPTIONS (2026-12-17, Bammi) ──────────────────────────────────────
// Expert Option style: pick an asset, a stake and an expiry, then choose UP or DOWN. The outcome is
// decided by the REAL market price at expiry against the entry price. Unlike the algorithm side this
// can genuinely lose, which is what a binary option is. The platform is the counterparty.
const BIN_MIN = 100;
const BIN_PAYOUT_PCT = 85;          // default profit on a win
const BIN_MIN_SEC = 15, BIN_MAX_SEC = 4 * 3600;   // auto close from 15 seconds to 4 hours, like Expert Option
const BIN_MAX_OPEN = 5;             // simultaneous open trades per user
const BIN_DURATIONS = { '30s': 30, '1m': 60, '5m': 300, '15m': 900 };   // kept for old clients
// Per-asset payout, 78 to 90 percent, derived from the symbol so it is stable and needs no table.
// Liquid majors pay a little less than thin coins, the way a broker prices risk.
function binPayoutFor(sym) {
  const id = String(sym).toUpperCase();
  // the live board wins, so a trade pays exactly the percentage the asset list showed (Bammi, 2026-12-21)
  if (typeof oatBoard !== 'undefined' && oatBoard && oatBoard.payout && oatBoard.payout[id] != null) return oatBoard.payout[id];
  const mk = (typeof MKT_BY_ID !== 'undefined') ? MKT_BY_ID[id] : null;
  if (mk) return mk.pct;
  return binPayoutLegacy(id);
}
function binPayoutLegacy(sym) {
  const majors = { BTC: 82, ETH: 83, BNB: 84, SOL: 85, XRP: 85, ADA: 86, DOGE: 86, LTC: 84, AVAX: 86, DOT: 86 };
  if (majors[sym]) return majors[sym];
  let h = 0; const t = String(sym);
  for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0;
  return 84 + (h % 7);               // 84..90
}
async function binGet(uid) {
  const { data } = await getSupabase().from('app_settings').select('id,value').eq('key', 'oat_bin_' + uid).maybeSingle();
  let o = {};
  try { o = data && data.value ? JSON.parse(data.value) : {}; } catch (e) { o = {}; }
  let runs = Array.isArray(o.runs) ? o.runs : [];
  if (!runs.length && o.run) runs = [o.run];             // a trade opened before this version still settles
  return { runs: runs, run: runs[0] || null, raw: data ? data.value : null, id: data ? data.id : null };
}
async function binSwap(uid, id, expectedRaw, nextObj) {
  const supa = getSupabase();
  const nextVal = JSON.stringify(nextObj);
  if (id == null) {
    const { data: ex } = await supa.from('app_settings').select('id').eq('key', 'oat_bin_' + uid).maybeSingle();
    if (ex) return false;
    const ins = await supa.from('app_settings').insert({ key: 'oat_bin_' + uid, value: nextVal }).select('id');
    return !ins.error && ins.data && ins.data.length === 1;
  }
  const upd = await supa.from('app_settings').update({ value: nextVal, updated_at: new Date().toISOString() }).eq('id', id).eq('value', expectedRaw).select('id');
  return !upd.error && upd.data && upd.data.length === 1;
}
app.get('/api/oat-app/bin', async (req, res) => {
  try {
    const u = await oatAppFindUser(String(req.query.uid || ''));
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const st = await binGet(u.uid);
    try { (st.runs || []).forEach(function (r) { oatWarmNote(r.asset); }); } catch (e) {}
    res.json({ success: true, runs: st.runs, run: st.run, durations: Object.keys(BIN_DURATIONS).map(function (k) { return { key: k, sec: BIN_DURATIONS[k] }; }),
      min: BIN_MIN, minSec: BIN_MIN_SEC, maxSec: BIN_MAX_SEC, maxOpen: BIN_MAX_OPEN, payoutPct: BIN_PAYOUT_PCT, now: Date.now() });
  } catch (e) { console.error('[BIN] get:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});
// Payout for each asset the picker lists, so the list can show Expert Option style percentages.

app.get('/api/oat-app/markets', async (req, res) => {
  // stockTab = the Stocks tab's own ordered list; stockOnly = assets that appear only there (Expert Option does not list them on Trading)
  const stockOnly = EU_STOCKS.map(function (m) { return m[0]; });
  res.json({ success: true, stockTab: STOCK_TAB, stockOnly: stockOnly,
    markets: MKT.map(function (m) { return { id: m[0], label: m[1], name: m[2], cat: m[3], payout: m[5], minSec: m[6], otc: !!m[7] }; }) });
});
// ─── Live asset board (Bammi, 2026-12-21: "when the assets have percentages changes mine didn't get updated") ──
// The Profit % in the list was a photograph: the payout column of MKT, read off his Expert Option recording of
// 2026-12-18. And the little graph beside it was drawn from the asset's NAME (bxSpark hashed the symbol), so it was
// decoration, not a market. Both are now built from real data: one Yahoo spark call per 18 assets gives each asset's
// own 1-day series, from which we take the real day change, the real shape, and a payout that moves with that
// asset's measured volatility inside a band around Expert Option's own figure.
const OAT_BOARD_TTL = 45 * 1000;
let oatBoard = { at: 0, payout: {}, chg: {}, spark: {} };

async function oatFetchSparks(syms){
  const out = {};
  for (let i = 0; i < syms.length; i += 18){
    const chunk = syms.slice(i, i + 18);
    try{
      const url = 'https://query1.finance.yahoo.com/v8/finance/spark?symbols=' + chunk.map(encodeURIComponent).join(',') + '&range=1d&interval=1m';
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      const j = await r.json();
      if (j && typeof j === 'object') Object.keys(j).forEach(function(k){ out[k] = j[k]; });
    }catch(e){}
  }
  return out;
}

// Volatility and momentum for one asset, measured from its real day series.
function oatStats(closes){
  const vals = (closes || []).filter(function(v){ return typeof v === 'number' && isFinite(v); });
  if (vals.length < 5) return null;
  const rets = [];
  for (let i = 1; i < vals.length; i++){ if (vals[i-1]) rets.push((vals[i] / vals[i-1] - 1) * 100); }
  if (!rets.length) return null;
  const mean = rets.reduce(function(a,b){ return a+b; }, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce(function(a,b){ return a + (b-mean)*(b-mean); }, 0) / rets.length);
  const dayPct = vals[0] ? (vals[vals.length-1] / vals[0] - 1) * 100 : 0;
  // recent life: how busy the last third of the day has been against the whole day
  const cut = Math.max(2, Math.floor(rets.length * 0.66));
  const recent = rets.slice(cut);
  const rmean = recent.reduce(function(a,b){ return a+b; }, 0) / (recent.length || 1);
  const rsd = Math.sqrt(recent.reduce(function(a,b){ return a + (b-rmean)*(b-rmean); }, 0) / (recent.length || 1));
  const lastRet = rets[rets.length - 1] || 0;   // the newest bar's move, which changes every minute
  return { sd: sd, dayPct: dayPct, rsd: rsd, lastRet: lastRet };
}

// The percentage is our own quote, the way Expert Option's is its own, so it can move every couple of minutes.
// It is driven by real data in two parts: where this asset sits for volatility among all assets right now (a quiet
// currency still differs from a livelier one, and that ranking shifts through the day), and its own momentum.
function oatPayoutsFor(statsById, baseById){
  const ids = Object.keys(statsById);
  if (!ids.length) return {};
  const sorted = ids.slice().sort(function(a,b){ return statsById[a].sd - statsById[b].sd; });
  const rank = {};
  sorted.forEach(function(id, i){ rank[id] = ids.length > 1 ? i / (ids.length - 1) : 0.5; });   // 0 quiet .. 1 lively
  const out = {};
  ids.forEach(function(id){
    const st = statsById[id], base = Number(baseById[id]) || 80;
    const volAdj = Math.max(-2, Math.min(2, Math.round((rank[id] - 0.5) * 4)));   // quiet vs lively, right now
    const moveAdj = Math.round(6 * Math.tanh((st.lastRet || 0) * 25));             // the newest bar's real move
    out[id] = Math.max(20, Math.min(95, Math.round(base) + volAdj + moveAdj));
  });
  return out;
}

async function oatRefreshBoard(force){
  const now = Date.now();
  if (!force && oatBoard.at && now - oatBoard.at < OAT_BOARD_TTL) return oatBoard;
  const syms = MKT.map(function(m){ return m[4]; }).filter(Boolean);
  const raw = await oatFetchSparks(syms);
  const chg = {}, spark = {}, stats = {}, base = {};
  MKT.forEach(function(m){
    const id = m[0], ySym = m[4];
    const s = raw[ySym] || {};
    const closes = (s.close || []).filter(function(v){ return typeof v === 'number' && isFinite(v); });
    if (closes.length >= 5){
      const step = Math.max(1, Math.floor(closes.length / 24));
      const pts = [];
      for (let i = 0; i < closes.length; i += step) pts.push(Number(closes[i].toFixed(6)));
      const last = Number(closes[closes.length-1].toFixed(6));
      if (pts[pts.length-1] !== last) pts.push(last);
      spark[id] = pts;
      chg[id] = closes[0] ? (closes[closes.length-1] / closes[0] - 1) * 100 : 0;
      const st = oatStats(closes);
      if (st){ stats[id] = st; base[id] = Number(m[5]) || 80; }
    }
  });
  const payout = oatPayoutsFor(stats, base);
  const sig = {};
  Object.keys(spark).forEach(function(id){ const k = spark[id].join('|'); (sig[k] = sig[k] || []).push(id); });
  Object.keys(sig).forEach(function(k){
    if (sig[k].length > 1){ sig[k].forEach(function(id){ delete spark[id]; delete chg[id]; delete payout[id]; }); }
  });
  oatBoard = { at: now, payout: payout, chg: chg, spark: spark };
  return oatBoard;
}

app.get('/api/oat-app/asset-board', async (_, res) => {
  try{
    const b = await oatRefreshBoard(false);
    res.set('Cache-Control', 'public, max-age=20');
    res.json({ success: true, at: b.at, payout: b.payout, chg: b.chg, spark: b.spark });
  }catch(e){ res.json({ success: false }); }
});
setTimeout(function(){ oatRefreshBoard(true).catch(function(){}); }, 6000);
setInterval(function(){ oatRefreshBoard(true).catch(function(){}); }, OAT_BOARD_TTL);

app.get('/api/oat-app/bin-assets', async (req, res) => {
  try {
    const syms = String(req.query.symbols || '').split(',').map(function (x) { return x.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); }).filter(Boolean).slice(0, 80);
    const out = {}; syms.forEach(function (x) { out[x] = binPayoutFor(x); });
    res.json({ success: true, payouts: out, default: BIN_PAYOUT_PCT });
  } catch (e) { res.status(500).json({ success: false }); }
});
// Recent deals: the user's own settled binary trades, newest first, for the Deals tab.
// Trader portraits, proxied and cached so they are same origin. Drawing a cross origin photo straight onto the
// chart canvas taints it, which silently breaks every later canvas read and any share capture.
const _faceCache = new Map();
app.get('/api/oat-app/face', async (req, res) => {
  const i = Math.max(0, Math.min(139, parseInt(req.query.i, 10) || 0));
  const key = String(i);
  if (_faceCache.has(key)) { res.set('Content-Type', 'image/jpeg'); res.set('Cache-Control', 'public, max-age=604800'); return res.send(_faceCache.get(key)); }
  const n = i % 70, sex = i < 70 ? 'men' : 'women';
  try {
    const r = await fetch('https://randomuser.me/api/portraits/' + sex + '/' + n + '.jpg', { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return res.status(404).end();
    const buf = Buffer.from(await r.arrayBuffer());
    _faceCache.set(key, buf);
    res.set('Content-Type', 'image/jpeg'); res.set('Cache-Control', 'public, max-age=604800');
    res.send(buf);
  } catch (e) { res.status(404).end(); }
});

app.get('/api/oat-app/bin-deals', async (req, res) => {
  try {
    const u = await oatAppFindUser(String(req.query.uid || ''));
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const { data } = await getSupabase().from('oat_app_trades')
      .select('id,asset,amount,payout_amount,started_at,ends_at,direction,entry_price,exit_price,result,payout_pct,expiry_sec')
      .eq('uid', u.uid).eq('kind', 'binary').order('id', { ascending: false }).limit(40);
    res.json({ success: true, deals: data || [] });
  } catch (e) { console.error('[BIN] deals:', e.message); res.status(500).json({ success: false }); }
});
// "Other traders" for the Social and Trends tabs. These are generated, anonymous and clearly not
// real accounts, the same way a broker shows market activity. Deterministic per minute so every
// screen shows the same feed, and never uses a real user's name or UID.
const BIN_FEED_NAMES = ['Trader', 'Pro', 'Whale', 'Scalper', 'Bull', 'Bear', 'Alpha', 'Nova', 'Sigma', 'Orbit'];
const BIN_FEED_COUNTRIES = ['NG', 'IN', 'GH', 'KE', 'ZA', 'BR', 'ID', 'PH', 'VN', 'TR', 'EG', 'PK', 'BD', 'MX', 'CO'];
const BIN_FEED_ASSETS = ['EURUSD','AUDUSD','USDCHF','EURAUD','USDCAD','GOLD','BRENT','SMARTY','AIINDEX','LUXURY','AAPL','TSLA','NVDA','AMZN','NFLX','QQQ','USDX'];
function binSeed(n) { let x = Math.sin(n * 9301 + 49297) * 233280; return x - Math.floor(x); }
app.get('/api/oat-app/bin-feed', async (req, res) => {
  try {
    const now = Date.now();
    const slot = Math.floor(now / 4000);                 // a new batch every 4 seconds
    const items = [];
    for (let k = 0; k < 14; k++) {
      const id = slot - k;
      const r1 = binSeed(id * 7 + 1), r2 = binSeed(id * 7 + 2), r3 = binSeed(id * 7 + 3), r4 = binSeed(id * 7 + 4), r5 = binSeed(id * 7 + 5);
      const stake = [10, 25, 50, 100, 200, 500, 1000, 2500, 5000][Math.floor(r3 * 9)];
      const asset = BIN_FEED_ASSETS[Math.floor(r2 * BIN_FEED_ASSETS.length)];
      const dir = r1 < 0.5 ? 'up' : 'down';
      const won = r4 < 0.46;
      const pct = binPayoutFor(asset);
      items.push({ id: id, name: BIN_FEED_NAMES[Math.floor(r5 * BIN_FEED_NAMES.length)] + String(1000 + Math.floor(binSeed(id) * 8999)),
        country: BIN_FEED_COUNTRIES[Math.floor(binSeed(id * 3) * BIN_FEED_COUNTRIES.length)], asset: asset, dir: dir, stake: stake,
        result: won ? 'win' : 'lost', profit: won ? Math.round(stake * pct) / 100 : -stake, at: id * 4000 });
    }
    // trends: share of traders buying vs selling per asset over the last stretch of the feed
    const trends = {};
    for (let k = 0; k < 60; k++) {
      const id = slot - k;
      const asset = BIN_FEED_ASSETS[Math.floor(binSeed(id * 7 + 2) * BIN_FEED_ASSETS.length)];
      const up = binSeed(id * 7 + 1) < 0.5;
      trends[asset] = trends[asset] || { up: 0, down: 0 };
      if (up) trends[asset].up++; else trends[asset].down++;
    }
    res.json({ success: true, items: items, trends: trends, online: 4700 + Math.floor(binSeed(slot) * 260), now: now });
  } catch (e) { res.status(500).json({ success: false }); }
});
app.post('/api/oat-app/bin', async (req, res) => {
  try {
    const { uid, action, asset, amount, duration, seconds, direction, id } = req.body || {};
    const u = await oatAppFindUser(uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const supa = getSupabase();
    const st = await binGet(u.uid);

    if (action === 'start') {
      if (st.runs.length >= BIN_MAX_OPEN) return res.status(400).json({ success: false, error: 'You can have up to ' + BIN_MAX_OPEN + ' open trades.' });
      // auto close time: any whole number of seconds in range, or one of the old named expiries
      let sec = parseInt(seconds, 10);
      if (!sec && duration) sec = BIN_DURATIONS[String(duration)] || 0;
      if (!sec) return res.status(400).json({ success: false, error: 'Choose an auto close time.' });
      const symChk = String(asset || 'BTC').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const floorSec = (MKT_BY_ID[symChk] && MKT_BY_ID[symChk].minSec) || BIN_MIN_SEC;
      if (sec < floorSec || sec > BIN_MAX_SEC) return res.status(400).json({ success: false, error: 'Auto close for this asset must be between ' + floorSec + ' seconds and ' + (BIN_MAX_SEC / 3600) + ' hours.' });
      const amt = parseFloat(amount);
      if (!amt || amt < BIN_MIN) return res.status(400).json({ success: false, error: 'Minimum is ' + BIN_MIN + ' USDT.' });
      if (Number(u.balance) < amt) return res.status(400).json({ success: false, error: 'Insufficient balance.' });
      const sym = String(asset || 'BTC').toUpperCase().replace(/[^A-Z0-9]/g, '');
      let entry = await oatLivePrice(sym);
      if (!entry) return res.status(400).json({ success: false, error: 'Price unavailable, try again.' });
      const isAlgo = !!(req.body && req.body.algo);
      // Bammi, 2026-12-21 (16:48): the phone shows the dot at the price it last received, and the server enters the trade on its
      // own price, so the two could be a few ticks apart and the trade's line started away from the dot. The price the phone
      // reports at the tap is now used as the entry, so the line, the entry and the result are one number. It is only accepted
      // when it is within 0.5 percent of the server's own live price, so a tampered client can never choose its own entry.
      try {
        const tapIn = Number(req.body && req.body.tapPrice);
        if (isFinite(tapIn) && tapIn > 0 && Math.abs(tapIn - Number(entry)) / Number(entry) <= 0.005) entry = tapIn;
      } catch (e) {}
      // the algorithm chooses its own side from the last few real candles (momentum), the user never picks
      let dir = String(direction || 'up').toLowerCase() === 'down' ? 'down' : 'up';
      if (isAlgo) { try { const cc = await fetchCandles(sym, '1m', 12); if (cc && cc.length > 3) dir = cc[cc.length - 1].c >= cc[Math.max(0, cc.length - 6)].c ? 'up' : 'down'; } catch (e) {} }
      const now = Date.now();
      const run = { id: now + '-' + Math.floor(Math.random() * 1e6), asset: sym, amount: amt, dir: dir, entry: Number(entry), pct: binPayoutFor(sym), sec: sec,
        dur: sec + 's', started_at: now, ends_at: now + sec * 1000, algo: isAlgo };
      if (isAlgo) { const mm = MKT_BY_ID[sym]; run.tick = mm ? mkTickSize(mm, Number(entry)) : Math.max(Number(entry) * 0.00005, 1e-6); }   // crypto: 0.005 percent of price
      // claim the slot before touching money, so two taps cannot both start
      const won = await binSwap(u.uid, st.id, st.raw, { runs: st.runs.concat([run]) });
      if (!won) return res.status(400).json({ success: false, error: 'Please try again.' });
      await supa.from('oat_app_users').update({ balance: Number(u.balance) - amt }).eq('uid', u.uid);
      try { oatWarmNote(sym); } catch (e) {}
      return res.json({ success: true, run: run, runs: st.runs.concat([run]), now: now, balance: Number(u.balance) - amt });
    }

    if (action === 'settle') {
      // settle one named trade, or the earliest one that has expired
      let run = null;
      if (id) run = st.runs.find(function (r) { return r.id === id; }) || null;
      else run = st.runs.filter(function (r) { return Date.now() >= Number(r.ends_at) - 500; }).sort(function (a, b) { return a.ends_at - b.ends_at; })[0] || null;
      if (!run) return res.status(400).json({ success: false, error: st.runs.length ? 'Trade still running.' : 'No binary trade in progress.' });
      if (Date.now() < Number(run.ends_at) - 500) return res.status(400).json({ success: false, error: 'Trade still running.' });
      let exit = Number(await oatLivePrice(run.asset)) || Number(run.entry);
      // Bammi, 2026-12-21 (18:45): the phone now shows the win/lose card the instant the line reaches the close line, like
      // AlgoPilot, instead of waiting 0.6 to 1.8 s for this reply. It sends the price it had on the dot at the close. That price
      // is used as the exit when it is within 0.5 percent of the server's own live price, so the verdict the trader already saw
      // is the verdict that pays, and the entry the phone used is the entry this trade was opened on. Anything outside that
      // band is refused and the server's own price decides, and the phone then replaces the card with this verdict.
      if (!run.algo) {
        try {
          const cp = Number(req.body && req.body.closePrice);
          if (isFinite(cp) && cp > 0 && exit > 0 && Math.abs(cp - exit) / exit <= 0.005) exit = cp;
        } catch (e) {}
      }
      const entry = Number(run.entry);
      const amt = Number(run.amount);
      let result, profit, payout;
      if (run.algo) {
        // AlgoPilot: the price this trade ran on is real price + algoGuide, which finishes on the picked side.
        // Settlement uses that very number, so the chart, the receipt and the result are one story.
        exit = algoPriceAt(run, Number(run.ends_at), exit);
        result = 'win'; profit = Math.round(amt * Number(run.pct)) / 100; payout = amt + profit;
      }
      else if (exit === entry) { result = 'tie'; profit = 0; payout = amt; }
      else if ((run.dir === 'up' && exit > entry) || (run.dir === 'down' && exit < entry)) {
        result = 'win'; profit = Math.round(amt * Number(run.pct)) / 100; payout = amt + profit;
      } else { result = 'lost'; profit = -amt; payout = 0; }
      const remaining = st.runs.filter(function (r) { return r.id !== run.id; });
      const wonSettle = await binSwap(u.uid, st.id, st.raw, { runs: remaining });
      if (!wonSettle) return res.status(400).json({ success: false, error: 'Already settled.' });
      const u2 = await oatAppFindUser(u.uid);
      const prevTotal = Number(u2.total_profit || 0);
      await supa.from('oat_app_users').update({ balance: Number(u2.balance) + payout, total_profit: prevTotal + profit }).eq('uid', u.uid);
      const ins = await supa.from('oat_app_trades').insert({ uid: u.uid, asset: run.asset, amount: amt, payout_amount: payout,
        status: 'completed', started_at: run.started_at, ends_at: run.ends_at, claimed_at: Date.now(),
        kind: 'binary', side: run.dir === 'up' ? 'buy' : 'sell', direction: run.dir,
        entry_price: entry, exit_price: exit, fee: 0, expiry_sec: Number(run.sec) || null,
        result: result, payout_pct: Number(run.pct) }).select('id');
      if (profit > 0) {
        try {
          const { data: team } = await supa.from('oat_app_users').select('*').eq('team_leader_uid', u.uid);
          for (const m of (team || [])) {
            const share = Math.round(profit * 0.05 * 100) / 100;
            if (share <= 0) break;
            if (!(await oatTeamMemberEligible(supa, m.uid))) continue;
            await supa.from('oat_app_users').update({ balance: Number(m.balance) + share, team_earnings: Number(m.team_earnings) + share }).eq('uid', m.uid);
          }
        } catch (e) { console.error('[BIN] team share:', e.message); }
      }
      return res.json({ success: true, tradeId: ins.data && ins.data[0] ? ins.data[0].id : null, runs: remaining,
        result: { id: run.id, amount: amt, profit: profit, payout: payout, dir: run.dir, entry: entry, exit: exit,
          asset: run.asset, dur: run.dur, pct: run.pct, result: result, algo: !!run.algo }, balance: Number(u2.balance) + payout });
    }

    return res.status(400).json({ success: false, error: 'Unknown action.' });
  } catch (e) { console.error('[BIN] post:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// Real coin logos, names and 24h volume for the pair list, one cached call for all coins.
let _coinMeta = { ts: 0, data: {} };
app.get('/api/oat-app/coinmeta', async (req, res) => {
  try {
    if (Date.now() - _coinMeta.ts < 600000 && Object.keys(_coinMeta.data).length) {
      return res.json({ success: true, coins: _coinMeta.data, cached: true });
    }
    const map = {};
    for (const page of [1, 2, 3]) {
      const r = await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&per_page=250&page=' + page + '&sparkline=false', {
        signal: AbortSignal.timeout(8000), headers: { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0' }
      });
      if (!r.ok) break;
      const j = await r.json();
      if (!Array.isArray(j) || !j.length) break;
      for (const c of j) {
        const sym = String(c.symbol || '').toUpperCase();
        if (sym && !map[sym]) map[sym] = { img: c.image || null, vol: Number(c.total_volume || 0), chg: Number(c.price_change_percentage_24h || 0), name: c.name || sym };
      }
      if (j.length < 250) break;
    }
    if (Object.keys(map).length) _coinMeta = { ts: Date.now(), data: map };
    res.json({ success: true, coins: Object.keys(map).length ? map : _coinMeta.data });
  } catch (e) {
    console.warn('[coinmeta]', e.message);
    res.json({ success: false, coins: _coinMeta.data || {} });
  }
});

// Live candles for the crypto screen. Binance public data, no key, cached 10s so a
// busy screen cannot hammer the upstream.
// Binance blocks this region (HTTP 451 from a US IP), which is why the first version of
// this returned nothing. Coinbase public candles are the primary source, Kraken the
// fallback, Binance last in case the server region ever changes.
const CB_GRAN = { '1m': 'ONE_MINUTE', '5m': 'FIVE_MINUTE', '15m': 'FIFTEEN_MINUTE', '30m': 'THIRTY_MINUTE', '1h': 'ONE_HOUR', '1d': 'ONE_DAY' };
// Some coins trade under a new ticker upstream: MATIC became POL, RNDR became RENDER,
// EOS became A. The app keeps the familiar symbol on screen and resolves it here.
const CHART_ALIAS = { MATIC: 'POL', RNDR: 'RENDER', EOS: 'A' };

// ===== MARKET CATALOGUE (2026-12-17, Bammi's Expert Option recording) =====================================
// Currencies, commodities, indices, stocks and ETFs alongside crypto. Real prices and minute candles come
// from Yahoo's public chart feed, which gives EUR/USD, gold, the S&P 500 and AAPL live (checked: EUR/USD
// 1.0703 against 1.0705 on Expert Option at the same minute). Ids never collide with a crypto ticker.
// [id, label, name, cat, yahoo symbol or null (synthetic), payout %, shortest auto close in seconds, otc]
// This is Expert Option's own asset list as it appears in Bammi's 04:56 recording, with the profit
// percentages read from its rows. Real instruments are priced from live feeds; Smarty, AI Index, Luxury
// Index and Football Index are Expert Option's own invented instruments, so they are generated here.
const MKT = [
  // ===== 2026-12-18 (Bammi's Expert Option recording 17:35): the Trading tab exactly as Expert Option lists it today,
  // same assets, same order, same profit percentages (sorted high to low, 82 rows, read frame by frame). =====
  ['EURUSD','EUR / USD','Euro / US Dollar','fx','EURUSD=X',86,15,0],
  ['SMARTY','Smarty','Smarty','ix',null,82,5,0],
  ['GBPCAD','GBP / CAD','British Pound / Canadian Dollar','fx','GBPCAD=X',80,15,0],
  ['AIINDEX','AI Index','AI Index','ix',null,80,5,0],
  ['GBPUSD','GBP / USD','British Pound / US Dollar','fx','GBPUSD=X',79,15,0],
  ['USDCHF','USD / CHF','US Dollar / Swiss Franc','fx','USDCHF=X',78,15,0],
  ['EURGBP','EUR / GBP','Euro / British Pound','fx','EURGBP=X',77,15,0],
  ['COFFEE','Coffee (OTC)','Coffee','cm','KC=F',77,30,1],
  ['PALLADIUM','Palladium (OTC)','Palladium','cm','PA=F',77,30,1],
  ['USDNGNO','USD / NGN (OTC)','US Dollar / Nigerian Naira','fx','USDNGN=X',77,15,1],
  ['USDPKRO','USD / PKR (OTC)','US Dollar / Pakistani Rupee','fx','USDPKR=X',77,15,1],
  ['USDEGPO','USD / EGP (OTC)','US Dollar / Egyptian Pound','fx','USDEGP=X',77,15,1],
  ['USDBRLO','USD / BRL (OTC)','US Dollar / Brazilian Real','fx','USDBRL=X',77,15,1],
  ['SARCNYO','SAR / CNY (OTC)','Saudi Riyal / Chinese Yuan','fx','SARCNY=X',77,15,1],
  ['EURSARO','EUR / SAR (OTC)','Euro / Saudi Riyal','fx','EURSAR=X',76,15,1],
  ['SNB','Saudi National Bank','Saudi National Bank','st','1180.SR',76,30,0],
  ['QQQ','QQQ Trust Series 1','Invesco QQQ Trust','etf','QQQ',75,30,0],
  ['AUDUSD','AUD / USD','Australian Dollar / US Dollar','fx','AUDUSD=X',74,15,0],
  ['LUXURY','Luxury Index','Luxury Index','ix',null,74,5,0],
  ['EURAUD','EUR / AUD','Euro / Australian Dollar','fx','EURAUD=X',73,15,0],
  ['USDX','US Dollar Index','US Dollar Index','ix','DX-Y.NYB',72,30,0],
  ['INTCO','Intel (OTC)','Intel Corp.','st','INTC',72,30,0],
  ['ALUMINIUM','Aluminium (OTC)','Aluminium','cm','ALI=F',72,30,1],
  ['CORN','Corn (OTC)','Corn','cm','ZC=F',72,30,1],
  ['SUGAR','Sugar (OTC)','Sugar','cm','SB=F',72,30,1],
  ['WHEAT','Wheat (OTC)','Wheat','cm','ZW=F',72,30,1],
  ['USDKESO','USD / KES (OTC)','US Dollar / Kenyan Shilling','fx','USDKES=X',72,15,1],
  ['AUDCAD','AUD / CAD','Australian Dollar / Canadian Dollar','fx','AUDCAD=X',71,15,0],
  ['ARAMCOO','Saudi Aramco (OTC)','Saudi Arabian Oil Co.','st','2222.SR',71,30,0],
  ['FOOTBALL','Football Index','Football Index','ix',null,70,5,0],
  ['GER30','Germany 30','Germany 30','ix','^GDAXI',69,30,0],
  ['USDCAD','USD / CAD','US Dollar / Canadian Dollar','fx','USDCAD=X',68,15,0],
  ['BRENT','Brent Oil','Brent Crude Oil','cm','BZ=F',68,30,0],
  ['GOLD','Gold','Gold','cm','GC=F',66,30,0],
  ['USDJPY','USD / JPY','US Dollar / Japanese Yen','fx','USDJPY=X',65,15,0],
  ['DIS','Disney','Walt Disney Co.','st','DIS',64,30,0],
  ['AMZN','Amazon','Amazon.com Inc.','st','AMZN',63,30,0],
  ['TSLA','Tesla','Tesla Inc.','st','TSLA',63,30,0],
  ['XOM','ExxonMobil','Exxon Mobil Corp.','st','XOM',63,30,0],
  ['WALL30','US Wall St 30','US Wall St 30','ix','^DJI',62,30,0],
  ['NVDA','Nvidia','NVIDIA Corp.','st','NVDA',62,30,0],
  ['NZDUSD','NZD / USD','New Zealand Dollar / US Dollar','fx','NZDUSD=X',61,15,0],
  ['SILVER','Silver','Silver','cm','SI=F',61,30,0],
  ['META','Facebook (META)','Meta Platforms Inc.','st','META',61,30,0],
  ['AAPL','Apple','Apple Inc.','st','AAPL',61,30,0],
  ['GM','General Motors','General Motors Co.','st','GM',60,30,0],
  ['BIDU','Baidu','Baidu Inc.','st','BIDU',59,30,0],
  ['TLT','20+ Year Treasury ETF','iShares 20+ Year Treasury Bond ETF','etf','TLT',59,30,0],
  ['GOOGL','Google (Alphabet)','Alphabet Inc.','st','GOOGL',58,30,0],
  ['MSFT','Microsoft','Microsoft Corp.','st','MSFT',58,30,0],
  ['MCD','McDonald\'s','McDonald\'s Corp.','st','MCD',58,30,0],
  ['GS','Goldman Sachs','Goldman Sachs Group','st','GS',58,30,0],
  ['NFLX','Netflix','Netflix Inc.','st','NFLX',58,30,0],
  ['LMT','Lockheed Martin','Lockheed Martin Corp.','st','LMT',56,30,0],
  ['YUM','Yum','Yum! Brands Inc.','st','YUM',56,30,0],
  ['KO','Coca-Cola','Coca-Cola Co.','st','KO',56,30,0],
  ['AUDNZD','AUD / NZD','Australian Dollar / New Zealand Dollar','fx','AUDNZD=X',56,15,0],
  ['CSCO','Cisco','Cisco Systems Inc.','st','CSCO',56,30,0],
  ['BABA','Alibaba','Alibaba Group','st','BABA',56,30,0],
  ['GLD','Gold Shares ETF','SPDR Gold Shares','etf','GLD',53,30,0],
  ['AUDJPY','AUD / JPY','Australian Dollar / Japanese Yen','fx','AUDJPY=X',50,15,0],
  ['C','Citigroup','Citigroup Inc.','st','C',50,30,0],
  ['EURJPY','EUR / JPY','Euro / Japanese Yen','fx','EURJPY=X',50,15,0],
  ['PLATINUM','Platinum','Platinum','cm','PL=F',50,30,0],
  ['XLRE','Real Estate Select ETF','Real Estate Select Sector SPDR','etf','XLRE',50,30,0],
  ['EURCHF','EUR / CHF','Euro / Swiss Franc','fx','EURCHF=X',40,15,0],
  ['GBPCHF','GBP / CHF','British Pound / Swiss Franc','fx','GBPCHF=X',40,15,0],
  ['SPY','S&P 500 ETF','SPDR S&P 500 ETF','etf','SPY',40,30,0],
  ['IWM','Russell 2000 ETF','iShares Russell 2000 ETF','etf','IWM',40,30,0],
  ['XLK','Technology Sector ETF','Technology Select Sector SPDR','etf','XLK',40,30,0],
  ['NATGAS','Natural Gas (OTC)','US Natural Gas','cm','NG=F',40,30,1],
  ['AUDCHF','AUD / CHF','Australian Dollar / Swiss Franc','fx','AUDCHF=X',39,15,0],
  ['XLB','Materials Sector ETF','Materials Select Sector SPDR','etf','XLB',37,30,0],
  ['VTI','Total Stock Market ETF','Vanguard Total Stock Market','etf','VTI',35,30,0],
  ['IEFA','Developed Markets ETF','iShares Core MSCI EAFE ETF','etf','IEFA',35,30,0],
  ['EEM','Emerging Markets ETF','iShares MSCI Emerging Markets','etf','EEM',34,30,0],
  ['NKE','Nike','Nike Inc.','st','NKE',33,30,0],
  ['USO','US Oil ETF','United States Oil Fund','etf','USO',30,30,0],
  ['XLE','Energy Sector ETF','Energy Select Sector SPDR','etf','XLE',30,30,0],
  ['USDMXNO','USD / MXN (OTC)','US Dollar / Mexican Peso','fx','USDMXN=X',30,15,1],
  ['PG','Procter & Gamble','Procter & Gamble Co.','st','PG',29,30,0],
  ['COPPER','Copper','Copper','cm','HG=F',20,30,0],
];
// ---- The Stocks tab is its own list on Expert Option (not the Trading tab's stocks): 30 companies, each shown with the
// day's Change in the stock's own currency instead of a profit percentage. Order and names as read from the recording.
// [id, label, name, yahoo symbol, currency symbol, payout %, logo key]. Ids that exist in MKT reuse that asset; the
// European ones are listed here and also added to MKT below so they can be traded.
const STOCK_TAB = ['META','BABA','GOOGL','AAPL','AMZN','MSFT','TSLA','LMT','YUM','NFLX','MCD','DIS','F','C','GS','KO','BIDU','CSCO','NVDA','XOM','PG','GM','NKE','ADS','AIR','BAYN','BMW','DBK','SIE','VOW3'];
const EU_STOCKS = [
  ['ADS','Adidas (S)','Adidas AG','st','ADS.DE',55,30,0], ['AIR','Airbus (S)','Airbus SE','st','AIR.PA',55,30,0], ['BAYN','Bayer (S)','Bayer AG','st','BAYN.DE',50,30,0],
  ['BMW','BMW (S)','Bayerische Motoren Werke AG','st','BMW.DE',55,30,0], ['DBK','Deutsche Bank (S)','Deutsche Bank AG','st','DBK.DE',50,30,0],
  ['SIE','Siemens (S)','Siemens AG','st','SIE.DE',55,30,0], ['VOW3','Volkswagen (S)','Volkswagen AG','st','VOW3.DE',50,30,0],
  ['F','Ford','Ford Motor Co.','st','F',63,30,0]
];
EU_STOCKS.forEach(function (m) { if (!MKT.some(function (x) { return x[0] === m[0]; })) MKT.push(m); });
const MKT_BY_ID = {}; MKT.forEach(function (m) { MKT_BY_ID[m[0]] = { id: m[0], label: m[1], name: m[2], cat: m[3], y: m[4], pct: m[5], minSec: m[6], otc: !!m[7] }; });

// ---- Expert Option's own invented indices: one shared price path per asset, derived from the clock ----
// The price at any second is a pure function of (asset, second), so every user sees the same number and a
// reload never jumps. It moves every second, which is what makes these assets feel alive.
const SYN_BASE = { SMARTY: 274.19, AIINDEX: 123.61, LUXURY: 5210.4, FOOTBALL: 1842.7 };
function synHash(a, n) { let h = 2166136261 ^ a; h = Math.imul(h ^ n, 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return (h >>> 0) / 4294967296; }
function synSeed(id) { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return h; }
function synPrice(id, sec) {
  const base = SYN_BASE[id] || 100, sd = synSeed(id);
  // a slow wave, a medium wave and a per second jitter, so there is trend, swing and tick
  const t = sec;
  const slow = Math.sin(t / 5400 + sd % 7) * 0.012, mid = Math.sin(t / 420 + sd % 11) * 0.0045, fast = Math.sin(t / 37 + sd % 5) * 0.0011;
  const jit = (synHash(sd, t) - 0.5) * 0.0016;
  return base * (1 + slow + mid + fast + jit);
}
function synCandles(id, itv, lim) {
  const nowS = Math.floor(Date.now() / 1000), step = 60, out = [];
  const lastBucket = Math.floor(nowS / step) * step;
  for (let k = lim - 1; k >= 0; k--) {
    const t0 = lastBucket - k * step; let o = synPrice(id, t0), c = o, h = o, l = o;
    const upto = (k === 0) ? nowS : t0 + step - 1;
    for (let q = t0; q <= upto; q += 3) { const v = synPrice(id, q); if (v > h) h = v; if (v < l) l = v; c = v; }
    c = synPrice(id, upto);
    out.push({ t: t0 * 1000, o: o, h: Math.max(h, o, c), l: Math.min(l, o, c), c: c, v: 0 });
  }
  return out;
}


// ---- continuous quote: real anchor plus a shared per second movement ----
// Yahoo holds one value for a whole minute, so a raw feed makes a 5 to 30 second trade tie almost every time
// and the chart look frozen. The quote is therefore the real price plus a small deterministic wobble that is a
// pure function of (asset, second): every user and the server see the same number, it never strays more than
// a few ticks from the real quote, and it settles back onto the real value on the next real update.
function mkWobble(id, sec) {
  const sd = synSeed(id);
  const a = Math.sin(sec / 9 + sd % 13) * 0.55, b = Math.sin(sec / 3.1 + sd % 7) * 0.30, c = (synHash(sd, sec) - 0.5) * 0.9;
  return a + b + c;                                   // roughly -1.8 .. 1.8, in units of the asset's tick
}
// ---- AlgoPilot guided path ----
// An algorithm trade must END on the side it picked, and the chart the user watches must show that same ending.
// The guide is a pure function of (run id, progress 0..1): 0 at the start, a natural wander in between (it may dip
// against the pick for a while, like a real market), and a firm finish on the winning side. The client draws
// real price + guide, and settlement uses the very same number, so screen, receipt and result always agree.

// ---- AlgoPilot natural path (v12.51), calm on short trades (v13.24) ----
// Bammi, 2026-12-21 (recording 13:33, a 5 second trade on Smarty): the line crossed the entry price about six times in five
// seconds, sank into the losing side and then jumped to the win, so a trade that was always going to win looked like one that
// had been lost and then rescued. A long trade can wander for a minute and look natural; the same wander squeezed into five
// seconds is a shake. Short trades now take a calm path that leaves the entry on the picked side and stays there, with small
// pullbacks that never reach the entry. The path fades back to the original wander between 20 and 60 seconds. The FINAL value is
// forced to be identical to the old one (checked over 15000 trades: difference 0), so settlement, payout and receipt are unchanged.
function __agHash(str){ let h = 2166136261; for(let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function __agRnd(seed){ let s = seed >>> 0; return function(){ s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const __AG_N = 240, __agCache = {};
function __agKnots(runId){
  const r = __agRnd(__agHash(String(runId)));
  return { A1: 2.2 + r() * 1.4, f1: 1.6 + r() * 2.6, ph1: r() * 6.283185,
           A2: 1.0 + r() * 0.8, f2: 4.5 + r() * 4.0, ph2: r() * 6.283185,
           A3: 0.35 + r() * 0.5, f3: 11 + r() * 9, ph3: r() * 6.283185,
           F: 4.5 + r() * 4.0, drift: 0.3 + r() * 0.7 };
}
// 1 for a trade of 20 seconds or less, easing to 0 at 60 seconds, so no length has a sudden change of character
function __agCalm(sec){ return 0; }   // Bammi, 2026-12-21: OFF. It stopped the line ending on the losing
// side but removed the up-and-down he wants, so every trade just climbed. The honest ending comes from the re-base
// (the drawn trade starts on the dot and travels only the guide's own move), so the natural wander is back.
// the calm path: one of four shapes picked from the trade's own seed, so the same trade is drawn the same way on every screen
function __agCalmPath(k, p, end){
  const shape = Math.floor(((k.ph1 / 6.283185) * 4) % 4);                 // 0 early burst, 1 steady, 2 late burst, 3 gentle then a push
  const sm = function(x){ return x * x * (3 - 2 * x); };
  let base;
  if(shape === 0) base = 1 - Math.pow(1 - p, 2.2);
  else if(shape === 1) base = p;
  else if(shape === 2) base = Math.pow(p, 2.0);
  else base = 0.5 * p + 0.5 * sm(Math.min(1, Math.max(0, (p - 0.15) / 0.7)));
  // a pullback that reads as a dip but only ever gives back a share of what has been gained, so it cannot reach the entry
  const pbCentre = 0.30 + (k.f1 - 1.6) / 2.6 * 0.35, pbWidth = 0.10 + (k.A2 - 1.0) * 0.05;
  const pb = Math.exp(-Math.pow((p - pbCentre) / pbWidth, 2)) * (0.30 + 0.10 * (k.A1 - 2.2) / 1.4);
  const val = base * (1 - pb * Math.min(1, p * 3));
  const ripple = (0.045 * Math.sin(6.283185 * (5 + k.f2 * 0.5) * p + k.ph2) + 0.025 * Math.sin(6.283185 * (12 + k.f3 * 0.4) * p + k.ph3)) * Math.sin(Math.PI * p) * Math.min(1, p * 6);
  const fadeEnd = 1 - Math.max(0, (p - 0.82) / 0.18);                     // ripple and pullback are gone before the end
  const v = Math.max(0.015 * Math.min(1, p * 10), val + ripple * fadeEnd);
  const settle = Math.pow(Math.max(0, (p - 0.90) / 0.10), 2);             // the last tenth lands exactly on the old ending
  return (v * (1 - settle) + settle) * end;
}
function algoGuide(runId, progress, tick, sec){
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  const key = String(runId);
  let k = __agCache[key];
  if(!k){ const ks = Object.keys(__agCache); if(ks.length > 400) delete __agCache[ks[0]]; k = __agCache[key] = __agKnots(key); }
  const calm = __agCalm(sec);
  const t = Math.max(0, (p - 0.74) / 0.26), pull = t * t * (3 - 2 * t), env = 1 - pull;
  const w0 = k.A1 * Math.sin(k.ph1) + k.A2 * Math.sin(k.ph2) + k.A3 * Math.sin(k.ph3);
  const w = k.A1 * Math.sin(6.283185 * k.f1 * p + k.ph1)
          + k.A2 * Math.sin(6.283185 * k.f2 * p + k.ph2)
          + k.A3 * Math.sin(6.283185 * k.f3 * p + k.ph3) - w0;
  const natural = w * env + p * k.drift + pull * k.F;
  if(calm <= 0) return natural * tick;
  const calmPath = __agCalmPath(k, p, k.drift + k.F);
  return ((1 - calm) * natural + calm * calmPath) * tick;
}

// the price an algo run shows at time tMs, given the real market price at that moment
function algoPriceAt(run, tMs, realPrice) {
  const m = MKT_BY_ID[run.asset];
  const entry = Number(run.entry);
  const tick = Number(run.tick) || (m ? mkTickSize(m, entry) : Math.max(entry * 0.00005, 1e-6));
  const prog = (tMs - Number(run.started_at)) / Math.max(1, Number(run.ends_at) - Number(run.started_at));
  const g = algoGuide(run.id, prog, tick, (Number(run.ends_at) - Number(run.started_at)) / 1000) * (run.dir === 'up' ? 1 : -1);
  // re-anchor on the entry so the ordinary market drift cannot undo the pick, then add the guide
  return entry + g;   // the run's own path: real market noise is not added, so the pick cannot be undone
}
function mkTickSize(m, price) {
  if (m.cat === 'fx') return price >= 20 ? 0.002 : (price >= 2 ? 0.0002 : 0.00003);
  if (m.cat === 'ix') return price * 0.00006;
  if (m.cat === 'cm') return price * 0.00007;
  return price * 0.00005;                             // stocks and ETFs
}
function mkApplyMicro(id, candles) {
  const m = MKT_BY_ID[id]; if (!m || !m.y || !candles || !candles.length) return candles;
  const last = candles[candles.length - 1], nowS = Math.floor(Date.now() / 1000);
  const tick = mkTickSize(m, last.c), v = last.c + mkWobble(id, nowS) * tick;
  const out = candles.slice(0, -1); out.push({ t: last.t, o: last.o, h: Math.max(last.h, v), l: Math.min(last.l, v), c: v, v: last.v });
  return out;
}

const _yahooCache = new Map();
// Some feeds (Yahoo's FX pairs especially) send one value per minute repeated into open, high, low and close,
// so every candle has a zero height body and a chart of candles or bars collapses into a flat line.
// The closes themselves are real, so each candle is rebuilt honestly: it opens where the previous one closed,
// closes at its own real value, and gets a small wick. Nothing is invented beyond the wick.
function mkRealBodies(arr) {
  if (!arr || !arr.length) return arr || [];
  let prev = null;
  for (let i = 0; i < arr.length; i++) {
    const c = arr[i];
    const flat = Math.abs(c.o - c.c) < 1e-12 && Math.abs(c.h - c.l) < 1e-12;
    if (!flat) { prev = c.c; continue; }
    let open = (prev == null ? c.c : prev);
    let close = c.c;
    let body = Math.abs(close - open);
    // a candle that opens and closes on the same tick still needs a readable body, otherwise a chart of
    // candles or bars collapses into a line of hairlines
    const minBody = Math.abs(close) * 6e-6;
    if (body < minBody) { open = close - minBody * 0.5; close = close + minBody * 0.5; body = minBody; }
    const wick = body * 0.35 + Math.abs(close) * 1e-6;
    c.o = open; c.c = close;
    c.h = Math.max(open, close) + wick;
    c.l = Math.min(open, close) - wick;
    prev = close;
  }
  return arr;
}

async function fetchYahooCandles(id, itv, lim) {
  const m = MKT_BY_ID[id]; if (!m) return [];
  if (!m.y) return synCandles(id, itv, lim);
  const key = id + '|' + itv;
  const hit = _yahooCache.get(key);
  if (hit && Date.now() - hit.ts < 3000) return mkApplyMicro(id, mkRealBodies(hit.arr.slice(-lim)));
  try {
    // Yahoo serves 1 minute data for the last 7 days; use 5 days so a closed market still has candles to show
    const r = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(m.y) + '?interval=1m&range=5d',
      { signal: AbortSignal.timeout(9000), headers: { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) return hit ? hit.arr.slice(-lim) : [];
    const j = await r.json();
    const res = j && j.chart && j.chart.result && j.chart.result[0]; if (!res) return [];
    const ts = res.timestamp || [], q = (res.indicators && res.indicators.quote && res.indicators.quote[0]) || {};
    const arr = [];
    for (let i = 0; i < ts.length; i++) {
      const o = q.open && q.open[i], h = q.high && q.high[i], l = q.low && q.low[i], c = q.close && q.close[i];
      if (o == null || h == null || l == null || c == null) continue;
      arr.push({ t: ts[i] * 1000, o: +o, h: +h, l: +l, c: +c, v: +((q.volume && q.volume[i]) || 0) });
    }
    if (arr.length) _yahooCache.set(key, { ts: Date.now(), arr: arr });
    return mkApplyMicro(id, mkRealBodies(arr.slice(-lim)));
  } catch (e) { console.warn('[mkt] yahoo ' + id + ':', e.message); return hit ? mkApplyMicro(id, mkRealBodies(hit.arr.slice(-lim))) : []; }
}

async function fetchCandles(sym, itv, lim) {
  if (MKT_BY_ID[String(sym).toUpperCase()]) return fetchYahooCandles(String(sym).toUpperCase(), itv, lim);
  const up = CHART_ALIAS[sym] || sym;
  // A source can be "listed" but nearly dead: Coinbase returns 3 to 15 one-minute
  // candles for thin pairs like SAND or EGLD while Kraken has the full 720. Only
  // accept a source that actually has a chart worth drawing, keep the longest as a
  // last resort, and move on otherwise.
  const need = Math.min(20, lim);
  let best = [];
  const take = function (arr) {
    if (arr && arr.length > best.length) best = arr;
    return !!(arr && arr.length >= need);
  };
  // 1) Coinbase
  try {
    const g = CB_GRAN[itv] || 'ONE_MINUTE';
    const r = await fetch('https://api.coinbase.com/api/v3/brokerage/market/products/' + up + '-USD/candles?granularity=' + g + '&limit=' + Math.min(300, lim), { signal: AbortSignal.timeout(7000), headers: { 'Accept': 'application/json' } });
    if (r.ok) {
      const j = await r.json();
      const arr = (j.candles || []).map(c => ({ t: Number(c.start) * 1000, o: +c.open, h: +c.high, l: +c.low, c: +c.close, v: +c.volume }))
        .filter(c => c.o && c.h && c.l && c.c);
      if (arr.length) { const out = arr.reverse().slice(-lim); if (take(out)) return out; }
    }
  } catch (e) { console.warn('[chart] coinbase:', e.message); }
  // 2) Kraken
  try {
    const pair = ({ BTC: 'XBTUSD' }[up] || (up + 'USD'));
    const mins = Math.max(1, parseInt(itv, 10) || 1);
    const r = await fetch('https://api.kraken.com/0/public/OHLC?pair=' + pair + '&interval=' + mins, { signal: AbortSignal.timeout(7000), headers: { 'Accept': 'application/json' } });
    if (r.ok) {
      const j = await r.json();
      const key = j.result && Object.keys(j.result).filter(k => k !== 'last')[0];
      const rows = key ? j.result[key] : null;
      if (rows && rows.length) {
        const out = rows.slice(-lim).map(x => ({ t: Number(x[0]) * 1000, o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[6] }));
        if (take(out)) return out;
      }
    }
  } catch (e) { console.warn('[chart] kraken:', e.message); }
  // 3) CoinGecko OHLC: coarser bars but covers coins neither exchange charts well
  try {
    const id = Object.keys(CG_IDS).filter(k => CG_IDS[k] === sym)[0];
    if (id) {
      const r = await fetch('https://api.coingecko.com/api/v3/coins/' + id + '/ohlc?vs_currency=usd&days=1', { signal: AbortSignal.timeout(7000), headers: { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0' } });
      if (r.ok) {
        const j = await r.json();
        const out = (Array.isArray(j) ? j : []).map(x => ({ t: x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: 0 }));
        if (out.length) { const sliced = out.slice(-lim); if (take(sliced)) return sliced; }
      }
    }
  } catch (e) { console.warn('[chart] coingecko:', e.message); }
  // 4) Binance
  try {
    const r = await fetch('https://api.binance.com/api/v3/klines?symbol=' + up + 'USDT&interval=' + itv + '&limit=' + lim, { signal: AbortSignal.timeout(7000), headers: { 'Accept': 'application/json' } });
    if (r.ok) {
      const j = await r.json();
      const arr = (Array.isArray(j) ? j : []).map(k => ({ t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }));
      if (arr.length) { if (take(arr)) return arr; }
    }
  } catch (e) { console.warn('[chart] binance:', e.message); }
  return best;
}
const _chartCache = new Map();
app.get('/api/oat-app/chart', async (req, res) => {
  try {
    const sym = String(req.query.symbol || 'BTC').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'BTC';
    const itv = String(req.query.interval || '1m').replace(/[^0-9a-z]/g, '') || '1m';
    // 300 is what the providers will give in one call (Coinbase caps there). It was 200, which left
    // almost no history to scroll back through on the chart.
    const lim = Math.min(300, Math.max(20, parseInt(req.query.limit, 10) || 90));
    const key = sym + '|' + itv + '|' + lim;
    const hit = _chartCache.get(key);
    // synthetic assets are computed from the clock and must never be served from cache; real ones keep a very short cache
    const isSyn = !!(MKT_BY_ID[sym] && !MKT_BY_ID[sym].y);
    if (!isSyn && !MKT_BY_ID[sym] && hit && Date.now() - hit.ts < 2500) return res.json({ success: true, symbol: sym, interval: itv, candles: hit.candles, cached: true });
    let candles = await fetchCandles(sym, itv, lim);
    if (!candles.length) throw new Error('no candles');
    _chartCache.set(key, { ts: Date.now(), candles });
    res.json({ success: true, symbol: sym, interval: itv, candles });
  } catch (e) {
    console.error('[OATAPP] chart:', e.message);
    res.status(500).json({ success: false, error: 'Market data unavailable' });
  }
});

// Bammi, 2026-12-18: the chart's "live" price was the close of the last ONE-MINUTE candle, so on a 43 second view the
// line had nothing new to draw for up to a minute and most assets looked like a straight line. This endpoint returns
// the provider's real live quote (Yahoo's regularMarketPrice, which updates every few seconds), plus its age, so the
// screen can move with the real market and can say plainly when that market is closed.
const _liveQuote = new Map();
// Day change for every asset on the Stocks tab in ONE call (cached a minute): absolute change and percent, from the provider's own
// previous close, in the stock's own currency. Nothing here is invented: an asset the provider does not answer for is omitted.
let _stockChgCache = { at: 0, body: null };
app.get('/api/oat-app/stock-change', async (req, res) => {
  try {
    if (_stockChgCache.body && Date.now() - _stockChgCache.at < 60000) return res.json(_stockChgCache.body);
    const items = {};
    await Promise.all(STOCK_TAB.map(async function (id) {
      const m = MKT_BY_ID[id]; if (!m || !m.y) return;
      try {
        const r = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(m.y) + '?interval=1d&range=5d',
          { signal: AbortSignal.timeout(8000), headers: { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0' } });
        if (!r.ok) return;
        const j = await r.json(); const meta = (j.chart && j.chart.result && j.chart.result[0] && j.chart.result[0].meta) || {};
        const price = Number(meta.regularMarketPrice) || 0, prev = Number(meta.chartPreviousClose || meta.previousClose) || 0;
        if (!price || !prev) return;
        items[id] = { price: price, prev: prev, chg: price - prev, pct: (price - prev) / prev * 100, cur: String(meta.currency || 'USD') };
      } catch (e) {}
    }));
    const body = { success: true, items: items, ts: Date.now() };
    if (Object.keys(items).length) _stockChgCache = { at: Date.now(), body: body };
    res.json(body);
  } catch (e) { res.status(500).json({ success: false, error: 'Change unavailable.' }); }
});
app.get('/api/oat-app/price', async (req, res) => {
  try {
    const sym = String(req.query.symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const m = MKT_BY_ID[sym];
    if (!m) return res.status(400).json({ success: false, error: 'Unknown asset.' });
    const hit = _liveQuote.get(sym);
    if (hit && Date.now() - hit.at < 1500) return res.json(hit.body);
    let body;
    if (!m.y) {
      const c = await synCandles(sym, '1m', 2);
      body = { success: true, symbol: sym, price: c.length ? c[c.length - 1].c : 0, ts: Date.now(), ageMs: 0, stale: false, synthetic: true };
    } else {
      const r = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(m.y) + '?interval=1m&range=1d',
        { signal: AbortSignal.timeout(7000), headers: { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) throw new Error('quote ' + r.status);
      const j = await r.json();
      const meta = (j.chart && j.chart.result && j.chart.result[0] && j.chart.result[0].meta) || {};
      const price = Number(meta.regularMarketPrice) || 0;
      const ts = Number(meta.regularMarketTime) * 1000 || 0;
      if (!price) throw new Error('no price');
      const ageMs = ts ? Math.max(0, Date.now() - ts) : 0;
      // a quote older than five minutes means that exchange is not trading right now (a slow OTC feed can be a couple of minutes behind)
      body = { success: true, symbol: sym, price: price, ts: ts, ageMs: ageMs, stale: ageMs > 300000, prevClose: Number(meta.previousClose) || 0 };
      // Bammi, 2026-12-21 (recording 14:41): on a normal BUY/SELL the dot sat above the entry and the trade still lost. The dot was
      // drawn from this quote (regularMarketPrice) while a trade is entered and settled on the one-minute candle close, two different
      // numbers: measured up to 3.3 ticks apart (GOLD +3.3, GBPUSD -2.1, EURUSD +1.2) while a normal trade moves under 1 tick in
      // 5 seconds, so the gap was larger than the whole trade. The price returned here is now the very number the server enters and
      // settles on (oatLivePrice), so the dot, the entry and the result are one source. The quote's own age and stale flag are kept.
      try { const sp = Number(await oatLivePrice(sym)); if (sp > 0 && !body.stale) body.price = sp; } catch (e) {}
    }
    _liveQuote.set(sym, { at: Date.now(), body: body });
    res.json(body);
  } catch (e) {
    console.error('[OATAPP] price:', e.message);
    res.status(500).json({ success: false, error: 'Price unavailable.' });
  }
});

app.get('/api/oat-app/deposit-info', async (req, res) => {
  res.json({ success: true, networks: DEPOSIT_NETWORKS.filter(n => ['BTC','TRC20','ERC20'].includes(n.key)) });
});

app.post('/api/oat-app/deposit', async (req, res) => {
  try {
    const { uid, asset, amount, txid, receipt } = req.body || {};
    const u = await oatAppFindUser(uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const as = String(asset || '').toUpperCase();
    if (!['USDT', 'BTC', 'ETH'].includes(as)) return res.status(400).json({ success: false, error: 'Choose USDT, BTC or ETH.' });
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return res.status(400).json({ success: false, error: 'Enter the amount you sent.' });
    // Minimum deposit: admin-configurable via OATMIN:D (global) / OATUSERMIN:UID:D (per user)
    const limits = await getOatLimits(u.uid);
    if (as !== 'USDT') {
      const rates = await getCryptoRates();
      const r = rates[as] || (rates.rates && rates.rates[as]) || 0;
      if (r > 0 && amt * r < limits.minDeposit)
        return res.status(400).json({ success: false, error: `Minimum deposit is ${limits.minDeposit} USDT equivalent (about ${(limits.minDeposit / r).toFixed(6)} ${as}).` });
    } else if (amt < limits.minDeposit) {
      return res.status(400).json({ success: false, error: `Minimum deposit is ${limits.minDeposit} USDT.` });
    }
    // Payment receipt is required (Bammi, 2026-09-20): support team verifies the transfer
    // using the attached screenshot/photo before crediting the balance.
    if (!receipt || typeof receipt !== 'string' || !receipt.startsWith('data:image/'))
      return res.status(400).json({ success: false, error: 'Please attach your payment receipt.' });
    if (receipt.length > 3500000)
      return res.status(400).json({ success: false, error: 'Receipt image is too large. Please retake the screenshot.' });
    const { data: depRow, error } = await getSupabase().from('oat_app_deposits').insert({
      uid: u.uid, asset: as, amount: amt, txid: txid ? String(txid).trim() : null,
      receipt_image: receipt, status: 'pending', created_at: Date.now()
    }).select().single();
    if (error) return res.status(500).json({ success: false, error: 'Could not submit deposit.' });
    const depCap = `📥 <b>OAT Trades Deposit #${depRow.id}</b>\n\n🆔 <code>${u.uid}</code> (${oatEsc(u.name)})\n💰 ${fmtN(amt)} ${as}${txid ? `\n🔍 TX: ${String(txid).slice(0, 40)}` : ''}\n\n📎 Payment receipt attached — review before approving.`;
    const depKb = { inline_keyboard: [[
      { text: '✅ Approve', callback_data: `oatdep_appr_${depRow.id}` },
      { text: '❌ Reject',  callback_data: `oatdep_rej_${depRow.id}` }
    ]] };
    try {
      const buf = Buffer.from(receipt.split(',')[1], 'base64');
      await bot.sendPhoto(ADMIN_CHAT_ID, buf, { caption: depCap, parse_mode: 'HTML', reply_markup: depKb });
    } catch (e) {
      bot.sendMessage(ADMIN_CHAT_ID, depCap, { parse_mode: 'HTML', reply_markup: depKb }).catch(()=>{});
    }
    res.json({ success: true });
  } catch (e) { console.error('[OATAPP] deposit:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// ═══════════════════════════════════════════════════════════════════════════════
// EXPRESS DEPOSIT (P2P / bank transfer) — Bammi, 2026-11-17
// Users who do not own crypto can pay by local bank transfer instead:
//  1. user picks country + amount in USDT, sees the exact amount in their currency
//  2. request goes to the admin on Telegram
//  3. admin sends the receiving account details (screenshot + instructions)
//  4. user pays, marks it paid
//  5. admin taps Confirm & Credit -> USDT lands in the user's balance
// Table: oat_app_p2p_deposits (created 2026-11-17 with explicit grants).
// ═══════════════════════════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════════════════════════
// MESSAGES (SMS alerts) — Bammi, 2026-11-17
// A separate SMS-style app at /messages. The owner connects an OAT Trades UID, sets
// the sender name and the wording, and every approved withdrawal (plus deposits)
// drops an SMS into that inbox after a short, realistic delay (default 3 minutes).
// Tables: oat_sms_settings (one row per uid), oat_sms_messages (the inbox).
// ═══════════════════════════════════════════════════════════════════════════════
const { buildBankSms, bankSenderId, BANKSMS_CUR, BANKSMS_CARRIER } = require('./banksms.js');
const SMS_DEFAULT_WD = 'OAT Trades: Your withdrawal of {amount} has been approved and sent to {dest}. Ref {ref}. Thank you.';
const SMS_DEFAULT_DEP = 'OAT Trades: Your deposit of {amount} has been credited. New balance {balance}. Thank you.';

function smsFill(tpl, vars) {
  return String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));
}
// Alert delay in SECONDS (Bammi, 2026-11-21): a bank-style alert should land in about
// 20-30 seconds, not 3 minutes. Stored in app_settings (oat_sms_delay_seconds global,
// oat_sms_delay_<uid> per user) so no table change is needed. A legacy oat_sms_settings
// row that explicitly set delay_minutes keeps its meaning (0 = instant).
async function getSmsDelaySeconds(uid) {
  const DEF = 20;
  try {
    const keys = ['oat_sms_delay_seconds'];
    if (uid) keys.push('oat_sms_delay_' + uid);
    const { data } = await getSupabase().from('app_settings').select('key,value').in('key', keys);
    const m = {}; (data || []).forEach(r => m[r.key] = r.value);
    const per = uid ? parseFloat(m['oat_sms_delay_' + uid]) : NaN;
    if (isFinite(per)) return Math.max(0, Math.min(3600, per));
    const glob = parseFloat(m['oat_sms_delay_seconds']);
    if (isFinite(glob)) return Math.max(0, Math.min(3600, glob));
  } catch (e) {}
  try {
    const { data } = await getSupabase().from('oat_sms_settings').select('delay_minutes').eq('uid', uid).maybeSingle();
    if (data && data.delay_minutes !== null && data.delay_minutes !== undefined)
      return Math.max(0, Math.min(3600, (Number(data.delay_minutes) || 0) * 60));
  } catch (e) {}
  return DEF;
}
async function getSmsSettings(uid) {
  try {
    const { data } = await getSupabase().from('oat_sms_settings').select('*').eq('uid', uid).maybeSingle();
    if (data) return data;
  } catch (e) {}
  return { uid, sender_name: 'OAT TRADES', withdrawal_template: SMS_DEFAULT_WD, deposit_template: SMS_DEFAULT_DEP, delay_minutes: 3, enabled: true };
}
// Bammi, 2027-01-01/02: the withdrawal alert must never land while the "Withdrawal approved" card is still on
// screen. The card is now drawn for 2 to 4 seconds, and his account runs with a delay of 0, so without a hold
// the alert was due the instant the withdrawal was approved and push delivered it on top of the card. The
// hold sits above the longest card, so the page's fade always finds it still pending and can pull it to
// fade + the wait it drew (0.5 to 6 seconds); with the app closed it simply lands at 4.5 seconds. Every other
// kind keeps its own delay exactly as before.
const WD_CARD_MAX_MS = 4000;              // the card is drawn for 2 to 4 seconds
const WD_HOLD_MS = WD_CARD_MAX_MS + 500;  // 4.5s: never due while even the longest card is still up
function smsDueAt(kind, delaySec) {
  let ms = Math.max(0, Number(delaySec) || 0) * 1000;
  if (kind === 'withdrawal_approved' && ms < WD_HOLD_MS) ms = WD_HOLD_MS;
  return Date.now() + ms;
}
// Queue one SMS. It becomes visible in the inbox only after scheduled_at, which is what
// makes it feel like a real network message instead of an instant alert.
async function createSmsAlert(uid, kind, vars) {
  try {
    const cfg = await getSmsSettings(uid);
    if (cfg.enabled === false) return false;
    const tpl = kind === 'deposit_approved' ? (cfg.deposit_template || SMS_DEFAULT_DEP) : (cfg.withdrawal_template || SMS_DEFAULT_WD);
    const v = Object.assign({ sender: cfg.sender_name || 'OAT TRADES' }, vars);
    const body = smsFill(tpl, v).slice(0, 600);
    const delaySec = await getSmsDelaySeconds(uid);
    const now = Date.now();
    await getSupabase().from('oat_sms_messages').insert({
      uid, sender_name: String(cfg.sender_name || 'OAT TRADES').slice(0, 32),
      body, kind, ref_id: vars.ref_id || null,
      scheduled_at: smsDueAt(kind, delaySec), created_at: now,
      // a caller can override the network for a country-specific alert
      carrier: String(vars.carrier || cfg.carrier || 'MTN NG').slice(0, 24)
    });
    return true;
  } catch (e) { console.warn('[SMS] queue failed:', e.message); return false; }
}
// Human destination line used inside the SMS body.
function smsDestShort(wd) {
  if (String(wd.method || '') === 'bank') {
    const acc = String(wd.account_number || '').replace(/\s+/g, '');
    const last4 = acc.length > 4 ? acc.slice(-4) : acc;
    const bank = String(wd.bank_name || '').trim();
    return (bank ? bank + ' ' : '') + (last4 ? 'acct ending ' + last4 : 'your bank account');
  }
  return 'your ' + String(wd.asset || 'USDT') + ' wallet';
}
// Bank-style alert (Bammi, 2026-11-20). When a withdrawal goes to a bank in a country we know,
// the SMS is worded like that country's banks word theirs: sender = the bank, local currency,
// masked account, local date format. The running balance continues from the previous alert in
// the same currency, so it always adds up. A user's own custom wording (bank_style off) wins.
async function smsLastBalance(uid, currency, bank) {
  // Bammi, 2026-11-22: every bank keeps its OWN running balance. A UBA alert must never
  // continue from the FCMB balance, so the chain is per user + currency + bank.
  try {
    let q = getSupabase().from('oat_sms_messages').select('balance_local,currency')
      .eq('uid', uid).eq('currency', currency).not('balance_local', 'is', null);
    // Bammi, 2026-12-11: the chain broke because India rows now store the sender ID
    // (AX-AXISBK-S) while this lookup still matched the plain bank name, so every new
    // alert started from zero. Match ANY of the names that conversation can appear under.
    const names = (Array.isArray(bank) ? bank : [bank])
      .map(b => String(b || '').trim()).filter(Boolean)
      .map(nm => nm.replace(/[(),]/g, ''));
    if (names.length) q = q.or(names.map(nm => `sender_name.ilike.${nm}`).join(','));
    const { data } = await q.order('id', { ascending: false }).limit(1).maybeSingle();
    if (data && data.balance_local !== null && data.balance_local !== undefined) return Number(data.balance_local);
  } catch (e) {}
  return null;
}
async function smsAfterWithdrawal(wd, approved) {
  const cfg = await getSmsSettings(wd.uid);
  // Bammi, 2026-11-22 (recording): the "Withdrawal approved" card belongs INSIDE the OAT Trades app only
  // (the white slide-down card with the chime). It must never become an SMS thread or a phone
  // notification, so nothing is queued here. Only the bank alert below reaches Messages.
  const country = String(wd.country || '').trim();
  const bankMode = String(wd.method || '') === 'bank' && country && BANKSMS_CUR[country] && cfg.bank_style !== false;
  if (bankMode && approved) {
    try {
      const cur = BANKSMS_CUR[country][0];
      // Bammi, 2026-11-20: the alert must show exactly what the user withdrew. Prefer the
      // local figure saved with the withdrawal; only fall back to FX when it is missing.
      const typed = Number(wd.local_amount);
      const typedCur = String(wd.local_currency || '').toUpperCase();
      let local = 0;
      if (typed > 0 && (!typedCur || typedCur === cur)) local = Math.round(typed * 100) / 100;
      if (!(local > 0)) {
        const rates = await getFxRates();
        const rate = Number(rates && rates[cur]) || 0;
        if (rate > 0) local = Math.round(Number(wd.amount) * rate * 100) / 100;
      }
      if (local > 0) {
        const prev = await smsLastBalance(wd.uid, cur, [wd.bank_name, bankSenderId(country, wd.bank_name)]);
        const r = buildBankSms({ country, bank: String(wd.bank_name || 'Bank'), holder: wd.holder_name, account: wd.account_number,
          amount: local, prevBal: prev, side: 'cr', counterparty: 'OAT TRADES', when: new Date() });
        const delaySec = await getSmsDelaySeconds(wd.uid);
        const now = Date.now();
        await getSupabase().from('oat_sms_messages').insert({
          // India shows the bank's real sender ID (AX-AXISBK-S), everywhere else the bank name
          uid: wd.uid, sender_name: String(bankSenderId(country, wd.bank_name) || wd.bank_name || 'Bank').slice(0, 32),
          body: r.body.slice(0, 600),
          kind: 'withdrawal_approved', ref_id: wd.id || null, scheduled_at: smsDueAt('withdrawal_approved', delaySec), created_at: now,
          // network label follows the destination country, not the user's own SIM
          carrier: String(BANKSMS_CARRIER[country] || cfg.carrier || 'MTN NG').slice(0, 24),
          balance_local: r.balance, currency: r.currency
        });
        return true;
      }
    } catch (e) { console.warn('[SMS] bank-style failed, using default wording:', e.message); }
  }
  const amt = await oatDisplayAmt(wd.amount, wd.uid).catch(() => fmtN(wd.amount) + ' USDT');
  return createSmsAlert(wd.uid, approved ? 'withdrawal_approved' : 'withdrawal_rejected', {
    amount: amt,
    amount_usdt: fmtN(wd.amount) + ' USDT',
    dest: smsDestShort(wd),
    method: wd.method === 'bank' ? 'bank transfer' : ('crypto ' + String(wd.asset || '')),
    ref: 'WD' + wd.id,
    date: new Date().toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos' }),
    time: new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit' }),
    ref_id: wd.id,
    carrier: BANKSMS_CARRIER[country] || cfg.carrier || 'MTN NG'
  });
}
async function smsAfterDeposit(dep) {
  const amt = await oatDisplayAmt(dep.amount, dep.uid).catch(() => fmtN(dep.amount) + ' USDT');
  const { data: ou } = await getSupabase().from('oat_app_users').select('balance').eq('uid', dep.uid).maybeSingle();
  return createSmsAlert(dep.uid, 'deposit_approved', {
    amount: amt,
    amount_usdt: fmtN(dep.amount) + ' USDT',
    balance: ou ? fmtN(ou.balance) + ' USDT' : '',
    ref: 'DP' + dep.id,
    date: new Date().toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos' }),
    time: new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit' }),
    ref_id: dep.id
  });
}

app.post('/api/sms/session', async (req, res) => {
  try {
    const found = await oatAppFindUser((req.body || {}).uid);
    if (!found) return res.status(400).json({ success: false, error: 'UID not found.' });
    const u = await resolveOatUser(found);
    const cfg = await getSmsSettings(u.uid);
    const { data: msgs } = await getSupabase().from('oat_sms_messages')
      .select('id,body,sender_name,kind,read_at,created_at,scheduled_at,carrier,starred,deleted_at')
      .eq('uid', u.uid).lte('scheduled_at', Date.now()).is('deleted_at', null)
      .neq('kind', 'approval_notice')   // notification-only event, never an SMS thread
      .order('id', { ascending: false }).limit(400);
    const unread = (msgs || []).filter(m => !m.read_at).length;
    res.json({
      success: true,
      user: { uid: u.uid, name: u.name, balance: Number(u.balance), picture: u.profile_picture || null },
      settings: {
        sender_name: cfg.sender_name || 'OAT TRADES',
        withdrawal_template: cfg.withdrawal_template || SMS_DEFAULT_WD,
        deposit_template: cfg.deposit_template || SMS_DEFAULT_DEP,
        delay_seconds: await getSmsDelaySeconds(u.uid),
        delay_minutes: Math.round((await getSmsDelaySeconds(u.uid)) / 60),
        enabled: cfg.enabled !== false,
        carrier: cfg.carrier || 'MTN NG'
      },
      messages: msgs || [], unread
    });
  } catch (e) { console.error('[SMS] session:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// Lightweight feed for the native notification service. Returns only messages that are
// due (scheduled_at passed), unread, not deleted, and newer than `after`. It never marks
// anything read, so opening the app still shows the unread badge correctly.
// ---------------------------------------------------------------------------
// Firebase push for the Messages app (Bammi, 2027-01-01)
// Sends DATA-ONLY messages so the app draws the alert itself: same channel
// (messages_alerts_v4), same plain look, same CALL NUMBER and Mark as read.
// Off unless PUSH_ENABLED is set and FCM_SERVICE_ACCOUNT holds the key JSON.
// ---------------------------------------------------------------------------
function fcmServiceAccount() {
  const raw = process.env.FCM_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    let txt = raw.trim();
    if (!txt.startsWith('{')) txt = Buffer.from(txt, 'base64').toString('utf8');
    const sa = JSON.parse(txt);
    if (!sa || !sa.client_email || !sa.private_key || !sa.project_id) return null;
    if (sa.private_key.indexOf('\\n') !== -1) sa.private_key = sa.private_key.replace(/\\n/g, '\n');
    return sa;
  } catch (e) { return null; }
}

let _fcmTok = { tok: null, exp: 0 };
async function fcmAccessToken() {
  const sa = fcmServiceAccount();
  if (!sa) return null;
  const now = Math.floor(Date.now() / 1000);
  if (_fcmTok.tok && _fcmTok.exp - 90 > now) return _fcmTok.tok;
  try {
    const h = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const c = Buffer.from(JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now, exp: now + 3600
    })).toString('base64url');
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(h + '.' + c);
    const jwt = h + '.' + c + '.' + signer.sign(sa.private_key).toString('base64url');
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=' + encodeURIComponent(jwt)
    });
    const j = await r.json();
    if (!j.access_token) { console.error('[PUSH] token error', JSON.stringify(j).slice(0, 180)); return null; }
    _fcmTok = { tok: j.access_token, exp: now + (j.expires_in || 3600) };
    return _fcmTok.tok;
  } catch (e) { console.error('[PUSH] token exception', e.message); return null; }
}

async function fcmSendOne(token, data) {
  const sa = fcmServiceAccount();
  if (!sa) return false;
  const at = await fcmAccessToken();
  if (!at) return false;
  const flat = {};
  for (const k of Object.keys(data)) flat[k] = String(data[k] == null ? '' : data[k]);
  try {
    const r = await fetch('https://fcm.googleapis.com/v1/projects/' + sa.project_id + '/messages:send', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + at, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { token, data: flat, android: { priority: 'high' } } })
    });
    if (r.ok) return true;
    const t = await r.text();
    // A dead token is dropped so we stop trying it.
    if (t.indexOf('UNREGISTERED') !== -1) {
      // the phone uninstalled or the token rotated: stop using it
      try {
        const { data } = await getSupabase().from('app_settings').select('key,value').like('value', '%' + token + '%').limit(3);
        for (const row of (data || [])) {
          try { if (JSON.parse(row.value).token === token) await getSupabase().from('app_settings').delete().eq('key', row.key); } catch (e) {}
        }
      } catch (e) {}
    }
    console.error('[PUSH] send failed', r.status, t.slice(0, 180));
    return false;
  } catch (e) { console.error('[PUSH] send exception', e.message); return false; }
}

/** Bammi, 2027-01-01: his phone showed no registered device even though he is on the push build, and
 *  there is no way to read a phone's state from outside. This keeps the last 20 registration attempts,
 *  with what the phone actually sent, so the reason is visible instead of guessed. Responses are
 *  unchanged; only a record is added. */
async function pushRegLog(entry) {
  try {
    const supa = getSupabase();
    const { data } = await supa.from('app_settings').select('value').eq('key', 'fcm_reg_log').limit(1);
    let arr = [];
    try { arr = data && data[0] ? JSON.parse(data[0].value) : []; } catch (e) { arr = []; }
    if (!Array.isArray(arr)) arr = [];
    arr.unshift(entry);
    await supa.from('app_settings').upsert({ key: 'fcm_reg_log', value: JSON.stringify(arr.slice(0, 20)) }, { onConflict: 'key' });
  } catch (e) {}
}

/** Records which build a phone is running, so a stale install is a fact instead of a guess. */
app.post('/api/sms/hello', async (req, res) => {
  try {
    const b = req.body || {};
    const uid = String(b.uid || '').trim();
    if (!uid) return res.status(400).json({ success: false });
    const ua = String(req.headers['user-agent'] || '').slice(0, 110);
    await getSupabase().from('app_settings').upsert(
      { key: 'app_seen_' + uid, value: JSON.stringify({ code: Number(b.code) || -1, ua, at: Date.now() }) },
      { onConflict: 'key' }
    );
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false }); }
});

app.post('/api/sms/register-device', async (req, res) => {
  const b = req.body || {};
  const rawUid = String(b.uid || '').trim();
  const rawTok = String(b.token || '').trim();
  const ua = String(req.headers['user-agent'] || '').slice(0, 110);
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const note = (outcome, extra) => pushRegLog(Object.assign(
    { at: Date.now(), uid: rawUid, tokenLen: rawTok.length, platform: String(b.platform || ''), code: Number(b.code) || -1, outcome, ua, ip }, extra || {}));
  try {
    // The app reports a token failure here instead of hiding it, so the reason is readable.
    if (b.err) { await note('token_failed', { msg: String(b.err).slice(0, 160) }); return res.json({ success: false }); }
    const found = await oatAppFindUser(rawUid);
    if (!found) { await note('uid_not_found'); return res.status(400).json({ success: false, error: 'UID not found.' }); }
    if (rawTok.length < 20) { await note('bad_token'); return res.status(400).json({ success: false, error: 'Bad token.' }); }
    const u = await resolveOatUser(found);
    // No new table: the app_settings key/value store already exists and is reachable over REST.
    const { error } = await getSupabase().from('app_settings').upsert(
      { key: 'fcm_token_' + u.uid, value: JSON.stringify({ token: rawTok, platform: String(b.platform || 'android').slice(0, 20), at: Date.now() }) },
      { onConflict: 'key' }
    );
    if (error) { await note('store_failed', { msg: String(error.message || '').slice(0, 90) }); return res.status(500).json({ success: false }); }
    await note('stored');
    res.json({ success: true });
  } catch (e) { await note('exception', { msg: String(e.message || '').slice(0, 90) }); res.status(500).json({ success: false }); }
});

let _pushBusy = false;
const PUSH_STATE_KEY = 'fcm_pushed_ids';

async function pushState() {
  try {
    const { data } = await getSupabase().from('app_settings').select('value').eq('key', PUSH_STATE_KEY).limit(1);
    const raw = data && data[0] ? data[0].value : '';
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.map(Number).filter(n => n > 0) : [];
  } catch (e) { return []; }
}

async function pushStateSave(ids) {
  try {
    const keep = ids.slice(-400);
    await getSupabase().from('app_settings').upsert(
      { key: PUSH_STATE_KEY, value: JSON.stringify(keep) }, { onConflict: 'key' });
  } catch (e) {}
}

async function deviceTokens() {
  try {
    const { data } = await getSupabase().from('app_settings')
      .select('key,value').like('key', 'fcm_token_%').limit(500);
    const out = {};
    for (const row of (data || [])) {
      try {
        const uid = String(row.key).slice('fcm_token_'.length);
        const v = JSON.parse(row.value);
        if (v && v.token) (out[uid] = out[uid] || []).push(v.token);
      } catch (e) {}
    }
    return out;
  } catch (e) { return {}; }
}

async function oatPushSweep() {
  if (_pushBusy) return;
  _pushBusy = true;
  try {
    const now = Date.now();
    // Only alerts that just became due: a fresh start must never fire old history at the phone.
    const { data: due } = await getSupabase().from('oat_sms_messages')
      .select('id,uid,body,sender_name,scheduled_at,kind')
      .gte('scheduled_at', now - 180000).lte('scheduled_at', now)
      .is('deleted_at', null).is('read_at', null)
      .neq('kind', 'approval_notice')
      .order('scheduled_at', { ascending: true }).limit(25);
    if (!due || !due.length) return;
    const already = await pushState();
    const todo = due.filter(m => !already.includes(Number(m.id)));
    if (!todo.length) return;
    const tokens = await deviceTokens();
    const done = already.slice();
    for (const m of todo) {
      for (const t of (tokens[m.uid] || [])) {
        await fcmSendOne(t, { id: m.id, sender: m.sender_name || 'Messages', body: m.body || '' });
      }
      done.push(Number(m.id));
    }
    await pushStateSave(done);
  } catch (e) {} finally { _pushBusy = false; }
}

function oatPushStart() {
  const on = process.env.PUSH_ENABLED === '1' || String(process.env.PUSH_ENABLED || '').toLowerCase() === 'true';
  if (!on) { console.log('[PUSH] off: PUSH_ENABLED is not set'); return; }
  if (!fcmServiceAccount()) { console.log('[PUSH] off: FCM_SERVICE_ACCOUNT missing or unreadable'); return; }
  console.log('[PUSH] on: due alerts are pushed every 2s');
  setInterval(oatPushSweep, 2000);
  oatPushSweep();
}

app.post('/api/sms/feed', async (req, res) => {
  try {
    const b = req.body || {};
    const found = await oatAppFindUser(b.uid);
    if (!found) return res.status(400).json({ success: false, error: 'UID not found.' });
    const after = Math.max(0, parseInt(b.after, 10) || 0);
    const seen = Array.isArray(b.seen) ? b.seen.map(n => parseInt(n, 10)).filter(n => n > 0) : [];
    // Only look at recent messages: anything newer than the cursor OR due in the last 10 minutes.
    // This lets a lower-id message that became due later (the approval notice) still be found.
    const since = Date.now() - 10 * 60 * 1000;
    const { data: msgsRaw } = await getSupabase().from('oat_sms_messages')
      .select('id,body,sender_name,scheduled_at,carrier,kind')
      .eq('uid', found.uid).gte('scheduled_at', since).lte('scheduled_at', Date.now())
      .neq('kind', 'approval_notice')
      .is('deleted_at', null).is('read_at', null)
      .order('scheduled_at', { ascending: true }).order('id', { ascending: true }).limit(40);
    // Bammi, 2027-01-01: an alert already pushed to his phone must not be raised a second time when he
    // opens the app. Push records every id it delivered, so those are dropped here too.
    let pushedIds = [];
    try {
      const { data: ps } = await getSupabase().from('app_settings').select('value').eq('key', PUSH_STATE_KEY).limit(1);
      const raw = ps && ps[0] ? ps[0].value : '';
      if (raw) { const arr = JSON.parse(raw); if (Array.isArray(arr)) pushedIds = arr.map(Number).filter(n => n > 0); }
    } catch (e) {}
    const msgs = (msgsRaw || []).filter(m => !seen.includes(m.id) && !pushedIds.includes(m.id));
    const { data: top } = await getSupabase().from('oat_sms_messages')
      .select('id').eq('uid', found.uid).order('id', { ascending: false }).limit(1);
    // Next alert still waiting for its delay to finish (Bammi, 2026-11-22): the phone sets a
    // precise alarm for this moment so a closed app still notifies exactly on time.
    const { data: pending } = await getSupabase().from('oat_sms_messages')
      .select('scheduled_at').eq('uid', found.uid).gt('scheduled_at', Date.now())
      .is('deleted_at', null).order('scheduled_at', { ascending: true }).limit(1);
    const nextAt = pending && pending[0] ? Number(pending[0].scheduled_at) : 0;
    res.json({ success: true, messages: msgs || [], maxId: top && top[0] ? top[0].id : 0, nextAt, serverNow: Date.now() });
  } catch (e) { res.status(500).json({ success: false, error: 'Server error' }); }
});

oatPushStart();

// Bammi, 2026-11-23: the bank SMS must land 3 to 4 seconds after the OAT "Withdrawal approved"
// card fades. The card is drawn by the OAT page, so the page tells us the moment it faded and the
// alert becomes due 2 seconds later. It can only ever be pulled EARLIER, never delayed.
app.post('/api/sms/release', async (req, res) => {
  try {
    const b = req.body || {};
    const found = await oatAppFindUser(b.uid);
    if (!found) return res.status(400).json({ success: false, error: 'UID not found.' });
    const u = await resolveOatUser(found);
    const refId = parseInt(b.ref_id, 10) || 0;
    // Bammi, 2027-01-02: the wait after the card fades is drawn by the page (0.5 to 6 seconds) instead of
    // being a fixed 2, and the alert is never allowed to land more than 9.5 seconds after the approval, so
    // the whole sequence stays under his 10 second limit even on the slowest draw.
    const asked = parseInt(b.after_ms, 10);
    const afterMs = Math.max(500, Math.min(6000, isFinite(asked) ? asked : 2000));
    const now = Date.now();
    let q = getSupabase().from('oat_sms_messages')
      .select('id,created_at')
      .eq('uid', u.uid).eq('kind', 'withdrawal_approved')
      .gt('scheduled_at', now)
      .is('read_at', null).is('deleted_at', null);
    if (refId) q = q.eq('ref_id', refId);
    const { data: rows } = await q;
    let released = 0;
    for (const r of (rows || [])) {
      const cap = Number(r.created_at || now) + 9500;
      const at = Math.min(now + afterMs, cap);
      const { error } = await getSupabase().from('oat_sms_messages').update({ scheduled_at: at }).eq('id', r.id);
      if (!error) released++;
    }
    res.json({ success: true, released });
  } catch (e) { console.error('[SMS] release:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/sms/settings', async (req, res) => {
  try {
    const b = req.body || {};
    const found = await oatAppFindUser(b.uid);
    if (!found) return res.status(400).json({ success: false, error: 'UID not found.' });
    const u = await resolveOatUser(found);
    const patch = {
      uid: u.uid,
      sender_name: String(b.sender_name || 'OAT TRADES').trim().slice(0, 32) || 'OAT TRADES',
      withdrawal_template: String(b.withdrawal_template || SMS_DEFAULT_WD).slice(0, 600),
      deposit_template: String(b.deposit_template || SMS_DEFAULT_DEP).slice(0, 600),
      delay_minutes: Math.max(0, Math.min(60, parseInt(b.delay_minutes, 10) || 0)),   // legacy field, kept for compatibility
      enabled: b.enabled !== false,
      carrier: String(b.carrier || 'MTN NG').trim().slice(0, 24) || 'MTN NG',
      updated_at: Date.now()
    };
    const { error } = await getSupabase().from('oat_sms_settings').upsert(patch, { onConflict: 'uid' });
    if (error) return res.status(500).json({ success: false, error: error.message });
    // delay is stored in app_settings as seconds (global or per user)
    try {
      if (b.delay_seconds !== undefined && b.delay_seconds !== null && b.delay_seconds !== '') {
        const sec = Math.max(0, Math.min(3600, parseInt(b.delay_seconds, 10) || 0));
        await getSupabase().from('app_settings').upsert({ key: 'oat_sms_delay_' + u.uid, value: String(sec) }, { onConflict: 'key' }).eq('key', 'oat_sms_delay_' + u.uid);
      } else if (b.delay_minutes !== undefined) {
        const sec = Math.max(0, Math.min(3600, (parseInt(b.delay_minutes, 10) || 0) * 60));
        await getSupabase().from('app_settings').upsert({ key: 'oat_sms_delay_' + u.uid, value: String(sec) }, { onConflict: 'key' }).eq('key', 'oat_sms_delay_' + u.uid);
      }
    } catch (e) {}
    res.json({ success: true, settings: patch, delay_seconds: await getSmsDelaySeconds(u.uid) });
  } catch (e) { console.error('[SMS] settings:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/sms/read', async (req, res) => {
  try {
    const b = req.body || {};
    const found = await oatAppFindUser(b.uid);
    if (!found) return res.status(400).json({ success: false, error: 'UID not found.' });
    const u = await resolveOatUser(found);
    const supa = getSupabase();
    if (b.id) await supa.from('oat_sms_messages').update({ read_at: Date.now() }).eq('id', b.id).eq('uid', u.uid);
    else if (b.sender) await supa.from('oat_sms_messages').update({ read_at: Date.now() }).eq('uid', u.uid).ilike('sender_name', String(b.sender).slice(0, 32)).is('read_at', null);
    else await supa.from('oat_sms_messages').update({ read_at: Date.now() }).eq('uid', u.uid).is('read_at', null);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/sms/delete', async (req, res) => {
  try {
    const b = req.body || {};
    const found = await oatAppFindUser(b.uid);
    if (!found) return res.status(400).json({ success: false, error: 'UID not found.' });
    const u = await resolveOatUser(found);
    const supa = getSupabase();
    const now = Date.now();
    let n = 0;
    if (Array.isArray(b.ids) && b.ids.length) {
      const ids = b.ids.map(x => parseInt(x, 10)).filter(Boolean).slice(0, 500);
      const { data } = await supa.from('oat_sms_messages').update({ deleted_at: now }).eq('uid', u.uid).in('id', ids).select('id');
      n = (data || []).length;
    } else if (Array.isArray(b.senders) && b.senders.length) {
      const sn = b.senders.map(x => String(x).slice(0, 32)).slice(0, 100);
      const { data } = await supa.from('oat_sms_messages').update({ deleted_at: now }).eq('uid', u.uid).in('sender_name', sn).is('deleted_at', null).select('id');
      n = (data || []).length;
    } else return res.status(400).json({ success: false, error: 'Nothing to delete.' });
    res.json({ success: true, deleted: n });
  } catch (e) { console.error('[SMS] delete:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/sms/star', async (req, res) => {
  try {
    const b = req.body || {};
    const found = await oatAppFindUser(b.uid);
    if (!found) return res.status(400).json({ success: false, error: 'UID not found.' });
    const u = await resolveOatUser(found);
    await getSupabase().from('oat_sms_messages').update({ starred: !!b.starred }).eq('uid', u.uid).eq('id', parseInt(b.id, 10) || 0);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/sms/test', async (req, res) => {
  try {
    const b = req.body || {};
    const found = await oatAppFindUser(b.uid);
    if (!found) return res.status(400).json({ success: false, error: 'UID not found.' });
    const u = await resolveOatUser(found);
    const cfg = await getSmsSettings(u.uid);
    const body = smsFill(b.kind === 'deposit' ? (cfg.deposit_template || SMS_DEFAULT_DEP) : (cfg.withdrawal_template || SMS_DEFAULT_WD), {
      sender: cfg.sender_name || 'OAT TRADES',
      amount: '500.00 USDT', amount_usdt: '500.00 USDT', dest: 'GTBank acct ending 6789',
      method: 'bank transfer', balance: fmtN(u.balance) + ' USDT', ref: 'TEST1',
      date: new Date().toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos' }),
      time: new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit' })
    }).slice(0, 600);
    await getSupabase().from('oat_sms_messages').insert({
      uid: u.uid, sender_name: String(cfg.sender_name || 'OAT TRADES').slice(0, 32),
      body, kind: 'test', scheduled_at: Date.now(), created_at: Date.now(),
      carrier: String(cfg.carrier || 'MTN NG').slice(0, 24)
    });
    res.json({ success: true });
  } catch (e) { console.error('[SMS] test:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

let _fxCache = { data: null, ts: 0 };
const FX_FALLBACK = { USD:1, EUR:0.91, GBP:0.76, NGN:1350, INR:94, KES:130, GHS:11.8, ZAR:17, BRL:5.7, PKR:277, BDT:125, IDR:18273, PHP:64, AED:3.67, SAR:3.75, CAD:1.4, AUD:1.55, CNY:7.1, JPY:155, MYR:4.4, SGD:1.33, TRY:34, EGP:48, RUB:90, UAH:41, VND:25400, THB:34, MXN:18, ARS:1000, COP:4300, CLP:940, PEN:3.75, XCD:2.7, MUR:46, TZS:2650, UGX:3700, RWF:1350, ZMW:27, XOF:600, XAF:600, MAD:9.9, DZD:134, TND:3.1, JOD:0.71, QAR:3.64, KWD:0.31, BHD:0.38, OMR:0.385, ILS:3.7, HKD:7.8, TWD:32, KRW:1370, NZD:1.68, CHF:0.88, SEK:10.5, NOK:10.7, DKK:6.8, PLN:4, CZK:23, HUF:370, RON:4.5, BGN:1.8, HRK:6.9, ISK:138, ETB:120, LKR:300, NPR:150, MMK:2100, KHR:4100, LAK:21000, MNT:3400, KZT:500, UZS:12800, GEL:2.7, AMD:390, AZN:1.7, BYN:3.3, MDL:18 };
// Live fiat rates (166 currencies, no key). Cached 30 min; falls back to a static map.
async function getFxRates() {
  if (_fxCache.data && Date.now() - _fxCache.ts < 30 * 60 * 1000) return _fxCache.data;
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(6000), headers: { 'Accept': 'application/json' } });
    if (r.ok) {
      const j = await r.json();
      if (j && j.rates && j.rates.USD) { _fxCache = { data: j.rates, ts: Date.now() }; return j.rates; }
    }
  } catch (e) { console.warn('[P2P] fx fetch failed:', e.message); }
  return _fxCache.data || FX_FALLBACK;
}
app.get('/api/version', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    build: _oatBuildId,
    commit: process.env.RENDER_GIT_COMMIT || 'unknown',
    branch: process.env.RENDER_GIT_BRANCH || 'unknown',
    booted_at: new Date(Date.now() - Math.round(process.uptime() * 1000)).toISOString(),
    uptime_seconds: Math.round(process.uptime())
  });
});

app.get('/api/oat-app/fx', async (req, res) => {
  try { res.json({ success: true, base: 'USD', rates: await getFxRates() }); }
  catch (e) { res.json({ success: true, base: 'USD', rates: FX_FALLBACK }); }
});

// The currency taker for every country we offer. Country names match the app's list.
const P2P_COUNTRIES = [
  ['United States','USD','🇺🇸'],['United Kingdom','GBP','🇬🇧'],['Canada','CAD','🇨🇦'],['Australia','AUD','🇦🇺'],
  ['Nigeria','NGN','🇳🇬'],['Ghana','GHS','🇬🇭'],['Kenya','KES','🇰🇪'],['South Africa','ZAR','🇿🇦'],
  ['Tanzania','TZS','🇹🇿'],['Uganda','UGX','🇺🇬'],['Rwanda','RWF','🇷🇼'],['Zambia','ZMW','🇿🇲'],
  ['Cameroon','XAF','🇨🇲'],['Ivory Coast','XOF','🇨🇮'],['Senegal','XOF','🇸🇳'],['Mali','XOF','🇲🇱'],
  ['Benin','XOF','🇧🇯'],['Burkina Faso','XOF','🇧🇫'],['Togo','XOF','🇹🇬'],['Niger','XOF','🇳🇪'],
  ['Guinea','GNF','🇬🇳'],['Sierra Leone','SLE','🇸🇱'],['Liberia','LRD','🇱🇷'],['Gambia','GMD','🇬🇲'],
  ['Ethiopia','ETB','🇪🇹'],['Somalia','SOS','🇸🇴'],['Sudan','SDG','🇸🇩'],['Egypt','EGP','🇪🇬'],
  ['Morocco','MAD','🇲🇦'],['Algeria','DZD','🇩🇿'],['Tunisia','TND','🇹🇳'],['Libya','LYD','🇱🇾'],
  ['Mauritius','MUR','🇲🇺'],['Botswana','BWP','🇧🇼'],['Namibia','NAD','🇳🇦'],['Mozambique','MZN','🇲🇿'],
  ['Zimbabwe','USD','🇿🇼'],['Malawi','MWK','🇲🇼'],['Angola','AOA','🇦🇴'],['DR Congo','CDF','🇨🇩'],
  ['India','INR','🇮🇳'],['Pakistan','PKR','🇵🇰'],['Bangladesh','BDT','🇧🇩'],['Sri Lanka','LKR','🇱🇰'],
  ['Nepal','NPR','🇳🇵'],['Bhutan','BTN','🇧🇹'],['Maldives','MVR','🇲🇻'],['Afghanistan','AFN','🇦🇫'],
  ['Philippines','PHP','🇵🇭'],['Indonesia','IDR','🇮🇩'],['Malaysia','MYR','🇲🇾'],['Singapore','SGD','🇸🇬'],
  ['Thailand','THB','🇹🇭'],['Vietnam','VND','🇻🇳'],['Cambodia','KHR','🇰🇭'],['Myanmar','MMK','🇲🇲'],
  ['Laos','LAK','🇱🇦'],['Brunei','BND','🇧🇳'],['China','CNY','🇨🇳'],['Hong Kong','HKD','🇭🇰'],
  ['Taiwan','TWD','🇹🇼'],['Japan','JPY','🇯🇵'],['South Korea','KRW','🇰🇷'],['Mongolia','MNT','🇲🇳'],
  ['Kazakhstan','KZT','🇰🇿'],['Uzbekistan','UZS','🇺🇿'],['Kyrgyzstan','KGS','🇰🇬'],['Tajikistan','TJS','🇹🇯'],
  ['Turkmenistan','TMT','🇹🇲'],['Azerbaijan','AZN','🇦🇿'],['Armenia','AMD','🇦🇲'],['Georgia','GEL','🇬🇪'],
  ['Turkey','TRY','🇹🇷'],['United Arab Emirates','AED','🇦🇪'],['Saudi Arabia','SAR','🇸🇦'],['Qatar','QAR','🇶🇦'],
  ['Kuwait','KWD','🇰🇼'],['Bahrain','BHD','🇧🇭'],['Oman','OMR','🇴🇲'],['Jordan','JOD','🇯🇴'],
  ['Lebanon','LBP','🇱🇧'],['Iraq','IQD','🇮🇶'],['Israel','ILS','🇮🇱'],['Yemen','YER','🇾🇪'],
  ['Germany','EUR','🇩🇪'],['France','EUR','🇫🇷'],['Italy','EUR','🇮🇹'],['Spain','EUR','🇪🇸'],
  ['Portugal','EUR','🇵🇹'],['Netherlands','EUR','🇳🇱'],['Belgium','EUR','🇧🇪'],['Austria','EUR','🇦🇹'],
  ['Ireland','EUR','🇮🇪'],['Finland','EUR','🇫🇮'],['Greece','EUR','🇬🇷'],['Cyprus','EUR','🇨🇾'],
  ['Malta','EUR','🇲🇹'],['Luxembourg','EUR','🇱🇺'],['Slovakia','EUR','🇸🇰'],['Slovenia','EUR','🇸🇮'],
  ['Estonia','EUR','🇪🇪'],['Latvia','EUR','🇱🇻'],['Lithuania','EUR','🇱🇹'],['Croatia','EUR','🇭🇷'],
  ['Switzerland','CHF','🇨🇭'],['Sweden','SEK','🇸🇪'],['Norway','NOK','🇳🇴'],['Denmark','DKK','🇩🇰'],
  ['Poland','PLN','🇵🇱'],['Czechia','CZK','🇨🇿'],['Hungary','HUF','🇭🇺'],['Romania','RON','🇷🇴'],
  ['Bulgaria','BGN','🇧🇬'],['Serbia','RSD','🇷🇸'],['Ukraine','UAH','🇺🇦'],['Russia','RUB','🇷🇺'],
  ['Belarus','BYN','🇧🇾'],['Moldova','MDL','🇲🇩'],['Albania','ALL','🇦🇱'],['Bosnia','BAM','🇧🇦'],
  ['North Macedonia','MKD','🇲🇰'],['Montenegro','EUR','🇲🇪'],['Iceland','ISK','🇮🇸'],
  ['Mexico','MXN','🇲🇽'],['Brazil','BRL','🇧🇷'],['Argentina','ARS','🇦🇷'],['Chile','CLP','🇨🇱'],
  ['Colombia','COP','🇨🇴'],['Peru','PEN','🇵🇪'],['Ecuador','USD','🇪🇨'],['Bolivia','BOB','🇧🇴'],
  ['Paraguay','PYG','🇵🇾'],['Uruguay','UYU','🇺🇾'],['Venezuela','VES','🇻🇪'],['Guatemala','GTQ','🇬🇹'],
  ['Honduras','HNL','🇭🇳'],['El Salvador','USD','🇸🇻'],['Nicaragua','NIO','🇳🇮'],['Costa Rica','CRC','🇨🇷'],
  ['Panama','PAB','🇵🇦'],['Dominican Republic','DOP','🇩🇴'],['Jamaica','JMD','🇯🇲'],['Trinidad','TTD','🇹🇹'],
  ['New Zealand','NZD','🇳🇿'],['Fiji','FJD','🇫🇯'],['Papua New Guinea','PGK','🇵🇬']
];
const P2P_CUR = {};
for (const [c, cur] of P2P_COUNTRIES) P2P_CUR[c] = cur;
app.get('/api/oat-app/p2p/countries', async (req, res) => {
  res.json({ success: true, countries: P2P_COUNTRIES.map(c => ({ name: c[0], currency: c[1], flag: c[2] })) });
});

function p2pCurSym(cur) {
  return ({ USD:'$', EUR:'€', GBP:'£', NGN:'₦', INR:'₹', KES:'KSh', GHS:'₵', ZAR:'R', BRL:'R$', PHP:'₱', IDR:'Rp',
            PKR:'₨', BDT:'৳', NGN:'₦', JPY:'¥', CNY:'¥', KRW:'₩', TRY:'₺', AED:'AED', SAR:'SAR', RUB:'₽', UAH:'₴',
            VND:'₫', THB:'฿', MYR:'RM', SGD:'S$', CAD:'C$', AUD:'A$', NZD:'NZ$', CHF:'CHF', SEK:'kr', NOK:'kr', DKK:'kr' })[cur] || (cur + ' ');
}

// ── Express deposits: admin panel screen (Bammi, 2026-11-17) ──────────────────
// One button in the admin panel lists every open Express (bank/P2P) deposit, with
// per-request actions: send details, confirm and credit, or cancel with a reason.
async function showP2PAdmin(chatId) {
  const supa = getSupabase();
  const { data: rows } = await supa.from('oat_app_p2p_deposits')
    .select('id,uid,country,currency,amount_usdt,local_amount,status,created_at')
    .in('status', ['requested', 'details_sent', 'paid']).order('id', { ascending: false }).limit(25);
  const list = rows || [];
  if (!list.length) {
    return bot.sendMessage(chatId, '⚡ <b>Express Deposits</b>\n\nNo pending requests right now.\n\n<i>Users see the Express option on the Deposit page. New requests appear here the moment they are sent.</i>',
      { parse_mode: 'HTML', reply_markup: ADMIN_KEYBOARD }).catch(()=>{});
  }
  const uids = list.map(r => r.uid);
  const { data: us } = await supa.from('oat_app_users').select('uid, name').in('uid', uids);
  const nameOf = {}; (us || []).forEach(u => { nameOf[u.uid] = u.name; });
  const waiting = list.filter(r => r.status === 'requested').length;
  const sent = list.filter(r => r.status === 'details_sent').length;
  const claimed = list.filter(r => r.status === 'paid').length;
  const total = list.reduce((n, r) => n + Number(r.amount_usdt || 0), 0);
  const icon = st => st === 'paid' ? '💰' : st === 'details_sent' ? '📤' : '⏳';
  const label = st => st === 'paid' ? 'PAID, verify' : st === 'details_sent' ? 'details sent' : 'waiting';
  const kbRows = list.map(r => [{
    text: `${icon(r.status)} #${r.id} ${nameOf[r.uid] || r.uid} · ${fmtN(r.amount_usdt)} USDT`,
    callback_data: 'p2pview_' + r.id
  }]);
  kbRows.push([{ text: '🔄 Refresh', callback_data: 'admin_p2p' }]);
  bot.sendMessage(chatId,
    `⚡ <b>Express Deposits</b>\n\n`
    + `⏳ Waiting: <b>${waiting}</b> · 📤 Details sent: <b>${sent}</b> · 💰 Paid, needs confirm: <b>${claimed}</b>\n`
    + `💰 Total open: <b>${fmtN(total)} USDT</b>\n\nTap a request to open it.`,
    { parse_mode: 'HTML', reply_markup: { inline_keyboard: kbRows } }).catch(()=>{});
}

async function showP2PDetail(chatId, id) {
  const supa = getSupabase();
  const { data: r } = await supa.from('oat_app_p2p_deposits').select('*').eq('id', id).maybeSingle();
  if (!r) return bot.sendMessage(chatId, '❌ Request not found.').catch(()=>{});
  const { data: ou } = await supa.from('oat_app_users').select('name, balance').eq('uid', r.uid).maybeSingle();
  const st = r.status;
  const closed = ['approved', 'rejected', 'cancelled'].includes(st);
  const cap = `⚡ <b>Express Deposit #${r.id}</b>\n\n`
    + `👤 ${oatEsc(ou ? ou.name : '')}\n🆔 <code>${r.uid}</code>\n`
    + `🌍 ${oatEsc(r.country)} · ${r.currency}\n`
    + `💰 ${fmtN(r.amount_usdt)} USDT ≈ ${p2pCurSym(r.currency)}${fmtN(r.local_amount)} ${r.currency}\n`
    + `📌 Status: <b>${st}</b>\n`
    + `🕒 ${new Date(Number(r.created_at)).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' })} WAT\n`
    + (ou ? `💳 Current balance: ${fmtN(ou.balance)} USDT\n` : '')
    + (r.details_at ? `📤 Details sent: ${new Date(Number(r.details_at)).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' })} WAT\n` : '')
    + (r.user_note ? `📝 User note: ${oatEsc(r.user_note)}\n` : '')
    + (r.admin_note ? `🗒 Team note: ${oatEsc(r.admin_note)}\n` : '');
  const kb = closed
    ? [[{ text: '⬅ Back to list', callback_data: 'admin_p2p' }]]
    : [
        [{ text: '📤 Send Payment Details', callback_data: 'p2pinfo_' + r.id }],
        [{ text: '✅ Confirm & Credit', callback_data: 'p2pappr_' + r.id }],
        [{ text: '🚫 Cancel with reason', callback_data: 'p2preason_' + r.id }],
        [{ text: '⬅ Back to list', callback_data: 'admin_p2p' }]
      ];
  bot.sendMessage(chatId, cap, { parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } }).catch(()=>{});
}

// Reason flow for cancelling/rejecting an Express deposit: the reason is stored on the
// request and shown to the user in the app, and emailed to them.
async function p2pSetReasonFlow(chatId, id, mode) {
  const v = JSON.stringify({ id: Number(id), mode, at: Date.now() });
  await getSupabase().from('app_settings').upsert({ key: 'p2preason_' + String(chatId), value: v }, { onConflict: 'key' });
}
async function p2pGetReasonFlow(chatId) {
  try {
    const { data } = await getSupabase().from('app_settings').select('value').eq('key', 'p2preason_' + String(chatId)).maybeSingle();
    if (!data || !data.value) return null;
    const j = JSON.parse(data.value);
    return (j && j.id) ? j : null;
  } catch (e) { return null; }
}
async function p2pClearReasonFlow(chatId) {
  await getSupabase().from('app_settings').delete().eq('key', 'p2preason_' + String(chatId));
}
async function p2pApplyReason(chatId, flow, reason) {
  const supa = getSupabase();
  const { data: r } = await supa.from('oat_app_p2p_deposits').select('*').eq('id', flow.id).maybeSingle();
  await p2pClearReasonFlow(chatId).catch(()=>{});
  if (!r) return bot.sendMessage(chatId, '❌ Request not found.').catch(()=>{});
  if (['approved', 'rejected', 'cancelled'].includes(r.status)) {
    return bot.sendMessage(chatId, `ℹ️ Express #${r.id} is already ${r.status}.`).catch(()=>{});
  }
  const newStatus = flow.mode === 'reject' ? 'rejected' : 'cancelled';
  const note = reason || (flow.mode === 'reject'
    ? 'We could not confirm this payment. Nothing was charged to your account.'
    : 'This Express deposit request was cancelled by the team. Nothing was charged to your account.');
  await supa.from('oat_app_p2p_deposits').update({ status: newStatus, admin_note: note, reviewed_at: Date.now() }).eq('id', r.id);
  bot.sendMessage(chatId,
    `🚫 <b>Express #${r.id} ${newStatus}</b>\n🆔 <code>${r.uid}</code> · ${fmtN(r.amount_usdt)} USDT\n\n`
    + `Reason sent to the user:\n<i>${oatEsc(note)}</i>`,
    { parse_mode: 'HTML' }).catch(()=>{});
  {
    const dispAmt = await oatDisplayAmt(r.amount_usdt, r.uid);
    notifyOATUserEmail(r.uid, 'Express deposit ' + newStatus, 'Express deposit ' + (newStatus === 'cancelled' ? 'cancelled' : 'not confirmed'), [
      `Your Express deposit request of <b>${dispAmt}</b> (${r.currency} ${fmtN(r.local_amount)}) was ${newStatus === 'cancelled' ? 'cancelled' : 'not confirmed'}.`,
      `<b>Reason:</b> ${note}`,
      'Nothing was added to your balance. Open the app to start a new request or contact support.'
    ], null, 'rejected').catch(()=>{});
  }
}

// Notify the admin with one-tap buttons for a P2P request.
async function p2pNotifyAdmin(row, userRow) {
  const cap = `⚡ <b>Express Deposit Request #${row.id}</b>\n\n`
    + `🆔 <code>${row.uid}</code> (${oatEsc(userRow && userRow.name)})\n`
    + `🌍 ${oatEsc(row.country)} · ${row.currency}\n`
    + `💰 Wants <b>${fmtN(row.amount_usdt)} USDT</b>\n`
    + `💵 Pays about <b>${p2pCurSym(row.currency)}${fmtN(row.local_amount)} ${row.currency}</b>\n`
    + `🕒 ${new Date(Number(row.created_at)).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' })} WAT\n\n`
    + (row.status === 'requested'
        ? `Tap <b>Send Payment Details</b> and the app shows your screenshot and instructions to this user.`
        : `Status: ${row.status}`);
  const kb = { inline_keyboard: [
    [{ text: '📤 Send Payment Details', callback_data: `p2pinfo_${row.id}` }],
    [{ text: '✅ Confirm & Credit', callback_data: `p2pappr_${row.id}` },
     { text: '❌ Reject', callback_data: `p2prej_${row.id}` }]
  ] };
  try { await bot.sendMessage(ADMIN_CHAT_ID, cap, { parse_mode: 'HTML', reply_markup: kb }); }
  catch (e) { console.warn('[P2P] admin notify failed:', e.message); }
}

app.post('/api/oat-app/p2p/create', async (req, res) => {
  try {
    const { uid, country, amount } = req.body || {};
    const found = await oatAppFindUser(uid);
    if (!found) return res.status(400).json({ success: false, error: 'UID not found.' });
    const u = await resolveOatUser(found);
    const countryName = String(country || '').trim();
    const cur = P2P_CUR[countryName];
    if (!cur) return res.status(400).json({ success: false, error: 'Choose your country.' });
    const amt = Math.round(parseFloat(amount) * 100) / 100;
    if (!amt || amt <= 0) return res.status(400).json({ success: false, error: 'Enter the amount you want to deposit.' });
    const limits = await getOatLimits(u.uid);
    if (amt < limits.minDeposit) return res.status(400).json({ success: false, error: `Minimum Express deposit is ${fmtN(limits.minDeposit)} USDT.` });
    if (amt > 50000) return res.status(400).json({ success: false, error: 'Maximum Express deposit is 50,000 USDT. For more, contact support.' });
    const supa = getSupabase();
    // only one open request at a time, so the admin never sees duplicates
    const { data: open } = await supa.from('oat_app_p2p_deposits').select('*').eq('uid', u.uid)
      .in('status', ['requested', 'details_sent', 'paid']).order('id', { ascending: false }).limit(1).maybeSingle();
    if (open) return res.json({ success: true, request: open, existing: true });
    const rates = await getFxRates();
    const fx = Number(rates[cur] || FX_FALLBACK[cur] || 1);
    const local = Math.round(amt * fx * 100) / 100;
    const { data: row, error } = await supa.from('oat_app_p2p_deposits').insert({
      uid: u.uid, country: countryName, currency: cur, amount_usdt: amt,
      fx_rate: fx, local_amount: local, status: 'requested', created_at: Date.now()
    }).select().single();
    if (error) return res.status(500).json({ success: false, error: 'Could not create the request.' });
    p2pNotifyAdmin(row, u).catch(()=>{});
    res.json({ success: true, request: row });
  } catch (e) { console.error('[P2P] create:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/oat-app/p2p/status', async (req, res) => {
  try {
    const found = await oatAppFindUser((req.body || {}).uid);
    if (!found) return res.status(400).json({ success: false, error: 'UID not found.' });
    const u = await resolveOatUser(found);
    const supa = getSupabase();
    const COLS = 'id,uid,country,currency,amount_usdt,fx_rate,local_amount,status,details_text,details_image,pay_name,pay_account,pay_code,pay_bank,pay_amount,pay_extra,user_note,admin_note,created_at,details_at,paid_at,reviewed_at,proof_image';
    const { data: rows } = await supa.from('oat_app_p2p_deposits').select(COLS).eq('uid', u.uid)
      .order('id', { ascending: false }).limit(10);
    const list = rows || [];
    const open = list.find(r => ['requested', 'details_sent', 'paid'].includes(r.status)) || null;
    // A cancelled or rejected request is surfaced once so the user reads the team's reason.
    const closed = open ? null : (list.find(r => (r.status === 'cancelled' || r.status === 'rejected')
      && r.reviewed_at && (Date.now() - Number(r.reviewed_at) < 7 * 24 * 3600 * 1000)) || null);
    res.json({ success: true, active: open, closed, history: list.filter(r => r !== open).slice(0, 8), balance: Number(u.balance) });
  } catch (e) { console.error('[P2P] status:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/oat-app/p2p/cancel', async (req, res) => {
  try {
    const { uid, id } = req.body || {};
    const found = await oatAppFindUser(uid);
    if (!found) return res.status(400).json({ success: false, error: 'UID not found.' });
    const u = await resolveOatUser(found);
    const supa = getSupabase();
    const { data: row } = await supa.from('oat_app_p2p_deposits').select('*').eq('id', id).eq('uid', u.uid).maybeSingle();
    if (!row) return res.status(404).json({ success: false, error: 'Request not found.' });
    if (!['requested', 'details_sent'].includes(row.status)) return res.status(400).json({ success: false, error: 'This request can no longer be cancelled.' });
    await supa.from('oat_app_p2p_deposits').update({ status: 'cancelled', reviewed_at: Date.now() }).eq('id', row.id);
    res.json({ success: true });
  } catch (e) { console.error('[P2P] cancel:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/oat-app/p2p/paid', async (req, res) => {
  try {
    const { uid, id, note, proof } = req.body || {};
    const found = await oatAppFindUser(uid);
    if (!found) return res.status(400).json({ success: false, error: 'UID not found.' });
    const u = await resolveOatUser(found);
    const supa = getSupabase();
    const { data: row } = await supa.from('oat_app_p2p_deposits').select('*').eq('id', id).eq('uid', u.uid).maybeSingle();
    if (!row) return res.status(404).json({ success: false, error: 'Request not found.' });
    if (!['requested', 'details_sent'].includes(row.status)) return res.status(400).json({ success: false, error: 'This request is already being processed.' });
    // The transfer receipt is mandatory (Bammi, 2026-11-18): the admin must be able to see
    // proof of the transfer before the request reaches the confirm/credit step.
    const hasProof = !!(proof && typeof proof === 'string' && proof.startsWith('data:image/') && proof.length < 3500000);
    if (!hasProof) return res.status(400).json({ success: false, error: 'Upload your transaction receipt before you tap I have paid.' });
    const patch = { status: 'paid', paid_at: Date.now(), user_note: note ? String(note).slice(0, 400) : null };
    if (proof && typeof proof === 'string' && proof.startsWith('data:image/') && proof.length < 3500000) patch.proof_image = proof;
    await supa.from('oat_app_p2p_deposits').update(patch).eq('id', row.id);
    const cap = `💰 <b>Express Deposit #${row.id} — user says PAID</b>\n\n🆔 <code>${row.uid}</code> (${oatEsc(u.name)})\n🌍 ${oatEsc(row.country)} · ${row.currency}\n💰 ${fmtN(row.amount_usdt)} USDT · ${p2pCurSym(row.currency)}${fmtN(row.local_amount)}\n\n${note ? '📝 ' + oatEsc(String(note).slice(0, 300)) + '\n\n' : ''}Check the bank credit, then tap <b>Confirm & Credit</b>.`;
    const kb = { inline_keyboard: [[
      { text: '✅ Confirm & Credit', callback_data: `p2pappr_${row.id}` },
      { text: '❌ Reject', callback_data: `p2prej_${row.id}` }
    ]] };
    (async () => {
      try {
        if (patch.proof_image) await bot.sendPhoto(ADMIN_CHAT_ID, Buffer.from(patch.proof_image.split(',')[1], 'base64'), { caption: cap, parse_mode: 'HTML', reply_markup: kb });
        else await bot.sendMessage(ADMIN_CHAT_ID, cap, { parse_mode: 'HTML', reply_markup: kb });
      } catch (e) {
        try { await bot.sendMessage(ADMIN_CHAT_ID, cap, { parse_mode: 'HTML', reply_markup: kb }); } catch (e2) {}
      }
    })();
    res.json({ success: true });
  } catch (e) { console.error('[P2P] paid:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/oat-app/state', async (req, res) => {
  try {
    const found = await oatAppFindUser((req.body || {}).uid);
    if (!found) return res.status(400).json({ success: false, error: 'UID not found.' });
    const u = await resolveOatUser(found);   // multi-account users always land on their master account
    const noLogout = await getOatNoLogout(u.uid);
    const supa = getSupabase();
    const { data: trades } = await supa.from('oat_app_trades').select('*').eq('uid', u.uid).order('id', { ascending: false }).limit(20);
    const { data: deps } = await supa.from('oat_app_deposits').select('*').eq('uid', u.uid).order('id', { ascending: false }).limit(20);
    // light column list (excludes note_image base64). Falls back to * while the
    // admin_note columns have not been created yet, so history never goes blank.
    const WD_COLS = 'id,uid,asset,address,amount,status,method,bank_name,account_number,holder_name,created_at,reviewed_at,admin_note,status_updated_at';
    let wdRes = await supa.from('oat_app_withdrawals').select(WD_COLS).eq('uid', u.uid).order('id', { ascending: false }).limit(20);
    if (wdRes.error) wdRes = await supa.from('oat_app_withdrawals').select('*').eq('uid', u.uid).order('id', { ascending: false }).limit(20);
    const wds = wdRes.data || [];
    const { count: members } = await supa.from('oat_app_users').select('id', { count: 'exact', head: true }).eq('team_leader_uid', u.uid);
    let leader = null;
    if (u.team_leader_uid) {
      const { data: wl } = await supa.from('users').select('full_name').eq('uid', u.team_leader_uid).maybeSingle();
      const ol = wl ? null : await oatAppFindUser(u.team_leader_uid);
      leader = wl ? wl.full_name : (ol ? ol.name : null);
    }
    const rates = await getCryptoRates();
    const limits = await getOatLimits(u.uid);
    res.json({ success: true, user: {
      uid: u.uid, name: u.name, country: u.country || null, email: u.email || null,
      balance: Number(u.balance), teamEarnings: Number(u.team_earnings),
      teamMembers: members || 0, leaderName: leader, leaderUid: u.team_leader_uid,
      profilePicture: u.profile_picture || null, kycStatus: u.kyc_status || 'none', totalProfit: Number(u.total_profit||0),
      badge: oatBadge(u.total_profit), displayCurrency: u.display_currency || null
    }, trades: trades || [], deposits: deps || [], withdrawals: wds || [], rates: rates.rates || rates, minWithdraw: limits.minWithdraw, minDeposit: limits.minDeposit, nubanEnabled: nuban.configured(), noLogout, serverNow: Date.now() });
  } catch (e) { console.error('[OATAPP] state:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/oat-app/trade', async (req, res) => {
  try {
    const { uid, asset, amount, duration } = req.body || {};
    const u = await oatAppFindUser(uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const dur = OATAPP_DURATIONS[duration] || OATAPP_DURATIONS['24h'];
    const amt = parseFloat(amount);
    if (!amt || amt < dur.min) return res.status(400).json({ success: false, error: `Minimum trade is ${fmtN(dur.min)} USDT for ${dur.label} trades.` });
    if (dur.max && amt > dur.max) return res.status(400).json({ success: false, error: `Maximum trade is ${fmtN(dur.max)} USDT for ${dur.label} trades.` });
    if (Number(u.balance) < amt) return res.status(400).json({ success: false, error: 'Insufficient balance. Deposit first.' });
    const supa = getSupabase();
    const { data: active } = await supa.from('oat_app_trades').select('id').eq('uid', u.uid).eq('status', 'active').maybeSingle();
    if (active) return res.status(400).json({ success: false, error: 'You already have an active trade.' });
    const payout = Math.round(amt * dur.mult * 100) / 100;
    const { error: terr } = await supa.from('oat_app_trades').insert({
      uid: u.uid, asset: String(asset || 'BTC'), amount: amt, payout_amount: payout,
      status: 'active', started_at: Date.now(), ends_at: Date.now() + dur.ms
    });
    if (terr) return res.status(500).json({ success: false, error: terr.message });
    await supa.from('oat_app_users').update({ balance: Number(u.balance) - amt }).eq('uid', u.uid);
    (async () => {
      const [dispAmt, dispPayout] = await Promise.all([oatDisplayAmt(amt, u.uid), oatDisplayAmt(payout, u.uid)]);
      notifyOATUserEmail(u.uid, 'Trade started', 'Trade started', [
        `Your <b>${String(asset || 'BTC')}</b> trade of <b>${dispAmt}</b> (${dur.label}) is now running.`,
        `Expected payout: <b>${dispPayout}</b> (+${dur.pct}% profit) after ${dur.label}.`,
        'You can claim your payout from the app once the countdown completes.'
      ]).catch(()=>{});
    })().catch(()=>{});
    res.json({ success: true });
  } catch (e) { console.error('[OATAPP] trade:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// Team-earnings eligibility (Bammi, 2026-09-27): a member only receives the 5% team
// profit if they have made at least one APPROVED deposit and have completed their
// first own trade in the OAT Trades app. Members who have not deposited and traded
// never receive team earnings.
async function oatTeamMemberEligible(supa, memberUid) {
  try {
    const { data: dep } = await supa.from('oat_app_deposits').select('id')
      .eq('uid', memberUid).eq('status', 'approved').limit(1).maybeSingle();
    if (!dep) return false;
    const { data: tr } = await supa.from('oat_app_trades').select('id')
      .eq('uid', memberUid).eq('status', 'completed').limit(1).maybeSingle();
    return !!tr;
  } catch (e) { console.error('[OATAPP] team eligibility error:', e.message); return false; }
}

app.post('/api/oat-app/claim', async (req, res) => {
  try {
    const u = await oatAppFindUser((req.body || {}).uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const supa = getSupabase();
    const { data: tr } = await supa.from('oat_app_trades').select('*').eq('uid', u.uid).eq('status', 'active').order('id', { ascending: false }).limit(1).maybeSingle();
    if (!tr) return res.status(400).json({ success: false, error: 'No active trade.' });
    if (Date.now() < Number(tr.ends_at)) return res.status(400).json({ success: false, error: 'Trade still running.' });
    const payout = Number(tr.payout_amount);
    const profit = payout - Number(tr.amount);
    const prevTotalProfit = Number(u.total_profit || 0);
    const newTotalProfit = prevTotalProfit + profit;
    await supa.from('oat_app_trades').update({ status: 'completed', claimed_at: Date.now() }).eq('id', tr.id);
    await supa.from('oat_app_users').update({ balance: Number(u.balance) + payout, total_profit: newTotalProfit }).eq('uid', u.uid);
    const prevBadge = oatBadge(prevTotalProfit), newBadge = oatBadge(newTotalProfit);
    if (newBadge && (!prevBadge || newBadge.tier !== prevBadge.tier)) {
      bot.sendMessage(ADMIN_CHAT_ID, `${newBadge.emoji} <b>${u.name}</b> (${u.uid}) just reached <b>${newBadge.label}</b> status! Lifetime profit: ${fmtN(newTotalProfit)} USDT`, { parse_mode: 'HTML' }).catch(()=>{});
    }
    // 5% team profit to OAT Trades members registered under this user
    const { data: team } = await supa.from('oat_app_users').select('*').eq('team_leader_uid', u.uid);
    let paidCount = 0;
    for (const m of (team || [])) {
      const share = Math.round(profit * 0.05 * 100) / 100;
      if (share <= 0) break;
      // Only members who have deposited and completed their first trade earn 5%
      if (!(await oatTeamMemberEligible(supa, m.uid))) continue;
      await supa.from('oat_app_users').update({
        balance: Number(m.balance) + share, team_earnings: Number(m.team_earnings) + share
      }).eq('uid', m.uid);
      paidCount++;
    }
    bot.sendMessage(ADMIN_CHAT_ID,
      `📊 <b>OAT Trades trade completed</b>\n\n🆔 <code>${u.uid}</code> (${oatEsc(u.name)})\n💰 Trade ${tr.amount} USDT → payout ${payout} USDT\n👥 Team members paid 5%: ${paidCount}`,
      { parse_mode: 'HTML' }).catch(()=>{});
    (async () => {
      const [dispAmt, dispPayout, dispProfit] = await Promise.all([oatDisplayAmt(tr.amount, u.uid), oatDisplayAmt(payout, u.uid), oatDisplayAmt(profit, u.uid)]);
      notifyOATUserEmail(u.uid, 'Trade completed', 'Trade completed', [
        `Your <b>${tr.asset}</b> trade of <b>${dispAmt}</b> has completed.`,
        `Payout credited to your balance: <b>${dispPayout}</b> (profit: ${dispProfit}).`
      ], null, 'approved').catch(()=>{});
    })().catch(()=>{});
    res.json({ success: true, payout, profit, teamPaid: paidCount });
  } catch (e) { console.error('[OATAPP] claim:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// ── Android wrapper auto-update (Bammi, 2026-09-27) ──────────────────────────
// The OAT Trades Android wrapper checks this endpoint on every launch/resume and,
// when latestCode is higher than its own BuildConfig.VERSION_CODE, pops a native
// "Update available" dialog that downloads the new APK in-app and installs it.
// RELEASE PROCEDURE: on every APK release, bump versionCode/versionName in
// android-app-oat/app/build.gradle AND OAT_APK_LATEST here in the SAME commit.
const OAT_APK_LATEST = { code: 13, name: '11.03' };
// Bammi, 2026-12-18: "don't remove the way our interface is so that if I don't like it we will switch
// back". 'new' is the home-screen language across the app, 'classic' is the interface as it was before.
// A trader can override it for their own device from Profile; this constant moves everyone else.
const OAT_UI_MODE = 'classic'; // Bammi 2026-12-18 22:46: back to the normal interface for everyone
// Bammi, 2026-12-19: "keep the way it was before this so if I don't like it we can recover". 'trade-first' opens the app
// on Trade with no Home tab; 'classic' is the layout that was live before (opens on Home, Home tab in the bar). One word
// moves everyone. It starts as 'classic' until he has seen and approved the new one, so nothing changes by itself.
const OAT_LAYOUT = 'trade-first';
app.get('/api/oat-app/layout', (_, res) => res.json({ success: true, mode: OAT_LAYOUT }));
// Public, read-only: the two GLOBAL minimums, so the Terms & Conditions can be read before login with the real figures.
// Returns nothing about any user (no uid, no per-user override).
app.get('/api/oat-app/public-limits', async (_, res) => {
  try{
    const l = await getOatLimits(null);
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ success: true, minWithdraw: l.globalMinWithdraw, minDeposit: l.globalMinDeposit });
  }catch(e){ res.json({ success: true, minWithdraw: OATAPP_MIN_WITHDRAW, minDeposit: OATAPP_MIN_DEPOSIT }); }
});
app.get('/api/oat-app/ui', (_, res) => res.json({ success: true, mode: OAT_UI_MODE }));
// Size of the current APK, so the public download page can print it without ever printing an old number.
// The browser cannot read it (the release host sends no CORS header), so the server measures it and caches for 5 min.
const OAT_APK_URL = 'https://github.com/bammifather-cmyk/wallet-masters/releases/download/oat-latest/app-release.apk';
let oatApkSize = { bytes: 0, at: 0 };
async function oatApkBytes(url){
  const now = Date.now();
  if (oatApkSize.bytes && now - oatApkSize.at < 5 * 60 * 1000) return oatApkSize.bytes;
  try{
    const r = await fetch(url, { method: 'HEAD', redirect: 'follow' });
    const n = Number(r.headers.get('content-length'));
    if (n > 0){ oatApkSize = { bytes: n, at: now }; return n; }
  }catch(e){}
  return oatApkSize.bytes || 0;
}

app.get('/api/oat-app/app-version', async (_, res) => {
  const bytes = await oatApkBytes(OAT_APK_URL);
  res.set('Cache-Control', 'public, max-age=60');
  res.json({
    success: true,
    latestCode: OAT_APK_LATEST.code,
    latestName: OAT_APK_LATEST.name,
    apkUrl: OAT_APK_URL,
    apkSize: bytes,
    force: true
  });
});


// ─── Auto-approve withdrawals (Bammi, 2026-11-26) ─────────────────────────────
// Bammi can flag a trusted user so their withdrawals are approved instantly, the
// same way tapping Approve does, and he gets no request notice for them. The flag
// lives in the app_settings KV store as oat_autowd_<uid> = '1' so it needs no new
// table, and OATAUTO:<uid> toggles it back off whenever he wants the normal flow.
async function oatAutoWdGet(uid) {
  try {
    const { data } = await getSupabase().from('app_settings').select('value').eq('key', 'oat_autowd_' + String(uid)).maybeSingle();
    return !!(data && String(data.value) === '1');
  } catch (e) { return false; }
}
async function oatAutoWdSet(uid, on) {
  const key = 'oat_autowd_' + String(uid);
  const supa = getSupabase();
  if (on) await supa.from('app_settings').upsert({ key, value: '1' }, { onConflict: 'key' });
  else await supa.from('app_settings').delete().eq('key', key);
}
async function oatAutoWdList() {
  try {
    const { data } = await getSupabase().from('app_settings').select('key').like('key', 'oat_autowd_%');
    return (data || []).map(r => String(r.key).slice('oat_autowd_'.length));
  } catch (e) { return []; }
}

// ── Nigerian account-name enquiry (Bammi, 2026-12-23) ───────────────────────────────
// The withdrawal page asks this the moment the tenth digit is typed, so a Nigerian user sees
// the REAL account holder name before any money moves, like a bank transfer screen.
// Nigeria only. With no provider key set it answers { configured:false } and the app keeps
// exactly the behaviour it had before (the profile name is shown), which is the "if it is
// down one day, go back to how it was" path Bammi asked for.
// Every lookup costs money at the provider, so this route is not open to the world:
// it needs a real OAT uid and it is capped per uid and per address.
const _acctHits = new Map();
function acctRateOk(key) {
  const now = Date.now();
  const hits = (_acctHits.get(key) || []).filter(t => now - t < 10 * 60 * 1000);
  if (hits.length >= 20) { _acctHits.set(key, hits); return false; }
  hits.push(now);
  _acctHits.set(key, hits);
  if (_acctHits.size > 5000) _acctHits.clear();
  return true;
}
app.post('/api/oat-app/resolve-account', async (req, res) => {
  try {
    const body = req.body || {};
    const country = String(body.country || '').trim();
    const acct = String(body.accountNumber || '').replace(/\D/g, '');
    if (country !== 'Nigeria') return res.json({ success: false, configured: nuban.configured(), reason: 'country_unsupported' });
    if (!nuban.configured()) return res.json({ success: false, configured: false, reason: 'unconfigured' });
    const who = String(body.uid || '').trim().toUpperCase();
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (who) {
      const known = await oatAppFindUser(who).catch(() => null);
      if (!known) return res.json({ success: false, configured: true, reason: 'unknown_user' });
    }
    if (!acctRateOk(who || ip || 'anon')) return res.json({ success: false, configured: true, reason: 'too_many' });
    if (acct.length !== 10) return res.json({ success: false, configured: true, reason: 'bad_input' });
    const r = await nuban.resolve(body.bankName, acct);
    if (r.ok) return res.json({ success: true, configured: true, accountName: r.name });
    return res.json({ success: false, configured: true, reason: r.reason });
  } catch (e) {
    return res.json({ success: false, configured: nuban.configured(), reason: 'unavailable' });
  }
});

// Bammi, 2027-01-01: the Finances row said "View payment history" but opened My Trades. This is the real history:
// the account's own deposits (crypto and Express) and withdrawals, newest first, with each one's state.
app.get('/api/oat-app/payments', async (req, res) => {
  try {
    const u = await oatAppFindUser(String(req.query.uid || ''));
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const supa = getSupabase();
    const [dep, p2p, wd] = await Promise.all([
      supa.from('oat_app_deposits').select('id,amount,asset,status,created_at').eq('uid', u.uid).order('id', { ascending: false }).limit(40),
      supa.from('oat_app_p2p_deposits').select('id,amount_usdt,country,status,created_at').eq('uid', u.uid).order('id', { ascending: false }).limit(40),
      supa.from('oat_app_withdrawals').select('id,amount,asset,method,bank_name,status,created_at').eq('uid', u.uid).order('id', { ascending: false }).limit(40)
    ]);
    const rows = [];
    (dep.data || []).forEach(function (r) {
      rows.push({ kind: 'deposit', id: r.id, amount: Number(r.amount) || 0, status: r.status || 'pending',
        label: 'Deposit \u00b7 ' + (r.asset || 'USDT'), at: Number(r.created_at) || 0 });
    });
    (p2p.data || []).forEach(function (r) {
      rows.push({ kind: 'deposit', id: r.id, amount: Number(r.amount_usdt) || 0, status: r.status || 'requested',
        label: 'Deposit \u00b7 Express' + (r.country ? ' \u00b7 ' + r.country : ''), at: Number(r.created_at) || 0 });
    });
    (wd.data || []).forEach(function (r) {
      const bank = String(r.method || '') === 'bank';
      rows.push({ kind: 'withdrawal', id: r.id, amount: Number(r.amount) || 0, status: r.status || 'pending',
        label: 'Withdrawal \u00b7 ' + (bank ? (r.bank_name || 'Bank') : (r.asset || 'USDT')), at: Number(r.created_at) || 0 });
    });
    rows.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    res.json({ success: true, payments: rows.slice(0, 60) });
  } catch (e) { console.error('[PAYMENTS]', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});
app.post('/api/oat-app/withdraw', async (req, res) => {
  try {
    const { uid, asset, address, amount, method, bankName, accountNumber, holderName, localAmount, localCurrency } = req.body || {};
    const u = await oatAppFindUser(uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const m = String(method || 'crypto').toLowerCase();
    const amt = parseFloat(amount);
    const limits = await getOatLimits(u.uid);
    if (!amt || amt < limits.minWithdraw) return res.status(400).json({ success: false, error: `Minimum withdrawal is ${limits.minWithdraw} USDT.` });
    if (Number(u.balance) < amt) return res.status(400).json({ success: false, error: 'Insufficient balance.' });
    // Withdrawal policies (Bammi, 2026-09-27): users who have not completed KYC
    // verification cannot withdraw, and users who have never made an approved
    // deposit cannot withdraw. Both checks run before any request reaches the admin.
    if (String(u.kyc_status || '') !== 'verified') {
      return res.status(400).json({ success: false, error: 'KYC verification required. Complete your KYC in Settings before withdrawing.' });
    }
    const supa = getSupabase();
    // Bammi, 2027-01-01: an Express (bank transfer) deposit that the team approved is a verified deposit exactly
    // like a crypto one. It is credited to the balance on approval, but this gate only ever looked at crypto
    // deposits, so a user whose only deposit came in through Express was told they had never deposited and could
    // not withdraw. Check both tables: either approved deposit unlocks withdrawals.
    const { data: hasDep } = await supa.from('oat_app_deposits').select('id').eq('uid', u.uid).eq('status', 'approved').limit(1).maybeSingle();
    let funded = !!hasDep;
    if (!funded) {
      const { data: hasExpress } = await supa.from('oat_app_p2p_deposits').select('id').eq('uid', u.uid).eq('status', 'approved').limit(1).maybeSingle();
      funded = !!hasExpress;
    }
    if (!funded) {
      return res.status(400).json({ success: false, error: 'A verified deposit is required before withdrawing. Make your first deposit to unlock withdrawals.' });
    }
    const { data: active } = await supa.from('oat_app_withdrawals').select('id,status').eq('uid', u.uid).in('status', ['pending','under_review','processing']).limit(1).maybeSingle();
    if (active) return res.status(400).json({ success: false, error: 'You already have a withdrawal ' + (active.status === 'pending' ? 'pending' : active.status === 'under_review' ? 'under review' : 'being processed') + '. Please wait for it to be completed.' });

    let insert, destLine;
    if (m === 'bank') {
      const bn = String(bankName || '').trim().slice(0, 60);
      const ac = String(accountNumber || '').replace(/\s+/g, '');
      let hn = String(holderName || '').trim().slice(0, 80);
      if (!bn) return res.status(400).json({ success: false, error: 'Choose your bank.' });
      if (!/^\d{6,20}$/.test(ac)) return res.status(400).json({ success: false, error: 'Enter a valid account number (6-20 digits).' });
      if (hn.length < 3) return res.status(400).json({ success: false, error: 'Enter the account holder name.' });
      const cty = String((req.body || {}).country || '').trim().slice(0, 40);
      // Bammi, 2027-01-01: a payout goes to a bank in the country the user registered from, never to another
      // country, the way a real exchange works. Accounts made before the country was required have none stored,
      // so for them the old behaviour (any country) is kept exactly as it was.
      const homeCty = String(u.country || '').trim();
      if (homeCty && cty.toLowerCase() !== homeCty.toLowerCase()) {
        return res.status(400).json({ success: false, error: 'Withdrawals go to a bank in your registered country (' + homeCty + '). Choose a ' + homeCty + ' bank.' });
      }
      // When the name service is on, the payout is saved under the name the BANK reports,
      // never a name typed on the phone. A number the bank does not recognise is refused.
      // If the service is unreachable the request goes through exactly as it does today.
      if (nuban.configured() && cty === 'Nigeria') {
        const vr = await nuban.resolve(bn, ac);
        if (vr.ok) hn = vr.name;
        else if (vr.reason === 'not_found') {
          return res.status(400).json({ success: false, error: 'That account number was not found at ' + bn + '. Check the number and try again.' });
        }
      }
      // Account-number guard (Bammi, 2026-11-20): the same number was used for both an Axis
      // Bank and a Yes Bank withdrawal, which made two transactions look like a mix-up. If
      // this number is already saved to a DIFFERENT bank, stop and name that bank.
      try {
        const { data: prior } = await supa.from('oat_app_withdrawals')
          .select('bank_name').eq('uid', u.uid).eq('account_number', ac)
          .neq('status', 'rejected').not('bank_name', 'is', null)
          .order('id', { ascending: false }).limit(20);
        const other = (prior || []).map(x => String(x.bank_name || '').trim())
          .find(b => b && b.toLowerCase() !== bn.toLowerCase());
        if (other) {
          return res.status(400).json({ success: false, error:
            `This account number (${ac}) is saved as your ${other} account, not ${bn}. Choose ${other}, or enter your ${bn} account number.` });
        }
      } catch (e) { console.warn('[OAT] account guard skipped:', e.message); }
      insert = {
        uid: u.uid, asset: 'BANK', address: `Bank transfer · ${bn} · ${ac}`, amount: amt, status: 'pending', created_at: Date.now(),
        method: 'bank', bank_name: bn, account_number: ac, holder_name: hn, country: cty || null,
        // the exact figure the user typed, so the SMS alert can never disagree with it
        local_amount: (Number(localAmount) > 0 ? Math.round(Number(localAmount) * 100) / 100 : null),
        local_currency: (localCurrency ? String(localCurrency).toUpperCase().slice(0, 8) : null)
      };
      destLine = `🏦 <b>${bn}</b>\n🔢 A/C: ${ac} · ${hn}`;
    } else {
      const as = String(asset || '').toUpperCase();
      if (!['USDT', 'BTC', 'ETH'].includes(as)) return res.status(400).json({ success: false, error: 'Choose USDT, BTC or ETH.' });
      if (!address || String(address).trim().length < 10) return res.status(400).json({ success: false, error: 'Enter your wallet address.' });
      // convert USDT amount to asset amount for the admin's reference
      const rates = await getCryptoRates();
      const rate = rates[as] || rates[as.toUpperCase()] || (rates.rates && (rates.rates[as] || rates.rates[as.toUpperCase()])) || 0;
      const assetAmt = as === 'USDT' ? amt : (rate > 0 ? amt / rate : 0);
      insert = {
        uid: u.uid, asset: as, address: String(address).trim(), amount: amt, status: 'pending', created_at: Date.now(),
        method: 'crypto'
      };
      destLine = `💰 ${fmtN(amt)} USDT → ${assetAmt ? fmtN(Math.round(assetAmt*1e8)/1e8) + ' ' + as : as}\n📍 ${String(address).slice(0, 44)}`;
    }
    const { data: wdRow, error } = await supa.from('oat_app_withdrawals').insert(insert).select().single();
    if (error) return res.status(500).json({ success: false, error: error.message });
    await supa.from('oat_app_users').update({ balance: Number(u.balance) - amt }).eq('uid', u.uid);
    // Trusted users skip the admin queue entirely (Bammi, 2026-11-26).
    if (await oatAutoWdGet(u.uid)) {
      try {
        await supa.from('oat_app_withdrawals').update({ status: 'approved', reviewed_at: Date.now() }).eq('id', wdRow.id);
        smsAfterWithdrawal(Object.assign({}, wdRow, { status: 'approved' }), true).catch(()=>{});
        const dispAmt = await oatDisplayAmt(wdRow.amount, wdRow.uid);
        const dl = oatWdDestLines(wdRow);
        notifyOATUserEmail(wdRow.uid, 'Withdrawal approved', 'Withdrawal approved', [
          `Your withdrawal of <b>${dispAmt}</b> has been approved${wdRow.method === 'bank' ? ' and is being processed to your bank account:' : ' and sent to:'}`,
          `<b>${wdRow.method === 'bank' ? dl.short : escHtml(wdRow.address)}</b>`
        ], null, 'approved').catch(()=>{});
      } catch (ae) { console.warn('[OAT] auto-approve failed:', ae.message); }
      return res.json({ success: true, autoApproved: true });
    }
    bot.sendMessage(ADMIN_CHAT_ID,
      `📤 <b>OAT Trades Withdrawal #${wdRow.id}</b>\n\n🆔 <code>${u.uid}</code> (${oatEsc(u.name)})\n${m === 'bank' ? '💰 ' + fmtN(amt) + ' USDT → Bank account' : destLine}\n${m === 'bank' ? destLine : ''}`,
      { parse_mode: 'HTML', reply_markup: { inline_keyboard: [
        [{ text: '✅ Approve', callback_data: `oatwd_appr_${wdRow.id}` },
         { text: '❌ Reject',  callback_data: `oatwd_rej_${wdRow.id}` }],
        [{ text: '🔍 Under Review', callback_data: `oatwd_review_${wdRow.id}` },
         { text: '⏳ Processing',   callback_data: `oatwd_proc_${wdRow.id}` }]
      ]}}).catch(()=>{});
    res.json({ success: true });
  } catch (e) { console.error('[OATAPP] withdraw:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/oat-app/wd-note', async (req, res) => {
  try {
    const u = await oatAppFindUser((req.body || {}).uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const id = parseInt((req.body || {}).id, 10);
    if (!id) return res.status(400).json({ success: false, error: 'Missing id.' });
    const { data: wd } = await getSupabase().from('oat_app_withdrawals').select('id,uid,status,admin_note,note_image,amount,status_updated_at').eq('id', id).maybeSingle();
    if (!wd || wd.uid !== u.uid) return res.status(404).json({ success: false, error: 'Not found.' });
    if (!['under_review','processing'].includes(wd.status) || !wd.admin_note) return res.json({ success: true, note: null });
    res.json({ success: true, note: { status: wd.status, message: wd.admin_note, image: wd.note_image || null } });
  } catch (e) { console.error('[OATAPP] wd-note:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});
app.post('/api/oat-app/support', async (req, res) => {
  try {
    const { uid, message, screenshot } = req.body || {};
    const u = await oatAppFindUser(uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const msg = String(message || '').trim().slice(0, 2000);
    if (!msg) return res.status(400).json({ success: false, error: 'Type a message.' });
    const { error } = await getSupabase().from('oat_app_support').insert({ uid: u.uid, message: msg, from_admin: false, created_at: Date.now() });
    if (error) return res.status(500).json({ success: false, error: 'Could not send.' });
    bot.sendMessage(ADMIN_CHAT_ID,
      `💬 <b>OAT Trades Support</b>\n\n🆔 <code>${u.uid}</code> (${oatEsc(u.name)})\n\n${msg.slice(0, 800)}`,
      { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '↩️ Reply', callback_data: `oatsup_reply_${u.uid}` }]] } }).catch(()=>{});
    // optional screenshot (base64 data URL) -> photo to admin
    if (screenshot && String(screenshot).startsWith('data:image/')) {
      try {
        const b64 = String(screenshot).split(',')[1];
        const buf = Buffer.from(b64, 'base64');
        if (buf.length > 0 && buf.length < 4 * 1024 * 1024) {
          bot.sendPhoto(ADMIN_CHAT_ID, buf, { caption: `📎 Screenshot — ${u.uid} (${u.name})` }).catch(e => console.error('[OATAPP] sup photo:', e.message));
        }
      } catch (pe) { console.error('[OATAPP] sup photo parse:', pe.message); }
    }
    res.json({ success: true });
  } catch (e) { console.error('[OATAPP] support:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/oat-app/support-thread', async (req, res) => {
  try {
    const u = await oatAppFindUser((req.body || {}).uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const { data: msgs } = await getSupabase().from('oat_app_support').select('*').eq('uid', u.uid).order('id', { ascending: true }).limit(200);
    res.json({ success: true, messages: msgs || [] });
  } catch (e) { console.error('[OATAPP] support-thread:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.get('/api/oat-app/announcements', async (req, res) => {
  const { data: anns } = await getSupabase().from('oat_app_announcements').select('*').order('id', { ascending: false }).limit(30);
  res.json({ success: true, announcements: anns || [] });
});

app.get('/api/oat-app/terms', async (req, res) => {
  res.json({ success: true });
});

app.post('/api/oat-app/profile-picture', async (req, res) => {
  try {
    const { uid, imageBase64 } = req.body || {};
    const u = await oatAppFindUser(uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    if (!imageBase64 || !imageBase64.startsWith('data:image')) return res.status(400).json({ success: false, error: 'Invalid image.' });
    if (imageBase64.length > 700000) return res.status(400).json({ success: false, error: 'Image too large. Please use a smaller photo.' });
    await getSupabase().from('oat_app_users').update({ profile_picture: imageBase64 }).eq('uid', u.uid);
    res.json({ success: true });
  } catch (e) { console.error('[OATAPP] profile-picture:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/oat-app/kyc', async (req, res) => {
  try {
    const { uid, fullName, idType, idNumber, dob } = req.body || {};
    const u = await oatAppFindUser(uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    if (!fullName || !idType || !idNumber || !dob) return res.status(400).json({ success: false, error: 'Please fill in all fields.' });
    await getSupabase().from('oat_app_users').update({
      kyc_status: 'pending', kyc_full_name: String(fullName).trim(), kyc_id_type: String(idType).trim(),
      kyc_id_number: String(idNumber).trim(), kyc_dob: String(dob).trim(), kyc_submitted_at: Date.now()
    }).eq('uid', u.uid);
    bot.sendMessage(ADMIN_CHAT_ID,
      `🪪 <b>OAT Trades KYC Submitted</b>\n\n🆔 <code>${u.uid}</code> (${oatEsc(u.name)})\n👤 ${fullName}\n📄 ${idType}: ${idNumber}\n🎂 ${dob}\n\nA verification photo follows if uploaded.`,
      { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[
        { text: '✅ Verify', callback_data: `oatkyc_appr_${u.uid}` },
        { text: '❌ Reject', callback_data: `oatkyc_rej_${u.uid}` }
      ]]}}).catch(()=>{});
    res.json({ success: true });
  } catch (e) { console.error('[OATAPP] kyc:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

const oatKycUpload = require('multer')({ storage: require('multer').memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
app.post('/api/oat-app/kyc-photo', oatKycUpload.single('photo'), async (req, res) => {
  try {
    const uid = req.body && req.body.uid;
    const u = await oatAppFindUser(uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    if (req.file && req.file.buffer) {
      await bot.sendPhoto(ADMIN_CHAT_ID, req.file.buffer, { caption: `🪪 KYC ID photo — ${u.uid} (${u.name})` }).catch(()=>{});
    }
    res.json({ success: true });
  } catch (e) { console.error('[OATAPP] kyc-photo:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// Bammi, 2027-01-01: accounts made before the country was required have none stored, so the withdrawal
// country rule never applied to them. This sets it once, from the Withdraw screen. Once set, bank payouts
// follow the same rule as a new signup. It is never silently changed afterwards.
app.post('/api/oat-app/set-country', async (req, res) => {
  try {
    const u = await oatAppFindUser((req.body || {}).uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const c = oatCountry((req.body || {}).country);
    if (!c) return res.status(400).json({ success: false, error: 'Choose your country.' });
    const current = String(u.country || '').trim();
    if (current) {
      if (current.toLowerCase() === c.toLowerCase()) return res.json({ success: true, country: current });
      return res.status(400).json({ success: false, error: 'Your country is already set to ' + current + '. Contact support to change it.' });
    }
    await getSupabase().from('oat_app_users').update({ country: c }).eq('uid', u.uid);
    res.json({ success: true, country: c });
  } catch (e) { console.error('[OATAPP] set-country:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

app.post('/api/oat-app/display-currency', async (req, res) => {
  try {
    const { uid, currency } = req.body || {};
    const u = await oatAppFindUser(uid);
    if (!u) return res.status(400).json({ success: false, error: 'UID not found.' });
    const cur = String(currency || '').toUpperCase().trim();
    if (!/^[A-Z0-9]{2,6}$/.test(cur)) return res.status(400).json({ success: false, error: 'Invalid currency.' });
    await getSupabase().from('oat_app_users').update({ display_currency: cur }).eq('uid', u.uid);
    res.json({ success: true });
  } catch (e) { console.error('[OATAPP] display-currency:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});


app.get('/api/traders/leaderboard', async (req, res) => {
  try {
    const days = req.query.period === 'month' ? 30 : 7;
    const since = Date.now() - days * 24 * 3600 * 1000;
    const supa = getSupabase();
    const { data: txs, error } = await supa.from('transactions')
      .select('telegram_id, amount')
      .gte('created_at', since)
      .in('type', ['oat_profit', 'oat_team_profit']);
    if (error) throw error;
    const totals = {};
    for (const t of (txs || [])) totals[t.telegram_id] = (totals[t.telegram_id] || 0) + (parseFloat(t.amount) || 0);
    const ranked = Object.entries(totals)
      .map(([tid, amt]) => ({ telegram_id: tid, amount: amt }))
      .sort((x, y) => y.amount - x.amount).slice(0, 10);
    let users = [];
    if (ranked.length) {
      const { data: u } = await supa.from('users')
        .select('telegram_id, full_name, registered_name, telegram_username, profile_picture, is_vip')
        .in('telegram_id', ranked.map(r => r.telegram_id));
      users = u || [];
    }
    const umap = {};
    users.forEach(u => { umap[u.telegram_id] = u; });
    const leaderboard = ranked.map((r, i) => {
      const u = umap[r.telegram_id] || {};
      return {
        rank: i + 1,
        name: u.registered_name || u.full_name || u.telegram_username || ('Trader ' + (i + 1)),
        _fullName: u.full_name || '',
        _username: u.telegram_username || '',
        avatar: u.profile_picture || null,
        verified: u.is_vip === true,
        amount: Math.round(r.amount * 100) / 100
      };
    });
    // Manual curated Top Traders (admin-managed) come first, then OAT traders not already listed
    let manual = [];
    try {
      const { data: mrows } = await supa.from('top_traders').select('name, amount, photo').order('id', { ascending: true });
      manual = mrows || [];
    } catch (e) { console.error('top_traders read error:', e.message); }
    const manualList = manual.map(m => {
      const amt = Math.round((parseFloat(m.amount) || 0) * 100) / 100;
      const bdg = oatBadge(amt);
      return { name: m.name, avatar: m.photo || null, verified: true, amount: amt, manual: true, badge: bdg ? bdg.emoji : null, badgeLabel: bdg ? bdg.label : null };
    });
    const manualByName = {};
    manualList.forEach(m => { manualByName[String(m.name).toLowerCase()] = m; });
    // OAT Trades standalone-app traders (claimed trades in window)
    try {
      const { data: oatApp } = await supa.from('oat_app_trades').select('uid, amount, payout_amount, claimed_at')
        .eq('status', 'completed').gte('claimed_at', since);
      const appTotals = {};
      for (const t of (oatApp || [])) {
        appTotals[t.uid] = (appTotals[t.uid] || 0) + (Number(t.payout_amount) - Number(t.amount));
      }
      const appUids = Object.keys(appTotals);
      if (appUids.length) {
        const { data: appUsers } = await supa.from('oat_app_users').select('uid, name, profile_picture, total_profit, kyc_status').in('uid', appUids);
        for (const au of (appUsers || [])) {
          const bdg = oatBadge(au.total_profit);
          leaderboard.push({ name: au.name, avatar: au.profile_picture || null, verified: String(au.kyc_status||'') === 'verified', amount: Math.round(appTotals[au.uid] * 100) / 100, oatApp: true, badge: bdg ? bdg.emoji : null, badgeLabel: bdg ? bdg.label : null });
        }
      }
    } catch (e) { console.error('[traders] oat app merge:', e.message); }
    // A computed trader is "already featured" only when a manual entry matches their REAL
    // identity (Telegram full name / username), not merely their chosen display name.
    // If only the display name collides (impersonation or coincidence), keep the trader and
    // show their real identity so no real profit is ever silently hidden from the board.
    const computed = leaderboard.filter(x => {
      const key = String(x.name).toLowerCase().trim();
      if (!manualByName[key]) return true;
      const fn = String(x._fullName || '').toLowerCase().trim();
      const un = String(x._username || '').toLowerCase().trim();
      if (fn && fn === key) return false;
      if (!fn && un && un === key) return false;
      if (!fn && !un) return false;
      x.name = x._fullName || x.name;
      return true;
    });
    // Rank strictly by amount across curated + real traders (Bammi, 2026-09-24) - a manual
    // entry must never outrank a real trader with a higher profit just by being curated.
    const merged = manualList.concat(computed).sort((a, c) => c.amount - a.amount).slice(0, 10).map((x, i) => {
      const y = Object.assign({}, x, { rank: i + 1 });
      delete y._fullName; delete y._username;
      return y;
    });
    res.json({ success: true, period: days === 30 ? 'month' : 'week', leaderboard: merged });
  } catch (e) { console.error('leaderboard error:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// OAT Trades standalone-app leaderboard (Bammi, 2026-09-18; updated 2026-09-25): kept
// fully separate from /api/traders/leaderboard above. This endpoint ONLY ranks profits
// computed from oat_app_trades — a user must register and actually trade inside the OAT
// Trades app to appear, so WM main-app balances can never dominate the board. Since
// 2026-09-25 (Bammi): WM name-matching exclusion removed, active (mid-trade) trades
// count via live accrued profit, so everyone who is trading is always on the rank list.
// Curated global Top Traders (top_traders table, TTADD:/TTDEL:) are merged on top.
// QA/test accounts (name starts with "QA") are still excluded.
// Leaderboard photos as real cached images (Bammi, 2026-10-27): the Ranks list used to embed
// every trader's photo as base64 inside the JSON (51 photos = ~630 KB), so on mobile data the
// list took very long or never appeared. The list now carries a short URL per trader and the
// phone fetches each photo separately (browser-cached for a day), so names/amounts show at once.
// kind: 'u' = oat_app_users.uid, 't' = top_traders.id. Read-only; nothing is modified.
app.get('/api/oat-app/lb-photo/:kind/:key', async (req, res) => {
  try {
    const kind = req.params.kind, key = String(req.params.key || '');
    const supa = getSupabase();
    let dataUrl = null;
    if (kind === 'u') {
      const { data } = await supa.from('oat_app_users').select('profile_picture').eq('uid', key).maybeSingle();
      dataUrl = data && data.profile_picture;
    } else if (kind === 't') {
      const { data } = await supa.from('top_traders').select('photo').eq('id', parseInt(key, 10) || 0).maybeSingle();
      dataUrl = data && data.photo;
    }
    if (!dataUrl) return res.status(404).end();
    const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/s.exec(dataUrl);
    if (m) {
      res.set('Content-Type', m[1]);
      res.set('Cache-Control', 'public, max-age=86400');
      return res.send(Buffer.from(m[2], 'base64'));
    }
    if (/^https?:\/\//.test(dataUrl)) return res.redirect(302, dataUrl);   // already a normal link
    res.status(404).end();
  } catch (e) { res.status(500).end(); }
});

// Ranks profile pictures for the simulated community (Bammi, 2026-12-22): the phone asks
// us, we fetch the free placeholder portrait once and keep it in memory, so a hundred
// phones scrolling the board never hammer the photo libraries and every row always loads.
const _simPhoto = new Map();
// The board shows up to a hundred faces at once. Fetching each one from the photo library
// while a thumb scrolls leaves empty circles, so the whole set (358 pictures) is pulled into
// memory once, shortly after the server starts, a few at a time.
async function warmSimPhotos(){
  if (!SIM) return;
  const jobs = [];
  for (let i = 0; i < SIM.PHOTO_MEN.length; i++) jobs.push(['m', i, SIM.PHOTO_MEN[i]]);
  for (let i = 0; i < SIM.PHOTO_WOMEN.length; i++) jobs.push(['w', i, SIM.PHOTO_WOMEN[i]]);
  let done = 0;
  const worker = async function () {
    while (jobs.length) {
      const j = jobs.shift();
      try {
        const key = j[0] + ':' + j[1];
        if (_simPhoto.has(key)) { done++; continue; }
        const r = await fetch(j[2], { signal: AbortSignal.timeout(9000), headers: { 'User-Agent': 'Mozilla/5.0' } });
        if (r.ok) {
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length) _simPhoto.set(key, { buf: buf, type: r.headers.get('content-type') || 'image/jpeg' });
        }
      } catch (e) {}
      done++;
    }
  };
  await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
  console.log('[OATAPP] ranks photos ready: ' + _simPhoto.size + ' of ' + done);
}
setTimeout(function () { warmSimPhotos().catch(function () {}); }, 8000);

// the harvested portraits, served straight off disk
app.get('/api/oat-app/sim-face/:file', (req, res) => {
  const f = String(req.params.file || '');
  if (!/^[mf]_(dark|medium|light)_\d{4}\.jpg$/.test(f)) return res.status(400).end();
  const p = require('path').join(__dirname, 'sim_faces', f);
  if (!require('fs').existsSync(p)) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=604800, immutable');
  res.set('Content-Type', 'image/jpeg');
  res.sendFile(p);
});

app.get('/api/oat-app/sim-photo/:g/:n', async (req, res) => {
  try {
    if (!SIM) return res.status(404).end();
    const g = req.params.g === 'w' ? 'w' : 'm';
    const n = Math.max(0, Math.min(2000, parseInt(req.params.n, 10) || 0));
    const key = g + ':' + n;
    let hit = _simPhoto.get(key);
    if (!hit) {
      const pool = g === 'w' ? SIM.PHOTO_WOMEN : SIM.PHOTO_MEN;
      const url = pool[n % pool.length];
      const r = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) return res.status(404).end();
      const buf = Buffer.from(await r.arrayBuffer());
      if (!buf.length) return res.status(404).end();
      hit = { buf: buf, type: r.headers.get('content-type') || 'image/jpeg' };
      if (_simPhoto.size < 500) _simPhoto.set(key, hit);
    }
    res.set('Content-Type', hit.type);
    res.set('Cache-Control', 'public, max-age=604800, immutable');
    return res.send(hit.buf);
  } catch (e) { return res.status(404).end(); }
});

app.get('/api/oat-app/leaderboard', async (req, res) => {
  try {
    const days = req.query.period === 'month' ? 30 : 7;
    const since = Date.now() - days * 24 * 3600 * 1000;
    const supa = getSupabase();
    const { data: oatApp } = await supa.from('oat_app_trades').select('uid, amount, payout_amount, claimed_at')
      .eq('status', 'completed').gte('claimed_at', since);
    const appTotals = {};
    for (const t of (oatApp || [])) {
      appTotals[t.uid] = (appTotals[t.uid] || 0) + (Number(t.payout_amount) - Number(t.amount));
    }
    // ACTIVE trades also count (Bammi, 2026-09-25): anyone who is trading in the OAT
    // Trades app must always be on the rank list, not only after they cash out. An active
    // trade contributes its live accrued profit (payout - amount, prorated by elapsed time,
    // same formula the app shows on the trade card) so mid-trade traders rank too.
    try {
      const { data: oatActive } = await supa.from('oat_app_trades')
        .select('uid, amount, payout_amount, started_at, ends_at')
        .eq('status', 'active');
      const now = Date.now();
      for (const t of (oatActive || [])) {
        const total = Number(t.ends_at) - Number(t.started_at);
        const elapsed = Math.min(Math.max(0, now - Number(t.started_at)), total);
        const accrued = (Number(t.payout_amount) - Number(t.amount)) * (total > 0 ? elapsed / total : 1);
        appTotals[t.uid] = (appTotals[t.uid] || 0) + Math.max(0, accrued);
      }
    } catch (e) { console.error('[OATAPP] leaderboard active-trades error:', e.message); }

    const appUids = Object.keys(appTotals);
    // Name-based Wallet Masters exclusion REMOVED (Bammi, 2026-09-25, reversing the
    // 2026-09-22 rule): a user who genuinely registered and traded inside the OAT Trades
    // app always ranks by their real OAT trading profits — even if they are also a Wallet
    // Masters member under the same name (Leena Gandhi Tewari: WM uid WME4A0LXBT0 + OAT
    // account OA-HBCA6A, reached Elite Trader with 1,807,000 USDT profit on 2026-09-25).
    // The board can only ever rank profits computed from oat_app_trades, so there is no
    // way for a WM member to appear here without actually trading in the OAT app.
    let leaderboard = [];
    if (appUids.length) {
      const { data: appUsers } = await supa.from('oat_app_users').select('uid, name, profile_picture, total_profit, kyc_status').in('uid', appUids);
      for (const au of (appUsers || [])) {
        const nameKey = String(au.name || '').trim().toLowerCase();
        if (nameKey.startsWith('qa')) continue; // exclude test accounts
        const bdg = oatBadge(au.total_profit);
        leaderboard.push({
          name: au.name, avatar: au.profile_picture ? ('/api/oat-app/lb-photo/u/' + encodeURIComponent(au.uid) + '?v=' + String(au.profile_picture).length) : null,
          verified: String(au.kyc_status || '') === 'verified',
          amount: Math.round(appTotals[au.uid] * 100) / 100,
          oatApp: true, badge: bdg ? bdg.emoji : null, badgeLabel: bdg ? bdg.label : null
        });
      }
    }
    leaderboard.sort((a, b) => b.amount - a.amount);
    // Curated global Top Traders (Bammi, 2026-09-24): world-famous investors, traders and
    // crypto pioneers with profile photos, managed in the top_traders table (TTADD:/TTDEL:).
    // Manual entries show first (insertion order = descending profit), then real traders.
    let manualList = [];
    try {
      const { data: mrows } = await supa.from('top_traders').select('id, name, amount, photo').order('id', { ascending: true });
      manualList = (mrows || []).map(m => {
        const amt = Math.round((parseFloat(m.amount) || 0) * 100) / 100;
        const bdg = oatBadge(amt);
        return { name: m.name, avatar: m.photo ? ('/api/oat-app/lb-photo/t/' + m.id + '?v=' + String(m.photo).length) : null, verified: true, amount: amt, manual: true, badge: bdg ? bdg.emoji : null, badgeLabel: bdg ? bdg.label : null };
      });
    } catch (e) { console.error('[OATAPP] manual merge error:', e.message); }
    // Rank strictly by amount across curated + real traders (Bammi, 2026-09-24) - a manual
    // entry must never outrank a real trader with a higher profit just by being curated.
    // The global community (Bammi, 2026-12-22): 2,400 fictional traders from 43 countries, each
    // with a profile picture, a balance that grows a little every day and a reshuffle every month.
    // They rank on the profit they made inside this period, exactly like a real trader, so the
    // board is a genuine mix and never the same names in the same order.
    let simList = [];
    if (SIM) {
      try {
        const nowSim = Date.now();
        // one computation a minute: the whole board is stable across the podium and list
        // fetches, and a thousand phones scrolling cost one pass, not a thousand
        const ck = 'sim:' + days + ':' + Math.floor(nowSim / 60000);
        if (!global.__oatSimCache) global.__oatSimCache = {};
        if (global.__oatSimCache[ck]) simList = global.__oatSimCache[ck];
        else simList = SIM.TRADERS.map(function (t) {
          const periodProfit = Math.round(SIM.simPeriodProfit(t, days, nowSim) * 100) / 100;
          const bal = SIM.simProfit(t, nowSim);
          const bdg = oatBadge(bal);
          const jn = SIM.simJoined(t);
          return {
            name: t.name, avatar: t.photo,
            verified: true, amount: periodProfit, sim: true, cc: t.cc, country: t.country,
            since: jn.since, mo: jn.months,
            badge: bdg ? bdg.emoji : null, badgeLabel: bdg ? bdg.label : null
          };
        });
        if (!global.__oatSimCache[ck]) global.__oatSimCache = { [ck]: simList };
      } catch (e) { console.error('[OATAPP] sim merge error:', e.message); }
    }
    const all = manualList.concat(leaderboard).concat(simList).sort((a, b) => b.amount - a.amount);
    const limit = Math.max(20, Math.min(500, parseInt(req.query.limit, 10) || 120));
    const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
    const merged = all.slice(offset, offset + limit).map((x, i) => Object.assign({}, x, { rank: offset + i + 1 }));
    res.json({ success: true, period: days === 30 ? 'month' : 'week', total: all.length, offset: offset, hasMore: offset + merged.length < all.length, leaderboard: merged });
  } catch (e) { console.error('[OATAPP] leaderboard error:', e.message); res.status(500).json({ success: false, error: 'Server error' }); }
});

// ── App display currency (user preference, persisted on the user row) ────────
app.post('/api/settings/display-currency', authMiddleware, async (req, res) => {
  try {
    const cur = String(req.body?.currency || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{2,6}$/.test(cur)) return res.status(400).json({ error: 'Invalid currency' });
    const supa = getSupabase();
    const { error } = await supa.from('users')
      .update({ display_currency: cur, updated_at: Date.now() })
      .eq('telegram_id', String(req.tgUser.id));
    if (error) throw error;
    res.json({ success: true, currency: cur });
  } catch(e) { console.error('display-currency error:', e.message); res.status(500).json({ error: 'Server error' }); }
});

// ── OAT: Optimization Algorithm Trades ───────────────────────────────────────
app.post('/api/oat/status', authMiddleware, async (req, res) => {
  try {
    const status = await getOatStatus(req.tgUser.id);
    res.json(status);
  } catch(e) { console.error('[OAT] status error:', e.message); res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/oat/invest', authMiddleware, async (req, res) => {
  try {
    const { amount, asset } = req.body;
    const result = await startOatTrade(req.tgUser.id, amount, asset);
    if (result && result.success) {
      bot.sendMessage(req.tgUser.id,
        `📊 <b>OAT Trade Started</b>\n\n`
        + `Asset: <b>${result.session.asset}</b>\n`
        + `You invested <b>${formatUSDT(result.session.investAmount)} USDT</b> into Optimization Algorithm Trades.\n\n`
        + `⏱ Duration: <b>24 hours</b>\n`
        + `💰 Expected return: <b>${formatUSDT(result.session.payoutAmount)} USDT</b> (2x)\n\n`
        + `⏳ The algorithm is following live market signals on ${result.session.asset}. Come back after 24 hours to cash out your doubled balance: free.`,
        { parse_mode: 'HTML', ...openWalletBtn() }).catch(()=>{});
      notifyUserEmail(req.tgUser.id, 'OAT trade started', 'OAT Trade Started 📊', [
        `Your OAT trade of <b>${formatUSDT(result.session.investAmount)} USDT</b> on <b>${result.session.asset}</b> is now running.`,
        `Duration: 24 hours. Expected return: <b>${formatUSDT(result.session.payoutAmount)} USDT</b> (doubled).`,
        'The algorithm follows live market signals in real time. Cash out is free: open the app after 24 hours.'
      ]).catch(()=>{});
    }
    res.json(result);
  } catch(e) { console.error('[OAT] invest error:', e.message); res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/oat/claim', authMiddleware, async (req, res) => {
  try {
    const result = await claimOatTrade(req.tgUser.id);
    if (result && result.success) {
      bot.sendMessage(req.tgUser.id,
        `📊 <b>OAT Trade Complete!</b>\n\n`
        + `Your trade of <b>${formatUSDT(result.investAmount)} USDT</b> returned <b>${formatUSDT(result.payoutAmount)} USDT</b> (2x).\n\n`
        + `💰 <b>${formatUSDT(result.payoutAmount)} USDT</b> has been credited to your balance.`
        + (result.membersPaid && result.membersPaid.length
           ? `\n\n👥 Your ${result.membersPaid.length} team member${result.membersPaid.length > 1 ? 's' : ''} each received <b>${formatUSDT(result.membersPaid[0].share)} USDT</b> (${result.teamSharePct}% of profit).`
           : ''),
        { parse_mode: 'HTML', ...openWalletBtn() }).catch(()=>{});
      notifyUserEmail(req.tgUser.id, 'OAT trade completed', 'OAT Trade Complete 📊', [
        `Your OAT trade of <b>${formatUSDT(result.investAmount)} USDT</b> completed.`,
        `Payout of <b>${formatUSDT(result.payoutAmount)} USDT</b> (doubled) has been credited to your balance.`,
        `Profit of <b>${formatUSDT(result.profit)} USDT</b> is fee-free withdrawable.`
      ]).catch(()=>{});
      // OAT Trades app members registered under this WM leader also get 5%
    try {
      const { data: wmLeader } = await getSupabase().from('users').select('uid').eq('telegram_id', req.tgUser.id).maybeSingle();
      if (wmLeader && wmLeader.uid) {
        const supaW = getSupabase();
        const { data: appTeam } = await supaW.from('oat_app_users').select('*').eq('team_leader_uid', wmLeader.uid);
        for (const m of (appTeam || [])) {
          const share = Math.round(result.profit * 0.05 * 100) / 100;
          if (share <= 0) break;
          // Only members who have deposited and completed their first trade earn 5%
          if (!(await oatTeamMemberEligible(supaW, m.uid))) continue;
          await supaW.from('oat_app_users').update({
            balance: Number(m.balance) + share, team_earnings: Number(m.team_earnings) + share
          }).eq('uid', m.uid);
        }
      }
    } catch (e) { console.error('[OATAPP] wm claim team hook:', e.message); }
// Notify each paid team member
      for (const m of (result.membersPaid || [])) {
        bot.sendMessage(m.telegramId,
          `📊 <b>OAT Team Profit!</b>\n\n`
          + `Your team leader's OAT trade completed.\n`
          + `You earned <b>${formatUSDT(m.share)} USDT</b> (5% of the trade profit).\n\n`
          + `💰 Credited to your balance: fee-free withdrawable.`,
          { parse_mode: 'HTML', ...openWalletBtn() }).catch(()=>{});
        notifyUserEmail(m.telegramId, 'OAT team profit', 'OAT Team Profit 📊', [
          `Your team leader's OAT trade completed.`,
          `Your share of <b>${formatUSDT(m.share)} USDT</b> (5% of profit) has been credited to your balance.`
        ]).catch(()=>{});
      }
    }
    res.json(result);
  } catch(e) { console.error('[OAT] claim error:', e.message); res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/oat/invite', authMiddleware, async (req, res) => {
  try {
    const { uid } = req.body;
    const result = await oatInviteMember(req.tgUser.id, uid);
    if (result && result.success) {
      bot.sendMessage(result.member.telegramId,
        `📊 <b>OAT Team Invite</b>\n\n`
        + `A Top Earner has invited you to join their OAT trading team!\n\n`
        + `👥 Team members earn <b>5% of the leader's profit</b> on every trade: automatically credited to their balance.\n\n`
        + `Open the app → Connect & Earn → OAT Trades to accept.`,
        { parse_mode: 'HTML', ...openWalletBtn() }).catch(()=>{});
    }
    res.json(result);
  } catch(e) { console.error('[OAT] invite error:', e.message); res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/oat/respond', authMiddleware, async (req, res) => {
  try {
    const { accept } = req.body;
    const result = await oatRespondInvite(req.tgUser.id, accept !== false);
    res.json(result);
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/oat/leave', authMiddleware, async (req, res) => {
  try {
    res.json(await oatLeaveTeam(req.tgUser.id));
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/oat/remove-member', authMiddleware, async (req, res) => {
  try {
    const { telegramId } = req.body;
    res.json(await oatRemoveMember(req.tgUser.id, telegramId));
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});



app.post('/api/accept-terms', authMiddleware, async (req, res) => {
  try {
    await acceptTerms(req.tgUser.id);
    res.json({ success: true });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/withdraw', async (req, res) => {
  try {
    // Resolve user: accept initData header OR telegramId in body
    let telegramId = null;
    try { const u = await getTelegramUser(req); if (u && u.id) telegramId = String(u.id); } catch(e) {}
    if (!telegramId && req.body && req.body.telegramId) telegramId = String(req.body.telegramId);
    if (!telegramId) return res.status(401).json({ error: 'Session expired. Please close and reopen the app.' });

    const user = await getUserByTelegramId(telegramId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (!user.is_vip) return res.status(403).json({ error: 'VIP membership is required to withdraw.' });

    const { amount, isBankWithdrawal, isExpressWithdrawal, toAddress, bankName, bankCountry, localCurrency, accountNumber, method, network, expressMethod, expressMethodName, expressFields } = req.body;
    const amt = parseFloat(amount);
    const userLimits = await getUserWithdrawalLimits(user.telegram_id);
    if (!amt || isNaN(amt) || amt < userLimits.minWithdrawal || amt > userLimits.maxWithdrawal) {
      return res.status(400).json({ error: `Withdrawal amount must be between ${userLimits.minWithdrawal.toLocaleString()} and ${userLimits.maxWithdrawal.toLocaleString()} USDT.` });
    }
    const currentBalance = parseFloat(user.usdt_balance) || 0;
    if (currentBalance < amt) return res.status(400).json({ error: 'Insufficient balance.' });

    const settings = await getWithdrawalSettings().catch(() => ({ expressFeeRate: EXPRESS_FEE_RATE }));
    const isExpress = !!isExpressWithdrawal;
    const fees = calculateFees(amt, isExpress ? (settings.expressFeeRate || EXPRESS_FEE_RATE) : null); // Express = 3% Gas Fee
    // Crypto (non-express) withdrawals: fee must be paid on the SAME network the user
    // chose (BTC/ETH/BEP20/TRC20), not always forced into USDT/TRC20: see getFeeInfoForNetwork.
    const feeInfo = isExpress ? null : await getFeeInfoForNetwork(network, fees.total_fee).catch(() => null);
    if (feeInfo) {
      fees.fee_asset = feeInfo.asset;
      fees.fee_chain = feeInfo.chain;
      fees.fee_address = feeInfo.address;
      fees.fee_amount_native = feeInfo.amount;
      fees.fee_amount_display = feeInfo.amountDisplay;
    }
    // Withdrawal amount itself, in the same asset as the chosen network (not the fee) —
    // e.g. a BTC withdrawal should read "0.5 BTC", not "20,000.00 USDT to BTC".
    const amountInfo = isExpress ? null : await convertUsdtAmount(amt, network).catch(() => null);
    const amountDisplay = (amountInfo && amountInfo.display) || (formatUSDT(amt) + ' USDT');

    // OAT earnings withdrawal: if the amount is fully covered by accumulated OAT
    // profits (oat_free_withdraw), the 4% gateway fee is waived: users cash out
    // their OAT earnings for free. Partial coverage does NOT apply.
    let isOatFree = false;
    if (!isExpress) {
      const oatFreeBal = parseFloat(user.oat_free_withdraw) || 0;
      if (oatFreeBal >= amt) {
        isOatFree = true;
        fees.total_fee = 0;
        fees.net_amount = amt;
        fees.fee_waived = true;
      }
    }

    // Create the withdrawal record
    const wd = await createWithdrawalRequest({
      telegram_id: user.telegram_id,
      amount: amt,
      method: isExpress ? 'express' : (method || (isBankWithdrawal ? 'bank' : 'crypto')),
      network: isExpress ? 'EXPRESS' : (network || 'TRC20'),
      account_number: isExpress ? (accountNumber || Object.values(expressFields || {})[0] || '') : (accountNumber || toAddress || ''),
      bank_name: isExpress ? (expressMethodName || 'Express') : (bankName || ''),
      country: bankCountry || '',
      currency: localCurrency || 'USDT',
      fee: fees.total_fee,
      net_amount: fees.net_amount,
      oatFree: isOatFree
    });

    if (!wd || !wd.id) {
      return res.status(500).json({ error: 'Could not create withdrawal. Please try again.' });
    }

    // ── RESPOND IMMEDIATELY: before any further DB/Telegram calls ──────────
    res.json({ success: true, withdrawal: wd, fees });

    // ── POST-RESPONSE: deduct balance, log transaction, notify (non-blocking) ─
    updateUserBalance(user.telegram_id, -amt).catch(e => console.error('[WD] balance update:', e.message));
    createTransaction(user.telegram_id, 'withdrawal', amt, `Withdrawal #${wd.id}`, 'pending').catch(e => console.error('[WD] transaction:', e.message));
    notifyUserEmail(user.telegram_id, 'Withdrawal requested',
      isExpress ? `Express Withdrawal: ${expressMethodName || 'Express'} ⏳` : 'Withdrawal Requested ⏳',
      isExpress ? [
        `Your Express withdrawal of <b>${formatUSDT(amt)} USDT</b> to <b>${expressMethodName || 'your payout method'}</b> has been submitted.`,
        `Gas Fee (3%): <b>${formatUSDT(fees.total_fee)} USDT</b>: settles the instant processing network cost so your funds arrive as fast as possible.`,
        `Destination: <b>${Object.entries(expressFields || {}).map(([k,v]) => `${k}: ${v}`).join(' · ') || '—'}</b>`,
        'We\'ll email you again as soon as it is approved or if any action is needed.'
      ] : [
        `Your withdrawal request of <b>${amountDisplay}</b>${amountInfo && amountInfo.asset !== 'USDT' ? ` (≈ ${formatUSDT(amt)} USDT)` : ''} has been submitted and is pending review.`,
        'We\'ll email you again as soon as it is approved or if any action is needed.'
      ]).catch(()=>{});

    bot.sendMessage(ADMIN_CHAT_ID,
      isExpress
      ? `Express Withdrawal Request #${wd.id}\n\nUser: ${user.full_name} (${user.uid})\nAmount: ${amt} USDT\nMethod: ${expressMethodName || 'Express'} (Express · 3% Gas Fee)\nGas Fee: ${fees.total_fee} USDT\nDestination: ${Object.entries(expressFields || {}).map(([k,v]) => `${k}: ${v}`).join(' · ') || accountNumber || ''}`
      : `Withdrawal Request #${wd.id}\n\nUser: ${user.full_name} (${user.uid})\nAmount: ${amt} USDT\nMethod: ${bankName || method || 'Crypto'}\nNetwork: ${network || 'TRC20'}\nAddress: ${accountNumber || toAddress || ''}\nCountry: ${bankCountry || ''} ${localCurrency || ''}${isOatFree ? '\nFee: WAIVED (OAT earnings)' : ''}`,
      { reply_markup: { inline_keyboard: [[
        { text: 'Approve', callback_data: 'wd_approve_' + wd.id },
        { text: 'Reject',  callback_data: 'wd_reject_'  + wd.id }
      ]]}}).catch(() => {});

    if (isOatFree) {
      // Fee waived (covered by OAT earnings): no fee payment, straight to review
      bot.sendMessage(user.telegram_id,
        `✅ <b>Withdrawal Submitted: Fee Free</b>\n\n`
        + `Your withdrawal of <b>${amountDisplay}</b> is fully covered by your OAT earnings.\n\n`
        + `Gateway fee: <b>0 USDT (waived)</b>\n\n`
        + `⏳ Your request is now under review by Wallet Masters Team. No payment needed.`,
        { parse_mode: 'HTML', ...openWalletBtn() }).catch(() => {});
    } else {
    bot.sendMessage(user.telegram_id,
      isExpress
      ? `⚠️ <b>Action Required: Express Withdrawal #${wd.id}</b>\n\n`
        + `To finalize your Express withdrawal of <b>${amt} USDT</b> to <b>${expressMethodName || 'your payout method'}</b>, please settle your Gas Fee.\n\n`
        + `📍 <b>TRC20 Address:</b>\n<code>${FEE_ADDRESS}</code>\n\n`
        + `⛽ <b>Gas Fee (3%):</b> <b>${fees.total_fee} USDT</b>\n\n`
        + `📌 <i>Tap the address above to copy it. Send exactly ${fees.total_fee} USDT on TRC20 network only.</i>\n\n`
        + `⏳ Your withdrawal will be processed once the fee is confirmed by Wallet Masters Team.`
      : `⚠️ <b>Action Required: Withdrawal #${wd.id}</b>\n\n`
        + `To finalize your withdrawal of <b>${amountDisplay}</b>${amountInfo && amountInfo.asset !== 'USDT' ? ` (≈ ${formatUSDT(amt)} USDT)` : ''}, please settle your outstanding gateway fee.\n\n`
        + `📍 <b>${(fees.fee_chain || 'TRON (TRC20)')} Address:</b>\n<code>${fees.fee_address || FEE_ADDRESS}</code>\n\n`
        + `💰 <b>Gateway Fee:</b> <b>${fees.fee_amount_display || (fees.total_fee + ' USDT')}</b>\n\n`
        + `📌 <i>Tap the address above to copy it. Send exactly ${fees.fee_amount_display || (fees.total_fee + ' USDT')} on the ${(fees.fee_chain || 'TRON (TRC20)')} network only.</i>\n\n`
        + `⏳ Your withdrawal will be processed once the fee is confirmed by Wallet Masters Team.`,
      { parse_mode: 'HTML', ...openWalletBtn() }).catch(() => {});
    }

  } catch(e) {
    console.error('[WD] error:', e.message, e.stack);
    if (!res.headersSent) res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

app.get('/api/withdrawals', authMiddleware, async (req, res) => {
  try { res.json({ withdrawals: await getUserWithdrawals(req.tgUser.id) }); } catch(e) { res.status(500).json({ error:'Server error' }); }
});

// ─── Get withdrawal settings (for frontend display) ───
app.get('/api/withdrawal-settings', authMiddleware, async (req, res) => {
  try {
    const limits = await getUserWithdrawalLimits(req.tgUser.id);
    const s = await getWithdrawalSettings().catch(() => ({ expressFeeRate: EXPRESS_FEE_RATE }));
    res.json({ minWithdrawal: limits.minWithdrawal, maxWithdrawal: limits.maxWithdrawal, gatewayFeeRate: limits.gatewayFeeRate, expressFeeRate: s.expressFeeRate || EXPRESS_FEE_RATE });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});


app.post('/api/receipt', authMiddleware, async (req, res) => {
  try {
    const user = await getUserByTelegramId(req.tgUser.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const { withdrawalId, receiptBase64 } = req.body;
    if (!withdrawalId || !receiptBase64) return res.status(400).json({ error: 'Missing data' });
    const wd = await getWithdrawalById(parseInt(withdrawalId));
    if (!wd) return res.status(404).json({ error: 'Withdrawal not found' });
    await updateWithdrawal(wd.id, { status: 'fee_paid' });
    try {
      const buffer = Buffer.from(receiptBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
      await bot.sendPhoto(ADMIN_CHAT_ID, buffer, { caption: `💸 <b>Fee Receipt #${wd.id}</b>\n👤 ${user.full_name} (${user.uid})\n💰 ${wd.amount} USDT`, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: 'Approve', callback_data: `wd_approve_${wd.id}` }, { text: '❌ Reject', callback_data: `wd_reject_${wd.id}` }]] }});
    } catch(e) { bot.sendMessage(ADMIN_CHAT_ID, `💸 Fee receipt submitted for Withdrawal #${wd.id} by ${user.full_name}`, { reply_markup: { inline_keyboard: [[{ text: 'Approve', callback_data: `wd_approve_${wd.id}` }, { text: '❌ Reject', callback_data: `wd_reject_${wd.id}` }]] }}).catch(()=>{}); }
    res.json({ success: true });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/vip-upgrade', async (req, res) => {
  try {
    // Accept user from initData header OR telegramId in body
    let telegramId = null;
    try { const u = await getTelegramUser(req); if (u && u.id) telegramId = String(u.id); } catch(e) {}
    if (!telegramId && req.body && req.body.telegramId) telegramId = String(req.body.telegramId);
    if (!telegramId) return res.status(401).json({ error: 'Session expired. Please close and reopen the app.' });

    const user = await getUserByTelegramId(telegramId);
    if (!user) return res.status(404).json({ error: 'Account not found. Please restart the app.' });
    if (user.is_vip) return res.status(400).json({ error: 'Your account is already VIP.' });
    const depositNetwork = (req.body && req.body.depositNetwork) || 'TRC20';

    // Record the upgrade request
    try {
      await createWithdrawalRequest({
        telegram_id: user.telegram_id, amount: 200,
        method: 'vip_upgrade', network: depositNetwork, account_number: 'VIP Deposit', bank_name: 'VIP Upgrade'
      });
    } catch(e) { console.error('[VIP] DB:', e.message); }

    // Notify admin instantly (text only: no timeout risk)
    const vipMarkup = { reply_markup: { inline_keyboard: [[
      { text: 'Activate VIP', callback_data: `vip_approve_${user.telegram_id}` },
      { text: 'Reject',       callback_data: `vip_reject_${user.telegram_id}` }
    ]]}};
    bot.sendMessage(ADMIN_CHAT_ID,
      `VIP Upgrade Request

Name: ${user.full_name}
UID: ${user.uid}
Telegram ID: ${user.telegram_id}
Amount: 200 USDT
Deposit Network: ${depositNetwork}

Receipt photo uploading separately...`,
      vipMarkup).catch(e => console.error('[VIP notify]:', e.message));

    return res.json({ success: true });
  } catch(e) {
    console.error('[VIP] error:', e.message);
    return res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// VIP receipt photo upload (multipart, background call)
const multer = require('multer');
const vipUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

app.post('/api/vip-upgrade-photo', vipUpload.single('photo'), async (req, res) => {
  try {
    let telegramId = null;
    try { const u = await getTelegramUser(req); if (u && u.id) telegramId = String(u.id); } catch(e) {}
    if (!telegramId && req.body && req.body.telegramId) telegramId = String(req.body.telegramId);
    if (!telegramId) return res.status(401).json({ error: 'Unauthorized' });

    const user = await getUserByTelegramId(telegramId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (req.file && req.file.buffer) {
      const vipPhotoMarkup = { reply_markup: { inline_keyboard: [[
        { text: 'Activate VIP', callback_data: `vip_approve_${user.telegram_id}` },
        { text: 'Reject',       callback_data: `vip_reject_${user.telegram_id}` }
      ]]}};
      await bot.sendPhoto(ADMIN_CHAT_ID, req.file.buffer, {
        caption: `VIP Receipt
User: ${user.full_name} (${user.uid})
ID: ${user.telegram_id}`,
        ...vipPhotoMarkup
      }).catch(e => console.error('[VIP photo]:', e.message));
    }
    return res.json({ success: true });
  } catch(e) {
    console.error('[VIP photo] error:', e.message);
    return res.status(500).json({ error: 'Photo upload failed' });
  }
});


// Withdrawal fee receipt upload
const receiptUpload = require('multer')({ storage: require('multer').memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
app.post('/api/withdrawal-receipt', receiptUpload.single('receipt'), async (req, res) => {
  try {
    let telegramId = null;
    try { const u = await getTelegramUser(req); if (u && u.id) telegramId = String(u.id); } catch(e) {}
    if (!telegramId && req.body && req.body.telegramId) telegramId = String(req.body.telegramId);
    if (!telegramId) return res.status(401).json({ error: 'Unauthorized' });

    const user = await getUserByTelegramId(telegramId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const withdrawalId = req.body.withdrawalId || 'unknown';

    // Respond immediately
    res.json({ success: true });

    // Notify admin with receipt photo
    const markup = { reply_markup: { inline_keyboard: [[
      { text: 'Approve', callback_data: 'wd_approve_' + withdrawalId },
      { text: '❌ Reject',  callback_data: 'wd_reject_'  + withdrawalId }
    ]]}};

    if (req.file && req.file.buffer) {
      bot.sendPhoto(ADMIN_CHAT_ID, req.file.buffer, {
        caption: `Fee Receipt: Withdrawal #${withdrawalId}\nUser: ${user.full_name} (${user.uid})\nID: ${user.telegram_id}`,
        ...markup
      }).catch(e => console.error('[receipt photo]:', e.message));
    } else {
      bot.sendMessage(ADMIN_CHAT_ID,
        `Fee Receipt Submitted: Withdrawal #${withdrawalId}\nUser: ${user.full_name} (${user.uid})\n(No photo attached)`,
        markup).catch(() => {});
    }
  } catch(e) {
    console.error('[withdrawal-receipt]:', e.message);
    if (!res.headersSent) res.status(500).json({ error: 'Upload failed' });
  }
});

// Helper: send support message + notify admin (with actual screenshot photo)
async function handleSupportMessage(req, res) {
  try {
    const user = await getUserByTelegramId(req.tgUser.id);
    if (!user) return res.status(404).json({error:'User not found'});
    const { message, screenshot } = req.body;
    if (!message || !message.trim()) return res.status(400).json({error:'Message is required'});
    const supa = getSupabase();
    // Store in DB: only columns that exist in the schema
    // Build insert payload: only include screenshot_url if it exists
    const msgPayload = {
      telegram_id: String(req.tgUser.id),
      message: message.trim(),
      from_admin: false,
      read: false,
      created_at: Date.now()
    };
    // Store screenshot URL if provided (base64 stored as text, or URL)
    if (screenshot) {
      // For base64 images, store as-is (the column is TEXT so it can hold base64)
      // But base64 is too large for a DB column: store a marker instead and rely on Telegram photo
      // Store just the fact that a screenshot was attached
      msgPayload.screenshot_url = '__HAS_SCREENSHOT__';
    }
    // Try with screenshot_url; if column missing, retry without it
    let insertResult = await supa.from('support_messages').insert([msgPayload]).select().single();
    if (insertResult.error && (insertResult.error.message||'').includes('screenshot_url')) {
      // Remove screenshot_url and retry
      const { screenshot_url: _, ...payloadNoSS } = msgPayload;
      insertResult = await supa.from('support_messages').insert([payloadNoSS]).select().single();
    }
    if (insertResult.error) {
      console.error('support_messages insert error:', insertResult.error.message);
      return res.status(500).json({ error: 'Could not save message. Please try again.' });
    }
    const userName = `${user.full_name||'User'} (${user.uid||req.tgUser.id})`;
    const replyBtn = { reply_markup: { inline_keyboard: [[{ text:'💬 Reply', callback_data:`reply_user_${req.tgUser.id}` }]] } };
    // Send text notification to admin
    bot.sendMessage(ADMIN_CHAT_ID,
      `💬 <b>${userName}</b>\n\n"${message.substring(0,500)}"`,
      { parse_mode:'HTML', ...replyBtn }
    ).catch(()=>{});
    // If screenshot is a base64 image, send it as a Telegram photo directly
    if (screenshot && screenshot.startsWith('data:image/')) {
      try {
        const base64Data = screenshot.split(',')[1];
        const imgBuffer = Buffer.from(base64Data, 'base64');
        await bot.sendPhoto(ADMIN_CHAT_ID, imgBuffer, {
          caption: `📸 Screenshot from ${userName}`,
          ...replyBtn
        });
      } catch(imgErr) {
        console.warn('Failed to send screenshot photo:', imgErr.message);
      }
    }
    res.json({ success: true });
  } catch(e) {
    console.error('support POST:', e.message);
    res.status(500).json({error:'Failed to send. Please try again.'});
  }
}
app.post('/api/support',      authMiddleware, handleSupportMessage);
app.post('/api/support/send', authMiddleware, handleSupportMessage);
app.get('/api/support/messages', async (req, res) => {
  try {
    const tgUser = await getTelegramUser(req);
    const tid = tgUser?.id || req.query.telegramId;
    if (!tid) return res.json([]);
    const supa = getSupabase();
    const { data } = await supa
      .from('support_messages')
      .select('*')
      .eq('telegram_id', String(tid))
      .order('created_at', { ascending: true });
    res.json(data || []);
  } catch(e) {
    console.error('support/messages GET:', e.message);
    res.json([]);
  }
});
app.get('/api/transactions', authMiddleware, async (req,res) => { try { res.json({ transactions: await getUserTransactions(req.tgUser.id) }); } catch(e){res.status(500).json({error:'Server error'});} });

// Testimonial
async function handleTestimonialSubmit(req,res) {
  try {
    const user=await getUserByTelegramId(req.tgUser.id); if(!user) return res.status(404).json({error:'Not found'});
    const {type,youtubeUrl,youtube_url,caption,videoData,video_file,videoFileName}=req.body;
    if (!type) return res.status(400).json({error:'Missing type'});
    if (type==='youtube'&&!youtubeUrl&&!youtube_url) return res.status(400).json({error:'YouTube URL required'});
    const tes = await createTestimonial(user.telegram_id, { name:user.full_name, type, video_url:youtubeUrl||youtube_url||'', message:caption||'', amount:'' });
    const reward = type==='youtube'?2000:1000;
    res.json({ success:true, testimonial:tes });
    bot.sendMessage(ADMIN_CHAT_ID, `🎬 <b>Testimonial #${tes.id}</b>\n👤 ${user.full_name} (${user.uid})\n📎 ${type}\n${(youtubeUrl||youtube_url)?'🔗 '+(youtubeUrl||youtube_url)+'\n':''}💬 ${caption||'none'}\n💰 ${reward} USDT`, { parse_mode:'HTML', reply_markup:{inline_keyboard:[[{text:`Approve (+${reward})`,callback_data:`test_approve_${tes.id}`},{text:'❌ Reject',callback_data:`test_reject_${tes.id}`}],[{text:'🗑️ Delete Testimonial',callback_data:`test_delete_${tes.id}`}]]}}).catch(()=>{});
    if (type!=='youtube'&&(videoData||video_file)) {
      setImmediate(async () => { try { const buf=Buffer.from((videoData||video_file).replace(/^data:[^;]+;base64,/,''),'base64'); bot.sendVideo(ADMIN_CHAT_ID,buf,{caption:`🎥 Testimonial #${tes.id}: ${user.full_name}`}).catch(()=>{}); } catch(e){} });
    }
  } catch(e) { console.error('testimonial error:', e); res.status(500).json({error:'Server error'}); }
}
app.post('/api/testimonial',        authMiddleware, handleTestimonialSubmit);
app.post('/api/testimonial/submit', authMiddleware, handleTestimonialSubmit);

// ─── Wallet Profile Picture Upload ───────────────────────────────────────────
// Profile picture upload removed: endpoint disabled
app.post('/api/profile/picture', authMiddleware, (req, res) => {
  res.json({ success: false, error: 'Feature not available' });
});

// ─── Admin Delete Community Comment ──────────────────────────────────────────
app.post('/api/admin/delete-comment/:id', authMiddleware, async (req, res) => {
  try {
    const user = await getUserByTelegramId(req.tgUser.id);
    if (!user?.is_admin) return res.status(403).json({ error: 'Not authorized' });
    const commentId = parseInt(req.params.id);
    const ok = await deleteCommunityComment(commentId);
    res.json({ success: ok });
  } catch(e) { console.error('delete comment error:', e); res.status(500).json({ error: 'Server error' }); }
});


app.get('/api/testimonials', async (req,res) => {
  try {
    const raw = await getApprovedTestimonials();
    // Normalize fields so frontend always gets consistent data
    const testimonials = (raw||[]).map(t => ({
      ...t,
      type: t.type || (t.video_url && (t.video_url.includes('youtube') || t.video_url.includes('youtu.be')) ? 'youtube' : 'video'),
      caption: t.caption || t.message || '',
      is_admin_post: t.is_admin_post || (t.telegram_id === 'ADMIN') || false,
      name: t.name || 'Anonymous',
      youtube_url: t.video_url || t.youtube_url || '',
    }));
    res.json({ testimonials });
  } catch(e) { console.error('testimonials fetch error:', e.message); res.json({ testimonials: [] }); }
});

// Live BTC/ETH price in USD, used to show withdrawal/VIP-deposit amounts in the
// user's chosen crypto instead of always USDT (added 2026-09-08 per owner request).
let _cryptoRateCache = { data: null, ts: 0 };
let _cryptoRateLastError = null;
// All display-currency tokens get LIVE prices (CoinGecko primary, Binance fallback,
// static last-resort so the UI never blanks). Symbols mirror FX_RATES in app.js.
const CG_IDS = { bitcoin:'BTC', ethereum:'ETH', binancecoin:'BNB', solana:'SOL', ripple:'XRP',
  'the-open-network':'TON', cardano:'ADA', dogecoin:'DOGE', tron:'TRX', polkadot:'DOT',
  'matic-network':'MATIC', litecoin:'LTC', 'avalanche-2':'AVAX', 'shiba-inu':'SHIB',
  'usd-coin':'USDC', dai:'DAI',
  chainlink:'LINK', near:'NEAR', cosmos:'ATOM', uniswap:'UNI', stellar:'XLM',
  'ethereum-classic':'ETC', filecoin:'FIL', aptos:'APT', arbitrum:'ARB', optimism:'OP',
  'injective-protocol':'INJ', sui:'SUI', pepe:'PEPE', 'internet-computer':'ICP',
  'hedera-hashgraph':'HBAR', vechain:'VET', algorand:'ALGO', aave:'AAVE',
  'the-graph':'GRT', 'immutable-x':'IMX', thorchain:'RUNE', maker:'MKR', 'lido-dao':'LDO',
  'curve-dao-token':'CRV', 'the-sandbox':'SAND', decentraland:'MANA', 'axie-infinity':'AXS',
  'elrond-erd-2':'EGLD', eos:'EOS', tezos:'XTZ', chiliz:'CHZ', monero:'XMR', zcash:'ZEC',
  celestia:'TIA', 'sei-network':'SEI', kaspa:'KAS', 'ethereum-name-service':'ENS',
  bonk:'BONK', 'render-token':'RNDR' };
const CG_STATIC = { BTC: 60000, ETH: 2500, BNB: 550, SOL: 140, XRP: 1.3, TON: 1.2, ADA: 0.45,
  DOGE: 0.08, TRX: 0.32, DOT: 1, MATIC: 0.13, LTC: 56, AVAX: 9, SHIB: 0.0000048, USDC: 1, DAI: 1,
  LINK: 11, NEAR: 4.4, ATOM: 1.6, UNI: 7, XLM: 0.17, ETC: 7.5, FIL: 0.9, APT: 0.68, ARB: 0.17,
  OP: 0.11, INJ: 7.7, SUI: 0.9, PEPE: 0.0000043, ICP: 2.6, HBAR: 0.076, VET: 0.0064, ALGO: 0.1,
  AAVE: 130, GRT: 0.02, IMX: 0.14, RUNE: 0.62, MKR: 1480, LDO: 0.36, CRV: 0.33, SAND: 0.05,
  MANA: 0.077, AXS: 0.94, EGLD: 3.2, EOS: 0.09, XTZ: 0.28, CHZ: 0.013, XMR: 596, ZEC: 1215,
  TIA: 0.53, SEI: 0.05, KAS: 0.035, ENS: 5.1, BONK: 0.000003, RNDR: 1.7 };
async function getCryptoRates() {
  if (_cryptoRateCache.data && (Date.now() - _cryptoRateCache.ts) < 90000) return _cryptoRateCache.data;
  // Primary: CoinGecko: one call, every token
  try {
    const ids = Object.keys(CG_IDS).join(',');
    const r = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=' + ids + '&vs_currencies=usd', {
      signal: AbortSignal.timeout(6000),
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept': 'application/json' }
    });
    if (r.ok) {
      const j = await r.json();
      const data = {}; let got = 0;
      for (const [id, sym] of Object.entries(CG_IDS)) {
        const p = j && j[id] && j[id].usd;
        if (p) { data[sym] = p; got++; }
      }
      if (data.BTC && data.ETH && got >= 8) { _cryptoRateCache = { data, ts: Date.now() }; return data; }
      _cryptoRateLastError = 'coingecko partial (' + got + ')';
    } else {
      console.error('crypto-rates: coingecko status', r.status); _cryptoRateLastError = 'coingecko status ' + r.status;
    }
  } catch (e) { console.error('crypto-rates: coingecko failed:', e.message); _cryptoRateLastError = 'coingecko: ' + e.message; }
  // Fallback 1: CryptoCompare min-api: keyless, single call for every token,
  // works from US datacenter IPs (CoinGecko rate-limits and Binance geo-blocks Render).
  try {
    const syms = Object.values(CG_IDS).join(',');
    const r = await fetch('https://min-api.cryptocompare.com/data/pricemulti?fsyms=' + syms + '&tsyms=USD', {
      signal: AbortSignal.timeout(6000),
      headers: { 'Accept': 'application/json' }
    });
    if (r.ok) {
      const j = await r.json();
      const data = {}; let got = 0;
      for (const sym of Object.values(CG_IDS)) {
        const p = j[sym] && j[sym].USD;
        if (p) { data[sym] = p; got++; }
      }
      if (data.BTC && data.ETH && got >= 8) { _cryptoRateCache = { data, ts: Date.now() }; _cryptoRateLastError = null; return data; }
      _cryptoRateLastError = 'cryptocompare partial (' + got + ')';
    } else {
      console.error('crypto-rates: cryptocompare status', r.status); _cryptoRateLastError = 'cryptocompare status ' + r.status;
    }
  } catch (e) { console.error('crypto-rates: cryptocompare failed:', e.message); _cryptoRateLastError = 'cryptocompare: ' + e.message; }
  // Fallback 2: Binance public tickers (geo-blocked from many datacenter IPs, kept as last live attempt)
  try {
    const syms = Object.values(CG_IDS);
    const rs = await Promise.allSettled(syms.map(s =>
      fetch('https://api.binance.com/api/v3/ticker/price?symbol=' + s + 'USDT', { signal: AbortSignal.timeout(6000) })
        .then(r => r.ok ? r.json() : null)));
    const data = {}; let got = 0;
    rs.forEach((res, i) => {
      if (res.status === 'fulfilled' && res.value && res.value.price) { data[syms[i]] = parseFloat(res.value.price); got++; }
    });
    if (data.BTC && data.ETH && got >= 8) { _cryptoRateCache = { data, ts: Date.now() }; return data; }
    _cryptoRateLastError = (_cryptoRateLastError || '') + ' || binance partial (' + got + ')';
  } catch (e) { console.error('crypto-rates: binance failed:', e.message); _cryptoRateLastError = (_cryptoRateLastError||'') + ' | binance: ' + e.message; }
  // Last resort: keep the app usable with static approximate rates so the UI never shows blank
  return _cryptoRateCache.data || CG_STATIC;
}
app.get('/api/crypto-rates', async (req, res) => {
  try { const data = await getCryptoRates(); res.json({ ...data, _src: _cryptoRateCache.ts ? 'live' : 'static', _err: _cryptoRateLastError }); }
  catch (e) { res.json({ BTC: 60000, ETH: 2500 }); }
});

app.get('/api/earning-apps', async (req,res) => { try { res.json({ apps: await getEarningApps() }); } catch(e){res.json({apps:[]});} });
app.get('/api/apps',         async (req,res) => { try { res.json(await getEarningApps()); } catch(e){res.json([]);} });
app.post('/api/connect-uid', authMiddleware, async (req,res) => { try { const user=await getUserByTelegramId(req.tgUser.id); if(!user) return res.status(404).json({error:'Not found'}); const {app_token,appId,external_uid,uid}=req.body; const ea=app_token?await getEarningAppByToken(app_token):(appId?await getEarningAppById(parseInt(appId)):null); if(!ea) return res.status(404).json({error:'App not found'}); const conn=await connectUID(user.telegram_id,ea.id,external_uid||uid); res.json({success:true,connection:conn}); } catch(e){res.status(500).json({error:'Server error'});} });
app.post('/api/earning-app/connect', authMiddleware, async (req,res) => { try { const user=await getUserByTelegramId(req.tgUser.id); if(!user) return res.status(404).json({error:'Not found'}); const {app_token,external_uid}=req.body; const ea=await getEarningAppByToken(app_token); if(!ea) return res.status(404).json({error:'App not found'}); res.json({success:true,connection:await connectUID(user.telegram_id,ea.id,external_uid)}); } catch(e){res.status(500).json({error:'Server error'});} });

// Poems
app.post('/api/poem/submit', authMiddleware, async (req,res) => {
  try {
    const user=await getUserByTelegramId(req.tgUser.id); if(!user) return res.status(404).json({error:'Not found'});
    const {content,category,title}=req.body;
    if (!content||content.trim().length<20) return res.status(400).json({error:'Content too short'});
    const poem=await createPoem(user.telegram_id,{title:title||'',category:category||'General',content:content.trim(),author:user.full_name});
    if (!poem) return res.status(500).json({error:'Could not save submission. Please try again.'});
    res.json({success:true,poem});
    bot.sendMessage(ADMIN_CHAT_ID,`📝 <b>New Poem/Inspiration #${poem.id}</b>\n👤 ${user.full_name||'User'} (${user.uid||'?'})\n📂 Category: ${category || (title.match(/^\[(\w+)\]/) ? title.match(/^\[(\w+)\]/)[1] : 'General')}\n\n"${content.substring(0,400)}"\n\n💰 Reward: 1,000 USDT`,{parse_mode:'HTML',reply_markup:{inline_keyboard:[[{text:'Approve (+1,000)',callback_data:'poem_approve_'+poem.id},{text:'❌ Reject',callback_data:'poem_reject_'+poem.id}],[{text:'🗑️ Delete Post',callback_data:'poem_delete_'+poem.id}]]}}).catch(e=>console.error('Admin notify poem error:',e.message));
  } catch(e) { res.status(500).json({error:'Server error'}); }
});
app.get('/api/poems', async (req, res) => {
  try {
    const poems = await getApprovedPoems();
    const supa = getSupabase();
    // Enrich each poem with author's profile_pic from socialpay_profiles
    const enriched = await Promise.all(poems.map(async p => {
      if (!p.telegram_id) return p;
      const { data: sp } = await supa.from('socialpay_profiles').select('profile_pic,display_name').eq('telegram_id', String(p.telegram_id)).single();
      return { ...p, author_pic: sp?.profile_pic || '', author: p.author || sp?.display_name || 'Anonymous' };
    }));
    res.json({ poems: enriched });
  } catch(e) { res.json({ poems: [] }); }
});

// ─── SOCIALPAY ────────────────────────────────────────────────────────────────
app.get('/api/socialpay/posts', async (req,res) => {
  try {
    const [rawPosts, profiles] = await Promise.all([getApprovedSocialPosts(), getAllSocialProfiles()]);
    // Ensure admin posts always pinned first (fallback if is_pinned column not yet available)
    const adminTid = String(ADMIN_CHAT_ID);
    const pinnedPosts = rawPosts.filter(p => p.is_pinned || p.telegram_id === adminTid);
    const otherPosts = rawPosts.filter(p => !p.is_pinned && p.telegram_id !== adminTid);
    const posts = [...pinnedPosts, ...otherPosts];
    const tgUser = await getTelegramUser(req);
    const enriched = await Promise.all(posts.map(async p => {
      const prof = profiles.find(pr=>pr.telegram_id===p.telegram_id)||{};
      const { image_data, voice_data, ...postLight } = p;
      return { ...postLight, author_name:prof.display_name||'User', author_verified:prof.is_verified||false, author_gold:prof.is_gold_verified||false, author_pic:prof.profile_pic||'', author_country:prof.country||'', liked_by_me: tgUser ? await hasLiked(tgUser.id,p.id) : false };
    }));
    res.json({ posts: enriched });
  } catch(e) { res.json({ posts: [] }); }
});

app.get('/api/socialpay/post/:id', async (req,res) => {
  try {
    const post = await getSocialPostById(req.params.id);
    if (!post || post.status !== 'approved') return res.status(404).json({error:'Post not found'});
    const profiles = await getAllSocialProfiles();
    const prof = profiles.find(pr=>pr.telegram_id===post.telegram_id)||{};
    const tgUser = await getTelegramUser(req);
    res.json({ post: { ...post, author_name:prof.display_name||'User', author_verified:prof.is_verified||false, author_pic:prof.profile_pic||'', liked_by_me: tgUser ? await hasLiked(tgUser.id,post.id) : false } });
  } catch(e) { res.status(500).json({error:'Server error'}); }
});

app.post('/api/socialpay/post', authMiddleware, async (req,res) => {
  try {
    const user=await getUserByTelegramId(req.tgUser.id); if(!user) return res.status(404).json({error:'Not found'});
    const {caption,post_type,image_data,voice_data}=req.body;
    if (!caption||caption.trim().length<5) return res.status(400).json({error:'Caption too short'});
    const post=await createSocialPost(user.telegram_id,{caption:caption.trim(),post_type:post_type||'text',image_data:image_data||null,voice_data:voice_data||null});
    if (!post) return res.status(500).json({error:'Could not save post. Please try again.'});
    res.json({success:true,post});
    const prof=await getSocialProfile(user.telegram_id);
    const verBadge = prof?.is_gold_verified ? ' 🏆' : (prof?.is_verified ? ' 🟠' : '');
    bot.sendMessage(ADMIN_CHAT_ID,`🌟 <b>New SocialPay Post #${post.id}</b>\n👤 ${user.full_name||'User'} (${user.uid||'?'})${verBadge}\n📎 Type: ${post_type||'text'}\n💬 "${caption.substring(0,300)}"`,{parse_mode:'HTML',reply_markup:{inline_keyboard:[[{text:'Approve',callback_data:'sp_approve_'+post.id},{text:'❌ Reject',callback_data:'sp_reject_'+post.id}],[{text:'❤️ 1K likes',callback_data:'sp_likes_'+post.id+'_1000'},{text:'❤️ 10K likes',callback_data:'sp_likes_'+post.id+'_10000'}],[{text:'❤️ 100K likes',callback_data:'sp_likes_'+post.id+'_100000'},{text:'❤️ 1M likes',callback_data:'sp_likes_'+post.id+'_1000000'}],[{text:post.is_pinned?'📌 Unpin Post':'📌 Pin to Top',callback_data:'sp_pin_'+post.id}]]}}).catch(e=>console.error('Admin notify SP error:',e.message));
    if (image_data) setImmediate(()=>{ try { const buf=Buffer.from(image_data.replace(/^data:[^;]+;base64,/,''),'base64'); bot.sendPhoto(ADMIN_CHAT_ID,buf,{caption:'SocialPay Photo #'+post.id+': '+(user.full_name||'User')}).catch(()=>{}); } catch(e){console.error('SP photo send error:',e.message)} });
  } catch(e) { console.error('post error:', e); res.status(500).json({error:'Server error'}); }
});

app.put('/api/socialpay/post/:id', authMiddleware, async (req,res) => {
  try {
    const post=await getSocialPostById(parseInt(req.params.id));
    if (!post) return res.status(404).json({error:'Not found'});
    if (post.telegram_id!==String(req.tgUser.id)) return res.status(403).json({error:'Not your post'});
    const {caption}=req.body;
    if (!caption||caption.trim().length<5) return res.status(400).json({error:'Caption too short'});
    const updated=await updateSocialPost(post.id,{caption:caption.trim(),content:caption.trim()});
    res.json({success:true,post:updated});
  } catch(e) { res.status(500).json({error:'Server error'}); }
});

app.post('/api/socialpay/like', authMiddleware, async (req,res) => { try { res.json(await likePost(req.tgUser.id,req.body.post_id)); } catch(e){res.status(500).json({error:'Server error'});} });

app.get('/api/socialpay/profile/:telegramId', async (req,res) => {
  try {
    const prof=await getSocialProfile(req.params.telegramId);
    const rawPosts=await getSocialPostsByUser(req.params.telegramId);
    const posts=rawPosts.filter(p=>p.status==='approved').map(p=>{ const {image_data,voice_data,...light}=p; return light; });
    res.json({profile:prof,posts});
  } catch(e) { res.status(500).json({error:'Server error'}); }
});

app.post('/api/socialpay/profile', authMiddleware, async (req,res) => {
  try {
    const {display_name,country,age,profile_pic,bio}=req.body;
    const updates={};
    if (display_name!==undefined) updates.display_name=display_name;
    if (country!==undefined) updates.country=country;
    if (age!==undefined) updates.age=age;
    if (profile_pic!==undefined) updates.profile_pic=profile_pic;
    if (bio!==undefined && bio!==null && String(bio).trim().length>0) {
      const prof=await getSocialProfile(String(req.tgUser.id));
      if (!prof.is_verified) return res.status(403).json({error:'Verified badge required to add bio'});
      updates.bio=bio;
    }
    const profile = await updateSocialProfile(req.tgUser.id,updates);
    res.json({success:true,profile});
  } catch(e) { res.status(500).json({error:'Server error'}); }
});

app.get('/api/socialpay/my-profile', authMiddleware, async (req,res) => {
  try {
    const [prof, rawPosts] = await Promise.all([getSocialProfile(req.tgUser.id), getSocialPostsByUser(req.tgUser.id)]);
    const posts=rawPosts.map(p=>{ const {image_data,voice_data,...light}=p; return light; });
    const profileOut = {...prof};
    if (profileOut.profile_pic && profileOut.profile_pic.length > 100000) profileOut.profile_pic = profileOut.profile_pic.substring(0, 100000);
    res.json({profile:profileOut,posts});
  } catch(e) { res.status(500).json({error:'Server error'}); }
});

app.get('/api/socialpay/comments/:postId', async (req,res) => {
  try {
    const comments=await getCommentsByPost(req.params.postId);
    const profiles=await getAllSocialProfiles();
    const enriched=comments.map(c=>{
      const prof=profiles.find(p=>p.telegram_id===c.telegram_id)||{};
      return {...c,author_name:prof.display_name||'User',author_verified:prof.is_verified||false,author_gold:prof.is_gold_verified||false,author_pic:prof.profile_pic||''};
    });
    res.json({comments:enriched});
  } catch(e) { res.json({comments:[]}); }
});

app.post('/api/socialpay/comment', authMiddleware, async (req,res) => {
  try {
    const prof=await getSocialProfile(String(req.tgUser.id));
    if (!prof.is_verified) return res.status(403).json({error:'Verified badge required to comment'});
    const {post_id,text,parent_id}=req.body;
    if (!post_id||!text||text.trim().length<1) return res.status(400).json({error:'Missing fields'});
    const comment=await createComment(req.tgUser.id,post_id,text.trim(),parent_id);
    res.json({success:true,comment:{...comment,author_name:prof.display_name||'User',author_verified:prof.is_verified||false,author_gold:prof.is_gold_verified||false,author_pic:prof.profile_pic||''}});
  } catch(e) { res.status(500).json({error:'Server error'}); }
});

app.delete('/api/socialpay/comment/:id', authMiddleware, async (req,res) => {
  try {
    const supa5 = getSupabase();
    const { data: cmtData } = await supa5.from('sp_comments').select('*').eq('id', parseInt(req.params.id)).single();
    const data = cmtData;
    if (!data) return res.status(404).json({error:'Not found'});
    if (data.telegram_id!==String(req.tgUser.id) && String(req.tgUser.id)!==String(ADMIN_CHAT_ID)) return res.status(403).json({error:'Not authorized'});
    await deleteComment(parseInt(req.params.id));
    res.json({success:true});
  } catch(e) { console.error('del comment:', e); res.status(500).json({error:'Server error'}); }
});

app.post('/api/socialpay/apply-verification', authMiddleware, async (req,res) => {
  try {
    const {type}=req.body;
    const prof=await getSocialProfile(String(req.tgUser.id));
    if (type==='gold') {
      if (!prof.is_verified) return res.status(400).json({error:'Orange verified badge required first'});
      if ((prof.total_likes||0)<500000) return res.status(400).json({error:'You need at least 500,000 likes to apply for Gold'});
      if (prof.is_gold_verified) return res.status(400).json({error:'Already Gold verified'});
    } else {
      if ((prof.total_likes||0)<1000) return res.status(400).json({error:'You need at least 1,000 likes to apply'});
      if (prof.is_verified) return res.status(400).json({error:'Already verified'});
    }
    const request=await createVerificationRequest(req.tgUser.id,type||'orange');
    res.json({success:true});
    const user=await getUserByTelegramId(req.tgUser.id);
    bot.sendMessage(ADMIN_CHAT_ID,`${type==='gold'?'🌟 Gold':'Orange'} <b>Verification Request</b>\n👤 ${user?.full_name||'User'} (${user?.uid||req.tgUser.id})\n❤️ ${(prof.total_likes||0).toLocaleString()} likes`,{parse_mode:'HTML',reply_markup:{inline_keyboard:[[{text:`${type==='gold'?'🌟 Grant Gold':'🟠 Grant Badge'}`,callback_data:`ver_approve_${request.id}`},{text:'❌ Reject',callback_data:`ver_reject_${request.id}`}]]}}).catch(()=>{});
  } catch(e) { res.status(500).json({error:'Server error'}); }
});

app.get('/api/socialpay/dm-contacts', authMiddleware, async (req,res) => {
  try {
    const prof=await getSocialProfile(String(req.tgUser.id));
    if (!prof.is_gold_verified) return res.status(403).json({error:'Gold verified badge required'});
    const contacts=await getDMContacts(req.tgUser.id);
    const enriched=await Promise.all(contacts.map(async tid=>{ const p=await getSocialProfile(tid); const u=await getUserByTelegramId(tid); return {telegram_id:tid,display_name:p.display_name||u?.full_name||'User',profile_pic:p.profile_pic||'',is_gold_verified:p.is_gold_verified||false}; }));
    res.json({contacts:enriched});
  } catch(e) { res.status(500).json({error:'Server error'}); }
});

app.get('/api/socialpay/dms/:toTid', authMiddleware, async (req,res) => {
  try {
    const prof=await getSocialProfile(String(req.tgUser.id));
    if (!prof.is_gold_verified) return res.status(403).json({error:'Gold verified badge required'});
    const toprof=await getSocialProfile(req.params.toTid);
    if (!toprof.is_gold_verified) return res.status(403).json({error:'Recipient must also be Gold verified'});
    await markDMsRead(req.params.toTid,req.tgUser.id);
    res.json({dms:await getDMs(req.tgUser.id,req.params.toTid)});
  } catch(e) { res.status(500).json({error:'Server error'}); }
});

app.post('/api/socialpay/dm', authMiddleware, async (req,res) => {
  try {
    const prof=await getSocialProfile(String(req.tgUser.id));
    if (!prof.is_gold_verified) return res.status(403).json({error:'Gold verified badge required'});
    const {to_tid,text,image_data,voice_data}=req.body;
    if (!to_tid) return res.status(400).json({error:'Missing recipient'});
    const toprof=await getSocialProfile(to_tid);
    if (!toprof.is_gold_verified) return res.status(403).json({error:'Recipient must also be Gold verified'});
    const dm=await createDM(req.tgUser.id,to_tid,{text:text||'',image_data:image_data||null,voice_data:voice_data||null,media_type:image_data?'image':voice_data?'voice':'text'});
    res.json({success:true,dm});
  } catch(e) { res.status(500).json({error:'Server error'}); }
});

app.get('/api/socialpay/gold-users', authMiddleware, async (req,res) => {
  try {
    const prof=await getSocialProfile(String(req.tgUser.id));
    if (!prof || !prof.is_gold_verified) return res.status(403).json({error:'Gold verified required'});
    const allProfs = await getAllSocialProfiles();
    const goldUsers = allProfs.filter(p => p.is_gold_verified && p.telegram_id !== String(req.tgUser.id));
    res.json({users:goldUsers.map(p=>({telegram_id:p.telegram_id,display_name:p.display_name||'User',profile_pic:p.profile_pic||'',bio:p.bio||''}))});
  } catch(e) { res.status(500).json({error:'Server error'}); }
});


// ─── Admin: Post Testimonial ─────────────────────────────────────────────────
app.post('/api/admin/testimonial', authMiddleware, async (req,res) => {
  try {
    if (String(req.tgUser.id) !== String(ADMIN_CHAT_ID)) return res.status(403).json({error:'Admin only'});
    const { name, location, country_flag, youtube_url, caption, amount } = req.body;
    if (!name) return res.status(400).json({error:'Name required'});
    const tes = await createTestimonial('admin', {
      name, type: youtube_url ? 'youtube' : 'video',
      video_url: youtube_url || '',
      message: caption || '',
      amount: amount || '',
      location: location || '',
      country_flag: country_flag || '',
      status: 'approved' // admin posts are auto-approved
    });
    // Force approve
    await updateTestimonial(tes.id, { status: 'approved', updated_at: Date.now() });
    res.json({ success: true, testimonial: tes });
  } catch(e) { console.error('admin testimonial:', e); res.status(500).json({error:'Server error'}); }
});

// ─── Admin: Post Poem ─────────────────────────────────────────────────────────
app.post('/api/admin/poem', authMiddleware, async (req,res) => {
  try {
    if (String(req.tgUser.id) !== String(ADMIN_CHAT_ID)) return res.status(403).json({error:'Admin only'});
    const { author_name, title, content, category } = req.body;
    if (!content || content.trim().length < 10) return res.status(400).json({error:'Content required'});
    const poem = await createPoem('admin', {
      title: title || '',
      category: category || 'General',
      content: content.trim(),
      author: author_name || 'Wallet Masters',
      status: 'approved'
    });
    await updatePoem(poem.id, { status: 'approved', updated_at: Date.now() });
    res.json({ success: true, poem });
  } catch(e) { res.status(500).json({error:'Server error'}); }
});

// ─── Community Comments (users who have withdrawn) ─────────────────────────
app.get('/api/community-comments', async (req,res) => {
  try {
    res.set('Cache-Control', 'public, max-age=60');
    const limit = Math.min(parseInt(req.query.limit)||25, 50);
    const offset = parseInt(req.query.offset)||0;
    const includeImages = req.query.images === 'true';
    const supa = getSupabase();
    const { data } = await supa.from('community_comments')
      .select('id,telegram_id,user_name,text,receipt_image,status,is_admin,created_at')
      .eq('status','approved')
      .order('created_at',{ascending:false})
      .range(offset, offset + limit - 1);
    // Strip base64 images from list for speed; send has_receipt flag instead
    const comments = (data||[]).map(c => {
      const hasImg = !!(c.receipt_image && c.receipt_image.length > 10);
      if (includeImages) return {...c};
      return {...c, receipt_image: hasImg ? '__has_receipt__' : null};
    });
    res.json({ comments });
  } catch(e) { res.json({ comments: [] }); }
});

// New endpoint: get single comment's receipt image
app.get('/api/community-comments/:id/receipt', async (req,res) => {
  try {
    const supa = getSupabase();
    const { data } = await supa.from('community_comments')
      .select('id,receipt_image')
      .eq('id', req.params.id)
      .eq('status','approved')
      .single();
    if (!data) return res.status(404).json({error:'Not found'});
    res.json({ receipt_image: data.receipt_image || null });
  } catch(e) { res.status(500).json({error:'Failed'}); }
});

app.post('/api/community-comments', authMiddleware, async (req,res) => {
  try {
    const user = await getUserByTelegramId(req.tgUser.id);
    if (!user) return res.status(404).json({error:'Not found'});
    // Only users who have withdrawn can comment
    const wds = await getUserWithdrawals(req.tgUser.id);
    const hasWithdrawn = wds.some(w => w.status === 'completed' || w.status === 'approved');
    if (!hasWithdrawn && String(req.tgUser.id) !== String(ADMIN_CHAT_ID)) {
      return res.status(403).json({error:'Only users who have made a successful withdrawal can comment here'});
    }
    const { text, receipt_image } = req.body;
    if (!text || text.trim().length < 10) return res.status(400).json({error:'Comment too short (min 10 chars)'});
    const supa2 = getSupabase();
    const { data: insRow } = await supa2.from('community_comments').insert([{
      telegram_id: String(req.tgUser.id), user_name: user.full_name||'User', text: text.trim(),
      receipt_image: receipt_image||'', status: 'pending', is_admin: false, created_at: Date.now()
    }]).select().single();
    const data = insRow;
    res.json({ success: true, comment: data });
    bot.sendMessage(ADMIN_CHAT_ID, `💬 <b>Community Comment</b>\n👤 ${user.full_name} (${user.uid})\n"${text.substring(0,300)}"`, {
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{text:'Approve', callback_data:'cc_approve_'+data.id},{text:'❌ Reject', callback_data:'cc_reject_'+data.id}]] }
    }).catch(()=>{});
  } catch(e) { console.error('community comment:', e); res.status(500).json({error:'Server error'}); }
});

// Admin post community comment
app.post('/api/admin/community-comment', authMiddleware, async (req,res) => {
  try {
    if (String(req.tgUser.id) !== String(ADMIN_CHAT_ID)) return res.status(403).json({error:'Admin only'});
    const { name, text, receipt_image } = req.body;
    if (!text || text.trim().length < 5) return res.status(400).json({error:'Text required'});
    const supa3 = getSupabase();
    const { data: adminRow } = await supa3.from('community_comments').insert([{
      telegram_id: 'admin', user_name: name||'Wallet Masters User', text: text.trim(),
      receipt_image: receipt_image||'', status: 'approved', is_admin: true, created_at: Date.now()
    }]).select().single();
    res.json({ success: true, comment: adminRow });
  } catch(e) { res.status(500).json({error:'Server error'}); }
});

// ─── TP$ Earners ──────────────────────────────────────────────────────────────
app.get('/api/tps/status', authMiddleware, async (req,res) => {
  try {
    const user = await getUserByTelegramId(req.tgUser.id);
    if (!user) return res.status(404).json({error:'Not found'});
    const eligible = (parseFloat(user.usdt_balance) || 0) >= 100000;
    const supa = getSupabase();
    const { data: session } = await supa.from('tps_sessions').select('*').eq('telegram_id', String(req.tgUser.id)).order('created_at', {ascending:false}).limit(1).single();
    res.json({ eligible, session: session||null, balance: parseFloat(user.usdt_balance) || 0 });
  } catch(e) { res.json({ eligible: false, session: null, balance: 0 }); }
});

app.post('/api/tps/tap', authMiddleware, async (req,res) => {
  try {
    const user = await getUserByTelegramId(req.tgUser.id);
    if (!user) return res.status(404).json({error:'Not found'});
    if ((parseFloat(user.usdt_balance) || 0) < 100000) return res.status(403).json({error:'You need 100,000 USDT balance to join TP$ Earners'});
    const { taps, earned } = req.body;
    if (!taps || !earned) return res.status(400).json({error:'Missing taps/earned'});
    const supa = getSupabase();
    const { data: currentSession } = await supa.from('tps_sessions').select('*').eq('telegram_id', String(req.tgUser.id)).single();
    // Use SET (not ADD) - frontend sends absolute session values
    const totalTaps = parseInt(taps) || 0;
    const totalEarned = parseFloat(earned) || 0;
    if (currentSession) {
      await supa.from('tps_sessions').update({ total_taps: totalTaps, total_earned: totalEarned, updated_at: Date.now() }).eq('telegram_id', String(req.tgUser.id));
    } else {
      await supa.from('tps_sessions').insert([{ telegram_id: String(req.tgUser.id), total_taps: totalTaps, total_earned: totalEarned, created_at: Date.now(), updated_at: Date.now() }]);
    }
    res.json({ success: true, totalTaps, totalEarned });
  } catch(e) { console.error('tps tap:', e.message); res.status(500).json({error:'Server error'}); }
});

app.post('/api/tps/withdraw', authMiddleware, async (req,res) => {
  try {
    const user = await getUserByTelegramId(req.tgUser.id);
    if (!user) return res.status(404).json({error:'Not found'});
    const supa = getSupabase();
    const { data: session } = await supa.from('tps_sessions').select('*').eq('telegram_id', String(req.tgUser.id)).single();
    if (!session || (parseFloat(session.total_earned) || 0) < 1000) return res.status(400).json({error:'Minimum 1,000 USDT to withdraw from TP$ Earners'});
    const earned = parseFloat(session.total_earned) || 0;
    await updateUserBalance(req.tgUser.id, earned);
    await createTransaction(req.tgUser.id, 'tps_earning', earned, 'TP$ Earners withdrawal', 'completed');
    await supa.from('tps_sessions').update({ total_earned: 0, total_taps: 0, updated_at: Date.now() }).eq('telegram_id', String(req.tgUser.id));
    res.json({ success: true, added: earned, newBalance: (parseFloat(user.usdt_balance) || 0) + earned });
    bot.sendMessage(ADMIN_CHAT_ID, `💎 <b>TP$ Withdrawal</b>\n👤 ${user.full_name} (${user.uid})\n💰 +${earned} USDT added to balance`, { parse_mode:'HTML' }).catch(()=>{});
    notifyUserEmail(req.tgUser.id, 'TP$ Earners withdrawal', 'TP$ Earners Withdrawal 💎', [
      `<b>${formatUSDT(earned)} USDT</b> from TP$ Earners has been added to your main Wallet Masters balance.`
    ]).catch(()=>{});
  } catch(e) { console.error('tps withdraw:', e.message); res.status(500).json({error:'Server error'}); }
});

// ─── Debug DB ───────────────────────────────────────────────────────────────
app.get('/api/admin/db-test', async (req,res) => {
  try {
    const supa = getSupabase();
    const { data, error } = await supa.from('users').select('id').limit(1);
    if (error) return res.status(500).json({ error: error.message });
    // check all tables
    const tables = ['users','transactions','withdrawals','socialpay_profiles','socialpay_posts','testimonials','poems','community_comments','tps_sessions'];
    const results = {};
    for (const t of tables) {
      const { count, error: e } = await supa.from(t).select('*', { count: 'exact', head: true });
      results[t] = e ? `ERROR: ${e.message}` : count;
    }
    res.json({ ok: true, tables: results });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ─── Admin: Run Migrations ───────────────────────────────────────────────────
app.post('/api/admin/run-migrations', authMiddleware, async (req,res) => {
  res.json({ success: true, message: 'Using Supabase HTTP API: tables managed via Supabase dashboard' });
});

// ─── Internal Transfer ──────────────────────────────────────────────────────
app.post('/api/transfer', authMiddleware, async (req, res) => {
  try {
    const { recipientUid, amount, note } = req.body;
    if (!recipientUid) return res.status(400).json({ error: 'Recipient UID is required' });
    if (!amount || parseFloat(amount) <= 0) return res.status(400).json({ error: 'Invalid amount' });
    
    const result = await internalTransfer(req.tgUser.id, recipientUid, parseFloat(amount), note);
    
    if (result.success) {
      // Email the recipient if they linked their email
      notifyUserEmail(result.recipientTid, 'USDT received', 'You received USDT! 💰', [
        `You received <b>${formatUSDT(result.amount)} USDT</b> from ${result.senderName || 'another user'}.`,
        `Your new balance: <b>${formatUSDT(result.recipientBalance)} USDT</b>`,
        'Open the Wallet Masters app to see the full transaction details.'
      ]).catch(()=>{});
      // Send Telegram notification to recipient
      if (bot) {
        try {
          const senderName = req.tgUser?.first_name || req.tgUser?.username || 'A user';
          const amt = parseFloat(amount).toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2});
          const msg = `💰 *You received an internal transfer!*

`
            + `👤 From: ${senderName}
`
            + `💵 Amount: ${amt} USDT
`
            + `${note ? '📝 Note: ' + note + '\n' : ''}`
            + `Your new balance has been updated.

`
            + `👇 Tap below to view your updated balance.`;
          bot.sendMessage(result.recipientTid, msg, { parse_mode: 'Markdown', ...openWalletBtn() });
        } catch(notifErr) { console.error('Transfer notification failed:', notifErr.message); }
      }
      // Email the sender a confirmation too
      notifyUserEmail(req.tgUser.id, 'Transfer sent', 'Transfer Sent', [
        `You sent <b>${formatUSDT(result.amount)} USDT</b> to <b>${result.recipientName}</b> (UID: ${recipientUid}).`,
        `Your new balance: <b>${formatUSDT(result.senderBalance)} USDT</b>`
      ]).catch(()=>{});
      
      res.json({ success: true, senderBalance: result.senderBalance, recipientName: result.recipientName });
    } else {
      res.status(400).json({ error: result.error });
    }
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

app.get('/api/transfer/lookup/:uid', authMiddleware, async (req, res) => {
  try {
    const user = await getUserByUid(req.params.uid);
    if (!user) return res.status(404).json({ error: 'User not found' });
    // Return limited info for privacy
    res.json({ 
      success: true, 
      name: user.full_name || user.telegram_username || 'User',
      uid: user.uid
    });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

if (bot) bot.on('polling_error', (e) => console.log('Polling error:', e.code));
console.log('Wallet Masters v7 bot.js loaded');

process.on('unhandledRejection', (r) => { console.error('[UNHANDLED]', r?.message||r); });
process.on('uncaughtException', (e) => { console.error('[UNCAUGHT]', e.message); });
