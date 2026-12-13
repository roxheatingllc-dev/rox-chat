'use strict';
/**
 * Quote lead email — 2026-12-13, John Herrel: a "Heat Pump Only" quote (one
 * option, not good/better/best) emailed the office "$—/mo" on every row, and
 * the customer an empty quote. Jason: "It should show the cash price."
 * Run: node tests/test-quote-lead-email.js
 */
const path = require('path');
const http = require('http');
let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) { pass++; console.log('  PASS  ' + n); } else { fail++; console.log('  FAIL  ' + n + (d ? '  --  ' + String(d).slice(0, 300) : '')); } };

const sent = [];
global.fetch = async (url, opts) => {
  sent.push(JSON.parse(opts.body));
  return { ok: true, json: async () => ({ id: 'x' }), text: async () => '' };
};
process.env.RESEND_API_KEY = 're_test';

const express = require('express');
const app = express(); app.use(express.json());
app.use('/q', require(path.join(__dirname, '..', 'routes', 'quote-lead.js')));

function post(port, body) {
  return new Promise((resolve) => {
    const data = JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, path: '/q', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } }, (res) => { let s = ''; res.on('data', (c) => s += c); res.on('end', () => resolve(s)); });
    r.end(data);
  });
}

(async () => {
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const port = srv.address().port;
  const q = console.log; console.log = () => {}; console.warn = () => {};
  const base = { type: 'quote_viewed', name: 'John Herrel', phone: '(303) 555-1212', email: 'john@example.com', systemType: 'Heat Pump Only', homeSize: 'Mid-Large (1,800–2,400 sq.ft.)', unitLocation: 'basement', financingTermMonths: 120, financingAPR: 10.95 };
  try {
    sent.length = 0;
    await post(port, Object.assign({}, base, { options: [{ key: 'single', label: 'Heat Pump', name: 'Lennox EL18KSLV Cold Climate Heat Pump', stage: 'Variable-Capacity — No Furnace', monthly: 217.9, cash: 15851, seer2: 'Up to 18', hspf2: 'Up to 8.5', afue: 'N/A', priceBeforeRebates: 23438, rebatesTotal: 7587 }] }));
    console.log = q;
    const office = sent[0] && sent[0].html || '';
    ok('A.1 🔴 office email shows the heat pump cash price', /\$15,851/.test(office), office.slice(0, 200));
    ok('A.2 …the monthly price', /\$217\.90/.test(office));
    ok('A.3 …a CASH PRICE column', /CASH PRICE/.test(office));
    ok('A.4 …no blank "$—/mo" rows', !/\$—/.test(office) && !/>—<\/div><\/td><td[^>]*><div[^>]*>—/.test(office));
    ok('A.5 …the rebate note', /\$23,438 before \$7,587 rebates/.test(office));
    ok('A.6 …"View What Customer Saw" opens the heat pump quote', /st=hp_only/.test(office));
    const cust = sent[1] && sent[1].html || '';
    ok('A.7 🔴 customer email shows the option with its cash price', /Lennox EL18KSLV/.test(cust) && /\$15,851/.test(cust), cust.length);

    console.log = () => {};
    sent.length = 0;
    await post(port, Object.assign({}, base, { systemType: 'Furnace + A/C', goodName: 'Lennox Merit', goodMonthly: 150.5, goodCashPrice: 11000, betterName: 'Lennox Elite', betterMonthly: 180, betterCashPrice: 13000, bestName: 'Lennox Signature', bestMonthly: 210, bestCashPrice: 15000 }));
    console.log = q;
    const o2 = sent[0] && sent[0].html || '';
    ok('B.1 PROTECTIVE an older page (good/better/best only) still shows all three, with cash', /\$11,000/.test(o2) && /\$13,000/.test(o2) && /\$15,000/.test(o2) && /\$150\.50/.test(o2));

    console.log = () => {};
    sent.length = 0;
    await post(port, Object.assign({}, base));
    console.log = q;
    const o3 = sent[0] && sent[0].html || '';
    ok('C.1 nothing sent by the page → the office is told, not shown dashes', /did not send its prices/.test(o3));
    ok('C.2 …and the customer is not emailed an empty quote', sent.length === 1, 'emails=' + sent.length);
  } finally { console.log = q; srv.close(); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
