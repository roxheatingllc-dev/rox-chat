'use strict';
/**
 * Bot guard — 2026-12-21: 159 of 212 chat sessions in a week were the Sogou
 * spider clicking "My system is not working" → "Existing customer" → "Yes",
 * each logged as an abandoned chat. Crawlers are now turned away at /api.
 * Run: node tests/test-bot-guard.js
 */
const path = require('path');
const fs = require('fs');
const http = require('http');
let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) { pass++; console.log('  PASS  ' + n); } else { fail++; console.log('  FAIL  ' + n + (d ? '  --  ' + String(d).slice(0, 300) : '')); } };
const g = require(path.join(__dirname, '..', 'services', 'bot-guard.js'));

const BOTS = [
  'Sogou web spider/4.0(+http://www.sogou.com/docs/help/webmasters.htm#07)',
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  'Mozilla/5.0 (compatible; Baiduspider/2.0; +http://www.baidu.com/search/spider.html)',
  'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36',
];
const PEOPLE = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  '',
];
BOTS.forEach((ua, i) => ok('B' + (i + 1) + ' 🔴 crawler turned away: ' + ua.slice(0, 40), g.isCrawler(ua)));
PEOPLE.forEach((ua, i) => ok('P' + (i + 1) + ' PROTECTIVE a person is served: ' + (ua.slice(0, 40) || '(no UA)'), !g.isCrawler(ua)));
ok('R1 robots.txt keeps crawlers off /api/', /User-agent: \*\nDisallow: \/api\//.test(g.ROBOTS_TXT));
const src = fs.readFileSync(path.join(__dirname, '..', 'chat-server.js'), 'utf8');
ok('W1 guard mounted on /api before the chat routes', src.indexOf("app.use('/api', botGuard.blockCrawlers)") > 0 && src.indexOf("app.use('/api', botGuard.blockCrawlers)") < src.indexOf("app.use('/api/chat', chatRoutes)"));

// 2026-12-22 — Tencent Cloud bots posing as Chrome 111
['43.166.221.112', '43.130.107.205', '43.128.229.22', '150.109.19.153', '129.226.149.43', '124.156.204.52', '49.51.161.173', '43.159.177.70'].forEach((ip, i) =>
  ok('C' + (i + 1) + ' 🔴 Tencent Cloud bot turned away: ' + ip, g.isCloudBotIp(ip)));
['172.59.225.131', '73.153.12.4', '98.38.1.1', '24.9.100.2', '::1', '', '2601:280:5a00::1'].forEach((ip, i) =>
  ok('CP' + (i + 1) + ' PROTECTIVE a Denver / mobile / IPv6 visitor is served: ' + (ip || '(none)'), !g.isCloudBotIp(ip)));
ok('CX first X-Forwarded-For hop is the visitor', g.clientIp({ headers: { 'x-forwarded-for': '43.166.221.112, 10.0.0.1' } }) === '43.166.221.112');

const express = require('express');
const app = express();
app.use('/api', g.blockCrawlers);
app.post('/api/chat/start', (req, res) => res.json({ success: true }));
const srv = app.listen(0, async () => {
  const port = srv.address().port;
  const hit = (ua) => new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, path: '/api/chat/start', method: 'POST', headers: { 'User-Agent': ua } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    r.end();
  });
  ok('H1 🔴 Sogou gets 403 and no session', (await hit(BOTS[0])) === 403);
  ok('H2 PROTECTIVE Chrome on Windows starts a chat', (await hit(PEOPLE[0])) === 200);
  const hitIp = (ip) => new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, path: '/api/chat/start', method: 'POST', headers: { 'User-Agent': PEOPLE[0], 'X-Forwarded-For': ip } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    r.end();
  });
  ok('H3 🔴 Chrome/111 from Tencent Cloud gets 403', (await hitIp('43.166.221.112')) === 403);
  ok('H4 PROTECTIVE same browser from a US mobile carrier is served', (await hitIp('172.59.225.131')) === 200);
  srv.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
