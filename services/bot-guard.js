'use strict';
/**
 * services/bot-guard.js — keep web crawlers out of the chat / booking APIs.
 *
 * 2026-12-21: 159 of the 212 chat sessions in the week before were the Sogou
 * web spider. It renders the WordPress page, clicks the first button of the
 * chat ("My system is not working" → "Existing customer" → "Yes") and stops at
 * the phone question — every one logged on rox-ai-answering as an abandoned
 * chat (~25/day), drowning the real ones. A crawler never books, so it never
 * reaches the API. A person's browser never says "spider".
 *
 * Only self-declared crawlers are matched (Sogou, Baidu, Bing, Google, Yandex,
 * Ahrefs, Semrush, …, plus generic bot/crawler/spider words). Real browsers,
 * including in-app WebViews, are not.
 */
const CRAWLER_UA = /\b(?:sogou|baiduspider|bingbot|googlebot|google-inspectiontool|adsbot|yandex(?:bot)?|duckduckbot|applebot|petalbot|bytespider|ahrefsbot|semrushbot|mj12bot|dotbot|seznambot|amazonbot|gptbot|claudebot|ccbot|facebookexternalhit|crawler|spider|headlesschrome)\b|\bbot\/\d|\+https?:\/\//i;

function isCrawler(ua) {
  return !!ua && CRAWLER_UA.test(String(ua));
}

/*
 * 2026-12-22: after Sogou was blocked, the same click-through-and-quit chats
 * (~15 a day) kept coming from Tencent Cloud servers in Asia posing as
 * "Windows Chrome/111" (a 2023 browser). A Denver homeowner never browses
 * from a cloud data center in Singapore/Hong Kong. These ranges are
 * cloud-hosting blocks, not consumer ISPs. Extra ranges: BOT_BLOCK_CIDRS
 * (comma-separated) in the environment.
 */
const CLOUD_BOT_CIDRS = [
  '43.128.0.0/10',    // Tencent Cloud international (43.128–43.191)
  '49.51.0.0/16',     // Tencent Cloud
  '101.32.0.0/14',    // Tencent Cloud
  '119.28.0.0/15',    // Tencent Cloud
  '124.156.0.0/16',   // Tencent Cloud
  '129.226.0.0/16',   // Tencent Cloud
  '150.109.0.0/16',   // Tencent Cloud
  '162.62.0.0/16',    // Tencent Cloud
  '170.106.0.0/16',   // Tencent Cloud
];
function ipToInt(ip) {
  const m = String(ip || '').replace(/^::ffff:/, '').match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  return ((+m[1] << 24) >>> 0) + (+m[2] << 16) + (+m[3] << 8) + (+m[4]);
}
function parseCidr(c) {
  const [base, bits] = String(c).trim().split('/');
  const b = ipToInt(base); const n = Number(bits);
  if (b === null || !(n >= 0 && n <= 32)) return null;
  const mask = n === 0 ? 0 : ((0xffffffff << (32 - n)) >>> 0);
  return { net: (b & mask) >>> 0, mask };
}
let BLOCKS = null;
function blocks() {
  if (!BLOCKS) {
    const extra = String(process.env.BOT_BLOCK_CIDRS || '').split(',').filter((s) => s.trim());
    BLOCKS = CLOUD_BOT_CIDRS.concat(extra).map(parseCidr).filter(Boolean);
  }
  return BLOCKS;
}
function isCloudBotIp(ip) {
  const n = ipToInt(ip);
  if (n === null) return false;
  return blocks().some((b) => ((n & b.mask) >>> 0) === b.net);
}
// The visitor's address as Railway's edge saw it (first X-Forwarded-For hop).
function clientIp(req) {
  const h = (req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || '';
  const first = String(h).split(',')[0].trim();
  return first || (req.socket && req.socket.remoteAddress) || '';
}

// Express middleware for /api/*: a crawler gets 403 and no session is made.
function blockCrawlers(req, res, next) {
  const ua = req.get ? req.get('user-agent') : (req.headers && req.headers['user-agent']);
  if (isCrawler(ua) || isCloudBotIp(clientIp(req))) {
    return res.status(403).json({ success: false, error: 'Automated clients are not served.' });
  }
  return next();
}

const ROBOTS_TXT = 'User-agent: *\nDisallow: /api/\n';

module.exports = { isCrawler, isCloudBotIp, clientIp, blockCrawlers, ROBOTS_TXT, CRAWLER_UA };
