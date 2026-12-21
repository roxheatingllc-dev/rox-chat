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

// Express middleware for /api/*: a crawler gets 403 and no session is made.
function blockCrawlers(req, res, next) {
  const ua = req.get ? req.get('user-agent') : (req.headers && req.headers['user-agent']);
  if (isCrawler(ua)) {
    return res.status(403).json({ success: false, error: 'Automated clients are not served.' });
  }
  return next();
}

const ROBOTS_TXT = 'User-agent: *\nDisallow: /api/\n';

module.exports = { isCrawler, blockCrawlers, ROBOTS_TXT, CRAWLER_UA };
