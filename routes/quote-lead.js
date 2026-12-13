/**
 * Quote Lead Capture Route (Resend HTTP API)
 * Sends two emails:
 *   1. Detailed office notification with equipment specs and click-to-call/email
 *   2. Customer quote summary with equipment cards and scheduling link
 *
 * ENV VARS:
 *   RESEND_API_KEY=re_xxxxxxxxx
 *   QUOTE_LEAD_EMAIL_TO=office@gmail.com
 *   RESEND_FROM=ROX Quote Wizard <noreply@roxheating.com>
 *   QUOTE_SCHEDULE_URL=https://www.roxheating.com/get-a-quote
 */

const express = require('express');
const router = express.Router();

// ── Options shown to the customer ───────────────────────────────────────────
// 2026-12-13, John Herrel: a "Heat Pump Only" quote has ONE option ("single"),
// not good/better/best, so every row of the office email read "$—/mo" and the
// customer was emailed an empty quote. The wizard now sends `options` (every
// tier it showed); older pages still send good/better/best, read here too.
function money(n) {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? '$' + Math.round(v).toLocaleString('en-US') : null;
}
function monthlyText(n) {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? '$' + v.toFixed(2) : null;
}
function leadOptions(lead) {
  const tidy = (o, i) => ({
    key: o.key || ['good', 'better', 'best'][i] || 'single',
    label: o.label || 'Option',
    name: o.name || '', stage: o.stage || '',
    monthly: o.monthly, cash: o.cash,
    seer2: o.seer2, hspf2: o.hspf2, afue: o.afue,
    priceBeforeRebates: o.priceBeforeRebates, rebatesTotal: o.rebatesTotal,
  });
  if (lead && Array.isArray(lead.options)) {
    const list = lead.options.filter((o) => o && (o.name || monthlyText(o.monthly) || money(o.cash))).map(tidy);
    if (list.length) return list;
  }
  const out = [];
  for (const [k, label, stage] of [['good', 'Good', 'Single Stage'], ['better', 'Better', '2 Stage'], ['best', 'Best', 'Inverter']]) {
    const o = { key: k, label, name: lead && lead[k + 'Name'], stage: (lead && lead[k + 'Stage']) || stage,
      monthly: lead && lead[k + 'Monthly'], cash: lead && lead[k + 'CashPrice'],
      seer2: lead && lead[k + 'Seer2'], hspf2: lead && lead[k + 'Hspf2'], afue: lead && lead[k + 'Afue'] };
    if (o.name || monthlyText(o.monthly) || money(o.cash)) out.push(o);
  }
  return out;
}
function tierColor(key) {
  return key === 'best' ? '#F28C28' : key === 'better' ? '#2563EB' : key === 'single' ? '#F28C28' : '#666';
}
function spec(v, pct) {
  if (v == null || v === '' || v === 'N/A') return null;
  return String(v) + (pct && !/%$/.test(String(v)) ? '%' : '');
}

function equipmentCard(o, widthPct, bookDirectUrl) {
  const star = o.key === 'best' || o.key === 'single';
  const borderColor = star ? '#F28C28' : '#E0E0E0';
  const labelColor = star ? '#F28C28' : '#666';
  const bgColor = star ? '#FFF8F0' : '#FFFFFF';
  const badge = o.key === 'best' ? '<div style="background: #F28C28; color: white; font-size: 11px; font-weight: 700; padding: 4px 12px; border-radius: 20px; display: inline-block; margin-bottom: 8px;">RECOMMENDED</div><br/>' : '';
  const specs = [['SEER2', spec(o.seer2)], ['HSPF2', spec(o.hspf2)], ['AFUE', spec(o.afue, true)]].filter((s) => s[1]);
  return '<td style="width: ' + widthPct + '%; vertical-align: top; padding: 0 6px;">' +
    '<div style="border: 2px solid ' + borderColor + '; border-radius: 12px; padding: 20px 16px; text-align: center; background: ' + bgColor + ';">' +
    badge +
    '<div style="font-size: 13px; font-weight: 700; letter-spacing: 1px; color: ' + labelColor + '; text-transform: uppercase; margin-bottom: 12px;">' + o.label + '</div>' +
    '<div style="font-size: 16px; font-weight: 700; color: #222; margin-bottom: 4px;">' + (o.name || '') + '</div>' +
    '<div style="font-size: 13px; color: #888; margin-bottom: 16px;">' + (o.stage || '') + '</div>' +
    (money(o.cash) ? '<div style="font-size: 12px; color: #888; margin-bottom: 4px;">Cash Price:</div><div style="font-size: 24px; font-weight: 800; color: #222; margin-bottom: 8px;">' + money(o.cash) + '</div>' : '') +
    (monthlyText(o.monthly) ? '<div style="font-size: 12px; color: #888; margin-bottom: 4px;">or Monthly:</div><div style="font-size: 20px; font-weight: 800; color: #F28C28; margin-bottom: 16px;">' + monthlyText(o.monthly) + '<span style="font-size: 14px; font-weight: 400;">/mo</span></div>' : '') +
    (specs.length ? '<table style="width: 100%; border-collapse: collapse; margin-bottom: 16px;">' + specs.map((s) => '<tr><td style="padding: 6px 0; font-size: 12px; color: #888; text-align: left; font-weight: 600;">' + s[0] + '</td><td style="padding: 6px 0; font-size: 13px; color: #333; text-align: right;">' + s[1] + '</td></tr>').join('') + '</table>' : '') +
    '<a href="' + bookDirectUrl + '" style="display: block; background: #F28C28; color: white; text-decoration: none; padding: 12px 16px; border-radius: 8px; font-size: 14px; font-weight: 700;">Schedule a Home Visit</a>' +
    '<div style="font-size: 11px; color: #999; margin-top: 8px;">*We can customize during the visit</div>' +
    '</div></td>';
}

function officeOptionRow(o) {
  const specs = [['SEER2', spec(o.seer2)], ['HSPF2', spec(o.hspf2)], ['AFUE', spec(o.afue, true)]].filter((s) => s[1]);
  const rebateLine = money(o.priceBeforeRebates) && money(o.rebatesTotal)
    ? '<div style="font-size: 11px; color: #888; margin-top: 2px;">' + money(o.priceBeforeRebates) + ' before ' + money(o.rebatesTotal) + ' rebates</div>' : '';
  return '<tr>' +
    '<td style="padding: 12px 16px; border-bottom: 1px solid #EEE;">' +
    '<div style="font-size: 12px; font-weight: 700; color: ' + tierColor(o.key) + '; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px;">' + o.label + (o.key === 'best' ? ' ⭐' : '') + '</div>' +
    '<div style="font-size: 15px; font-weight: 700; color: #222;">' + (o.name || '—') + '</div>' +
    '<div style="font-size: 13px; color: #888;">' + (o.stage || '') + '</div>' +
    (specs.length ? '<div style="font-size: 12px; color: #666; margin-top: 4px;">' + specs.map((s) => s[0] + ': <strong>' + s[1] + '</strong>').join(' &nbsp;·&nbsp; ') + '</div>' : '') +
    '</td>' +
    '<td style="padding: 12px 16px; border-bottom: 1px solid #EEE; text-align: center; vertical-align: middle;">' +
    '<div style="font-size: 20px; font-weight: 800; color: #222;">' + (money(o.cash) || '—') + '</div>' + rebateLine +
    '</td>' +
    '<td style="padding: 12px 16px; border-bottom: 1px solid #EEE; text-align: center; vertical-align: middle;">' +
    '<div style="font-size: 16px; font-weight: 700; color: #F28C28;">' + (monthlyText(o.monthly) || '—') + '<span style="font-size: 12px; font-weight: 400; color: #888;">/mo</span></div>' +
    '</td></tr>';
}

// In-memory lead status tracking (tracks whether customer booked after viewing quote)
const leadStatus = new Map();

// POST /api/quote-lead/status — called when customer books (or leaves without booking)
router.post('/status', async (req, res) => {
  try {
    const { leadId, status, bookedSlot, bookedTier } = req.body;
    if (leadId && leadStatus.has(leadId)) {
      const existing = leadStatus.get(leadId);
      existing.status = status || 'booked';
      existing.bookedSlot = bookedSlot;
      existing.bookedTier = bookedTier;
      existing.bookedAt = new Date().toISOString();
      console.log('[quote-lead] Lead status updated:', leadId, status);
    }
    res.json({ success: true });
  } catch (e) {
    res.json({ success: true });
  }
});

router.post('/', async (req, res) => {
  try {
    const lead = req.body;

    console.log('[quote-lead] New lead received:', JSON.stringify({
      name: lead.name, phone: lead.phone, email: lead.email,
      address: lead.address, systemType: lead.systemType,
      homeSize: lead.homeSize, timestamp: lead.timestamp,
    }));

    // Generate a lead ID for tracking booking status
    const leadId = 'lead_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    leadStatus.set(leadId, { name: lead.name, phone: lead.phone, status: 'viewed_quote', createdAt: lead.timestamp });
    // Clean up old entries after 24 hours
    setTimeout(() => leadStatus.delete(leadId), 24 * 60 * 60 * 1000);

    const resendKey = process.env.RESEND_API_KEY;
    const toEmail = process.env.QUOTE_LEAD_EMAIL_TO || 'office@gmail.com';
    const fromEmail = process.env.RESEND_FROM || 'ROX Quote Wizard <onboarding@resend.dev>';
    const scheduleUrl = (process.env.QUOTE_SCHEDULE_URL || 'https://rox-chat-production.up.railway.app/widget/quote-wizard.html') + (process.env.QUOTE_SCHEDULE_URL ? '' : '?book=true');
    const bookDirectUrl = 'https://rox-chat-production.up.railway.app/widget/quote-wizard.html?book=true';

    // Financing terms
    const termMonths = lead.financingTermMonths || 120;
    const apr = lead.financingAPR || 10.95;
    const financingLine = termMonths + ' months @ ' + apr + '% APR';

    // Build a "view what customer saw" link that jumps straight to results
    const wizardBaseUrl = 'https://rox-chat-production.up.railway.app/widget/quote-wizard.html';
    // Reverse-map display labels back to catalog keys
    const sysTypeMap = { 'Furnace + A/C': 'furnace_ac', 'Furnace + Heat Pump': 'furnace_hp', 'Furnace Only': 'furnace_only', 'A/C Only': 'ac_only', 'Heat Pump Only': 'hp_only' };
    const opts = leadOptions(lead);
    const homeSizeMap = { 'Small-Mid (0–1,400 sq.ft.)': 'small_mid', 'Medium (1,400–1,800 sq.ft.)': 'medium', 'Mid-Large (1,800–2,400 sq.ft.)': 'mid_large', 'Large (2,400+ sq.ft.)': 'large' };
    const sysKey = sysTypeMap[lead.systemType] || lead.systemType || '';
    const sizeKey = homeSizeMap[lead.homeSize] || lead.homeSize || '';
    const viewParams = new URLSearchParams({
      viewQuote: 'true',
      name: lead.name || '',
      st: sysKey,
      hs: sizeKey,
    });
    const viewQuoteUrl = wizardBaseUrl + '?' + viewParams.toString();

    // Did customer book?
    const didBook = lead.type === 'booking_confirmed';
    const bookingStatus = didBook
      ? '✅ CUSTOMER BOOKED A HOME VISIT' + (lead.bookedSlot ? ' — ' + lead.bookedSlot : '')
      : '⚠️ Customer viewed pricing but DID NOT schedule an appointment. Follow up recommended.';
    const bookingStatusColor = didBook ? '#16A34A' : '#DC2626';

    if (!resendKey) {
      console.warn('[quote-lead] RESEND_API_KEY not set. Lead logged but email not sent.');
      return res.json({ success: true, emailSent: false, leadId });
    }

    const phoneDigits = (lead.phone || '').replace(/\D/g, '');

    // ================================================================
    // EMAIL 1: OFFICE NOTIFICATION (DETAILED)
    // ================================================================
    const officeSubject = (didBook ? '✅ Booking Confirmed: ' : '🔔 New Quote Lead: ') + (lead.name || 'Unknown');

    const officeHtml = '<div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto;">' +
      // Header
      '<div style="background: #F28C28; color: white; padding: 20px 24px; border-radius: 8px 8px 0 0;">' +
      '<h2 style="margin: 0; font-size: 20px;">' + (didBook ? 'Booking Confirmed!' : 'New Online Quote Lead') + '</h2>' +
      '<p style="margin: 4px 0 0; opacity: 0.9; font-size: 14px;">' + (didBook ? 'Customer booked a home visit from the quoting wizard' : 'Someone viewed pricing on the quoting wizard') + '</p>' +
      '</div>' +
      // Booking status banner
      '<div style="background: ' + bookingStatusColor + '15; border-left: 4px solid ' + bookingStatusColor + '; padding: 14px 20px; margin: 0;">' +
      '<div style="font-size: 14px; font-weight: 700; color: ' + bookingStatusColor + ';">' + bookingStatus + '</div>' +
      '</div>' +
      // Quick actions bar
      '<div style="background: #333; padding: 14px 24px; display: flex;">' +
      '<table style="width: 100%;"><tr>' +
      '<td style="text-align: center;"><a href="tel:' + phoneDigits + '" style="color: white; text-decoration: none; font-size: 14px; font-weight: 600;">📞 Call ' + (lead.phone || '') + '</a></td>' +
      '<td style="text-align: center;"><a href="mailto:' + (lead.email || '') + '" style="color: white; text-decoration: none; font-size: 14px; font-weight: 600;">✉️ Email ' + (lead.email || '') + '</a></td>' +
      '</tr></table></div>' +
      // Customer details
      '<div style="background: #f9f9f9; padding: 24px; border: 1px solid #e5e5e5; border-top: none;">' +
      '<h3 style="color: #333; margin: 0 0 16px; font-size: 16px;">Customer Details</h3>' +
      '<table style="width: 100%; border-collapse: collapse;">' +
      '<tr><td style="padding: 10px 0; color: #888; font-weight: bold; width: 120px; font-size: 13px; border-bottom: 1px solid #EEE;">Name</td><td style="padding: 10px 0; color: #222; font-size: 15px; font-weight: 600; border-bottom: 1px solid #EEE;">' + (lead.name || 'Not provided') + '</td></tr>' +
      '<tr><td style="padding: 10px 0; color: #888; font-weight: bold; font-size: 13px; border-bottom: 1px solid #EEE;">Phone</td><td style="padding: 10px 0; border-bottom: 1px solid #EEE;"><a href="tel:' + phoneDigits + '" style="color: #F28C28; font-size: 15px; font-weight: 600; text-decoration: none;">' + (lead.phone || 'Not provided') + '</a></td></tr>' +
      '<tr><td style="padding: 10px 0; color: #888; font-weight: bold; font-size: 13px; border-bottom: 1px solid #EEE;">Email</td><td style="padding: 10px 0; border-bottom: 1px solid #EEE;"><a href="mailto:' + (lead.email || '') + '" style="color: #F28C28; font-size: 15px; font-weight: 600; text-decoration: none;">' + (lead.email || 'Not provided') + '</a></td></tr>' +
      '<tr><td style="padding: 10px 0; color: #888; font-weight: bold; font-size: 13px; border-bottom: 1px solid #EEE;">Address</td><td style="padding: 10px 0; color: #222; font-size: 15px; border-bottom: 1px solid #EEE;">' + (lead.address || 'Not provided') + (lead.unit ? ' ' + lead.unit : '') + '</td></tr>' +
      '</table>' +
      // System details
      '<h3 style="color: #333; margin: 24px 0 16px; font-size: 16px;">System Details</h3>' +
      '<table style="width: 100%; border-collapse: collapse; background: white; border-radius: 8px; overflow: hidden; border: 1px solid #EEE;">' +
      '<tr><td style="padding: 10px 16px; color: #888; font-weight: bold; font-size: 13px; border-bottom: 1px solid #EEE; width: 140px;">System Type</td><td style="padding: 10px 16px; color: #222; font-size: 14px; font-weight: 600; border-bottom: 1px solid #EEE;">' + (lead.systemType || 'Not selected') + '</td></tr>' +
      '<tr><td style="padding: 10px 16px; color: #888; font-weight: bold; font-size: 13px; border-bottom: 1px solid #EEE;">Home Size</td><td style="padding: 10px 16px; color: #222; font-size: 14px; font-weight: 600; border-bottom: 1px solid #EEE;">' + (lead.homeSize || 'Not selected') + '</td></tr>' +
      '<tr><td style="padding: 10px 16px; color: #888; font-weight: bold; font-size: 13px;">Unit Location</td><td style="padding: 10px 16px; color: #222; font-size: 14px; font-weight: 600;">' + (lead.unitLocation || 'Not selected') + '</td></tr>' +
      '</table>' +
      // Equipment options
      '<h3 style="color: #333; margin: 24px 0 16px; font-size: 16px;">Equipment Options Shown</h3>' +
      '<table style="width: 100%; border-collapse: collapse; background: white; border-radius: 8px; overflow: hidden; border: 1px solid #EEE;">' +
      '<tr style="background: #F5F5F5;"><td style="padding: 10px 16px; font-size: 12px; font-weight: 700; color: #888; border-bottom: 1px solid #EEE;">EQUIPMENT</td><td style="padding: 10px 16px; font-size: 12px; font-weight: 700; color: #888; text-align: center; border-bottom: 1px solid #EEE;">CASH PRICE</td><td style="padding: 10px 16px; font-size: 12px; font-weight: 700; color: #888; text-align: center; border-bottom: 1px solid #EEE;">MONTHLY</td></tr>' +
      (opts.length ? opts.map(officeOptionRow).join('')
        : '<tr><td colspan="3" style="padding: 14px 16px; font-size: 13px; color: #DC2626;">The quote page did not send its prices — open "View What Customer Saw" below.</td></tr>') +
      '</table>' +
      // Financing terms
      '<div style="background: #F0F4FF; border: 1px solid #D0D8E8; border-radius: 8px; padding: 14px 16px; margin-top: 16px;">' +
      '<table style="width: 100%; border-collapse: collapse;">' +
      '<tr><td style="font-size: 13px; color: #555; font-weight: 600;">Financing Terms</td><td style="font-size: 13px; color: #333; text-align: right; font-weight: 700;">' + financingLine + '</td></tr>' +
      '</table></div>' +
      // View what customer saw link
      '<div style="text-align: center; margin-top: 16px;">' +
      '<a href="' + viewQuoteUrl + '" style="display: inline-block; background: #F5F5F5; color: #555; text-decoration: none; padding: 10px 24px; border-radius: 6px; font-size: 13px; font-weight: 600; border: 1px solid #DDD;">👁️ View What Customer Saw</a>' +
      '</div>' +
      '</div>' +
      // Footer
      '<div style="background: #F5F5F5; padding: 16px 24px; border-radius: 0 0 8px 8px; border: 1px solid #e5e5e5; border-top: none;">' +
      '<table style="width: 100%;"><tr>' +
      '<td style="font-size: 12px; color: #999;">Captured: ' + (lead.timestamp || 'unknown') + '</td>' +
      '<td style="font-size: 12px; color: #999; text-align: right;">Source: Online Quoting Wizard</td>' +
      '</tr></table>' +
      '</div></div>';

    // ================================================================
    // EMAIL 2: CUSTOMER QUOTE SUMMARY
    // ================================================================
    const firstName = (lead.name || 'there').split(' ')[0];
    const customerSubject = firstName + ', here are your HVAC pricing options from ROX Heating & Air';

    const customerHtml = '<div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; background: #ffffff;">' +
      '<div style="background: #ffffff; padding: 24px 32px; text-align: center; border-radius: 8px 8px 0 0; border-bottom: 2px solid #F28C28;">' +
      '<img src="https://www.roxheating.com/wp-content/uploads/2020/08/ROX-PNG-e1606349402873.png" alt="ROX Heating & Air" style="height: 50px; margin-bottom: 8px;" />' +
      '<div style="color: #666; font-size: 13px;">(720) 468-0689 &nbsp;|&nbsp; roxheating.com</div>' +
      '</div>' +
      '<div style="padding: 32px 24px 16px; text-align: center;">' +
      '<h1 style="font-size: 24px; color: #222; margin: 0 0 8px;">Your Personalized Quote</h1>' +
      '<p style="font-size: 15px; color: #666; margin: 0;">Hi ' + firstName + '! Based on the info you provided, here ' + (opts.length === 1 ? 'is your system option' : 'are your system options') + ' — cash price or monthly financing:</p>' +
      '</div>' +
      '<div style="background: #F5F5F5; margin: 0 24px; padding: 16px 20px; border-radius: 8px; margin-bottom: 24px;">' +
      '<table style="width: 100%; border-collapse: collapse;">' +
      '<tr><td style="font-size: 13px; color: #888; padding: 3px 0;">System Type</td><td style="font-size: 13px; color: #333; text-align: right; font-weight: 600; padding: 3px 0;">' + (lead.systemType || '—') + '</td></tr>' +
      '<tr><td style="font-size: 13px; color: #888; padding: 3px 0;">Home Size</td><td style="font-size: 13px; color: #333; text-align: right; font-weight: 600; padding: 3px 0;">' + (lead.homeSize || '—') + '</td></tr>' +
      '<tr><td style="font-size: 13px; color: #888; padding: 3px 0;">Address</td><td style="font-size: 13px; color: #333; text-align: right; font-weight: 600; padding: 3px 0;">' + (lead.address || '—') + '</td></tr>' +
      '</table></div>' +
      '<div style="padding: 0 18px;">' +
      '<table style="width: 100%; border-collapse: separate; border-spacing: 0;" cellpadding="0" cellspacing="0"><tr>' +
      opts.map((o) => equipmentCard(o, Math.floor(100 / Math.max(1, opts.length)), bookDirectUrl)).join('') +
      '</tr></table></div>' +
      '<div style="text-align: center; padding: 20px 24px 8px;">' +
      '<p style="font-size: 12px; color: #999; margin: 0;">*Monthly prices based on ' + financingLine + ' with approved credit. Final pricing confirmed during your free home visit.</p>' +
      '</div>' +
      '<div style="text-align: center; padding: 16px 24px 32px;">' +
      '<div style="background: #FFF8F0; border: 2px solid #F28C28; border-radius: 12px; padding: 24px;">' +
      '<h2 style="font-size: 20px; color: #222; margin: 0 0 8px;">Ready to take the next step?</h2>' +
      '<p style="font-size: 14px; color: #666; margin: 0 0 16px;">Schedule a free home visit and a comfort advisor will verify the details and finalize your custom quote — no obligation.</p>' +
      '<a href="' + scheduleUrl + '" style="display: inline-block; background: #F28C28; color: white; text-decoration: none; padding: 14px 40px; border-radius: 8px; font-size: 16px; font-weight: 700;">Schedule Your Free Home Visit</a>' +
      '<p style="font-size: 13px; color: #888; margin: 12px 0 0;">Or call us directly: <a href="tel:7204680689" style="color: #F28C28; font-weight: 600; text-decoration: none;">(720) 468-0689</a></p>' +
      '</div></div>' +
      '<div style="background: #F5F5F5; padding: 20px 24px; text-align: center; border-radius: 0 0 8px 8px; border-top: 1px solid #E8E8E8;">' +
      '<p style="font-size: 12px; color: #999; margin: 0;">ROX Heating & Air &nbsp;|&nbsp; Littleton, CO &nbsp;|&nbsp; (720) 468-0689</p>' +
      '<p style="font-size: 11px; color: #BBB; margin: 8px 0 0;">You received this email because you requested a quote on roxheating.com</p>' +
      '</div></div>';

    // ================================================================
    // SEND BOTH EMAILS
    // ================================================================
    const officeRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + resendKey },
      body: JSON.stringify({ from: fromEmail, to: [toEmail], subject: officeSubject, html: officeHtml }),
    });
    if (officeRes.ok) {
      const d = await officeRes.json();
      console.log('[quote-lead] Office email sent to ' + toEmail + ' (id: ' + d.id + ')');
    } else {
      const err = await officeRes.text();
      console.error('[quote-lead] Office email error (' + officeRes.status + '): ' + err);
    }

    if (lead.email && lead.email.includes('@') && opts.length) {
      const custRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + resendKey },
        body: JSON.stringify({ from: fromEmail, to: [lead.email], subject: customerSubject, html: customerHtml }),
      });
      if (custRes.ok) {
        const d = await custRes.json();
        console.log('[quote-lead] Customer email sent to ' + lead.email + ' (id: ' + d.id + ')');
      } else {
        const err = await custRes.text();
        console.error('[quote-lead] Customer email error (' + custRes.status + '): ' + err);
      }
    }

    res.json({ success: true, emailSent: true, leadId });
  } catch (error) {
    console.error('[quote-lead] Error:', error.message);
    res.json({ success: true });
  }
});

module.exports = router;
